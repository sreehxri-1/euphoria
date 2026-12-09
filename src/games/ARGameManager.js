import * as THREE from "three";

/**
 * Three Distinct Interactive 3D & AR Games anchored cleanly inside the Kingdom:
 *
 *  1. "siege"    — SIEGEBREAKER: Touch anywhere on screen to launch physical Emerald Plasma Meteors!
 *  2. "runes"    — ARCANE RUNES: 3D Pillar Memory & Rhythm Puzzle (uses live XR camera raycast in AR!).
 *  3. "doomsday" — AVENGERS: DOOMSDAY: Defend against Doombot Drones & collect Avengers Cosmic Shards
 *                  to charge the Counter-Surge (100%) and shatter Doom's Singularity Rift!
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
    this.gameMode = "siege"; // 'siege' | 'runes' | 'doomsday'
    this.score = 0;
    this.combo = 1;
    this.round = 1;
    this.timeLeft = 45.0;
    this.gameOver = false;
    this.elapsed = 0;
    this.highScore = this._loadHighScore();

    this.raycaster = new THREE.Raycaster();

    // Siegebreaker
    this.projectiles = [];
    this.structures = [];
    this.ammoCooldown = 0;

    // Arcane Runes
    this.pillarPads = [];
    this.sequence = [];
    this.playerStep = 0;
    this.phase = "watch";
    this.phaseTimer = 0;
    this.activeBeamIdx = -1;

    // Avengers: Doomsday
    this.doomsdayGroup = new THREE.Group();
    this.doomsdayGroup.visible = false;
    this.root.add(this.doomsdayGroup);
    this.doomsdayEntities = [];
    this.surgeCharge = 0; // 0..100
    this.riftIntegrity = 100; // 100..0
    this.spawnTimer = 0;

    this._initSharedAssets();
    this._initDoomsdayBoss();
    this._bindInput();
  }

  _getActiveCamera() {
    if (this.env.renderer.xr.isPresenting) {
      return this.env.renderer.xr.getCamera();
    }
    return this.env.camera;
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

    this._obsidianMat = new THREE.MeshStandardMaterial({ color: 0x181c22, metalness: 0.75, roughness: 0.28 });
    this._goldMat = new THREE.MeshStandardMaterial({
      color: 0xf0c250, metalness: 0.94, roughness: 0.18, emissive: 0x553907, emissiveIntensity: 0.7,
    });
    this._coreTargetMat = new THREE.MeshStandardMaterial({
      color: 0xff3c78, emissive: 0xff2266, emissiveIntensity: 1.7, roughness: 0.2,
    });

    // 4 Pillar Interactive Pads for Arcane Runes (generous radius = 0.72m for easy AR tapping!)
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

      const hitCyl = new THREE.Mesh(
        new THREE.CylinderGeometry(0.72, 0.72, 2.7, 14),
        new THREE.MeshBasicMaterial({ visible: false })
      );
      hitCyl.position.y = 1.35;
      hitCyl.userData.pillarIndex = i;

      const ring = new THREE.Mesh(
        new THREE.RingGeometry(0.42, 0.56, 32),
        new THREE.MeshBasicMaterial({
          color: beamColors[i],
          transparent: true,
          opacity: 0.4,
          side: THREE.DoubleSide,
        })
      );
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = 0.03;

      const beam = new THREE.Mesh(
        new THREE.CylinderGeometry(0.30, 0.42, 3.8, 20, 1, true),
        new THREE.MeshBasicMaterial({
          color: beamColors[i],
          transparent: true,
          opacity: 0.0,
          blending: THREE.AdditiveBlending,
          side: THREE.DoubleSide,
          depthWrite: false,
        })
      );
      beam.position.y = 1.9;

      padGroup.add(hitCyl, ring, beam);
      padGroup.visible = false;
      this.root.add(padGroup);
      this.pillarPads.push({ group: padGroup, hitCyl, ring, beam, flash: 0 });
    }
  }

  _initDoomsdayBoss() {
    // Swirling Doomsday Singularity Rift hovering at y = 2.15 above the Royal Monument
    const riftRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.55, 0.055, 12, 36),
      new THREE.MeshStandardMaterial({
        color: 0xff2244,
        emissive: 0xff1144,
        emissiveIntensity: 2.2,
        metalness: 0.7,
        roughness: 0.2,
      })
    );
    const riftCore = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.32, 1),
      new THREE.MeshStandardMaterial({
        color: 0x16f588,
        emissive: 0x16f588,
        emissiveIntensity: 2.0,
        metalness: 0.4,
      })
    );
    const riftOuter = new THREE.Mesh(
      new THREE.TorusGeometry(0.75, 0.03, 10, 36),
      this._goldMat
    );
    this.doomsdayRift = new THREE.Group();
    this.doomsdayRift.position.set(0, 2.25, 0);
    this.doomsdayRift.add(riftRing, riftCore, riftOuter);
    this.doomsdayGroup.add(this.doomsdayRift);

    this._droneGeo = new THREE.OctahedronGeometry(0.18, 0);
    this._droneMat = new THREE.MeshStandardMaterial({
      color: 0xff3055,
      emissive: 0xff1133,
      emissiveIntensity: 1.8,
      metalness: 0.6,
    });
    this._shardGeo = new THREE.IcosahedronGeometry(0.17, 0);
    this._avengersMats = [
      new THREE.MeshStandardMaterial({ color: 0x22f0ff, emissive: 0x22f0ff, emissiveIntensity: 1.9 }), // Arc Reactor
      new THREE.MeshStandardMaterial({ color: 0xc055ff, emissive: 0xb030ff, emissiveIntensity: 1.9 }), // Vibranium
      new THREE.MeshStandardMaterial({ color: 0xffd044, emissive: 0xffbb22, emissiveIntensity: 1.8 }), // Bifrost Gold
    ];
  }

  _loadHighScore() {
    try {
      return parseInt(localStorage.getItem("latveria_ar_highscore_v3") || "0", 10) || 0;
    } catch {
      return 0;
    }
  }

  _saveHighScore(val) {
    try {
      localStorage.setItem("latveria_ar_highscore_v3", String(val));
    } catch {}
  }

  _bindInput() {
    // Listen on window so touches always reach active AR Games even when #ar-dom-overlay sits above canvas!
    window.addEventListener("pointerdown", (e) => {
      if (!this.active || this.gameOver) return;
      if (e.target && e.target.closest && e.target.closest("button, a, input, select, .single-bar")) return;
      if (this.arManager.mode !== "3d" && (!this.arManager.placed || this.arManager.repositioning)) return;

      this._handleScreenInteraction(e.clientX, e.clientY);
    });
  }

  handleXRSelect() {
    if (!this.active || this.gameOver) return;
    this._handleScreenInteraction(window.innerWidth * 0.5, window.innerHeight * 0.5);
  }

  _handleScreenInteraction(clientX, clientY) {
    this.env.kingdomRoot.updateMatrixWorld(true);
    if (this.gameMode === "siege") {
      this._fireMeteorAtScreen(clientX, clientY);
    } else if (this.gameMode === "runes") {
      this._tapPillarAtScreen(clientX, clientY);
    } else if (this.gameMode === "doomsday") {
      this._handleDoomsdayTap(clientX, clientY);
    }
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
    this.timeLeft = mode === "doomsday" ? 55.0 : 45.0;
    this.gameOver = false;
    this.ammoCooldown = 0;

    if (mode === "siege") {
      this._spawnSiegeWave(1);
    } else if (mode === "runes") {
      for (const pad of this.pillarPads) pad.group.visible = true;
      this._startRuneRound(1);
    } else if (mode === "doomsday") {
      this.doomsdayGroup.visible = true;
      this.surgeCharge = 0;
      this.riftIntegrity = 100;
      this.spawnTimer = 0.2;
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
    for (const d of this.doomsdayEntities) this.doomsdayGroup.remove(d.group);
    this.doomsdayGroup.visible = false;
    this.doomsdayEntities = [];
    this.projectiles = [];
    this.structures = [];
    this.sequence = [];
    this._notify("stopped");
  }

  // =========================================================================
  // GAME 1: SIEGEBREAKER (Touch Anywhere -> Fires Plasma Meteor!)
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
      });
    }
  }

  _fireMeteorAtScreen(clientX, clientY) {
    if (this.ammoCooldown > 0) return;
    this.ammoCooldown = 0.22;

    const cam = this._getActiveCamera();
    const nx = (clientX / Math.max(1, window.innerWidth)) * 2 - 1;
    const ny = -(clientY / Math.max(1, window.innerHeight)) * 2 + 1;
    this.raycaster.setFromCamera(new THREE.Vector2(nx, ny), cam);

    const invMat = new THREE.Matrix4().copy(this.env.kingdomRoot.matrixWorld).invert();
    const localRay = this.raycaster.ray.clone().applyMatrix4(invMat);

    const startPos = localRay.origin.clone().addScaledVector(localRay.direction, 0.4);
    const vel = localRay.direction.clone().normalize().multiplyScalar(9.2);
    vel.y += 1.35;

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
    for (let i = this.structures.length - 1; i >= 0; i--) {
      const s = this.structures[i];
      const targetPos = s.group.position.clone().add(new THREE.Vector3(0, 0.72, 0));
      if (targetPos.distanceTo(pos) <= 0.96) {
        hitAny = true;
        s.hp -= 1;
        if (s.hp <= 0) {
          this.root.remove(s.group);
          this.structures.splice(i, 1);
          this.score += 150 * this.combo;
          this.combo = Math.min(6, this.combo + 1);
          this.particles.emitStoneDebris(targetPos, 16, 4.2, 2.8);
          this.env.triggerCameraShake(0.18);
          this.audio.playBassDrop(0.65);
        }
      }
    }

    if (!hitAny) this.combo = 1;
    else if (this.score > this.highScore) {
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
  // GAME 2: ARCANE RUNES (Playable in AR & 3D via Live XR/Screen Raycast!)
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
    this.phaseTimer = 0.5;
    this.activeBeamIdx = -1;
    this._notify("round_start");
  }

  _tapPillarAtScreen(clientX, clientY) {
    if (this.phase !== "input") return;
    const cam = this._getActiveCamera();
    const nx = (clientX / Math.max(1, window.innerWidth)) * 2 - 1;
    const ny = -(clientY / Math.max(1, window.innerHeight)) * 2 + 1;
    this.raycaster.setFromCamera(new THREE.Vector2(nx, ny), cam);

    const hits = this.raycaster.intersectObjects(this.pillarPads.map((p) => p.hitCyl), false);
    if (hits.length === 0) return;

    const idx = hits[0].object.userData.pillarIndex;
    const expected = this.sequence[this.playerStep];

    if (idx === expected) {
      this.pillarPads[idx].flash = 1.0;
      this.audio.playRuneNote(idx, false);
      this.score += 120 * this.combo;
      this.combo = Math.min(6, this.combo + 1);
      if (this.score > this.highScore) {
        this.highScore = this.score;
        this._saveHighScore(this.highScore);
      }

      const pPos = this.pillarPads[idx].group.position.clone().add(new THREE.Vector3(0, 1.8, 0));
      this.particles.emitDustBurst(pPos, 10, 1.4, 0.9);
      this.playerStep++;

      if (this.playerStep >= this.sequence.length) {
        this.phase = "celebrate";
        this.phaseTimer = 1.1;
        this.score += 250 * this.round;
        this.timeLeft = Math.min(60, this.timeLeft + 8);
        this.fireworks.launch([0, 0.4, 0], [0, 3.8, 0], this.round % 2 === 0 ? "golden" : "emerald");
      }
      this._notify("hit");
    } else {
      this.pillarPads[idx].flash = 1.0;
      this.audio.playRuneNote(idx, true);
      this.combo = 1;
      this.timeLeft = Math.max(1, this.timeLeft - 4);
      this.playerStep = 0;
      this.phase = "watch";
      this.phaseTimer = 0.7;
      this.activeBeamIdx = -1;
      this._notify("wrong");
    }
  }

  // =========================================================================
  // GAME 3: AVENGERS: DOOMSDAY (Playable in AR & 3D!)
  // =========================================================================
  _spawnDoomsdayEntity() {
    if (this.doomsdayEntities.length >= 10) return;
    const isShard = Math.random() < 0.48;
    const ang = Math.random() * Math.PI * 2;
    const rad = isShard ? 0.9 + Math.random() * 1.1 : 2.1 + Math.random() * 0.4;
    const y = 0.8 + Math.random() * 1.4;

    const g = new THREE.Group();
    g.position.set(Math.cos(ang) * rad, y, Math.sin(ang) * rad);

    const mesh = new THREE.Mesh(
      isShard ? this._shardGeo : this._droneGeo,
      isShard ? this._avengersMats[Math.floor(Math.random() * 3)] : this._droneMat
    );
    const hitSphere = new THREE.Mesh(
      new THREE.SphereGeometry(0.42, 8, 8),
      new THREE.MeshBasicMaterial({ visible: false })
    );
    g.add(mesh, hitSphere);
    this.doomsdayGroup.add(g);

    this.doomsdayEntities.push({
      kind: isShard ? "shard" : "drone",
      group: g,
      hitMesh: hitSphere,
      angle: ang,
      radius: rad,
      baseY: y,
      life: 0,
      maxLife: isShard ? 5.5 : 8.5,
      speed: 0.45 + Math.random() * 0.25,
    });
  }

  _handleDoomsdayTap(clientX, clientY) {
    const cam = this._getActiveCamera();
    const nx = (clientX / Math.max(1, window.innerWidth)) * 2 - 1;
    const ny = -(clientY / Math.max(1, window.innerHeight)) * 2 + 1;
    this.raycaster.setFromCamera(new THREE.Vector2(nx, ny), cam);

    this.audio.playRepulsorBlast();

    if (this.doomsdayEntities.length === 0) return;
    const hits = this.raycaster.intersectObjects(this.doomsdayEntities.map((e) => e.hitMesh), false);
    if (hits.length === 0) return;

    const hitObj = hits[0].object;
    const idx = this.doomsdayEntities.findIndex((e) => e.hitMesh === hitObj);
    if (idx === -1) return;

    const ent = this.doomsdayEntities[idx];
    const pos = ent.group.position.clone();
    this.doomsdayGroup.remove(ent.group);
    this.doomsdayEntities.splice(idx, 1);

    if (ent.kind === "shard") {
      this.surgeCharge = Math.min(100, this.surgeCharge + 25);
      this.score += 180 * this.combo;
      this.particles.emitDustBurst(pos, 12, 1.8, 0.9);
      this.audio.playRuneNote(2, false);
    } else {
      this.surgeCharge = Math.min(100, this.surgeCharge + 10);
      this.score += 120 * this.combo;
      this.particles.emitStoneDebris(pos, 8, 2.5, 1.8);
      this.audio.playFireworkExplosion("golden");
    }

    this.combo = Math.min(6, this.combo + 1);
    if (this.score > this.highScore) {
      this.highScore = this.score;
      this._saveHighScore(this.highScore);
    }

    // Trigger Avengers Counter-Surge at 100%!
    if (this.surgeCharge >= 100) {
      this.surgeCharge = 0;
      this.riftIntegrity = Math.max(0, this.riftIntegrity - 34);
      this.score += 500;
      this.env.triggerCameraShake(0.3);
      this.audio.playBassDrop(1.0);
      this.fireworks.launch([0, 0.4, 0], [0, 3.8, 0], "multistage");
      this.particles.setShockwave(true, 0.25, 0x36ffd2);

      // Clear active drones in the surge!
      for (let i = this.doomsdayEntities.length - 1; i >= 0; i--) {
        if (this.doomsdayEntities[i].kind === "drone") {
          this.doomsdayGroup.remove(this.doomsdayEntities[i].group);
          this.doomsdayEntities.splice(i, 1);
        }
      }

      if (this.riftIntegrity <= 0) {
        this._endGame(true);
        return;
      }
    }
    this._notify("hit");
  }

  _endGame(victory) {
    this.gameOver = true;
    for (const p of this.projectiles) this.root.remove(p.mesh);
    for (const d of this.doomsdayEntities) this.doomsdayGroup.remove(d.group);
    this.projectiles = [];
    this.doomsdayEntities = [];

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
      this._endGame(this.score >= 450);
      return;
    }

    if (this.gameMode === "siege") {
      this.ammoCooldown = Math.max(0, this.ammoCooldown - dt);
      for (const s of this.structures) {
        s.angle += s.orbitSpeed * dt;
        s.group.position.set(Math.cos(s.angle) * s.radius, 0.20, Math.sin(s.angle) * s.radius);
        s.group.lookAt(0, 0.20, 0);
        s.crystal.rotation.y += dt * 3.0;
        s.shield.position.x = Math.sin(this.elapsed * 2.2 + s.angle) * 0.22;
      }
      for (let i = this.projectiles.length - 1; i >= 0; i--) {
        const pr = this.projectiles[i];
        pr.life += dt;
        pr.vel.y -= 5.8 * dt;
        pr.mesh.position.addScaledVector(pr.vel, dt);
        pr.mesh.rotation.x += dt * 8.0;
        pr.mesh.rotation.y += dt * 6.0;

        let detonated = false;
        for (const s of this.structures) {
          const cPos = s.group.position.clone().add(new THREE.Vector3(0, 0.65, 0));
          if (pr.mesh.position.distanceTo(cPos) < 0.60) {
            this._detonateMeteor(pr.mesh.position.clone());
            detonated = true;
            break;
          }
        }
        if (!detonated && pr.mesh.position.y <= 0.16) {
          this._detonateMeteor(pr.mesh.position.clone());
          detonated = true;
        }
        if (detonated || pr.life >= pr.maxLife) {
          this.root.remove(pr.mesh);
          this.projectiles.splice(i, 1);
        }
      }
    } else if (this.gameMode === "runes") {
      for (const pad of this.pillarPads) {
        pad.flash = Math.max(0, pad.flash - dt * 2.0);
        pad.beam.material.opacity = pad.flash * 0.72;
        pad.ring.material.opacity = (this.phase === "input" ? 0.55 + 0.25 * Math.sin(this.elapsed * 6.0) : 0.25) + pad.flash * 0.65;
      }
      if (this.phase === "watch") {
        this.phaseTimer -= dt;
        if (this.phaseTimer <= 0) {
          this.activeBeamIdx++;
          if (this.activeBeamIdx < this.sequence.length) {
            const pillarIdx = this.sequence[this.activeBeamIdx];
            this.pillarPads[pillarIdx].flash = 1.0;
            this.audio.playRuneNote(pillarIdx, false);
            this.phaseTimer = Math.max(0.45, 0.82 - this.round * 0.05);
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
    } else if (this.gameMode === "doomsday") {
      this.doomsdayRift.rotation.y += dt * 1.8;
      this.doomsdayRift.rotation.z += dt * 1.1;
      const riftPulse = (this.riftIntegrity / 100) * 0.7 + 0.45 + 0.08 * Math.sin(this.elapsed * 5.0);
      this.doomsdayRift.scale.setScalar(riftPulse);

      this.spawnTimer -= dt;
      if (this.spawnTimer <= 0) {
        this._spawnDoomsdayEntity();
        this.spawnTimer = 0.85;
      }

      const corePos = new THREE.Vector3(0, 0.94, 0);
      for (let i = this.doomsdayEntities.length - 1; i >= 0; i--) {
        const e = this.doomsdayEntities[i];
        e.life += dt;
        e.group.rotation.y += dt * 3.0;
        e.group.rotation.x += dt * 1.5;

        if (e.kind === "drone") {
          const dir = corePos.clone().sub(e.group.position);
          if (dir.length() < 0.38) {
            this.doomsdayGroup.remove(e.group);
            this.doomsdayEntities.splice(i, 1);
            this.combo = 1;
            this.riftIntegrity = Math.min(100, this.riftIntegrity + 5);
            this.env.triggerCameraShake(0.2);
            this.audio.playBassDrop(0.5);
            continue;
          }
          dir.normalize();
          e.group.position.addScaledVector(dir, e.speed * dt);
        } else {
          e.group.position.y = e.baseY + Math.sin(this.elapsed * 3.0 + i) * 0.14;
          if (e.life >= e.maxLife) {
            this.doomsdayGroup.remove(e.group);
            this.doomsdayEntities.splice(i, 1);
          }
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
      surgeCharge: this.surgeCharge,
      riftIntegrity: this.riftIntegrity,
      timeLeft: this.timeLeft,
      highScore: this.highScore,
      gameOver: this.gameOver,
      event,
    });
  }
}
