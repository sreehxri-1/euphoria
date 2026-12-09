import { EXPERIENCE_CONFIG } from "../config/experienceConfig.js";

function formatTime(sec) {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${r < 10 ? "0" : ""}${r}`;
}

/**
 * Coordinates the Loading Screen, Opening Interface, Scene HUD, Timeline Scrubber,
 * Audio Controls, Quality Selector, and AR Placement UI.
 */
export class UIController {
  constructor({ timeline, audio, arManager, env }) {
    this.timeline = timeline;
    this.audio = audio;
    this.arManager = arManager;
    this.env = env;

    this.el = {
      loadingScreen: document.getElementById("loading-screen"),
      loadingPct: document.getElementById("loading-pct"),
      loadingBar: document.getElementById("loading-bar-fill"),
      loadingLabel: document.getElementById("loading-label"),
      introOverlay: document.getElementById("opening-overlay"),
      btnExpAR: document.getElementById("btn-exp-ar"),
      btnWatch3D: document.getElementById("btn-watch-3d"),
      btnReplayOpen: document.getElementById("btn-replay-open"),
      hud: document.getElementById("hud-overlay"),
      sceneBadge: document.getElementById("scene-badge"),
      btnPlayPause: document.getElementById("btn-play-pause"),
      btnReplayHud: document.getElementById("btn-replay-hud"),
      scrubber: document.getElementById("timeline-scrubber"),
      timeReadout: document.getElementById("time-readout"),
      btnSound: document.getElementById("btn-sound-toggle"),
      btnMusic: document.getElementById("btn-music-toggle"),
      volSlider: document.getElementById("volume-slider"),
      qualitySelect: document.getElementById("quality-select"),
      btnEnterARHud: document.getElementById("btn-enter-ar-hud"),
      arBar: document.getElementById("ar-controls-bar"),
      arHint: document.getElementById("ar-hint-text"),
      btnArPlace: document.getElementById("btn-ar-place"),
      btnArReposition: document.getElementById("btn-ar-reposition"),
      arScaleSlider: document.getElementById("ar-scale-slider"),
      btnArExit: document.getElementById("btn-ar-exit"),
      quickLookLink: document.getElementById("ios-quicklook-link"),
      arErrorToast: document.getElementById("ar-error-toast"),
    };

    this._bindEvents();
  }

  setLoadingProgress(pct, label) {
    const clamped = Math.max(0, Math.min(100, Math.round(pct)));
    if (this.el.loadingPct) this.el.loadingPct.textContent = `${clamped}%`;
    if (this.el.loadingBar) this.el.loadingBar.style.width = `${clamped}%`;
    if (label && this.el.loadingLabel) this.el.loadingLabel.textContent = label;
  }

  hideLoadingScreen() {
    if (this.el.loadingScreen) {
      this.el.loadingScreen.classList.add("fade-out");
      setTimeout(() => {
        this.el.loadingScreen.style.display = "none";
      }, 450);
    }
  }

  showToast(msg) {
    if (!this.el.arErrorToast) return;
    this.el.arErrorToast.textContent = msg;
    this.el.arErrorToast.classList.add("show");
    setTimeout(() => this.el.arErrorToast.classList.remove("show"), 4500);
  }

  _bindEvents() {
    const start3D = () => {
      this.audio.unlock();
      this.el.introOverlay.classList.add("hidden");
      this.el.hud.classList.add("visible");
      this.timeline.replay();
      this._syncPlayButton();
    };

    this.el.btnWatch3D?.addEventListener("click", start3D);
    this.el.btnReplayOpen?.addEventListener("click", start3D);

    const launchAR = async () => {
      this.audio.unlock();
      try {
        await this.arManager.enterAR();
        this.el.introOverlay.classList.add("hidden");
        this.el.hud.classList.add("visible");
        this.timeline.replay();
        this._syncPlayButton();
      } catch (err) {
        this.showToast("AR unavailable (" + err.message + "). Switching to 3D Browser Mode.");
        start3D();
      }
    };

    this.el.btnExpAR?.addEventListener("click", launchAR);
    this.el.btnEnterARHud?.addEventListener("click", launchAR);

    this.el.btnPlayPause?.addEventListener("click", () => {
      this.audio.unlock();
      if (this.timeline.playing) this.timeline.pause();
      else this.timeline.start();
      this._syncPlayButton();
    });

    this.el.btnReplayHud?.addEventListener("click", () => {
      this.audio.unlock();
      this.timeline.replay();
      this._syncPlayButton();
    });

    this.el.scrubber?.addEventListener("input", (e) => {
      this.audio.unlock();
      const val = parseFloat(e.target.value);
      this.timeline.seek(val);
    });

    this.el.btnSound?.addEventListener("click", () => {
      this.audio.unlock();
      const next = !this.audio.soundEnabled;
      this.audio.setSoundEnabled(next);
      this.el.btnSound.textContent = next ? "SFX: ON" : "SFX: OFF";
      this.el.btnSound.classList.toggle("active", next);
    });

    this.el.btnMusic?.addEventListener("click", () => {
      this.audio.unlock();
      const next = !this.audio.musicEnabled;
      this.audio.setMusicEnabled(next);
      this.el.btnMusic.textContent = next ? "Music: ON" : "Music: OFF";
      this.el.btnMusic.classList.toggle("active", next);
    });

    this.el.volSlider?.addEventListener("input", (e) => {
      this.audio.unlock();
      this.audio.setMasterVolume(parseFloat(e.target.value));
    });

    this.el.qualitySelect?.addEventListener("change", (e) => {
      this.env.setQuality(e.target.value);
    });

    this.el.btnArPlace?.addEventListener("click", () => this.arManager.placeAtReticle());
    this.el.btnArReposition?.addEventListener("click", () => this.arManager.enableReposition());
    this.el.arScaleSlider?.addEventListener("input", (e) => this.arManager.setScale(parseFloat(e.target.value)));
    this.el.btnArExit?.addEventListener("click", () => this.arManager.exitAR());
  }

  _syncPlayButton() {
    if (!this.el.btnPlayPause) return;
    this.el.btnPlayPause.textContent = this.timeline.playing ? "Pause" : "Play";
    this.el.btnPlayPause.classList.toggle("active", this.timeline.playing);
  }

  onSceneChange(sceneObj) {
    if (this.el.sceneBadge) {
      this.el.sceneBadge.textContent = sceneObj.name;
    }
  }

  onARStateChange(state) {
    const inAR = state.mode !== "3d";
    if (this.el.arBar) this.el.arBar.style.display = inAR ? "flex" : "none";
    if (this.el.btnEnterARHud) this.el.btnEnterARHud.style.display = inAR ? "none" : "inline-flex";

    if (this.el.arHint) {
      if (state.mode === "webxr") {
        this.el.arHint.textContent = state.placed
          ? "Anchored on surface • Scale or Reposition anytime"
          : state.hasHit
          ? "Surface detected! Tap 'Place Kingdom' or tap screen"
          : "Scan a horizontal floor or table slowly…";
      } else if (state.mode === "camera-ar") {
        this.el.arHint.textContent = "Camera AR Active • Tap screen to reposition & use Scale slider";
      }
    }
    if (this.el.quickLookLink) {
      this.el.quickLookLink.style.display = state.supportsQuickLook ? "inline-flex" : "none";
      if (state.quickLookUrl) this.el.quickLookLink.href = state.quickLookUrl;
    }
  }

  updateFrame() {
    if (this.el.scrubber && document.activeElement !== this.el.scrubber) {
      this.el.scrubber.value = this.timeline.time.toFixed(2);
    }
    if (this.el.timeReadout) {
      this.el.timeReadout.textContent = `${formatTime(this.timeline.time)} / ${formatTime(EXPERIENCE_CONFIG.totalDuration)}`;
    }
  }
}
