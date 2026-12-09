/**
 * Upgraded Cinematic Web Audio API Synthesizer for WAY TO LATVERIA.
 * - Punchy saturated sub-bass drops, stone cracks, metallic gears, energy risers, fireworks & thunder.
 * - Dedicated Post-Reveal Victory Anthem that begins when the 40s 3D reveal finishes!
 */
export class AudioManager {
  constructor() {
    this.ctx = null;
    this.unlocked = false;
    this.soundEnabled = true;

    this.masterGain = null;
    this.sfxGain = null;
    this.musicGain = null;
    this.noiseBuffer = null;
    this.shaper = null;

    this.droneNodes = [];
    this.dronePlaying = false;
    this.introTimer = null;
    this.introPlaying = false;
    this.victoryTimer = null;
    this.victoryPlaying = false;
    this.victoryStep = 0;
  }

  startIntroMusic() {
    if (!this.ctx || !this.unlocked || this.introPlaying) return;
    this.introPlaying = true;
    let step = 0;
    const notes = [146.83, 174.61, 220.0, 293.66, 261.63, 220.0, 174.61, 164.81];
    const tick = () => {
      if (!this.introPlaying || !this.ctx) return;
      const now = this.ctx.currentTime;
      const freq = notes[step % notes.length];
      step++;
      const osc = this.ctx.createOscillator();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(freq, now);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(0.11, now + 0.08);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.85);
      osc.connect(g);
      g.connect(this.musicGain);
      osc.start(now);
      osc.stop(now + 0.9);
    };
    tick();
    this.introTimer = setInterval(tick, 650);
  }

  stopIntroMusic() {
    this.introPlaying = false;
    if (this.introTimer) {
      clearInterval(this.introTimer);
      this.introTimer = null;
    }
  }

  unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();

      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.soundEnabled ? 0.85 : 0;
      this.masterGain.connect(this.ctx.destination);

      this.sfxGain = this.ctx.createGain();
      this.sfxGain.gain.value = 0.92;
      this.sfxGain.connect(this.masterGain);

      this.musicGain = this.ctx.createGain();
      this.musicGain.gain.value = 0.40;
      this.musicGain.connect(this.masterGain);

      this._createNoiseBuffer();
      this._createWarmShaper();
    }
    if (this.ctx.state === "suspended") {
      this.ctx.resume();
    }
    this.unlocked = true;
    if (!this.dronePlaying) {
      this._startAmbientUnderscore();
    }
  }

  _createNoiseBuffer() {
    const sr = this.ctx.sampleRate;
    const len = sr * 3;
    const buf = this.ctx.createBuffer(1, len, sr);
    const data = buf.getChannelData(0);
    let b0 = 0, b1 = 0, b2 = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.997 * b0 + white * 0.029;
      b1 = 0.985 * b1 + white * 0.032;
      b2 = 0.950 * b2 + white * 0.048;
      data[i] = (b0 + b1 + b2 + white * 0.18) * 0.68;
    }
    this.noiseBuffer = buf;
  }

  _createWarmShaper() {
    const curve = new Float32Array(256);
    for (let i = 0; i < 256; i++) {
      const x = (i * 2) / 256 - 1;
      curve[i] = Math.tanh(x * 2.2);
    }
    this.shaper = this.ctx.createWaveShaper();
    this.shaper.curve = curve;
    this.shaper.connect(this.sfxGain);
  }

  setSoundEnabled(enabled) {
    this.soundEnabled = enabled;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(enabled ? 0.85 : 0, this.ctx.currentTime, 0.05);
    }
  }

  _startAmbientUnderscore() {
    if (!this.ctx || !this.unlocked || this.dronePlaying) return;
    this.dronePlaying = true;
    const now = this.ctx.currentTime;
    const filter = this.ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.setValueAtTime(280, now);
    filter.connect(this.musicGain);

    for (const f of [73.42, 110.0, 146.83]) {
      const osc = this.ctx.createOscillator();
      osc.type = f < 100 ? "sawtooth" : "triangle";
      osc.frequency.setValueAtTime(f, now);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(f < 100 ? 0.16 : 0.12, now);
      osc.connect(g);
      g.connect(filter);
      osc.start(now);
      this.droneNodes.push({ osc, g, filter });
    }
  }

  setMusicIntensity(level) {
    if (!this.ctx || this.droneNodes.length === 0) return;
    this.droneNodes[0].filter.frequency.setTargetAtTime(260 + level * 1400, this.ctx.currentTime, 0.35);
  }

  /**
   * Starts the sovereign victory music loop right after the 40s 3D reveal finishes!
   */
  startPostRevealMusic() {
    if (!this.ctx || !this.unlocked || this.victoryPlaying) return;
    this.victoryPlaying = true;
    this.victoryStep = 0;

    // Heroic Latverian brass/synth progression: Dm -> Bb -> C -> Dm/A
    const chords = [
      [146.83, 220.0, 293.66, 349.23], // Dm
      [116.54, 174.61, 233.08, 293.66], // Bb
      [130.81, 196.0, 261.63, 329.63],  // C
      [146.83, 220.0, 293.66, 369.99],  // D major sovereign lift
    ];

    const playBar = () => {
      if (!this.victoryPlaying || !this.ctx) return;
      const now = this.ctx.currentTime;
      const chord = chords[this.victoryStep % chords.length];
      this.victoryStep++;

      const lp = this.ctx.createBiquadFilter();
      lp.type = "lowpass";
      lp.frequency.setValueAtTime(450, now);
      lp.frequency.exponentialRampToValueAtTime(1950, now + 1.1);
      lp.frequency.exponentialRampToValueAtTime(620, now + 3.1);
      lp.connect(this.musicGain);

      for (const freq of chord) {
        const osc = this.ctx.createOscillator();
        osc.type = "sawtooth";
        osc.frequency.setValueAtTime(freq, now);
        const g = this.ctx.createGain();
        g.gain.setValueAtTime(0.001, now);
        g.gain.linearRampToValueAtTime(0.075, now + 0.35);
        g.gain.exponentialRampToValueAtTime(0.001, now + 3.15);
        osc.connect(g);
        g.connect(lp);
        osc.start(now);
        osc.stop(now + 3.2);
      }

      // Subtle royal arpeggio chime over the chord
      chord.forEach((f, idx) => {
        const t0 = now + idx * 0.38;
        const chime = this.ctx.createOscillator();
        chime.type = "triangle";
        chime.frequency.setValueAtTime(f * 2.0, t0);
        const cg = this.ctx.createGain();
        cg.gain.setValueAtTime(0.001, t0);
        cg.gain.linearRampToValueAtTime(0.06, t0 + 0.04);
        cg.gain.exponentialRampToValueAtTime(0.001, t0 + 0.75);
        chime.connect(cg);
        cg.connect(this.musicGain);
        chime.start(t0);
        chime.stop(t0 + 0.8);
      });
    };

    playBar();
    this.victoryTimer = setInterval(playBar, 3200);
  }

  stopPostRevealMusic() {
    this.victoryPlaying = false;
    if (this.victoryTimer) {
      clearInterval(this.victoryTimer);
      this.victoryTimer = null;
    }
  }

  playRumble(duration = 2.6, intensity = 0.85) {
    if (!this.ctx || !this.unlocked) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;

    const lp = this.ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.setValueAtTime(110, now);

    const sub = this.ctx.createOscillator();
    sub.type = "sine";
    sub.frequency.setValueAtTime(48, now);
    sub.frequency.linearRampToValueAtTime(30, now + duration);

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.58 * intensity, now + 0.25);
    g.gain.exponentialRampToValueAtTime(0.001, now + duration);

    src.connect(lp);
    lp.connect(g);
    sub.connect(g);
    g.connect(this.shaper);

    src.start(now);
    sub.start(now);
    src.stop(now + duration);
    sub.stop(now + duration);
  }

  playStoneCrack() {
    if (!this.ctx || !this.unlocked) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const bp = this.ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.setValueAtTime(1150 + Math.random() * 650, now);
    bp.Q.value = 1.8;

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.82, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.34);

    src.connect(bp);
    bp.connect(g);
    g.connect(this.shaper);
    src.start(now, Math.random() * 1.2, 0.38);
  }

  playMachinery(duration = 2.0) {
    if (!this.ctx || !this.unlocked) return;
    const now = this.ctx.currentTime;
    const carrier = this.ctx.createOscillator();
    const mod = this.ctx.createOscillator();
    const modGain = this.ctx.createGain();
    const outGain = this.ctx.createGain();

    carrier.type = "triangle";
    carrier.frequency.setValueAtTime(135, now);
    carrier.frequency.linearRampToValueAtTime(215, now + duration);

    mod.type = "square";
    mod.frequency.setValueAtTime(48, now);
    modGain.gain.setValueAtTime(110, now);

    outGain.gain.setValueAtTime(0.001, now);
    outGain.gain.linearRampToValueAtTime(0.28, now + 0.2);
    outGain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    mod.connect(modGain);
    modGain.connect(carrier.frequency);
    carrier.connect(outGain);
    outGain.connect(this.sfxGain);

    carrier.start(now);
    mod.start(now);
    carrier.stop(now + duration);
    mod.stop(now + duration);
  }

  playEnergyCharge(duration = 2.0) {
    if (!this.ctx || !this.unlocked) return;
    const now = this.ctx.currentTime;
    for (const ratio of [1.0, 1.5, 2.0]) {
      const osc = this.ctx.createOscillator();
      osc.type = "sine";
      osc.frequency.setValueAtTime(240 * ratio, now);
      osc.frequency.exponentialRampToValueAtTime(720 * ratio, now + duration);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(0.16, now + duration * 0.85);
      g.gain.exponentialRampToValueAtTime(0.001, now + duration + 0.18);
      osc.connect(g);
      g.connect(this.sfxGain);
      osc.start(now);
      osc.stop(now + duration + 0.22);
    }
  }

  playBassDrop(strength = 1.0) {
    if (!this.ctx || !this.unlocked) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = "sine";
    osc.frequency.setValueAtTime(138, now);
    osc.frequency.exponentialRampToValueAtTime(28, now + 1.1);

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.95 * strength, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 1.45);

    osc.connect(g);
    g.connect(this.shaper);
    osc.start(now);
    osc.stop(now + 1.5);

    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const lp = this.ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.setValueAtTime(2200, now);
    lp.frequency.exponentialRampToValueAtTime(130, now + 0.85);
    const ng = this.ctx.createGain();
    ng.gain.setValueAtTime(0.60 * strength, now);
    ng.gain.exponentialRampToValueAtTime(0.001, now + 1.0);
    src.connect(lp);
    lp.connect(ng);
    ng.connect(this.shaper);
    src.start(now, 0, 1.05);
  }

  playFireworkLaunch() {
    if (!this.ctx || !this.unlocked) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const bp = this.ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.Q.value = 5.0;
    bp.frequency.setValueAtTime(700, now);
    bp.frequency.exponentialRampToValueAtTime(3200, now + 0.65);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.01, now);
    g.gain.linearRampToValueAtTime(0.24, now + 0.12);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.7);
    src.connect(bp);
    bp.connect(g);
    g.connect(this.sfxGain);
    src.start(now, 0.2, 0.75);
  }

  playFireworkExplosion(type = "golden") {
    if (!this.ctx || !this.unlocked) return;
    const now = this.ctx.currentTime;
    const boom = this.ctx.createOscillator();
    boom.type = "sine";
    boom.frequency.setValueAtTime(type === "emerald" ? 105 : 128, now);
    boom.frequency.exponentialRampToValueAtTime(32, now + 0.42);
    const bg = this.ctx.createGain();
    bg.gain.setValueAtTime(0.72, now);
    bg.gain.exponentialRampToValueAtTime(0.001, now + 0.48);
    boom.connect(bg);
    bg.connect(this.shaper);
    boom.start(now);
    boom.stop(now + 0.5);

    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const hp = this.ctx.createBiquadFilter();
    hp.type = "highpass";
    hp.frequency.setValueAtTime(1250, now);
    const cg = this.ctx.createGain();
    cg.gain.setValueAtTime(0.36, now);
    cg.gain.exponentialRampToValueAtTime(0.001, now + 0.7);
    src.connect(hp);
    hp.connect(cg);
    cg.connect(this.sfxGain);
    src.start(now, Math.random() * 0.5, 0.75);
  }

  playThunder() {
    if (!this.ctx || !this.unlocked) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const lp = this.ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.setValueAtTime(380, now);
    lp.frequency.linearRampToValueAtTime(80, now + 2.2);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.01, now);
    g.gain.linearRampToValueAtTime(0.65, now + 0.16);
    g.gain.exponentialRampToValueAtTime(0.001, now + 2.4);
    src.connect(lp);
    lp.connect(g);
    g.connect(this.shaper);
    src.start(now, 0, 2.5);
  }

  playOrchestralClimax() {
    if (!this.ctx || !this.unlocked) return;
    const now = this.ctx.currentTime;
    const chord = [73.42, 110.0, 146.83, 185.0, 220.0, 293.66];
    const lp = this.ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.setValueAtTime(320, now);
    lp.frequency.exponentialRampToValueAtTime(2600, now + 2.0);
    lp.connect(this.sfxGain);

    for (const f of chord) {
      const osc = this.ctx.createOscillator();
      osc.type = "sawtooth";
      osc.frequency.setValueAtTime(f, now);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(0.12, now + 0.9);
      g.gain.exponentialRampToValueAtTime(0.001, now + 4.4);
      osc.connect(g);
      g.connect(lp);
      osc.start(now);
      osc.stop(now + 4.5);
    }
  }

  playRuneNote(pillarIndex = 0, isError = false) {
    if (!this.ctx || !this.unlocked) return;
    const now = this.ctx.currentTime;
    const notes = [293.66, 369.99, 440.0, 587.33];
    const freq = isError ? 110.0 : notes[pillarIndex % notes.length];

    const osc = this.ctx.createOscillator();
    const osc2 = this.ctx.createOscillator();
    osc.type = isError ? "sawtooth" : "triangle";
    osc2.type = "sine";
    osc.frequency.setValueAtTime(freq, now);
    osc2.frequency.setValueAtTime(isError ? 103.8 : freq * 2.0, now);

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(isError ? 0.36 : 0.45, now + 0.03);
    g.gain.exponentialRampToValueAtTime(0.001, now + (isError ? 0.42 : 0.62));

    osc.connect(g);
    osc2.connect(g);
    g.connect(this.sfxGain);
    osc.start(now);
    osc2.start(now);
    osc.stop(now + 0.66);
    osc2.stop(now + 0.66);
  }

  playCannonLaunch() {
    if (!this.ctx || !this.unlocked) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = "sine";
    osc.frequency.setValueAtTime(380, now);
    osc.frequency.exponentialRampToValueAtTime(68, now + 0.25);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.48, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
    osc.connect(g);
    g.connect(this.shaper);
    osc.start(now);
    osc.stop(now + 0.3);
  }

  playRepulsorBlast() {
    if (!this.ctx || !this.unlocked) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = "sawtooth";
    osc.frequency.setValueAtTime(880, now);
    osc.frequency.exponentialRampToValueAtTime(160, now + 0.22);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.28, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.25);
    osc.connect(g);
    g.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.26);
  }
}
