import * as THREE from "three";
import { EXPERIENCE_CONFIG } from "../config/experienceConfig.js";

/**
 * AR Placement & Fallback Manager.
 * Supports:
 *  1. WebXR immersive-ar with real horizontal surface hit-testing, reticle, anchoring, reposition & scale.
 *  2. Live Camera Surface AR fallback (getUserMedia + drag placement + scale) for non-WebXR devices.
 *  3. Apple AR Quick Look (.usdz) link on iOS Safari.
 */
export class ARManager {
  constructor({ env, capabilities, videoEl, overlayEl, onStateChange }) {
    this.env = env;
    this.capabilities = capabilities;
    this.videoEl = videoEl;
    this.overlayEl = overlayEl;
    this.onStateChange = onStateChange;

    this.mode = "3d"; // '3d' | 'webxr' | 'camera-ar'
    this.xrSession = null;
    this.hitTestSource = null;
    this.refSpace = null;
    this.anchor = null;
    this.placed = false;
    this.repositioning = false;
    this.arScale = 0.42; // ~1.7m diameter on a real floor/table by default
    this.camStream = null;
    this.lastHitMatrix = new THREE.Matrix4();
    this.hasHit = false;

    this._createReticle();
    this._bindCameraDrag();
  }

  _createReticle() {
    const outer = new THREE.RingGeometry(0.16, 0.21, 36);
    outer.rotateX(-Math.PI / 2);
    const inner = new THREE.RingGeometry(0.05, 0.08, 24);
    inner.rotateX(-Math.PI / 2);

    const mat = new THREE.MeshBasicMaterial({
      color: 0x16f588,
      transparent: true,
      opacity: 0.9,
      side: THREE.DoubleSide,
    });
    this.reticle = new THREE.Group();
    this.reticle.add(new THREE.Mesh(outer, mat));
    this.reticle.add(new THREE.Mesh(inner, mat));
    this.reticle.matrixAutoUpdate = false;
    this.reticle.visible = false;
    this.env.scene.add(this.reticle);
  }

  _bindCameraDrag() {
    let dragging = false;
    this.env.canvas.addEventListener("pointerdown", (e) => {
      if (this.mode !== "camera-ar") return;
      dragging = true;
      this._placeInCameraSpace(e.clientX, e.clientY);
    });
    this.env.canvas.addEventListener("pointermove", (e) => {
      if (this.mode !== "camera-ar" || !dragging || !this.repositioning) return;
      this._placeInCameraSpace(e.clientX, e.clientY);
    });
    window.addEventListener("pointerup", () => {
      dragging = false;
    });
  }

  _placeInCameraSpace(clientX, clientY) {
    const nx = (clientX / Math.max(1, window.innerWidth)) * 2 - 1;
    const ny = -(clientY / Math.max(1, window.innerHeight)) * 2 + 1;
    // Project onto virtual horizontal surface at y = -0.65 relative to camera
    this.env.kingdomRoot.position.set(nx * 1.4, -0.75 + ny * 0.45, -3.2);
    this.env.kingdomRoot.visible = true;
    this.placed = true;
    this.repositioning = false;
    this.reticle.visible = false;
    this.onStateChange?.({ mode: this.mode, placed: true, hasHit: true });
  }

  async enterAR() {
    if (this.capabilities.webxrAR) {
      try {
        await this._startWebXR();
        return "webxr";
      } catch (err) {
        console.warn("WebXR start failed, falling back to Camera AR:", err);
      }
    }
    if (this.capabilities.hasCamera) {
      try {
        await this._startCameraAR();
        return "camera-ar";
      } catch (err) {
        console.warn("Camera permission denied or unavailable:", err);
        throw err;
      }
    }
    throw new Error("No camera or WebXR AR hardware available on this device.");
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
    this.anchor = null;

    this.env.setARMode(true);
    this.env.kingdomRoot.visible = false;
    this.env.kingdomRoot.scale.setScalar(this.arScale);

    await this.env.renderer.xr.setSession(session);
    this.refSpace = await session.requestReferenceSpace("local");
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

    this.onStateChange?.({ mode: "webxr", placed: false, hasHit: false, quickLookUrl: EXPERIENCE_CONFIG.assets.usdzFallback });
  }

  async _startCameraAR() {
    const stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: "environment" },
      audio: false,
    });
    this.camStream = stream;
    this.videoEl.srcObject = stream;
    this.videoEl.style.display = "block";

    this.mode = "camera-ar";
    this.placed = false;
    this.repositioning = true;

    this.env.setARMode(true);
    // Reset camera to forward-facing horizon for live camera overlay
    this._savedCamPos = this.env.camera.position.clone();
    this._savedCamQuat = this.env.camera.quaternion.clone();
    this.env.camera.position.set(0, 0.35, 0);
    this.env.camera.rotation.set(-0.18, 0, 0);

    this.env.kingdomRoot.scale.setScalar(this.arScale);
    this.env.kingdomRoot.position.set(0, -0.75, -3.2);
    this.env.kingdomRoot.visible = true;
    this.placed = true;
    this.repositioning = false;

    this.onStateChange?.({
      mode: "camera-ar",
      placed: true,
      hasHit: true,
      supportsQuickLook: this.capabilities.supportsQuickLook,
      quickLookUrl: EXPERIENCE_CONFIG.assets.usdzFallback,
    });
  }

  placeAtReticle() {
    if (this.mode === "camera-ar") {
      this.repositioning = false;
      this.placed = true;
      this.onStateChange?.({ mode: this.mode, placed: true, hasHit: true });
      return;
    }
    if (!this.hasHit) return;
    const pos = new THREE.Vector3();
    const quat = new THREE.Quaternion();
    const scl = new THREE.Vector3();
    this.lastHitMatrix.decompose(pos, quat, scl);

    this.env.kingdomRoot.position.copy(pos);
    this.env.kingdomRoot.quaternion.copy(quat);
    this.env.kingdomRoot.scale.setScalar(this.arScale);
    this.env.kingdomRoot.visible = true;

    this.placed = true;
    this.repositioning = false;
    this.reticle.visible = false;
    this.onStateChange?.({ mode: "webxr", placed: true, hasHit: true });
  }

  enableReposition() {
    if (this.mode === "3d") return;
    this.repositioning = true;
    if (this.mode === "webxr") {
      this.placed = false;
    }
    this.onStateChange?.({ mode: this.mode, placed: this.placed, repositioning: true });
  }

  setScale(scaleVal) {
    this.arScale = Math.max(0.18, Math.min(2.0, scaleVal));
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
    if (this.camStream) {
      this.camStream.getTracks().forEach((t) => t.stop());
      this.camStream = null;
    }
    this.videoEl.style.display = "none";
    this.videoEl.srcObject = null;
    this.hitTestSource = null;
    this.xrSession = null;
    this.reticle.visible = false;

    this.mode = "3d";
    this.placed = false;
    this.repositioning = false;

    this.env.setARMode(false);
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
    this.onStateChange?.({ mode: "3d", placed: false, hasHit: false });
  }

  updateXRFrame(frame) {
    if (this.mode !== "webxr" || !frame || !this.hitTestSource || !this.refSpace) return;
    if (this.placed && !this.repositioning) {
      this.reticle.visible = false;
      return;
    }
    const results = frame.getHitTestResults(this.hitTestSource);
    if (results.length > 0) {
      const pose = results[0].getPose(this.refSpace);
      if (pose) {
        this.reticle.visible = true;
        this.reticle.matrix.fromArray(pose.transform.matrix);
        this.lastHitMatrix.copy(this.reticle.matrix);
        if (!this.hasHit) {
          this.hasHit = true;
          this.onStateChange?.({ mode: "webxr", placed: this.placed, hasHit: true });
        }
        return;
      }
    }
    this.reticle.visible = false;
  }
}
