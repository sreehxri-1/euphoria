import * as THREE from "three";
import { EXPERIENCE_CONFIG } from "../config/experienceConfig.js";

/**
 * Professional Cross-Device AR Placement & Tracking Engine (PC & Mobile).
 *
 * Accuracy & Locking:
 *  - WebXR (Android Chrome): Creates real XRAnchor INSIDE active XRFrame callback + multi-frame
 *    smoothed horizontal surface hit-testing + strict Y-up horizon alignment.
 *  - Camera AR (iOS Safari / PC Webcam): Exact W3C DeviceOrientation quaternion + screen-angle
 *    compensation + 48x36 video optical-flow stabilization so panning keeps the model locked!
 *  - Strict Lock: Placed position/orientation NEVER change when moving the camera. Only "Reset Position" unlocks.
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
    this.anchorRequested = false;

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
    this.hitFilterReady = false;
    this.raycaster = new THREE.Raycaster();
    this.floorPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0.92);
    this.simFloorPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0.0);

    // W3C DeviceOrientation camera quaternion state
    this.gyroActive = false;
    this.gyroBaseYaw = null;
    this.targetCamQuat = new THREE.Quaternion();
    this.smoothedCamQuat = new THREE.Quaternion();
    this._qZ = new THREE.Vector3(0, 0, 1);
    this._q1 = new THREE.Quaternion(-Math.sqrt(0.5), 0, 0, Math.sqrt(0.5)); // -90 deg X
    this._q0 = new THREE.Quaternion();
    this._euler = new THREE.Euler();

    // Lightweight 48x36 Video Optical Flow Stabilization for Camera AR without Gyro
    this.flowW = 48;
    this.flowH = 36;
    this.flowCanvas = document.createElement("canvas");
    this.flowCanvas.width = this.flowW;
    this.flowCanvas.height = this.flowH;
    this.flowCtx = this.flowCanvas.getContext("2d", { willReadFrequently: true });
    this.prevLuma = null;
    this.flowYaw = 0;
    this.flowPitch = -0.22;

    this._savedCamPos = null;
    this._savedCamQuat = null;
    this._pinchStartDist = 0;
    this._pinchStartScale = this.arScale;

    this._createScannerReticle();
    this._bindInteractions();
  }

  _createScannerReticle() {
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

    // Exact W3C DeviceOrientation -> Three.js Camera Quaternion
    this._onDeviceOrientation = (ev) => {
      if (this.mode !== "camera-ar" || ev.alpha === null || ev.beta === null || ev.gamma === null) return;
      this.gyroActive = true;
      if (this.gyroBaseYaw === null) this.gyroBaseYaw = ev.alpha;

      const alpha = THREE.MathUtils.degToRad(ev.alpha - this.gyroBaseYaw);
      const beta = THREE.MathUtils.degToRad(ev.beta);
      const gamma = THREE.MathUtils.degToRad(ev.gamma);
      const orientAngle = window.screen?.orientation?.angle ?? (window.orientation || 0);
      const orient = THREE.MathUtils.degToRad(orientAngle);

      this._euler.set(beta, alpha, -gamma, "YXZ");
      this.targetCamQuat.setFromEuler(this._euler);
      this.targetCamQuat.multiply(this._q1);
      this._q0.setFromAxisAngle(this._qZ, -orient);
      this.targetCamQuat.multiply(this._q0);
    };
  }

  _updateOpticalFlow(dt) {
    if (this.mode !== "camera-ar" || this.gyroActive || !this.placed || this.repositioning) return;
    if (this.videoEl.readyState < 2) return;

    const w = this.flowW;
    const h = this.flowH;
    this.flowCtx.drawImage(this.videoEl, 0, 0, w, h);
    const data = this.flowCtx.getImageData(0, 0, w, h).data;
    const luma = new Uint8Array(w * h);
    for (let i = 0; i < w * h; i++) {
      const idx = i * 4;
      luma[i] = (data[idx] * 77 + data[idx + 1] * 150 + data[idx + 2] * 29) >> 8;
    }

    if (this.prevLuma) {
      // Search shift (-3..+3 px) on central 32x24 patch
      let bestDx = 0, bestDy = 0, bestErr = Infinity;
      for (let dy = -3; dy <= 3; dy++) {
        for (let dx = -3; dx <= 3; dx++) {
          let err = 0;
          for (let y = 6; y < h - 6; y += 2) {
            const row = y * w;
            const prevRow = (y - dy) * w;
            for (let x = 8; x < w - 8; x += 2) {
              err += Math.abs(luma[row + x] - this.prevLuma[prevRow + (x - dx)]);
            }
          }
          if (err < bestErr) {
            bestErr = err;
            bestDx = dx;
            bestDy = dy;
          }
        }
      }
      // Counter-rotate camera smoothly matching physical camera pan
      const fovRad = THREE.MathUtils.degToRad(this.env.camera.fov);
      this.flowYaw += (bestDx / w) * fovRad * 0.85;
      this.flowPitch = Math.max(-0.9, Math.min(0.45, this.flowPitch - (bestDy / h) * fovRad * 0.75));
      this._euler.set(this.flowPitch, this.flowYaw, 0, "YXZ");
      this.env.camera.quaternion.slerp(new THREE.Quaternion().setFromEuler(this._euler), 1 - Math.exp(-18 * dt));
    }
    this.prevLuma = luma;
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
    this.hitFilterReady = false;
    this.xrAnchor = null;
    this.anchorRequested = false;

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
    this.gyroBaseYaw = null;
    this.prevLuma = null;
    this.flowYaw = 0;
    this.flowPitch = -0.24;

    this.env.setARMode(true, "camera");
    this.env.camera.position.set(0, 0.40, 0);
    this.env.camera.rotation.set(-0.24, 0, 0);
    this.smoothedCamQuat.copy(this.env.camera.quaternion);
    this.targetCamQuat.copy(this.env.camera.quaternion);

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

    // Strictly lock world position & upright horizontal horizon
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
    this.prevLuma = null;

    // Request real WebXR anchor creation INSIDE next XRFrame callback!
    if (this.mode === "webxr") {
      this.anchorRequested = true;
    }

    if (navigator.vibrate) {
      try { navigator.vibrate(25); } catch {}
    }

    if (firstPlacement) {
      this.onFirstPlace?.();
    }
    this.onStateChange?.(this._buildStatePayload());
  }

  resetPosition() {
    if (this.mode === "3d") return;
    this.placed = false;
    this.repositioning = true;
    this.xrAnchor = null;
    this.anchorRequested = false;
    this.pendingAnchorHit = null;
    this.hitFilterReady = false;
    this.prevLuma = null;
    this.env.kingdomRoot.visible = false;
    this.reticle.visible = true;
    this.onStateChange?.(this._buildStatePayload());
  }

  setScale(scaleVal) {
    this.arScale = Math.max(0.18, Math.min(1.8, scaleVal));
    if (this.mode !== "3d") {
      this.env.kingdomRoot.scale.setScalar(this.arScale);
    }
    this.onStateChange?.(this._buildStatePayload());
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
    this.prevLuma = null;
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
    this.anchorRequested = false;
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
      scale: this.arScale,
      supportsQuickLook: this.capabilities.supportsQuickLook || this.capabilities.isIOS,
      quickLookUrl: EXPERIENCE_CONFIG.assets.usdzFallback,
    };
  }

  update(dt) {
    this.elapsed += dt;
    this.reticleUniforms.uTime.value = this.elapsed;
    this.reticleUniforms.uLocked.value = this.hasHit ? 1.0 : 0.0;
    this.reticleBrackets.rotation.y += dt * (this.hasHit ? 0.8 : 2.6);

    if (this.mode === "camera-ar") {
      if (this.gyroActive) {
        this.smoothedCamQuat.slerp(this.targetCamQuat, 1 - Math.exp(-15 * dt));
        this.env.camera.quaternion.copy(this.smoothedCamQuat);
      } else {
        this._updateOpticalFlow(dt);
      }
    }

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

    // Create XRAnchor inside the active XRFrame callback (WebXR spec requirement!)
    if (this.anchorRequested && !this.xrAnchor) {
      this.anchorRequested = false;
      if (this.pendingAnchorHit && typeof this.pendingAnchorHit.createAnchor === "function") {
        this.pendingAnchorHit.createAnchor().then((anchor) => {
          this.xrAnchor = anchor;
        }).catch(() => {});
      } else if (typeof frame.createAnchor === "function") {
        const xform = new XRRigidTransform(
          { x: this.lockedWorldPos.x, y: this.lockedWorldPos.y, z: this.lockedWorldPos.z, w: 1 },
          { x: 0, y: 0, z: 0, w: 1 }
        );
        frame.createAnchor(xform, this.xrRefSpace).then((anchor) => {
          this.xrAnchor = anchor;
        }).catch(() => {});
      }
    }

    // Locked after placement — synced directly to ARCore/SLAM anchor!
    if (this.placed && !this.repositioning) {
      if (this.xrAnchor) {
        const anchorPose = frame.getPose(this.xrAnchor.anchorSpace, this.xrRefSpace);
        if (anchorPose) {
          this.env.kingdomRoot.position.set(
            anchorPose.transform.position.x,
            anchorPose.transform.position.y,
            anchorPose.transform.position.z
          );
          this.env.kingdomRoot.quaternion.set(0, 0, 0, 1);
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
        const p = pose.transform.position;
        const rawPos = new THREE.Vector3(p.x, p.y, p.z);
        if (!this.hitFilterReady) {
          this.smoothedHitPos.copy(rawPos);
          this.hitFilterReady = true;
        } else {
          this.smoothedHitPos.lerp(rawPos, 0.35);
        }
        // Keep reticle strictly horizontal & level on floor
        this.reticle.visible = true;
        this.reticle.matrix.makeTranslation(this.smoothedHitPos.x, this.smoothedHitPos.y, this.smoothedHitPos.z);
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
