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
 * 40-Second 8-Scene Cinematic Timeline Controller.
 * Triggers post-reveal victory music when t reaches 40s and keeps the awakened Kingdom alive smoothly.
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
    this.revealCompleted = false;
    this.duration = EXPERIENCE_CONFIG.totalDuration; // 40.0s
    this.firedEvents = new Set();
    this.firedFireworks = new Set();
    this.currentSceneId = -1;
    this.mechPhase = 0;
  }

  start() {
    this.playing = true;
  }

  pause() {
    this.playing = false;
  }

  replay() {
    this.time = 0;
    this.revealCompleted = false;
    this.firedEvents.clear();
    this.firedFireworks.clear();
    this.particles.reset();
    this.fireworks.reset();
    this.typography.reset();
    this.audio.stopPostRevealMusic();
    this.currentSceneId = -1;
    this.mechPhase = 0;
    this.playing = true;
    this.applyAtTime(0, 0.016);
  }

  seek(t) {
    this.time = Math.max(0, Math.min(this.duration, t));
    this.firedEvents.clear();
    this.firedFireworks.clear();
    EXPERIENCE_CONFIG.fireworkSchedule.forEach((fw, idx) => {
      if (fw.time < this.time - 0.1) this.firedFireworks.add(idx);
    });
    this.applyAtTime(this.time, 0.016);
  }

  _once(key, fn) {
    if (!this.firedEvents.has(key)) {
      this.firedEvents.add(key);
      fn();
    }
  }

  update(dt) {
    this.elapsed += dt;
    if (this.playing) {
      this.time = Math.min(this.duration, this.time + dt);
      if (this.time >= this.duration && !this.revealCompleted) {
        this.revealCompleted = true;
        this.playing = false;
        this.audio.startPostRevealMusic();
      }
    }
    this.applyAtTime(this.time, dt);
  }

  applyAtTime(t, dt) {
    const sceneObj = EXPERIENCE_CONFIG.scenes.find((s) => t >= s.start && t <= s.end) || EXPERIENCE_CONFIG.scenes[7];
    if (sceneObj && sceneObj.id !== this.currentSceneId) {
      this.currentSceneId = sceneObj.id;
      this.onSceneChange?.(sceneObj);
    }

    const N = this.env.nodes;
    const M = this.env.materials;

    // Synchronized 40s Audio & FX Cues
    if (t >= 0.25) this._once("s1_rumble", () => this.audio.playRumble(3.0, 0.6));
    if (t >= 3.5) {
      this._once("s2_quake", () => {
        this.audio.playRumble(3.6, 1.0);
        this.audio.playStoneCrack();
        this.env.triggerCameraShake(0.22);
        this.particles.emitDustBurst(new THREE.Vector3(0, 0.05, 0), 26, 2.2, 0.45);
        this.particles.emitStoneDebris(new THREE.Vector3(0, 0.05, 0), 24, 4.0, 2.4);
      });
    }
    if (t >= 5.2) this._once("s2_crack2", () => this.audio.playStoneCrack());
    if (t >= 8.6) this._once("s3_mech", () => this.audio.playMachinery(2.8));
    if (t >= 14.0) {
      this._once("s4_p1", () => {
        this.audio.playStoneCrack();
        this.audio.playMachinery(1.8);
      });
    }
    if (t >= 19.5) this._once("s5_charge", () => this.audio.playEnergyCharge(1.8));
    if (t >= 21.2) {
      this._once("s5_explosion", () => {
        this.audio.playBassDrop(1.1);
        this.audio.playThunder();
        this.env.triggerCameraShake(0.35);
        this.particles.emitDustBurst(new THREE.Vector3(0, 0.25, 0), 30, 2.7, 0.85);
        this.particles.emitStoneDebris(new THREE.Vector3(0, 0.15, 0), 18, 4.5, 2.9);
      });
    }
    if (t >= 24.5) this._once("s6_rumble", () => this.audio.playRumble(2.4, 0.9));
    if (t >= 35.5) this._once("s8_climax", () => this.audio.playOrchestralClimax());

    this.audio.setMusicIntensity(clamp01(t / 36.0));

    if (this.playing) {
      EXPERIENCE_CONFIG.fireworkSchedule.forEach((fw, idx) => {
        if (t >= fw.time && !this.firedFireworks.has(idx)) {
          this.firedFireworks.add(idx);
          this.fireworks.launch(fw.origin, fw.target, fw.type);
        }
      });
    }

    // SCENE 01 & 02 (0..8.5s)
    const uSignal = smoothstep01(t / 3.5);
    this.particles.moteUniforms.uIntensity.value = t < 9.0 ? smoothstep01(t / 1.2) : Math.max(0.28, 1.0 - (t - 9.0) / 5.0);
    this.particles.moteUniforms.uConverge.value = t < 3.5 ? uSignal * 0.85 : Math.max(0.18, 0.85 - (t - 3.5) / 6.0);
    this.particles.moteUniforms.uLift.value = t > 8.5 ? smoothstep01((t - 8.5) / 8.0) : 0;
    this.particles.emberUniforms.uOpacity.value = smoothstep01((t - 2.0) / 3.5);

    let pitGlow = uSignal * 4.5;
    let beamInt = t < 3.5 ? uSignal * 0.45 : 0.45;
    if (t >= 19.5 && t < 21.2) {
      const chg = (t - 19.5) / 1.7;
      pitGlow = 5.0 + chg * 10.0;
      beamInt = 0.5 + chg * 1.4;
    } else if (t >= 21.2 && t < 24.5) {
      const dec = smoothstep01((t - 21.2) / 3.3);
      pitGlow = 15.5 * (1 - dec * 0.52);
      beamInt = 1.9 * (1 - dec * 0.62);
    } else if (t >= 24.5) {
      pitGlow = 7.5 + 1.5 * Math.sin(this.elapsed * 3.0);
      beamInt = 0.65 + 0.2 * Math.sin(this.elapsed * 2.2);
    }
    this.env.pitLight.intensity = pitGlow;
    this.env.volumetricBeam.visible = beamInt > 0.03;
    this.env.beamUniforms.uIntensity.value = beamInt;

    if (N.GroundCrackDisc) {
      const crackS = t < 3.5 ? 0.2 + 0.55 * uSignal : Math.min(1.08, 0.75 + 0.33 * easeOutCubic((t - 3.5) / 2.2));
      N.GroundCrackDisc.scale.set(crackS, 1, crackS);
    }
    if (M.GroundCracks) {
      M.GroundCracks.emissiveIntensity = 0.6 + (t > 3.5 ? 1.8 : uSignal * 1.1) + 0.4 * Math.sin(this.elapsed * 5.0);
    }

    for (let k = 0; k < 12; k++) {
      const slab = N[`EarthSlab_${k}`];
      if (!slab) continue;
      const baseZ = 0.42 + 0.16 * (k % 3);
      if (t < 3.5) {
        const trem = t > 1.4 ? Math.sin(this.elapsed * 36 + k) * 0.008 * uSignal : 0;
        slab.position.set(0, trem, baseZ);
        slab.rotation.set(0, 0, 0);
      } else {
        const uDest = easeOutCubic((t - 3.5) / 3.2);
        slab.position.set(0, 0.06 * uDest + (k % 2) * 0.04 * uDest, baseZ + 1.25 * uDest);
        slab.rotation.set(-uDest * (0.65 + 0.18 * (k % 3)), (k % 3 - 1) * 0.2 * uDest, 0);
      }
    }

    if (N.AncientStonePlatform) {
      const uPlat = easeOutCubic((t - 4.5) / 3.8);
      N.AncientStonePlatform.visible = t >= 4.2;
      N.AncientStonePlatform.scale.set(0.35 + 0.65 * uPlat, Math.max(0.01, uPlat), 0.35 + 0.65 * uPlat);
    }
    if (M.PlatformRunes) {
      const uRune = smoothstep01((t - 9.0) / 4.8);
      M.PlatformRunes.emissiveIntensity = uRune * (1.6 + 0.35 * Math.sin(this.elapsed * 2.5));
    }

    // SCENE 03 (8.5..14.0s)
    if (N.AncientMechanismRoot) {
      N.AncientMechanismRoot.visible = t >= 8.3;
      const uMech = easeOutBack((t - 8.5) / 2.5, 1.05);
      N.AncientMechanismRoot.scale.set(1, Math.max(0.01, uMech), 1);
      N.AncientMechanismRoot.position.y = (1 - Math.min(1, uMech)) * -0.15;
    }
    const mechActive = t >= 8.5 ? smoothstep01((t - 8.5) / 2.0) : 0;
    const convergeSpeed = t >= 35.5 ? 1.0 - 0.45 * smoothstep01((t - 35.5) / 2.5) : 1.0;
    this.mechPhase += dt * mechActive * convergeSpeed;
    if (N.MechRing_Outer) N.MechRing_Outer.rotation.y = this.mechPhase * 0.38;
    if (N.MechRing_Mid) N.MechRing_Mid.rotation.y = -this.mechPhase * 0.72;
    if (N.MechRing_Inner) N.MechRing_Inner.rotation.y = this.mechPhase * 1.25;
    if (N.MechGear_Spokes) N.MechGear_Spokes.rotation.y = -this.mechPhase * 0.55;
    if (M.MechanismRunes) {
      M.MechanismRunes.emissiveIntensity = smoothstep01((t - 9.5) / 4.0) * 1.85;
    }

    // SCENE 04 (14.0..19.5s)
    if (this.env.modules.pillars) {
      this.env.modules.pillars.visible = t >= 13.8;
      for (let k = 0; k < 4; k++) {
        const p = N[`Pillar_${k}`];
        const head = N[`PillarHead_${k}`];
        const frag = N[`PillarFrag_${k}`];
        const tStart = 14.0 + k * 0.85;
        if (p) {
          const uP = easeOutCubic((t - tStart) / 1.8);
          p.visible = t >= tStart - 0.1;
          p.scale.set(0.6 + 0.4 * uP, Math.max(0.001, uP), 0.6 + 0.4 * uP);
        }
        if (head) {
          const uH = easeOutBack((t - (tStart + 0.9)) / 1.0, 1.15);
          head.position.y = 1.66 + 0.22 * uH + Math.sin(this.elapsed * 1.8 + k) * 0.03;
          head.rotation.y = this.elapsed * (k % 2 === 0 ? 0.65 : -0.65);
        }
        if (frag) {
          const uF = smoothstep01((t - (tStart + 1.1)) / 1.1);
          frag.scale.setScalar(Math.max(0.001, uF));
          const orbA = this.elapsed * 0.95 + k * 1.57;
          const pull = t >= 35.5 ? 1.0 - 0.45 * smoothstep01((t - 35.5) / 2.8) : 1.0;
          frag.position.set(Math.cos(orbA) * 0.44 * pull, 1.44 + Math.sin(this.elapsed * 2.2 + k) * 0.12, Math.sin(orbA) * 0.44 * pull);
          frag.rotation.y = -orbA;
        }
      }
      if (M.PillarInscriptions) {
        M.PillarInscriptions.emissiveIntensity = smoothstep01((t - 14.5) / 4.0) * (1.75 + 0.35 * Math.sin(this.elapsed * 3.0));
      }
    }

    // SCENE 05 & 08 (19.5..40.0s)
    if (this.env.modules.royalCore) {
      this.env.modules.royalCore.visible = t >= 19.2;
      const uMon = easeOutBack((t - 19.4) / 1.9, 1.05);
      if (N.RoyalMonument) N.RoyalMonument.scale.set(1, Math.max(0.001, uMon), 1);

      if (N.EmeraldEnergyCore) {
        const uCore = easeOutBack((t - 19.7) / 1.6, 1.2);
        const pulse = t >= 20.4 && t < 21.2 ? 1.0 + 0.35 * Math.sin((t - 20.4) * 20.0) : 1.0 + 0.06 * Math.sin(this.elapsed * 3.5);
        N.EmeraldEnergyCore.scale.setScalar(Math.max(0.001, uCore * pulse));
        N.EmeraldEnergyCore.position.y = 0.94 + Math.sin(this.elapsed * 2.4) * 0.05;
        N.EmeraldEnergyCore.rotation.y = this.elapsed * 1.3;
        this.env.coreLight.intensity = uCore * (t >= 21.2 && t < 23.0 ? 14.0 : 6.0);
      }
      if (N.CoreAstrolabe_A) {
        N.CoreAstrolabe_A.rotation.x = this.elapsed * 1.4;
        N.CoreAstrolabe_A.rotation.y = this.elapsed * 0.9;
      }
      if (N.CoreAstrolabe_B) {
        N.CoreAstrolabe_B.rotation.y = -this.elapsed * 1.6;
        N.CoreAstrolabe_B.rotation.z = this.elapsed * 0.7;
      }

      const uConverge = t >= 35.5 ? smoothstep01((t - 35.5) / 3.0) : 0;
      for (let k = 0; k < 10; k++) {
        const rf = N[`RoyalFrag_${k}`];
        if (!rf) continue;
        const uAppear = smoothstep01((t - 20.5) / 1.5);
        rf.scale.setScalar(Math.max(0.001, uAppear));
        const a = (2 * Math.PI * k) / 10 + this.elapsed * (0.45 + uConverge * 0.7);
        const rad = THREE.MathUtils.lerp(1.05, 0.58, uConverge);
        const y = THREE.MathUtils.lerp(1.48 + 0.18 * (k % 2), 1.18 + 0.12 * (k % 2), uConverge) + Math.sin(this.elapsed * 2.0 + k) * 0.07;
        rf.position.set(Math.cos(a) * rad, y, Math.sin(a) * rad);
        rf.rotation.set(0.2 * Math.sin(this.elapsed + k), -a, 0);
      }
    }

    if (t >= 21.15 && t <= 23.4) {
      this.particles.setShockwave(true, (t - 21.15) / 2.25, 0x16f588);
    } else if (t >= 37.0 && t <= 39.4) {
      this.particles.setShockwave(true, (t - 37.0) / 2.4, 0xf5c852);
    } else {
      this.particles.setShockwave(false, 0);
    }

    this.typography.update(t, this.elapsed);
    this.particles.update(dt, this.elapsed);
    this.fireworks.update(dt, this.elapsed);
  }
}
