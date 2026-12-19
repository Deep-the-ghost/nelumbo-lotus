// Pure zero-UI WebGL2 engine rendering 2.26M unique + 220k reflected (~2.48M)
// procedurally computed monochromatic lotus-rose digits in real time.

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
import {
  BACKDROP_VERT,
  BACKDROP_FRAG,
  PETALS_VERT,
  CORE_VERT,
  CANOPY_VERT,
  WATER_VERT,
  HEAVEN_VERT,
  SILK_DIGIT_FRAG,
  FULLSCREEN_VERT,
  BRIGHT_PASS_FRAG,
  BLUR_FRAG,
  COMPOSITE_FRAG,
} from "./shaders.js";

// Exact GPU-instanced procedural vertex counts (ZERO VBO memory!)
export const COUNTS = {
  petals: 1_120_000,         // 64 petals & sepals × 17,500 digits across 6 whorls
  petalsReflect: 192_000,    // 64 × 3,000 inverted mirrored reflection digits
  core: 180_000,             // 360 stamens (130k) + anthers (25k) + 27-carpel pod (25k)
  coreReflect: 32_000,       // reflection core subset
  canopy: 340_000,           // 14 lotus pads (252k) + main stem (44k) + petioles/roots (44k)
  water: 240_000,            // vast concentric mirror pond ripple rings
  heaven: 380_000,           // 6 aurora ribbons (180k) + clouds (100k) + motes (70k) + caustics (30k)
};

export const TOTAL_UNIQUE =
  COUNTS.petals + COUNTS.core + COUNTS.canopy + COUNTS.water + COUNTS.heaven; // 2,260,000
export const TOTAL_RENDERED =
  TOTAL_UNIQUE + COUNTS.petalsReflect + COUNTS.coreReflect; // 2,484,000

export const OPENING_DURATION = 12.2;

// Grand bottom-under-leaves -> stem ascent & 6-series bloom -> heavenly crown -> wide sanctuary orbit
export const OPENING_TRACK = [
  { t: 0.0,  pos: [0.45, 0.56, 7.65],  target: [0.0, 2.55, 0.0],   fov: 48, bloom: 0.02, focus: 7.5 },
  { t: 2.6,  pos: [-0.85, 0.92, 6.85], target: [0.0, 2.90, 0.0],   fov: 46, bloom: 0.16, focus: 6.9 },
  { t: 5.2,  pos: [-1.85, 2.15, 6.55], target: [0.0, 3.15, 0.0],   fov: 44, bloom: 0.48, focus: 6.8 },
  { t: 7.8,  pos: [3.65, 3.85, 6.35],  target: [0.0, 3.15, 0.0],   fov: 42, bloom: 0.84, focus: 7.4 },
  { t: 10.0, pos: [1.15, 7.85, 2.65],  target: [0.0, 3.05, 0.0],   fov: 40, bloom: 0.98, focus: 5.4 },
  { t: 12.2, pos: [6.85, 3.95, 8.95],  target: [0.0, 2.25, 0.0],   fov: 39, bloom: 1.00, focus: 11.4 },
];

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
  for (const name of names) map[name] = gl.getUniformLocation(prog, name);
  return map;
}

export class LotusHeavenEngine {
  constructor(canvas) {
    this.canvas = canvas;
    this.gl = canvas.getContext("webgl2", {
      antialias: false,
      alpha: false,
      depth: true,
      powerPreference: "high-performance",
      preserveDrawingBuffer: false,
    });
    if (!this.gl) throw new Error("WebGL2 unavailable");

    this.hasFloatFbo = Boolean(this.gl.getExtension("EXT_color_buffer_float"));

    const params = new URLSearchParams(window.location.search);
    this.seekTime = params.get("t");
    this.isFrozenSeek = this.seekTime !== null;
    this.params = params;
    this.reducedMotion =
      params.get("reduce") === "1" ||
      (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);

    this.paused = false;
    this.userControlled = false;
    this.time = this.isFrozenSeek ? parseFloat(this.seekTime) || 0 : 0;
    this.introTime = this.time;
    this.introComplete = this.reducedMotion && !this.isFrozenSeek;
    this.currentBloom = this.reducedMotion ? 1.0 : 0.02;

    // Camera state (wide heavenly tracking OR silky deep zoom from dist=19 down to dist=0.45!)
    const startCam = this.reducedMotion && !this.isFrozenSeek
      ? OPENING_TRACK[OPENING_TRACK.length - 1]
      : OPENING_TRACK[0];
    this.camPos = startCam.pos.slice();
    this.camTarget = startCam.target.slice();
    this.camFov = startCam.fov;
    this.focusDist = startCam.focus;

    // Interactive orbit/zoom spherical coordinates
    this.targetYaw = 0.65;
    this.targetPitch = 0.24;
    this.targetDist = 11.4;
    this.targetFocus = [0.0, 2.35, 0.0];
    this.curYaw = this.targetYaw;
    this.curPitch = this.targetPitch;
    this.curDist = this.targetDist;
    this.curFocus = this.targetFocus.slice();

    // Pointer & pinch tracking
    this.pointers = new Map();
    this.prevPinchDist = null;
    this.isDragging = false;
    this.lastPtrX = 0;
    this.lastPtrY = 0;

    this.projMat = new Float32Array(16);
    this.viewMat = new Float32Array(16);
    this.viewProjMat = new Float32Array(16);

    this.width = 1;
    this.height = 1;
    this.dpr = 1;
    this.rafId = null;
    this.lastNow = 0;
    this.disposed = false;

    this.stats = {
      uniqueDigits: TOTAL_UNIQUE,
      renderedDigitsPerFrame: TOTAL_RENDERED,
      petals: 64,
      whorls: 6,
      stamens: 360,
      pads: 14,
    };

    this._init();
    this._bindEvents();
  }

  _init() {
    const gl = this.gl;

    // Compile all 5 procedural GLSL point passes + backdrop + HDR bloom post pipeline
    this.progBackdrop = createProgram(gl, BACKDROP_VERT, BACKDROP_FRAG, "backdrop");
    this.uBackdrop = getUniforms(gl, this.progBackdrop, ["uTime", "uBloom", "uElevation"]);

    const commonUniforms = [
      "uViewProj", "uCamPos", "uTime", "uMotion", "uBloom",
      "uPxFactor", "uIsReflection", "uFocusDist", "uSdfAtlas", "uAdditive",
    ];

    this.progPetals = createProgram(gl, PETALS_VERT, SILK_DIGIT_FRAG, "petals");
    this.uPetals = getUniforms(gl, this.progPetals, commonUniforms);

    this.progCore = createProgram(gl, CORE_VERT, SILK_DIGIT_FRAG, "core");
    this.uCore = getUniforms(gl, this.progCore, commonUniforms);

    this.progCanopy = createProgram(gl, CANOPY_VERT, SILK_DIGIT_FRAG, "canopy");
    this.uCanopy = getUniforms(gl, this.progCanopy, commonUniforms);

    this.progWater = createProgram(gl, WATER_VERT, SILK_DIGIT_FRAG, "water");
    this.uWater = getUniforms(gl, this.progWater, commonUniforms);

    this.progHeaven = createProgram(gl, HEAVEN_VERT, SILK_DIGIT_FRAG, "heaven");
    this.uHeaven = getUniforms(gl, this.progHeaven, commonUniforms);

    this.progBright = createProgram(gl, FULLSCREEN_VERT, BRIGHT_PASS_FRAG, "bright");
    this.uBright = getUniforms(gl, this.progBright, ["uScene"]);

    this.progBlur = createProgram(gl, FULLSCREEN_VERT, BLUR_FRAG, "blur");
    this.uBlur = getUniforms(gl, this.progBlur, ["uTex", "uDir"]);

    this.progComposite = createProgram(gl, FULLSCREEN_VERT, COMPOSITE_FRAG, "composite");
    this.uComposite = getUniforms(gl, this.progComposite, ["uScene", "uBloomTex", "uTime"]);

    // Crisp runtime Euclidean SDF atlas (0–9) — zero external font files needed!
    const atlas = buildDigitSdfAtlas({
      cellSize: 128,
      spread: 16,
      fontFamily: '"Segoe UI", "Inter", "Helvetica Neue", Arial, sans-serif',
      fontWeight: 650,
    });
    this.atlasTex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.atlasTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, atlas.width, atlas.height, 0, gl.RGBA, gl.UNSIGNED_BYTE, atlas.data);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

    this.vaoEmpty = gl.createVertexArray();
    this.resize();
  }

  _createRT(w, h, withDepth, allowFloat) {
    const gl = this.gl;
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    const internalFmt = allowFloat && this.hasFloatFbo ? gl.RGBA16F : gl.RGBA8;
    const type = allowFloat && this.hasFloatFbo ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE;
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

    const ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    if (!ok && allowFloat) {
      gl.deleteFramebuffer(fbo);
      gl.deleteTexture(tex);
      if (depthRb) gl.deleteRenderbuffer(depthRb);
      return this._createRT(w, h, withDepth, false);
    }
    return { fbo, tex, depthRb, w, h };
  }

  _destroyRT(rt) {
    if (!rt) return;
    const gl = this.gl;
    gl.deleteFramebuffer(rt.fbo);
    gl.deleteTexture(rt.tex);
    if (rt.depthRb) gl.deleteRenderbuffer(rt.depthRb);
  }

  resize() {
    const cssW = Math.max(1, window.innerWidth);
    const cssH = Math.max(1, window.innerHeight);
    // Keep DPR smartly capped for 2.48M points crispness + silky 60fps across retina screens
    const dpr = Math.min(window.devicePixelRatio || 1, cssW < 760 ? 1.5 : 1.75);
    const w = Math.max(1, Math.round(cssW * dpr));
    const h = Math.max(1, Math.round(cssH * dpr));
    if (w === this.width && h === this.height && this.rtScene) return;

    this.width = w;
    this.height = h;
    this.dpr = dpr;
    this.canvas.width = w;
    this.canvas.height = h;

    this._destroyRT(this.rtScene);
    this._destroyRT(this.rtBloomA);
    this._destroyRT(this.rtBloomB);

    this.rtScene = this._createRT(w, h, true, true);
    const bw = Math.max(1, Math.round(w * 0.4));
    const bh = Math.max(1, Math.round(h * 0.4));
    this.rtBloomA = this._createRT(bw, bh, false, true);
    this.rtBloomB = this._createRT(bw, bh, false, true);

    if (this.isFrozenSeek) this.renderFrame();
  }

  _syncOrbitFromCamera() {
    this.userControlled = true;
    const dx = this.camPos[0] - this.targetFocus[0];
    const dy = this.camPos[1] - this.targetFocus[1];
    const dz = this.camPos[2] - this.targetFocus[2];
    const dist = clamp(Math.hypot(dx, dy, dz), 0.55, 19.0);
    this.targetDist = dist;
    this.curDist = dist;
    this.targetYaw = Math.atan2(dx, dz);
    this.curYaw = this.targetYaw;
    this.targetPitch = clamp(Math.asin(clamp(dy / dist, -0.98, 0.98)), -0.10, 1.48);
    this.curPitch = this.targetPitch;
    this.curFocus = this.targetFocus.slice();
  }

  _bindEvents() {
    this._onResize = () => this.resize();
    window.addEventListener("resize", this._onResize);

    this._onPtrDown = (e) => {
      this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      this.canvas.setPointerCapture?.(e.pointerId);
      if (this.pointers.size === 1) {
        this.isDragging = true;
        this.lastPtrX = e.clientX;
        this.lastPtrY = e.clientY;
        if (!this.userControlled) this._syncOrbitFromCamera();
      } else if (this.pointers.size === 2) {
        const pts = Array.from(this.pointers.values());
        this.prevPinchDist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
        if (!this.userControlled) this._syncOrbitFromCamera();
      }
    };

    this._onPtrMove = (e) => {
      if (!this.pointers.has(e.pointerId)) return;
      this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

      if (this.pointers.size === 2) {
        const pts = Array.from(this.pointers.values());
        const d = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
        if (this.prevPinchDist && d > 10) {
          const ratio = this.prevPinchDist / d;
          this.targetDist = clamp(this.targetDist * ratio, 0.55, 19.5);
          this._updateZoomTarget();
        }
        this.prevPinchDist = d;
        return;
      }

      if (this.isDragging && this.userControlled) {
        const dx = e.clientX - this.lastPtrX;
        const dy = e.clientY - this.lastPtrY;
        this.lastPtrX = e.clientX;
        this.lastPtrY = e.clientY;
        // Slower, gentler drag sensitivity when zoomed deep inside the numerals!
        const sens = lerp(0.0022, 0.0062, clamp((this.curDist - 0.6) / 6.0, 0, 1));
        this.targetYaw -= dx * sens;
        this.targetPitch = clamp(this.targetPitch + dy * sens * 0.85, -0.06, 1.48);
      }
    };

    this._onPtrUp = (e) => {
      this.pointers.delete(e.pointerId);
      if (this.pointers.size < 2) this.prevPinchDist = null;
      if (this.pointers.size === 0) this.isDragging = false;
      this.canvas.releasePointerCapture?.(e.pointerId);
    };

    // Multiplicative silky exponential zoom ALL the way from dist=19.5 down to macro 0.55!
    this._onWheel = (e) => {
      e.preventDefault();
      if (!this.userControlled) this._syncOrbitFromCamera();
      const factor = Math.exp(clamp(e.deltaY, -120, 120) * 0.00145);
      this.targetDist = clamp(this.targetDist * factor, 0.55, 19.5);
      this._updateZoomTarget();
    };

    // Double-click gently replays the heavenly opening bloom!
    this._onDblClick = () => this.replay();

    this._onKeyDown = (e) => {
      const k = e.key.toLowerCase();
      if (k === " ") { e.preventDefault(); this.paused = !this.paused; }
      else if (k === "r") { this.replay(); }
    };

    this.canvas.addEventListener("pointerdown", this._onPtrDown);
    window.addEventListener("pointermove", this._onPtrMove, { passive: true });
    window.addEventListener("pointerup", this._onPtrUp);
    window.addEventListener("pointercancel", this._onPtrUp);
    this.canvas.addEventListener("wheel", this._onWheel, { passive: false });
    this.canvas.addEventListener("dblclick", this._onDblClick);
    window.addEventListener("keydown", this._onKeyDown);
  }

  _updateZoomTarget() {
    // As user zooms intimately deep (< 4.0), smoothly rise focus straight into the luminous petal & stamen heart!
    const zIn = clamp(1.0 - (this.targetDist - 0.8) / 5.2, 0, 1);
    this.targetFocus = [0.0, lerp(2.25, 3.18, zIn * zIn), 0.0];
  }

  replay() {
    this.userControlled = false;
    this.introTime = 0;
    this.introComplete = false;
    this.paused = false;
  }

  setExactCamera(pos, target, fov, bloom, time = 12.2) {
    this.isFrozenSeek = true;
    this.time = time;
    this.camPos = pos.slice();
    this.camTarget = target.slice();
    this.camFov = fov;
    this.currentBloom = bloom;
    this.focusDist = Math.hypot(pos[0] - target[0], pos[1] - target[1], pos[2] - target[2]);
    this.renderFrame();
  }

  start() {
    if (this.isFrozenSeek) {
      const t = parseFloat(this.seekTime) || 0;
      this.time = t;
      this.introTime = t;
      const distParam = this.params.get("dist");
      if (distParam !== null) {
        const d = clamp(parseFloat(distParam) || 10, 0.55, 19.5);
        const yaw = parseFloat(this.params.get("yaw") ?? "0.62");
        const pitch = parseFloat(this.params.get("pitch") ?? "0.34");
        const zIn = clamp(1.0 - (d - 0.8) / 5.2, 0, 1);
        const ty = parseFloat(this.params.get("ty") ?? String(lerp(2.25, 3.18, zIn * zIn)));
        const tx = parseFloat(this.params.get("tx") ?? "0");
        const tz = parseFloat(this.params.get("tz") ?? "0");
        this.camTarget = [tx, ty, tz];
        this.camPos = [
          tx + Math.sin(yaw) * Math.cos(pitch) * d,
          Math.max(0.28, ty + Math.sin(pitch) * d),
          tz + Math.cos(yaw) * Math.cos(pitch) * d,
        ];
        this.camFov = 39;
        this.focusDist = d;
        this.currentBloom = parseFloat(this.params.get("bloom") ?? "1.0");
      } else if (t <= OPENING_DURATION) {
        const s = sampleCameraTrack(OPENING_TRACK, t);
        this.camPos = s.pos;
        this.camTarget = s.target;
        this.camFov = s.fov;
        this.focusDist = s.focus;
        this.currentBloom = s.bloom;
      } else {
        const o = t - OPENING_DURATION;
        const ang = 0.65 + o * 0.10;
        this.camPos = [Math.sin(ang) * 11.2, 3.9 + Math.sin(o * 0.25) * 0.4, Math.cos(ang) * 11.2];
        this.camTarget = [0.0, 2.25, 0.0];
        this.camFov = 39;
        this.focusDist = 11.2;
        this.currentBloom = 1.0;
      }
      this.renderFrame();
      window.__ready = true;
      return;
    }

    this.lastNow = performance.now();
    const tick = (now) => {
      if (this.disposed) return;
      const dt = Math.min(0.05, Math.max(0.001, (now - this.lastNow) * 0.001));
      this.lastNow = now;
      this.update(dt);
      this.renderFrame();
      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
    window.__ready = true;
  }

  update(dt) {
    if (!this.paused && !this.reducedMotion) {
      this.time += dt;
      if (!this.introComplete && !this.userControlled) {
        this.introTime += dt;
        if (this.introTime >= OPENING_DURATION) this.introComplete = true;
      }
    }

    if (this.userControlled) {
      const k = Math.min(1, dt * 8.0);
      this.curYaw = lerp(this.curYaw, this.targetYaw, k);
      this.curPitch = lerp(this.curPitch, this.targetPitch, k);
      this.curDist = lerp(this.curDist, this.targetDist, k);
      this.curFocus = v3Lerp(this.curFocus, this.targetFocus, k);
      const cp = Math.cos(this.curPitch);
      const sp = Math.sin(this.curPitch);
      this.camPos = [
        this.curFocus[0] + Math.sin(this.curYaw) * cp * this.curDist,
        Math.max(0.24, this.curFocus[1] + sp * this.curDist),
        this.curFocus[2] + Math.cos(this.curYaw) * cp * this.curDist,
      ];
      this.camTarget = this.curFocus;
      this.camFov = 39;
      this.focusDist = this.curDist;
      this.currentBloom = lerp(this.currentBloom, 1.0, Math.min(1, dt * 2.5));
      return;
    }

    let desired;
    if (!this.introComplete && !this.reducedMotion) {
      desired = sampleCameraTrack(OPENING_TRACK, this.introTime);
    } else {
      const o = Math.max(0, this.time - OPENING_DURATION);
      const motion = this.reducedMotion || this.paused ? 0 : 1;
      const ang = 0.65 + o * 0.085 * motion;
      desired = {
        pos: [Math.sin(ang) * 11.2, 3.85 + Math.sin(o * 0.22 * motion) * 0.45, Math.cos(ang) * 11.2],
        target: [0.0, 2.25, 0.0],
        fov: 39,
        bloom: 1.0,
        focus: 11.2,
      };
    }

    const r = this.reducedMotion ? 1.0 : Math.min(1, dt * 6.5);
    this.camPos = v3Lerp(this.camPos, desired.pos, r);
    this.camTarget = v3Lerp(this.camTarget, desired.target, r);
    this.camFov = lerp(this.camFov, desired.fov, r);
    this.focusDist = lerp(this.focusDist, desired.focus, r);
    this.currentBloom = lerp(this.currentBloom, desired.bloom, r);
  }

  _bindCommon(u, isReflect, additive, pxFactor, motionFlag) {
    const gl = this.gl;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.atlasTex);
    gl.uniform1i(u.uSdfAtlas, 0);
    gl.uniformMatrix4fv(u.uViewProj, false, this.viewProjMat);
    gl.uniform3f(u.uCamPos, this.camPos[0], this.camPos[1], this.camPos[2]);
    gl.uniform1f(u.uTime, this.time);
    gl.uniform1f(u.uMotion, motionFlag);
    gl.uniform1f(u.uBloom, this.currentBloom);
    gl.uniform1f(u.uPxFactor, pxFactor);
    gl.uniform1f(u.uIsReflection, isReflect);
    gl.uniform1f(u.uFocusDist, this.focusDist);
    gl.uniform1f(u.uAdditive, additive);
  }

  renderFrame() {
    const gl = this.gl;
    if (!this.rtScene) return;

    const aspect = this.width / Math.max(1, this.height);
    const portraitBoost = aspect < 0.85 ? (0.85 - aspect) * 44.0 : 0.0;
    const fovRad = ((this.camFov + portraitBoost) * Math.PI) / 180;
    const pxFactor = this.height / (2.0 * Math.tan(fovRad * 0.5));
    const motionFlag = this.reducedMotion ? 0.0 : 1.0;
    const elevation = clamp((this.camPos[1] - 0.5) / 7.0, 0, 1);

    mat4Perspective(this.projMat, fovRad, aspect, 0.08, 65.0);
    mat4LookAt(this.viewMat, this.camPos, this.camTarget, [0, 1, 0]);
    mat4Multiply(this.viewProjMat, this.projMat, this.viewMat);

    // PASS 1: HDR offscreen scene render (ALWAYS reset depthMask & colorMask before clearing!)
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.rtScene.fbo);
    gl.viewport(0, 0, this.width, this.height);
    gl.colorMask(true, true, true, true);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
    gl.clearColor(0, 0, 0, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    gl.bindVertexArray(this.vaoEmpty);

    // 1a. Luminous monochromatic heaven sanctuary backdrop
    gl.disable(gl.DEPTH_TEST);
    gl.depthMask(false);
    gl.useProgram(this.progBackdrop);
    gl.uniform1f(this.uBackdrop.uTime, this.time);
    gl.uniform1f(this.uBackdrop.uBloom, this.currentBloom);
    gl.uniform1f(this.uBackdrop.uElevation, elevation);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    // 1b. Inverted planar water reflection beneath y = 0 (224,000 mirrored digits!)
    gl.enable(gl.DEPTH_TEST);
    gl.depthMask(true);
    gl.useProgram(this.progPetals);
    this._bindCommon(this.uPetals, 1.0, 0.0, pxFactor, motionFlag);
    gl.drawArrays(gl.POINTS, 0, COUNTS.petalsReflect);

    gl.useProgram(this.progCore);
    this._bindCommon(this.uCore, 1.0, 0.0, pxFactor, motionFlag);
    gl.drawArrays(gl.POINTS, 0, COUNTS.coreReflect);

    // 1c. Hero opaque velvet-to-SDF sculpture (1,640,000 unique digits!)
    gl.useProgram(this.progCanopy);
    this._bindCommon(this.uCanopy, 0.0, 0.0, pxFactor, motionFlag);
    gl.drawArrays(gl.POINTS, 0, COUNTS.canopy);

    gl.useProgram(this.progCore);
    this._bindCommon(this.uCore, 0.0, 0.0, pxFactor, motionFlag);
    gl.drawArrays(gl.POINTS, 0, COUNTS.core);

    gl.useProgram(this.progPetals);
    this._bindCommon(this.uPetals, 0.0, 0.0, pxFactor, motionFlag);
    gl.drawArrays(gl.POINTS, 0, COUNTS.petals);

    // 1d. Translucent concentric mirror-pond water ripple field (240,000 digits)
    gl.enable(gl.BLEND);
    gl.depthMask(false);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.useProgram(this.progWater);
    this._bindCommon(this.uWater, 0.0, 0.0, pxFactor, motionFlag);
    gl.drawArrays(gl.POINTS, 0, COUNTS.water);

    // 1e. Additive heavenly floating ribbons, rose clouds, heart motes & caustics (380,000 digits!)
    gl.blendFunc(gl.ONE, gl.ONE);
    gl.useProgram(this.progHeaven);
    this._bindCommon(this.uHeaven, 0.0, 1.0, pxFactor, motionFlag);
    gl.drawArrays(gl.POINTS, 0, COUNTS.heaven);

    gl.disable(gl.BLEND);
    gl.disable(gl.DEPTH_TEST);

    // PASS 2: Soft heavenly bloom bright extraction
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.rtBloomA.fbo);
    gl.viewport(0, 0, this.rtBloomA.w, this.rtBloomA.h);
    gl.useProgram(this.progBright);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.rtScene.tex);
    gl.uniform1i(this.uBright.uScene, 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    // PASS 3: 3-octave silky Gaussian bloom pyramid
    gl.useProgram(this.progBlur);
    const invW = 1.0 / this.rtBloomA.w;
    const invH = 1.0 / this.rtBloomA.h;
    for (let i = 0; i < 3; i++) {
      const spread = i === 0 ? 1.0 : i === 1 ? 2.2 : 3.6;
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.rtBloomB.fbo);
      gl.bindTexture(gl.TEXTURE_2D, this.rtBloomA.tex);
      gl.uniform1i(this.uBlur.uTex, 0);
      gl.uniform2f(this.uBlur.uDir, invW * spread, 0.0);
      gl.drawArrays(gl.TRIANGLES, 0, 3);

      gl.bindFramebuffer(gl.FRAMEBUFFER, this.rtBloomA.fbo);
      gl.bindTexture(gl.TEXTURE_2D, this.rtBloomB.tex);
      gl.uniform2f(this.uBlur.uDir, 0.0, invH * spread);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }

    // PASS 4: ACES filmic composite + subtle rose vignette + anti-band dither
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
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    gl.depthMask(true);
  }
}
