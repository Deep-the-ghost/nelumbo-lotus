// WebGL2 real-time multi-pass rendering engine & cinematic camera director
// for "Nelumbo — Lotus in Numerals". Zero external dependencies.

import {
  clamp,
  lerp,
  sampleCameraTrack,
  mat4Perspective,
  mat4LookAt,
  mat4Multiply,
  v3Lerp,
} from "./math.js";
import { buildDigitSdfAtlas } from "./sdf-atlas.js";
import { buildLotusSceneData, INSTANCE_STRIDE } from "./lotus-geometry.js";
import {
  BACKDROP_VERT,
  BACKDROP_FRAG,
  NUMERAL_VERT,
  NUMERAL_FRAG,
  AMBIENT_VERT,
  AMBIENT_FRAG,
  FULLSCREEN_VERT,
  BRIGHT_PASS_FRAG,
  BLUR_FRAG,
  COMPOSITE_FRAG,
} from "./shaders.js";

export const OPENING_DURATION = 10.6;

// Act I (beneath leaves) -> Act II (ascending stem & bloom) -> Act III (crown & wide mirror)
export const OPENING_TRACK = [
  { t: 0.0,  pos: [0.32, 0.52, 5.25],  target: [-0.22, 1.92, 0.08], fov: 52, bloom: 0.02, focus: 5.1 },
  { t: 2.2,  pos: [-0.52, 0.72, 4.65], target: [-0.15, 2.08, -0.02], fov: 48, bloom: 0.16, focus: 4.6 },
  { t: 4.2,  pos: [-1.15, 1.66, 4.35], target: [-0.12, 2.38, -0.05], fov: 45, bloom: 0.45, focus: 4.5 },
  { t: 6.4,  pos: [2.45, 2.75, 4.25],  target: [-0.18, 2.35, -0.05], fov: 42, bloom: 0.78, focus: 4.9 },
  { t: 8.4,  pos: [0.82, 5.95, 2.15],  target: [0.02, 2.30, -0.05], fov: 40, bloom: 0.96, focus: 4.2 },
  { t: 10.6, pos: [4.85, 3.15, 6.25],  target: [-0.72, 1.52, 0.48], fov: 39, bloom: 1.00, focus: 8.0 },
];

// Scroll chapter track (s in 0..1) — exact camera-right offsets keep text margins clean!
export const SCROLL_TRACK = [
  { t: 0.00, pos: [4.85, 3.15, 6.25],  target: [-0.72, 1.52, 0.48], fov: 39, bloom: 1.00, focus: 8.0 },
  { t: 0.16, pos: [-0.52, 0.62, 4.65], target: [0.75, 1.56, 0.15],  fov: 48, bloom: 0.36, focus: 4.7 },
  { t: 0.33, pos: [3.65, 2.48, 4.25],  target: [-0.68, 2.12, 0.55], fov: 40, bloom: 0.82, focus: 5.5 },
  { t: 0.50, pos: [0.55, 6.35, 2.05],  target: [0.85, 2.32, -0.15], fov: 39, bloom: 1.00, focus: 4.6 },
  { t: 0.67, pos: [-5.15, 1.68, 6.95], target: [-0.95, 1.15, -0.65],fov: 38, bloom: 1.00, focus: 8.6 },
  { t: 0.82, pos: [4.35, 2.95, 5.15],  target: [1.05, 1.85, -0.82], fov: 39, bloom: 1.00, focus: 6.8 },
  { t: 0.92, pos: [-5.35, 3.85, 5.45], target: [-1.08, 1.62, -1.06], fov: 39, bloom: 1.00, focus: 7.7 },
  { t: 1.00, pos: [4.95, 2.55, 7.15],  target: [0.0, 1.42, 0.0],    fov: 38, bloom: 1.00, focus: 8.7 },
];

export const CAMERA_PRESETS = {
  leaves:  { pos: [0.32, 0.52, 5.25],  target: [-0.22, 1.92, 0.08], fov: 52, bloom: 0.22, focus: 5.1 },
  stem:    { pos: [-1.15, 1.66, 4.35], target: [-0.12, 2.38, -0.05], fov: 45, bloom: 0.52, focus: 4.5 },
  profile: { pos: [3.95, 2.52, 4.65],  target: [-0.55, 1.98, 0.32], fov: 40, bloom: 0.94, focus: 6.0 },
  crown:   { pos: [0.55, 6.35, 2.05],  target: [0.02, 2.30, -0.05], fov: 39, bloom: 1.00, focus: 4.6 },
  mirror:  { pos: [-5.15, 1.68, 6.95], target: [0.02, 1.15, -0.05], fov: 38, bloom: 1.00, focus: 8.6 },
};

const THEME_TARGETS = {
  nocturne:  [1, 0, 0],
  blueprint: [0, 1, 0],
  porcelain: [0, 0, 1],
};

function compileShader(gl, type, source, label) {
  const shader = gl.createShader(type);
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const info = gl.getShaderInfoLog(shader) || "unknown error";
    gl.deleteShader(shader);
    throw new Error(`Shader compile error (${label}): ${info}`);
  }
  return shader;
}

function createProgram(gl, vertSrc, fragSrc, label) {
  const vs = compileShader(gl, gl.VERTEX_SHADER, vertSrc, `${label}.vert`);
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, fragSrc, `${label}.frag`);
  const prog = gl.createProgram();
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    const info = gl.getProgramInfoLog(prog) || "unknown error";
    gl.deleteProgram(prog);
    throw new Error(`Program link error (${label}): ${info}`);
  }
  return prog;
}

function getUniforms(gl, prog, names) {
  const map = {};
  for (const name of names) {
    map[name] = gl.getUniformLocation(prog, name);
  }
  return map;
}

export class LotusEngine {
  constructor(canvas, callbacks = {}) {
    this.canvas = canvas;
    this.callbacks = callbacks;

    this.gl = canvas.getContext("webgl2", {
      antialias: false, // MSAA handled via crisp SDF + high DPR + smooth blur bloom
      alpha: false,
      depth: true,
      powerPreference: "high-performance",
      preserveDrawingBuffer: false,
    });
    if (!this.gl) {
      throw new Error("WebGL2 is unavailable in this browser.");
    }

    const gl = this.gl;
    this.hasFloatFbo = Boolean(gl.getExtension("EXT_color_buffer_float"));
    this.hasFloatLinear = Boolean(gl.getExtension("OES_texture_float_linear"));
    this.hasHalfFloatLinear = Boolean(gl.getExtension("OES_texture_half_float_linear"));

    // State
    this.params = new URLSearchParams(window.location.search);
    this.seekTime = this.params.get("t");
    this.isFrozenSeek = this.seekTime !== null;
    this.reducedMotion =
      this.params.get("reduce") === "1" ||
      (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);

    this.paused = false;
    this.freeOrbit = false;
    this.time = this.isFrozenSeek ? parseFloat(this.seekTime) || 0 : 0;
    this.introTime = this.isFrozenSeek ? parseFloat(this.seekTime) || 0 : 0;
    this.introComplete = this.reducedMotion && !this.isFrozenSeek;
    this.scrollProgress = 0;

    // Interactive overrides
    this.manualBloom = null; // null = follow sequence/scroll, number 0..1 = override
    this.currentBloom = this.reducedMotion ? 1.0 : 0.02;
    this.targetTheme = "nocturne";
    this.themeWeights = [1, 0, 0];
    this.glyphMode = 0;
    this.densityScale = 1.0;

    // Smooth camera state
    const startCam = this.reducedMotion && !this.isFrozenSeek
      ? CAMERA_PRESETS.profile
      : OPENING_TRACK[0];
    this.camPos = startCam.pos.slice();
    this.camTarget = startCam.target.slice();
    this.camFov = startCam.fov;
    this.focusDist = startCam.focus;

    // Free orbit spherical state
    this.orbitYaw = 0.72;
    this.orbitPitch = 0.38;
    this.orbitDist = 6.2;
    this.orbitTarget = [0.02, 1.92, -0.04];
    this.isDragging = false;
    this.lastPtrX = 0;
    this.lastPtrY = 0;
    this.presetOverride = null; // { pos, target, fov, bloom, focus }

    // Pointer parallax (subtle micro response when not dragging)
    this.pointerX = 0;
    this.pointerY = 0;
    this.smoothPtrX = 0;
    this.smoothPtrY = 0;

    // Matrices
    this.projMat = new Float32Array(16);
    this.viewMat = new Float32Array(16);
    this.viewProjMat = new Float32Array(16);

    // Framebuffer dimensions
    this.width = 1;
    this.height = 1;
    this.dpr = 1;

    this.rafId = null;
    this.lastNow = 0;
    this.disposed = false;
    this.stats = null;

    this._initScene();
    this._bindEvents();
  }

  _initScene() {
    const gl = this.gl;

    // Compile shader programs
    this.progBackdrop = createProgram(gl, BACKDROP_VERT, BACKDROP_FRAG, "backdrop");
    this.uBackdrop = getUniforms(gl, this.progBackdrop, [
      "uTime", "uBloom", "uElevation", "uThemeWeights",
    ]);

    this.progNumeral = createProgram(gl, NUMERAL_VERT, NUMERAL_FRAG, "numeral");
    this.uNumeral = getUniforms(gl, this.progNumeral, [
      "uViewProj", "uCamPos", "uTime", "uMotion", "uBloom",
      "uIsReflection", "uDensityScale", "uGlyphMode", "uFocusDist",
      "uSdfAtlas", "uThemeWeights",
    ]);

    this.progAmbient = createProgram(gl, AMBIENT_VERT, AMBIENT_FRAG, "ambient");
    this.uAmbient = getUniforms(gl, this.progAmbient, [
      "uViewProj", "uCamPos", "uTime", "uMotion", "uBloom",
      "uSdfAtlas", "uThemeWeights",
    ]);

    this.progBright = createProgram(gl, FULLSCREEN_VERT, BRIGHT_PASS_FRAG, "bright");
    this.uBright = getUniforms(gl, this.progBright, ["uScene", "uThreshold"]);

    this.progBlur = createProgram(gl, FULLSCREEN_VERT, BLUR_FRAG, "blur");
    this.uBlur = getUniforms(gl, this.progBlur, ["uTex", "uDir"]);

    this.progComposite = createProgram(gl, FULLSCREEN_VERT, COMPOSITE_FRAG, "composite");
    this.uComposite = getUniforms(gl, this.progComposite, [
      "uScene", "uBloomTex", "uTime", "uBloomStrength", "uThemeWeights",
    ]);

    // Generate runtime SDF atlas for digits 0-9
    const atlas = buildDigitSdfAtlas({
      cellSize: 128,
      spread: 16,
      fontFamily: '"Familjen Grotesk", "Instrument Sans", "Segoe UI", sans-serif',
      fontWeight: 650,
    });
    this.atlasTex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.atlasTex);
    gl.texImage2D(
      gl.TEXTURE_2D, 0, gl.RGBA,
      atlas.width, atlas.height, 0,
      gl.RGBA, gl.UNSIGNED_BYTE, atlas.data
    );
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

    // Generate procedural botanical lotus geometry
    const scene = buildLotusSceneData();
    this.mainCount = scene.mainCount;
    this.reflectCount = scene.reflectCount;
    this.ambientCount = scene.ambientCount;
    this.stats = scene.stats;

    // Shared unit quad corners (-0.5..+0.5)
    const quadData = new Float32Array([
      -0.5, -0.5,
       0.5, -0.5,
      -0.5,  0.5,
       0.5,  0.5,
    ]);
    this.quadBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.quadBuf);
    gl.bufferData(gl.ARRAY_BUFFER, quadData, gl.STATIC_DRAW);

    this.vaoMain = this._createInstancedVao(scene.mainData);
    this.vaoReflect = this._createInstancedVao(scene.reflectData);
    this.vaoAmbient = this._createInstancedVao(scene.ambientData);
    this.vaoFullscreen = gl.createVertexArray();

    this.resize();
  }

  _createInstancedVao(instanceFloatData) {
    const gl = this.gl;
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);

    // Location 0: quad corner (per-vertex)
    gl.bindBuffer(gl.ARRAY_BUFFER, this.quadBuf);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.vertexAttribDivisor(0, 0);

    // Per-instance interleaved buffer
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, instanceFloatData, gl.STATIC_DRAW);

    const strideBytes = INSTANCE_STRIDE * 4;
    const layout = [
      { loc: 1, size: 3, offset: 0 },   // aPos
      { loc: 2, size: 3, offset: 3 },   // aNormal
      { loc: 3, size: 3, offset: 6 },   // aTangent
      { loc: 4, size: 4, offset: 9 },   // aMeta
      { loc: 5, size: 4, offset: 13 },  // aPivot
      { loc: 6, size: 4, offset: 17 },  // aAnim
      { loc: 7, size: 4, offset: 21 },  // aExtra
      { loc: 8, size: 3, offset: 25 },  // aMisc (vec3 padded cleanly into vec4 attr)
    ];

    for (const a of layout) {
      gl.enableVertexAttribArray(a.loc);
      gl.vertexAttribPointer(a.loc, a.size, gl.FLOAT, false, strideBytes, a.offset * 4);
      gl.vertexAttribDivisor(a.loc, 1);
    }

    gl.bindVertexArray(null);
    return vao;
  }

  _createRenderTarget(w, h, withDepth, allowFloat) {
    const gl = this.gl;
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);

    let internalFmt = gl.RGBA8;
    let type = gl.UNSIGNED_BYTE;
    if (allowFloat && this.hasFloatFbo) {
      internalFmt = gl.RGBA16F;
      type = gl.HALF_FLOAT;
    }

    gl.texImage2D(gl.TEXTURE_2D, 0, internalFmt, w, h, 0, gl.RGBA, type, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

    const fbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);

    let depthRb = null;
    if (withDepth) {
      depthRb = gl.createRenderbuffer();
      gl.bindRenderbuffer(gl.RENDERBUFFER, depthRb);
      gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, w, h);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depthRb);
    }

    const status = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);

    // Fallback gracefully to RGBA8 if half-float linear filtering/completeness failed
    if (status !== gl.FRAMEBUFFER_COMPLETE && allowFloat) {
      gl.deleteFramebuffer(fbo);
      gl.deleteTexture(tex);
      if (depthRb) gl.deleteRenderbuffer(depthRb);
      return this._createRenderTarget(w, h, withDepth, false);
    }
    return { fbo, tex, depthRb, w, h };
  }

  _destroyTarget(rt) {
    if (!rt) return;
    const gl = this.gl;
    gl.deleteFramebuffer(rt.fbo);
    gl.deleteTexture(rt.tex);
    if (rt.depthRb) gl.deleteRenderbuffer(rt.depthRb);
  }

  resize() {
    const rect = this.canvas.getBoundingClientRect();
    const cssW = Math.max(1, Math.round(rect.width || window.innerWidth));
    const cssH = Math.max(1, Math.round(rect.height || window.innerHeight));
    const dpr = Math.min(window.devicePixelRatio || 1, cssW < 700 ? 1.5 : 2.0);
    const w = Math.max(1, Math.round(cssW * dpr));
    const h = Math.max(1, Math.round(cssH * dpr));

    if (w === this.width && h === this.height && dpr === this.dpr && this.rtScene) {
      return;
    }

    this.width = w;
    this.height = h;
    this.dpr = dpr;
    this.canvas.width = w;
    this.canvas.height = h;

    this._destroyTarget(this.rtScene);
    this._destroyTarget(this.rtBloomA);
    this._destroyTarget(this.rtBloomB);

    this.rtScene = this._createRenderTarget(w, h, true, true);
    const bw = Math.max(1, Math.round(w * 0.45));
    const bh = Math.max(1, Math.round(h * 0.45));
    this.rtBloomA = this._createRenderTarget(bw, bh, false, true);
    this.rtBloomB = this._createRenderTarget(bw, bh, false, true);

    if (this.isFrozenSeek) {
      this.renderFrame();
    }
  }

  _bindEvents() {
    this._onResize = () => this.resize();
    window.addEventListener("resize", this._onResize);

    this._onPointerMove = (e) => {
      const w = Math.max(1, window.innerWidth);
      const h = Math.max(1, window.innerHeight);
      this.pointerX = (e.clientX / w - 0.5) * 2;
      this.pointerY = (e.clientY / h - 0.5) * 2;

      if (this.isDragging && this.freeOrbit) {
        const dx = e.clientX - this.lastPtrX;
        const dy = e.clientY - this.lastPtrY;
        this.lastPtrX = e.clientX;
        this.lastPtrY = e.clientY;
        this.orbitYaw -= dx * 0.0062;
        this.orbitPitch = clamp(this.orbitPitch + dy * 0.0052, -0.18, 1.44);
      }
    };

    this._onPointerDown = (e) => {
      if (e.target !== this.canvas) return;
      if (e.button !== 0 && e.pointerType === "mouse") return;
      this.isDragging = true;
      this.lastPtrX = e.clientX;
      this.lastPtrY = e.clientY;
      if (!this.freeOrbit) {
        this.enterFreeOrbit();
      }
      this.canvas.setPointerCapture?.(e.pointerId);
    };

    this._onPointerUp = (e) => {
      this.isDragging = false;
      this.canvas.releasePointerCapture?.(e.pointerId);
    };

    this._onWheel = (e) => {
      if (!this.freeOrbit) return;
      e.preventDefault();
      this.orbitDist = clamp(this.orbitDist + e.deltaY * 0.0038, 2.25, 11.5);
    };

    this._onContextLost = (e) => {
      e.preventDefault();
      if (this.rafId) cancelAnimationFrame(this.rafId);
    };

    window.addEventListener("pointermove", this._onPointerMove, { passive: true });
    this.canvas.addEventListener("pointerdown", this._onPointerDown);
    window.addEventListener("pointerup", this._onPointerUp);
    this.canvas.addEventListener("wheel", this._onWheel, { passive: false });
    this.canvas.addEventListener("webglcontextlost", this._onContextLost);
  }

  enterFreeOrbit() {
    this.freeOrbit = true;
    this.presetOverride = null;
    const dx = this.camPos[0] - this.orbitTarget[0];
    const dy = this.camPos[1] - this.orbitTarget[1];
    const dz = this.camPos[2] - this.orbitTarget[2];
    this.orbitDist = clamp(Math.hypot(dx, dy, dz), 2.3, 11.2);
    this.orbitYaw = Math.atan2(dx, dz);
    this.orbitPitch = clamp(Math.asin(clamp(dy / Math.max(0.01, this.orbitDist), -0.98, 0.98)), -0.15, 1.42);
    this.callbacks.onModeChange?.("orbit");
  }

  exitFreeOrbit() {
    this.freeOrbit = false;
    this.presetOverride = null;
    this.callbacks.onModeChange?.("guided");
  }

  setScrollProgress(p) {
    const prev = this.scrollProgress;
    this.scrollProgress = clamp(p, 0, 1);
    if (Math.abs(p - prev) > 0.012 && !this.isDragging) {
      if (this.presetOverride) this.presetOverride = null;
      if (this.freeOrbit && p > 0.035) {
        this.freeOrbit = false;
        this.callbacks.onModeChange?.("guided");
      }
    }
  }

  replayBloom() {
    this.presetOverride = null;
    this.freeOrbit = false;
    this.manualBloom = null;
    this.introTime = 0;
    this.introComplete = false;
    this.paused = false;
    this.callbacks.onModeChange?.("intro");
    this.callbacks.onPauseChange?.(false);
  }

  togglePause() {
    this.paused = !this.paused;
    this.callbacks.onPauseChange?.(this.paused);
    return this.paused;
  }

  setManualBloom(val) {
    this.manualBloom = val === null ? null : clamp(val, 0, 1);
    if (this.isFrozenSeek && val !== null) {
      this.currentBloom = val;
      this.renderFrame();
    }
  }

  setTheme(name) {
    if (!THEME_TARGETS[name]) return;
    this.targetTheme = name;
    if (this.isFrozenSeek || this.reducedMotion) {
      this.themeWeights = THEME_TARGETS[name].slice();
      this.renderFrame();
    }
  }

  setGlyphMode(modeIdx) {
    this.glyphMode = Math.max(0, Math.min(3, Math.round(modeIdx)));
    if (this.isFrozenSeek || this.paused) this.renderFrame();
  }

  setDensityScale(scale) {
    this.densityScale = clamp(scale, 0.72, 1.32);
    if (this.isFrozenSeek || this.paused) this.renderFrame();
  }

  setCameraPreset(key) {
    const preset = CAMERA_PRESETS[key];
    if (!preset) return;
    this.freeOrbit = false;
    this.presetOverride = {
      pos: preset.pos.slice(),
      target: preset.target.slice(),
      fov: preset.fov,
      bloom: preset.bloom,
      focus: preset.focus,
    };
    if (this.reducedMotion || this.isFrozenSeek) {
      this.camPos = preset.pos.slice();
      this.camTarget = preset.target.slice();
      this.camFov = preset.fov;
      this.focusDist = preset.focus;
      if (this.manualBloom === null) this.currentBloom = preset.bloom;
      this.renderFrame();
    }
    this.callbacks.onModeChange?.("preset");
  }

  setReducedMotion(val) {
    this.reducedMotion = Boolean(val);
    if (this.reducedMotion) {
      this.themeWeights = THEME_TARGETS[this.targetTheme].slice();
      if (!this.isFrozenSeek && !this.introComplete) {
        this.introComplete = true;
        this.currentBloom = this.manualBloom ?? 1.0;
      }
      this.renderFrame();
    }
  }

  capturePng() {
    this.renderFrame();
    const url = this.canvas.toDataURL("image/png");
    const a = document.createElement("a");
    a.href = url;
    a.download = `nelumbo-numerals-${this.targetTheme}.png`;
    document.body.appendChild(a);
    a.click();
    a.remove();
  }

  start() {
    if (this.isFrozenSeek) {
      this._applyExactSeek(parseFloat(this.seekTime) || 0);
      this.renderFrame();
      window.__ready = true;
      return;
    }

    this.lastNow = performance.now();
    const tick = (now) => {
      if (this.disposed) return;
      const rawDt = Math.min(0.05, Math.max(0.001, (now - this.lastNow) * 0.001));
      this.lastNow = now;
      this.update(rawDt);
      this.renderFrame();
      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
    window.__ready = true;
  }

  _applyExactSeek(t) {
    this.time = t;
    this.introTime = t;
    const themeParam = this.params.get("theme");
    if (themeParam && THEME_TARGETS[themeParam]) {
      this.targetTheme = themeParam;
      this.themeWeights = THEME_TARGETS[themeParam].slice();
    }
    const modeParam = this.params.get("glyph");
    if (modeParam !== null) this.glyphMode = Math.max(0, Math.min(3, parseInt(modeParam, 10) || 0));

    const scrollParam = this.params.get("scroll");
    if (scrollParam !== null) {
      this.scrollProgress = clamp(parseFloat(scrollParam) || 0, 0, 1);
      const s = sampleCameraTrack(SCROLL_TRACK, this.scrollProgress);
      this.camPos = s.pos;
      this.camTarget = s.target;
      this.camFov = s.fov;
      this.focusDist = s.focus;
      this.currentBloom = this.manualBloom ?? s.bloom;
      return;
    }

    const presetParam = this.params.get("preset");
    if (presetParam && CAMERA_PRESETS[presetParam]) {
      const p = CAMERA_PRESETS[presetParam];
      this.camPos = p.pos.slice();
      this.camTarget = p.target.slice();
      this.camFov = p.fov;
      this.focusDist = p.focus;
      this.currentBloom = this.manualBloom ?? p.bloom;
      return;
    }

    if (t <= OPENING_DURATION) {
      const s = sampleCameraTrack(OPENING_TRACK, t);
      this.camPos = s.pos;
      this.camTarget = s.target;
      this.camFov = s.fov;
      this.focusDist = s.focus;
      this.currentBloom = this.manualBloom ?? s.bloom;
    } else {
      const orbitT = t - OPENING_DURATION;
      const angle = 0.68 + orbitT * 0.14;
      const r = 6.75;
      this.camPos = [Math.sin(angle) * r, 2.95 + Math.sin(orbitT * 0.4) * 0.35, Math.cos(angle) * r];
      this.camTarget = [0.02, 1.65, -0.04];
      this.camFov = 40;
      this.focusDist = 6.7;
      this.currentBloom = this.manualBloom ?? 1.0;
    }
  }

  update(dt) {
    // Smooth theme weight interpolation (~550ms museum wash)
    const targetW = THEME_TARGETS[this.targetTheme];
    const themeRate = this.reducedMotion ? 1.0 : Math.min(1, dt * 4.5);
    for (let i = 0; i < 3; i++) {
      this.themeWeights[i] = lerp(this.themeWeights[i], targetW[i], themeRate);
    }

    // Subtle pointer parallax smoothing
    this.smoothPtrX = lerp(this.smoothPtrX, this.reducedMotion ? 0 : this.pointerX, Math.min(1, dt * 3.0));
    this.smoothPtrY = lerp(this.smoothPtrY, this.reducedMotion ? 0 : this.pointerY, Math.min(1, dt * 3.0));

    if (!this.paused && !this.reducedMotion) {
      this.time += dt;
      if (!this.introComplete && this.scrollProgress < 0.03 && !this.freeOrbit && !this.presetOverride) {
        this.introTime += dt;
        if (this.introTime >= OPENING_DURATION) {
          this.introComplete = true;
        }
      }
    }

    let desired;
    if (this.freeOrbit) {
      const cp = Math.cos(this.orbitPitch);
      const sp = Math.sin(this.orbitPitch);
      const sy = Math.sin(this.orbitYaw);
      const cy = Math.cos(this.orbitYaw);
      desired = {
        pos: [
          this.orbitTarget[0] + sy * cp * this.orbitDist,
          Math.max(0.24, this.orbitTarget[1] + sp * this.orbitDist),
          this.orbitTarget[2] + cy * cp * this.orbitDist,
        ],
        target: this.orbitTarget,
        fov: 40,
        bloom: this.manualBloom ?? this.currentBloom,
        focus: this.orbitDist,
      };
    } else if (this.presetOverride) {
      desired = {
        ...this.presetOverride,
        bloom: this.manualBloom ?? this.presetOverride.bloom,
      };
    } else if (this.scrollProgress > 0.03) {
      desired = sampleCameraTrack(SCROLL_TRACK, this.scrollProgress);
      if (this.manualBloom !== null) desired.bloom = this.manualBloom;
    } else if (!this.introComplete && !this.reducedMotion) {
      desired = sampleCameraTrack(OPENING_TRACK, this.introTime);
      if (this.manualBloom !== null) desired.bloom = this.manualBloom;
    } else {
      // Gentle living tracking orbit after intro completes
      const orbitT = Math.max(0, this.time - OPENING_DURATION);
      const motion = this.reducedMotion || this.paused ? 0 : 1;
      const angle = 0.68 + orbitT * 0.115 * motion;
      const r = 6.72;
      desired = {
        pos: [Math.sin(angle) * r, 3.0 + Math.sin(orbitT * 0.28 * motion) * 0.30, Math.cos(angle) * r],
        target: [0.02, 1.68, -0.04],
        fov: 40,
        bloom: this.manualBloom ?? 1.0,
        focus: 6.7,
      };
    }

    // Subtle atmospheric pointer drift (skipped on reduced motion & free orbit)
    const driftAmp = (!this.freeOrbit && !this.reducedMotion && !this.paused) ? 0.14 : 0.0;
    const targetPos = [
      desired.pos[0] + this.smoothPtrX * driftAmp,
      Math.max(0.24, desired.pos[1] - this.smoothPtrY * driftAmp * 0.55),
      desired.pos[2],
    ];

    const camRate = this.freeOrbit
      ? Math.min(1, dt * 11.0)
      : (!this.introComplete && this.scrollProgress <= 0.03 && !this.presetOverride)
        ? Math.min(1, dt * 8.5)
        : this.reducedMotion
          ? 1.0
          : Math.min(1, dt * 4.8);

    this.camPos = v3Lerp(this.camPos, targetPos, camRate);
    this.camTarget = v3Lerp(this.camTarget, desired.target, camRate);
    this.camFov = lerp(this.camFov, desired.fov, camRate);
    this.focusDist = lerp(this.focusDist, desired.focus, camRate);
    this.currentBloom = lerp(this.currentBloom, desired.bloom, this.reducedMotion ? 1.0 : Math.min(1, dt * 5.2));

    // Report live telemetry lightly to UI
    this.callbacks.onFrameInfo?.({
      bloom: this.currentBloom,
      introProgress: clamp(this.introTime / OPENING_DURATION, 0, 1),
      introDone: this.introComplete || this.scrollProgress > 0.03,
    });
  }

  renderFrame() {
    const gl = this.gl;
    if (!this.rtScene) return;

    const aspect = this.width / Math.max(1, this.height);
    // Widen FOV & shift vertical framing slightly on portrait phones so hero text stays clear below the lotus!
    const isPortrait = aspect < 0.85;
    const portraitBoost = isPortrait ? (0.85 - aspect) * 42.0 : 0.0;
    const fovRad = ((this.camFov + portraitBoost) * Math.PI) / 180;
    const targetAdj = isPortrait
      ? [this.camTarget[0] * 0.2, this.camTarget[1] - 0.65, this.camTarget[2]]
      : this.camTarget;
    mat4Perspective(this.projMat, fovRad, aspect, 0.12, 48.0);
    mat4LookAt(this.viewMat, this.camPos, targetAdj, [0, 1, 0]);
    mat4Multiply(this.viewProjMat, this.projMat, this.viewMat);

    const motionFlag = this.reducedMotion ? 0.0 : 1.0;
    const elevation = clamp((this.camPos[1] - 0.3) / 4.2, 0, 1);

    // ------------------------------------------------------------------
    // PASS 1: Scene render into offscreen HDR framebuffer
    // CRITICAL: Re-enable depthMask & colorMask BEFORE clearing DEPTH_BUFFER_BIT!
    // ------------------------------------------------------------------
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.rtScene.fbo);
    gl.viewport(0, 0, this.width, this.height);
    gl.colorMask(true, true, true, true);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
    gl.clearColor(0, 0, 0, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    // 1a. Atmospheric twilight horizon backdrop
    gl.disable(gl.DEPTH_TEST);
    gl.depthMask(false);
    gl.disable(gl.BLEND);
    gl.useProgram(this.progBackdrop);
    gl.uniform1f(this.uBackdrop.uTime, this.time);
    gl.uniform1f(this.uBackdrop.uBloom, this.currentBloom);
    gl.uniform1f(this.uBackdrop.uElevation, elevation);
    gl.uniform3f(this.uBackdrop.uThemeWeights, this.themeWeights[0], this.themeWeights[1], this.themeWeights[2]);
    gl.bindVertexArray(this.vaoFullscreen);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    // Setup numeral shader shared uniforms
    gl.enable(gl.DEPTH_TEST);
    gl.depthMask(true);
    gl.disable(gl.CULL_FACE);
    gl.useProgram(this.progNumeral);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.atlasTex);
    gl.uniform1i(this.uNumeral.uSdfAtlas, 0);
    gl.uniformMatrix4fv(this.uNumeral.uViewProj, false, this.viewProjMat);
    gl.uniform3f(this.uNumeral.uCamPos, this.camPos[0], this.camPos[1], this.camPos[2]);
    gl.uniform1f(this.uNumeral.uTime, this.time);
    gl.uniform1f(this.uNumeral.uMotion, motionFlag);
    gl.uniform1f(this.uNumeral.uBloom, this.currentBloom);
    gl.uniform1f(this.uNumeral.uDensityScale, this.densityScale);
    gl.uniform1i(this.uNumeral.uGlyphMode, this.glyphMode);
    gl.uniform1f(this.uNumeral.uFocusDist, this.focusDist);
    gl.uniform3f(this.uNumeral.uThemeWeights, this.themeWeights[0], this.themeWeights[1], this.themeWeights[2]);

    // 1b. Planar mirrored water reflection pass (inverted beneath y=0!)
    gl.uniform1f(this.uNumeral.uIsReflection, 1.0);
    gl.bindVertexArray(this.vaoReflect);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, this.reflectCount);

    // 1c. Main opaque SDF numeral sculpture (petals, sepals, pads, stem, stamens, seed pod, ripples)
    gl.uniform1f(this.uNumeral.uIsReflection, 0.0);
    gl.bindVertexArray(this.vaoMain);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, this.mainCount);

    // 1d. Luminous ambient pass (pollen motes, dew glints, underwater caustics, depth mist)
    gl.depthMask(false);
    gl.enable(gl.BLEND);
    if (this.themeWeights[2] > 0.5) {
      // Porcelain print mode: clean ink alpha blend
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    } else {
      // Nocturne / Blueprint: soft additive glow
      gl.blendFunc(gl.ONE, gl.ONE);
    }
    gl.useProgram(this.progAmbient);
    gl.uniform1i(this.uAmbient.uSdfAtlas, 0);
    gl.uniformMatrix4fv(this.uAmbient.uViewProj, false, this.viewProjMat);
    gl.uniform3f(this.uAmbient.uCamPos, this.camPos[0], this.camPos[1], this.camPos[2]);
    gl.uniform1f(this.uAmbient.uTime, this.time);
    gl.uniform1f(this.uAmbient.uMotion, motionFlag);
    gl.uniform1f(this.uAmbient.uBloom, this.currentBloom);
    gl.uniform3f(this.uAmbient.uThemeWeights, this.themeWeights[0], this.themeWeights[1], this.themeWeights[2]);
    gl.bindVertexArray(this.vaoAmbient);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, this.ambientCount);

    gl.disable(gl.BLEND);
    gl.disable(gl.DEPTH_TEST);

    // ------------------------------------------------------------------
    // PASS 2: Bright-pass extraction into half-res bloom buffer
    // ------------------------------------------------------------------
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.rtBloomA.fbo);
    gl.viewport(0, 0, this.rtBloomA.w, this.rtBloomA.h);
    gl.useProgram(this.progBright);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.rtScene.tex);
    gl.uniform1i(this.uBright.uScene, 0);
    gl.uniform1f(this.uBright.uThreshold, 0.88);
    gl.bindVertexArray(this.vaoFullscreen);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    // ------------------------------------------------------------------
    // PASS 3: 2-pass separable Gaussian blur for velvety photographic bloom
    // ------------------------------------------------------------------
    gl.useProgram(this.progBlur);
    const invW = 1.0 / this.rtBloomA.w;
    const invH = 1.0 / this.rtBloomA.h;
    for (let iter = 0; iter < 2; iter++) {
      const spread = iter === 0 ? 1.0 : 2.15;
      // Horizontal
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.rtBloomB.fbo);
      gl.bindTexture(gl.TEXTURE_2D, this.rtBloomA.tex);
      gl.uniform1i(this.uBlur.uTex, 0);
      gl.uniform2f(this.uBlur.uDir, invW * spread, 0.0);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      // Vertical
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.rtBloomA.fbo);
      gl.bindTexture(gl.TEXTURE_2D, this.rtBloomB.tex);
      gl.uniform2f(this.uBlur.uDir, 0.0, invH * spread);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }

    // ------------------------------------------------------------------
    // PASS 4: ACES filmic tone map + split-tone grade + vignette + grain
    // ------------------------------------------------------------------
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, this.width, this.height);
    gl.useProgram(this.progComposite);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.rtScene.tex);
    gl.uniform1i(this.uComposite.uScene, 0);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.rtBloomA.tex);
    gl.uniform1i(this.uComposite.uBloomTex, 1);
    gl.uniform1f(this.uComposite.uTime, this.time);
    gl.uniform1f(this.uComposite.uBloomStrength, 0.22);
    gl.uniform3f(this.uComposite.uThemeWeights, this.themeWeights[0], this.themeWeights[1], this.themeWeights[2]);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.depthMask(true);
  }

  dispose() {
    this.disposed = true;
    if (this.rafId) cancelAnimationFrame(this.rafId);
    window.removeEventListener("resize", this._onResize);
    window.removeEventListener("pointermove", this._onPointerMove);
    this.canvas.removeEventListener("pointerdown", this._onPointerDown);
    window.removeEventListener("pointerup", this._onPointerUp);
    this.canvas.removeEventListener("wheel", this._onWheel);
    this.canvas.removeEventListener("webglcontextlost", this._onContextLost);
    this._destroyTarget(this.rtScene);
    this._destroyTarget(this.rtBloomA);
    this._destroyTarget(this.rtBloomB);
  }
}
