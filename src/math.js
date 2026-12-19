// Pure math utilities, seeded PRNG, easing, Catmull-Rom splines, and mat4 ops.
// Zero external dependencies.

export const TAU = Math.PI * 2;
export const PHI = (1 + Math.sqrt(5)) * 0.5;
export const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5)); // ~2.3999632 rad (137.508 deg)

export function clamp(x, min, max) {
  return x < min ? min : x > max ? max : x;
}

export function lerp(a, b, t) {
  return a + (b - a) * t;
}

export function smoothstep(edge0, edge1, x) {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

export function smootherstep(edge0, edge1, x) {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * t * (t * (t * 6 - 15) + 10);
}

// Signature easing vocabulary (from motion-art-direction)
export function easeOutQuint(t) {
  const x = clamp(t, 0, 1);
  return 1 - Math.pow(1 - x, 5);
}

export function easeOutCubic(t) {
  const x = clamp(t, 0, 1);
  return 1 - Math.pow(1 - x, 3);
}

export function easeInOutCubic(t) {
  const x = clamp(t, 0, 1);
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
}

export function easeInOutSine(t) {
  const x = clamp(t, 0, 1);
  return -(Math.cos(Math.PI * x) - 1) / 2;
}

export function easeOutBack(t, overshoot = 1.15) {
  const x = clamp(t, 0, 1);
  const c3 = overshoot + 1;
  return 1 + c3 * Math.pow(x - 1, 3) + overshoot * Math.pow(x - 1, 2);
}

// Deterministic seeded PRNG (Mulberry32)
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Vector3 helpers
export function v3Add(a, b) {
  return [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
}

export function v3Sub(a, b) {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}

export function v3Scale(a, s) {
  return [a[0] * s, a[1] * s, a[2] * s];
}

export function v3Cross(a, b) {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
}

export function v3Dot(a, b) {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

export function v3Len(a) {
  return Math.hypot(a[0], a[1], a[2]);
}

export function v3Norm(a) {
  const len = Math.hypot(a[0], a[1], a[2]);
  return len > 1e-8 ? [a[0] / len, a[1] / len, a[2] / len] : [0, 1, 0];
}

export function v3Lerp(a, b, t) {
  return [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
}

// Centripetal-style clamped Catmull-Rom interpolation across keyframes
// Each keyframe has { t, pos: [x,y,z], target: [x,y,z], fov, focusDist }
export function catmullRomScalar(p0, p1, p2, p3, u) {
  const u2 = u * u;
  const u3 = u2 * u;
  return (
    0.5 *
    (2 * p1 +
      (-p0 + p2) * u +
      (2 * p0 - 5 * p1 + 4 * p2 - p3) * u2 +
      (-p0 + 3 * p1 - 3 * p2 + p3) * u3)
  );
}

export function catmullRomVec3(p0, p1, p2, p3, u) {
  return [
    catmullRomScalar(p0[0], p1[0], p2[0], p3[0], u),
    catmullRomScalar(p0[1], p1[1], p2[1], p3[1], u),
    catmullRomScalar(p0[2], p1[2], p2[2], p3[2], u),
  ];
}

export function sampleCameraTrack(keys, t) {
  const n = keys.length;
  if (t <= keys[0].t) {
    return {
      pos: keys[0].pos.slice(),
      target: keys[0].target.slice(),
      fov: keys[0].fov,
      bloom: keys[0].bloom,
      focus: keys[0].focus ?? 6,
    };
  }
  if (t >= keys[n - 1].t) {
    return {
      pos: keys[n - 1].pos.slice(),
      target: keys[n - 1].target.slice(),
      fov: keys[n - 1].fov,
      bloom: keys[n - 1].bloom,
      focus: keys[n - 1].focus ?? 6,
    };
  }
  let idx = 0;
  for (let i = 0; i < n - 1; i++) {
    if (t >= keys[i].t && t <= keys[i + 1].t) {
      idx = i;
      break;
    }
  }
  const k0 = keys[Math.max(0, idx - 1)];
  const k1 = keys[idx];
  const k2 = keys[idx + 1];
  const k3 = keys[Math.min(n - 1, idx + 2)];
  const span = Math.max(1e-5, k2.t - k1.t);
  const rawU = clamp((t - k1.t) / span, 0, 1);
  // Subtle ease-in-out weighting per segment feels weighted, never stiff
  const u = lerp(rawU, easeInOutSine(rawU), 0.35);

  return {
    pos: catmullRomVec3(k0.pos, k1.pos, k2.pos, k3.pos, u),
    target: catmullRomVec3(k0.target, k1.target, k2.target, k3.target, u),
    fov: clamp(catmullRomScalar(k0.fov, k1.fov, k2.fov, k3.fov, u), 22, 68),
    bloom: clamp(catmullRomScalar(k0.bloom, k1.bloom, k2.bloom, k3.bloom, u), 0, 1),
    focus: Math.max(0.8, catmullRomScalar(k0.focus ?? 6, k1.focus ?? 6, k2.focus ?? 6, k3.focus ?? 6, u)),
  };
}

// Column-major 4x4 matrices for WebGL
export function mat4Perspective(out, fovRad, aspect, near, far) {
  const f = 1.0 / Math.tan(fovRad * 0.5);
  const nf = 1.0 / (near - far);
  out[0] = f / aspect;
  out[1] = 0;
  out[2] = 0;
  out[3] = 0;
  out[4] = 0;
  out[5] = f;
  out[6] = 0;
  out[7] = 0;
  out[8] = 0;
  out[9] = 0;
  out[10] = (far + near) * nf;
  out[11] = -1;
  out[12] = 0;
  out[13] = 0;
  out[14] = 2 * far * near * nf;
  out[15] = 0;
  return out;
}

export function mat4LookAt(out, eye, center, up = [0, 1, 0]) {
  let zx = eye[0] - center[0];
  let zy = eye[1] - center[1];
  let zz = eye[2] - center[2];
  let len = Math.hypot(zx, zy, zz);
  if (len < 1e-6) {
    zx = 0;
    zy = 0;
    zz = 1;
  } else {
    zx /= len;
    zy /= len;
    zz /= len;
  }

  let xx = up[1] * zz - up[2] * zy;
  let xy = up[2] * zx - up[0] * zz;
  let xz = up[0] * zy - up[1] * zx;
  len = Math.hypot(xx, xy, xz);
  if (len < 1e-6) {
    xx = 1;
    xy = 0;
    xz = 0;
  } else {
    xx /= len;
    xy /= len;
    xz /= len;
  }

  const yx = zy * xz - zz * xy;
  const yy = zz * xx - zx * xz;
  const yz = zx * xy - zy * xx;

  out[0] = xx;
  out[1] = yx;
  out[2] = zx;
  out[3] = 0;
  out[4] = xy;
  out[5] = yy;
  out[6] = zy;
  out[7] = 0;
  out[8] = xz;
  out[9] = yz;
  out[10] = zz;
  out[11] = 0;
  out[12] = -(xx * eye[0] + xy * eye[1] + xz * eye[2]);
  out[13] = -(yx * eye[0] + yy * eye[1] + yz * eye[2]);
  out[14] = -(zx * eye[0] + zy * eye[1] + zz * eye[2]);
  out[15] = 1;
  return out;
}

export function mat4Multiply(out, a, b) {
  const a00 = a[0], a01 = a[1], a02 = a[2], a03 = a[3];
  const a10 = a[4], a11 = a[5], a12 = a[6], a13 = a[7];
  const a20 = a[8], a21 = a[9], a22 = a[10], a23 = a[11];
  const a30 = a[12], a31 = a[13], a32 = a[14], a33 = a[15];

  for (let i = 0; i < 4; i++) {
    const b0 = b[i * 4];
    const b1 = b[i * 4 + 1];
    const b2 = b[i * 4 + 2];
    const b3 = b[i * 4 + 3];
    out[i * 4] = a00 * b0 + a10 * b1 + a20 * b2 + a30 * b3;
    out[i * 4 + 1] = a01 * b0 + a11 * b1 + a21 * b2 + a31 * b3;
    out[i * 4 + 2] = a02 * b0 + a12 * b1 + a22 * b2 + a32 * b3;
    out[i * 4 + 3] = a03 * b0 + a13 * b1 + a23 * b2 + a33 * b3;
  }
  return out;
}

// Compute a clean 2-pass exact squared Euclidean Distance Transform helper if needed
// Precomputed digits of Pi, Phi, and Fibonacci streams for mathematical cycling in shaders
export const PI_DIGITS = "3141592653589793238462643383279502884197169399375105820974944592";
export const PHI_DIGITS = "1618033988749894848204586834365638117720309179805762862135448622";
export const FIB_DIGITS = "1123581321345589144233377610987159725844181676510946177112865746";
