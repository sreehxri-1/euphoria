import * as THREE from "three";
import { EXPERIENCE_CONFIG } from "./config/experienceConfig.js";
import { detectCapabilities } from "./utils/DeviceCompatibility.js";
import { EnvironmentManager } from "./engine/EnvironmentManager.js";
import { ParticleSystem } from "./engine/ParticleSystem.js";
import { FireworksSystem } from "./engine/FireworksSystem.js";
import { DynamicTypography } from "./engine/DynamicTypography.js";
import { AnimationTimeline } from "./engine/AnimationTimeline.js";
import { AudioManager } from "./audio/AudioManager.js";
import { ARManager } from "./ar/ARManager.js";
import { ARGameManager } from "./games/ARGameManager.js";
import { UIController } from "./ui/UIController.js";

async function bootstrap() {
  const capabilities = await detectCapabilities();
  const canvas = document.getElementById("experience-canvas");
  const videoEl = document.getElementById("ar-camera-feed");
  const overlayEl = document.getElementById("ar-dom-overlay");

  const env = new EnvironmentManager(canvas, capabilities);
  const audio = new AudioManager();
  const particles = new ParticleSystem(env.kingdomRoot, capabilities.recommendedQuality);

  const fireworks = new FireworksSystem(env.kingdomRoot, capabilities.recommendedQuality, {
    onLaunch: () => audio.playFireworkLaunch(),
    onExplode: (type) => audio.playFireworkExplosion(type),
  });

  const typography = new DynamicTypography(env.kingdomRoot, particles, (kind, shake) => {
    if (shake) env.triggerCameraShake(shake);
    if (kind === "heavy_land" || kind === "finale_bass") audio.playBassDrop(1.0);
    else if (kind === "shatter" || kind === "text_land") audio.playStoneCrack();
  });

  let ui = null;
  let timeline = null;
  let gameManager = null;

  const arManager = new ARManager({
    env,
    capabilities,
    videoEl,
    overlayEl,
    onStateChange: (state) => ui?.onARStateChange(state),
    onFirstPlace: () => {
      if (gameManager?.active) {
        timeline.seek(44.5);
        timeline.pause();
      } else {
        timeline.replay();
      }
      ui?.syncPlayButton();
    },
  });

  timeline = new AnimationTimeline({
    env,
    particles,
    fireworks,
    typography,
    audio,
    onSceneChange: (sceneObj) => ui?.onSceneChange(sceneObj),
  });

  gameManager = new ARGameManager({
    env,
    particles,
    fireworks,
    audio,
    arManager,
    onGameUpdate: (state) => ui?.onGameUpdate(state),
  });

  ui = new UIController({ timeline, audio, arManager, gameManager, env });

  const qSelect = document.getElementById("quality-select");
  if (qSelect) qSelect.value = capabilities.recommendedQuality;

  ui.setLoadingProgress(8, "Detecting AR & GPU Capabilities…");
  await env.loadInitialAssets((pct, msg) => ui.setLoadingProgress(pct, msg));

  ui.setLoadingProgress(82, "Forging Extruded Royal Typography…");
  await typography.loadFonts();

  ui.setLoadingProgress(100, "Latveria Awaits.");
  timeline.applyAtTime(0.0, 0.016);
  ui.hideLoadingScreen();

  // Lazy-load Pillars & Royal Core modules in background
  setTimeout(() => {
    env.lazyLoadRemainingAssets();
  }, 400);

  window.addEventListener("resize", () => env.resize());

  const clock = new THREE.Clock();
  env.renderer.setAnimationLoop((_timestamp, xrFrame) => {
    const dt = Math.min(0.05, clock.getDelta());
    if (xrFrame) {
      arManager.updateXRFrame(xrFrame);
    }
    timeline.update(dt);
    gameManager.update(dt);
    env.update(dt, timeline.elapsed);
    ui.updateFrame();
    env.render();
  });

  window.__LATVERIA_APP__ = {
    env,
    timeline,
    typography,
    particles,
    fireworks,
    audio,
    arManager,
    gameManager,
    config: EXPERIENCE_CONFIG,
  };
}

bootstrap().catch((err) => {
  console.error("Failed to initialize Euphoria: Way to Latveria:", err);
  const label = document.getElementById("loading-label");
  if (label) label.textContent = "Initialization error: " + err.message;
});
