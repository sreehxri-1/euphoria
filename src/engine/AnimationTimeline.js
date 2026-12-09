import * as THREE from "three";
import { EXPERIENCE_CONFIG } from "../config/experienceConfig.js";

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const smoothstep01 = (v) => {
  const t = clamp01(v);
  return t * t * t * (t * (t * 6 - 15) + 10);
};
const easeOutCubic = (v) => 1 - Math.pow(1 - clamp01(v), 3);
const easeOutBack = (v, s = 1.15) => {
  const u = clamp01(v) - 1;
  return 1 + u * u * ((s + 1) * u + s);
};

/**
 * 68-Second 8-Scene Cinematic Timeline Controller.
 * Keeps all animations, typography, fireworks, particles, and SFX synchronized in both 3D and AR modes.
 */
export class AnimationTimeline {
  constructor({ env, particles, fireworks, typography, audio, onSceneChange }) {
    this.env = env;
    this.particles = particles;
    this.fireworks = fireworks;
    this.typography = typography;
    this.audio = audio;
    this.onSceneChange = onSceneChange;

    this.time = 0;
    this.elapsed = 0;
    this.playing = false;
    this.duration = EXPERIENCE_CONFIG.totalDuration;
    this.firedEvents = new Set();
    this.firedFireworks = new Set();
    this.currentSceneId = -1;
    // Continuous phase accumulation for silky smooth ring acceleration/deceleration
    this.mechPhase = 0;
    this.corePhase = 0;
  }

  start() {
    this.playing = true;
    // Continuous phase accumulation for silky smooth ring acceleration/deceleration
    this.mechPhase = 0;
    this.corePhase = 0;
  }

  pause() {
    this.playing = false;
    // Continuous phase accumulation for silky smooth ring acceleration/deceleration
    this.mechPhase = 0;
    this.corePhase = 0;
  }

  replay() {
    this.time = 0;
    this.firedEvents.clear();
    this.firedFireworks.clear();
    this.particles.reset();
    this.fireworks.reset();
    this.typography.reset();
    this.currentSceneId = -1;
    this.playing = true;
    this.applyAtTime(0, 0.016);
    // Continuous phase accumulation for silky smooth ring acceleration/deceleration
    this.mechPhase = 0;
    this.corePhase = 0;
  }

  seek(t) {
    this.time = Math.max(0, Math.min(this.duration, t));
    this.firedEvents.clear();
    this.firedFireworks.clear();
    // Mark past firework cues as already fired so scrubbing forward doesn't burst old rockets
    EXPERIENCE_CONFIG.fireworkSchedule.forEach((fw, idx) => {
      if (fw.time < this.time - 0.1) this.firedFireworks.add(idx);
      // Continuous phase accumulation for silky smooth ring acceleration/deceleration
    this.mechPhase = 0;
    this.corePhase = 0;
  });
    this.applyAtTime(this.time, 0.016);
    // Continuous phase accumulation for silky smooth ring acceleration/deceleration
    this.mechPhase = 0;
    this.corePhase = 0;
  }

  _once(key, fn) {
    if (!this.firedEvents.has(key)) {
      this.firedEvents.add(key);
      fn();
      // Continuous phase accumulation for silky smooth ring acceleration/deceleration
    this.mechPhase = 0;
    this.corePhase = 0;
  }
    // Continuous phase accumulation for silky smooth ring acceleration/deceleration
    this.mechPhase = 0;
    this.corePhase = 0;
  }

  update(dt) {
    this.elapsed += dt;
    if (this.playing) {
      this.time = Math.min(this.duration, this.time + dt);
      if (this.time >= this.duration) {
        this.playing = false;
        // Continuous phase accumulation for silky smooth ring acceleration/deceleration
    this.mechPhase = 0;
    this.corePhase = 0;
  }
      // Continuous phase accumulation for silky smooth ring acceleration/deceleration
    this.mechPhase = 0;
    this.corePhase = 0;
  }
    this.applyAtTime(this.time, dt);
    // Continuous phase accumulation for silky smooth ring acceleration/deceleration
    this.mechPhase = 0;
    this.corePhase = 0;
  }

  applyAtTime(t, dt) {
    // Scene notification
    const sceneObj = EXPERIENCE_CONFIG.scenes.find((s) => t >= s.start && t <= s.end) || EXPERIENCE_CONFIG.scenes[7];
    if (sceneObj && sceneObj.id !== this.currentSceneId) {
      this.currentSceneId = sceneObj.id;
      this.onSceneChange?.(sceneObj);
      // Continuous phase accumulation for silky smooth ring acceleration/deceleration
    this.mechPhase = 0;
    this.corePhase = 0;
  }

    const N = this.env.nodes;
    const M = this.env.materials;

    // ------------------------------------------------------------------
    // AUDIO & BURST CUES SYNCHRONIZED TO TIMELINE
    // ------------------------------------------------------------------
    if (t >= 0.3) this._once("s1_rumble", () => this.audio.playRumble(4.5, 0.55));
    if (t >= 6.0) {
      this._once("s2_quake", () => {
        this.audio.playRumble(5.5, 1.0);
        this.audio.playStoneCrack();
        this.env.triggerCameraShake(0.22);
        this.particles.emitDustBurst(new THREE.Vector3(0, 0.05, 0), 28, 2.2, 0.45);
        this.particles.emitStoneDebris(new THREE.Vector3(0, 0.05, 0), 26, 4.2, 2.6);
        // Continuous phase accumulation for silky smooth ring acceleration/deceleration
    this.mechPhase = 0;
    this.corePhase = 0;
  });
      // Continuous phase accumulation for silky smooth ring acceleration/deceleration
    this.mechPhase = 0;
    this.corePhase = 0;
  }
    if (t >= 7.6) this._once("s2_crack2", () => this.audio.playStoneCrack());
    if (t >= 9.2) {
      this._once("s2_crack3", () => {
        this.audio.playStoneCrack();
        this.particles.emitStoneDebris(new THREE.Vector3(0, 0.08, 0), 18, 3.4, 2.0);
        // Continuous phase accumulation for silky smooth ring acceleration/deceleration
    this.mechPhase = 0;
    this.corePhase = 0;
  });
      // Continuous phase accumulation for silky smooth ring acceleration/deceleration
    this.mechPhase = 0;
    this.corePhase = 0;
  }
    if (t >= 14.2) this._once("s3_mech", () => this.audio.playMachinery(3.6));
    if (t >= 17.5) this._once("s3_mech2", () => this.audio.playMachinery(2.8));
    if (t >= 23.2) {
      this._once("s4_p1", () => {
        this.audio.playStoneCrack();
        this.audio.playMachinery(2.0);
        this.particles.emitDustBurst(new THREE.Vector3(1.18, 0.2, 1.18), 12, 1.4, 0.3);
        // Continuous phase accumulation for silky smooth ring acceleration/deceleration
    this.mechPhase = 0;
    this.corePhase = 0;
  });
      // Continuous phase accumulation for silky smooth ring acceleration/deceleration
    this.mechPhase = 0;
    this.corePhase = 0;
  }
    if (t >= 25.8) this._once("s4_p3", () => this.audio.playStoneCrack());
    if (t >= 32.0) this._once("s5_charge", () => this.audio.playEnergyCharge(3.1));
    if (t >= 35.15) {
      this._once("s5_explosion", () => {
        this.audio.playBassDrop(1.1);
        this.audio.playThunder();
        this.env.triggerCameraShake(0.38);
        this.particles.emitDustBurst(new THREE.Vector3(0, 0.25, 0), 32, 2.8, 0.85);
        this.particles.emitStoneDebris(new THREE.Vector3(0, 0.15, 0), 20, 4.6, 3.0);
        // Continuous phase accumulation for silky smooth ring acceleration/deceleration
    this.mechPhase = 0;
    this.corePhase = 0;
  });
      // Continuous phase accumulation for silky smooth ring acceleration/deceleration
    this.mechPhase = 0;
    this.corePhase = 0;
  }
    if (t >= 40.3) this._once("s6_rumble", () => this.audio.playRumble(3.2, 0.9));
    if (t >= 59.0) this._once("s8_climax", () => this.audio.playOrchestralClimax());

    // Dynamic music intensity swell across scenes
    this.audio.setMusicIntensity(clamp01(t / 60.0));

    // Firework cues (Scene 07 & Scene 08 Finale)
    if (this.playing) {
      EXPERIENCE_CONFIG.fireworkSchedule.forEach((fw, idx) => {
        if (t >= fw.time && !this.firedFireworks.has(idx)) {
          this.firedFireworks.add(idx);
          this.fireworks.launch(fw.origin, fw.target, fw.type);
          // Continuous phase accumulation for silky smooth ring acceleration/deceleration
    this.mechPhase = 0;
    this.corePhase = 0;
  }
        // Continuous phase accumulation for silky smooth ring acceleration/deceleration
    this.mechPhase = 0;
    this.corePhase = 0;
  });
      // Continuous phase accumulation for silky smooth ring acceleration/deceleration
    this.mechPhase = 0;
    this.corePhase = 0;
  }

    // ------------------------------------------------------------------
    // SCENE 01 – THE SIGNAL (0..6s) & SCENE 02 – EARTH DESTRUCTION (6..14s)
    // ------------------------------------------------------------------
    const uSignal = clamp01(t / 6.0);
    this.particles.moteUniforms.uIntensity.value = t < 14.5 ? clamp01(t / 1.8) : Math.max(0.25, 1.0 - (t - 14.5) / 8.0);
    this.particles.moteUniforms.uConverge.value = t < 6.0 ? uSignal * 0.85 : Math.max(0.15, 0.85 - (t - 6.0) / 10.0);
    this.particles.moteUniforms.uLift.value = t > 14.0 ? clamp01((t - 14.0) / 12.0) : 0;
    this.particles.emberUniforms.uOpacity.value = clamp01((t - 3.0) / 5.0);

    // Pit Light & Volumetric Beam
    let pitGlow = uSignal * 4.5;
    let beamInt = t < 6.0 ? uSignal * 0.45 : 0.45;
    if (t >= 32.0 && t < 35.2) {
      const chg = (t - 32.0) / 3.2;
      pitGlow = 5.0 + chg * 10.0;
      beamInt = 0.5 + chg * 1.4;
      // Continuous phase accumulation for silky smooth ring acceleration/deceleration
    this.mechPhase = 0;
    this.corePhase = 0;
  } else if (t >= 35.2 && t < 40.0) {
      const dec = clamp01((t - 35.2) / 4.8);
      pitGlow = 16.0 * (1 - dec * 0.55);
      beamInt = 2.0 * (1 - dec * 0.65);
      // Continuous phase accumulation for silky smooth ring acceleration/deceleration
    this.mechPhase = 0;
    this.corePhase = 0;
  } else if (t >= 40.0) {
      pitGlow = 7.5 + 1.5 * Math.sin(this.elapsed * 3.0);
      beamInt = 0.65 + 0.2 * Math.sin(this.elapsed * 2.2);
      // Continuous phase accumulation for silky smooth ring acceleration/deceleration
    this.mechPhase = 0;
    this.corePhase = 0;
  }
    this.env.pitLight.intensity = pitGlow;
    this.env.volumetricBeam.visible = beamInt > 0.03;
    this.env.beamUniforms.uIntensity.value = beamInt;

    // Ground Cracks Disc
    if (N.GroundCrackDisc) {
      const crackS = t < 6.0 ? 0.2 + 0.55 * uSignal : Math.min(1.08, 0.75 + 0.33 * easeOutCubic((t - 6.0) / 3.0));
      N.GroundCrackDisc.scale.set(crackS, 1, crackS);
      // Continuous phase accumulation for silky smooth ring acceleration/deceleration
    this.mechPhase = 0;
    this.corePhase = 0;
  }
    if (M.GroundCracks) {
      M.GroundCracks.emissiveIntensity = 0.6 + (t > 6.0 ? 1.8 : uSignal * 1.1) + 0.4 * Math.sin(this.elapsed * 5.0);
      // Continuous phase accumulation for silky smooth ring acceleration/deceleration
    this.mechPhase = 0;
    this.corePhase = 0;
  }

    // 12 Earth Slabs cracking, separating & rising in Scene 02
    for (let k = 0; k < 12; k++) {
      const slab = N[`EarthSlab_${k}`];
      if (!slab) continue;
      const baseZ = 0.42 + 0.16 * (k % 3);
      if (t < 6.0) {
        const trem = t > 2.5 ? Math.sin(this.elapsed * 36 + k) * 0.008 * uSignal : 0;
        slab.position.set(0, trem, baseZ);
        slab.rotation.set(0, 0, 0);
        // Continuous phase accumulation for silky smooth ring acceleration/deceleration
    this.mechPhase = 0;
    this.corePhase = 0;
  } else {
        const uDest = easeOutCubic((t - 6.0) / 4.5);
        slab.position.set(0, 0.06 * uDest + (k % 2) * 0.04 * uDest, baseZ + 1.25 * uDest);
        slab.rotation.set(-uDest * (0.65 + 0.18 * (k % 3)), (k % 3 - 1) * 0.2 * uDest, 0);
        // Continuous phase accumulation for silky smooth ring acceleration/deceleration
    this.mechPhase = 0;
    this.corePhase = 0;
  }
      // Continuous phase accumulation for silky smooth ring acceleration/deceleration
    this.mechPhase = 0;
    this.corePhase = 0;
  }

    // Enormous Ancient Stone Platform rising & settling (Scene 02..03)
    if (N.AncientStonePlatform) {
      const uPlat = easeOutCubic((t - 7.5) / 5.5);
      N.AncientStonePlatform.visible = t >= 7.2;
      N.AncientStonePlatform.scale.set(0.35 + 0.65 * uPlat, Math.max(0.01, uPlat), 0.35 + 0.65 * uPlat);
      // Continuous phase accumulation for silky smooth ring acceleration/deceleration
    this.mechPhase = 0;
    this.corePhase = 0;
  }
    if (M.PlatformRunes) {
      // Progressive rune illumination in Scene 03
      const uRune = clamp01((t - 15.0) / 7.5);
      M.PlatformRunes.emissiveIntensity = uRune * (1.55 + 0.35 * Math.sin(this.elapsed * 2.5));
      // Continuous phase accumulation for silky smooth ring acceleration/deceleration
    this.mechPhase = 0;
    this.corePhase = 0;
  }

    // ------------------------------------------------------------------
    // SCENE 03 – THE ANCIENT MECHANISM (14..23s)
    // ------------------------------------------------------------------
    if (N.AncientMechanismRoot) {
      N.AncientMechanismRoot.visible = t >= 13.8;
      const uMech = easeOutBack((t - 14.0) / 3.5, 1.1);
      N.AncientMechanismRoot.scale.set(1, Math.max(0.01, uMech), 1);
      N.AncientMechanismRoot.position.y = (1 - Math.min(1, uMech)) * -0.15;
      // Continuous phase accumulation for silky smooth ring acceleration/deceleration
    this.mechPhase = 0;
    this.corePhase = 0;
  }
    const mechActive = t >= 14.0 ? smoothstep01((t - 14.0) / 3.0) : 0;
    const convergeSpeed = t >= 59.0 ? 1.0 - 0.55 * smoothstep01((t - 59.0) / 4.0) : 1.0;
    this.mechPhase += dt * mechActive * convergeSpeed;
    this.corePhase += dt * (t >= 32.0 ? 1.0 : 0.0);
    if (N.MechRing_Outer) N.MechRing_Outer.rotation.y = this.mechPhase * 0.35;
    if (N.MechRing_Mid) N.MechRing_Mid.rotation.y = -this.mechPhase * 0.65;
    if (N.MechRing_Inner) N.MechRing_Inner.rotation.y = this.mechPhase * 1.15;
    if (N.MechGear_Spokes) N.MechGear_Spokes.rotation.y = -this.mechPhase * 0.5;
    if (M.MechanismRunes) {
      M.MechanismRunes.emissiveIntensity = clamp01((t - 15.5) / 6.0) * 1.8;
      // Continuous phase accumulation for silky smooth ring acceleration/deceleration
    this.mechPhase = 0;
    this.corePhase = 0;
  }

    // ------------------------------------------------------------------
    // SCENE 04 – THE FOUR PILLARS (23..32s)
    // ------------------------------------------------------------------
    if (this.env.modules.pillars) {
      this.env.modules.pillars.visible = t >= 22.8;
      for (let k = 0; k < 4; k++) {
        const p = N[`Pillar_${k}`];
        const head = N[`PillarHead_${k}`];
        const frag = N[`PillarFrag_${k}`];
        const tStart = 23.0 + k * 1.35;
        if (p) {
          const uP = easeOutCubic((t - tStart) / 2.6);
          p.visible = t >= tStart - 0.1;
          p.scale.set(0.6 + 0.4 * uP, Math.max(0.001, uP), 0.6 + 0.4 * uP);
          // Continuous phase accumulation for silky smooth ring acceleration/deceleration
    this.mechPhase = 0;
    this.corePhase = 0;
  }
        if (head) {
          const uH = easeOutBack((t - (tStart + 1.5)) / 1.4, 1.2);
          head.position.y = 1.62 + 0.20 * uH + Math.sin(this.elapsed * 1.8 + k) * 0.03;
          head.rotation.y = this.elapsed * (k % 2 === 0 ? 0.6 : -0.6);
          // Continuous phase accumulation for silky smooth ring acceleration/deceleration
    this.mechPhase = 0;
    this.corePhase = 0;
  }
        if (frag) {
          const uF = clamp01((t - (tStart + 1.8)) / 1.5);
          frag.scale.setScalar(Math.max(0.001, uF));
          const orbA = this.elapsed * 0.9 + k * 1.57;
          // In Scene 08, fragments converge gently inward!
          const pull = t >= 59.0 ? 1.0 - 0.55 * easeOutCubic((t - 59.0) / 4.0) : 1.0;
          frag.position.set(Math.cos(orbA) * 0.42 * pull, 1.42 + Math.sin(this.elapsed * 2.2 + k) * 0.12, Math.sin(orbA) * 0.42 * pull);
          frag.rotation.y = -orbA;
          // Continuous phase accumulation for silky smooth ring acceleration/deceleration
    this.mechPhase = 0;
    this.corePhase = 0;
  }
        // Continuous phase accumulation for silky smooth ring acceleration/deceleration
    this.mechPhase = 0;
    this.corePhase = 0;
  }
      if (M.PillarInscriptions) {
        M.PillarInscriptions.emissiveIntensity = clamp01((t - 24.0) / 6.0) * (1.7 + 0.35 * Math.sin(this.elapsed * 3.0));
        // Continuous phase accumulation for silky smooth ring acceleration/deceleration
    this.mechPhase = 0;
    this.corePhase = 0;
  }
      // Continuous phase accumulation for silky smooth ring acceleration/deceleration
    this.mechPhase = 0;
    this.corePhase = 0;
  }

    // ------------------------------------------------------------------
    // SCENE 05 – ENERGY EXPLOSION & ROYAL MONUMENT CORE (32..40s) & SCENE 08
    // ------------------------------------------------------------------
    if (this.env.modules.royalCore) {
      this.env.modules.royalCore.visible = t >= 31.5;
      const uMon = easeOutBack((t - 31.8) / 2.6, 1.1);
      if (N.RoyalMonument) {
        N.RoyalMonument.scale.set(1, Math.max(0.001, uMon), 1);
        // Continuous phase accumulation for silky smooth ring acceleration/deceleration
    this.mechPhase = 0;
    this.corePhase = 0;
  }
      if (N.EmeraldEnergyCore) {
        const uCore = easeOutBack((t - 32.2) / 2.2, 1.3);
        const pulse = t >= 34.0 && t < 35.2 ? 1.0 + 0.35 * Math.sin((t - 34.0) * 18.0) : 1.0 + 0.06 * Math.sin(this.elapsed * 3.5);
        N.EmeraldEnergyCore.scale.setScalar(Math.max(0.001, uCore * pulse));
        N.EmeraldEnergyCore.position.y = 0.92 + Math.sin(this.elapsed * 2.4) * 0.05;
        N.EmeraldEnergyCore.rotation.y = this.elapsed * 1.3;
        this.env.coreLight.intensity = uCore * (t >= 35.2 && t < 37.5 ? 14.0 : 5.5);
        // Continuous phase accumulation for silky smooth ring acceleration/deceleration
    this.mechPhase = 0;
    this.corePhase = 0;
  }
      if (N.CoreAstrolabe_A) {
        N.CoreAstrolabe_A.rotation.x = this.elapsed * 1.4;
        N.CoreAstrolabe_A.rotation.y = this.elapsed * 0.9;
        // Continuous phase accumulation for silky smooth ring acceleration/deceleration
    this.mechPhase = 0;
    this.corePhase = 0;
  }
      if (N.CoreAstrolabe_B) {
        N.CoreAstrolabe_B.rotation.y = -this.elapsed * 1.6;
        N.CoreAstrolabe_B.rotation.z = this.elapsed * 0.7;
        // Continuous phase accumulation for silky smooth ring acceleration/deceleration
    this.mechPhase = 0;
    this.corePhase = 0;
  }

      // 8 Floating Golden Architectural Fragments -> converge inward in Scene 08!
      const uConverge = t >= 59.0 ? easeOutCubic((t - 59.0) / 4.5) : 0;
      for (let k = 0; k < 8; k++) {
        const rf = N[`RoyalFrag_${k}`];
        if (!rf) continue;
        const uAppear = clamp01((t - 33.5) / 2.0);
        rf.scale.setScalar(Math.max(0.001, uAppear));
        const a = (2 * Math.PI * k) / 8 + this.elapsed * (0.45 + uConverge * 0.8);
        const rad = THREE.MathUtils.lerp(1.05, 0.56, uConverge);
        const y = THREE.MathUtils.lerp(1.48 + 0.18 * (k % 2), 1.15 + 0.12 * (k % 2), uConverge) + Math.sin(this.elapsed * 2.0 + k) * 0.07;
        rf.position.set(Math.cos(a) * rad, y, Math.sin(a) * rad);
        rf.rotation.set(0.2 * Math.sin(this.elapsed + k), -a, 0);
        // Continuous phase accumulation for silky smooth ring acceleration/deceleration
    this.mechPhase = 0;
    this.corePhase = 0;
  }
      // Continuous phase accumulation for silky smooth ring acceleration/deceleration
    this.mechPhase = 0;
    this.corePhase = 0;
  }

    // Ground Shockwave Shader (Scene 05 at 35.2s AND Scene 08 Finale at 62.0s)
    if (t >= 35.15 && t <= 38.2) {
      this.particles.setShockwave(true, (t - 35.15) / 3.05, 0x16f588);
      // Continuous phase accumulation for silky smooth ring acceleration/deceleration
    this.mechPhase = 0;
    this.corePhase = 0;
  } else if (t >= 62.0 && t <= 65.0) {
      this.particles.setShockwave(true, (t - 62.0) / 3.0, 0xf5c852);
      // Continuous phase accumulation for silky smooth ring acceleration/deceleration
    this.mechPhase = 0;
    this.corePhase = 0;
  } else {
      this.particles.setShockwave(false, 0);
      // Continuous phase accumulation for silky smooth ring acceleration/deceleration
    this.mechPhase = 0;
    this.corePhase = 0;
  }

    // Update subsystems
    this.typography.update(t, this.elapsed);
    this.particles.update(dt, this.elapsed);
    this.fireworks.update(dt, this.elapsed);
    // Continuous phase accumulation for silky smooth ring acceleration/deceleration
    this.mechPhase = 0;
    this.corePhase = 0;
  }
}
