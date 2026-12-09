/**
 * Zero-dependency WebGL2 Binary glTF 2.0 (.glb) Renderer & Keyframe Animator
 * Built for Euphoria 2k27 - Way to Latveria AR Monument
 */

const VS_SRC = `#version 300 es
precision highp float;
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aNrm;
layout(location = 2) in vec2 aUv;

uniform mat4 uModel;
uniform mat4 uViewProj;
uniform mat3 uNormalMat;

out vec3 vWorldPos;
out vec3 vNormal;
out vec2 vUv;

void main() {
  vec4 wp = uModel * vec4(aPos, 1.0);
  vWorldPos = wp.xyz;
  vNormal = normalize(uNormalMat * aNrm);
  vUv = aUv;
  gl_Position = uViewProj * wp;
}`;

const FS_SRC = `#version 300 es
precision highp float;

in vec3 vWorldPos;
in vec3 vNormal;
in vec2 vUv;

uniform vec3 uCamPos;
uniform vec4 uBaseColor;
uniform float uMetallic;
uniform float uRoughness;
uniform vec3 uEmissive;
uniform int uHasBaseTex;
uniform int uHasEmissiveTex;
uniform sampler2D uBaseTex;
uniform sampler2D uEmissiveTex;
uniform int uDoubleSided;

out vec4 outColor;

vec3 fresnelSchlick(float cosTheta, vec3 F0) {
  return F0 + (1.0 - F0) * pow(clamp(1.0 - cosTheta, 0.0, 1.0), 5.0);
}

void main() {
  vec4 base = uBaseColor;
  if (uHasBaseTex == 1) {
    base *= texture(uBaseTex, vUv);
  }
  if (base.a < 0.01) discard;

  vec3 N = normalize(vNormal);
  if (uDoubleSided == 1 && !gl_FrontFacing) N = -N;
  vec3 V = normalize(uCamPos - vWorldPos);

  vec3 albedo = pow(base.rgb, vec3(2.2));
  vec3 F0 = mix(vec3(0.04), albedo, uMetallic);
  float rough = clamp(uRoughness, 0.08, 0.98);
  float shininess = mix(128.0, 6.0, rough * rough);

  // 3-point studio + Latverian emerald portal bounce lighting
  vec3 lightDirs[3];
  vec3 lightCols[3];
  lightDirs[0] = normalize(vec3(2.2, 3.6, 2.8));
  lightCols[0] = vec3(2.3, 2.25, 2.15);
  lightDirs[1] = normalize(vec3(-2.5, 1.8, -2.0));
  lightCols[1] = vec3(0.55, 1.35, 0.95);
  lightDirs[2] = normalize(vec3(0.0, -1.2, 2.5));
  lightCols[2] = vec3(0.35, 0.65, 0.55);

  vec3 Lo = vec3(0.0);
  for (int i = 0; i < 3; i++) {
    vec3 L = lightDirs[i];
    vec3 H = normalize(V + L);
    float NdotL = max(dot(N, L), 0.0);
    float NdotH = max(dot(N, H), 0.0);
    float NdotV = max(dot(N, V), 0.0);

    vec3 F = fresnelSchlick(max(dot(H, V), 0.0), F0);
    vec3 kD = (1.0 - F) * (1.0 - uMetallic);
    vec3 diffuse = kD * albedo / 3.14159265;
    float specNorm = (shininess + 8.0) / 25.13274;
    vec3 spec = F * pow(NdotH, shininess) * specNorm * 0.32;
    Lo += (diffuse + spec) * lightCols[i] * NdotL;
  }

  // Hemisphere ambient + metallic environment reflection approximation
  float hemi = 0.5 + 0.5 * N.y;
  vec3 envAmb = mix(vec3(0.05, 0.12, 0.09), vec3(0.18, 0.24, 0.22), hemi);
  vec3 R = reflect(-V, N);
  float envSpec = pow(max(0.5 + 0.5 * R.y, 0.0), 3.0);
  vec3 ambient = envAmb * albedo * (1.0 - 0.5 * uMetallic) + F0 * mix(vec3(0.05, 0.25, 0.16), vec3(0.55, 0.65, 0.58), envSpec) * (1.0 - rough * 0.7);

  vec3 em = pow(uEmissive, vec3(2.2));
  if (uHasEmissiveTex == 1) {
    em *= pow(texture(uEmissiveTex, vUv).rgb, vec3(2.2));
  }

  vec3 col = ambient + Lo + em * 1.15;
  // ACES-like tone mapping + gamma
  col = (col * (2.51 * col + 0.03)) / (col * (2.43 * col + 0.59) + 0.14);
  col = pow(clamp(col, 0.0, 1.0), vec3(1.0 / 2.2));
  outColor = vec4(col, base.a);
}`;

function mat4Identity() {
  const m = new Float32Array(16);
  m[0] = m[5] = m[10] = m[15] = 1;
  return m;
}

function mat4Mul(a, b) {
  const out = new Float32Array(16);
  for (let c = 0; c < 4; c++) {
    for (let r = 0; r < 4; r++) {
      out[c * 4 + r] =
        a[0 * 4 + r] * b[c * 4 + 0] +
        a[1 * 4 + r] * b[c * 4 + 1] +
        a[2 * 4 + r] * b[c * 4 + 2] +
        a[3 * 4 + r] * b[c * 4 + 3];
    }
  }
  return out;
}

function mat4FromTRS(t, q, s) {
  const [x, y, z, w] = q;
  const x2 = x + x, y2 = y + y, z2 = z + z;
  const xx = x * x2, xy = x * y2, xz = x * z2;
  const yy = y * y2, yz = y * z2, zz = z * z2;
  const wx = w * x2, wy = w * y2, wz = w * z2;
  const [sx, sy, sz] = s;
  const m = new Float32Array(16);
  m[0] = (1 - (yy + zz)) * sx;
  m[1] = (xy + wz) * sx;
  m[2] = (xz - wy) * sx;
  m[4] = (xy - wz) * sy;
  m[5] = (1 - (xx + zz)) * sy;
  m[6] = (yz + wx) * sy;
  m[8] = (xz + wy) * sz;
  m[9] = (yz - wx) * sz;
  m[10] = (1 - (xx + yy)) * sz;
  m[12] = t[0];
  m[13] = t[1];
  m[14] = t[2];
  m[15] = 1;
  return m;
}

function mat4Perspective(fovRad, aspect, near, far) {
  const f = 1.0 / Math.tan(fovRad * 0.5);
  const nf = 1.0 / (near - far);
  const m = new Float32Array(16);
  m[0] = f / aspect;
  m[5] = f;
  m[10] = (far + near) * nf;
  m[11] = -1;
  m[14] = 2 * far * near * nf;
  return m;
}

function mat4LookAt(eye, target, up) {
  let zx = eye[0] - target[0], zy = eye[1] - target[1], zz = eye[2] - target[2];
  let zl = Math.hypot(zx, zy, zz) || 1;
  zx /= zl; zy /= zl; zz /= zl;
  let xx = up[1] * zz - up[2] * zy, xy = up[2] * zx - up[0] * zz, xz = up[0] * zy - up[1] * zx;
  let xl = Math.hypot(xx, xy, xz) || 1;
  xx /= xl; xy /= xl; xz /= xl;
  const yx = zy * xz - zz * xy, yy = zz * xx - zx * xz, yz = zx * xy - zy * xx;
  const m = new Float32Array(16);
  m[0] = xx; m[4] = xy; m[8] = xz;  m[12] = -(xx * eye[0] + xy * eye[1] + xz * eye[2]);
  m[1] = yx; m[5] = yy; m[9] = yz;  m[13] = -(yx * eye[0] + yy * eye[1] + yz * eye[2]);
  m[2] = zx; m[6] = zy; m[10] = zz; m[14] = -(zx * eye[0] + zy * eye[1] + zz * eye[2]);
  m[15] = 1;
  return m;
}

function normalMat3(m) {
  // Inverse transpose of upper-left 3x3
  const a00 = m[0], a01 = m[1], a02 = m[2];
  const a10 = m[4], a11 = m[5], a12 = m[6];
  const a20 = m[8], a21 = m[9], a22 = m[10];
  const b01 = a22 * a11 - a12 * a21;
  const b11 = -a22 * a10 + a12 * a20;
  const b21 = a21 * a10 - a11 * a20;
  let det = a00 * b01 + a01 * b11 + a02 * b21;
  if (Math.abs(det) < 1e-12) det = 1;
  det = 1.0 / det;
  return new Float32Array([
    b01 * det, (-a22 * a01 + a02 * a21) * det, (a12 * a01 - a02 * a11) * det,
    b11 * det, (a22 * a00 - a02 * a20) * det, (-a12 * a00 + a02 * a10) * det,
    b21 * det, (-a21 * a00 + a01 * a20) * det, (a11 * a00 - a01 * a10) * det,
  ]);
}

function slerp(a, b, t) {
  let dot = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3];
  let bx = b[0], by = b[1], bz = b[2], bw = b[3];
  if (dot < 0) { dot = -dot; bx = -bx; by = -by; bz = -bz; bw = -bw; }
  if (dot > 0.9995) {
    const r = [a[0] + t * (bx - a[0]), a[1] + t * (by - a[1]), a[2] + t * (bz - a[2]), a[3] + t * (bw - a[3])];
    const l = Math.hypot(r[0], r[1], r[2], r[3]) || 1;
    return [r[0] / l, r[1] / l, r[2] / l, r[3] / l];
  }
  const theta0 = Math.acos(dot);
  const theta = theta0 * t;
  const s0 = Math.cos(theta) - dot * Math.sin(theta) / Math.sin(theta0);
  const s1 = Math.sin(theta) / Math.sin(theta0);
  return [s0 * a[0] + s1 * bx, s0 * a[1] + s1 * by, s0 * a[2] + s1 * bz, s0 * a[3] + s1 * bw];
}

export class GlbViewer {
  constructor(canvas, onReady) {
    this.canvas = canvas;
    this.onReady = onReady;
    this.gl = canvas.getContext("webgl2", { alpha: true, antialias: true });
    this.playing = true;
    this.speed = 1.0;
    this.animTime = 0.0;
    this.duration = 16.0;
    this.introEnd = 2.8;
    this.showcaseEnd = 14.8;
    this.loopMode = "showcase"; // "showcase" (burst once -> loop 2.8..14.8) | "full" (0..16s)
    this.autoOrbit = true;

    // Camera spherical orbit around (0, 0.74, 0)
    this.target = [0.0, 0.74, 0.0];
    this.yaw = 0.26;
    this.pitch = 0.14;
    this.dist = 2.68;

    this._initGL();
    this._bindControls();
  }

  _initGL() {
    const gl = this.gl;
    const compile = (type, src) => {
      const sh = gl.createShader(type);
      gl.shaderSource(sh, src);
      gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
        throw new Error(gl.getShaderInfoLog(sh));
      }
      return sh;
    };
    const prog = gl.createProgram();
    gl.attachShader(prog, compile(gl.VERTEX_SHADER, VS_SRC));
    gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, FS_SRC));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      throw new Error(gl.getProgramInfoLog(prog));
    }
    this.prog = prog;
    this.loc = {};
    for (const u of [
      "uModel", "uViewProj", "uNormalMat", "uCamPos",
      "uBaseColor", "uMetallic", "uRoughness", "uEmissive",
      "uHasBaseTex", "uHasEmissiveTex", "uBaseTex", "uEmissiveTex", "uDoubleSided",
    ]) {
      this.loc[u] = gl.getUniformLocation(prog, u);
    }
  }

  _bindControls() {
    let dragging = false;
    let lastX = 0, lastY = 0;
    this.canvas.addEventListener("pointerdown", (e) => {
      dragging = true;
      lastX = e.clientX;
      lastY = e.clientY;
      this.autoOrbit = false;
      this.canvas.setPointerCapture(e.pointerId);
    });
    this.canvas.addEventListener("pointermove", (e) => {
      if (!dragging) return;
      const dx = e.clientX - lastX;
      const dy = e.clientY - lastY;
      lastX = e.clientX;
      lastY = e.clientY;
      this.yaw -= dx * 0.007;
      this.pitch = Math.max(-0.45, Math.min(1.15, this.pitch + dy * 0.006));
    });
    const endDrag = () => { dragging = false; };
    this.canvas.addEventListener("pointerup", endDrag);
    this.canvas.addEventListener("pointercancel", endDrag);
    this.canvas.addEventListener("wheel", (e) => {
      e.preventDefault();
      this.dist = Math.max(0.95, Math.min(5.0, this.dist + e.deltaY * 0.0018));
    }, { passive: false });
  }

  replayBurst() {
    this.animTime = 0.0;
    this.playing = true;
  }

  setCameraPreset(preset) {
    this.autoOrbit = false;
    if (preset === "front") {
      this.target = [0.0, 0.72, 0.0]; this.yaw = 0.0; this.pitch = 0.10; this.dist = 2.65;
    } else if (preset === "plaque") {
      this.target = [0.0, 0.16, 0.36]; this.yaw = 0.0; this.pitch = 0.30; this.dist = 1.05;
    } else if (preset === "hero") {
      this.target = [0.0, 0.74, 0.0]; this.yaw = 0.42; this.pitch = 0.18; this.dist = 2.68;
    } else if (preset === "top") {
      this.target = [0.0, 0.55, 0.0]; this.yaw = 0.0; this.pitch = 1.05; this.dist = 2.55;
    }
  }

  async load(url) {
    const resp = await fetch(url);
    const buf = await resp.arrayBuffer();
    const dv = new DataView(buf);
    const jsonLen = dv.getUint32(12, true);
    const doc = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 20, jsonLen)));
    const binStart = 20 + jsonLen + 8;
    const binBytes = new Uint8Array(buf, binStart);

    const getAccessorArray = (idx) => {
      const acc = doc.accessors[idx];
      const bv = doc.bufferViews[acc.bufferView];
      const offset = binBytes.byteOffset + (bv.byteOffset || 0) + (acc.byteOffset || 0);
      const comps = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }[acc.type];
      const n = acc.count * comps;
      if (acc.componentType === 5126) return new Float32Array(buf, offset, n);
      if (acc.componentType === 5123) return new Uint16Array(buf, offset, n);
      if (acc.componentType === 5125) return new Uint32Array(buf, offset, n);
      throw new Error("Unsupported componentType " + acc.componentType);
    };

    const gl = this.gl;
    // Load textures
    this.textures = [];
    for (const tex of doc.textures || []) {
      const imgDef = doc.images[tex.source];
      const bv = doc.bufferViews[imgDef.bufferView];
      const slice = new Uint8Array(buf, binStart + bv.byteOffset, bv.byteLength);
      const blob = new Blob([slice], { type: imgDef.mimeType || "image/png" });
      const bmp = await createImageBitmap(blob);
      const glTex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, glTex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, bmp);
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      this.textures.push(glTex);
    }

    this.materials = doc.materials;
    this.meshes = (doc.meshes || []).map((mesh) =>
      mesh.primitives.map((prim) => {
        const vao = gl.createVertexArray();
        gl.bindVertexArray(vao);
        const bindVec = (loc, accIdx, size) => {
          const arr = getAccessorArray(accIdx);
          const vbo = gl.createBuffer();
          gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
          gl.bufferData(gl.ARRAY_BUFFER, arr, gl.STATIC_DRAW);
          gl.enableVertexAttribArray(loc);
          gl.vertexAttribPointer(loc, size, gl.FLOAT, false, 0, 0);
        };
        bindVec(0, prim.attributes.POSITION, 3);
        bindVec(1, prim.attributes.NORMAL, 3);
        bindVec(2, prim.attributes.TEXCOORD_0, 2);

        const idxArr = getAccessorArray(prim.indices);
        const ebo = gl.createBuffer();
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ebo);
        gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idxArr, gl.STATIC_DRAW);
        gl.bindVertexArray(null);
        return {
          vao,
          count: idxArr.length,
          idxType: idxArr instanceof Uint32Array ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT,
          material: prim.material ?? 0,
        };
      })
    );

    this.nodes = doc.nodes.map((n) => ({
      name: n.name,
      mesh: n.mesh,
      children: n.children || [],
      baseT: n.translation ? [...n.translation] : [0, 0, 0],
      baseR: n.rotation ? [...n.rotation] : [0, 0, 0, 1],
      baseS: n.scale ? [...n.scale] : [1, 1, 1],
      t: n.translation ? [...n.translation] : [0, 0, 0],
      r: n.rotation ? [...n.rotation] : [0, 0, 0, 1],
      s: n.scale ? [...n.scale] : [1, 1, 1],
      world: mat4Identity(),
    }));
    this.roots = doc.scenes[doc.scene || 0].nodes;

    this.channels = [];
    const anim = (doc.animations || [])[0];
    if (anim) {
      for (const ch of anim.channels) {
        const samp = anim.samplers[ch.sampler];
        const input = getAccessorArray(samp.input);
        const output = getAccessorArray(samp.output);
        this.duration = Math.max(this.duration, input[input.length - 1]);
        this.channels.push({ node: ch.target.node, path: ch.target.path, input, output });
      }
    }

    if (this.onReady) this.onReady(doc);
    this._startLoop();
  }

  _evalAnimation(t) {
    for (const n of this.nodes) {
      n.t[0] = n.baseT[0]; n.t[1] = n.baseT[1]; n.t[2] = n.baseT[2];
      n.r[0] = n.baseR[0]; n.r[1] = n.baseR[1]; n.r[2] = n.baseR[2]; n.r[3] = n.baseR[3];
      n.s[0] = n.baseS[0]; n.s[1] = n.baseS[1]; n.s[2] = n.baseS[2];
    }
    for (const ch of this.channels) {
      const inp = ch.input;
      const out = ch.output;
      const len = inp.length;
      let i0 = 0;
      if (t >= inp[len - 1]) {
        i0 = len - 2;
      } else if (t <= inp[0]) {
        i0 = 0;
      } else {
        let lo = 0, hi = len - 2;
        while (lo <= hi) {
          const mid = (lo + hi) >> 1;
          if (inp[mid] <= t && t <= inp[mid + 1]) {
            i0 = mid;
            break;
          }
          if (inp[mid] > t) hi = mid - 1;
          else lo = mid + 1;
        }
      }
      const t0 = inp[i0], t1 = inp[i0 + 1];
      const u = t1 > t0 ? Math.max(0, Math.min(1, (t - t0) / (t1 - t0))) : 0;
      const node = this.nodes[ch.node];
      if (ch.path === "translation") {
        const o0 = i0 * 3, o1 = (i0 + 1) * 3;
        node.t[0] = out[o0] + u * (out[o1] - out[o0]);
        node.t[1] = out[o0 + 1] + u * (out[o1 + 1] - out[o0 + 1]);
        node.t[2] = out[o0 + 2] + u * (out[o1 + 2] - out[o0 + 2]);
      } else if (ch.path === "scale") {
        const o0 = i0 * 3, o1 = (i0 + 1) * 3;
        node.s[0] = out[o0] + u * (out[o1] - out[o0]);
        node.s[1] = out[o0 + 1] + u * (out[o1 + 1] - out[o0 + 1]);
        node.s[2] = out[o0 + 2] + u * (out[o1 + 2] - out[o0 + 2]);
      } else if (ch.path === "rotation") {
        const o0 = i0 * 4, o1 = (i0 + 1) * 4;
        const q = slerp(
          [out[o0], out[o0 + 1], out[o0 + 2], out[o0 + 3]],
          [out[o1], out[o1 + 1], out[o1 + 2], out[o1 + 3]],
          u
        );
        node.r = q;
      }
    }
    const updateWorld = (idx, parentM) => {
      const n = this.nodes[idx];
      const local = mat4FromTRS(n.t, n.r, n.s);
      n.world = parentM ? mat4Mul(parentM, local) : local;
      for (const c of n.children) updateWorld(c, n.world);
    };
    for (const r of this.roots) updateWorld(r, null);
  }

  _startLoop() {
    let lastTs = performance.now();
    const tick = (now) => {
      const dt = Math.min(0.05, (now - lastTs) * 0.001);
      lastTs = now;
      if (this.playing) {
        this.animTime += dt * this.speed;
        if (this.loopMode === "showcase") {
          if (this.animTime >= this.showcaseEnd) {
            this.animTime = this.introEnd + ((this.animTime - this.introEnd) % (this.showcaseEnd - this.introEnd));
          }
        } else {
          this.animTime = this.animTime % this.duration;
        }
      }
      if (this.autoOrbit) {
        this.yaw += dt * 0.22;
      }
      this._render();
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }

  _render() {
    const gl = this.gl;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.floor(this.canvas.clientWidth * dpr);
    const h = Math.floor(this.canvas.clientHeight * dpr);
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
    gl.viewport(0, 0, w, h);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);

    this._evalAnimation(this.animTime);

    const cp = Math.cos(this.pitch), sp = Math.sin(this.pitch);
    const camPos = [
      this.target[0] + this.dist * cp * Math.sin(this.yaw),
      this.target[1] + this.dist * sp,
      this.target[2] + this.dist * cp * Math.cos(this.yaw),
    ];
    const proj = mat4Perspective(Math.PI / 4, w / Math.max(1, h), 0.05, 30.0);
    const view = mat4LookAt(camPos, this.target, [0, 1, 0]);
    const vp = mat4Mul(proj, view);

    gl.useProgram(this.prog);
    gl.uniformMatrix4fv(this.loc.uViewProj, false, vp);
    gl.uniform3fv(this.loc.uCamPos, camPos);

    const opaqueDraws = [];
    const blendDraws = [];
    for (const n of this.nodes) {
      if (n.mesh === undefined) continue;
      for (const prim of this.meshes[n.mesh]) {
        const mat = this.materials[prim.material];
        const item = { node: n, prim, mat };
        if (mat.alphaMode === "BLEND") blendDraws.push(item);
        else opaqueDraws.push(item);
      }
    }

    const drawItem = ({ node, prim, mat }, depthMask) => {
      gl.depthMask(depthMask);
      if (mat.doubleSided) gl.disable(gl.CULL_FACE);
      else gl.enable(gl.CULL_FACE);

      gl.uniformMatrix4fv(this.loc.uModel, false, node.world);
      gl.uniformMatrix3fv(this.loc.uNormalMat, false, normalMat3(node.world));
      const pbr = mat.pbrMetallicRoughness || {};
      gl.uniform4fv(this.loc.uBaseColor, pbr.baseColorFactor || [1, 1, 1, 1]);
      gl.uniform1f(this.loc.uMetallic, pbr.metallicFactor ?? 0);
      gl.uniform1f(this.loc.uRoughness, pbr.roughnessFactor ?? 0.5);
      gl.uniform3fv(this.loc.uEmissive, mat.emissiveFactor || [0, 0, 0]);
      gl.uniform1i(this.loc.uDoubleSided, mat.doubleSided ? 1 : 0);

      if (pbr.baseColorTexture) {
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, this.textures[pbr.baseColorTexture.index]);
        gl.uniform1i(this.loc.uBaseTex, 0);
        gl.uniform1i(this.loc.uHasBaseTex, 1);
      } else {
        gl.uniform1i(this.loc.uHasBaseTex, 0);
      }

      if (mat.emissiveTexture) {
        gl.activeTexture(gl.TEXTURE1);
        gl.bindTexture(gl.TEXTURE_2D, this.textures[mat.emissiveTexture.index]);
        gl.uniform1i(this.loc.uEmissiveTex, 1);
        gl.uniform1i(this.loc.uHasEmissiveTex, 1);
      } else {
        gl.uniform1i(this.loc.uHasEmissiveTex, 0);
      }

      gl.bindVertexArray(prim.vao);
      gl.drawElements(gl.TRIANGLES, prim.count, prim.idxType, 0);
    };

    gl.disable(gl.BLEND);
    for (const d of opaqueDraws) drawItem(d, true);

    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    for (const d of blendDraws) drawItem(d, false);
    gl.depthMask(true);
  }
}
