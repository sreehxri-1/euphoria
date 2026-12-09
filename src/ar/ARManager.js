import * as THREE from "three";
import { EXPERIENCE_CONFIG } from "../config/experienceConfig.js";

/**
 * Unified Cross-Device AR Placement Manager (PC & Mobile).
 *
 * Tiers:
 *  1. WebXR immersive-ar (Android Chrome / WebXR): real horizontal surface hit-test, XRAnchor, pinch/slider scale, reposition.
 *  2. Live Camera Surface AR (iOS Safari / Mobile / PC Webcam): live camera feed + raycast horizontal surface placement, drag-rotate, pinch/wheel scale.
 *  3. Simulated Surface AR Studio (PC without webcam or denied camera): virtual surface grid + mouse-hover reticle + click-to-place/reposition.
 *  4. Native fallbacks exposed for mobile: Apple AR Quick Look (.usdz) and Android Scene Viewer (.glb).
 */
export class ARManager {
  constructor({ env, capabilities, videoEl, overlayEl, onStateChange, onFirstPlace }) {
    this.env = env;
    this.capabilities = capabilities;
    this.videoEl = videoEl;
    this.overlayEl = overlayEl;
    this.onStateChange = onStateChange;
    this.onFirstPlace = onFirstPlace;

    this.mode = "3d"; // '3d' | 'webxr' | 'camera-ar' | 'simulated-ar'
    this.xrSession = null;
    this.hitTestSource = null;
    this.xrRefSpace = null;
    this.xrAnchor = null;
    this.pendingAnchorHit = null;

    this.placed = false;
    this.repositioning = false;
    this.hasHit = false;
    this.arScale = 0.44;
    this.arRotationY = 0.0;
    this.camStream = null;

    this.lastHitMatrix = new THREE.Matrix4();
    this.raycaster = new THREE.Raycaster();
    this.floorPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0.78); // y = -0.78 in camera-ar
    this.simFloorPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0.0); // y = 0 in simulated-ar

    this._savedCamPos = null;
    this._savedCamQuat = null;
    this._pinchStartDist = 0;
    this._pinchStartScale = this.arScale;

    this._createReticle();
    this._bindInteractions();
  }

  _createReticle() {
    const outer = new THREE.RingGeometry(0.18, 0.23, 40);
    outer.rotateX(-Math.PI / 2);
    const inner = new THREE.RingGeometry(0.05, 0.085, 28);
    inner.rotateX(-Math.PI / 2);

    const matOuter = new THREE.MeshBasicMaterial({
      color: 0x16f588,
      transparent: true,
      opacity: 0.92,
      side: THREE.DoubleSide,
    });
    const matInner = new THREE.MeshBasicMaterial({
      color: 0xe6b84c,
      transparent: true,
      opacity: 0.95,
      side: THREE.DoubleSide,
    });

    this.reticle = new THREE.Group();
    this.reticle.add(new THREE.Mesh(outer, matOuter));
    this.reticle.add(new THREE.Mesh(inner, matInner));
    this.reticle.matrixAutoUpdate = false;
    this.reticle.visible = false;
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
    // Clamp distance to a sensible range (0.8m .. 9m)
    if (out.distanceTo(this.env.camera.position) > 9.0) {
      const dir = out.clone().sub(this.env.camera.position).normalize();
      out.copy(this.env.camera.position).addScaledVector(dir, 5.5);
      out.y = -plane.constant;
    }
    return out;
  }

  _bindInteractions() {
    const canvas = this.env.canvas;
    let dragging = false;
    let lastX = 0;

    canvas.addEventListener("pointermove", (e) => {
      if (this.mode === "camera-ar" || this.mode === "simulated-ar") {
        if (!this.placed || this.repositioning) {
          const plane = this.mode === "camera-ar" ? this.floorPlane : this.simFloorPlane;
          const hit = this._screenToFloorHit(e.clientX, e.clientY, plane);
          if (hit) {
            this.hasHit = true;
            this.reticle.visible = true;
            this.reticle.matrix.makeTranslation(hit.x, hit.y + 0.005, hit.z);
            this.lastHitMatrix.copy(this.reticle.matrix);
          }
        } else if (dragging && this.mode === "camera-ar") {
          const dx = e.clientX - lastX;
          lastX = e.clientX;
          this.arRotationY += dx * 0.008;
          this.env.kingdomRoot.rotation.y = this.arRotationY;
        }
      }
    });

    canvas.addEventListener("pointerdown", (e) => {
      if (this.mode === "camera-ar" || this.mode === "simulated-ar") {
        dragging = true;
        lastX = e.clientX;
        if (!this.placed || this.repositioning) {
          const plane = this.mode === "camera-ar" ? this.floorPlane : this.simFloorPlane;
          const hit = this._screenToFloorHit(e.clientX, e.clientY, plane);
          if (hit) {
            this.hasHit = true;
            this.lastHitMatrix.makeTranslation(hit.x, hit.y, hit.z);
            this.placeAtReticle();
          }
        }
      }
    });

    window.addEventListener("pointerup", () => {
      dragging = false;
    });

    // Mouse wheel scaling in Camera AR
    canvas.addEventListener(
      "wheel",
      (e) => {
        if (this.mode === "camera-ar") {
          e.preventDefault();
          this.setScale(this.arScale - e.deltaY * 0.0005);
        }
      },
      { passive: false }
    );

    // Mobile two-finger pinch scaling in AR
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
  }

  getAndroidSceneViewerUrl() {
    const modelUrl = new URL(EXPERIENCE_CONFIG.assets.platformModel, window.location.href).href;
    const title = encodeURIComponent("EUPHORIA — WAY TO LATVERIA");
    return `intent://arvr.google.com/scene-viewer/1.0?file=${encodeURIComponent(modelUrl)}&mode=ar_preferred&title=${title}#Intent;scheme=https;package=com.google.android.googlequicksearchbox;action=android.intent.action.VIEW;S.browser_fallback_url=${encodeURIComponent(window.location.href)};end;`;
  }

  async enterAR() {
    // Save 3D camera pose before switching into AR
    if (this.mode === "3d") {
      this._savedCamPos = this.env.camera.position.clone();
      this._savedCamQuat = this.env.camera.quaternion.clone();
    }

    // 1. Try native WebXR immersive-ar first (Android Chrome, WebXR headsets/browsers)
    if (this.capabilities.webxrAR) {
      try {
        await this._startWebXR();
        return "webxr";
      } catch (err) {
        console.warn("WebXR start failed, trying Camera AR:", err);
      }
    }

    // 2. Try Live Camera Surface AR (iOS Safari, PC with Webcam, Android without WebXR)
    if (this.capabilities.hasCamera) {
      try {
        await this._startCameraAR();
        return "camera-ar";
      } catch (err) {
        console.warn("Camera unavailable/denied, activating Simulated Surface AR:", err);
      }
    }

    // 3. Always succeed on PC/Desktop without webcam via Simulated Surface AR Studio!
    this._startSimulatedAR();
    return "simulated-ar";
  }

  async _startWebXR() {
    const sessionInit = {
      requiredFeatures: ["hit-test"],
      optionalFeatures: ["anchors", "dom-overlay"],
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

    session.addEventListener("select", () => {
      if (this.mode === "webxr" && (!this.placed || this.repositioning)) {
        this.placeAtReticle();
      }
    });

    session.addEventListener("end", () => {
      this._cleanupAfterAR();
    });

    this.onStateChange?.(this._buildStatePayload());
  }

  async _startCameraAR() {
    const constraints = this.capabilities.isMobile
      ? { video: { facingMode: { ideal: "environment" } }, audio: false }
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

    this.env.setARMode(true, "camera");
    this.env.camera.position.set(0, 0.35, 0);
    this.env.camera.rotation.set(-0.22, 0, 0);

    // Default initial surface reticle in front of camera
    this.lastHitMatrix.makeTranslation(0, -0.78, -3.2);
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
    this.env.controls.target.set(0, 0.6, 0);

    this.lastHitMatrix.makeTranslation(0, 0, 0);
    this.reticle.matrix.copy(this.lastHitMatrix);
    this.reticle.visible = true;

    this.env.kingdomRoot.visible = false;
    this.env.kingdomRoot.scale.setScalar(this.arScale);

    this.onStateChange?.(this._buildStatePayload());
  }

  placeAtReticle() {
    if (this.mode === "3d") return;
    if (!this.hasHit && this.mode === "webxr") return;

    const firstPlacement = !this.placed;
    const pos = new THREE.Vector3();
    const quat = new THREE.Quaternion();
    const scl = new THREE.Vector3();
    this.lastHitMatrix.decompose(pos, quat, scl);

    this.env.kingdomRoot.position.copy(pos);
    this.env.kingdomRoot.quaternion.copy(quat);
    this.env.kingdomRoot.rotation.y = this.arRotationY;
    this.env.kingdomRoot.scale.setScalar(this.arScale);
    this.env.kingdomRoot.visible = true;

    this.placed = true;
    this.repositioning = false;
    this.reticle.visible = false;

    // Request real WebXR anchor if available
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

  enableReposition() {
    if (this.mode === "3d") return;
    this.repositioning = true;
    this.xrAnchor = null;
    if (this.mode === "webxr") {
      this.placed = false;
    }
    this.reticle.visible = true;
    this.onStateChange?.(this._buildStatePayload());
  }

  setScale(scaleVal) {
    this.arScale = Math.max(0.16, Math.min(2.0, scaleVal));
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
    if (this.camStream) {
      this.camStream.getTracks().forEach((t) => t.stop());
      this.camStream = null;
    }
    this.videoEl.style.display = "none";
    this.videoEl.srcObject = null;
    this.hitTestSource = null;
    this.xrSession = null;
    this.xrAnchor = null;
    this.pendingAnchorHit = null;
    this.reticle.visible = false;

    this.mode = "3d";
    this.placed = false;
    this.repositioning = false;
    this.arRotationY = 0;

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
      isAndroid: this.capabilities.isAndroid,
      sceneViewerUrl: this.getAndroidSceneViewerUrl(),
    };
  }

  updateXRFrame(frame) {
    if (this.mode !== "webxr" || !frame || !this.xrRefSpace) return;

    // Keep anchored position locked in physical space
    if (this.placed && !this.repositioning && this.xrAnchor) {
      const anchorPose = frame.getPose(this.xrAnchor.anchorSpace, this.xrRefSpace);
      if (anchorPose) {
        this.env.kingdomRoot.position.set(
          anchorPose.transform.position.x,
          anchorPose.transform.position.y,
          anchorPose.transform.position.z
        );
      }
      this.reticle.visible = false;
      return;
    }

    if (!this.hitTestSource || (this.placed && !this.repositioning)) {
      this.reticle.visible = false;
      return;
    }

    const results = frame.getHitTestResults(this.hitTestSource);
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
          this.onStateChange?.(this._buildStatePayload());
        }
        return;
      }
    }
    this.reticle.visible = false;
  }
}
