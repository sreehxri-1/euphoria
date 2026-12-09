import * as THREE from "three";
import { EXPERIENCE_CONFIG } from "../config/experienceConfig.js";

/**
 * Locked Cross-Device AR Placement & Surface Scanner (PC & Mobile).
 * - Once placed, the Kingdom is STRICTLY LOCKED at its real-world position.
 * - Position can only be changed when the user explicitly clicks "Reset Position".
 * - Dispatches touch/XR select events to active AR Games cleanly without moving the model.
 */
export class ARManager {
  constructor({ env, capabilities, videoEl, overlayEl, onStateChange, onFirstPlace, onPlacedSelect }) {
    this.env = env;
    this.capabilities = capabilities;
    this.videoEl = videoEl;
    this.overlayEl = overlayEl;
    this.onStateChange = onStateChange;
    this.onFirstPlace = onFirstPlace;
    this.onPlacedSelect = onPlacedSelect;

    this.mode = "3d"; // '3d' | 'webxr' | 'camera-ar' | 'simulated-ar'
    this.xrSession = null;
    this.hitTestSource = null;
    this.transientHitTestSource = null;
    this.xrRefSpace = null;
    this.xrAnchor = null;
    this.pendingAnchorHit = null;

    this.placed = false;
    this.repositioning = false;
    this.hasHit = false;
    this.arScale = 0.44;
    this.camStream = null;
    this.elapsed = 0;

    this.lockedWorldPos = new THREE.Vector3();
    this.lockedWorldQuat = new THREE.Quaternion();
    this.lastHitMatrix = new THREE.Matrix4();
    this.smoothedHitPos = new THREE.Vector3(0, -0.92, -2.5);
    this.targetHitPos = new THREE.Vector3(0, -0.92, -2.5);
    this.raycaster = new THREE.Raycaster();
    this.floorPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0.92);
    this.simFloorPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0.0);

    this.gyroActive = false;
    this.gyroBaseAlpha = null;
    this.gyroEuler = new THREE.Euler(0, 0, 0, "YXZ");

    this._savedCamPos = null;
    this._savedCamQuat = null;
    this._pinchStartDist = 0;
    this._pinchStartScale = this.arScale;

    this._createExtremeScannerReticle();
    this._bindInteractions();
  }

  _createExtremeScannerReticle() {
    this.reticle = new THREE.Group();
    this.reticle.matrixAutoUpdate = false;
    this.reticle.visible = false;

    const discGeo = new THREE.PlaneGeometry(1.15, 1.15);
    discGeo.rotateX(-Math.PI / 2);
    this.reticleUniforms = {
      uTime: { value: 0 },
      uLocked: { value: 0 },
    };
    const radarMat = new THREE.ShaderMaterial({
      uniforms: this.reticleUniforms,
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
        uniform float uTime;
        uniform float uLocked;
        varying vec2 vUv;
        void main() {
          vec2 p = (vUv - 0.5) * 2.0;
          float r = length(p);
          if (r > 1.0) discard;
          float ang = atan(p.y, p.x);

          float outerRing = exp(-pow((r - 0.92) * 28.0, 2.0));
          float midRing = exp(-pow((r - 0.60) * 26.0, 2.0));
          float innerRing = exp(-pow((r - 0.25) * 30.0, 2.0));
          float pulseR = fract(uTime * 0.9);
          float pulse = exp(-pow((r - pulseR) * 22.0, 2.0)) * (1.0 - pulseR);
          float sweepAng = mod(ang + uTime * 3.4, 6.2831853);
          float sweep = exp(-sweepAng * 1.4) * (1.0 - smoothstep(0.88, 1.0, r));
          float ticks = (abs(cos(ang * 4.0)) > 0.985 && r > 0.62 && r < 0.90) ? 0.9 : 0.0;

          float intensity = outerRing + 0.75 * midRing + innerRing + pulse * 0.9 + sweep * 0.55 + ticks;
          vec3 scanCol = vec3(0.18, 0.92, 1.0);
          vec3 lockCol = vec3(0.08, 1.0, 0.52);
          vec3 col = mix(scanCol, lockCol, uLocked);
          gl_FragColor = vec4(col * 1.35, clamp(intensity, 0.0, 1.0) * 0.92);
        }
      `,
    });
    this.reticle.add(new THREE.Mesh(discGeo, radarMat));

    const bracketMat = new THREE.MeshBasicMaterial({
      color: 0x16f588,
      transparent: true,
      opacity: 0.9,
      side: THREE.DoubleSide,
    });
    this.reticleBrackets = new THREE.Group();
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2 + Math.PI / 4;
      const g = new THREE.RingGeometry(0.46, 0.50, 12, 1, a - 0.22, 0.44);
      g.rotateX(-Math.PI / 2);
      const m = new THREE.Mesh(g, bracketMat);
      m.position.y = 0.015;
      this.reticleBrackets.add(m);
    }
    this.reticle.add(this.reticleBrackets);
    this.env.scene.add(this.reticle);
  }

  _screenToFloorHit(clientX, clientY, plane) {
    const ndc = new THREE.Vector2(
      (clientX / Math.max(1, window.innerWidth)) * 2 - 1,
      -(clientY / Math.max(1, window.innerHeight)) * 2 + 1
    );
    this.raycaster.setFromCamera(ndc, this.env.camera);
    const out = new THREE.Vector3();
    const hit = this.raycaster.ray.intersectPlane(plane, out);
    if (!hit) return null;
    if (out.distanceTo(this.env.camera.position) > 8.0) {
      const dir = out.clone().sub(this.env.camera.position).normalize();
      out.copy(this.env.camera.position).addScaledVector(dir, 3.8);
      out.y = -plane.constant;
    }
    return out;
  }

  _bindInteractions() {
    const canvas = this.env.canvas;

    canvas.addEventListener("pointermove", (e) => {
      if ((this.mode === "camera-ar" || this.mode === "simulated-ar") && (!this.placed || this.repositioning)) {
        const plane = this.mode === "camera-ar" ? this.floorPlane : this.simFloorPlane;
        const hit = this._screenToFloorHit(e.clientX, e.clientY, plane);
        if (hit) {
          this.hasHit = true;
          this.targetHitPos.copy(hit);
        }
      }
    });

    canvas.addEventListener("pointerdown", (e) => {
      if ((this.mode === "camera-ar" || this.mode === "simulated-ar") && (!this.placed || this.repositioning)) {
        const plane = this.mode === "camera-ar" ? this.floorPlane : this.simFloorPlane;
        const hit = this._screenToFloorHit(e.clientX, e.clientY, plane);
        if (hit) {
          this.hasHit = true;
          this.smoothedHitPos.copy(hit);
          this.lastHitMatrix.makeTranslation(hit.x, hit.y, hit.z);
          this.placeAtReticle();
        }
      }
    });

    // Two-finger pinch zoom only (never moves position!)
    canvas.addEventListener(
      "touchstart",
      (e) => {
        if (this.mode !== "3d" && e.touches.length === 2) {
          this._pinchStartDist = Math.hypot(
            e.touches[0].clientX - e.touches[1].clientX,
            e.touches[0].clientY - e.touches[1].clientY
          );
          this._pinchStartScale = this.arScale;
        }
      },
      { passive: true }
    );

    canvas.addEventListener(
      "touchmove",
      (e) => {
        if (this.mode !== "3d" && e.touches.length === 2 && this._pinchStartDist > 10) {
          const dist = Math.hypot(
            e.touches[0].clientX - e.touches[1].clientX,
            e.touches[0].clientY - e.touches[1].clientY
          );
          this.setScale(this._pinchStartScale * (dist / this._pinchStartDist));
        }
      },
      { passive: true }
    );

    this._onDeviceOrientation = (ev) => {
      if (this.mode !== "camera-ar") return;
      if (ev.alpha === null || ev.beta === null) return;
      this.gyroActive = true;
      if (this.gyroBaseAlpha === null) this.gyroBaseAlpha = ev.alpha;

      const yaw = THREE.MathUtils.degToRad(ev.alpha - this.gyroBaseAlpha);
      const pitch = THREE.MathUtils.degToRad(Math.max(15, Math.min(88, ev.beta)) - 90);
      this.gyroEuler.set(pitch, yaw * 0.75, 0, "YXZ");
      this.env.camera.quaternion.setFromEuler(this.gyroEuler);
    };
  }

  async _requestGyroPermission() {
    if (typeof DeviceOrientationEvent !== "undefined" && typeof DeviceOrientationEvent.requestPermission === "function") {
      try {
        const res = await DeviceOrientationEvent.requestPermission();
        if (res === "granted") {
          window.addEventListener("deviceorientation", this._onDeviceOrientation, true);
        }
      } catch {}
    } else if (typeof DeviceOrientationEvent !== "undefined") {
      window.addEventListener("deviceorientation", this._onDeviceOrientation, true);
    }
  }

  async enterAR() {
    if (this.mode === "3d") {
      this._savedCamPos = this.env.camera.position.clone();
      this._savedCamQuat = this.env.camera.quaternion.clone();
    }

    if (this.capabilities.isMobile) {
      await this._requestGyroPermission();
    }

    if (this.capabilities.webxrAR) {
      try {
        await this._startWebXR();
        return "webxr";
      } catch (err) {
        console.warn("WebXR start failed, trying Camera AR:", err);
      }
    }

    if (this.capabilities.hasCamera) {
      try {
        await this._startCameraAR();
        return "camera-ar";
      } catch (err) {
        console.warn("Camera unavailable/denied, activating Simulated Surface AR:", err);
      }
    }

    this._startSimulatedAR();
    return "simulated-ar";
  }

  async _startWebXR() {
    const sessionInit = {
      requiredFeatures: ["hit-test"],
      optionalFeatures: ["anchors", "dom-overlay", "plane-detection"],
    };
    if (this.overlayEl) {
      sessionInit.domOverlay = { root: this.overlayEl };
    }
    const session = await navigator.xr.requestSession("immersive-ar", sessionInit);
    this.xrSession = session;
    this.mode = "webxr";
    this.placed = false;
    this.repositioning = true;
    this.hasHit = false;
    this.xrAnchor = null;

    this.env.setARMode(true, "webxr");
    this.env.kingdomRoot.visible = false;
    this.env.kingdomRoot.scale.setScalar(this.arScale);

    this.env.renderer.xr.setReferenceSpaceType("local");
    await this.env.renderer.xr.setSession(session);
    this.xrRefSpace = this.env.renderer.xr.getReferenceSpace();
    const viewerSpace = await session.requestReferenceSpace("viewer");
    this.hitTestSource = await session.requestHitTestSource({ space: viewerSpace });

    if (typeof session.requestHitTestSourceForTransientInput === "function") {
      try {
        this.transientHitTestSource = await session.requestHitTestSourceForTransientInput({
          profile: "generic-touchscreen",
        });
      } catch {
        this.transientHitTestSource = null;
      }
    }

    session.addEventListener("select", (ev) => {
      if (this.mode !== "webxr") return;
      if (!this.placed || this.repositioning) {
        this.placeAtReticle();
      } else {
        // Already locked! Forward XR select to active AR Games!
        this.onPlacedSelect?.(ev);
      }
    });

    session.addEventListener("end", () => {
      this._cleanupAfterAR();
    });

    this.onStateChange?.(this._buildStatePayload());
  }

  async _startCameraAR() {
    const constraints = this.capabilities.isMobile
      ? { video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false }
      : { video: true, audio: false };

    const stream = await navigator.mediaDevices.getUserMedia(constraints);
    this.camStream = stream;
    this.videoEl.srcObject = stream;
    this.videoEl.style.display = "block";
    await this.videoEl.play().catch(() => {});

    this.mode = "camera-ar";
    this.placed = false;
    this.repositioning = true;
    this.hasHit = true;
    this.gyroBaseAlpha = null;

    this.env.setARMode(true, "camera");
    this.env.camera.position.set(0, 0.35, 0);
    this.env.camera.rotation.set(-0.26, 0, 0);

    this.targetHitPos.set(0, -0.92, -2.5);
    this.smoothedHitPos.copy(this.targetHitPos);
    this.lastHitMatrix.makeTranslation(0, -0.92, -2.5);
    this.reticle.matrix.copy(this.lastHitMatrix);
    this.reticle.visible = true;

    this.env.kingdomRoot.visible = false;
    this.env.kingdomRoot.scale.setScalar(this.arScale);

    this.onStateChange?.(this._buildStatePayload());
  }

  _startSimulatedAR() {
    this.mode = "simulated-ar";
    this.placed = false;
    this.repositioning = true;
    this.hasHit = true;

    this.env.setARMode(true, "simulated");
    this.env.camera.position.set(0, 2.2, 5.2);
    this.env.controls.target.set(0, 0.5, 0);

    this.targetHitPos.set(0, 0, 0);
    this.smoothedHitPos.set(0, 0, 0);
    this.lastHitMatrix.makeTranslation(0, 0, 0);
    this.reticle.matrix.copy(this.lastHitMatrix);
    this.reticle.visible = true;

    this.env.kingdomRoot.visible = false;
    this.env.kingdomRoot.scale.setScalar(this.arScale);

    this.onStateChange?.(this._buildStatePayload());
  }

  placeAtReticle() {
    if (this.mode === "3d") return;
    if (!this.hasHit && this.mode === "webxr") {
      const camPos = new THREE.Vector3();
      const camDir = new THREE.Vector3(0, 0, -1);
      this.env.camera.getWorldPosition(camPos);
      this.env.camera.getWorldDirection(camDir);
      camDir.y = 0;
      if (camDir.lengthSq() < 0.01) camDir.set(0, 0, -1);
      camDir.normalize();
      const est = camPos.addScaledVector(camDir, 2.2);
      est.y = -0.92;
      this.lastHitMatrix.makeTranslation(est.x, est.y, est.z);
      this.hasHit = true;
    }

    const firstPlacement = !this.placed;
    const pos = new THREE.Vector3();
    const quat = new THREE.Quaternion();
    const scl = new THREE.Vector3();
    this.lastHitMatrix.decompose(pos, quat, scl);

    // Lock position & upright Y orientation cleanly!
    this.lockedWorldPos.copy(pos);
    this.lockedWorldQuat.set(0, 0, 0, 1);

    this.env.kingdomRoot.position.copy(this.lockedWorldPos);
    this.env.kingdomRoot.quaternion.copy(this.lockedWorldQuat);
    this.env.kingdomRoot.scale.setScalar(this.arScale);
    this.env.kingdomRoot.visible = true;
    this.env.kingdomRoot.updateMatrixWorld(true);

    this.placed = true;
    this.repositioning = false;
    this.reticle.visible = false;

    if (navigator.vibrate) {
      try { navigator.vibrate(25); } catch {}
    }

    if (this.mode === "webxr" && this.pendingAnchorHit && typeof this.pendingAnchorHit.createAnchor === "function") {
      this.pendingAnchorHit
        .createAnchor()
        .then((anchor) => {
          this.xrAnchor = anchor;
        })
        .catch(() => {});
    }

    if (firstPlacement) {
      this.onFirstPlace?.();
    }
    this.onStateChange?.(this._buildStatePayload());
  }

  /**
   * RESET POSITION: The ONLY way to unlock and move the placed Kingdom!
   */
  resetPosition() {
    if (this.mode === "3d") return;
    this.placed = false;
    this.repositioning = true;
    this.xrAnchor = null;
    this.pendingAnchorHit = null;
    this.env.kingdomRoot.visible = false;
    this.reticle.visible = true;
    this.onStateChange?.(this._buildStatePayload());
  }

  setScale(scaleVal) {
    this.arScale = Math.max(0.18, Math.min(1.8, scaleVal));
    if (this.mode !== "3d") {
      this.env.kingdomRoot.scale.setScalar(this.arScale);
    }
  }

  async exitAR() {
    if (this.xrSession) {
      await this.xrSession.end();
      return;
    }
    this._cleanupAfterAR();
  }

  _cleanupAfterAR() {
    window.removeEventListener("deviceorientation", this._onDeviceOrientation, true);
    this.gyroActive = false;
    if (this.camStream) {
      this.camStream.getTracks().forEach((t) => t.stop());
      this.camStream = null;
    }
    this.videoEl.style.display = "none";
    this.videoEl.srcObject = null;
    this.hitTestSource = null;
    this.transientHitTestSource = null;
    this.xrSession = null;
    this.xrAnchor = null;
    this.pendingAnchorHit = null;
    this.reticle.visible = false;

    this.mode = "3d";
    this.placed = false;
    this.repositioning = false;

    this.env.setARMode(false, "none");
    this.env.kingdomRoot.visible = true;
    this.env.kingdomRoot.position.set(0, 0, 0);
    this.env.kingdomRoot.quaternion.identity();
    this.env.kingdomRoot.scale.setScalar(1.0);

    if (this._savedCamPos) {
      this.env.camera.position.copy(this._savedCamPos);
      this.env.camera.quaternion.copy(this._savedCamQuat);
    } else {
      this.env.camera.position.set(0.0, 2.35, 5.65);
    }
    this.env.controls.target.set(0, 1.15, 0);
    this.onStateChange?.(this._buildStatePayload());
  }

  _buildStatePayload() {
    return {
      mode: this.mode,
      placed: this.placed,
      repositioning: this.repositioning,
      hasHit: this.hasHit,
      supportsQuickLook: this.capabilities.supportsQuickLook || this.capabilities.isIOS,
      quickLookUrl: EXPERIENCE_CONFIG.assets.usdzFallback,
    };
  }

  update(dt) {
    this.elapsed += dt;
    this.reticleUniforms.uTime.value = this.elapsed;
    this.reticleUniforms.uLocked.value = this.hasHit ? 1.0 : 0.0;
    this.reticleBrackets.rotation.y += dt * (this.hasHit ? 0.8 : 2.6);

    // Strictly lock placed Kingdom position!
    if (this.mode !== "3d" && this.placed && !this.repositioning) {
      this.reticle.visible = false;
      if (this.mode !== "webxr" || !this.xrAnchor) {
        this.env.kingdomRoot.position.copy(this.lockedWorldPos);
        this.env.kingdomRoot.quaternion.copy(this.lockedWorldQuat);
      }
      return;
    }

    if ((this.mode === "camera-ar" || this.mode === "simulated-ar") && (!this.placed || this.repositioning)) {
      if (this.mode === "camera-ar" && this.gyroActive) {
        const hit = this._screenToFloorHit(window.innerWidth * 0.5, window.innerHeight * 0.62, this.floorPlane);
        if (hit) {
          this.hasHit = true;
          this.targetHitPos.copy(hit);
        }
      }
      const alpha = 1 - Math.exp(-16 * dt);
      this.smoothedHitPos.lerp(this.targetHitPos, alpha);
      this.reticle.visible = true;
      this.reticle.matrix.makeTranslation(this.smoothedHitPos.x, this.smoothedHitPos.y + 0.006, this.smoothedHitPos.z);
      this.lastHitMatrix.copy(this.reticle.matrix);
    }
  }

  updateXRFrame(frame) {
    if (this.mode !== "webxr" || !frame || !this.xrRefSpace) return;

    // Locked after placement — never drifts!
    if (this.placed && !this.repositioning) {
      if (this.xrAnchor) {
        const anchorPose = frame.getPose(this.xrAnchor.anchorSpace, this.xrRefSpace);
        if (anchorPose) {
          this.env.kingdomRoot.position.set(
            anchorPose.transform.position.x,
            anchorPose.transform.position.y,
            anchorPose.transform.position.z
          );
        }
      }
      this.reticle.visible = false;
      return;
    }

    let results = this.hitTestSource ? frame.getHitTestResults(this.hitTestSource) : [];
    if (results.length === 0 && this.transientHitTestSource) {
      const tResults = frame.getHitTestResultsForTransientInput(this.transientHitTestSource);
      if (tResults.length > 0 && tResults[0].results.length > 0) {
        results = tResults[0].results;
      }
    }

    if (results.length > 0) {
      const hit = results[0];
      const pose = hit.getPose(this.xrRefSpace);
      if (pose) {
        this.reticle.visible = true;
        this.reticle.matrix.fromArray(pose.transform.matrix);
        this.lastHitMatrix.copy(this.reticle.matrix);
        this.pendingAnchorHit = hit;
        if (!this.hasHit) {
          this.hasHit = true;
          if (navigator.vibrate) {
            try { navigator.vibrate(15); } catch {}
          }
          this.onStateChange?.(this._buildStatePayload());
        }
        return;
      }
    }

    this.reticle.visible = true;
    const camPos = new THREE.Vector3();
    const camDir = new THREE.Vector3(0, 0, -1);
    this.env.camera.getWorldPosition(camPos);
    this.env.camera.getWorldDirection(camDir);
    camDir.y = 0;
    if (camDir.lengthSq() < 0.01) camDir.set(0, 0, -1);
    camDir.normalize();
    const est = camPos.addScaledVector(camDir, 2.0);
    est.y = -0.92;
    this.reticle.matrix.makeTranslation(est.x, est.y, est.z);
    this.lastHitMatrix.copy(this.reticle.matrix);
  }
}
