/**
 * Single-Bar Minimal UI Controller:
 * - No center bars, no Play/Pause button (only Reset & Play).
 * - Includes inline AR Scale slider in the single bottom bar + Reset Position lock flow.
 */
export class UIController {
  constructor({ timeline, audio, arManager, gameManager, env, loadingVideo }) {
    this.timeline = timeline;
    this.audio = audio;
    this.arManager = arManager;
    this.gameManager = gameManager;
    this.env = env;
    this.loadingVideo = loadingVideo;

    this.el = {
      loadingScreen: document.getElementById("loading-screen"),
      loadingPct: document.getElementById("loading-pct"),
      loadingBar: document.getElementById("loading-bar-fill"),
      loadingLabel: document.getElementById("loading-label"),
      btnIntroAudio: document.getElementById("btn-intro-audio"),
      introOverlay: document.getElementById("opening-overlay"),
      btnExpAR: document.getElementById("btn-exp-ar"),
      btnWatch3D: document.getElementById("btn-watch-3d"),
      btnReplayOpen: document.getElementById("btn-replay-open"),
      hud: document.getElementById("hud-overlay"),
      statusBadge: document.getElementById("scene-badge"),
      // Single Bottom Bar Buttons
      btnAR: document.getElementById("btn-bar-ar"),
      btnPlaceOrReset: document.getElementById("btn-bar-place-reset"),
      scaleWrap: document.getElementById("btn-bar-scale-wrap"),
      scaleSlider: document.getElementById("ar-scale-slider"),
      scaleReadout: document.getElementById("ar-scale-val"),
      btnResetPlay: document.getElementById("btn-bar-reset-play"),
      btnGameSiege: document.getElementById("btn-bar-siege"),
      btnGameRunes: document.getElementById("btn-bar-runes"),
      btnGameDoom: document.getElementById("btn-bar-doomsday"),
      btnBackShow: document.getElementById("btn-bar-back-show"),
      btnSound: document.getElementById("btn-bar-sound"),
      quickLookLink: document.getElementById("ios-quicklook-link"),
      // Game Result Modal
      gameModal: document.getElementById("game-result-modal"),
      gameResultTitle: document.getElementById("game-result-title"),
      gameResultStats: document.getElementById("game-result-stats"),
      btnGameAgain: document.getElementById("btn-game-again"),
      btnGameBackShow: document.getElementById("btn-game-back-show"),
      toast: document.getElementById("ar-error-toast"),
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
        this.loadingVideo?.stop();
        this.el.loadingScreen.style.display = "none";
      }, 450);
    }
  }

  showToast(msg) {
    if (!this.el.toast) return;
    this.el.toast.textContent = msg;
    this.el.toast.classList.add("show");
    setTimeout(() => this.el.toast.classList.remove("show"), 4000);
  }

  _bindEvents() {
    // Allow unlocking intro music immediately on loading screen click/tap
    const unlockIntroAudio = () => {
      this.audio.unlock();
      this.audio.startIntroMusic();
      if (this.el.btnIntroAudio) {
        this.el.btnIntroAudio.textContent = "Intro Music Playing";
        this.el.btnIntroAudio.classList.add("active");
      }
    };
    this.el.loadingScreen?.addEventListener("pointerdown", unlockIntroAudio, { once: true });
    this.el.btnIntroAudio?.addEventListener("click", unlockIntroAudio);

    const start3D = () => {
      this.audio.unlock();
      this.audio.stopIntroMusic();
      this.gameManager.stopGame();
      this.el.introOverlay.classList.add("hidden");
      this.el.hud.classList.add("visible");
      this.timeline.replay();
    };

    this.el.btnWatch3D?.addEventListener("click", start3D);
    this.el.btnReplayOpen?.addEventListener("click", start3D);

    const toggleAR = async () => {
      this.audio.unlock();
      this.audio.stopIntroMusic();
      this.el.introOverlay.classList.add("hidden");
      this.el.hud.classList.add("visible");
      if (this.arManager.mode !== "3d") {
        await this.arManager.exitAR();
        return;
      }
      this.timeline.seek(0);
      this.timeline.pause();
      try {
        const mode = await this.arManager.enterAR();
        if (mode === "simulated-ar") {
          this.showToast("Click the green surface grid or tap Place to lock Kingdom.");
        }
      } catch (err) {
        this.showToast("AR error: " + err.message);
      }
    };

    this.el.btnExpAR?.addEventListener("click", toggleAR);
    this.el.btnAR?.addEventListener("click", toggleAR);

    this.el.btnPlaceOrReset?.addEventListener("click", () => {
      this.audio.unlock();
      if (this.arManager.placed && !this.arManager.repositioning) {
        this.arManager.resetPosition();
      } else {
        this.arManager.placeAtReticle();
      }
    });

    this.el.scaleSlider?.addEventListener("input", (e) => {
      const val = parseFloat(e.target.value);
      this.arManager.setScale(val);
    });

    this.el.btnResetPlay?.addEventListener("click", () => {
      this.audio.unlock();
      this.audio.stopIntroMusic();
      this.gameManager.stopGame();
      this.timeline.replay();
    });

    const launchGame = async (mode) => {
      this.audio.unlock();
      this.audio.stopIntroMusic();
      this.el.introOverlay.classList.add("hidden");
      this.el.hud.classList.add("visible");
      await this.env.lazyLoadRemainingAssets();
      this.timeline.seek(38.0);
      this.timeline.pause();
      if (this.arManager.mode !== "3d" && !this.arManager.placed) {
        this.arManager.placeAtReticle();
      }
      this.gameManager.startGame(mode);
    };

    this.el.btnGameSiege?.addEventListener("click", () => launchGame("siege"));
    this.el.btnGameRunes?.addEventListener("click", () => launchGame("runes"));
    this.el.btnGameDoom?.addEventListener("click", () => launchGame("doomsday"));

    const backToShow = () => {
      this.el.gameModal.classList.remove("open");
      this.gameManager.stopGame();
      this.timeline.replay();
    };
    this.el.btnBackShow?.addEventListener("click", backToShow);
    this.el.btnGameBackShow?.addEventListener("click", backToShow);
    this.el.btnGameAgain?.addEventListener("click", () => {
      this.el.gameModal.classList.remove("open");
      this.gameManager.startGame(this.gameManager.gameMode);
    });

    this.el.btnSound?.addEventListener("click", () => {
      this.audio.unlock();
      const next = !this.audio.soundEnabled;
      this.audio.setSoundEnabled(next);
      this.el.btnSound.textContent = next ? "Sound: ON" : "Sound: OFF";
      this.el.btnSound.classList.toggle("active", next);
    });
  }

  onSceneChange(sceneObj) {
    if (this.el.statusBadge && !this.gameManager.active) {
      this.el.statusBadge.textContent = sceneObj.name;
    }
  }

  onARStateChange(state) {
    const inAR = state.mode !== "3d";
    if (this.el.btnAR) {
      this.el.btnAR.textContent = inAR ? "Exit AR" : "AR Mode";
      this.el.btnAR.classList.toggle("btn-danger", inAR);
    }
    if (this.el.btnPlaceOrReset) {
      this.el.btnPlaceOrReset.style.display = inAR ? "inline-flex" : "none";
      if (state.placed && !state.repositioning) {
        this.el.btnPlaceOrReset.textContent = "Reset Position";
        this.el.btnPlaceOrReset.className = "bar-btn btn-gold";
      } else {
        this.el.btnPlaceOrReset.textContent = "Place";
        this.el.btnPlaceOrReset.className = "bar-btn btn-emerald";
      }
    }
    if (this.el.scaleWrap) {
      this.el.scaleWrap.style.display = inAR ? "inline-flex" : "none";
    }
    if (this.el.scaleSlider && state.scale !== undefined) {
      this.el.scaleSlider.value = String(state.scale.toFixed(2));
    }
    if (this.el.scaleReadout && state.scale !== undefined) {
      this.el.scaleReadout.textContent = `${state.scale.toFixed(2)}x`;
    }
    if (this.el.quickLookLink) {
      this.el.quickLookLink.style.display = inAR && state.supportsQuickLook ? "inline-flex" : "none";
      if (state.quickLookUrl) this.el.quickLookLink.href = state.quickLookUrl;
    }
    if (inAR && !this.gameManager.active && this.el.statusBadge) {
      this.el.statusBadge.textContent = state.placed
        ? "AR LOCKED • Use Reset Position to move"
        : state.hasHit
        ? "FLOOR LOCKED • Tap Place"
        : "SCANNING SURFACE…";
    }
  }

  onGameUpdate(state) {
    if (this.el.btnBackShow) this.el.btnBackShow.style.display = state.active ? "inline-flex" : "none";
    this.el.btnGameSiege?.classList.toggle("active", state.active && state.mode === "siege");
    this.el.btnGameRunes?.classList.toggle("active", state.active && state.mode === "runes");
    this.el.btnGameDoom?.classList.toggle("active", state.active && state.mode === "doomsday");

    if (state.active && this.el.statusBadge) {
      const tStr = `${Math.ceil(state.timeLeft)}s`;
      if (state.mode === "siege") {
        this.el.statusBadge.textContent = `SIEGEBREAKER • Wave ${state.round} • Score ${state.score} (x${state.combo}) • ${tStr} • Touch screen to fire!`;
      } else if (state.mode === "runes") {
        const hint =
          state.phase === "watch"
            ? "Watch Pillars…"
            : state.phase === "input"
            ? `Tap Pillars (${state.step}/${state.seqLen})`
            : "Round Clear!";
        this.el.statusBadge.textContent = `ARCANE RUNES • ${hint} • Score ${state.score} • ${tStr}`;
      } else {
        this.el.statusBadge.textContent = `AVENGERS: DOOMSDAY • Surge ${state.surgeCharge}% • Rift ${state.riftIntegrity}% • Score ${state.score} • ${tStr}`;
      }

      if (state.gameOver && this.el.gameModal) {
        this.el.gameResultTitle.textContent =
          state.mode === "doomsday" && state.event === "victory"
            ? "DOOMSDAY AVERTED!"
            : state.event === "victory"
            ? "LATVERIA CONQUERED!"
            : "MISSION COMPLETE";
        this.el.gameResultStats.textContent = `Score: ${state.score}  •  Best: ${state.highScore}`;
        this.el.gameModal.classList.add("open");
      }
    } else if (!state.active && this.el.gameModal) {
      this.el.gameModal.classList.remove("open");
    }
  }
}
