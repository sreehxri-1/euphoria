import * as THREE from "three";

/**
 * Interactive AR & 3D Mini-Games anchored inside the WAY TO LATVERIA Kingdom.
 * Works identically on Desktop PC (mouse click) and Mobile/AR (touch tap or WebXR aim/tap).
 *
 * Games:
 *  1. "defender" — RUNE DEFENDER: Shatter incoming void orbs before they strike the Emerald Core!
 *  2. "hunt"     — RELIC HUNTER: Collect floating Golden Relics & Emerald Runes around the Kingdom before they vanish!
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
    this.gameMode = "defender"; // 'defender' | 'hunt'
    this.score = 0;
    this.combo = 1;
    this.lives = 3;
    this.timeLeft = 45.0;
    this.spawnTimer = 0;
    this.elapsed = 0;
    this.gameOver = false;
    this.highScore = this._loadHighScore();

    this.targets = [];
    this.raycaster = new THREE.Raycaster();
    this.pointerDownPos = new THREE.Vector2();

    // Shared geometries & materials for smooth mobile FPS
    this._orbGeo = new THREE.OctahedronGeometry(0.18, 1);
    this._haloGeo = new THREE.TorusGeometry(0.24, 0.02, 8, 20);
    this._relicGeo = new THREE.OctahedronGeometry(0.17, 0);
    this._ringGeo = new THREE.TorusGeometry(0.23, 0.022, 8, 24);

    this._voidMat = new THREE.MeshStandardMaterial({
      color: 0xaa22ff,
      emissive: 0xff2266,
      emissiveIntensity: 1.6,
      roughness: 0.25,
      metalness: 0.4,
    });
    this._voidRingMat = new THREE.MeshStandardMaterial({
      color: 0xff5588,
      emissive: 0xff2244,
      emissiveIntensity: 1.8,
    });
    this._goldRelicMat = new THREE.MeshStandardMaterial({
      color: 0xf7c948,
      emissive: 0xaa7410,
      emissiveIntensity: 1.1,
      metalness: 0.92,
      roughness: 0.18,
    });
    this._emeraldRelicMat = new THREE.MeshStandardMaterial({
      color: 0x16f588,
      emissive: 0x16f588,
      emissiveIntensity: 1.6,
      metalness: 0.3,
      roughness: 0.15,
    });

    this._bindInput();
  }

  _loadHighScore() {
    try {
      return parseInt(localStorage.getItem("latveria_ar_highscore") || "0", 10) || 0;
    } catch {
      return 0;
    }
  }

  _saveHighScore(val) {
    try {
      localStorage.setItem("latveria_ar_highscore", String(val));
    } catch {
      // ignore storage errors
    }
  }

  _bindInput() {
    const canvas = this.env.canvas;
    canvas.addEventListener("pointerdown", (e) => {
      this.pointerDownPos.set(e.clientX, e.clientY);
      if (!this.active || this.gameOver) return;
      this._tryHitAtScreen(e.clientX, e.clientY);
    });
  }

  startGame(mode = "defender") {
    this.stopGame();
    this.audio.unlock();

    // Ensure full Kingdom stage is visible for the game arena!
    if (this.env.modules.pillars) this.env.modules.pillars.visible = true;
    if (this.env.modules.royalCore) this.env.modules.royalCore.visible = true;

    this.active = true;
    this.gameMode = mode;
    this.score = 0;
    this.combo = 1;
    this.lives = 3;
    this.timeLeft = 45.0;
    this.spawnTimer = 0.25;
    this.gameOver = false;

    this._notify("started");
  }

  stopGame() {
    this.active = false;
    this.gameOver = false;
    for (const t of this.targets) {
      this.root.remove(t.group);
    }
    this.targets = [];
    this._notify("stopped");
  }

  _spawnTarget() {
    if (this.targets.length >= 9) return;
    const group = new THREE.Group();

    if (this.gameMode === "defender") {
      // Spawn corrupted void orb around perimeter flying toward Emerald Core (0, 0.92, 0)
      const angle = Math.random() * Math.PI * 2;
      const radius = 2.35 + Math.random() * 0.45;
      const y = 0.55 + Math.random() * 1.45;
      group.position.set(Math.cos(angle) * radius, y, Math.sin(angle) * radius);

      const core = new THREE.Mesh(this._orbGeo, this._voidMat);
      const halo = new THREE.Mesh(this._haloGeo, this._voidRingMat);
      // Larger invisible hit sphere so mobile taps feel snappy!
      const hitMesh = new THREE.Mesh(
        new THREE.SphereGeometry(0.32, 8, 8),
        new THREE.MeshBasicMaterial({ visible: false })
      );
      group.add(core, halo, hitMesh);
      this.root.add(group);

      const speed = 0.42 + Math.min(0.55, (45 - this.timeLeft) * 0.012) + Math.random() * 0.16;
      this.targets.push({
        kind: "void_orb",
        group,
        hitMesh,
        halo,
        speed,
        points: 100,
        life: 0,
        maxLife: 12.0,
      });
    } else {
      // Relic Hunter: Spawn Golden Royal Relic or Emerald Rune hovering around pillars/platform
      const isGold = Math.random() < 0.38;
      const angle = Math.random() * Math.PI * 2;
      const radius = 0.75 + Math.random() * 1.35;
      const y = 0.65 + Math.random() * 1.75;
      group.position.set(Math.cos(angle) * radius, y, Math.sin(angle) * radius);

      const relic = new THREE.Mesh(this._relicGeo, isGold ? this._goldRelicMat : this._emeraldRelicMat);
      const ring = new THREE.Mesh(this._ringGeo, isGold ? this._emeraldRelicMat : this._goldRelicMat);
      const hitMesh = new THREE.Mesh(
        new THREE.SphereGeometry(0.33, 8, 8),
        new THREE.MeshBasicMaterial({ visible: false })
      );
      group.add(relic, ring, hitMesh);
      this.root.add(group);

      this.targets.push({
        kind: isGold ? "gold_relic" : "emerald_rune",
        group,
        hitMesh,
        halo: ring,
        baseY: y,
        points: isGold ? 250 : 100,
        life: 0,
        maxLife: isGold ? 2.8 : 4.0,
      });
    }
  }

  tryCenterAimHit() {
    if (!this.active || this.gameOver) return false;
    return this._tryHitAtNDC(0, 0);
  }

  _tryHitAtScreen(clientX, clientY) {
    const nx = (clientX / Math.max(1, window.innerWidth)) * 2 - 1;
    const ny = -(clientY / Math.max(1, window.innerHeight)) * 2 + 1;
    return this._tryHitAtNDC(nx, ny);
  }

  _tryHitAtNDC(nx, ny) {
    if (this.targets.length === 0) return false;
    this.raycaster.setFromCamera(new THREE.Vector2(nx, ny), this.env.camera);
    const hitMeshes = this.targets.map((t) => t.hitMesh);
    const hits = this.raycaster.intersectObjects(hitMeshes, false);

    if (hits.length > 0) {
      const hitObj = hits[0].object;
      const idx = this.targets.findIndex((t) => t.hitMesh === hitObj);
      if (idx !== -1) {
        this._collectTarget(idx);
        return true;
      }
    } else if (this.gameMode === "hunt") {
      // Missed click resets combo in Relic Hunter
      this.combo = 1;
      this._notify("miss");
    }
    return false;
  }

  _collectTarget(idx) {
    const t = this.targets[idx];
    const localPos = t.group.position.clone();
    this.root.remove(t.group);
    this.targets.splice(idx, 1);

    const pts = t.points * this.combo;
    this.score += pts;
    this.combo = Math.min(5, this.combo + 1);
    if (this.score > this.highScore) {
      this.highScore = this.score;
      this._saveHighScore(this.highScore);
    }

    // Visual & Audio feedback
    const isGold = t.kind === "gold_relic";
    this.particles.emitDustBurst(localPos, 10, 1.5, isGold ? 0.25 : 0.85);
    this.audio.playFireworkExplosion(isGold ? "golden" : "emerald");

    // Milestone celebratory firework every 600 points!
    if (Math.floor((this.score - pts) / 600) < Math.floor(this.score / 600)) {
      this.fireworks.launch(
        [localPos.x, 0.3, localPos.z],
        [localPos.x * 0.7, 3.6, localPos.z * 0.7],
        isGold ? "golden" : "emerald"
      );
    }
    this._notify("hit", pts);
  }

  _endGame(victory) {
    this.gameOver = true;
    for (const t of this.targets) {
      this.root.remove(t.group);
    }
    this.targets = [];

    if (victory) {
      this.audio.playOrchestralClimax();
      this.fireworks.launch([1.1, 0.3, 1.0], [1.0, 3.8, 0.4], "golden");
      this.fireworks.launch([-1.1, 0.3, 1.0], [-1.0, 3.8, 0.4], "emerald");
      this.fireworks.launch([0.0, 0.3, -1.1], [0.0, 4.2, -0.4], "multistage");
    } else {
      this.audio.playBassDrop(1.0);
    }
    this._notify(victory ? "victory" : "defeat");
  }

  update(dt) {
    if (!this.active || this.gameOver) return;
    this.elapsed += dt;
    this.timeLeft = Math.max(0, this.timeLeft - dt);

    if (this.timeLeft <= 0) {
      this._endGame(true);
      return;
    }

    this.spawnTimer -= dt;
    if (this.spawnTimer <= 0) {
      this._spawnTarget();
      this.spawnTimer = this.gameMode === "defender"
        ? Math.max(0.75, 1.65 - (45 - this.timeLeft) * 0.018)
        : 0.95;
    }

    const coreTarget = new THREE.Vector3(0, 0.92, 0);
    for (let i = this.targets.length - 1; i >= 0; i--) {
      const t = this.targets[i];
      t.life += dt;
      t.group.rotation.y += dt * 2.2;
      if (t.halo) {
        t.halo.rotation.x += dt * 3.1;
        t.halo.rotation.z += dt * 1.9;
      }

      if (t.kind === "void_orb") {
        const dir = coreTarget.clone().sub(t.group.position);
        const dist = dir.length();
        if (dist < 0.36) {
          // Struck the Emerald Core!
          this.root.remove(t.group);
          this.targets.splice(i, 1);
          this.lives = Math.max(0, this.lives - 1);
          this.combo = 1;
          this.env.triggerCameraShake(0.28);
          this.audio.playBassDrop(0.85);
          this.particles.emitDustBurst(coreTarget, 16, 2.2, 0.8);
          if (this.lives <= 0) {
            this._endGame(false);
            return;
          }
          this._notify("damage");
          continue;
        }
        dir.normalize();
        t.group.position.addScaledVector(dir, t.speed * dt);
      } else {
        // Relic Hunt hover & expire pulse
        t.group.position.y = t.baseY + Math.sin(this.elapsed * 3.2 + i) * 0.1;
        const remain = 1.0 - t.life / t.maxLife;
        if (remain <= 0) {
          this.root.remove(t.group);
          this.targets.splice(i, 1);
          continue;
        }
        const sc = remain < 0.25 ? remain / 0.25 : 1.0;
        t.group.scale.setScalar(Math.max(0.01, sc));
      }
    }

    this._notify("tick");
  }

  _notify(event, lastPts = 0) {
    this.onGameUpdate?.({
      active: this.active,
      mode: this.gameMode,
      score: this.score,
      combo: this.combo,
      lives: this.lives,
      timeLeft: this.timeLeft,
      highScore: this.highScore,
      gameOver: this.gameOver,
      event,
      lastPts,
    });
  }
}
