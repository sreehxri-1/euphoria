import * as THREE from "three";

/**
 * Two Distinct Interactive 3D & AR Games anchored to the WAY TO LATVERIA Kingdom:
 *
 *  1. "siege" — LATVERIA SIEGEBREAKER (Physics Projectile Cannon Demolition)
 *     Aim & tap/click anywhere to fire blazing Emerald Plasma Meteors along a 3D arc
 *     from your viewpoint to smash rotating golden shield walls & fortified monoliths!
 *
 *  2. "runes" — ARCANE RUNES TRIAL (3D Spatial Pillar Memory & Rhythm Puzzle)
 *     The Four Monumental Stone Pillars light up with skyward emerald beams & musical
 *     chimes in sequence. Walk/orbit around and tap the pillars in the exact order!
 */
export class ARGameManager {
  constructor({ env, particles, fireworks, audio, arManager, onGameUpdate }) {
    this.env = env;
    this.particles = particles;
    this.fireworks = fireworks;
    this.audio = audio;
    this.arManager = arManager;
    this.onGameUpdate = onGameUpdate;

    this.root = new THREE.Group();
    this.root.name = "ARGameArena";
    this.env.kingdomRoot.add(this.root);

    this.active = false;
    this.gameMode = "siege"; // 'siege' | 'runes'
    this.score = 0;
    this.combo = 1;
    this.round = 1;
    this.timeLeft = 50.0;
    this.gameOver = false;
    this.elapsed = 0;
    this.highScore = this._loadHighScore();

    this.raycaster = new THREE.Raycaster();

    // Siegebreaker state
    this.projectiles = [];
    this.structures = [];
    this.ammoCooldown = 0;

    // Arcane Runes state
    this.pillarPads = [];
    this.sequence = [];
    this.playerStep = 0;
    this.phase = "watch"; // 'watch' | 'input' | 'celebrate'
    this.phaseTimer = 0;
    this.activeBeamIdx = -1;

    this._initSharedAssets();
    this._bindInput();
  }

  _initSharedAssets() {
    this._meteorGeo = new THREE.IcosahedronGeometry(0.11, 1);
    this._meteorMat = new THREE.MeshStandardMaterial({
      color: 0x36ffd2,
      emissive: 0x16f588,
      emissiveIntensity: 2.2,
      roughness: 0.15,
    });

    this._monolithGeo = new THREE.BoxGeometry(0.32, 0.72, 0.24);
    this._crystalGeo = new THREE.OctahedronGeometry(0.20, 0);
    this._shieldGeo = new THREE.BoxGeometry(0.55, 0.42, 0.08);

    this._obsidianMat = new THREE.MeshStandardMaterial({
      color: 0x181c22,
      metalness: 0.75,
      roughness: 0.28,
    });
    this._goldMat = new THREE.MeshStandardMaterial({
      color: 0xf0c250,
      metalness: 0.94,
      roughness: 0.18,
      emissive: 0x553907,
      emissiveIntensity: 0.7,
    });
    this._coreTargetMat = new THREE.MeshStandardMaterial({
      color: 0xff3c78,
      emissive: 0xff2266,
      emissiveIntensity: 1.7,
      roughness: 0.2,
    });

    // 4 Pillar Interactive Pads + Towering Light Beams for Arcane Runes
    const pillarCoords = [
      [1.18, 0.0, 1.18],
      [-1.18, 0.0, 1.18],
      [-1.18, 0.0, -1.18],
      [1.18, 0.0, -1.18],
    ];
    const beamColors = [0x16f588, 0x36ffd2, 0xf2c249, 0x58ff7a];

    for (let i = 0; i < 4; i++) {
      const [px, , pz] = pillarCoords[i];
      const padGroup = new THREE.Group();
      padGroup.position.set(px, 0, pz);

      // Generous invisible cylinder hit volume covering the entire pillar height!
      const hitCyl = new THREE.Mesh(
        new THREE.CylinderGeometry(0.46, 0.46, 2.3, 12),
        new THREE.MeshBasicMaterial({ visible: false })
      );
      hitCyl.position.y = 1.15;
      hitCyl.userData.pillarIndex = i;

      // Glowing floor halo around pillar base
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(0.38, 0.48, 32),
        new THREE.MeshBasicMaterial({
          color: beamColors[i],
          transparent: true,
          opacity: 0.25,
          side: THREE.DoubleSide,
        })
      );
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = 0.02;

      // Towering skyward light beam that erupts when pillar activates
      const beam = new THREE.Mesh(
        new THREE.CylinderGeometry(0.28, 0.38, 3.6, 20, 1, true),
        new THREE.MeshBasicMaterial({
          color: beamColors[i],
          transparent: true,
          opacity: 0.0,
          blending: THREE.AdditiveBlending,
          side: THREE.DoubleSide,
          depthWrite: false,
        })
      );
      beam.position.y = 1.8;

      padGroup.add(hitCyl, ring, beam);
      padGroup.visible = false;
      this.root.add(padGroup);
      this.pillarPads.push({ group: padGroup, hitCyl, ring, beam, flash: 0 });
    }
  }

  _loadHighScore() {
    try {
      return parseInt(localStorage.getItem("latveria_ar_highscore_v2") || "0", 10) || 0;
    } catch {
      return 0;
    }
  }

  _saveHighScore(val) {
    try {
      localStorage.setItem("latveria_ar_highscore_v2", String(val));
    } catch {}
  }

  _bindInput() {
    this.env.canvas.addEventListener("pointerdown", (e) => {
      if (!this.active || this.gameOver) return;
      // Ignore taps during placement if AR hasn't placed the Kingdom yet
      if (this.arManager.mode !== "3d" && (!this.arManager.placed || this.arManager.repositioning)) return;

      if (this.gameMode === "siege") {
        this._fireMeteorAtScreen(e.clientX, e.clientY);
      } else if (this.gameMode === "runes") {
        this._tapPillarAtScreen(e.clientX, e.clientY);
      }
    });
  }

  startGame(mode = "siege") {
    this.stopGame();
    this.audio.unlock();

    if (this.env.modules.pillars) this.env.modules.pillars.visible = true;
    if (this.env.modules.royalCore) this.env.modules.royalCore.visible = true;

    this.active = true;
    this.gameMode = mode;
    this.score = 0;
    this.combo = 1;
    this.round = 1;
    this.timeLeft = mode === "siege" ? 50.0 : 60.0;
    this.gameOver = false;
    this.ammoCooldown = 0;

    if (mode === "siege") {
      this._spawnSiegeWave(1);
    } else {
      for (const pad of this.pillarPads) pad.group.visible = true;
      this._startRuneRound(1);
    }
    this._notify("started");
  }

  stopGame() {
    this.active = false;
    this.gameOver = false;
    for (const p of this.projectiles) this.root.remove(p.mesh);
    for (const s of this.structures) this.root.remove(s.group);
    for (const pad of this.pillarPads) {
      pad.group.visible = false;
      pad.flash = 0;
    }
    this.projectiles = [];
    this.structures = [];
    this.sequence = [];
    this._notify("stopped");
  }

  // =========================================================================
  // GAME 1: LATVERIA SIEGEBREAKER (3D Physics Cannon Demolition)
  // =========================================================================
  _spawnSiegeWave(waveNum) {
    for (const s of this.structures) this.root.remove(s.group);
    this.structures = [];

    const count = Math.min(8, 4 + waveNum);
    for (let i = 0; i < count; i++) {
      const ang = (i / count) * Math.PI * 2 + waveNum * 0.4;
      const rad = 1.45 + (i % 2) * 0.35;
      const g = new THREE.Group();
      g.position.set(Math.cos(ang) * rad, 0.20, Math.sin(ang) * rad);
      g.lookAt(0, 0.20, 0);

      const tower = new THREE.Mesh(this._monolithGeo, this._obsidianMat);
      tower.position.y = 0.36;
      const crystal = new THREE.Mesh(this._crystalGeo, this._coreTargetMat);
      crystal.position.y = 0.94;

      const shield = new THREE.Mesh(this._shieldGeo, this._goldMat);
      shield.position.set(0, 0.56, 0.26);

      g.add(tower, crystal, shield);
      this.root.add(g);

      this.structures.push({
        group: g,
        crystal,
        shield,
        hp: 1 + Math.floor(waveNum / 2),
        orbitSpeed: (i % 2 === 0 ? 1 : -1) * (0.18 + waveNum * 0.06),
        angle: ang,
        radius: rad,
        hitFlash: 0,
      });
    }
  }

  fireCenterStrike() {
    if (!this.active || this.gameOver) return;
    if (this.gameMode === "siege") {
      this._fireMeteorAtScreen(window.innerWidth * 0.5, window.innerHeight * 0.48);
    } else {
      this._tapPillarAtScreen(window.innerWidth * 0.5, window.innerHeight * 0.5);
    }
  }

  _fireMeteorAtScreen(clientX, clientY) {
    if (this.ammoCooldown > 0) return;
    this.ammoCooldown = 0.24;

    const nx = (clientX / Math.max(1, window.innerWidth)) * 2 - 1;
    const ny = -(clientY / Math.max(1, window.innerHeight)) * 2 + 1;
    this.raycaster.setFromCamera(new THREE.Vector2(nx, ny), this.env.camera);

    // Convert world ray into kingdomRoot local space so physics work at any AR scale & position!
    this.env.kingdomRoot.updateWorldMatrix(true, false);
    const invMat = new THREE.Matrix4().copy(this.env.kingdomRoot.matrixWorld).invert();
    const localRay = this.raycaster.ray.clone().applyMatrix4(invMat);

    const startPos = localRay.origin.clone().addScaledVector(localRay.direction, 0.45);
    const vel = localRay.direction.clone().normalize().multiplyScalar(8.8);
    vel.y += 1.45; // slight upward arc for dramatic gravity parabola!

    const mesh = new THREE.Mesh(this._meteorGeo, this._meteorMat);
    mesh.position.copy(startPos);
    this.root.add(mesh);

    this.projectiles.push({ mesh, vel, life: 0, maxLife: 2.6 });
    this.audio.playCannonLaunch();
  }

  _detonateMeteor(pos) {
    this.particles.emitDustBurst(pos, 16, 2.2, 0.85);
    this.particles.emitStoneDebris(pos, 10, 3.2, 2.4);
    this.audio.playFireworkExplosion("emerald");

    let hitAny = false;
    const blastRadius = 0.92;
    for (let i = this.structures.length - 1; i >= 0; i--) {
      const s = this.structures[i];
      const targetPos = s.group.position.clone().add(new THREE.Vector3(0, 0.72, 0));
      if (targetPos.distanceTo(pos) <= blastRadius) {
        hitAny = true;
        s.hp -= 1;
        s.hitFlash = 1.0;
        if (s.hp <= 0) {
          this.root.remove(s.group);
          this.structures.splice(i, 1);
          const pts = 150 * this.combo;
          this.score += pts;
          this.combo = Math.min(6, this.combo + 1);
          this.particles.emitStoneDebris(targetPos, 16, 4.2, 2.8);
          this.env.triggerCameraShake(0.18);
          this.audio.playBassDrop(0.65);
        }
      }
    }

    if (!hitAny) {
      this.combo = 1;
    } else if (this.score > this.highScore) {
      this.highScore = this.score;
      this._saveHighScore(this.highScore);
    }

    if (this.structures.length === 0) {
      this.round += 1;
      this.score += 300;
      this.timeLeft = Math.min(60, this.timeLeft + 10);
      this.fireworks.launch([0.9, 0.3, 0.9], [0.9, 3.7, 0.5], "golden");
      this.fireworks.launch([-0.9, 0.3, 0.9], [-0.9, 3.7, 0.5], "emerald");
      this._spawnSiegeWave(this.round);
    }
    this._notify("hit");
  }

  // =========================================================================
  // GAME 2: ARCANE RUNES (3D Pillar Memory & Rhythm Puzzle)
  // =========================================================================
  _startRuneRound(roundNum) {
    this.round = roundNum;
    const seqLen = Math.min(8, 2 + roundNum);
    this.sequence = [];
    for (let i = 0; i < seqLen; i++) {
      this.sequence.push(Math.floor(Math.random() * 4));
    }
    this.playerStep = 0;
    this.phase = "watch";
    this.phaseTimer = 0.6;
    this.activeBeamIdx = -1;
    this._notify("round_start");
  }

  _tapPillarAtScreen(clientX, clientY) {
    if (this.phase !== "input") return;
    const nx = (clientX / Math.max(1, window.innerWidth)) * 2 - 1;
    const ny = -(clientY / Math.max(1, window.innerHeight)) * 2 + 1;
    this.raycaster.setFromCamera(new THREE.Vector2(nx, ny), this.env.camera);

    const hits = this.raycaster.intersectObjects(this.pillarPads.map((p) => p.hitCyl), false);
    if (hits.length === 0) return;

    const idx = hits[0].object.userData.pillarIndex;
    const expected = this.sequence[this.playerStep];

    if (idx === expected) {
      this.pillarPads[idx].flash = 1.0;
      this.audio.playRuneNote(idx, false);
      const pts = 120 * this.combo;
      this.score += pts;
      this.combo = Math.min(6, this.combo + 1);
      if (this.score > this.highScore) {
        this.highScore = this.score;
        this._saveHighScore(this.highScore);
      }

      const pPos = this.pillarPads[idx].group.position.clone().add(new THREE.Vector3(0, 1.8, 0));
      this.particles.emitDustBurst(pPos, 10, 1.4, 0.9);
      this.playerStep++;

      if (this.playerStep >= this.sequence.length) {
        // Round Complete! Launch firework & advance
        this.phase = "celebrate";
        this.phaseTimer = 1.3;
        this.score += 250 * this.round;
        this.timeLeft = Math.min(65, this.timeLeft + 8);
        this.fireworks.launch([0, 0.4, 0], [0, 3.8, 0], this.round % 2 === 0 ? "golden" : "emerald");
      }
      this._notify("hit");
    } else {
      // Wrong pillar! Flash red/error note & replay current round sequence
      this.pillarPads[idx].flash = 1.0;
      this.audio.playRuneNote(idx, true);
      this.combo = 1;
      this.timeLeft = Math.max(1, this.timeLeft - 4);
      this.playerStep = 0;
      this.phase = "watch";
      this.phaseTimer = 0.8;
      this.activeBeamIdx = -1;
      this._notify("wrong");
    }
  }

  _endGame(victory) {
    this.gameOver = true;
    for (const p of this.projectiles) this.root.remove(p.mesh);
    this.projectiles = [];

    if (victory) {
      this.audio.playOrchestralClimax();
      this.fireworks.launch([1.1, 0.3, 1.0], [1.0, 3.8, 0.4], "golden");
      this.fireworks.launch([-1.1, 0.3, 1.0], [-1.0, 3.8, 0.4], "emerald");
      this.fireworks.launch([0.0, 0.3, -1.1], [0.0, 4.2, -0.4], "multistage");
    } else {
      this.audio.playBassDrop(0.9);
    }
    this._notify(victory ? "victory" : "defeat");
  }

  update(dt) {
    if (!this.active || this.gameOver) return;
    this.elapsed += dt;
    this.timeLeft = Math.max(0, this.timeLeft - dt);

    if (this.timeLeft <= 0) {
      this._endGame(this.score >= 500);
      return;
    }

    if (this.gameMode === "siege") {
      this.ammoCooldown = Math.max(0, this.ammoCooldown - dt);

      // Orbit monolith towers & shields
      for (const s of this.structures) {
        s.angle += s.orbitSpeed * dt;
        s.group.position.set(Math.cos(s.angle) * s.radius, 0.20, Math.sin(s.angle) * s.radius);
        s.group.lookAt(0, 0.20, 0);
        s.crystal.rotation.y += dt * 3.0;
        s.shield.position.x = Math.sin(this.elapsed * 2.2 + s.angle) * 0.22;
      }

      // Advance plasma meteor projectiles
      for (let i = this.projectiles.length - 1; i >= 0; i--) {
        const pr = this.projectiles[i];
        pr.life += dt;
        pr.vel.y -= 5.8 * dt;
        pr.mesh.position.addScaledVector(pr.vel, dt);
        pr.mesh.rotation.x += dt * 8.0;
        pr.mesh.rotation.y += dt * 6.0;

        let detonated = false;
        // Check direct impact with any structure
        for (const s of this.structures) {
          const cPos = s.group.position.clone().add(new THREE.Vector3(0, 0.65, 0));
          if (pr.mesh.position.distanceTo(cPos) < 0.56) {
            this._detonateMeteor(pr.mesh.position.clone());
            detonated = true;
            break;
          }
        }

        // Or floor impact at y <= 0.16
        if (!detonated && pr.mesh.position.y <= 0.16) {
          this._detonateMeteor(pr.mesh.position.clone());
          detonated = true;
        }

        if (detonated || pr.life >= pr.maxLife) {
          this.root.remove(pr.mesh);
          this.projectiles.splice(i, 1);
        }
      }
    } else {
      // Arcane Runes sequence playback & beam fade
      for (const pad of this.pillarPads) {
        pad.flash = Math.max(0, pad.flash - dt * 2.1);
        pad.beam.material.opacity = pad.flash * 0.65;
        pad.ring.material.opacity = 0.22 + pad.flash * 0.72;
      }

      if (this.phase === "watch") {
        this.phaseTimer -= dt;
        if (this.phaseTimer <= 0) {
          this.activeBeamIdx++;
          if (this.activeBeamIdx < this.sequence.length) {
            const pillarIdx = this.sequence[this.activeBeamIdx];
            this.pillarPads[pillarIdx].flash = 1.0;
            this.audio.playRuneNote(pillarIdx, false);
            this.phaseTimer = Math.max(0.45, 0.85 - this.round * 0.05);
          } else {
            this.phase = "input";
            this.playerStep = 0;
            this._notify("your_turn");
          }
        }
      } else if (this.phase === "celebrate") {
        this.phaseTimer -= dt;
        if (this.phaseTimer <= 0) {
          this._startRuneRound(this.round + 1);
        }
      }
    }

    this._notify("tick");
  }

  _notify(event) {
    this.onGameUpdate?.({
      active: this.active,
      mode: this.gameMode,
      score: this.score,
      combo: this.combo,
      round: this.round,
      phase: this.phase,
      step: this.playerStep,
      seqLen: this.sequence.length,
      structuresLeft: this.structures.length,
      timeLeft: this.timeLeft,
      highScore: this.highScore,
      gameOver: this.gameOver,
      event,
    });
  }
}
