import * as THREE from "three";
import { EXPERIENCE_CONFIG } from "../config/experienceConfig.js";

function signedArea(ring) {
  let a = 0;
  for (let i = 0; i < ring.length; i++) {
    const p1 = ring[i];
    const p2 = ring[(i + 1) % ring.length];
    a += p1[0] * p2[1] - p2[0] * p1[1];
  }
  return 0.5 * a;
}

function pointInRing(pt, ring) {
  let inside = false;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i];
    const b = ring[(i + 1) % ring.length];
    if ((a[1] > pt[1]) !== (b[1] > pt[1])) {
      const xInt = ((b[0] - a[0]) * (pt[1] - a[1])) / (b[1] - a[1] + 1e-12) + a[0];
      if (pt[0] < xInt) inside = !inside;
    }
  }
  return inside;
}

function buildShapesFromContours(contours) {
  if (!contours || contours.length === 0) return [];
  const areas = contours.map((c) => Math.abs(signedArea(c)));
  const depths = contours.map(() => 0);
  const parents = contours.map(() => -1);

  for (let i = 0; i < contours.length; i++) {
    const pt = contours[i][0];
    const enclosing = [];
    for (let j = 0; j < contours.length; j++) {
      if (i === j || areas[j] <= areas[i]) continue;
      if (pointInRing(pt, contours[j])) enclosing.push(j);
    }
    depths[i] = enclosing.length;
    if (enclosing.length > 0) {
      parents[i] = enclosing.reduce((best, idx) => (areas[idx] < areas[best] ? idx : best), enclosing[0]);
    }
  }

  const shapes = [];
  for (let i = 0; i < contours.length; i++) {
    if (depths[i] % 2 !== 0) continue;
    let outer = contours[i];
    if (signedArea(outer) < 0) outer = [...outer].reverse();
    const shape = new THREE.Shape(outer.map((p) => new THREE.Vector2(p[0], p[1])));

    for (let h = 0; h < contours.length; h++) {
      if (parents[h] === i && depths[h] === depths[i] + 1) {
        let hole = contours[h];
        if (signedArea(hole) > 0) hole = [...hole].reverse();
        shape.holes.push(new THREE.Path(hole.map((p) => new THREE.Vector2(p[0], p[1]))));
      }
    }
    shapes.push(shape);
  }
  return shapes;
}

/**
 * Reusable Dynamic 3D Typography Engine.
 * Supports editable phrases in experienceConfig.js and 7 unique kinetic & particle transitions.
 */
export class DynamicTypography {
  constructor(parentGroup, particleSystem, onImpactCallback) {
    this.parentGroup = parentGroup;
    this.particleSystem = particleSystem;
    this.onImpact = onImpactCallback;

    this.root = new THREE.Group();
    this.root.name = "DynamicTypographyRoot";
    parentGroup.add(this.root);

    this.fonts = {};
    this.phraseEntries = [];
    this.impactFired = new Set();

    // Local ground clipping plane in world space (kept aligned to kingdomRoot's ground plane)
    this.groundClip = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0.02);

    this.goldMat = new THREE.MeshStandardMaterial({
      color: 0xf0c250,
      metalness: 0.94,
      roughness: 0.18,
      emissive: 0x3b2605,
      emissiveIntensity: 0.35,
      transparent: true,
      opacity: 1.0,
      clippingPlanes: [this.groundClip],
    });

    this.edgeMat = new THREE.MeshStandardMaterial({
      color: 0x16f588,
      metalness: 0.35,
      roughness: 0.16,
      emissive: 0x16f588,
      emissiveIntensity: 1.85,
      transparent: true,
      opacity: 1.0,
      clippingPlanes: [this.groundClip],
    });

    this.subGoldMat = this.goldMat.clone();
    this.subEdgeMat = this.edgeMat.clone();
  }

  async loadFonts() {
    const [serifResp, dispResp] = await Promise.all([
      fetch(EXPERIENCE_CONFIG.assets.serifGlyphs),
      fetch(EXPERIENCE_CONFIG.assets.displayGlyphs),
    ]);
    this.fonts.serif = (await serifResp.json()).glyphs;
    this.fonts.display = (await dispResp.json()).glyphs;
    this._buildAllPhrases();
  }

  _buildTextGroup(text, fontKey, scale, matFace, matSide, letterSpacing = 0.06) {
    const font = this.fonts[fontKey] || this.fonts.serif;
    const group = new THREE.Group();

    let cursor = 0;
    const items = [];
    for (const ch of text.toUpperCase()) {
      const g = font[ch] || font[" "];
      const adv = (g ? g.adv : 0.4) + (ch !== " " ? letterSpacing : 0);
      items.push({ ch, g, x: cursor });
      cursor += adv;
    }
    const totalW = Math.max(0.1, cursor - letterSpacing);
    const offsetX = -0.5 * totalW;

    const letterNodes = [];
    const particleTargets = [];

    for (let i = 0; i < items.length; i++) {
      const { ch, g, x } = items[i];
      if (!g || !g.c || g.c.length === 0) continue;
      const shapes = buildShapesFromContours(g.c);
      if (shapes.length === 0) continue;

      const geo = new THREE.ExtrudeGeometry(shapes, {
        depth: 0.24,
        bevelEnabled: true,
        bevelThickness: 0.032,
        bevelSize: 0.020,
        bevelSegments: 2,
        curveSegments: 3,
      });
      geo.computeBoundingBox();
      const bb = geo.boundingBox;
      const cx = (bb.min.x + bb.max.x) * 0.5;
      const cy = (bb.min.y + bb.max.y) * 0.5;
      geo.translate(-cx, -cy, -0.12);

      const mesh = new THREE.Mesh(geo, [matFace, matSide]);
      const basePos = new THREE.Vector3((offsetX + x + cx) * scale, cy * scale, 0);
      mesh.position.copy(basePos);
      mesh.scale.setScalar(scale);

      // Random scatter vector for fragment/explode transitions
      const scatter = new THREE.Vector3(
        (Math.random() - 0.5) * 3.4,
        0.5 + Math.random() * 2.4,
        (Math.random() - 0.5) * 2.6
      );
      const rotSpin = new THREE.Vector3(
        (Math.random() - 0.5) * 6.0,
        (Math.random() - 0.5) * 6.0,
        (Math.random() - 0.5) * 6.0
      );

      mesh.userData = { basePos, baseScale: scale, scatter, rotSpin, index: i };
      group.add(mesh);
      letterNodes.push(mesh);

      // Sample surface points from vertex positions for particle assembly/reform
      const posAttr = geo.getAttribute("position");
      const step = Math.max(1, Math.floor(posAttr.count / 28));
      for (let v = 0; v < posAttr.count; v += step) {
        particleTargets.push(
          basePos.x + posAttr.getX(v) * scale,
          basePos.y + posAttr.getY(v) * scale,
          basePos.z + posAttr.getZ(v) * scale
        );
      }
    }

    return { group, letterNodes, particleTargets };
  }

  _createParticleCloud(targetArr, colorHex = 0x16f588) {
    const count = Math.floor(targetArr.length / 3);
    const pos = new Float32Array(count * 3);
    const targets = new Float32Array(targetArr);
    const starts = new Float32Array(count * 3);
    const seeds = new Float32Array(count);

    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = 0.6 + Math.random() * 2.1;
      starts[i * 3] = Math.cos(a) * r;
      starts[i * 3 + 1] = -0.6 + Math.random() * 2.2;
      starts[i * 3 + 2] = Math.sin(a) * r;
      seeds[i] = Math.random();
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    geo.setAttribute("aTarget", new THREE.BufferAttribute(targets, 3));
    geo.setAttribute("aStart", new THREE.BufferAttribute(starts, 3));
    geo.setAttribute("aSeed", new THREE.BufferAttribute(seeds, 1));

    const uniforms = {
      uAssemble: { value: 0 },
      uTime: { value: 0 },
      uOpacity: { value: 0 },
      uColorA: { value: new THREE.Color(colorHex) },
      uColorB: { value: new THREE.Color(0xf6c95a) },
    };

    const mat = new THREE.ShaderMaterial({
      uniforms,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexShader: `
        attribute vec3 aTarget;
        attribute vec3 aStart;
        attribute float aSeed;
        uniform float uAssemble;
        uniform float uTime;
        varying float vSeed;
        void main() {
          vSeed = aSeed;
          float u = clamp(uAssemble, 0.0, 1.0);
          float swirl = (1.0 - u) * 3.8;
          vec3 s = aStart;
          float cs = cos(swirl), sn = sin(swirl);
          vec3 swirled = vec3(s.x * cs - s.z * sn, s.y, s.x * sn + s.z * cs);
          vec3 p = mix(swirled, aTarget, smoothstep(0.0, 1.0, u));
          p.y += sin(uTime * 4.0 + aSeed * 15.0) * (1.0 - u) * 0.12;
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mv;
          gl_PointSize = clamp((24.0 + aSeed * 22.0) / -mv.z, 2.0, 12.0);
        }
      `,
      fragmentShader: `
        uniform float uOpacity;
        uniform vec3 uColorA;
        uniform vec3 uColorB;
        varying float vSeed;
        void main() {
          if (uOpacity <= 0.01) discard;
          float d = length(gl_PointCoord - 0.5);
          if (d > 0.5) discard;
          float g = pow(1.0 - d * 2.0, 1.7);
          vec3 col = mix(uColorA, uColorB, step(0.45, vSeed));
          gl_FragColor = vec4(col * 1.35, g * uOpacity);
        }
      `,
    });

    const points = new THREE.Points(geo, mat);
    points.frustumCulled = false;
    return { points, uniforms };
  }

  _buildAllPhrases() {
    // Clear previous if rebuilt
    while (this.root.children.length) this.root.remove(this.root.children[0]);
    this.phraseEntries = [];

    for (const cfg of EXPERIENCE_CONFIG.textSequence) {
      const container = new THREE.Group();
      container.position.set(0, cfg.y, 0.35);
      container.visible = false;

      const mainBuilt = this._buildTextGroup(cfg.text, cfg.font, cfg.scale, this.goldMat, this.edgeMat);
      container.add(mainBuilt.group);

      const cloud = this._createParticleCloud(
        mainBuilt.particleTargets,
        cfg.transition === "golden_coalesce" ? 0xf6c95a : 0x16f588
      );
      container.add(cloud.points);

      let subBuilt = null;
      if (cfg.subtext) {
        subBuilt = this._buildTextGroup(cfg.subtext, "serif", cfg.scale * 0.36, this.subGoldMat, this.subEdgeMat, 0.10);
        subBuilt.group.position.set(0, -cfg.scale * 0.95, 0.06);
        container.add(subBuilt.group);
      }

      this.root.add(container);
      this.phraseEntries.push({ cfg, container, mainBuilt, subBuilt, cloud });
    }
  }

  _updateGroundClipPlane() {
    // Keep ground clipping plane aligned with kingdomRoot's world-space Y=0
    this.parentGroup.updateWorldMatrix(true, false);
    const origin = new THREE.Vector3(0, 0.01, 0).applyMatrix4(this.parentGroup.matrixWorld);
    const up = new THREE.Vector3(0, 1, 0).transformDirection(this.parentGroup.matrixWorld).normalize();
    this.groundClip.setFromNormalAndCoplanarPoint(up, origin);
  }

  update(t, elapsed) {
    if (this.phraseEntries.length === 0) return;
    this._updateGroundClipPlane();

    // Flowing emerald edge energy pulse across letters
    this.edgeMat.emissiveIntensity = 1.45 + 0.65 * Math.sin(elapsed * 4.2);
    this.subEdgeMat.emissiveIntensity = 1.35 + 0.55 * Math.cos(elapsed * 3.6);

    for (const entry of this.phraseEntries) {
      const { cfg, container, mainBuilt, subBuilt, cloud } = entry;
      const inWindow = t >= cfg.startTime && t <= cfg.endTime;
      container.visible = inWindow;
      if (!inWindow) continue;

      const dur = cfg.endTime - cfg.startTime;
      const localT = t - cfg.startTime;
      const u = Math.max(0, Math.min(1, localT / dur));
      cloud.uniforms.uTime.value = elapsed;

      const letters = mainBuilt.letterNodes;
      const n = Math.max(1, letters.length);

      switch (cfg.transition) {
        case "erupt_underground": {
          cloud.uniforms.uOpacity.value = 0;
          const enterEnd = 1.7;
          const exitStart = dur - 1.2;
          for (let i = 0; i < letters.length; i++) {
            const m = letters[i];
            const { basePos, baseScale } = m.userData;
            const delay = (i / n) * 0.55;
            if (localT < enterEnd) {
              const p = Math.max(0, Math.min(1, (localT - delay) / 0.95));
              const ease = 1 - Math.pow(1 - p, 3);
              const startY = -cfg.y - 0.55;
              m.position.set(basePos.x, THREE.MathUtils.lerp(startY, basePos.y, ease), basePos.z);
              m.rotation.set((1 - ease) * 0.45, (1 - ease) * (i % 2 === 0 ? 0.6 : -0.6), 0);
              m.scale.setScalar(baseScale * Math.max(0.01, ease));
              if (p > 0.92 && !this.impactFired.has(`${cfg.id}_in_${i}`)) {
                this.impactFired.add(`${cfg.id}_in_${i}`);
                if (i % 3 === 0) this.onImpact?.("text_land", 0.08);
              }
            } else if (localT > exitStart) {
              const p = (localT - exitStart) / 1.2;
              m.position.set(basePos.x, basePos.y - p * p * (cfg.y + 0.6), basePos.z);
              m.rotation.set(p * 0.6, 0, 0);
              m.scale.setScalar(baseScale * Math.max(0.01, 1 - p * 0.5));
            } else {
              m.position.set(basePos.x, basePos.y + Math.sin(elapsed * 2.5 + i * 0.4) * 0.02, basePos.z);
              m.rotation.set(0, 0, 0);
              m.scale.setScalar(baseScale);
            }
          }
          break;
        }

        case "particle_assemble": {
          const inDur = 1.9;
          const outStart = dur - 1.3;
          if (localT < inDur) {
            const p = localT / inDur;
            cloud.uniforms.uAssemble.value = p;
            cloud.uniforms.uOpacity.value = Math.sin(Math.min(1, p * 1.1) * Math.PI * 0.85) * 1.1;
            const meshVis = Math.max(0, (p - 0.55) / 0.45);
            for (const m of letters) {
              m.position.copy(m.userData.basePos);
              m.rotation.set(0, 0, 0);
              m.scale.setScalar(m.userData.baseScale * Math.max(0.001, meshVis));
            }
          } else if (localT > outStart) {
            const p = (localT - outStart) / 1.3;
            cloud.uniforms.uAssemble.value = 1 - p;
            cloud.uniforms.uOpacity.value = Math.sin((1 - p) * Math.PI);
            for (const m of letters) {
              m.scale.setScalar(m.userData.baseScale * Math.max(0.001, 1 - p * 1.2));
            }
          } else {
            cloud.uniforms.uOpacity.value = 0.15;
            cloud.uniforms.uAssemble.value = 1.0;
            for (let i = 0; i < letters.length; i++) {
              const m = letters[i];
              m.position.set(m.userData.basePos.x, m.userData.basePos.y + Math.sin(elapsed * 2.2 + i * 0.3) * 0.018, m.userData.basePos.z);
              m.rotation.set(0, 0, 0);
              m.scale.setScalar(m.userData.baseScale);
            }
          }
          break;
        }

        case "metallic_rotate": {
          cloud.uniforms.uOpacity.value = 0;
          const inDur = 1.8;
          const outStart = dur - 1.2;
          for (let i = 0; i < letters.length; i++) {
            const m = letters[i];
            const { basePos, baseScale } = m.userData;
            if (localT < inDur) {
              const p = Math.max(0, Math.min(1, (localT - (i / n) * 0.55) / 1.0));
              const ease = 1 - Math.pow(1 - p, 3);
              m.position.set(basePos.x, basePos.y, basePos.z - (1 - ease) * 1.4);
              m.rotation.set((1 - ease) * Math.PI, (1 - ease) * Math.PI * 1.5, 0);
              m.scale.setScalar(baseScale * Math.max(0.01, ease));
            } else if (localT > outStart) {
              const p = (localT - outStart) / 1.2;
              m.rotation.set(0, p * Math.PI, p * 0.5);
              m.scale.setScalar(baseScale * Math.max(0.001, 1 - p));
            } else {
              m.position.copy(basePos);
              m.rotation.set(0, 0, 0);
              m.scale.setScalar(baseScale);
            }
          }
          break;
        }

        case "emerald_reveal_shatter": {
          // Emerald wave scans left-to-right to reveal, then letters shatter into falling stone fragments
          const inDur = 1.6;
          const shatterStart = dur - 1.6;
          cloud.uniforms.uOpacity.value = localT > shatterStart ? Math.sin(((localT - shatterStart) / 1.6) * Math.PI) * 0.9 : 0;
          cloud.uniforms.uAssemble.value = localT > shatterStart ? 1 - (localT - shatterStart) / 1.6 : 1;

          for (let i = 0; i < letters.length; i++) {
            const m = letters[i];
            const { basePos, baseScale, scatter, rotSpin } = m.userData;
            if (localT < inDur) {
              const p = Math.max(0, Math.min(1, (localT - (i / n) * 0.9) / 0.65));
              m.position.copy(basePos);
              m.rotation.set(0, 0, 0);
              m.scale.setScalar(baseScale * Math.max(0.001, p));
            } else if (localT > shatterStart) {
              const p = (localT - shatterStart) / 1.6;
              if (!this.impactFired.has(`${cfg.id}_shatter`)) {
                this.impactFired.add(`${cfg.id}_shatter`);
                this.particleSystem.emitStoneDebris(new THREE.Vector3(0, cfg.y, 0.35), 22, 2.2, 2.4);
                this.particleSystem.emitDustBurst(new THREE.Vector3(0, cfg.y, 0.35), 16, 1.5, 0.6);
                this.onImpact?.("shatter", 0.14);
              }
              m.position.set(
                basePos.x + scatter.x * p,
                basePos.y + scatter.y * p - 4.2 * p * p,
                basePos.z + scatter.z * p
              );
              m.rotation.set(rotSpin.x * p, rotSpin.y * p, rotSpin.z * p);
              m.scale.setScalar(baseScale * Math.max(0.001, 1 - p * 0.9));
            } else {
              m.position.copy(basePos);
              m.rotation.set(0, 0, 0);
              m.scale.setScalar(baseScale);
            }
          }
          break;
        }

        case "golden_coalesce": {
          const inDur = 1.8;
          const outStart = dur - 1.0;
          if (localT < inDur) {
            const p = localT / inDur;
            cloud.uniforms.uAssemble.value = p;
            cloud.uniforms.uOpacity.value = Math.sin(Math.min(1, p * 1.15) * Math.PI * 0.85);
            const sc = Math.max(0.001, (p - 0.45) / 0.55);
            for (const m of letters) {
              m.position.copy(m.userData.basePos);
              m.rotation.set(0, (1 - p) * 0.6, 0);
              m.scale.setScalar(m.userData.baseScale * sc);
            }
          } else if (localT > outStart) {
            const p = (localT - outStart) / 1.0;
            cloud.uniforms.uAssemble.value = 1 - p * 0.7;
            cloud.uniforms.uOpacity.value = (1 - p) * 0.9;
            for (const m of letters) m.scale.setScalar(m.userData.baseScale * Math.max(0.001, 1 - p));
          } else {
            cloud.uniforms.uOpacity.value = 0.18;
            for (const m of letters) {
              m.position.copy(m.userData.basePos);
              m.rotation.set(0, 0, 0);
              m.scale.setScalar(m.userData.baseScale);
            }
          }
          break;
        }

        case "latveria_monolith_eruption": {
          // SCENE 06: Massive 3D extruded LATVERIA rising vertically from underground with rotation, debris, dust & heavy landing impact!
          const riseDur = 2.6;
          const outStart = dur - 1.5;
          cloud.uniforms.uOpacity.value = localT > outStart ? Math.sin(((localT - outStart) / 1.5) * Math.PI) : 0;
          cloud.uniforms.uAssemble.value = localT > outStart ? 1 - (localT - outStart) / 1.5 : 1;

          for (let i = 0; i < letters.length; i++) {
            const m = letters[i];
            const { basePos, baseScale, scatter, rotSpin } = m.userData;
            const delay = (i / n) * 0.7;
            if (localT < riseDur) {
              const p = Math.max(0, Math.min(1, (localT - delay) / 1.55));
              const ease = 1 - Math.pow(1 - p, 3);
              const startY = -cfg.y - 0.85;
              m.position.set(basePos.x, THREE.MathUtils.lerp(startY, basePos.y, ease), basePos.z);
              m.rotation.set((1 - ease) * 0.35, (1 - ease) * (i % 2 === 0 ? 0.55 : -0.55), (1 - ease) * 0.12);
              m.scale.setScalar(baseScale * (0.4 + 0.6 * ease));

              if (p > 0.15 && !this.impactFired.has(`${cfg.id}_erupt_${i}`)) {
                this.impactFired.add(`${cfg.id}_erupt_${i}`);
                this.particleSystem.emitStoneDebris(new THREE.Vector3(basePos.x, 0.05, 0.35), 4, 3.6, 1.5);
                this.particleSystem.emitDustBurst(new THREE.Vector3(basePos.x, 0.08, 0.35), 5, 1.4, 0.5);
              }
              if (p > 0.96 && !this.impactFired.has(`${cfg.id}_slam_${i}`)) {
                this.impactFired.add(`${cfg.id}_slam_${i}`);
                if (i === letters.length - 1 || i === Math.floor(letters.length / 2)) {
                  this.onImpact?.("heavy_land", 0.28);
                  this.particleSystem.emitDustBurst(new THREE.Vector3(0, cfg.y - 0.1, 0.35), 18, 2.0, 0.65);
                }
              }
            } else if (localT > outStart) {
              // Explode into particles right before Scene 08 reforms into EUPHORIA
              const p = (localT - outStart) / 1.5;
              m.position.set(
                basePos.x + scatter.x * p * 0.8,
                basePos.y + scatter.y * p * 0.6,
                basePos.z + scatter.z * p * 0.8
              );
              m.rotation.set(rotSpin.x * p * 0.5, rotSpin.y * p * 0.5, 0);
              m.scale.setScalar(baseScale * Math.max(0.001, 1 - p));
            } else {
              m.position.set(basePos.x, basePos.y + Math.sin(elapsed * 2.0 + i * 0.35) * 0.025, basePos.z);
              m.rotation.set(0, 0, 0);
              m.scale.setScalar(baseScale);
            }
          }
          break;
        }

        case "explode_reform_finale": {
          // SCENE 08: Converging particle reform into EUPHORIA + WAY TO LATVERIA + final bass impact!
          const formDur = 3.2;
          if (localT < formDur) {
            const p = localT / formDur;
            cloud.uniforms.uAssemble.value = p;
            cloud.uniforms.uOpacity.value = Math.sin(Math.min(1, p * 1.1) * Math.PI * 0.9) * 1.15;
            const sc = Math.max(0.001, (p - 0.5) / 0.5);
            for (let i = 0; i < letters.length; i++) {
              const m = letters[i];
              m.position.copy(m.userData.basePos);
              m.rotation.set(0, (1 - sc) * 0.45, 0);
              m.scale.setScalar(m.userData.baseScale * sc);
            }
            if (subBuilt) {
              const subSc = Math.max(0.001, (p - 0.72) / 0.28);
              subBuilt.group.scale.setScalar(subSc);
            }
            if (p > 0.94 && !this.impactFired.has(`${cfg.id}_finale_lock`)) {
              this.impactFired.add(`${cfg.id}_finale_lock`);
              this.onImpact?.("finale_bass", 0.34);
            }
          } else {
            cloud.uniforms.uOpacity.value = 0.22;
            cloud.uniforms.uAssemble.value = 1.0;
            for (let i = 0; i < letters.length; i++) {
              const m = letters[i];
              m.position.set(m.userData.basePos.x, m.userData.basePos.y + Math.sin(elapsed * 1.8 + i * 0.3) * 0.022, m.userData.basePos.z);
              m.rotation.set(0, 0, 0);
              m.scale.setScalar(m.userData.baseScale);
            }
            if (subBuilt) subBuilt.group.scale.setScalar(1.0);
          }
          break;
        }
      }
    }
  }

  reset() {
    this.impactFired.clear();
    for (const e of this.phraseEntries) {
      e.container.visible = false;
    }
  }
}
