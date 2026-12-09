# EUPHORIA — WAY TO LATVERIA (3D & WebXR AR Experience)

**Computer Science Department • Rajagiri College of Social Sciences**

A complete cinematic 68-second 3D & Augmented Reality experience built with **Three.js**, **modular glTF 2.0 (`.glb`) + Apple AR Quick Look (`.usdz`)**, **GLSL shader particle & firework systems**, **dynamic extruded 3D typography**, and **Web Audio API sound synthesis**.

## Architecture
- `src/config/experienceConfig.js` — Central configuration for the 8-scene timeline (`0–68s`), editable 7-stage dynamic text sequence, firework cues, palette, and asset paths.
- `src/engine/EnvironmentManager.js` — Three.js renderer, ACESFilmic tone mapping, PMREM lighting, volumetric GLSL light shafts, Bloom post-processing, and progressive/lazy GLB loading.
- `src/engine/ParticleSystem.js` — Shader-based orbital motes, volumetric dust/smoke plumes, instanced tumbling stone debris, ambient embers, and GLSL ground shockwave rings.
- `src/engine/FireworksSystem.js` — Golden chrysanthemum, emerald sphere, multi-stage sub-shell fireworks, smoke trails, and audio synchronization callbacks.
- `src/engine/DynamicTypography.js` — Runtime 3D extruded gold & emerald-edged typography engine supporting 7 unique transitions across all 7 phrases.
- `src/engine/AnimationTimeline.js` — 68-second 8-scene choreographer (`THE SIGNAL` through `FINAL BRAND REVEAL`).
- `src/audio/AudioManager.js` — Web Audio API synthesizer for underground rumbles, stone cracking, machinery, energy charging, bass drops, fireworks, thunder, and orchestral climax with Master Volume, SFX, and Music toggles.
- `src/ar/ARManager.js` — WebXR `immersive-ar` horizontal surface hit-testing, reticle, anchoring, reposition, scale, and exit controls, plus live camera AR fallback and iOS `.usdz` Quick Look support.
- `src/ui/UIController.js` & `src/utils/DeviceCompatibility.js` — Opening UI (`WAY TO LATVERIA`), loading progress screen, HUD, and mobile GPU quality adaptation.
- `assets/models/` — Modular `.glb` assets (`ancient-platform-mechanism.glb`, `four-monumental-pillars.glb`, `royal-monument-core.glb`) and `way-to-latveria-ar.usdz`.
