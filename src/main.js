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
    else if (kind === "shatter") audio.playStoneCrack();
    else if (kind === "text_land") audio.playStoneCrack();
  });

  let ui = null;

  const arManager = new ARManager({
    env,
    capabilities,
    videoEl,
    overlayEl,
    onStateChange: (state) => ui?.onARStateChange(state),
  });

  const timeline = new AnimationTimeline({
    env,
    particles,
    fireworks,
    typography,
    audio,
    onSceneChange: (sceneObj) => ui?.onSceneChange(sceneObj),
  });

  ui = new UIController({ timeline, audio, arManager, env });

  // Sync quality dropdown to detected device tier
  const qSelect = document.getElementById("quality-select");
  if (qSelect) qSelect.value = capabilities.recommendedQuality;

  // Stage 1: Load initial GLB + Font Geometry with progress percentage
  ui.setLoadingProgress(8, "Detecting AR & GPU Capabilities…");
  await env.loadInitialAssets((pct, msg) => ui.setLoadingProgress(pct, msg));

  ui.setLoadingProgress(82, "Forging Extruded Royal Typography…");
  await typography.loadFonts();

  ui.setLoadingProgress(100, "Latveria Awaits.");
  timeline.applyAtTime(0.0, 0.016);
  ui.hideLoadingScreen();

  // Stage 2: Lazy-load remaining 3D modules (Four Pillars & Royal Monument Core) in background
  setTimeout(() => {
    env.lazyLoadRemainingAssets();
  }, 450);

  window.addEventListener("resize", () => env.resize());

  const clock = new THREE.Clock();
  env.renderer.setAnimationLoop((_timestamp, xrFrame) => {
    const dt = Math.min(0.05, clock.getDelta());
    if (xrFrame) {
      arManager.updateXRFrame(xrFrame);
    }
    timeline.update(dt);
    env.update(dt, timeline.elapsed);
    ui.updateFrame();
    env.render();
  });

  // Expose debug handle for automated validation
  window.__LATVERIA_APP__ = { env, timeline, typography, particles, fireworks, audio, arManager, config: EXPERIENCE_CONFIG };
}

bootstrap().catch((err) => {
  console.error("Failed to initialize Euphoria: Way to Latveria:", err);
  const label = document.getElementById("loading-label");
  if (label) label.textContent = "Initialization error: " + err.message;
});
