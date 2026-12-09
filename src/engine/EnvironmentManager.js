import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { EXPERIENCE_CONFIG } from "../config/experienceConfig.js";

/**
 * Manages the Three.js Renderer, Cinematic Lighting, Volumetric God-Rays,
 * Lazy-Loaded Kingdom GLB Modules, and Camera/AR Root Rig.
 */
export class EnvironmentManager {
  constructor(canvas, capabilities) {
    this.canvas = canvas;
    this.capabilities = capabilities;
    this.quality = capabilities.recommendedQuality;

    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.FogExp2(EXPERIENCE_CONFIG.palette.fog, 0.055);

    this.camera = new THREE.PerspectiveCamera(48, window.innerWidth / Math.max(1, window.innerHeight), 0.05, 80);
    this.camera.position.set(0.0, 2.35, 5.65);

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: !capabilities.isMobile,
      alpha: true,
      powerPreference: "high-performance",
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, capabilities.isMobile ? 1.5 : 2.0));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.renderer.localClippingEnabled = true;
    this.renderer.xr.enabled = true;

    // PMREM metallic environment for crisp gold & obsidian reflections
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.envTexture = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environment = this.envTexture;
    pmrem.dispose();

    // Post-processing UnrealBloom (used in 3D browser mode, bypassed automatically during WebXR AR)
    this.composer = new EffectComposer(this.renderer);
    this.renderPass = new RenderPass(this.scene, this.camera);
    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(window.innerWidth, window.innerHeight),
      capabilities.isMobile ? 0.35 : 0.48,
      0.55,
      0.82
    );
    this.outputPass = new OutputPass();
    this.composer.addPass(this.renderPass);
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(this.outputPass);

    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.06;
    this.controls.target.set(0, 1.15, 0);
    this.controls.minDistance = 2.0;
    this.controls.maxDistance = 12.0;
    this.controls.maxPolarAngle = Math.PI * 0.49;

    // Root container anchored to ground (0,0,0) in 3D or placed onto AR surface
    this.kingdomRoot = new THREE.Group();
    this.kingdomRoot.name = "LatveriaKingdomRoot";
    this.scene.add(this.kingdomRoot);

    this.modules = {
      platform: null,
      pillars: null,
      royalCore: null,
    };
    this.nodes = {};
    this.materials = {};
    this.arMode = false;
    this.shakeIntensity = 0;

    this._setupLighting();
    this._setupVolumetricBeams();
    this._setupGroundBackdrop();
  }

  _setupLighting() {
    this.hemiLight = new THREE.HemisphereLight(0x6bdba8, 0x0a1014, 0.65);
    this.scene.add(this.hemiLight);

    this.keyLight = new THREE.DirectionalLight(0xdff5ff, 1.85);
    this.keyLight.position.set(4.5, 8.0, 5.5);
    this.scene.add(this.keyLight);

    this.rimLight = new THREE.DirectionalLight(0xffcf70, 1.25);
    this.rimLight.position.set(-5.0, 4.2, -4.5);
    this.scene.add(this.rimLight);

    // Dynamic subterranean & core emerald lights attached to kingdomRoot
    this.pitLight = new THREE.PointLight(0x16f588, 0.0, 7.5, 1.5);
    this.pitLight.position.set(0, 0.45, 0);
    this.kingdomRoot.add(this.pitLight);

    this.coreLight = new THREE.PointLight(0x36ffd2, 0.0, 9.0, 1.4);
    this.coreLight.position.set(0, 1.35, 0);
    this.kingdomRoot.add(this.coreLight);
  }

  _setupVolumetricBeams() {
    // Custom additive GLSL volumetric light cone rising from underground pit / energy core
    const coneGeo = new THREE.CylinderGeometry(1.15, 0.42, 4.2, 32, 1, true);
    coneGeo.translate(0, 2.1, 0);
    this.beamUniforms = {
      uTime: { value: 0 },
      uIntensity: { value: 0 },
      uColor: { value: new THREE.Color(0x16f588) },
    };
    const beamMat = new THREE.ShaderMaterial({
      uniforms: this.beamUniforms,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      vertexShader: `
        varying vec2 vUv;
        varying vec3 vNormalView;
        varying vec3 vViewPos;
        void main() {
          vUv = uv;
          vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
          vViewPos = -mvPos.xyz;
          vNormalView = normalize(normalMatrix * normal);
          gl_Position = projectionMatrix * mvPos;
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform float uIntensity;
        uniform vec3 uColor;
        varying vec2 vUv;
        varying vec3 vNormalView;
        varying vec3 vViewPos;
        void main() {
          vec3 V = normalize(vViewPos);
          float fres = pow(abs(dot(normalize(vNormalView), V)), 1.5);
          float verticalFade = smoothstep(0.0, 0.14, vUv.y) * pow(1.0 - vUv.y, 1.4);
          float streaks = 0.65 + 0.35 * sin(vUv.x * 37.699 - uTime * 2.2) * cos(vUv.x * 18.85 + uTime * 1.3);
          float alpha = fres * verticalFade * streaks * uIntensity * 0.42;
          gl_FragColor = vec4(uColor * (1.2 + 0.4 * streaks), alpha);
        }
      `,
    });
    this.volumetricBeam = new THREE.Mesh(coneGeo, beamMat);
    this.volumetricBeam.visible = false;
    this.kingdomRoot.add(this.volumetricBeam);
  }

  _setupGroundBackdrop() {
    // Subtle dark obsidian horizon floor in 3D browser mode (hidden in AR!)
    const floorGeo = new THREE.CircleGeometry(14, 48);
    floorGeo.rotateX(-Math.PI / 2);
    const floorMat = new THREE.MeshStandardMaterial({
      color: 0x060a09,
      roughness: 0.88,
      metalness: 0.18,
    });
    this.groundFloor = new THREE.Mesh(floorGeo, floorMat);
    this.groundFloor.position.y = -0.002;
    this.kingdomRoot.add(this.groundFloor);
  }

  setARMode(enabled) {
    this.arMode = enabled;
    this.groundFloor.visible = !enabled;
    this.scene.fog = enabled ? null : new THREE.FogExp2(EXPERIENCE_CONFIG.palette.fog, 0.055);
    this.controls.enabled = !enabled;
  }

  setQuality(tier) {
    this.quality = tier;
    const maxDpr = tier === "mobile" ? 1.15 : (tier === "balanced" ? 1.5 : 2.0);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, maxDpr));
    this.bloomPass.strength = tier === "mobile" ? 0.25 : 0.48;
  }

  async loadInitialAssets(onProgress) {
    const loader = new GLTFLoader();
    // Load primary Stage 1-3 asset first so opening is ultra-fast (~1.5 MB)
    const gltf1 = await this._loadGLBWithProgress(loader, EXPERIENCE_CONFIG.assets.platformModel, (pct) => {
      onProgress?.(Math.round(pct * 0.65), "Awakening Ancient Stone Platform & Mechanism…");
    });
    this.modules.platform = gltf1.scene;
    this.kingdomRoot.add(this.modules.platform);
    this._indexSceneNodes(this.modules.platform);

    onProgress?.(75, "Calibrating Dynamic 3D Typography & Audio…");
    return true;
  }

  async lazyLoadRemainingAssets(onModuleLoaded) {
    const loader = new GLTFLoader();
    try {
      if (!this.modules.pillars) {
        const gltf2 = await loader.loadAsync(EXPERIENCE_CONFIG.assets.pillarsModel);
        this.modules.pillars = gltf2.scene;
        this.modules.pillars.visible = false;
        this.kingdomRoot.add(this.modules.pillars);
        this._indexSceneNodes(this.modules.pillars);
        onModuleLoaded?.("pillars");
      }
      if (!this.modules.royalCore) {
        const gltf3 = await loader.loadAsync(EXPERIENCE_CONFIG.assets.royalCoreModel);
        this.modules.royalCore = gltf3.scene;
        this.modules.royalCore.visible = false;
        this.kingdomRoot.add(this.modules.royalCore);
        this._indexSceneNodes(this.modules.royalCore);
        onModuleLoaded?.("royalCore");
      }
    } catch (err) {
      console.warn("Lazy module load warning:", err);
    }
  }

  _loadGLBWithProgress(loader, url, onPct) {
    return new Promise((resolve, reject) => {
      loader.load(
        url,
        (gltf) => {
          onPct?.(100);
          resolve(gltf);
        },
        (evt) => {
          if (evt.lengthComputable && evt.total > 0) {
            onPct?.((evt.loaded / evt.total) * 100);
          } else {
            onPct?.(45);
          }
        },
        reject
      );
    });
  }

  _indexSceneNodes(root) {
    root.traverse((obj) => {
      if (obj.name) {
        this.nodes[obj.name] = obj;
      }
      if (obj.isMesh && obj.material && obj.material.name) {
        this.materials[obj.material.name] = obj.material;
      }
    });
  }

  triggerCameraShake(amount) {
    this.shakeIntensity = Math.max(this.shakeIntensity, amount);
  }

  update(dt, elapsed) {
    this.beamUniforms.uTime.value = elapsed;
    if (!this.arMode) {
      this.controls.update();
      if (this.shakeIntensity > 0.001) {
        const sx = (Math.random() - 0.5) * this.shakeIntensity;
        const sy = (Math.random() - 0.5) * this.shakeIntensity * 0.7;
        this.camera.position.x += sx;
        this.camera.position.y += sy;
        this.shakeIntensity *= Math.pow(0.08, dt);
      } else {
        this.shakeIntensity = 0;
      }
    }
  }

  render() {
    if (this.renderer.xr.isPresenting || this.arMode || this.quality === "mobile") {
      this.renderer.render(this.scene, this.camera);
    } else {
      this.composer.render();
    }
  }

  resize() {
    const w = window.innerWidth;
    const h = Math.max(1, window.innerHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    this.composer.setSize(w, h);
  }
}
