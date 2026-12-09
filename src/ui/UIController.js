import { EXPERIENCE_CONFIG } from "../config/experienceConfig.js";

function formatTime(sec) {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${r < 10 ? "0" : ""}${r}`;
}

/**
 * Coordinates Opening Screen, Loading Screen, Docked AR Controls,
 * Cinematic Timeline HUD, Audio Controls, and the Two Distinct AR Games.
 */
export class UIController {
  constructor({ timeline, audio, arManager, gameManager, env }) {
    this.timeline = timeline;
    this.audio = audio;
    this.arManager = arManager;
    this.gameManager = gameManager;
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
      btnOpenGameSiege: document.getElementById("btn-open-game-siege"),
      btnOpenGameRunes: document.getElementById("btn-open-game-runes"),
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
      btnGameSiegeHud: document.getElementById("btn-game-siege-hud"),
      btnGameRunesHud: document.getElementById("btn-game-runes-hud"),
      btnGameExitHud: document.getElementById("btn-game-exit-hud"),
      arBar: document.getElementById("ar-controls-bar"),
      arHint: document.getElementById("ar-hint-text"),
      btnArPlace: document.getElementById("btn-ar-place"),
      btnArReposition: document.getElementById("btn-ar-reposition"),
      arScaleSlider: document.getElementById("ar-scale-slider"),
      btnArExit: document.getElementById("btn-ar-exit"),
      quickLookLink: document.getElementById("ios-quicklook-link"),
      sceneViewerLink: document.getElementById("android-sceneviewer-link"),
      arErrorToast: document.getElementById("ar-error-toast"),
      gameBar: document.getElementById("game-hud-bar"),
      gameTitle: document.getElementById("game-hud-title"),
      gameScore: document.getElementById("game-score"),
      gameCombo: document.getElementById("game-combo"),
      gameInfo: document.getElementById("game-info"),
      gameTimer: document.getElementById("game-timer"),
      gameHighScore: document.getElementById("game-highscore"),
      btnGameStrike: document.getElementById("btn-game-strike"),
      gameModal: document.getElementById("game-result-modal"),
      gameResultTitle: document.getElementById("game-result-title"),
      gameResultStats: document.getElementById("game-result-stats"),
      btnGameAgain: document.getElementById("btn-game-again"),
      btnGameBackShow: document.getElementById("btn-game-back-show"),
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
      this.gameManager.stopGame();
      this.el.introOverlay.classList.add("hidden");
      this.el.hud.classList.add("visible");
      this.timeline.replay();
      this.syncPlayButton();
    };

    this.el.btnWatch3D?.addEventListener("click", start3D);
    this.el.btnReplayOpen?.addEventListener("click", start3D);

    const launchAR = async () => {
      this.audio.unlock();
      this.el.introOverlay.classList.add("hidden");
      this.el.hud.classList.add("visible");
      this.timeline.seek(0);
      this.timeline.pause();
      this.syncPlayButton();
      try {
        const mode = await this.arManager.enterAR();
        if (mode === "simulated-ar") {
          this.showToast("Surface AR Studio active — click the green grid to place the Kingdom.");
        }
      } catch (err) {
        this.showToast("Could not enter AR (" + err.message + ").");
      }
    };

    this.el.btnExpAR?.addEventListener("click", launchAR);
    this.el.btnEnterARHud?.addEventListener("click", launchAR);

    const startGame = async (mode) => {
      this.audio.unlock();
      this.el.introOverlay.classList.add("hidden");
      this.el.hud.classList.add("visible");
      await this.env.lazyLoadRemainingAssets();
      this.timeline.seek(44.5);
      this.timeline.pause();
      this.syncPlayButton();
      if (this.arManager.mode !== "3d" && !this.arManager.placed) {
        this.arManager.placeAtReticle();
      }
      this.gameManager.startGame(mode);
    };

    this.el.btnOpenGameSiege?.addEventListener("click", () => startGame("siege"));
    this.el.btnOpenGameRunes?.addEventListener("click", () => startGame("runes"));
    this.el.btnGameSiegeHud?.addEventListener("click", () => startGame("siege"));
    this.el.btnGameRunesHud?.addEventListener("click", () => startGame("runes"));
    this.el.btnGameExitHud?.addEventListener("click", () => {
      this.gameManager.stopGame();
      this.timeline.replay();
      this.syncPlayButton();
    });
    this.el.btnGameStrike?.addEventListener("click", () => this.gameManager.fireCenterStrike());
    this.el.btnGameAgain?.addEventListener("click", () => {
      this.el.gameModal.classList.remove("open");
      this.gameManager.startGame(this.gameManager.gameMode);
    });
    this.el.btnGameBackShow?.addEventListener("click", () => {
      this.el.gameModal.classList.remove("open");
      this.gameManager.stopGame();
      this.timeline.replay();
      this.syncPlayButton();
    });

    this.el.btnPlayPause?.addEventListener("click", () => {
      this.audio.unlock();
      if (this.timeline.playing) this.timeline.pause();
      else this.timeline.start();
      this.syncPlayButton();
    });

    this.el.btnReplayHud?.addEventListener("click", () => {
      this.audio.unlock();
      this.gameManager.stopGame();
      this.timeline.replay();
      this.syncPlayButton();
    });

    this.el.scrubber?.addEventListener("input", (e) => {
      this.audio.unlock();
      this.gameManager.stopGame();
      this.timeline.seek(parseFloat(e.target.value));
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

  syncPlayButton() {
    if (!this.el.btnPlayPause) return;
    this.el.btnPlayPause.textContent = this.timeline.playing ? "Pause" : "Play";
    this.el.btnPlayPause.classList.toggle("active", this.timeline.playing);
  }

  onSceneChange(sceneObj) {
    if (this.el.sceneBadge && !this.gameManager.active) {
      this.el.sceneBadge.textContent = sceneObj.name;
    }
  }

  onARStateChange(state) {
    const inAR = state.mode !== "3d";
    if (this.el.arBar) this.el.arBar.style.display = inAR ? "flex" : "none";
    if (this.el.btnEnterARHud) this.el.btnEnterARHud.style.display = inAR ? "none" : "inline-flex";
    if (this.el.arScaleSlider && state.scale) this.el.arScaleSlider.value = String(state.scale);

    if (this.el.arHint) {
      if (state.mode === "webxr") {
        this.el.arHint.textContent = state.placed
          ? "Anchored on surface • Pinch/Slide to scale"
          : state.hasHit
          ? "Floor locked! Tap 'Place Kingdom' or tap floor"
          : "Radar scanning floor… tap 'Place Kingdom' anytime";
      } else if (state.mode === "camera-ar") {
        this.el.arHint.textContent = state.placed
          ? "Camera AR Active • Drag to rotate"
          : "Aim radar at floor/table and tap 'Place Kingdom'";
      } else if (state.mode === "simulated-ar") {
        this.el.arHint.textContent = state.placed
          ? "Surface AR Ready • Orbit or Scale"
          : "Click green surface grid or 'Place Kingdom'";
      }
    }

    if (this.el.quickLookLink) {
      this.el.quickLookLink.style.display = inAR && state.supportsQuickLook ? "inline-flex" : "none";
      if (state.quickLookUrl) this.el.quickLookLink.href = state.quickLookUrl;
    }
    if (this.el.sceneViewerLink) {
      this.el.sceneViewerLink.style.display = inAR && state.isAndroid ? "inline-flex" : "none";
      if (state.sceneViewerUrl) this.el.sceneViewerLink.href = state.sceneViewerUrl;
    }
  }

  onGameUpdate(state) {
    if (!this.el.gameBar) return;
    this.el.gameBar.style.display = state.active ? "flex" : "none";
    if (this.el.btnGameExitHud) this.el.btnGameExitHud.style.display = state.active ? "inline-flex" : "none";
    if (this.el.btnGameSiegeHud) this.el.btnGameSiegeHud.classList.toggle("active", state.active && state.mode === "siege");
    if (this.el.btnGameRunesHud) this.el.btnGameRunesHud.classList.toggle("active", state.active && state.mode === "runes");

    if (state.active) {
      if (this.el.sceneBadge) {
        this.el.sceneBadge.textContent = state.mode === "siege" ? "AR GAME • SIEGEBREAKER" : "AR GAME • ARCANE RUNES";
      }
      if (this.el.gameTitle) this.el.gameTitle.textContent = state.mode === "siege" ? "SIEGEBREAKER" : "ARCANE RUNES";
      if (this.el.gameScore) this.el.gameScore.textContent = `Score: ${state.score}`;
      if (this.el.gameCombo) this.el.gameCombo.textContent = `x${state.combo}`;
      if (this.el.gameTimer) this.el.gameTimer.textContent = `${Math.ceil(state.timeLeft)}s`;
      if (this.el.gameHighScore) this.el.gameHighScore.textContent = `Best: ${state.highScore}`;

      if (this.el.gameInfo) {
        if (state.mode === "siege") {
          this.el.gameInfo.textContent = `Wave ${state.round} • Tap targets to fire Plasma Meteors!`;
        } else {
          this.el.gameInfo.textContent =
            state.phase === "watch"
              ? `Round ${state.round}: Watch Pillar Beams…`
              : state.phase === "input"
              ? `Round ${state.round}: Tap Pillars (${state.step}/${state.seqLen})`
              : `Round ${state.round} Cleared!`;
        }
      }
      if (this.el.btnGameStrike) {
        this.el.btnGameStrike.style.display = state.mode === "siege" ? "inline-flex" : "none";
      }

      if (state.gameOver && this.el.gameModal) {
        this.el.gameResultTitle.textContent = state.event === "victory" ? "LATVERIA CONQUERED!" : "TIME EXPIRED!";
        this.el.gameResultStats.textContent = `Final Score: ${state.score}  •  Best: ${state.highScore}`;
        this.el.gameModal.classList.add("open");
      }
    } else if (this.el.gameModal) {
      this.el.gameModal.classList.remove("open");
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
