import * as THREE from "three";

/**
 * Custom GLSL Shader Particle Effects, Ground Shockwave Shader, Dust/Smoke & Stone Debris.
 */
export class ParticleSystem {
  constructor(parentGroup, quality = "high") {
    this.root = new THREE.Group();
    this.root.name = "KingdomParticles";
    parentGroup.add(this.root);

    this.scaleFactor = quality === "mobile" ? 0.55 : 1.0;

    this._initSignalMotes();
    this._initAmbientEmbers();
    this._initDustSmoke();
    this._initStoneDebris();
    this._initShockwaveShader();
  }

  _initSignalMotes() {
    const count = Math.round(420 * this.scaleFactor);
    const angles = new Float32Array(count);
    const radii = new Float32Array(count);
    const heights = new Float32Array(count);
    const seeds = new Float32Array(count);
    const pos = new Float32Array(count * 3);

    for (let i = 0; i < count; i++) {
      angles[i] = Math.random() * Math.PI * 2;
      radii[i] = 0.25 + Math.random() * 1.95;
      heights[i] = 0.04 + Math.random() * 0.45;
      seeds[i] = Math.random();
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    geo.setAttribute("aAngle", new THREE.BufferAttribute(angles, 1));
    geo.setAttribute("aRadius", new THREE.BufferAttribute(radii, 1));
    geo.setAttribute("aHeight", new THREE.BufferAttribute(heights, 1));
    geo.setAttribute("aSeed", new THREE.BufferAttribute(seeds, 1));

    this.moteUniforms = {
      uTime: { value: 0 },
      uIntensity: { value: 0 },
      uConverge: { value: 0 },
      uLift: { value: 0 },
    };

    const mat = new THREE.ShaderMaterial({
      uniforms: this.moteUniforms,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexShader: `
        attribute float aAngle;
        attribute float aRadius;
        attribute float aHeight;
        attribute float aSeed;
        uniform float uTime;
        uniform float uConverge;
        uniform float uLift;
        varying float vAlpha;
        varying float vSeed;
        void main() {
          vSeed = aSeed;
          float speed = 0.7 + aSeed * 1.6;
          float ang = aAngle + uTime * speed * (1.0 + uConverge * 1.5);
          float r = mix(aRadius, 0.14 + aSeed * 0.35, uConverge);
          float y = aHeight + uLift * (0.4 + aSeed * 2.2) + sin(uTime * 2.1 + aSeed * 12.0) * 0.08;
          vec3 p = vec3(cos(ang) * r, y, sin(ang) * r);
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mv;
          gl_PointSize = clamp((28.0 + aSeed * 28.0) / -mv.z, 2.0, 14.0);
          vAlpha = 0.55 + 0.45 * sin(uTime * 3.5 + aSeed * 20.0);
        }
      `,
      fragmentShader: `
        uniform float uIntensity;
        varying float vAlpha;
        varying float vSeed;
        void main() {
          vec2 d = gl_PointCoord - 0.5;
          float dist = length(d);
          if (dist > 0.5) discard;
          float glow = pow(1.0 - dist * 2.0, 1.8);
          vec3 emerald = vec3(0.08, 0.98, 0.52);
          vec3 gold = vec3(0.96, 0.78, 0.30);
          vec3 col = mix(emerald, gold, step(0.82, vSeed));
          gl_FragColor = vec4(col, glow * vAlpha * uIntensity);
        }
      `,
    });

    this.signalMotes = new THREE.Points(geo, mat);
    this.signalMotes.frustumCulled = false;
    this.root.add(this.signalMotes);
  }

  _initAmbientEmbers() {
    const count = Math.round(260 * this.scaleFactor);
    const pos = new Float32Array(count * 3);
    const seeds = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = 0.4 + Math.random() * 2.8;
      pos[i * 3] = Math.cos(a) * r;
      pos[i * 3 + 1] = Math.random() * 3.8;
      pos[i * 3 + 2] = Math.sin(a) * r;
      seeds[i] = Math.random();
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    geo.setAttribute("aSeed", new THREE.BufferAttribute(seeds, 1));

    this.emberUniforms = {
      uTime: { value: 0 },
      uOpacity: { value: 0.0 },
    };

    const mat = new THREE.ShaderMaterial({
      uniforms: this.emberUniforms,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexShader: `
        attribute float aSeed;
        uniform float uTime;
        varying float vSeed;
        void main() {
          vSeed = aSeed;
          vec3 p = position;
          p.y = mod(p.y + uTime * (0.12 + aSeed * 0.16), 4.0);
          p.x += sin(uTime * 0.8 + aSeed * 15.0) * 0.16;
          p.z += cos(uTime * 0.7 + aSeed * 11.0) * 0.16;
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mv;
          gl_PointSize = clamp((18.0 + aSeed * 16.0) / -mv.z, 1.5, 9.0);
        }
      `,
      fragmentShader: `
        uniform float uOpacity;
        varying float vSeed;
        void main() {
          float d = length(gl_PointCoord - 0.5);
          if (d > 0.5) discard;
          float g = pow(1.0 - d * 2.0, 2.0);
          vec3 col = mix(vec3(0.15, 0.95, 0.55), vec3(0.95, 0.75, 0.25), step(0.55, vSeed));
          gl_FragColor = vec4(col, g * uOpacity * 0.75);
        }
      `,
    });

    this.embers = new THREE.Points(geo, mat);
    this.embers.frustumCulled = false;
    this.root.add(this.embers);
  }

  _initDustSmoke() {
    this.smokeCap = Math.round(140 * this.scaleFactor);
    this.smokeData = [];
    const pos = new Float32Array(this.smokeCap * 3);
    const alpha = new Float32Array(this.smokeCap);
    const sizes = new Float32Array(this.smokeCap);
    const tints = new Float32Array(this.smokeCap);

    for (let i = 0; i < this.smokeCap; i++) {
      this.smokeData.push({
        active: false, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, life: 0, maxLife: 1, size: 1, tint: 0,
      });
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    geo.setAttribute("aAlpha", new THREE.BufferAttribute(alpha, 1));
    geo.setAttribute("aSize", new THREE.BufferAttribute(sizes, 1));
    geo.setAttribute("aTint", new THREE.BufferAttribute(tints, 1));

    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      vertexShader: `
        attribute float aAlpha;
        attribute float aSize;
        attribute float aTint;
        varying float vAlpha;
        varying float vTint;
        void main() {
          vAlpha = aAlpha;
          vTint = aTint;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * mv;
          gl_PointSize = clamp((aSize * 210.0) / -mv.z, 0.0, 96.0);
        }
      `,
      fragmentShader: `
        varying float vAlpha;
        varying float vTint;
        void main() {
          vec2 d = gl_PointCoord - 0.5;
          float r = length(d);
          if (r > 0.5 || vAlpha <= 0.002) discard;
          float soft = pow(1.0 - r * 2.0, 1.7);
          vec3 dustCol = vec3(0.22, 0.24, 0.21);
          vec3 emSmoke = vec3(0.08, 0.45, 0.28);
          vec3 col = mix(dustCol, emSmoke, vTint);
          gl_FragColor = vec4(col, soft * vAlpha * 0.42);
        }
      `,
    });

    this.smokePoints = new THREE.Points(geo, mat);
    this.smokePoints.frustumCulled = false;
    this.root.add(this.smokePoints);
  }

  _initStoneDebris() {
    this.debrisCap = Math.round(64 * this.scaleFactor);
    const geo = new THREE.DodecahedronGeometry(0.055, 0);
    const mat = new THREE.MeshStandardMaterial({
      color: 0x3b3d38,
      roughness: 0.88,
      metalness: 0.12,
    });
    this.debrisMesh = new THREE.InstancedMesh(geo, mat, this.debrisCap);
    this.debrisMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.debrisPool = [];
    this._dummy = new THREE.Object3D();

    for (let i = 0; i < this.debrisCap; i++) {
      this.debrisPool.push({
        active: false, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0,
        rx: 0, ry: 0, rz: 0, vrx: 0, vry: 0, vrz: 0, scale: 0, life: 0, maxLife: 1,
      });
      this._dummy.scale.set(0, 0, 0);
      this._dummy.updateMatrix();
      this.debrisMesh.setMatrixAt(i, this._dummy.matrix);
    }
    this.root.add(this.debrisMesh);
  }

  _initShockwaveShader() {
    const geo = new THREE.PlaneGeometry(7.0, 7.0);
    geo.rotateX(-Math.PI / 2);
    this.shockUniforms = {
      uProgress: { value: 0 },
      uActive: { value: 0 },
      uTime: { value: 0 },
      uColor: { value: new THREE.Color(0x16f588) },
    };
    const mat = new THREE.ShaderMaterial({
      uniforms: this.shockUniforms,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      vertexShader: `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform float uProgress;
        uniform float uActive;
        uniform float uTime;
        uniform vec3 uColor;
        varying vec2 vUv;
        void main() {
          if (uActive < 0.5) discard;
          vec2 p = (vUv - 0.5) * 2.0;
          float r = length(p);
          float ang = atan(p.y, p.x);
          float waveR = 0.04 + uProgress * 0.96;
          float wobble = 0.014 * sin(12.0 * ang + uTime * 8.0) * (1.0 - uProgress);
          float ring = exp(-pow((r - (waveR + wobble)) * 18.0, 2.0));
          float ring2 = 0.55 * exp(-pow((r - (waveR * 0.72)) * 22.0, 2.0));
          float fade = sin(clamp(uProgress, 0.0, 1.0) * 3.14159265);
          float alpha = (ring + ring2) * fade * (1.0 - smoothstep(0.88, 1.0, r));
          gl_FragColor = vec4(uColor * 1.45, alpha * 0.9);
        }
      `,
    });
    this.shockPlane = new THREE.Mesh(geo, mat);
    this.shockPlane.position.y = 0.025;
    this.root.add(this.shockPlane);
  }

  emitDustBurst(origin, count = 18, speed = 1.6, emeraldTint = 0.35) {
    let spawned = 0;
    for (let i = 0; i < this.smokeCap && spawned < count; i++) {
      const s = this.smokeData[i];
      if (!s.active) {
        const a = Math.random() * Math.PI * 2;
        const r = Math.random() * 0.45;
        s.active = true;
        s.x = origin.x + Math.cos(a) * r;
        s.y = origin.y + Math.random() * 0.18;
        s.z = origin.z + Math.sin(a) * r;
        s.vx = Math.cos(a) * speed * (0.4 + Math.random() * 0.8);
        s.vy = speed * (0.35 + Math.random() * 0.7);
        s.vz = Math.sin(a) * speed * (0.4 + Math.random() * 0.8);
        s.life = 0;
        s.maxLife = 1.1 + Math.random() * 1.1;
        s.size = 0.45 + Math.random() * 0.75;
        s.tint = emeraldTint;
        spawned++;
      }
    }
  }

  emitStoneDebris(origin, count = 18, upwardSpeed = 3.8, radialSpeed = 2.2) {
    let spawned = 0;
    for (let i = 0; i < this.debrisCap && spawned < count; i++) {
      const d = this.debrisPool[i];
      if (!d.active) {
        const a = Math.random() * Math.PI * 2;
        const spd = radialSpeed * (0.4 + Math.random() * 0.8);
        d.active = true;
        d.x = origin.x + Math.cos(a) * (0.15 + Math.random() * 0.55);
        d.y = origin.y + 0.06;
        d.z = origin.z + Math.sin(a) * (0.15 + Math.random() * 0.55);
        d.vx = Math.cos(a) * spd;
        d.vy = upwardSpeed * (0.55 + Math.random() * 0.65);
        d.vz = Math.sin(a) * spd;
        d.rx = Math.random() * 6;
        d.ry = Math.random() * 6;
        d.rz = Math.random() * 6;
        d.vrx = (Math.random() - 0.5) * 12;
        d.vry = (Math.random() - 0.5) * 12;
        d.vrz = (Math.random() - 0.5) * 12;
        d.scale = 0.55 + Math.random() * 1.25;
        d.life = 0;
        d.maxLife = 1.8 + Math.random() * 1.2;
        spawned++;
      }
    }
  }

  setShockwave(active, progress = 0, colorHex = 0x16f588) {
    this.shockUniforms.uActive.value = active ? 1.0 : 0.0;
    this.shockUniforms.uProgress.value = progress;
    this.shockUniforms.uColor.value.setHex(colorHex);
  }

  update(dt, elapsed) {
    this.moteUniforms.uTime.value = elapsed;
    this.emberUniforms.uTime.value = elapsed;
    this.shockUniforms.uTime.value = elapsed;

    // Update volumetric dust/smoke attributes
    const posAttr = this.smokePoints.geometry.getAttribute("position");
    const alphaAttr = this.smokePoints.geometry.getAttribute("aAlpha");
    const sizeAttr = this.smokePoints.geometry.getAttribute("aSize");
    const tintAttr = this.smokePoints.geometry.getAttribute("aTint");

    for (let i = 0; i < this.smokeCap; i++) {
      const s = this.smokeData[i];
      if (!s.active) {
        alphaAttr.array[i] = 0;
        continue;
      }
      s.life += dt;
      if (s.life >= s.maxLife) {
        s.active = false;
        alphaAttr.array[i] = 0;
        continue;
      }
      const u = s.life / s.maxLife;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.z += s.vz * dt;
      s.vx *= Math.pow(0.28, dt);
      s.vz *= Math.pow(0.28, dt);
      s.vy *= Math.pow(0.45, dt);

      posAttr.array[i * 3] = s.x;
      posAttr.array[i * 3 + 1] = s.y;
      posAttr.array[i * 3 + 2] = s.z;
      alphaAttr.array[i] = Math.sin(u * Math.PI);
      sizeAttr.array[i] = s.size * (0.7 + u * 1.4);
      tintAttr.array[i] = s.tint;
    }
    posAttr.needsUpdate = true;
    alphaAttr.needsUpdate = true;
    sizeAttr.needsUpdate = true;
    tintAttr.needsUpdate = true;

    // Update physical tumbling stone debris
    let debrisDirty = false;
    for (let i = 0; i < this.debrisCap; i++) {
      const d = this.debrisPool[i];
      if (!d.active) continue;
      debrisDirty = true;
      d.life += dt;
      if (d.life >= d.maxLife) {
        d.active = false;
        this._dummy.scale.set(0, 0, 0);
        this._dummy.updateMatrix();
        this.debrisMesh.setMatrixAt(i, this._dummy.matrix);
        continue;
      }
      d.vy -= 9.2 * dt;
      d.x += d.vx * dt;
      d.y += d.vy * dt;
      d.z += d.vz * dt;
      if (d.y < 0.03) {
        d.y = 0.03;
        d.vy = Math.abs(d.vy) * 0.35;
        d.vx *= 0.65;
        d.vz *= 0.65;
      }
      d.rx += d.vrx * dt;
      d.ry += d.vry * dt;
      d.rz += d.vrz * dt;
      const fade = d.life > d.maxLife * 0.7 ? 1.0 - (d.life - d.maxLife * 0.7) / (d.maxLife * 0.3) : 1.0;
      const sc = Math.max(0.001, d.scale * fade);
      this._dummy.position.set(d.x, d.y, d.z);
      this._dummy.rotation.set(d.rx, d.ry, d.rz);
      this._dummy.scale.set(sc, sc, sc);
      this._dummy.updateMatrix();
      this.debrisMesh.setMatrixAt(i, this._dummy.matrix);
    }
    if (debrisDirty) this.debrisMesh.instanceMatrix.needsUpdate = true;
  }

  reset() {
    for (const s of this.smokeData) s.active = false;
    for (let i = 0; i < this.debrisCap; i++) {
      this.debrisPool[i].active = false;
      this._dummy.scale.set(0, 0, 0);
      this._dummy.updateMatrix();
      this.debrisMesh.setMatrixAt(i, this._dummy.matrix);
    }
    this.debrisMesh.instanceMatrix.needsUpdate = true;
    this.setShockwave(false, 0);
  }
}
