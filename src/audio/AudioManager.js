/**
 * Independent Web Audio API Synthesizer & Sound Engine for WAY TO LATVERIA.
 * Audio initializes and begins ONLY after explicit user interaction.
 */
export class AudioManager {
  constructor() {
    this.ctx = null;
    this.unlocked = false;
    this.soundEnabled = true;
    this.musicEnabled = true;
    this.masterVolume = 0.8;

    this.masterGain = null;
    this.sfxGain = null;
    this.musicGain = null;
    this.noiseBuffer = null;
    this.musicNodes = [];
    this.musicPlaying = false;
  }

  unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();

      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.soundEnabled ? this.masterVolume : 0;
      this.masterGain.connect(this.ctx.destination);

      this.sfxGain = this.ctx.createGain();
      this.sfxGain.gain.value = 0.9;
      this.sfxGain.connect(this.masterGain);

      this.musicGain = this.ctx.createGain();
      this.musicGain.gain.value = this.musicEnabled ? 0.36 : 0;
      this.musicGain.connect(this.masterGain);

      this._createNoiseBuffer();
    }
    if (this.ctx.state === "suspended") {
      this.ctx.resume();
    }
    this.unlocked = true;
    if (this.musicEnabled && !this.musicPlaying) {
      this.startBackgroundMusic();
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
      data[i] = (b0 + b1 + b2 + white * 0.18) * 0.65;
    }
    this.noiseBuffer = buf;
  }

  setMasterVolume(v) {
    this.masterVolume = Math.max(0, Math.min(1, v));
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.soundEnabled ? this.masterVolume : 0, this.ctx.currentTime, 0.04);
    }
  }

  setSoundEnabled(enabled) {
    this.soundEnabled = enabled;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(enabled ? this.masterVolume : 0, this.ctx.currentTime, 0.05);
    }
  }

  setMusicEnabled(enabled) {
    this.musicEnabled = enabled;
    if (this.musicGain && this.ctx) {
      this.musicGain.gain.setTargetAtTime(enabled ? 0.36 : 0, this.ctx.currentTime, 0.15);
    }
    if (enabled && this.unlocked && !this.musicPlaying) {
      this.startBackgroundMusic();
    }
  }

  startBackgroundMusic() {
    if (!this.ctx || !this.unlocked || this.musicPlaying) return;
    this.musicPlaying = true;
    const now = this.ctx.currentTime;

    // Dark royal D-minor orchestral drone + evolving harmonic fifths
    const freqs = [73.42, 110.0, 146.83, 220.0]; // D2, A2, D3, A3
    const filter = this.ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.setValueAtTime(340, now);
    filter.connect(this.musicGain);

    for (const f of freqs) {
      const osc = this.ctx.createOscillator();
      osc.type = f < 100 ? "sawtooth" : "triangle";
      osc.frequency.setValueAtTime(f, now);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(f < 100 ? 0.22 : 0.14, now);
      osc.connect(g);
      g.connect(filter);
      osc.start(now);
      this.musicNodes.push({ osc, g, filter });
    }
  }

  setMusicIntensity(level) {
    if (!this.ctx || this.musicNodes.length === 0) return;
    const f = this.musicNodes[0].filter;
    f.frequency.setTargetAtTime(320 + level * 1450, this.ctx.currentTime, 0.4);
  }

  // 1. Deep Underground Rumbling
  playRumble(duration = 3.2, intensity = 0.85) {
    if (!this.ctx || !this.unlocked) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;

    const lp = this.ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.setValueAtTime(95, now);

    const sub = this.ctx.createOscillator();
    sub.type = "sine";
    sub.frequency.setValueAtTime(42, now);
    sub.frequency.linearRampToValueAtTime(32, now + duration);

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.55 * intensity, now + 0.4);
    g.gain.exponentialRampToValueAtTime(0.001, now + duration);

    src.connect(lp);
    lp.connect(g);
    sub.connect(g);
    g.connect(this.sfxGain);

    src.start(now);
    sub.start(now);
    src.stop(now + duration);
    sub.stop(now + duration);
  }

  // 2. Stone Cracking
  playStoneCrack() {
    if (!this.ctx || !this.unlocked) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const bp = this.ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.setValueAtTime(950 + Math.random() * 650, now);
    bp.Q.value = 1.6;

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.75, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.38);

    src.connect(bp);
    bp.connect(g);
    g.connect(this.sfxGain);
    src.start(now, Math.random() * 1.2, 0.42);
  }

  // 3. Metallic Machinery
  playMachinery(duration = 2.4) {
    if (!this.ctx || !this.unlocked) return;
    const now = this.ctx.currentTime;
    const carrier = this.ctx.createOscillator();
    const mod = this.ctx.createOscillator();
    const modGain = this.ctx.createGain();
    const outGain = this.ctx.createGain();

    carrier.type = "triangle";
    carrier.frequency.setValueAtTime(125, now);
    carrier.frequency.linearRampToValueAtTime(185, now + duration);

    mod.type = "square";
    mod.frequency.setValueAtTime(42, now);
    modGain.gain.setValueAtTime(95, now);

    outGain.gain.setValueAtTime(0.001, now);
    outGain.gain.linearRampToValueAtTime(0.28, now + 0.25);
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

  // 4. Magical Energy Charging
  playEnergyCharge(duration = 2.8) {
    if (!this.ctx || !this.unlocked) return;
    const now = this.ctx.currentTime;
    for (const ratio of [1.0, 1.5, 2.0]) {
      const osc = this.ctx.createOscillator();
      osc.type = "sine";
      osc.frequency.setValueAtTime(220 * ratio, now);
      osc.frequency.exponentialRampToValueAtTime(660 * ratio, now + duration);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(0.14, now + duration * 0.85);
      g.gain.exponentialRampToValueAtTime(0.001, now + duration + 0.2);
      osc.connect(g);
      g.connect(this.sfxGain);
      osc.start(now);
      osc.stop(now + duration + 0.25);
    }
  }

  // 5 & 6. Cinematic Bass Drop + Explosion Impact
  playBassDrop(strength = 1.0) {
    if (!this.ctx || !this.unlocked) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = "sine";
    osc.frequency.setValueAtTime(125, now);
    osc.frequency.exponentialRampToValueAtTime(28, now + 1.15);

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.95 * strength, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 1.55);

    osc.connect(g);
    g.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 1.6);

    // Impact transient noise burst
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const lp = this.ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.setValueAtTime(1800, now);
    lp.frequency.exponentialRampToValueAtTime(140, now + 0.9);
    const ng = this.ctx.createGain();
    ng.gain.setValueAtTime(0.55 * strength, now);
    ng.gain.exponentialRampToValueAtTime(0.001, now + 1.1);
    src.connect(lp);
    lp.connect(ng);
    ng.connect(this.sfxGain);
    src.start(now, 0, 1.2);
  }

  // 7. Firework Launch
  playFireworkLaunch() {
    if (!this.ctx || !this.unlocked) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const bp = this.ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.Q.value = 4.5;
    bp.frequency.setValueAtTime(600, now);
    bp.frequency.exponentialRampToValueAtTime(2800, now + 0.72);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.01, now);
    g.gain.linearRampToValueAtTime(0.24, now + 0.15);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.8);
    src.connect(bp);
    bp.connect(g);
    g.connect(this.sfxGain);
    src.start(now, 0.2, 0.85);
  }

  // 8. Firework Explosion
  playFireworkExplosion(type = "golden") {
    if (!this.ctx || !this.unlocked) return;
    const now = this.ctx.currentTime;
    const boom = this.ctx.createOscillator();
    boom.type = "sine";
    boom.frequency.setValueAtTime(type === "emerald" ? 95 : 115, now);
    boom.frequency.exponentialRampToValueAtTime(34, now + 0.45);
    const bg = this.ctx.createGain();
    bg.gain.setValueAtTime(0.65, now);
    bg.gain.exponentialRampToValueAtTime(0.001, now + 0.52);
    boom.connect(bg);
    bg.connect(this.sfxGain);
    boom.start(now);
    boom.stop(now + 0.55);

    // Crackle tail
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const hp = this.ctx.createBiquadFilter();
    hp.type = "highpass";
    hp.frequency.setValueAtTime(1100, now);
    const cg = this.ctx.createGain();
    cg.gain.setValueAtTime(0.32, now);
    cg.gain.exponentialRampToValueAtTime(0.001, now + 0.75);
    src.connect(hp);
    hp.connect(cg);
    cg.connect(this.sfxGain);
    src.start(now, Math.random() * 0.5, 0.8);
  }

  // 9. Thunder
  playThunder() {
    if (!this.ctx || !this.unlocked) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const lp = this.ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.setValueAtTime(340, now);
    lp.frequency.linearRampToValueAtTime(85, now + 2.6);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.01, now);
    g.gain.linearRampToValueAtTime(0.62, now + 0.18);
    g.gain.exponentialRampToValueAtTime(0.001, now + 2.8);
    src.connect(lp);
    lp.connect(g);
    g.connect(this.sfxGain);
    src.start(now, 0, 2.9);
  }

  // 10. Final Orchestral Climax Chord
  playOrchestralClimax() {
    if (!this.ctx || !this.unlocked) return;
    const now = this.ctx.currentTime;
    // D major/power triumph swell (D2, A2, D3, F#3, A3, D4)
    const chord = [73.42, 110.0, 146.83, 185.0, 220.0, 293.66];
    const lp = this.ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.setValueAtTime(280, now);
    lp.frequency.exponentialRampToValueAtTime(2400, now + 2.4);
    lp.connect(this.sfxGain);

    for (const f of chord) {
      const osc = this.ctx.createOscillator();
      osc.type = "sawtooth";
      osc.frequency.setValueAtTime(f, now);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(0.11, now + 1.2);
      g.gain.exponentialRampToValueAtTime(0.001, now + 5.5);
      osc.connect(g);
      g.connect(lp);
      osc.start(now);
      osc.stop(now + 5.6);
    }
  }

  // Musical harmonic chime for Arcane Runes pillar puzzle (D4, F#4, A4, D5)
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
    g.gain.linearRampToValueAtTime(isError ? 0.35 : 0.42, now + 0.03);
    g.gain.exponentialRampToValueAtTime(0.001, now + (isError ? 0.45 : 0.65));

    osc.connect(g);
    osc2.connect(g);
    g.connect(this.sfxGain);
    osc.start(now);
    osc2.start(now);
    osc.stop(now + 0.7);
    osc2.stop(now + 0.7);
  }

  // Plasma cannon launch for Siegebreaker game
  playCannonLaunch() {
    if (!this.ctx || !this.unlocked) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = "sine";
    osc.frequency.setValueAtTime(340, now);
    osc.frequency.exponentialRampToValueAtTime(75, now + 0.28);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.45, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.30);
    osc.connect(g);
    g.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.32);
  }
}
