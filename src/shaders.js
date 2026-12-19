// Pure GPU-procedural GLSL ES 3.00 shaders for Nelumbo (Heaven Edition).
// Generates 2.26M unique + 220k reflected (~2.48M rendered) 3D digits via gl_VertexID.
// Monochromatic sacred lotus palette (deep velvet mulberry-rose -> sakura -> celestial pearl-ivory).
// Seamless optical crossfade: silky solid lotus from afar -> razor-sharp SDF digits 0–9 when zoomed in.

const GLSL_COMMON = `
const float PI = 3.14159265359;
const float TAU = 6.28318530718;
const float GOLDEN_ANGLE = 2.39996322973;

float hash11(float p) {
  p = fract(p * 0.1031);
  p *= p + 33.33;
  p *= p + p;
  return fract(p);
}

vec2 hash21(float p) {
  vec3 p3 = fract(vec3(p) * vec3(0.1031, 0.1030, 0.0973));
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.xx + p3.yz) * p3.zy);
}

// Perceptually crafted single-hue sacred lotus rose ramp (LINEAR light, ZERO green/gold/blue/red!)
vec3 lotusRamp(float t) {
  float x = clamp(t, 0.0, 1.0);
  vec3 c0 = vec3(0.018, 0.0028, 0.0085); // deep velvet wine-mulberry shadow
  vec3 c1 = vec3(0.088, 0.014, 0.036);   // dark lotus rosewood
  vec3 c2 = vec3(0.285, 0.056, 0.125);   // antique dusty mulberry-rose
  vec3 c3 = vec3(0.605, 0.178, 0.312);   // rich sakura lotus pink
  vec3 c4 = vec3(0.865, 0.425, 0.568);   // luminous sacred blush
  vec3 c5 = vec3(0.985, 0.725, 0.805);   // ethereal rose-quartz
  vec3 c6 = vec3(1.18, 0.98, 1.04);      // celestial heaven pearl-ivory (HDR)

  if (x < 0.18) return mix(c0, c1, x / 0.18);
  if (x < 0.36) return mix(c1, c2, (x - 0.18) / 0.18);
  if (x < 0.56) return mix(c2, c3, (x - 0.36) / 0.20);
  if (x < 0.74) return mix(c3, c4, (x - 0.56) / 0.18);
  if (x < 0.89) return mix(c4, c5, (x - 0.74) / 0.15);
  return mix(c5, c6, (x - 0.89) / 0.11);
}

vec3 stemSway(float y, float t, float motion) {
  float h = clamp((y + 0.15) / 2.95, 0.0, 1.35);
  float s = h * h;
  return vec3(
    sin(t * 0.46) * 0.075 * s + sin(t * 0.92 + y * 0.6) * 0.018 * s,
    0.0,
    cos(t * 0.34) * 0.052 * s
  ) * motion;
}

vec3 mainStemSpine(float t) {
  float y = mix(-2.2, 2.75, t);
  float x = sin(t * PI * 1.12) * 0.14 - sin(t * 2.1) * 0.04;
  float z = cos(t * PI * 0.92) * 0.08 - 0.05;
  return vec3(x, y, z);
}

// Compute smooth digit cycling across Pi/Phi/Fibonacci harmonic waves
float pickDigit(float seed, float vCoord, float time, float motion) {
  float base = floor(fract(seed * 73.173) * 10.0);
  float wave = floor(time * 0.45 * motion + seed * 17.0 - vCoord * 4.0);
  float flip = step(0.86, fract(sin(seed * 127.1 + floor(time * 0.35 * motion)) * 43758.5453));
  return mod(base + wave * flip, 10.0);
}
`;

export const BACKDROP_VERT = `#version 300 es
precision highp float;
const vec2 POS[3] = vec2[3](vec2(-1.0, -1.0), vec2(3.0, -1.0), vec2(-1.0, 3.0));
out vec2 vUv;
void main() {
  vec2 p = POS[gl_VertexID];
  vUv = p * 0.5 + 0.5;
  gl_Position = vec4(p, 0.9999, 1.0);
}
`;

export const BACKDROP_FRAG = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 outColor;

uniform float uTime;
uniform float uBloom;
uniform float uElevation;

float hash21f(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

void main() {
  vec2 uv = vUv;
  float drift = sin(uTime * 0.07) * 0.028;

  // Heavenly James Turrell rose-quartz sanctuary (single monochromatic hue family!)
  vec3 nadir = vec3(0.015, 0.0024, 0.0072);      // deep wine-rose pond abyss
  vec3 horizon = vec3(0.115, 0.026, 0.056);      // velvety dusty rose horizon
  vec3 midCloud = vec3(0.320, 0.098, 0.175);     // warm luminous rose mist
  vec3 heavenHalo = vec3(0.760, 0.425, 0.540);   // soft celestial pink light halo
  vec3 zenithGlow = vec3(0.960, 0.785, 0.855);   // pure heavenly rose-ivory rays

  float hBand = exp(-pow((uv.y - (0.42 + uElevation * 0.10)) * 2.15, 2.0));
  vec2 haloCenter = vec2(0.50 + drift, 0.66 - uElevation * 0.08);
  float haloDist = length((uv - haloCenter) * vec2(0.92, 1.15));
  float halo = exp(-haloDist * haloDist * 3.1);
  float innerGlow = exp(-haloDist * haloDist * 11.0) * (0.45 + 0.55 * uBloom);

  // Ethereal soft celestial sunbeams radiating delicately from above
  vec2 rayVec = uv - vec2(0.50 + drift * 0.6, 1.18);
  float ang = atan(rayVec.x, -rayVec.y);
  float rays = pow(max(0.0, 0.5 + 0.5 * cos(ang * 7.0 + uTime * 0.08)), 4.0) * smoothstep(0.0, 1.0, uv.y) * exp(-abs(rayVec.x) * 1.4);
  float rays2 = pow(max(0.0, 0.5 + 0.5 * cos(ang * 13.0 - uTime * 0.05 + 1.2)), 5.0) * smoothstep(0.1, 1.0, uv.y);

  vec3 col = mix(nadir, horizon, smoothstep(0.0, 0.52, uv.y));
  col = mix(col, midCloud, hBand * 0.62 + smoothstep(0.45, 1.0, uv.y) * 0.55);
  col += heavenHalo * halo * 0.42;
  col += zenithGlow * innerGlow * 0.34;
  col += zenithGlow * (rays * 0.16 + rays2 * 0.08);

  // Subtle soft vignette in deep wine-mulberry keeps center radiant
  float vig = smoothstep(1.15, 0.32, length((uv - 0.5) * vec2(1.05, 1.0)));
  col *= mix(0.62, 1.0, vig);

  // Clean anti-banding dither
  col += (hash21f(gl_FragCoord.xy + fract(uTime * 0.01)) - 0.5) * 0.0022;
  outColor = vec4(col, 1.0);
}
`;

// -----------------------------------------------------------------------------
// PASS 1: 1,120,000 petal & sepal digits (64 petals × 17,500 across 6 series!)
// -----------------------------------------------------------------------------
export const PETALS_VERT = `#version 300 es
precision highp float;
${GLSL_COMMON}

uniform mat4 uViewProj;
uniform vec3 uCamPos;
uniform float uTime;
uniform float uMotion;
uniform float uBloom;
uniform float uPxFactor;     // height / (2 * tan(fov/2))
uniform float uIsReflection; // 0 = hero, 1 = mirrored pond reflection subset
uniform float uFocusDist;

out float vDigit;
out float vShade;
out float vPointPx;
out float vAlpha;
out float vCamDist;
out float vEmission;

vec3 petalSurf(float u, float v, float maxLen, float maxW, float belly, float incurve, float cup, float keel, float phase, float asym) {
  float baseNeck = pow(clamp(v, 0.0001, 1.0), 0.48);
  float tipTaper = pow(clamp(1.0 - v, 0.0001, 1.0), 0.52);
  float wProf = sin(PI * pow(clamp(v, 0.0001, 1.0), 0.78));
  float halfW = maxW * (0.14 * (1.0 - v) + 0.96 * wProf) * (0.26 + 0.74 * sqrt(baseNeck)) * pow(tipTaper, 0.40);
  float x = u * halfW + asym * sin(v * PI) * 0.07;
  float y = v * maxLen;
  float z = sin(pow(clamp(v, 0.0001, 1.0), 0.78) * PI) * belly
          - pow(clamp(v, 0.0001, 1.0), 3.0) * incurve
          - cup * (u * u) * pow(max(0.0, sin(PI * v)), 0.62)
          + keel * exp(-u * u * 16.0) * sin(PI * v)
          + 0.025 * pow(abs(u), 2.1) * sin(v * PI * 5.0 + phase) * sin(PI * v);
  return vec3(x, y, z);
}

void main() {
  int perPetal = uIsReflection > 0.5 ? 3000 : 17500;
  int petalId = gl_VertexID / perPetal;
  int rawLocal = gl_VertexID - petalId * perPetal;
  // In reflection mode, stride evenly across full petal domain
  int localId = uIsReflection > 0.5 ? min(rawLocal * 6, 17499) : rawLocal;

  // Map petalId (0..63) into 6 lush concentric botanical whorls!
  int whorl = 0;
  int idxInWhorl = petalId;
  int wCount = 8;
  float rPivot = 0.34, yOff = -0.09, azOff = 0.25;
  float maxLen = 1.38, maxW = 0.44, belly = 0.36, incurve = 0.18, cup = 0.18, keel = 0.065;
  float closedAng = 0.38, openAng = 2.12, curlAmt = 0.30, whorlNorm = 0.0;
  float isSepal = 1.0;

  if (petalId < 8) {
    // Series 0: 8 Calyx sepals cradling beneath
    whorl = 0; idxInWhorl = petalId; wCount = 8;
  } else if (petalId < 20) {
    // Series 1: 12 Outer majestic petals
    whorl = 1; idxInWhorl = petalId - 8; wCount = 12;
    rPivot = 0.37; yOff = -0.02; azOff = 0.0;
    maxLen = 3.18; maxW = 0.92; belly = 0.68; incurve = 0.50; cup = 0.36; keel = 0.072;
    closedAng = 0.33; openAng = 1.46; curlAmt = 0.44; whorlNorm = 0.20; isSepal = 0.0;
  } else if (petalId < 32) {
    // Series 2: 12 Lower-mid sweeping bowl
    whorl = 2; idxInWhorl = petalId - 20; wCount = 12;
    rPivot = 0.34; yOff = 0.03; azOff = PI / 12.0;
    maxLen = 2.98; maxW = 0.86; belly = 0.64; incurve = 0.58; cup = 0.40; keel = 0.064;
    closedAng = 0.27; openAng = 1.18; curlAmt = 0.34; whorlNorm = 0.40; isSepal = 0.0;
  } else if (petalId < 44) {
    // Series 3: 12 Upper-mid arched crown
    whorl = 3; idxInWhorl = petalId - 32; wCount = 12;
    rPivot = 0.31; yOff = 0.08; azOff = 0.14;
    maxLen = 2.66; maxW = 0.74; belly = 0.56; incurve = 0.60; cup = 0.36; keel = 0.055;
    closedAng = 0.21; openAng = 0.88; curlAmt = 0.24; whorlNorm = 0.62; isSepal = 0.0;
  } else if (petalId < 54) {
    // Series 4: 10 Inner sanctuary chalice
    whorl = 4; idxInWhorl = petalId - 44; wCount = 10;
    rPivot = 0.28; yOff = 0.12; azOff = 0.32;
    maxLen = 2.22; maxW = 0.58; belly = 0.46; incurve = 0.56; cup = 0.30; keel = 0.044;
    closedAng = 0.15; openAng = 0.59; curlAmt = 0.14; whorlNorm = 0.82; isSepal = 0.0;
  } else {
    // Series 5: 10 Heart crown hugging stamens
    whorl = 5; idxInWhorl = petalId - 54; wCount = 10;
    rPivot = 0.24; yOff = 0.16; azOff = 0.58;
    maxLen = 1.72; maxW = 0.44; belly = 0.34; incurve = 0.46; cup = 0.22; keel = 0.032;
    closedAng = 0.09; openAng = 0.34; curlAmt = 0.06; whorlNorm = 1.0; isSepal = 0.0;
  }

  float pSeed = float(petalId) * 0.6180339887 + 1.37;
  vec2 pr = hash21(pSeed * 13.7);
  vec2 pr2 = hash21(pSeed * 29.3);

  float azimuth = azOff + (float(idxInWhorl) / float(wCount)) * TAU + (pr.x - 0.5) * 0.07;
  float lenScale = 0.93 + pr.y * 0.14;
  maxLen *= lenScale;
  maxW *= (0.94 + pr2.x * 0.12);
  openAng += (pr2.y - 0.5) * 0.12;
  closedAng += (pr.x - 0.5) * 0.04;
  float phase = pr.y * TAU;
  float asym = (pr2.x - 0.5) * 1.1;
  float twist = (pr2.y - 0.5) * 0.06;

  // Low-discrepancy R2 quasi-random distribution: zero grid striping, pure velvety silk!
  float fid = float(localId);
  float u, v;
  float featureBoost = 0.0;
  float isEdge = 0.0;

  if (localId < 15400) {
    // 88%: velvet lamina body (uniform area-aware sampling!)
    float a = fract(fid * 0.7548776662466927 + pr.x);
    float b = fract(fid * 0.5698402909980532 + pr.y);
    u = a * 2.0 - 1.0;
    // Slight weighting toward center-mid & crisp top tip
    v = clamp(mix(b, sin(b * PI * 0.5), 0.18), 0.008, 0.996);
  } else if (localId < 16600) {
    // 7%: razor-sharp outer contour rim
    float side = (localId & 1) == 0 ? -1.0 : 1.0;
    float tEdge = float(localId - 15400) / 1200.0;
    u = side * (0.985 + 0.015 * hash11(fid * 0.13 + pSeed));
    v = clamp(tEdge, 0.01, 0.998);
    isEdge = 1.0;
    featureBoost = 0.14;
  } else {
    // 5%: luminous keel & 8 radiating longitudinal silk veins
    int rib = (localId - 16600) % 9;
    float tRib = float((localId - 16600) / 9) / 100.0;
    u = (float(rib) / 4.0 - 1.0) * 0.88;
    v = clamp(tRib + (hash11(fid * 0.27) - 0.5) * 0.01, 0.01, 0.995);
    featureBoost = rib == 4 ? 0.10 : 0.06;
  }

  float dSeed = hash11(fid * 0.0173 + pSeed * 7.11);
  // Subtle micro-depth fluff along petal cross-section creates heavenly volumetric shimmer when zoomed in!
  vec3 lp = petalSurf(u, v, maxLen, maxW, belly, incurve, cup, keel, phase, asym);
  vec3 pu = petalSurf(clamp(u + 0.012, -1.0, 1.0), v, maxLen, maxW, belly, incurve, cup, keel, phase, asym)
          - petalSurf(clamp(u - 0.012, -1.0, 1.0), v, maxLen, maxW, belly, incurve, cup, keel, phase, asym);
  vec3 pv = petalSurf(u, clamp(v + 0.012, 0.0, 1.0), maxLen, maxW, belly, incurve, cup, keel, phase, asym)
          - petalSurf(u, clamp(v - 0.012, 0.0, 1.0), maxLen, maxW, belly, incurve, cup, keel, phase, asym);
  vec3 ln = normalize(cross(pu, pv));
  lp += ln * (dSeed - 0.5) * 0.008;

  // Staggered golden-angle GPU bloom wave!
  float delay = whorlNorm * 0.48 + (sin(azimuth * 2.0 + phase) * 0.03 + 0.03);
  float raw = clamp((uBloom - delay * 0.62) / max(0.2, 1.0 - delay * 0.62), 0.0, 1.0);
  float localBloom = mix(raw * raw * (3.0 - 2.0 * raw), 1.0 - pow(1.0 - raw, 3.0), 0.45);
  float breath = (sin(uTime * 0.72 + phase + azimuth * 1.4) * 0.022 + sin(uTime * 1.35 + v * 2.2 + phase) * 0.010) * uMotion * (0.35 + 0.65 * localBloom);
  float reflex = curlAmt * localBloom * pow(max(v, 0.0), 2.3);
  float theta = mix(closedAng, openAng, localBloom) + breath + reflex;
  lp.z += curlAmt * 0.24 * localBloom * pow(max(v, 0.0), 2.6);

  float ct = cos(theta), st = sin(theta);
  vec3 rp = vec3(lp.x, lp.y * ct - lp.z * st, lp.y * st + lp.z * ct);
  vec3 rn = vec3(ln.x, ln.y * ct - ln.z * st, ln.y * st + ln.z * ct);

  float cw = cos(twist), sw = sin(twist);
  rp = vec3(rp.x * cw - rp.z * sw, rp.y, rp.x * sw + rp.z * cw);
  rn = vec3(rn.x * cw - rn.z * sw, rn.y, rn.x * sw + rn.z * cw);

  float ca = cos(azimuth), sa = sin(azimuth);
  vec3 R = vec3(ca, 0.0, sa);
  vec3 T = vec3(-sa, 0.0, ca);

  vec3 flowerOrigin = mainStemSpine(1.0);
  vec3 pivot = flowerOrigin + R * rPivot + vec3(0.0, yOff, 0.0);
  vec3 worldPos = pivot + T * rp.x + vec3(0.0, rp.y, 0.0) + R * rp.z + stemSway(pivot.y + rp.y, uTime, uMotion);
  vec3 worldN = normalize(T * rn.x + vec3(0.0, rn.y, 0.0) + R * rn.z);

  if (uIsReflection > 0.5) {
    float dr = length(worldPos.xz);
    float rip = sin(dr * 3.8 - uTime * 1.55 * uMotion) * 0.048 + cos(worldPos.z * 5.2 + uTime * 1.2 * uMotion) * 0.024;
    worldPos.x += rip * 0.85;
    worldPos.z += rip * 0.65;
    worldPos.y = -worldPos.y * 0.94 - 0.02;
    worldN.y = -worldN.y;
  }

  vec3 V = normalize(uCamPos - worldPos);
  vec3 N = dot(worldN, V) < 0.0 ? -worldN : worldN;
  float camDist = length(uCamPos - worldPos);

  // Cinematic heaven lighting: soft zenith key + backlit rose subsurface translucency + deep base occlusion
  vec3 Lkey = normalize(vec3(0.32, 0.86, 0.38));
  float wrap = clamp((dot(N, Lkey) + 0.45) / 1.45, 0.0, 1.0);
  float sss = pow(clamp(dot(V, -Lkey) * 0.5 + 0.5, 0.0, 1.0), 2.2) * (0.35 + 0.65 * v);
  float fresnel = pow(1.0 - max(dot(N, V), 0.0), 2.5);
  float aoBase = smoothstep(0.0, 0.42, v);

  // SINGLE MONOCHROMATIC SACRED LOTUS RAMP — deep wine shadows to pearl heaven crests!
  float shadeT = mix(
    0.18 + v * 0.66 + whorlNorm * 0.16,  // petals: rich mulberry base -> luminous pearl-blush tip!
    0.08 + v * 0.34,                     // sepals: deeper velvety rosewood-mulberry framing the flower
    isSepal
  );
  // Subtle rich variation across individual digits when zoomed in!
  shadeT = shadeT * (0.58 + 0.44 * wrap)
         + sss * 0.17
         + fresnel * 0.18
         + featureBoost
         + (dSeed - 0.5) * 0.14;
  shadeT *= (0.48 + 0.52 * aoBase);

  // Inner heart catches radiant pearl glow as the bloom opens
  float heartBounce = whorlNorm * (1.0 - smoothstep(0.0, 0.48, v)) * 0.28 * localBloom;
  shadeT = clamp(shadeT + heartBounce, 0.02, 1.0);

  if (uIsReflection > 0.5) {
    float depthFade = exp(-abs(worldPos.y) * 0.30);
    float radFade = exp(-length(worldPos.xz) * 0.07);
    shadeT *= (0.28 + 0.46 * depthFade * radFade);
  }

  // World digit size tuned so WIDE = smooth velvet silk dots (2–3px),
  // ZOOM = tightens subtly so individual shaded digits 0–9 separate crisply with airy beauty!
  float rawDist = length(uCamPos - worldPos);
  float closeTighten = mix(0.56, 1.0, smoothstep(0.6, 3.2, rawDist));
  float worldSize = (0.024 + isEdge * 0.004 + (dSeed - 0.5) * 0.006) * closeTighten;
  if (uIsReflection > 0.5) worldSize *= 1.45;
  float rawPx = worldSize * uPxFactor / max(0.25, camDist);
  float coc = clamp(abs(camDist - uFocusDist) / 14.0, 0.0, 1.0);
  float ptPx = clamp(rawPx * (1.0 + coc * 0.10), 1.4, 34.0);

  vDigit = pickDigit(dSeed, v, uTime, uMotion);
  vShade = shadeT;
  vPointPx = ptPx;
  vAlpha = uIsReflection > 0.5 ? 0.58 : 0.96;
  vCamDist = camDist;
  vEmission = (isEdge * 0.16 + smoothstep(0.86, 1.0, shadeT) * 0.26) * (1.0 - uIsReflection * 0.85);

  gl_PointSize = ptPx;
  gl_Position = uViewProj * vec4(worldPos, 1.0);
}
`;

// -----------------------------------------------------------------------------
// PASS 2: 180,000 stamen filaments, luminous pearl anthers & 27-carpel seed pod
// -----------------------------------------------------------------------------
export const CORE_VERT = `#version 300 es
precision highp float;
${GLSL_COMMON}

uniform mat4 uViewProj;
uniform vec3 uCamPos;
uniform float uTime;
uniform float uMotion;
uniform float uBloom;
uniform float uPxFactor;
uniform float uIsReflection;

out float vDigit;
out float vShade;
out float vPointPx;
out float vAlpha;
out float vCamDist;
out float vEmission;

void main() {
  int id = gl_VertexID;
  vec3 flowerOrigin = mainStemSpine(1.0);
  vec3 worldPos;
  float shadeT = 0.85;
  float worldSize = 0.020;
  float emission = 0.22;
  float dSeed = hash11(float(id) * 0.0317 + 4.1);
  float v = 0.5;

  if (id < 130000) {
    // 360 delicate arched stamen filaments across 5 golden-angle rings!
    int fId = min(id / 361, 359);
    int sId = id - fId * 361;
    v = float(sId) / 360.0;
    int ring = fId / 72;
    float rf = float(ring) / 4.0;
    float az = float(fId) * GOLDEN_ANGLE + rf * 0.45;
    float rBase = 0.30 + rf * 0.20;
    float hMax = (0.95 + rf * 0.36) * (0.9 + 0.2 * hash11(float(fId) * 1.7));
    float leanOut = 0.16 + rf * 0.26;
    float openAng = 0.18 + rf * 0.44 + (hash11(float(fId) * 3.1) - 0.5) * 0.10;
    float closedAng = 0.05 + rf * 0.03;
    float raw = clamp((uBloom - (0.50 + rf * 0.22)) / 0.35, 0.0, 1.0);
    float locB = raw * raw * (3.0 - 2.0 * raw);
    float theta = mix(closedAng, openAng, locB) + sin(uTime * 1.1 + az * 2.0) * 0.02 * uMotion;

    vec3 lp = vec3((dSeed - 0.5) * 0.009, v * hMax, pow(max(v, 0.0), 1.7) * leanOut);
    float ct = cos(theta), st = sin(theta);
    vec3 rp = vec3(lp.x, lp.y * ct - lp.z * st, lp.y * st + lp.z * ct);
    vec3 R = vec3(cos(az), 0.0, sin(az));
    vec3 T = vec3(-sin(az), 0.0, cos(az));
    worldPos = flowerOrigin + R * rBase + vec3(0.0, 0.12 + rf * 0.05, 0.0) + T * rp.x + vec3(0.0, rp.y, 0.0) + R * rp.z;
    worldPos += stemSway(worldPos.y, uTime, uMotion);
    // Pure monochrome luminous pearl-blush fading from soft rose base to heavenly white-pink tips!
    shadeT = 0.58 + v * 0.40 + (dSeed - 0.5) * 0.08;
    emission = 0.18 + v * 0.34;
    worldSize = 0.017;
  } else if (id < 155000) {
    // 25,000 blazing pearl-ivory anther crowns
    int aid = id - 130000;
    int fId = aid % 360;
    int k = aid / 360;
    int ring = fId / 72;
    float rf = float(ring) / 4.0;
    float az = float(fId) * GOLDEN_ANGLE + rf * 0.45;
    float rBase = 0.30 + rf * 0.20;
    float hMax = (0.95 + rf * 0.36) * (0.9 + 0.2 * hash11(float(fId) * 1.7));
    float leanOut = 0.16 + rf * 0.26;
    float openAng = 0.18 + rf * 0.44 + (hash11(float(fId) * 3.1) - 0.5) * 0.10;
    float closedAng = 0.05 + rf * 0.03;
    float raw = clamp((uBloom - (0.50 + rf * 0.22)) / 0.35, 0.0, 1.0);
    float locB = raw * raw * (3.0 - 2.0 * raw);
    float theta = mix(closedAng, openAng, locB) + sin(uTime * 1.1 + az * 2.0) * 0.02 * uMotion;

    vec2 rOff = hash21(float(aid) * 0.71);
    float aAng = rOff.x * TAU;
    float aRad = sqrt(rOff.y) * 0.036;
    vec3 lp = vec3(cos(aAng) * aRad, hMax + sin(aAng) * aRad * 1.4, leanOut + (dSeed - 0.5) * 0.032);
    float ct = cos(theta), st = sin(theta);
    vec3 rp = vec3(lp.x, lp.y * ct - lp.z * st, lp.y * st + lp.z * ct);
    vec3 R = vec3(cos(az), 0.0, sin(az));
    vec3 T = vec3(-sin(az), 0.0, cos(az));
    worldPos = flowerOrigin + R * rBase + vec3(0.0, 0.12 + rf * 0.05, 0.0) + T * rp.x + vec3(0.0, rp.y, 0.0) + R * rp.z;
    worldPos += stemSway(worldPos.y, uTime, uMotion);
    shadeT = 0.90 + 0.10 * sin(float(k) * 0.5 + uTime);
    emission = 0.34;
    worldSize = 0.018;
    v = 1.0;
  } else {
    // 25,000 flat-topped obconical seed pod digits with 27 recessed Fibonacci carpel chambers!
    int pid = id - 155000;
    float podH = 0.72;
    float rBot = 0.22;
    float rTop = 0.62;
    if (pid < 11000) {
      // Fluted obconical side wall
      vec2 uv = hash21(float(pid) * 0.137 + 9.2);
      v = uv.y;
      float az = uv.x * TAU;
      float flute = 1.0 + 0.045 * sin(az * 16.0);
      float rad = mix(rBot, rTop, pow(max(v, 0.0), 0.85)) * flute;
      worldPos = flowerOrigin + vec3(cos(az) * rad, 0.06 + v * podH, sin(az) * rad);
      shadeT = 0.22 + v * 0.44 + (dSeed - 0.5) * 0.10;
      emission = 0.04;
    } else {
      // Flat top with 27 recessed Fibonacci carpels (Vogel spiral!)
      int tid = pid - 11000;
      float frac = (float(tid) + 0.5) / 14000.0;
      float rad = sqrt(frac) * rTop;
      float az = float(tid) * GOLDEN_ANGLE;
      float lx = cos(az) * rad;
      float lz = sin(az) * rad;

      float dy = 0.0;
      float seedGlow = 0.0;
      // 3 rings of carpel dimples: 1 + 8 + 18 = 27!
      for (int c = 0; c < 27; c++) {
        float cr = c == 0 ? 0.0 : (c < 9 ? 0.21 : 0.43);
        float ca = c == 0 ? 0.0 : (c < 9 ? float(c - 1) / 8.0 * TAU + 0.2 : float(c - 9) / 18.0 * TAU + 0.08);
        float d = length(vec2(lx - cos(ca) * cr, lz - sin(ca) * cr));
        if (d < 0.068) {
          float dp = 1.0 - d / 0.068;
          dy = min(dy, -dp * dp * 0.11);
          if (d < 0.032) {
            seedGlow = 1.0;
            dy = 0.024 * (1.0 - d / 0.032);
          }
        }
      }
      worldPos = flowerOrigin + vec3(lx, 0.06 + podH + dy, lz);
      shadeT = seedGlow > 0.5 ? 0.94 : (0.14 + 0.30 * (rad / rTop) + dy * 2.8 + (dSeed - 0.5) * 0.10);
      emission = seedGlow > 0.5 ? 0.32 : 0.02;
      v = 1.0;
    }
    worldPos += stemSway(worldPos.y, uTime, uMotion);
    worldSize = 0.019;
  }

  if (uIsReflection > 0.5) {
    worldPos.y = -worldPos.y * 0.94 - 0.02;
    shadeT *= 0.45;
    emission *= 0.15;
  }

  float camDist = length(uCamPos - worldPos);
  float coreTighten = mix(0.50, 1.0, smoothstep(0.6, 3.2, camDist));
  float ptPx = clamp(worldSize * coreTighten * uPxFactor / max(0.25, camDist), 1.3, 32.0);
  vDigit = pickDigit(dSeed, v, uTime, uMotion);
  vShade = clamp(shadeT, 0.02, 1.0);
  vPointPx = ptPx;
  vAlpha = uIsReflection > 0.5 ? 0.42 : 0.96;
  vCamDist = camDist;
  vEmission = emission;

  gl_PointSize = ptPx;
  gl_Position = uViewProj * vec4(worldPos, 1.0);
}
`;

// -----------------------------------------------------------------------------
// PASS 3: 340,000 canopy lotus pad, dichotomous vein, stem & root digits
// -----------------------------------------------------------------------------
export const CANOPY_VERT = `#version 300 es
precision highp float;
${GLSL_COMMON}

uniform mat4 uViewProj;
uniform vec3 uCamPos;
uniform float uTime;
uniform float uMotion;
uniform float uBloom;
uniform float uPxFactor;
uniform float uIsReflection;

out float vDigit;
out float vShade;
out float vPointPx;
out float vAlpha;
out float vCamDist;
out float vEmission;

void getPadSpec(int idx, out vec3 center, out float radius, out float tiltX, out float tiltZ, out float cup, out float lobes, out float ruffle, out float phase, out float aerial) {
  // 4 elevated aerial canopy pads framing the dramatic low-angle opening shot!
  // + 10 expansive pond pads stretching wide across the mirror sanctuary!
  if (idx == 0)      { center = vec3(-2.75, 1.52, 2.05);  radius = 1.92; tiltX = -0.24; tiltZ = 0.28;  cup = 0.38; lobes = 12.0; ruffle = 0.13; phase = 0.4; aerial = 1.0; }
  else if (idx == 1) { center = vec3( 3.15, 1.98, -0.95); radius = 2.05; tiltX =  0.20; tiltZ = -0.30; cup = 0.42; lobes = 13.0; ruffle = 0.14; phase = 1.7; aerial = 1.0; }
  else if (idx == 2) { center = vec3(-2.35, 1.12, -3.05); radius = 1.65; tiltX =  0.26; tiltZ = 0.16;  cup = 0.34; lobes = 10.0; ruffle = 0.11; phase = 2.8; aerial = 1.0; }
  else if (idx == 3) { center = vec3( 2.45, 0.92, 2.85);  radius = 1.38; tiltX = -0.18; tiltZ = -0.22; cup = 0.28; lobes = 11.0; ruffle = 0.10; phase = 4.1; aerial = 1.0; }
  else if (idx == 4) { center = vec3(-3.35, 0.18, 0.12);  radius = 2.35; tiltX = -0.04; tiltZ = 0.05;  cup = 0.19; lobes = 14.0; ruffle = 0.10; phase = 0.9; aerial = 0.0; }
  else if (idx == 5) { center = vec3( 3.25, 0.16, 1.65);  radius = 2.25; tiltX = -0.04; tiltZ = -0.05; cup = 0.18; lobes = 13.0; ruffle = 0.09; phase = 3.1; aerial = 0.0; }
  else if (idx == 6) { center = vec3( 1.15, 0.14, -4.15); radius = 2.65; tiltX =  0.04; tiltZ = -0.03; cup = 0.22; lobes = 15.0; ruffle = 0.11; phase = 4.5; aerial = 0.0; }
  else if (idx == 7) { center = vec3(-5.25, 0.15, -2.45); radius = 2.15; tiltX =  0.02; tiltZ = 0.04;  cup = 0.16; lobes = 12.0; ruffle = 0.09; phase = 5.2; aerial = 0.0; }
  else if (idx == 8) { center = vec3( 5.85, 0.14, -0.25); radius = 2.30; tiltX = -0.03; tiltZ = -0.04; cup = 0.18; lobes = 13.0; ruffle = 0.09; phase = 1.2; aerial = 0.0; }
  else if (idx == 9) { center = vec3(-1.45, 0.12, 4.95);  radius = 1.75; tiltX = -0.03; tiltZ = 0.03;  cup = 0.14; lobes = 11.0; ruffle = 0.08; phase = 2.1; aerial = 0.0; }
  else if (idx == 10){ center = vec3(-4.65, 0.13, 3.85);  radius = 2.40; tiltX = -0.03; tiltZ = 0.04;  cup = 0.18; lobes = 14.0; ruffle = 0.09; phase = 3.7; aerial = 0.0; }
  else if (idx == 11){ center = vec3( 4.95, 0.13, 4.45);  radius = 2.10; tiltX = -0.03; tiltZ = -0.03; cup = 0.16; lobes = 12.0; ruffle = 0.08; phase = 5.6; aerial = 0.0; }
  else if (idx == 12){ center = vec3(-3.85, 0.12, -5.85); radius = 2.85; tiltX =  0.02; tiltZ = 0.03;  cup = 0.21; lobes = 15.0; ruffle = 0.11; phase = 0.6; aerial = 0.0; }
  else               { center = vec3( 4.45, 0.12, -5.25); radius = 2.60; tiltX =  0.02; tiltZ = -0.02; cup = 0.20; lobes = 14.0; ruffle = 0.10; phase = 2.4; aerial = 0.0; }
}

vec3 rotXZ(vec3 v, float tx, float tz) {
  float cx = cos(tx), sx = sin(tx);
  float cz = cos(tz), sz = sin(tz);
  vec3 a = vec3(v.x, v.y * cx - v.z * sx, v.y * sx + v.z * cx);
  return vec3(a.x * cz - a.y * sz, a.x * sz + a.y * cz, a.z);
}

void main() {
  int id = gl_VertexID;
  float dSeed = hash11(float(id) * 0.0193 + 2.71);
  vec3 worldPos;
  float shadeT = 0.35;
  float worldSize = 0.025;
  float emission = 0.0;
  float vOut = 0.5;

  if (id < 252000) {
    // 14 sculpted lotus pads × 18,000 digits each (monochromatic rose-quartz shadows & luminous ribs!)
    int padIdx = id / 18000;
    int lid = id - padIdx * 18000;
    vec3 ctr; float rad, tx, tz, cup, lobes, ruff, ph, aerial;
    getPadSpec(padIdx, ctr, rad, tx, tz, cup, lobes, ruff, ph, aerial);

    float rNorm, theta;
    float isVein = 0.0;
    float isRim = 0.0;
    float veins = 26.0;

    if (lid < 14800) {
      // Velvet lamina fill via R2 quasi-random polar disc
      float a = fract(float(lid) * 0.7548776662466927 + ph * 0.1);
      float b = fract(float(lid) * 0.5698402909980532 + float(padIdx) * 0.13);
      rNorm = sqrt(b);
      theta = a * TAU;
      float va = mod(theta + ph, TAU / veins);
      float vd = abs(va - PI / veins) / (PI / veins);
      isVein = step(0.90, vd) * smoothstep(0.05, 0.15, rNorm);
    } else if (lid < 16800) {
      // Glowing dichotomous cathedral veins visible from beneath!
      int vid = lid - 14800;
      int vIdx = vid % 26;
      float tV = float(vid / 26) / 76.0;
      rNorm = clamp(tV, 0.02, 0.99);
      float baseTh = float(vIdx) / veins * TAU - ph;
      float fork = rNorm > 0.60 ? (float((vid / 26) & 1) * 2.0 - 1.0) * ((rNorm - 0.60) / 0.40) * (PI / veins) * 0.55 : 0.0;
      theta = baseTh + fork;
      isVein = 1.0;
    } else {
      // Ruffled luminous margin rim
      rNorm = 0.985 + 0.015 * dSeed;
      theta = float(lid - 16800) / 1200.0 * TAU;
      isRim = 1.0;
    }

    float edgeWarp = 1.0 + 0.055 * sin(theta * 3.0 + ph) + 0.035 * cos(theta * 5.0 - ph * 1.4);
    float r = rNorm * rad * edgeWarp;
    float ly = pow(max(rNorm, 0.0), 1.55) * cup + pow(max(rNorm, 0.0), 2.3) * ruff * sin(theta * lobes + ph) - isVein * (1.0 - rNorm) * 0.02;
    vec3 lp = rotXZ(vec3(cos(theta) * r, ly, sin(theta) * r), tx, tz);
    worldPos = ctr + lp;
    worldPos.y += sin(uTime * 0.58 + ph) * 0.032 * uMotion + sin(uTime * 0.95 + theta * 3.0 + ph) * 0.022 * pow(rNorm, 1.8) * uMotion;
    if (aerial > 0.5) worldPos += stemSway(worldPos.y * 0.62, uTime * 0.85, uMotion) * 0.55;

    // Monochromatic rose-velvet leaves (deeper rosewood body so blush flower blazes above them!)
    float underGlow = aerial * smoothstep(0.0, 0.9, rNorm) * 0.14;
    float bloomBounce = exp(-length(worldPos.xz) * 0.34) * uBloom * 0.24 * smoothstep(0.3, 1.9, worldPos.y);
    shadeT = 0.12 + rNorm * 0.26 + isVein * 0.24 + isRim * 0.30 + underGlow + bloomBounce + (dSeed - 0.5) * 0.10;
    emission = isRim * 0.12 + isVein * 0.07;
    worldSize = isRim > 0.5 ? 0.028 : 0.027;
    vOut = rNorm;
  } else if (id < 296000) {
    // Tall graceful helical main lotus stem (44,000 silky rose-wine digits + nodal rings!)
    int sid = id - 252000;
    vec2 uv = hash21(float(sid) * 0.213 + 3.4);
    float t = uv.y;
    vec3 p = mainStemSpine(t);
    float nodeBump = exp(-pow((t - 0.26) / 0.018, 2.0))
                   + exp(-pow((t - 0.54) / 0.018, 2.0))
                   + exp(-pow((t - 0.78) / 0.018, 2.0));
    float rad = mix(0.135, 0.098, t) * (1.0 + nodeBump * 0.17);
    float ang = uv.x * TAU + t * TAU * 3.0;
    worldPos = p + vec3(cos(ang) * rad, 0.0, sin(ang) * rad) + stemSway(p.y, uTime, uMotion);
    float rim = abs(dot(normalize(vec3(cos(ang), 0.0, sin(ang))), normalize(uCamPos - worldPos)));
    shadeT = 0.14 + t * 0.28 + (1.0 - rim) * 0.24 + nodeBump * 0.12 + (dSeed - 0.5) * 0.10;
    emission = nodeBump * 0.06 + 0.01;
    worldSize = 0.022;
    vOut = t;
  } else {
    // 14 descending petioles + 6 submerged silky root ribbons (44,000 digits)
    int pid = id - 296000;
    if (pid < 28000) {
      int padIdx = pid / 2000;
      int lid = pid - padIdx * 2000;
      vec3 ctr; float rad, tx, tz, cup, lobes, ruff, ph, aerial;
      getPadSpec(padIdx, ctr, rad, tx, tz, cup, lobes, ruff, ph, aerial);
      vec2 uv = hash21(float(pid) * 0.197 + 5.1);
      float t = uv.y;
      vec3 top = ctr;
      vec3 bot = vec3(ctr.x * 0.62, -1.35, ctr.z * 0.62);
      vec3 p = mix(bot, top, t);
      p.x += sin(t * PI) * 0.20 * (padIdx % 2 == 0 ? 1.0 : -1.0);
      p.z += sin(t * PI) * 0.14;
      float pr = mix(0.058, 0.044, t);
      float ang = uv.x * TAU;
      worldPos = p + vec3(cos(ang) * pr, 0.0, sin(ang) * pr);
      shadeT = 0.10 + t * 0.22 + (dSeed - 0.5) * 0.08;
      worldSize = 0.021;
      vOut = t;
    } else {
      int rid = pid - 28000;
      int rIdx = rid % 6;
      float t = fract(float(rid) * 0.7548776662);
      float ra = float(rIdx) / 6.0 * TAU + 0.4;
      vec3 base = mainStemSpine(0.32);
      float spread = pow(t, 1.05) * 2.8;
      worldPos = base + vec3(
        cos(ra) * spread + sin(t * 5.0 + float(rIdx)) * 0.22,
        -0.35 - t * 2.1,
        sin(ra) * spread + cos(t * 4.0 + float(rIdx)) * 0.18
      );
      shadeT = 0.08 + (1.0 - t) * 0.18;
      worldSize = 0.024;
      vOut = t;
    }
  }

  if (uIsReflection > 0.5) {
    if (worldPos.y < 0.05) {
      gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      gl_PointSize = 0.0;
      return;
    }
    worldPos.y = -worldPos.y * 0.94 - 0.02;
    shadeT *= 0.42;
    emission *= 0.15;
  }

  float camDist = length(uCamPos - worldPos);
  float ptPx = clamp(worldSize * uPxFactor / max(0.25, camDist), 1.3, 44.0);
  vDigit = pickDigit(dSeed, vOut, uTime, uMotion);
  vShade = clamp(shadeT, 0.02, 1.0);
  vPointPx = ptPx;
  vAlpha = uIsReflection > 0.5 ? 0.36 : 0.94;
  vCamDist = camDist;
  vEmission = emission;

  gl_PointSize = ptPx;
  gl_Position = uViewProj * vec4(worldPos, 1.0);
}
`;

// -----------------------------------------------------------------------------
// PASS 4: 240,000 concentric mirror-pond water ripple digits
// -----------------------------------------------------------------------------
export const WATER_VERT = `#version 300 es
precision highp float;
${GLSL_COMMON}

uniform mat4 uViewProj;
uniform vec3 uCamPos;
uniform float uTime;
uniform float uMotion;
uniform float uBloom;
uniform float uPxFactor;

out float vDigit;
out float vShade;
out float vPointPx;
out float vAlpha;
out float vCamDist;
out float vEmission;

void main() {
  int id = gl_VertexID;
  // Concentric logarithmic rings with silky wave ripples out to r = 22!
  int ring = id / 1500;
  int col = id - ring * 1500;
  float rf = (float(ring) + 0.5) / 160.0;
  float rad = 0.25 + pow(rf, 1.52) * 22.0;
  float dSeed = hash11(float(id) * 0.0137 + 8.9);
  float az = (float(col) + fract(float(ring) * 0.618033)) / 1500.0 * TAU + (dSeed - 0.5) * 0.015;

  float w1 = sin(rad * 2.5 - uTime * 1.15 * uMotion) * 0.042 * exp(-rad * 0.11);
  float w2 = cos(rad * 4.8 - uTime * 1.85 * uMotion + az * 3.0) * 0.014 * exp(-rad * 0.14);
  float y = w1 + w2;
  vec3 worldPos = vec3(cos(az) * rad, y, sin(az) * rad);

  float crest = 0.5 + 0.5 * sin(rad * 2.5 - uTime * 1.15 * uMotion);
  float bloomReflect = exp(-rad * 0.19) * (0.34 + 0.56 * uBloom);
  float shadeT = 0.09 + crest * 0.20 + bloomReflect * 0.48 + (dSeed - 0.5) * 0.08;

  float edgeFade = smoothstep(22.0, 5.5, rad);
  float camDist = length(uCamPos - worldPos);
  float worldSize = mix(0.026, 0.085, rf);
  float ptPx = clamp(worldSize * uPxFactor / max(0.3, camDist), 1.2, 42.0);

  vDigit = pickDigit(dSeed, rf, uTime, uMotion);
  vShade = clamp(shadeT, 0.02, 1.0);
  vPointPx = ptPx;
  vAlpha = (0.32 + 0.34 * crest + 0.24 * bloomReflect) * edgeFade;
  vCamDist = camDist;
  vEmission = bloomReflect * 0.18 * crest;

  gl_PointSize = ptPx;
  gl_Position = uViewProj * vec4(worldPos, 1.0);
}
`;

// -----------------------------------------------------------------------------
// PASS 5: 380,000 additive celestial ribbons, clouds, heart motes & caustics!
// -----------------------------------------------------------------------------
export const HEAVEN_VERT = `#version 300 es
precision highp float;
${GLSL_COMMON}

uniform mat4 uViewProj;
uniform vec3 uCamPos;
uniform float uTime;
uniform float uMotion;
uniform float uBloom;
uniform float uPxFactor;

out float vDigit;
out float vShade;
out float vPointPx;
out float vAlpha;
out float vCamDist;
out float vEmission;

void main() {
  int id = gl_VertexID;
  float dSeed = hash11(float(id) * 0.0271 + 11.4);
  vec2 rr = hash21(float(id) * 0.0513 + 1.9);
  vec3 worldPos;
  float shadeT = 0.85;
  float alpha = 0.12;
  float worldSize = 0.032;
  float v = 0.5;

  if (id < 180000) {
    // 6 soaring logarithmic silk aurora ribbons sweeping around the sanctuary!
    int ribIdx = id % 6;
    int lid = id / 6;
    float t = float(lid) / 30000.0;
    v = t;
    float turns = 1.65;
    float az = float(ribIdx) / 6.0 * TAU + t * TAU * turns + uTime * 0.045 * uMotion;
    float rad = mix(2.8, 12.2, pow(t, 0.72)) + sin(t * PI * 4.0 + float(ribIdx)) * 0.85;
    float y = mix(0.35, 8.8, pow(t, 0.92)) + cos(t * PI * 3.0 + float(ribIdx) * 1.4) * 0.55;
    // Ribbon width & feather
    float bandW = (rr.x - 0.5) * (0.45 + 1.15 * sin(t * PI));
    float bandH = (rr.y - 0.5) * (0.28 + 0.55 * sin(t * PI));
    worldPos = vec3(cos(az) * (rad + bandW), y + bandH, sin(az) * (rad + bandW));
    float fade = sin(t * PI) * smoothstep(0.0, 0.25, uBloom * 0.85 + 0.15);
    shadeT = 0.64 + 0.34 * t + (dSeed - 0.5) * 0.12;
    alpha = (0.045 + 0.095 * fade) * (1.0 - abs(rr.x - 0.5) * 1.6);
    worldSize = 0.030 + rr.y * 0.024;
  } else if (id < 280000) {
    // Soft translucent rose-quartz heaven cloud sanctuary veil surrounding the bloom!
    int cid = id - 180000;
    vec2 c2 = hash21(float(cid) * 0.173 + 6.7);
    float bank = float(cid % 5);
    float az = c2.x * TAU + uTime * 0.015 * uMotion * (mod(bank, 2.0) == 0.0 ? 1.0 : -1.0);
    float rad = 7.5 + c2.y * 13.5;
    float y = 2.0 + bank * 1.55 + (dSeed - 0.5) * 1.8 + sin(az * 3.0 + bank) * 0.9;
    worldPos = vec3(cos(az) * rad, y, sin(az) * rad);
    shadeT = 0.72 + 0.26 * (bank / 4.0) + (dSeed - 0.5) * 0.10;
    alpha = 0.038 + 0.038 * sin(uTime * 0.3 + float(cid) * 0.001);
    worldSize = 0.055 + c2.y * 0.055;
    v = bank / 4.0;
  } else if (id < 350000) {
    // 70,000 delicate luminous pearl motes ascending heavenward from the open lotus heart!
    int mid = id - 280000;
    vec2 m2 = hash21(float(mid) * 0.291 + 4.4);
    float rise = fract(m2.y + uTime * (0.022 + 0.035 * dSeed) * uMotion);
    v = rise;
    float az = m2.x * TAU + rise * 1.2;
    float rad = 0.22 + pow(dSeed, 0.78) * (2.6 + rise * 4.2);
    worldPos = mainStemSpine(1.0) + vec3(cos(az) * rad, 0.15 + rise * 6.8, sin(az) * rad);
    shadeT = 0.80 + 0.20 * sin(rise * PI);
    alpha = sin(rise * PI) * (0.06 + 0.16 * uBloom);
    worldSize = 0.020 + dSeed * 0.026;
  } else {
    // 30,000 submerged wine-rose caustic motes shimmering beneath the mirror water
    int cid = id - 350000;
    vec2 c2 = hash21(float(cid) * 0.157 + 12.1);
    float rad = 0.5 + sqrt(c2.x) * 14.0;
    float az = c2.y * TAU;
    worldPos = vec3(
      cos(az) * rad + sin(uTime * 0.28 + dSeed * 20.0) * 0.2 * uMotion,
      -0.18 - dSeed * 2.4,
      sin(az) * rad + cos(uTime * 0.22 + dSeed * 15.0) * 0.2 * uMotion
    );
    shadeT = 0.36 + 0.28 * (1.0 - dSeed);
    alpha = 0.08 + 0.08 * sin(uTime * 0.9 + dSeed * 30.0);
    worldSize = 0.034;
  }

  float camDist = length(uCamPos - worldPos);
  // Gently soften ultra-close dust right on the camera lens
  float nearFade = smoothstep(0.55, 1.85, camDist);
  float ptPx = clamp(worldSize * uPxFactor / max(0.3, camDist), 1.2, 42.0);
  vDigit = pickDigit(dSeed, v, uTime, uMotion);
  vShade = clamp(shadeT, 0.05, 1.0);
  vPointPx = ptPx;
  vAlpha = alpha * nearFade;
  vCamDist = camDist;
  vEmission = 0.25;

  gl_PointSize = ptPx;
  gl_Position = uViewProj * vec4(worldPos, 1.0);
}
`;

// -----------------------------------------------------------------------------
// SHARED FRAGMENT SHADER — Silk dot from afar -> Razor-sharp SDF digits zoomed in!
// -----------------------------------------------------------------------------
export const SILK_DIGIT_FRAG = `#version 300 es
precision highp float;
${GLSL_COMMON}

uniform sampler2D uSdfAtlas;
uniform float uAdditive; // 0 = opaque depth cutout (velvet solid), 1 = additive heaven glow

in float vDigit;
in float vShade;
in float vPointPx;
in float vAlpha;
in float vCamDist;
in float vEmission;

out vec4 outColor;

void main() {
  vec2 pc = gl_PointCoord;
  float dCenter = length(pc - 0.5) * 2.0;

  // Seamless zoom reveal:
  //   <= 4.2px (wide heaven view): creamy silk dot (ZERO visible numbers!)
  //   4.2..11.5px (mid zoom): crystalline numeral texture awakens
  //   >= 11.5px (zoomed in): razor-sharp Euclidean SDF digit 0–9!
  float reveal = smoothstep(4.2, 11.5, vPointPx);
  float silkDisc = smoothstep(1.0, 0.14, dCenter);

  float mask = silkDisc;
  if (reveal > 0.01) {
    vec2 localUv = clamp(pc, 0.03, 0.97);
    float atlasU = (floor(vDigit + 0.5) + localUv.x) * 0.1;
    // Flip Y for gl_PointCoord top-down -> WebGL bottom-up atlas
    float sd = texture(uSdfAtlas, vec2(atlasU, 1.0 - localUv.y)).r;
    float fw = clamp(fwidth(sd) * 0.85, 0.025, 0.22);
    float glyphAlpha = smoothstep(0.45 - fw, 0.45 + fw, sd);
    mask = mix(silkDisc, glyphAlpha, reveal);
  }

  float a = mask * vAlpha;
  vec3 col = lotusRamp(vShade) * (1.0 + vEmission);

  if (uAdditive > 0.5) {
    if (a < 0.006) discard;
    outColor = vec4(col * a, a);
  } else {
    if (mask < 0.34) discard;
    // Atmospheric rose-quartz horizon mist softly embraces far geometry
    vec3 fogCol = vec3(0.095, 0.022, 0.048);
    float fog = smoothstep(10.0, 32.0, vCamDist) * 0.78;
    col = mix(col, fogCol, fog);
    outColor = vec4(col, a);
  }
}
`;

export const FULLSCREEN_VERT = `#version 300 es
precision highp float;
const vec2 POS[3] = vec2[3](vec2(-1.0, -1.0), vec2(3.0, -1.0), vec2(-1.0, 3.0));
out vec2 vUv;
void main() {
  vec2 p = POS[gl_VertexID];
  vUv = p * 0.5 + 0.5;
  gl_Position = vec4(p, 0.0, 1.0);
}
`;

export const BRIGHT_PASS_FRAG = `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uScene;
out vec4 outColor;
void main() {
  vec3 c = texture(uScene, vUv).rgb;
  float lum = dot(c, vec3(0.2126, 0.7152, 0.0722));
  // Soft heavenly bloom kiss around pearlescent heart & sunlit edges
  float soft = smoothstep(0.48, 1.18, lum);
  outColor = vec4(c * soft, 1.0);
}
`;

export const BLUR_FRAG = `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uTex;
uniform vec2 uDir;
out vec4 outColor;
void main() {
  vec3 sum = texture(uTex, vUv).rgb * 0.227027;
  sum += texture(uTex, vUv + uDir * 1.384615).rgb * 0.316216;
  sum += texture(uTex, vUv - uDir * 1.384615).rgb * 0.316216;
  sum += texture(uTex, vUv + uDir * 3.230769).rgb * 0.070270;
  sum += texture(uTex, vUv - uDir * 3.230769).rgb * 0.070270;
  outColor = vec4(sum, 1.0);
}
`;

export const COMPOSITE_FRAG = `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uScene;
uniform sampler2D uBloomTex;
uniform float uTime;
out vec4 outColor;

vec3 acesToneMap(vec3 x) {
  const float a = 2.51;
  const float b = 0.03;
  const float c = 2.43;
  const float d = 0.59;
  const float e = 0.14;
  return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);
}

float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

void main() {
  vec2 fromC = vUv - 0.5;
  vec3 sceneCol = texture(uScene, vUv).rgb;
  vec3 bloomCol = texture(uBloomTex, vUv).rgb;

  // Ethereal heavenly halation without blowing out delicate pink-pearl petal folds!
  vec3 hdr = sceneCol + bloomCol * 0.36;
  vec3 mapped = acesToneMap(hdr * 1.04);

  // Subtle pure-monochrome rose grading cohesion
  float vig = smoothstep(1.05, 0.28, length(fromC * vec2(1.02, 1.12)));
  mapped *= mix(0.76, 1.0, vig);

  // Whisper-clean dithering (0.5%) prevents gradient banding on silky clouds
  mapped = clamp(mapped + (hash12(gl_FragCoord.xy + fract(uTime * 0.37) * 100.0) - 0.5) * 0.005, 0.0, 1.0);

  outColor = vec4(pow(max(mapped, vec3(0.0)), vec3(1.0 / 2.2)), 1.0);
}
`;
