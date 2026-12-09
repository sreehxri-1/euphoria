import * as THREE from "three";

/**
 * Shader-Based Fireworks Engine for Scene 07 & Scene 08 Finale:
 * Golden Chrysanthemums, Emerald Spheres, Multi-Stage Bursts,
 * Smoke Trails, Cascading Gold Embers, and Synchronized Audio Callbacks.
 */
export class FireworksSystem {
  constructor(parentGroup, quality = "high", callbacks = {}) {
    this.root = new THREE.Group();
    this.root.name = "KingdomFireworks";
    parentGroup.add(this.root);

    this.callbacks = callbacks;
    this.maxParticles = quality === "mobile" ? 900 : 1800;
    this.rockets = [];
    this.particles = [];

    for (let i = 0; i < this.maxParticles; i++) {
      this.particles.push({
        active: false,
        x: 0, y: 0, z: 0,
        vx: 0, vy: 0, vz: 0,
        r: 1, g: 1, b: 1,
        life: 0, maxLife: 1,
        size: 1, drag: 0.96, gravity: 1.4, flicker: 0,
      });
    }

    this._initPoints();
  }

  _initPoints() {
    const pos = new Float32Array(this.maxParticles * 3);
    const col = new Float32Array(this.maxParticles * 3);
    const alpha = new Float32Array(this.maxParticles);
    const size = new Float32Array(this.maxParticles);

    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    geo.setAttribute("aColor", new THREE.BufferAttribute(col, 3));
    geo.setAttribute("aAlpha", new THREE.BufferAttribute(alpha, 1));
    geo.setAttribute("aSize", new THREE.BufferAttribute(size, 1));

    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexShader: `
        attribute vec3 aColor;
        attribute float aAlpha;
        attribute float aSize;
        varying vec3 vColor;
        varying float vAlpha;
        void main() {
          vColor = aColor;
          vAlpha = aAlpha;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * mv;
          gl_PointSize = clamp((aSize * 95.0) / -mv.z, 0.0, 24.0);
        }
      `,
      fragmentShader: `
        varying vec3 vColor;
        varying float vAlpha;
        void main() {
          if (vAlpha <= 0.005) discard;
          float d = length(gl_PointCoord - 0.5);
          if (d > 0.5) discard;
          float core = pow(1.0 - d * 2.0, 1.85);
          gl_FragColor = vec4(vColor * (1.2 + core * 0.6), core * vAlpha);
        }
      `,
    });

    this.points = new THREE.Points(geo, mat);
    this.points.frustumCulled = false;
    this.root.add(this.points);
  }

  _spawnParticle(opts) {
    for (let i = 0; i < this.maxParticles; i++) {
      const p = this.particles[i];
      if (!p.active) {
        p.active = true;
        p.x = opts.x; p.y = opts.y; p.z = opts.z;
        p.vx = opts.vx; p.vy = opts.vy; p.vz = opts.vz;
        p.r = opts.r; p.g = opts.g; p.b = opts.b;
        p.life = 0;
        p.maxLife = opts.maxLife;
        p.size = opts.size ?? 1.0;
        p.drag = opts.drag ?? 0.94;
        p.gravity = opts.gravity ?? 1.5;
        p.flicker = opts.flicker ?? 0;
        return;
      }
    }
  }

  launch(originArr, targetArr, type = "golden") {
    const origin = new THREE.Vector3(...originArr);
    const target = new THREE.Vector3(...targetArr);
    const flightTime = 0.85 + Math.random() * 0.25;
    this.rockets.push({
      pos: origin.clone(),
      start: origin,
      target,
      type,
      elapsed: 0,
      flightTime,
      trailAccum: 0,
    });
    this.callbacks.onLaunch?.(type);
  }

  _detonate(pos, type) {
    this.callbacks.onExplode?.(type);
    const dense = this.maxParticles > 1000;

    if (type === "golden") {
      // Golden chrysanthemum explosion + cascading golden embers
      const count = dense ? 165 : 95;
      for (let i = 0; i < count; i++) {
        const theta = Math.random() * Math.PI * 2;
        const phi = Math.acos(2 * Math.random() - 1);
        const spd = 2.2 + Math.random() * 1.4;
        this._spawnParticle({
          x: pos.x, y: pos.y, z: pos.z,
          vx: Math.sin(phi) * Math.cos(theta) * spd,
          vy: Math.cos(phi) * spd + 0.4,
          vz: Math.sin(phi) * Math.sin(theta) * spd,
          r: 1.0, g: 0.78 + Math.random() * 0.18, b: 0.22 + Math.random() * 0.15,
          maxLife: 1.7 + Math.random() * 0.9,
          size: 0.95 + Math.random() * 0.55,
          drag: 0.35,
          gravity: 1.45,
          flicker: 14.0,
        });
      }
    } else if (type === "emerald") {
      // Emerald green spherical explosion with bright cyan core
      const count = dense ? 160 : 90;
      for (let i = 0; i < count; i++) {
        const theta = Math.random() * Math.PI * 2;
        const phi = Math.acos(2 * Math.random() - 1);
        const spd = i < 40 ? 1.4 + Math.random() * 0.5 : 2.6 + Math.random() * 0.9;
        const isInner = i < 40;
        this._spawnParticle({
          x: pos.x, y: pos.y, z: pos.z,
          vx: Math.sin(phi) * Math.cos(theta) * spd,
          vy: Math.cos(phi) * spd + 0.3,
          vz: Math.sin(phi) * Math.sin(theta) * spd,
          r: isInner ? 0.25 : 0.08,
          g: 1.0,
          b: isInner ? 0.88 : 0.48,
          maxLife: 1.5 + Math.random() * 0.7,
          size: isInner ? 1.25 : 0.95,
          drag: 0.32,
          gravity: 1.2,
          flicker: 8.0,
        });
      }
    } else {
      // Multi-stage firework: primary emerald/gold burst + 4 delayed secondary clusters
      const count = dense ? 120 : 75;
      for (let i = 0; i < count; i++) {
        const theta = Math.random() * Math.PI * 2;
        const phi = Math.acos(2 * Math.random() - 1);
        const spd = 2.4 + Math.random() * 1.1;
        const isGold = i % 2 === 0;
        this._spawnParticle({
          x: pos.x, y: pos.y, z: pos.z,
          vx: Math.sin(phi) * Math.cos(theta) * spd,
          vy: Math.cos(phi) * spd + 0.35,
          vz: Math.sin(phi) * Math.sin(theta) * spd,
          r: isGold ? 1.0 : 0.1, g: isGold ? 0.82 : 1.0, b: isGold ? 0.28 : 0.55,
          maxLife: 1.6 + Math.random() * 0.8,
          size: 1.1,
          drag: 0.35,
          gravity: 1.35,
          flicker: 18.0,
        });
      }
      // 4 secondary crackling sub-shells
      for (let s = 0; s < 4; s++) {
        const ang = (s / 4) * Math.PI * 2;
        const subPos = new THREE.Vector3(pos.x + Math.cos(ang) * 0.7, pos.y + 0.25, pos.z + Math.sin(ang) * 0.7);
        const subCount = dense ? 42 : 24;
        for (let j = 0; j < subCount; j++) {
          const t2 = Math.random() * Math.PI * 2;
          const p2 = Math.acos(2 * Math.random() - 1);
          const spd2 = 1.1 + Math.random() * 0.9;
          this._spawnParticle({
            x: subPos.x, y: subPos.y, z: subPos.z,
            vx: Math.sin(p2) * Math.cos(t2) * spd2,
            vy: Math.cos(p2) * spd2,
            vz: Math.sin(p2) * Math.sin(t2) * spd2,
            r: s % 2 === 0 ? 1.0 : 0.15,
            g: 0.95,
            b: s % 2 === 0 ? 0.35 : 0.72,
            maxLife: 1.2 + Math.random() * 0.6,
            size: 0.85,
            drag: 0.42,
            gravity: 1.8,
            flicker: 24.0,
          });
        }
      }
    }
  }

  update(dt, elapsed) {
    // Advance launched rockets & emit smoke/ember trails
    for (let i = this.rockets.length - 1; i >= 0; i--) {
      const rk = this.rockets[i];
      rk.elapsed += dt;
      const u = Math.min(1, rk.elapsed / rk.flightTime);
      const easeU = 1 - Math.pow(1 - u, 1.8);
      rk.pos.lerpVectors(rk.start, rk.target, easeU);
      rk.pos.y += Math.sin(u * Math.PI) * 0.15;

      rk.trailAccum += dt;
      if (rk.trailAccum > 0.022) {
        rk.trailAccum = 0;
        // Glowing ember tail
        this._spawnParticle({
          x: rk.pos.x + (Math.random() - 0.5) * 0.04,
          y: rk.pos.y,
          z: rk.pos.z + (Math.random() - 0.5) * 0.04,
          vx: (Math.random() - 0.5) * 0.25,
          vy: -0.45,
          vz: (Math.random() - 0.5) * 0.25,
          r: 1.0, g: 0.82, b: 0.38,
          maxLife: 0.45,
          size: 0.75,
          drag: 0.6,
          gravity: 0.4,
        });
        // Subtle smoke puff along rocket path
        this._spawnParticle({
          x: rk.pos.x, y: rk.pos.y - 0.05, z: rk.pos.z,
          vx: (Math.random() - 0.5) * 0.18,
          vy: 0.12,
          vz: (Math.random() - 0.5) * 0.18,
          r: 0.28, g: 0.34, b: 0.31,
          maxLife: 0.85,
          size: 1.5,
          drag: 0.4,
          gravity: -0.1,
        });
      }

      if (u >= 1) {
        this._detonate(rk.pos, rk.type);
        this.rockets.splice(i, 1);
      }
    }

    const posAttr = this.points.geometry.getAttribute("position");
    const colAttr = this.points.geometry.getAttribute("aColor");
    const alphaAttr = this.points.geometry.getAttribute("aAlpha");
    const sizeAttr = this.points.geometry.getAttribute("aSize");

    for (let i = 0; i < this.maxParticles; i++) {
      const p = this.particles[i];
      if (!p.active) {
        alphaAttr.array[i] = 0;
        continue;
      }
      p.life += dt;
      if (p.life >= p.maxLife) {
        p.active = false;
        alphaAttr.array[i] = 0;
        continue;
      }
      const u = p.life / p.maxLife;
      const damp = Math.pow(p.drag, dt);
      p.vx *= damp;
      p.vy = p.vy * damp - p.gravity * dt;
      p.vz *= damp;

      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;

      if (p.y < 0.04) {
        p.y = 0.04;
        p.vy = Math.abs(p.vy) * 0.2;
      }

      posAttr.array[i * 3] = p.x;
      posAttr.array[i * 3 + 1] = p.y;
      posAttr.array[i * 3 + 2] = p.z;
      colAttr.array[i * 3] = p.r;
      colAttr.array[i * 3 + 1] = p.g;
      colAttr.array[i * 3 + 2] = p.b;

      const flick = p.flicker > 0 ? 0.65 + 0.35 * Math.sin(elapsed * p.flicker + i) : 1.0;
      alphaAttr.array[i] = Math.pow(1.0 - u, 1.35) * flick;
      sizeAttr.array[i] = p.size * (1.0 - u * 0.45);
    }

    posAttr.needsUpdate = true;
    colAttr.needsUpdate = true;
    alphaAttr.needsUpdate = true;
    sizeAttr.needsUpdate = true;
  }

  reset() {
    this.rockets = [];
    for (const p of this.particles) p.active = false;
  }
}
