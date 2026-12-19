// Procedural botanical geometry generator for Nelumbo nucifera (Sacred Lotus).
// EVERY single surface, vein, filament, seed pod, stem, water ripple, and mote
// is constructed exclusively from densely packed 3D digits (0–9).

import { TAU, GOLDEN_ANGLE, mulberry32, v3Norm, v3Cross, clamp, lerp } from "./math.js";

// Numeric streams mapped into digits 0–9 for mathematical beauty
const PI_STREAM = [3,1,4,1,5,9,2,6,5,3,5,8,9,7,9,3,2,3,8,4,6,2,6,4,3,3,8,3,2,7,9,5,0,2,8,8,4,1,9,7,1,6,9,3,9,9,3,7];
const PHI_STREAM = [1,6,1,8,0,3,3,9,8,8,7,4,9,8,9,4,8,4,8,2,0,4,5,8,6,8,3,4,3,6,5,6,3,8,1,1,7,7,2,0,3,0,9,1,7,9,8,0];
const FIB_STREAM = [1,1,2,3,5,8,1,3,2,1,3,4,5,5,8,9,1,4,4,2,3,3,3,7,7,6,1,0,9,8,7,1,5,9,7,2,5,8,4,4,1,8,1,6,7,6,5];

// Instance stride: 28 floats per instance (112 bytes)
// [0..2]   aPos     (x, y, z)
// [3..5]   aNormal  (nx, ny, nz)
// [6..8]   aTangent (tx, ty, tz)
// [9..12]  aMeta    (partType, size, vCoord, uCoord)
// [13..16] aPivot   (pivotX, pivotY, pivotZ, azimuth)
// [17..20] aAnim    (digitSeed, openAngle, closedAngle, phase)
// [21..24] aExtra   (whorlNorm, digitCode, toneBias, specialFlag)
// [25..27] aMisc    (curlAmount, twistAngle, auxParam)
export const INSTANCE_STRIDE = 28;

export const PART = {
  PETAL: 0,
  STAMEN: 1,
  POD: 2,
  STEM: 3,
  LEAF: 4,
  WATER: 5,
  AMBIENT: 6,
};

// specialFlag values for fine botanical shader shading
export const FLAG = {
  BODY: 0,
  VEIN: 1,
  MARGIN: 2,
  KEEL: 3,
  ANTHER: 4,
  SEED: 5,
  NODE: 6,
  SEPAL: 7,
  CAUSTIC: 8,
  POLLEN: 9,
  DEW: 10,
  MIST: 11,
};

class InstanceBuilder {
  constructor(initialCapacity = 160000) {
    this.cap = initialCapacity;
    this.data = new Float32Array(this.cap * INSTANCE_STRIDE);
    this.count = 0;
  }

  ensure(extra = 1) {
    if (this.count + extra <= this.cap) return;
    const nextCap = Math.max(this.cap * 2, this.count + extra + 1024);
    const next = new Float32Array(nextCap * INSTANCE_STRIDE);
    next.set(this.data.subarray(0, this.count * INSTANCE_STRIDE));
    this.data = next;
    this.cap = nextCap;
  }

  push(
    px, py, pz,
    nx, ny, nz,
    tx, ty, tz,
    partType, size, vCoord, uCoord,
    pivotX, pivotY, pivotZ, azimuth,
    digitSeed, openAngle, closedAngle, phase,
    whorlNorm, digitCode, toneBias, specialFlag,
    curlAmount, twistAngle, auxParam
  ) {
    this.ensure(1);
    let o = this.count * INSTANCE_STRIDE;
    const d = this.data;
    d[o++] = px; d[o++] = py; d[o++] = pz;
    d[o++] = nx; d[o++] = ny; d[o++] = nz;
    d[o++] = tx; d[o++] = ty; d[o++] = tz;
    d[o++] = partType; d[o++] = size; d[o++] = vCoord; d[o++] = uCoord;
    d[o++] = pivotX; d[o++] = pivotY; d[o++] = pivotZ; d[o++] = azimuth;
    d[o++] = digitSeed; d[o++] = openAngle; d[o++] = closedAngle; d[o++] = phase;
    d[o++] = whorlNorm; d[o++] = digitCode; d[o++] = toneBias; d[o++] = specialFlag;
    d[o++] = curlAmount; d[o++] = twistAngle; d[o++] = auxParam;
    this.count++;
  }

  trim() {
    return this.data.slice(0, this.count * INSTANCE_STRIDE);
  }
}

// Smooth organic stem spine (rises from submerged root base up to flower receptacle)
export function sampleMainStem(t) {
  // t = 0 (submerged y = -1.35) -> t = 1 (receptacle base y = 2.02)
  const y = lerp(-1.35, 2.02, t);
  const x = Math.sin(t * Math.PI * 1.15) * 0.11 - Math.sin(t * 2.2) * 0.03;
  const z = Math.cos(t * Math.PI * 0.95) * 0.06 - 0.04;
  return [x, y, z];
}

// Evaluate one petal surface in local hinge frame:
// x = tangential width (t), y = length upward (v), z = outward radial bulge/cup (r)
function evalPetalSurface(u, v, spec) {
  // u in [-1, 1], v in [0, 1]
  // Authentic Nelumbo nucifera obovate-elliptic silhouette with pointed acuminate tip
  const baseNeck = Math.pow(clamp(v, 0, 1), spec.basePow);
  const tipTaper = Math.pow(clamp(1 - v, 0, 1), spec.tipPow);
  const widthProfile = Math.sin(Math.PI * Math.pow(clamp(v, 0, 1), spec.bellyShift));
  const halfW = spec.maxWidth * (0.14 * (1 - v) + 0.96 * widthProfile) * (0.28 + 0.72 * Math.sqrt(baseNeck)) * Math.pow(tipTaper, 0.42);

  // Subtle natural asymmetry
  const asym = spec.asymmetry * Math.sin(v * Math.PI) * 0.05;
  const x = u * halfW + asym;
  const y = v * spec.length;

  // Longitudinal keel curve: bulges gently outward mid-body, cups delicately inward near tip
  const bellyBulge = Math.sin(Math.pow(clamp(v, 0, 1), 0.78) * Math.PI) * spec.bellyDepth;
  const tipHook = -Math.pow(clamp(v, 0, 1), 3.1) * spec.tipIncurve;
  // Transverse spoon cupping: center (u=0) bulges +z outward, side edges curl -z inward
  const edgeCup = -spec.cupDepth * (u * u) * Math.pow(Math.sin(Math.PI * v), 0.65);
  // Subtle crisp central keel ridge
  const keelRidge = spec.keel * Math.exp(-u * u * 16.0) * Math.sin(Math.PI * v);
  // Very faint organic margin wave
  const ruffle = spec.ruffle * Math.pow(Math.abs(u), 2.2) * Math.sin(v * Math.PI * 5.0 + spec.phase) * Math.sin(Math.PI * v);

  const z = bellyBulge + tipHook + edgeCup + keelRidge + ruffle;
  return [x, y, z, halfW];
}

function evalPetalFrame(u, v, spec) {
  const eps = 0.008;
  const p = evalPetalSurface(u, v, spec);
  const pu1 = evalPetalSurface(Math.min(1, u + eps), v, spec);
  const pu0 = evalPetalSurface(Math.max(-1, u - eps), v, spec);
  const pv1 = evalPetalSurface(u, Math.min(1, v + eps), spec);
  const pv0 = evalPetalSurface(u, Math.max(0, v - eps), spec);

  const dPdu = [pu1[0] - pu0[0], pu1[1] - pu0[1], pu1[2] - pu0[2]];
  const dPdv = [pv1[0] - pv0[0], pv1[1] - pv0[1], pv1[2] - pv0[2]];
  // Cross product (+x cross +y = +z outward from petal back face)
  const n = v3Norm(v3Cross(dPdu, dPdv));
  const t = v3Norm(dPdv); // Digits align cleanly flowing from base to tip along ribs!
  return { pos: p, normal: n, tangent: t, halfW: p[3] };
}

function buildLotusPetals(builder, heroBuilder, rng, flowerOrigin, stats) {
  // 5 authentic whorls (1 calyx sepal whorl + 4 petal whorls = 44 sculpted organs!)
  const whorls = [
    // Whorl 0: Calyx sepals (short, pointed, peel down wide beneath outer petals)
    {
      name: "sepals",
      count: 6,
      rPivot: 0.24,
      yOffset: -0.05,
      azOffset: 0.22,
      length: 0.88,
      maxWidth: 0.30,
      bellyDepth: 0.26,
      tipIncurve: 0.14,
      cupDepth: 0.14,
      keel: 0.055,
      ruffle: 0.015,
      basePow: 0.5,
      tipPow: 0.72,
      bellyShift: 0.74,
      closedAngle: 0.34, // ~19°
      openAngle: 2.02,   // ~116° (peeled gracefully downward!)
      curlAmount: 0.28,
      rows: 34,
      colsBase: 22,
      digitSize: 0.050,
      whorlNorm: 0.0,
      isSepal: true,
    },
    // Whorl 1: Outer guard petals (wide boat-shaped outer majesty)
    {
      name: "outer",
      count: 10,
      rPivot: 0.26,
      yOffset: 0.0,
      azOffset: 0.0,
      length: 1.98,
      maxWidth: 0.58,
      bellyDepth: 0.44,
      tipIncurve: 0.34,
      cupDepth: 0.26,
      keel: 0.055,
      ruffle: 0.028,
      basePow: 0.46,
      tipPow: 0.56,
      bellyShift: 0.78,
      closedAngle: 0.31,
      openAngle: 1.38,   // ~79°
      curlAmount: 0.42,
      rows: 60,
      colsBase: 36,
      digitSize: 0.050,
      whorlNorm: 0.25,
      isSepal: false,
    },
    // Whorl 2: Middle crown petals (lush, fuller, arched chalice)
    {
      name: "mid",
      count: 10,
      rPivot: 0.24,
      yOffset: 0.03,
      azOffset: Math.PI / 10, // perfectly staggered in gaps!
      length: 1.92,
      maxWidth: 0.55,
      bellyDepth: 0.41,
      tipIncurve: 0.40,
      cupDepth: 0.28,
      keel: 0.048,
      ruffle: 0.024,
      basePow: 0.48,
      tipPow: 0.52,
      bellyShift: 0.80,
      closedAngle: 0.24,
      openAngle: 1.04,   // ~60°
      curlAmount: 0.30,
      rows: 58,
      colsBase: 34,
      digitSize: 0.048,
      whorlNorm: 0.52,
      isSepal: false,
    },
    // Whorl 3: Inner sanctuary petals (upright cupped ivory-blush wall)
    {
      name: "inner",
      count: 10,
      rPivot: 0.22,
      yOffset: 0.06,
      azOffset: 0.14 + Math.PI / 20,
      length: 1.66,
      maxWidth: 0.45,
      bellyDepth: 0.34,
      tipIncurve: 0.42,
      cupDepth: 0.25,
      keel: 0.038,
      ruffle: 0.018,
      basePow: 0.52,
      tipPow: 0.48,
      bellyShift: 0.82,
      closedAngle: 0.16,
      openAngle: 0.68,   // ~39°
      curlAmount: 0.16,
      rows: 50,
      colsBase: 28,
      digitSize: 0.045,
      whorlNorm: 0.78,
      isSepal: false,
    },
    // Whorl 4: Heart petals (delicate pearl crown hugging golden stamens)
    {
      name: "heart",
      count: 8,
      rPivot: 0.20,
      yOffset: 0.08,
      azOffset: GOLDEN_ANGLE * 1.5,
      length: 1.30,
      maxWidth: 0.33,
      bellyDepth: 0.24,
      tipIncurve: 0.34,
      cupDepth: 0.18,
      keel: 0.025,
      ruffle: 0.010,
      basePow: 0.55,
      tipPow: 0.46,
      bellyShift: 0.85,
      closedAngle: 0.10,
      openAngle: 0.38,   // ~22°
      curlAmount: 0.06,
      rows: 40,
      colsBase: 22,
      digitSize: 0.042,
      whorlNorm: 1.0,
      isSepal: false,
    },
  ];

  let petalGlobalIdx = 0;
  for (const w of whorls) {
    for (let i = 0; i < w.count; i++) {
      const jitterAz = (rng() - 0.5) * 0.075;
      const azimuth = w.azOffset + (i / w.count) * TAU + jitterAz;
      const scaleVar = 0.94 + rng() * 0.12;
      const openAngle = w.openAngle + (rng() - 0.5) * 0.11;
      const closedAngle = w.closedAngle + (rng() - 0.5) * 0.04;
      const phase = rng() * TAU;
      const twist = (rng() - 0.5) * 0.07;

      const pivotX = flowerOrigin[0] + Math.cos(azimuth) * w.rPivot;
      const pivotY = flowerOrigin[1] + w.yOffset;
      const pivotZ = flowerOrigin[2] + Math.sin(azimuth) * w.rPivot;

      const spec = {
        length: w.length * scaleVar,
        maxWidth: w.maxWidth * (0.95 + rng() * 0.10),
        bellyDepth: w.bellyDepth * scaleVar,
        tipIncurve: w.tipIncurve * scaleVar,
        cupDepth: w.cupDepth,
        keel: w.keel,
        ruffle: w.ruffle,
        basePow: w.basePow,
        tipPow: w.tipPow,
        bellyShift: w.bellyShift,
        asymmetry: (rng() - 0.5) * 1.1,
        phase,
      };

      const startCount = builder.count;

      // Structured geodesic grid aligned with longitudinal veins + margin contour
      for (let r = 0; r < w.rows; r++) {
        const v = (r + 0.35) / w.rows;
        // Compute local petal half-width factor to keep spacing uniform (no clumping at tip/base!)
        const sample = evalPetalFrame(0, v, spec);
        const wFactor = clamp(sample.halfW / spec.maxWidth, 0.12, 1.0);
        const cols = Math.max(3, Math.round(w.colsBase * wFactor));

        for (let c = 0; c < cols; c++) {
          const u = cols === 1 ? 0 : (c / (cols - 1)) * 2 - 1;
          // Stagger alternate rows subtly like woven botanical cells
          const uStagger = (r % 2 === 1 && Math.abs(u) < 0.85) ? u + 0.42 / Math.max(2, cols) : u;
          const uClamped = clamp(uStagger, -1, 1);

          const fr = evalPetalFrame(uClamped, v, spec);
          const isEdge = c === 0 || c === cols - 1 || r === w.rows - 1;
          const isKeel = Math.abs(uClamped) < 0.08 && !isEdge;
          // Subtle longitudinal veins across the petal (every ~3rd column)
          const veinWave = Math.cos(uClamped * Math.PI * 5.0);
          const isVein = !isEdge && veinWave > 0.88;

          const flag = w.isSepal
            ? (isEdge ? FLAG.MARGIN : FLAG.SEPAL)
            : isEdge
              ? FLAG.MARGIN
              : isKeel
                ? FLAG.KEEL
                : isVein
                  ? FLAG.VEIN
                  : FLAG.BODY;

          const sizeMul = isEdge ? 1.10 : isKeel ? 1.06 : isVein ? 1.03 : 0.96;
          const size = w.digitSize * sizeMul * (0.90 + 0.22 * (1 - v * 0.25)) * (0.92 + rng() * 0.16);
          const digitCode = PI_STREAM[(petalGlobalIdx * 7 + r * 3 + c) % PI_STREAM.length];
          const toneBias = (rng() - 0.5) * 0.18 + (isVein ? 0.14 : 0) + (isKeel ? 0.16 : 0) + (isEdge ? 0.22 : 0);

          const args = [
            fr.pos[0], fr.pos[1], fr.pos[2],
            fr.normal[0], fr.normal[1], fr.normal[2],
            fr.tangent[0], fr.tangent[1], fr.tangent[2],
            PART.PETAL, size, v, uClamped,
            pivotX, pivotY, pivotZ, azimuth,
            rng(), openAngle, closedAngle, phase,
            w.whorlNorm, digitCode, toneBias, flag,
            w.curlAmount * (0.9 + rng() * 0.2), twist, petalGlobalIdx * 0.023,
          ];
          builder.push(...args);
          // Hero subset excludes every other interior row for silky fast reflection
          if (isEdge || isKeel || ((r + c) % 2 === 0)) {
            heroBuilder.push(...args);
          }
        }
      }

      // Dedicated crisp silhouette rim numerals on left/right edges so side views razor-cut beautifully!
      const rimSteps = Math.round(w.rows * 1.15);
      for (const side of [-1, 1]) {
        for (let r = 1; r < rimSteps; r++) {
          const v = r / rimSteps;
          const fr = evalPetalFrame(side, v, spec);
          const size = w.digitSize * 1.04 * (1 - 0.15 * v);
          const digitCode = PHI_STREAM[(petalGlobalIdx * 5 + r) % PHI_STREAM.length];
          const args = [
            fr.pos[0], fr.pos[1], fr.pos[2],
            fr.normal[0], fr.normal[1], fr.normal[2],
            fr.tangent[0], fr.tangent[1], fr.tangent[2],
            PART.PETAL, size, v, side,
            pivotX, pivotY, pivotZ, azimuth,
            rng(), openAngle, closedAngle, phase,
            w.whorlNorm, digitCode, 0.26, w.isSepal ? FLAG.SEPAL : FLAG.MARGIN,
            w.curlAmount, twist, petalGlobalIdx * 0.023,
          ];
          builder.push(...args);
          heroBuilder.push(...args);
        }
      }

      // Delicate dew pearls perched near select outer/mid petal tips
      if (!w.isSepal && w.whorlNorm <= 0.6 && rng() > 0.3) {
        const dewCount = 2 + Math.floor(rng() * 3);
        for (let k = 0; k < dewCount; k++) {
          const v = 0.72 + rng() * 0.26;
          const u = (rng() > 0.5 ? 1 : -1) * (0.65 + rng() * 0.32);
          const fr = evalPetalFrame(u, v, spec);
          stats.dewPoints.push({
            pos: fr.pos,
            normal: fr.normal,
            pivot: [pivotX, pivotY, pivotZ],
            azimuth,
            openAngle,
            closedAngle,
            whorlNorm: w.whorlNorm,
            curlAmount: w.curlAmount,
            twist,
            phase,
            v,
            u,
          });
        }
      }

      stats.petalDigits += builder.count - startCount;
      petalGlobalIdx++;
    }
  }
  stats.petalCount = petalGlobalIdx;
}

function buildSeedPodAndStamens(builder, heroBuilder, rng, flowerOrigin, stats) {
  const podStart = builder.count;
  const podBaseY = flowerOrigin[1] + 0.02;
  const podHeight = 0.50;
  const rBottom = 0.16;
  const rTop = 0.44;

  // Obconical receptacle outer wall (ribbed fluted inverted cone)
  const rings = 18;
  for (let r = 0; r < rings; r++) {
    const v = r / (rings - 1);
    const radius = lerp(rBottom, rTop, Math.pow(v, 0.85));
    const y = podBaseY + v * podHeight;
    const cols = Math.round(18 + v * 28);
    for (let c = 0; c < cols; c++) {
      const az = (c / cols) * TAU + (r % 2) * (Math.PI / cols);
      const flute = 1 + 0.045 * Math.sin(az * 14);
      const x = flowerOrigin[0] + Math.cos(az) * radius * flute;
      const z = flowerOrigin[2] + Math.sin(az) * radius * flute;
      const n = v3Norm([Math.cos(az) * 0.92, -0.38, Math.sin(az) * 0.92]);
      const t = [0, 1, 0];
      const digit = FIB_STREAM[(r * 7 + c) % FIB_STREAM.length];
      const args = [
        x, y, z, n[0], n[1], n[2], t[0], t[1], t[2],
        PART.POD, 0.044 + v * 0.009, v, c / cols,
        flowerOrigin[0], flowerOrigin[1], flowerOrigin[2], az,
        rng(), 0, 0, rng() * TAU,
        0.5, digit, (rng() - 0.5) * 0.15 + v * 0.12, FLAG.BODY,
        0, 0, 0,
      ];
      builder.push(...args);
      if ((r + c) % 2 === 0) heroBuilder.push(...args);
    }
  }

  // Flat-topped seed pod face with 19 recessed Fibonacci-packed carpels & glowing seed pearls
  const carpelCenters = [[0, 0]];
  // Ring 1: 6 carpels
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU + 0.2;
    carpelCenters.push([Math.cos(a) * 0.165, Math.sin(a) * 0.165]);
  }
  // Ring 2: 12 carpels
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * TAU + 0.08;
    carpelCenters.push([Math.cos(a) * 0.315, Math.sin(a) * 0.315]);
  }

  // Pod top spongy surface (Vogel/Fibonacci spiral digits!)
  const topDots = 1150;
  for (let i = 0; i < topDots; i++) {
    const frac = (i + 0.5) / topDots;
    const rad = Math.sqrt(frac) * (rTop - 0.01);
    const a = i * GOLDEN_ANGLE;
    const lx = Math.cos(a) * rad;
    const lz = Math.sin(a) * rad;

    // Check distance to nearest carpel cavity for sculpted dimple depression
    let minD = 999;
    for (const [cx, cz] of carpelCenters) {
      const d = Math.hypot(lx - cx, lz - cz);
      if (d < minD) minD = d;
    }
    const cavityR = 0.052;
    let dy = 0;
    let flag = FLAG.BODY;
    let toneBias = 0.06;
    if (minD < cavityR) {
      const depth = 1 - (minD / cavityR);
      dy = -depth * depth * 0.075;
      flag = minD < 0.025 ? FLAG.SEED : FLAG.VEIN;
      toneBias = minD < 0.025 ? 0.35 : -0.30;
    } else if (rad > rTop - 0.045) {
      dy = 0.018;
      flag = FLAG.MARGIN;
      toneBias = 0.22;
    }

    const args = [
      flowerOrigin[0] + lx, podBaseY + podHeight + dy, flowerOrigin[2] + lz,
      0, 1, 0, Math.cos(a + Math.PI * 0.5), 0, Math.sin(a + Math.PI * 0.5),
      PART.POD, minD < 0.025 ? 0.042 : 0.036, 1.0, rad / rTop,
      flowerOrigin[0], flowerOrigin[1], flowerOrigin[2], a,
      rng(), 0, 0, a,
      1.0, FIB_STREAM[i % FIB_STREAM.length], toneBias, flag,
      0, 0, i * 0.01,
    ];
    builder.push(...args);
    if (i % 3 === 0 || flag === FLAG.SEED) heroBuilder.push(...args);
  }

  // Distinct glowing seed pearl core inside each of the 19 chambers
  for (let i = 0; i < carpelCenters.length; i++) {
    const [cx, cz] = carpelCenters[i];
    const az = Math.atan2(cz, cx);
    // Tiny cluster of 4 nested digits forming each round seed tip
    for (let k = 0; k < 4; k++) {
      const rOff = k === 0 ? 0 : 0.016;
      const ka = (k / 3) * TAU;
      const args = [
        flowerOrigin[0] + cx + Math.cos(ka) * rOff,
        podBaseY + podHeight - 0.012 + (k === 0 ? 0.026 : 0.008),
        flowerOrigin[2] + cz + Math.sin(ka) * rOff,
        0, 1, 0, 1, 0, 0,
        PART.POD, k === 0 ? 0.056 : 0.040, 1.0, 0.0,
        flowerOrigin[0], flowerOrigin[1], flowerOrigin[2], az,
        rng(), 0, 0, i * 0.5 + k,
        1.0, FIB_STREAM[(i * 2 + k) % FIB_STREAM.length], 0.42, FLAG.SEED,
        0, 0, 0,
      ];
      builder.push(...args);
      heroBuilder.push(...args);
    }
  }
  stats.podDigits = builder.count - podStart;

  // Dense luminous ring of 216 arched golden stamen filaments + bright anthers!
  const stamStart = builder.count;
  const stamenRings = [
    { count: 44, rBase: 0.21, height: 0.62, leanOut: 0.14, openAdd: 0.22 },
    { count: 52, rBase: 0.24, height: 0.72, leanOut: 0.20, openAdd: 0.34 },
    { count: 58, rBase: 0.27, height: 0.78, leanOut: 0.26, openAdd: 0.46 },
    { count: 62, rBase: 0.30, height: 0.84, leanOut: 0.32, openAdd: 0.58 },
  ];

  let sIdx = 0;
  for (let ri = 0; ri < stamenRings.length; ri++) {
    const sr = stamenRings[ri];
    for (let i = 0; i < sr.count; i++) {
      const az = i * GOLDEN_ANGLE + ri * 0.47 + (rng() - 0.5) * 0.08;
      const h = sr.height * (0.88 + rng() * 0.24);
      const px = flowerOrigin[0] + Math.cos(az) * sr.rBase;
      const py = flowerOrigin[1] + 0.05 + ri * 0.015;
      const pz = flowerOrigin[2] + Math.sin(az) * sr.rBase;
      const openAngle = sr.openAdd + (rng() - 0.5) * 0.12;
      const closedAngle = 0.05 + ri * 0.03;
      const phase = rng() * TAU;

      // Filament digits arching gently upward & slightly outward
      const segs = 10;
      for (let s = 0; s < segs; s++) {
        const v = (s + 0.4) / segs;
        const arch = Math.pow(v, 1.8) * sr.leanOut;
        const y = v * h;
        const z = arch;
        const x = (rng() - 0.5) * 0.012;
        const isTip = s >= segs - 2;

        const args = [
          x, y, z,
          0, 0.3, 0.95, 0, 1, 0,
          PART.STAMEN, isTip ? 0.042 : 0.028, v, ri / 3,
          px, py, pz, az,
          rng(), openAngle, closedAngle, phase,
          0.72 + ri * 0.08, PHI_STREAM[(sIdx + s) % PHI_STREAM.length], (rng() - 0.5) * 0.15, isTip ? FLAG.ANTHER : FLAG.BODY,
          0.12, 0, sIdx * 0.01,
        ];
        builder.push(...args);
        if (s % 2 === 0 || isTip) heroBuilder.push(...args);
      }

      // Bright incandescent pollen anther cluster crowning each filament tip!
      for (let k = 0; k < 2; k++) {
        const args = [
          (k === 0 ? -0.012 : 0.012), h + 0.025 + k * 0.018, sr.leanOut + 0.018,
          0, 0.5, 0.86, 0, 1, 0,
          PART.STAMEN, 0.048, 1.0, ri / 3,
          px, py, pz, az,
          rng(), openAngle, closedAngle, phase,
          0.78 + ri * 0.07, FIB_STREAM[(sIdx * 3 + k) % FIB_STREAM.length], 0.35 + rng() * 0.25, FLAG.ANTHER,
          0.12, 0, 1.0,
        ];
        builder.push(...args);
        heroBuilder.push(...args);
      }

      sIdx++;
    }
  }
  stats.stamenCount = sIdx;
  stats.stamenDigits = builder.count - stamStart;
}

// Helper to draw a curved botanical stem/petiole cylinder purely from helical numeral streams
function addCurvedStem(builder, heroBuilder, rng, sampleFn, radiusFn, rows, strands, sizeBase, digitStream, includeNodes, stats) {
  const start = builder.count;
  for (let r = 0; r < rows; r++) {
    const t = r / (rows - 1);
    const p = sampleFn(t);
    const pNext = sampleFn(Math.min(1, t + 0.01));
    const pPrev = sampleFn(Math.max(0, t - 0.01));
    const tan = v3Norm([pNext[0] - pPrev[0], pNext[1] - pPrev[1], pNext[2] - pPrev[2]]);

    // Build stable frame perpendicular to stem tangent
    const ref = Math.abs(tan[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0];
    const side1 = v3Norm(v3Cross(tan, ref));
    const side2 = v3Norm(v3Cross(side1, tan));

    const isNode = includeNodes && (Math.abs(t - 0.28) < 0.018 || Math.abs(t - 0.56) < 0.018 || Math.abs(t - 0.80) < 0.018);
    const rad = radiusFn(t) * (isNode ? 1.19 : 1.0);
    const twist = t * TAU * 1.8;

    for (let s = 0; s < strands; s++) {
      const a = (s / strands) * TAU + twist;
      const nx = side1[0] * Math.cos(a) + side2[0] * Math.sin(a);
      const ny = side1[1] * Math.cos(a) + side2[1] * Math.sin(a);
      const nz = side1[2] * Math.cos(a) + side2[2] * Math.sin(a);

      const x = p[0] + nx * rad;
      const y = p[1] + ny * rad;
      const z = p[2] + nz * rad;

      const args = [
        x, y, z,
        nx, ny, nz,
        tan[0], tan[1], tan[2],
        PART.STEM, sizeBase * (isNode ? 1.18 : 1.0) * (0.9 + rng() * 0.18), t, s / strands,
        p[0], p[1], p[2], a,
        rng(), 0, 0, t * 4.0,
        0, digitStream[(r * 3 + s) % digitStream.length], (isNode ? 0.28 : (rng() - 0.5) * 0.14), isNode ? FLAG.NODE : FLAG.BODY,
        0, 0, t,
      ];
      builder.push(...args);
      if (p[1] > -0.05 && (r % 2 === 0 || isNode)) heroBuilder.push(...args);
    }
  }
  stats.stemDigits += builder.count - start;
}

function buildLotusPads(builder, heroBuilder, rng, stats) {
  // Asymmetric, artfully composed pond canopy!
  // Leaves are placed specifically so:
  // 1) Low opening camera near (+0.55, 0.34, 4.9) looks cleanly BETWEEN foreground pads
  //    and UNDER the veined glowing canopy of two elevated aerial pads framing left & right!
  // 2) Wide mirror reflection shot frames an organic natural lily cluster!
  const pads = [
    // Elevated aerial hero pad — left foreground canopy overhang!
    { cx: -2.05, cy: 1.18, cz: 1.55, radius: 1.38, tiltX: -0.22, tiltZ: 0.26, cup: 0.28, lobes: 11, ruffle: 0.095, density: 1.0, phase: 0.4, aerial: true },
    // Elevated aerial hero pad — right midground framing arch!
    { cx: 2.38, cy: 1.52, cz: -0.78, radius: 1.48, tiltX: 0.18, tiltZ: -0.28, cup: 0.30, lobes: 12, ruffle: 0.10, density: 1.0, phase: 1.7, aerial: true },
    // Elevated subtle juvenile pad — back left
    { cx: -1.75, cy: 0.86, cz: -2.15, radius: 1.15, tiltX: 0.24, tiltZ: 0.15, cup: 0.26, lobes: 9, ruffle: 0.08, density: 0.9, phase: 2.8, aerial: true },

    // Broad floating pond pads hugging waterline
    { cx: -2.15, cy: 0.16, cz: 0.15, radius: 1.62, tiltX: -0.04, tiltZ: 0.06, cup: 0.14, lobes: 13, ruffle: 0.075, density: 1.0, phase: 0.9, aerial: false },
    { cx: 2.18, cy: 0.14, cz: 1.42, radius: 1.52, tiltX: -0.05, tiltZ: -0.05, cup: 0.13, lobes: 12, ruffle: 0.070, density: 1.0, phase: 3.1, aerial: false },
    { cx: 0.85, cy: 0.11, cz: -2.75, radius: 1.72, tiltX: 0.04, tiltZ: -0.03, cup: 0.15, lobes: 14, ruffle: 0.078, density: 0.92, phase: 4.5, aerial: false },
    { cx: -3.55, cy: 0.12, cz: -1.45, radius: 1.38, tiltX: 0.02, tiltZ: 0.04, cup: 0.12, lobes: 10, ruffle: 0.065, density: 0.82, phase: 5.2, aerial: false },
    { cx: 3.85, cy: 0.12, cz: 0.28, radius: 1.46, tiltX: -0.03, tiltZ: -0.04, cup: 0.13, lobes: 11, ruffle: 0.068, density: 0.82, phase: 1.2, aerial: false },
    // Small low foreground-right skimmer leaf for rich low-angle parallax without hugging the lens!
    { cx: 2.28, cy: 0.10, cz: 2.82, radius: 0.94, tiltX: -0.04, tiltZ: -0.03, cup: 0.10, lobes: 9, ruffle: 0.058, density: 0.95, phase: 2.1, aerial: false },
  ];

  const veinCount = 22;

  for (let pi = 0; pi < pads.length; pi++) {
    const pad = pads[pi];
    const start = builder.count;

    // Rotation helper for tilted aerial leaves
    const cx = Math.cos(pad.tiltX), sx = Math.sin(pad.tiltX);
    const cz = Math.cos(pad.tiltZ), sz = Math.sin(pad.tiltZ);
    const rotateVec = (vx, vy, vz) => {
      // Rotate around X then Z
      const y1 = vy * cx - vz * sx;
      const z1 = vy * sx + vz * cx;
      const x2 = vx * cz - y1 * sz;
      const y2 = vx * sz + y1 * cz;
      return [x2, y2, z1];
    };

    const evalPad = (rNorm, theta) => {
      // Slight natural notch-less peltate Nelumbo waviness (true lotus pads are circular, NOT notched!)
      const edgeWarp = 1.0 + 0.055 * Math.sin(theta * 3.0 + pad.phase) + 0.035 * Math.cos(theta * 5.0 - pad.phase * 1.4);
      const r = rNorm * pad.radius * edgeWarp;
      // Funnel cup rising smoothly toward rim + sculptural wavy ruffle margin
      const cupY = Math.pow(rNorm, 1.55) * pad.cup;
      const ruffleY = Math.pow(rNorm, 2.3) * pad.ruffle * Math.sin(theta * pad.lobes + pad.phase);
      const lx = Math.cos(theta) * r;
      const lz = Math.sin(theta) * r;
      const ly = cupY + ruffleY;
      const wp = rotateVec(lx, ly, lz);
      return [pad.cx + wp[0], pad.cy + wp[1], pad.cz + wp[2]];
    };

    // Build petiole stem down from leaf center umbilicus into dark pond water
    const umbilicus = evalPad(0.0, 0.0);
    const rootX = pad.cx * 0.62 + (rng() - 0.5) * 0.4;
    const rootZ = pad.cz * 0.62 + (rng() - 0.5) * 0.4;
    addCurvedStem(
      builder, heroBuilder, rng,
      (t) => [
        lerp(rootX, umbilicus[0], t) + Math.sin(t * Math.PI) * 0.16 * (pi % 2 ? 1 : -1),
        lerp(-0.95, umbilicus[1] - 0.03, t),
        lerp(rootZ, umbilicus[2], t) + Math.sin(t * Math.PI) * 0.12,
      ],
      (t) => lerp(0.044, 0.034, t),
      pad.aerial ? 26 : 14,
      pad.aerial ? 8 : 6,
      0.044,
      PHI_STREAM,
      pad.aerial,
      stats
    );

    // 1. Concentric lush surface lamina rings
    const rings = Math.round((24 + pad.radius * 7) * pad.density);
    for (let r = 1; r <= rings; r++) {
      const rNorm = r / rings;
      const circ = TAU * rNorm * pad.radius;
      const cols = Math.max(12, Math.round(circ / (0.090 / Math.max(0.75, pad.density))));
      for (let c = 0; c < cols; c++) {
        const theta = (c / cols) * TAU + (r % 2) * (Math.PI / cols);
        const p = evalPad(rNorm, theta);
        // Estimate normal via finite differences
        const pr = evalPad(Math.min(1, rNorm + 0.025), theta);
        const pt = evalPad(rNorm, theta + 0.035);
        const n = v3Norm(v3Cross([pt[0] - p[0], pt[1] - p[1], pt[2] - p[2]], [pr[0] - p[0], pr[1] - p[1], pr[2] - p[2]]));
        const tDir = v3Norm([pr[0] - p[0], pr[1] - p[1], pr[2] - p[2]]);

        // Highlight radiating veins delicately on the surface too
        const veinAngle = ((theta + pad.phase) % (TAU / veinCount) + TAU / veinCount) % (TAU / veinCount);
        const veinDist = Math.abs(veinAngle - Math.PI / veinCount) / (Math.PI / veinCount);
        const isVein = veinDist > 0.87 && rNorm > 0.06;
        const isRim = r === rings;

        const args = [
          p[0], p[1], p[2],
          n[0], n[1], n[2],
          tDir[0], tDir[1], tDir[2],
          PART.LEAF, isRim ? 0.072 : isVein ? 0.062 : 0.066 * (0.85 + 0.3 * rNorm), rNorm, theta / TAU,
          pad.cx, pad.cy, pad.cz, theta,
          rng(), 0, 0, pad.phase,
          pad.aerial ? 1.0 : 0.0,
          PI_STREAM[(pi * 13 + r * 5 + c) % PI_STREAM.length],
          (rng() - 0.5) * 0.16 + (isVein ? 0.15 : 0) + (isRim ? 0.24 : 0),
          isRim ? FLAG.MARGIN : isVein ? FLAG.VEIN : FLAG.BODY,
          pad.ruffle, 0, pad.phase,
        ];
        builder.push(...args);
        if (pad.aerial && (isRim || isVein || (r + c) % 3 === 0)) {
          heroBuilder.push(...args);
        }
      }
    }

    // 2. Sculpted dichotomous glowing veins (cathedral ribs visible from underneath!)
    const veinSteps = 22;
    for (let v = 0; v < veinCount; v++) {
      const baseTheta = (v / veinCount) * TAU - pad.phase;
      for (let s = 1; s <= veinSteps; s++) {
        const rNorm = s / veinSteps;
        const p = evalPad(rNorm, baseTheta);
        const pr = evalPad(Math.min(1, rNorm + 0.03), baseTheta);
        const tDir = v3Norm([pr[0] - p[0], pr[1] - p[1], pr[2] - p[2]]);
        const n = rotateVec(0, 1, 0);
        // Push rib slightly proud beneath the pad so looking UP reveals dramatic architectural relief!
        const drop = (1 - rNorm) * 0.022;
        const args = [
          p[0], p[1] - drop, p[2],
          n[0], -n[1], n[2],
          tDir[0], tDir[1], tDir[2],
          PART.LEAF, lerp(0.056, 0.044, rNorm), rNorm, v / veinCount,
          pad.cx, pad.cy, pad.cz, baseTheta,
          rng(), 0, 0, pad.phase,
          pad.aerial ? 1.0 : 0.0,
          FIB_STREAM[(v * 3 + s) % FIB_STREAM.length],
          0.24,
          FLAG.VEIN,
          pad.ruffle, 0, pad.phase,
        ];
        builder.push(...args);
        if (pad.aerial && s % 2 === 0) heroBuilder.push(...args);

        // Dichotomous Y-fork splits near outer third of each vein (real lotus anatomy!)
        if (rNorm > 0.62) {
          const forkT = (rNorm - 0.62) / 0.38;
          for (const dir of [-1, 1]) {
            const ft = baseTheta + dir * forkT * (Math.PI / veinCount) * 0.56;
            const fp = evalPad(rNorm, ft);
            builder.push(
              fp[0], fp[1] - 0.01, fp[2],
              n[0], -n[1], n[2],
              tDir[0], tDir[1], tDir[2],
              PART.LEAF, 0.042, rNorm, v / veinCount,
              pad.cx, pad.cy, pad.cz, ft,
              rng(), 0, 0, pad.phase,
              pad.aerial ? 1.0 : 0.0,
              FIB_STREAM[(v * 5 + s) % FIB_STREAM.length],
              0.20,
              FLAG.VEIN,
              pad.ruffle, 0, pad.phase
            );
          }
        }
      }
    }

    // 3. Dew highlights dancing lightly along ruffled pad rims
    for (let k = 0; k < (pad.aerial ? 10 : 6); k++) {
      const th = rng() * TAU;
      const dp = evalPad(0.95 + rng() * 0.04, th);
      stats.leafDew.push([dp[0], dp[1] + 0.035, dp[2], pad.phase + k]);
    }

    stats.leafDigits += builder.count - start;
  }
  stats.leafCount = pads.length;
}

function buildWaterRipples(builder, rng, stats) {
  const start = builder.count;
  // Dense crisp concentric geodesic ripple rings around lotus center
  const ringCount = 66;
  for (let r = 1; r <= ringCount; r++) {
    const t = r / ringCount;
    // Non-linear radial spacing: tightly packed around the lotus, widening gracefully outward
    const radius = 0.24 + Math.pow(t, 1.45) * 14.0;
    const cols = Math.min(480, Math.max(28, Math.round(TAU * radius / (0.125 + t * 0.18))));
    for (let c = 0; c < cols; c++) {
      const a = (c / cols) * TAU + (r % 2) * (Math.PI / cols);
      const x = Math.cos(a) * radius;
      const z = Math.sin(a) * radius;
      const tangX = -Math.sin(a);
      const tangZ = Math.cos(a);
      const size = lerp(0.056, 0.145, Math.pow(t, 1.15));
      const digit = PI_STREAM[(r * 11 + c * 3) % PI_STREAM.length];
      builder.push(
        x, 0.0, z,
        0, 1, 0,
        tangX, 0, tangZ,
        PART.WATER, size, t, a / TAU,
        0, 0, 0, a,
        rng(), 0, 0, radius,
        0, digit, (rng() - 0.5) * 0.14, FLAG.BODY,
        0, 0, radius
      );
    }
  }
  stats.waterDigits = builder.count - start;
}

function buildAmbientParticles(ambientBuilder, rng, flowerOrigin, stats) {
  // 1. Delicate golden pollen motes haloing right around the stamen heart
  const pollenCount = 520;
  for (let i = 0; i < pollenCount; i++) {
    const r = 0.16 + Math.pow(rng(), 0.92) * 1.95;
    const a = rng() * TAU;
    const y = flowerOrigin[1] + 0.12 + rng() * 2.15;
    const x = flowerOrigin[0] + Math.cos(a) * r;
    const z = flowerOrigin[2] + Math.sin(a) * r;
    ambientBuilder.push(
      x, y, z,
      0, 0, 1, 0, 1, 0,
      PART.AMBIENT, 0.019 + rng() * 0.022, rng(), r / 2.2,
      flowerOrigin[0], flowerOrigin[1], flowerOrigin[2], a,
      rng(), 0, 0, rng() * TAU,
      0, FIB_STREAM[i % FIB_STREAM.length], rng() * 0.25, FLAG.POLLEN,
      0, 0, 0.28 + rng() * 0.72
    );
  }

  // 2. Crisp dew sparkles perched on petal tips
  for (let i = 0; i < stats.dewPoints.length; i++) {
    const dp = stats.dewPoints[i];
    ambientBuilder.push(
      dp.pos[0], dp.pos[1], dp.pos[2],
      dp.normal[0], dp.normal[1], dp.normal[2], 0, 1, 0,
      PART.AMBIENT, 0.068 + rng() * 0.028, dp.v, dp.u,
      dp.pivot[0], dp.pivot[1], dp.pivot[2], dp.azimuth,
      rng(), dp.openAngle, dp.closedAngle, dp.phase,
      dp.whorlNorm, PHI_STREAM[i % PHI_STREAM.length], 0.4, FLAG.DEW,
      dp.curlAmount, dp.twist, 1.0
    );
  }

  // 3. Leaf rim dew sparkles
  for (let i = 0; i < stats.leafDew.length; i++) {
    const [x, y, z, ph] = stats.leafDew[i];
    ambientBuilder.push(
      x, y, z,
      0, 1, 0, 0, 1, 0,
      PART.AMBIENT, 0.072 + rng() * 0.026, 0.5, 0.5,
      x, y, z, 0,
      rng(), 0, 0, ph,
      0, PI_STREAM[i % PI_STREAM.length], 0.3, FLAG.MIST,
      0, 0, 0.65
    );
  }

  // 4. Subtle submerged depth caustics shimmering deep below the water surface
  const causticCount = 420;
  for (let i = 0; i < causticCount; i++) {
    const r = 0.4 + Math.sqrt(rng()) * 7.8;
    const a = rng() * TAU;
    const y = -0.18 - rng() * 1.85;
    ambientBuilder.push(
      Math.cos(a) * r, y, Math.sin(a) * r,
      0, 1, 0, 1, 0, 0,
      PART.AMBIENT, 0.028 + rng() * 0.036, rng(), r / 7.8,
      0, 0, 0, a,
      rng(), 0, 0, rng() * TAU,
      0, PI_STREAM[i % PI_STREAM.length], rng() * 0.16, FLAG.CAUSTIC,
      0, 0, 0.35 + rng() * 0.55
    );
  }

  // 5. Whisper-subtle distant atmospheric depth dust (keeps velvet sky serene!)
  const mistCount = 340;
  for (let i = 0; i < mistCount; i++) {
    const r = 6.2 + rng() * 12.5;
    const a = rng() * TAU;
    const y = 0.55 + rng() * 6.8;
    ambientBuilder.push(
      Math.cos(a) * r, y, Math.sin(a) * r,
      0, 0, 1, 0, 1, 0,
      PART.AMBIENT, 0.026 + rng() * 0.034, rng(), 1.0,
      0, 0, 0, a,
      rng(), 0, 0, rng() * TAU,
      0, Math.floor(rng() * 10), rng() * 0.14, FLAG.MIST,
      0, 0, 0.15 + rng() * 0.25
    );
  }

  stats.ambientDigits = ambientBuilder.count;
}

export function buildLotusSceneData() {
  const rng = mulberry32(20261219);
  const builder = new InstanceBuilder(155000);
  const heroBuilder = new InstanceBuilder(65000); // Optimized subset for crisp water mirror reflection!
  const ambientBuilder = new InstanceBuilder(4200);

  const flowerOrigin = sampleMainStem(1.0); // ~ [0.02, 2.02, -0.05]

  const stats = {
    petalCount: 0,
    petalDigits: 0,
    stamenCount: 0,
    stamenDigits: 0,
    podDigits: 0,
    stemDigits: 0,
    leafCount: 0,
    leafDigits: 0,
    waterDigits: 0,
    ambientDigits: 0,
    dewPoints: [],
    leafDew: [],
  };

  // 1. Main central lotus stem (from submerged depths through canopy up to receptacle)
  addCurvedStem(
    builder, heroBuilder, rng,
    sampleMainStem,
    (t) => lerp(0.088, 0.068, t) + Math.sin(t * Math.PI * 3) * 0.004,
    78,
    14,
    0.054,
    FIB_STREAM,
    true,
    stats
  );

  // Subtle submerged root tendrils fanning out deep below water
  for (let i = 0; i < 4; i++) {
    const ra = (i / 4) * TAU + 0.55;
    addCurvedStem(
      builder, heroBuilder, rng,
      (t) => [
        sampleMainStem(0.24)[0] + Math.cos(ra) * Math.pow(t, 1.1) * 1.45,
        lerp(-0.48, -1.65, t),
        sampleMainStem(0.24)[2] + Math.sin(ra) * Math.pow(t, 1.1) * 1.45,
      ],
      (t) => lerp(0.036, 0.015, t),
      18,
      6,
      0.038,
      PI_STREAM,
      false,
      stats
    );
  }

  // 2. Sculpted lotus pads & aerial leaves
  buildLotusPads(builder, heroBuilder, rng, stats);

  // 3. Seed pod & dense Fibonacci stamen crown
  buildSeedPodAndStamens(builder, heroBuilder, rng, flowerOrigin, stats);

  // 4. 44 layered petals & calyx sepals
  buildLotusPetals(builder, heroBuilder, rng, flowerOrigin, stats);

  // 5. Concentric water surface & ripples
  buildWaterRipples(builder, rng, stats);

  // 6. Luminous additive ambient particles (pollen, dew, caustics, depth mist)
  buildAmbientParticles(ambientBuilder, rng, flowerOrigin, stats);

  const mainData = builder.trim();
  const reflectData = heroBuilder.trim();
  const ambientData = ambientBuilder.trim();

  return {
    mainData,
    mainCount: builder.count,
    reflectData,
    reflectCount: heroBuilder.count,
    ambientData,
    ambientCount: ambientBuilder.count,
    flowerOrigin,
    stats: {
      ...stats,
      dewPoints: stats.dewPoints.length,
      leafDew: stats.leafDew.length,
      totalUnique: builder.count + ambientBuilder.count,
      totalRenderedPerFrame: builder.count + reflectBuilderSafe(heroBuilder.count) + ambientBuilder.count,
    },
  };
}

function reflectBuilderSafe(n) {
  return n;
}
