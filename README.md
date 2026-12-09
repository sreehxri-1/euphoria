# Euphoria 2k26 — Way to Latveria (AR 3D Monument)

**Computer Science Department • Rajagiri College of Social Sciences**

An AR-ready animated 3D monument designed for real-surface placement (floors and tabletops), featuring an **Earth-Burst emergence intro animation** followed by a synchronized **12-second portal showcase loop**.

## Files
- `euphoria-2k26-latveria.glb` — Binary glTF 2.0 model for Android Scene Viewer, WebXR, `<model-viewer>`, Blender, and desktop 3D viewers.
- `euphoria-2k26-latveria.usdz` — Apple AR Quick Look package for iOS/iPadOS devices.
- `index.html`, `glb_viewer.js`, `styles.css` — Interactive WebGL2 3D & Web AR showcase with Replay Earth Burst, camera presets, and live camera preview.
- `scripts/` — Pure-Python procedural 3D generator (`build_monument.py`, `ttf_mesh.py`, `geom.py`, `textures.py`, `exporters.py`, `validate_models.py`).

## Deploy for Mobile AR (GitHub Pages / HTTPS)
1. Enable **GitHub Pages** on this repository (serving the root branch).
2. Open the HTTPS GitHub Pages URL on an Android or iOS phone.
3. Tap **Place on Real Surface (AR)** to place the monument onto any real floor or table surface.
