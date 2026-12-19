// Pure GPU-procedural GLSL ES 3.00 shaders for Nelumbo (Natural Daylight Edition).
// Renders 2.26M unique + 224k reflected (~2.48M) 3D digits via gl_VertexID.
// True photorealistic botanical & pond lighting:
//   - Warm golden morning sunlight & azure sky backdrop
//   - Real Nelumbo nucifera petals: warm cream-ivory base -> blush-white -> rose-magenta tips
//   - Lush waxy emerald/sage lotus pads, dichotomous chartreuse veins, olive-green stem
//   - Golden saffron stamen crown & fresh lime-green 27-carpel seed pod
//   - Cool teal-emerald mirror pond reflecting sky, sunlight, petals, and leaves
// Seamless optical crossfade: smooth photographic silk afar -> razor-sharp SDF digits 0–9 zoomed in.

const GLSL_COMMON = `
const float PI = 3.14159265359;
const float TAU = 6.28318530718;
const float GOLDEN_ANGLE = 2.39996322973;

// Shared warm golden-hour morning sunlight (front-right 3/4 key illuminates translucent lotus faces cleanly!)
const vec3 SUN_DIR = normalize(vec3(0.56, 0.74, 0.46));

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
  float drift = sin(uTime * 0.06) * 0.025;

  // Natural morning pond sanctuary (LINEAR light!):
  // Deep teal-blue water -> serene morning azure sky -> warm golden sunlight!
  vec3 waterAbyss = vec3(0.006, 0.048, 0.072);     // rich pond emerald-blue depth
  vec3 pondMid    = vec3(0.018, 0.118, 0.152);     // crisp misty teal-blue horizon
  vec3 mistAqua   = vec3(0.115, 0.295, 0.365);     // soft morning haze over water
  vec3 skyAzure   = vec3(0.135, 0.355, 0.620);     // calm vivid morning sky blue
  vec3 sunWarm    = vec3(1.160, 0.785, 0.380);     // warm golden morning sunlight
  vec3 sunCore    = vec3(1.480, 1.240, 0.840);     // radiant sunlit morning core

  float horizonY = 0.42 + uElevation * 0.08;
  float skyMask = smoothstep(horizonY - 0.14, horizonY + 0.38, uv.y);
  float mistBand = exp(-pow((uv.y - horizonY) * 3.4, 2.0));

  vec3 col = mix(waterAbyss, pondMid, smoothstep(0.0, horizonY, uv.y));
  col = mix(col, skyAzure, skyMask * 0.88);
  col = mix(col, mistAqua, mistBand * 0.72);

  // Soft warm golden sun pouring from upper right-center
  vec2 sunPos = vec2(0.56 + drift, 0.82 - uElevation * 0.06);
  float sd = length((uv - sunPos) * vec2(1.05, 1.25));
  float sunHalo = exp(-sd * sd * 3.2);
  float sunInner = exp(-sd * sd * 14.0);
  col += sunWarm * sunHalo * (0.48 + 0.22 * uBloom);
  col += sunCore * sunInner * 0.42;

  // Diagonal warm golden god-rays filtering softly across morning mist
  vec2 rv = uv - vec2(sunPos.x + 0.04, 1.22);
  float ang = atan(rv.x, -rv.y);
  float ray1 = pow(max(0.0, 0.5 + 0.5 * cos(ang * 7.0 + uTime * 0.07)), 4.0) * smoothstep(0.08, 0.98, uv.y) * exp(-abs(rv.x) * 1.5);
  float ray2 = pow(max(0.0, 0.5 + 0.5 * cos(ang * 12.0 - uTime * 0.05 + 1.1)), 5.0) * smoothstep(0.15, 0.98, uv.y);
  col += vec3(1.10, 0.84, 0.48) * (ray1 * 0.15 + ray2 * 0.07);

  // Gentle vignette frames the golden-lit lotus naturally
  float vig = smoothstep(1.18, 0.34, length((uv - 0.5) * vec2(1.04, 1.0)));
  col *= mix(0.68, 1.0, vig);

  // Anti-banding dither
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
uniform float uPxFactor;
uniform float uIsReflection;
uniform float uFocusDist;

out float vDigit;
out vec3 vColor;
out float vPointPx;
out float vAlpha;
out float vCamDist;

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
  int localId = uIsReflection > 0.5 ? min(rawLocal * 6, 17499) : rawLocal;

  int whorl = 0;
  int idxInWhorl = petalId;
  int wCount = 8;
  float rPivot = 0.34, yOff = -0.09, azOff = 0.25;
  float maxLen = 1.38, maxW = 0.44, belly = 0.36, incurve = 0.18, cup = 0.18, keel = 0.065;
  float closedAng = 0.38, openAng = 2.12, curlAmt = 0.30, whorlNorm = 0.0;
  float isSepal = 1.0;

  if (petalId < 8) {
    whorl = 0; idxInWhorl = petalId; wCount = 8;
  } else if (petalId < 20) {
    whorl = 1; idxInWhorl = petalId - 8; wCount = 12;
    rPivot = 0.37; yOff = -0.02; azOff = 0.0;
    maxLen = 3.18; maxW = 0.92; belly = 0.68; incurve = 0.50; cup = 0.36; keel = 0.072;
    closedAng = 0.33; openAng = 1.46; curlAmt = 0.44; whorlNorm = 0.20; isSepal = 0.0;
  } else if (petalId < 32) {
    whorl = 2; idxInWhorl = petalId - 20; wCount = 12;
    rPivot = 0.34; yOff = 0.03; azOff = PI / 12.0;
    maxLen = 2.98; maxW = 0.86; belly = 0.64; incurve = 0.58; cup = 0.40; keel = 0.064;
    closedAng = 0.27; openAng = 1.18; curlAmt = 0.34; whorlNorm = 0.40; isSepal = 0.0;
  } else if (petalId < 44) {
    whorl = 3; idxInWhorl = petalId - 32; wCount = 12;
    rPivot = 0.31; yOff = 0.08; azOff = 0.14;
    maxLen = 2.66; maxW = 0.74; belly = 0.56; incurve = 0.60; cup = 0.36; keel = 0.055;
    closedAng = 0.21; openAng = 0.88; curlAmt = 0.24; whorlNorm = 0.62; isSepal = 0.0;
  } else if (petalId < 54) {
    whorl = 4; idxInWhorl = petalId - 44; wCount = 10;
    rPivot = 0.28; yOff = 0.12; azOff = 0.32;
    maxLen = 2.22; maxW = 0.58; belly = 0.46; incurve = 0.56; cup = 0.30; keel = 0.044;
    closedAng = 0.15; openAng = 0.59; curlAmt = 0.14; whorlNorm = 0.82; isSepal = 0.0;
  } else {
    whorl = 5; idxInWhorl = petalId - 54; wCount = 10;
    rPivot = 0.24; yOff = 0.16; azOff = 0.58;
    maxLen = 1.72; maxW = 0.44; belly = 0.34; incurve = 0.46; cup = 0.22; keel = 0.032;
    closedAng = 0.09; openAng = 0.34; curlAmt = 0.06; whorlNorm = 1.0; isSepal = 0.0;
  }

  float pSeed = float(petalId) * 0.6180339887 + 1.37;
  vec2 pr = hash21(pSeed * 13.7);
  vec2 pr2 = hash21(pSeed * 29.3);

  float azimuth = azOff + (float(idxInWhorl) / float(wCount)) * TAU + (pr.x - 0.5) * 0.07;
  maxLen *= (0.93 + pr.y * 0.14);
  maxW *= (0.94 + pr2.x * 0.12);
  openAng += (pr2.y - 0.5) * 0.12;
  closedAng += (pr.x - 0.5) * 0.04;
  float phase = pr.y * TAU;
  float asym = (pr2.x - 0.5) * 1.1;
  float twist = (pr2.y - 0.5) * 0.06;

  float fid = float(localId);
  float u, v;
  float featureBoost = 0.0;
  float isEdge = 0.0;

  if (localId < 15400) {
    float a = fract(fid * 0.7548776662466927 + pr.x);
    float b = fract(fid * 0.5698402909980532 + pr.y);
    u = a * 2.0 - 1.0;
    v = clamp(mix(b, sin(b * PI * 0.5), 0.18), 0.008, 0.996);
  } else if (localId < 16600) {
    float side = (localId & 1) == 0 ? -1.0 : 1.0;
    u = side * (0.985 + 0.015 * hash11(fid * 0.13 + pSeed));
    v = clamp(float(localId - 15400) / 1200.0, 0.01, 0.998);
    isEdge = 1.0;
    featureBoost = 0.12;
  } else {
    int rib = (localId - 16600) % 9;
    u = (float(rib) / 4.0 - 1.0) * 0.88;
    v = clamp(float((localId - 16600) / 9) / 100.0 + (hash11(fid * 0.27) - 0.5) * 0.01, 0.01, 0.995);
    featureBoost = rib == 4 ? 0.08 : 0.04;
  }

  float dSeed = hash11(fid * 0.0173 + pSeed * 7.11);
  vec3 lp = petalSurf(u, v, maxLen, maxW, belly, incurve, cup, keel, phase, asym);
  vec3 pu = petalSurf(clamp(u + 0.012, -1.0, 1.0), v, maxLen, maxW, belly, incurve, cup, keel, phase, asym)
          - petalSurf(clamp(u - 0.012, -1.0, 1.0), v, maxLen, maxW, belly, incurve, cup, keel, phase, asym);
  vec3 pv = petalSurf(u, clamp(v + 0.012, 0.0, 1.0), maxLen, maxW, belly, incurve, cup, keel, phase, asym)
          - petalSurf(u, clamp(v - 0.012, 0.0, 1.0), maxLen, maxW, belly, incurve, cup, keel, phase, asym);
  vec3 ln = normalize(cross(pu, pv));
  lp += ln * (dSeed - 0.5) * 0.008;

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

  // Natural golden-hour lighting: warm sun key + cool azure sky bounce + backlit peach-rose subsurface!
  float wrap = clamp((dot(N, SUN_DIR) + 0.45) / 1.45, 0.0, 1.0);
  float skyBounce = 0.5 + 0.5 * N.y;
  float sss = pow(clamp(dot(V, -SUN_DIR) * 0.55 + 0.45, 0.0, 1.0), 2.5) * (0.35 + 0.65 * v);
  float fresnel = pow(1.0 - max(dot(N, V), 0.0), 2.8);
  float aoBase = 0.72 + 0.28 * smoothstep(0.0, 0.38, v);
  vec3 H = normalize(SUN_DIR + V);
  float spec = pow(max(dot(N, H), 0.0), 28.0);

  vec3 col;
  if (isSepal > 0.5) {
    // Authentic muted olive-sage lotus calyx sepal with dusty rose-plum tips!
    vec3 sepalBase = vec3(0.082, 0.175, 0.052);
    vec3 sepalMid  = vec3(0.185, 0.285, 0.105);
    vec3 sepalTip  = vec3(0.420, 0.165, 0.215);
    vec3 albedo = mix(sepalBase, sepalMid, smoothstep(0.0, 0.58, v));
    albedo = mix(albedo, sepalTip, smoothstep(0.55, 0.98, v));
    albedo *= (0.88 + 0.24 * dSeed);
    vec3 sunLight = vec3(1.16, 0.96, 0.74) * (0.48 + 0.58 * wrap);
    vec3 skyFill  = vec3(0.22, 0.36, 0.44) * (0.28 + 0.26 * skyBounce);
    col = albedo * (sunLight + skyFill) * aoBase;
    col += vec3(0.45, 0.54, 0.24) * sss * 0.18;
    col += vec3(1.0, 0.88, 0.72) * fresnel * 0.16;
  } else {
    // Real sacred lotus petal: warm creamy-ivory base -> translucent pearl-blush -> natural rose-magenta tip!
    vec3 baseCream   = vec3(0.96, 0.88, 0.62);  // warm butter-cream glow near stamens
    vec3 bellyPearl  = mix(vec3(0.97, 0.86, 0.88), vec3(0.99, 0.94, 0.90), whorlNorm * 0.62);
    vec3 upperRose   = mix(vec3(0.88, 0.36, 0.53), vec3(0.94, 0.54, 0.68), whorlNorm * 0.42);
    vec3 tipMagenta  = mix(vec3(0.74, 0.16, 0.36), vec3(0.84, 0.28, 0.48), whorlNorm * 0.35);

    vec3 albedo = mix(baseCream, bellyPearl, smoothstep(0.02, 0.38, v));
    albedo = mix(albedo, upperRose, smoothstep(0.36, 0.78, v));
    albedo = mix(albedo, tipMagenta, smoothstep(0.74, 1.0, v));
    albedo *= (0.88 + 0.24 * dSeed + featureBoost * 0.85);

    // Soft translucent petal scatter keeps shadow sides softly rose-pink, never dark charcoal!
    vec3 sunLight = vec3(1.16, 0.98, 0.78) * (0.48 + 0.56 * wrap);
    vec3 skyFill  = vec3(0.28, 0.34, 0.42) * (0.26 + 0.24 * skyBounce);
    col = albedo * (sunLight + skyFill) * aoBase;
    col += mix(vec3(0.98, 0.64, 0.44), vec3(0.98, 0.38, 0.54), v) * sss * (0.22 + 0.16 * v);
    col += vec3(1.00, 0.93, 0.80) * spec * 0.22;
    col += vec3(1.00, 0.90, 0.78) * fresnel * (0.18 + isEdge * 0.18);
  }

  if (uIsReflection > 0.5) {
    float depthFade = exp(-abs(worldPos.y) * 0.28);
    float radFade = exp(-length(worldPos.xz) * 0.06);
    vec3 pondTint = vec3(0.012, 0.056, 0.064);
    col = mix(pondTint, col, 0.52 * depthFade * radFade);
  }

  float rawDist = length(uCamPos - worldPos);
  float closeTighten = mix(0.56, 1.0, smoothstep(0.6, 3.2, rawDist));
  float worldSize = (0.024 + isEdge * 0.004 + (dSeed - 0.5) * 0.006) * closeTighten;
  if (uIsReflection > 0.5) worldSize *= 1.45;
  float rawPx = worldSize * uPxFactor / max(0.25, camDist);
  float coc = clamp(abs(camDist - uFocusDist) / 14.0, 0.0, 1.0);
  float ptPx = clamp(rawPx * (1.0 + coc * 0.10), 1.4, 34.0);

  vDigit = pickDigit(dSeed, v, uTime, uMotion);
  vColor = col;
  vPointPx = ptPx;
  vAlpha = uIsReflection > 0.5 ? 0.56 : 0.96;
  vCamDist = camDist;

  gl_PointSize = ptPx;
  gl_Position = uViewProj * vec4(worldPos, 1.0);
}
`;

// -----------------------------------------------------------------------------
// PASS 2: 180,000 golden saffron stamens & fresh lime-green 27-carpel seed pod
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
out vec3 vColor;
out float vPointPx;
out float vAlpha;
out float vCamDist;

void main() {
  int id = gl_VertexID;
  vec3 flowerOrigin = mainStemSpine(1.0);
  vec3 worldPos;
  vec3 col;
  float worldSize = 0.020;
  float dSeed = hash11(float(id) * 0.0317 + 4.1);
  float v = 0.5;

  if (id < 130000) {
    // 360 delicate arched golden stamen filaments!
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

    vec3 filBase = vec3(0.68, 0.36, 0.05);
    vec3 filTip  = vec3(1.06, 0.78, 0.16);
    col = mix(filBase, filTip, v) * (0.85 + 0.30 * dSeed);
    worldSize = 0.017;
  } else if (id < 155000) {
    // 25,000 sunlit golden-amber pollen anthers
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

    col = mix(vec3(1.05, 0.66, 0.08), vec3(1.38, 1.06, 0.42), 0.5 + 0.5 * sin(float(k) * 0.5 + uTime));
    worldSize = 0.018;
    v = 1.0;
  } else {
    // 25,000 fresh lime-sage green seed pod with 27 recessed mossy carpel chambers!
    int pid = id - 155000;
    float podH = 0.72;
    float rBot = 0.22;
    float rTop = 0.62;
    if (pid < 11000) {
      vec2 uv = hash21(float(pid) * 0.137 + 9.2);
      v = uv.y;
      float az = uv.x * TAU;
      float flute = 1.0 + 0.045 * sin(az * 16.0);
      float rad = mix(rBot, rTop, pow(max(v, 0.0), 0.85)) * flute;
      vec3 N = normalize(vec3(cos(az), -0.35, sin(az)));
      float wrap = clamp((dot(N, SUN_DIR) + 0.45) / 1.45, 0.0, 1.0);
      worldPos = flowerOrigin + vec3(cos(az) * rad, 0.06 + v * podH, sin(az) * rad);
      col = mix(vec3(0.06, 0.16, 0.03), vec3(0.28, 0.48, 0.11), v) * (0.45 + 0.75 * wrap) * (0.86 + 0.28 * dSeed);
    } else {
      int tid = pid - 11000;
      float frac = (float(tid) + 0.5) / 14000.0;
      float rad = sqrt(frac) * rTop;
      float az = float(tid) * GOLDEN_ANGLE;
      float lx = cos(az) * rad;
      float lz = sin(az) * rad;

      float dy = 0.0;
      float seedGlow = 0.0;
      float cavity = 0.0;
      for (int c = 0; c < 27; c++) {
        float cr = c == 0 ? 0.0 : (c < 9 ? 0.21 : 0.43);
        float ca = c == 0 ? 0.0 : (c < 9 ? float(c - 1) / 8.0 * TAU + 0.2 : float(c - 9) / 18.0 * TAU + 0.08);
        float d = length(vec2(lx - cos(ca) * cr, lz - sin(ca) * cr));
        if (d < 0.068) {
          float dp = 1.0 - d / 0.068;
          dy = min(dy, -dp * dp * 0.11);
          cavity = max(cavity, dp);
          if (d < 0.032) {
            seedGlow = 1.0;
            dy = 0.024 * (1.0 - d / 0.032);
          }
        }
      }
      worldPos = flowerOrigin + vec3(lx, 0.06 + podH + dy, lz);
      if (seedGlow > 0.5) {
        col = mix(vec3(0.45, 0.55, 0.18), vec3(0.88, 0.72, 0.28), dSeed);
      } else {
        vec3 topGreen = mix(vec3(0.24, 0.44, 0.10), vec3(0.46, 0.64, 0.18), rad / rTop);
        col = mix(topGreen, vec3(0.035, 0.085, 0.022), cavity * 0.90) * (0.86 + 0.28 * dSeed);
      }
      v = 1.0;
    }
    worldPos += stemSway(worldPos.y, uTime, uMotion);
    worldSize = 0.019;
  }

  if (uIsReflection > 0.5) {
    worldPos.y = -worldPos.y * 0.94 - 0.02;
    col = mix(vec3(0.012, 0.056, 0.064), col, 0.42);
  }

  float camDist = length(uCamPos - worldPos);
  float coreTighten = mix(0.50, 1.0, smoothstep(0.6, 3.2, camDist));
  float ptPx = clamp(worldSize * coreTighten * uPxFactor / max(0.25, camDist), 1.3, 32.0);
  vDigit = pickDigit(dSeed, v, uTime, uMotion);
  vColor = col;
  vPointPx = ptPx;
  vAlpha = uIsReflection > 0.5 ? 0.42 : 0.96;
  vCamDist = camDist;

  gl_PointSize = ptPx;
  gl_Position = uViewProj * vec4(worldPos, 1.0);
}
`;

// -----------------------------------------------------------------------------
// PASS 3: 340,000 natural emerald/sage lotus pads, chartreuse veins, olive stem & roots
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
out vec3 vColor;
out float vPointPx;
out float vAlpha;
out float vCamDist;

void getPadSpec(int idx, out vec3 center, out float radius, out float tiltX, out float tiltZ, out float cup, out float lobes, out float ruffle, out float phase, out float aerial) {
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
  vec3 col;
  float worldSize = 0.025;
  float vOut = 0.5;

  if (id < 252000) {
    int padIdx = id / 18000;
    int lid = id - padIdx * 18000;
    vec3 ctr; float rad, tx, tz, cup, lobes, ruff, ph, aerial;
    getPadSpec(padIdx, ctr, rad, tx, tz, cup, lobes, ruff, ph, aerial);

    float rNorm, theta;
    float isVein = 0.0;
    float isRim = 0.0;
    float veins = 26.0;

    if (lid < 14800) {
      float a = fract(float(lid) * 0.7548776662466927 + ph * 0.1);
      float b = fract(float(lid) * 0.5698402909980532 + float(padIdx) * 0.13);
      rNorm = sqrt(b);
      theta = a * TAU;
      float va = mod(theta + ph, TAU / veins);
      float vd = abs(va - PI / veins) / (PI / veins);
      isVein = step(0.90, vd) * smoothstep(0.05, 0.15, rNorm);
    } else if (lid < 16800) {
      int vid = lid - 14800;
      int vIdx = vid % 26;
      float tV = float(vid / 26) / 76.0;
      rNorm = clamp(tV, 0.02, 0.99);
      float baseTh = float(vIdx) / veins * TAU - ph;
      float fork = rNorm > 0.60 ? (float((vid / 26) & 1) * 2.0 - 1.0) * ((rNorm - 0.60) / 0.40) * (PI / veins) * 0.55 : 0.0;
      theta = baseTh + fork;
      isVein = 1.0;
    } else {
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

    // Approximate natural normal for top sunlight vs glowing backlit leaf underside!
    vec3 approxN = normalize(rotXZ(vec3(-cos(theta) * 0.18, 1.0, -sin(theta) * 0.18), tx, tz));
    vec3 V = normalize(uCamPos - worldPos);
    bool viewingUnder = dot(approxN, V) < 0.0;
    vec3 effN = viewingUnder ? -approxN : approxN;
    float wrap = clamp((dot(effN, SUN_DIR) + 0.50) / 1.50, 0.0, 1.0);
    float sss = pow(clamp(dot(V, -SUN_DIR) * 0.5 + 0.5, 0.0, 1.0), 2.1);

    // Real waxy Nelumbo pad greens: cool glaucous blue-green shadow -> rich emerald -> warm sunlit chartreuse veins!
    vec3 deepLeaf   = vec3(0.018, 0.075, 0.032);
    vec3 bodyLeaf   = viewingUnder ? vec3(0.068, 0.165, 0.055) : vec3(0.042, 0.165, 0.078);
    vec3 sunlitLeaf = vec3(0.145, 0.305, 0.092);
    vec3 veinGreen  = vec3(0.265, 0.425, 0.125);
    vec3 rimSun     = vec3(0.465, 0.560, 0.245);

    vec3 albedo = mix(deepLeaf, bodyLeaf, smoothstep(0.0, 0.65, rNorm));
    albedo = mix(albedo, sunlitLeaf, rNorm * wrap * 0.65);
    albedo = mix(albedo, veinGreen, isVein * 0.78);
    albedo = mix(albedo, rimSun, isRim * 0.72);
    albedo *= (0.85 + 0.30 * dSeed);

    vec3 sunLight = vec3(1.18, 0.98, 0.70) * (0.36 + 0.85 * wrap);
    vec3 skyFill  = vec3(0.16, 0.32, 0.38) * 0.36;
    col = albedo * (sunLight + skyFill);
    // Warm sunlit chlorophyll glow passing through aerial lotus pads from underneath!
    col += vec3(0.28, 0.42, 0.08) * sss * (aerial * 0.34 + 0.08 + isVein * 0.22);
    // Very faint natural waxy sky sheen on flat floating pads
    float fresnel = pow(1.0 - max(dot(effN, V), 0.0), 3.0);
    col += vec3(0.45, 0.62, 0.68) * fresnel * (viewingUnder ? 0.08 : 0.24);
    worldSize = isRim > 0.5 ? 0.028 : 0.027;
    vOut = rNorm;
  } else if (id < 296000) {
    // Tall graceful lotus stem: natural olive-sage green with subtle warm bronze base & soft nodes!
    int sid = id - 252000;
    vec2 uv = hash21(float(sid) * 0.213 + 3.4);
    float t = uv.y;
    vec3 p = mainStemSpine(t);
    float nodeBump = exp(-pow((t - 0.26) / 0.018, 2.0))
                   + exp(-pow((t - 0.54) / 0.018, 2.0))
                   + exp(-pow((t - 0.78) / 0.018, 2.0));
    float rad = mix(0.135, 0.098, t) * (1.0 + nodeBump * 0.17);
    float ang = uv.x * TAU + t * TAU * 3.0;
    vec3 n = vec3(cos(ang), 0.0, sin(ang));
    worldPos = p + n * rad + stemSway(p.y, uTime, uMotion);
    float wrap = clamp((dot(n, SUN_DIR) + 0.42) / 1.42, 0.0, 1.0);
    float aboveWater = smoothstep(-0.4, 0.25, worldPos.y);
    vec3 subCol  = vec3(0.016, 0.068, 0.058);
    vec3 stemCol = mix(vec3(0.048, 0.135, 0.048), vec3(0.145, 0.275, 0.082), t);
    stemCol = mix(stemCol, vec3(0.19, 0.16, 0.08), nodeBump * 0.42);
    col = mix(subCol, stemCol * (0.38 + 0.92 * wrap + vec3(0.12, 0.18, 0.16) * 0.35), aboveWater);
    col *= (0.85 + 0.30 * dSeed);
    worldSize = 0.022;
    vOut = t;
  } else {
    int pid = id - 296000;
    if (pid < 28000) {
      int padIdx = pid / 2000;
      vec3 ctr; float rad, tx, tz, cup, lobes, ruff, ph, aerial;
      getPadSpec(padIdx, ctr, rad, tx, tz, cup, lobes, ruff, ph, aerial);
      vec2 uv = hash21(float(pid) * 0.197 + 5.1);
      float t = uv.y;
      vec3 bot = vec3(ctr.x * 0.62, -1.35, ctr.z * 0.62);
      vec3 p = mix(bot, ctr, t);
      p.x += sin(t * PI) * 0.20 * (padIdx % 2 == 0 ? 1.0 : -1.0);
      p.z += sin(t * PI) * 0.14;
      float pr = mix(0.058, 0.044, t);
      float ang = uv.x * TAU;
      vec3 n = vec3(cos(ang), 0.0, sin(ang));
      worldPos = p + n * pr;
      float wrap = clamp((dot(n, SUN_DIR) + 0.4) / 1.4, 0.0, 1.0);
      col = mix(vec3(0.022, 0.072, 0.042), vec3(0.095, 0.215, 0.068), t) * (0.45 + 0.72 * wrap) * (0.85 + 0.30 * dSeed);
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
      col = mix(vec3(0.015, 0.072, 0.065), vec3(0.008, 0.030, 0.032), t);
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
    col = mix(vec3(0.012, 0.056, 0.064), col, 0.40);
  }

  float camDist = length(uCamPos - worldPos);
  float ptPx = clamp(worldSize * mix(0.58, 1.0, smoothstep(0.6, 3.2, camDist)) * uPxFactor / max(0.25, camDist), 1.3, 34.0);
  vDigit = pickDigit(dSeed, vOut, uTime, uMotion);
  vColor = col;
  vPointPx = ptPx;
  vAlpha = uIsReflection > 0.5 ? 0.36 : 0.95;
  vCamDist = camDist;

  gl_PointSize = ptPx;
  gl_Position = uViewProj * vec4(worldPos, 1.0);
}
`;

// -----------------------------------------------------------------------------
// PASS 4: 240,000 natural teal-emerald pond water ripples catching sky & warm sunlight!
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
out vec3 vColor;
out float vPointPx;
out float vAlpha;
out float vCamDist;

void main() {
  int id = gl_VertexID;
  int ring = id / 1500;
  int colIdx = id - ring * 1500;
  float rf = (float(ring) + 0.5) / 160.0;
  float rad = 0.25 + pow(rf, 1.52) * 22.0;
  float dSeed = hash11(float(id) * 0.0137 + 8.9);
  float az = (float(colIdx) + fract(float(ring) * 0.618033)) / 1500.0 * TAU + (dSeed - 0.5) * 0.015;

  float w1 = sin(rad * 2.5 - uTime * 1.15 * uMotion) * 0.042 * exp(-rad * 0.11);
  float w2 = cos(rad * 4.8 - uTime * 1.85 * uMotion + az * 3.0) * 0.014 * exp(-rad * 0.14);
  float y = w1 + w2;
  vec3 worldPos = vec3(cos(az) * rad, y, sin(az) * rad);

  float crest = 0.5 + 0.5 * sin(rad * 2.5 - uTime * 1.15 * uMotion);
  float dWave = cos(rad * 2.5 - uTime * 1.15 * uMotion) * 0.18 * exp(-rad * 0.10);
  vec3 N = normalize(vec3(-cos(az) * dWave, 1.0, -sin(az) * dWave));
  vec3 V = normalize(uCamPos - worldPos);
  float fresnel = pow(1.0 - max(dot(N, V), 0.0), 3.2);
  vec3 H = normalize(SUN_DIR + V);
  float sunGlint = pow(max(dot(N, H), 0.0), 42.0);

  // Authentic vivid clear pond water: deep emerald-blue -> cool azure sky Fresnel -> golden sun glints & soft lotus reflection!
  vec3 waterDeep = vec3(0.008, 0.068, 0.098);
  vec3 waterCrest = vec3(0.032, 0.178, 0.222);
  vec3 skyRefl = vec3(0.16, 0.42, 0.62);
  vec3 lotusRefl = mix(vec3(0.58, 0.24, 0.34), vec3(0.80, 0.58, 0.26), exp(-rad * 0.45));
  float reflAmt = exp(-rad * 0.22) * (0.18 + 0.42 * uBloom);

  vec3 col = mix(waterDeep, waterCrest, crest * 0.72);
  col = mix(col, skyRefl, fresnel * 0.62);
  col = mix(col, lotusRefl, reflAmt * (0.36 + 0.28 * crest));
  col += vec3(1.42, 1.12, 0.62) * sunGlint * 1.15;
  col *= (0.86 + 0.28 * dSeed);

  float edgeFade = smoothstep(22.0, 5.5, rad);
  float camDist = length(uCamPos - worldPos);
  float worldSize = mix(0.026, 0.085, rf) * mix(0.62, 1.0, smoothstep(0.6, 3.0, camDist));
  float ptPx = clamp(worldSize * uPxFactor / max(0.3, camDist), 1.2, 34.0);

  vDigit = pickDigit(dSeed, rf, uTime, uMotion);
  vColor = col;
  vPointPx = ptPx;
  vAlpha = (0.34 + 0.32 * crest + 0.22 * fresnel + 0.22 * sunGlint) * edgeFade;
  vCamDist = camDist;

  gl_PointSize = ptPx;
  gl_Position = uViewProj * vec4(worldPos, 1.0);
}
`;

// -----------------------------------------------------------------------------
// PASS 5: 380,000 additive golden sunbeams, morning mist ribbons, pollen & turquoise caustics!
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
out vec3 vColor;
out float vPointPx;
out float vAlpha;
out float vCamDist;

void main() {
  int id = gl_VertexID;
  float dSeed = hash11(float(id) * 0.0271 + 11.4);
  vec2 rr = hash21(float(id) * 0.0513 + 1.9);
  vec3 worldPos;
  vec3 col;
  float alpha = 0.08;
  float worldSize = 0.030;
  float v = 0.5;

  if (id < 180000) {
    // 6 sweeping morning-mist sunlit silk ribbons drifting upward into azure-gold sky
    int ribIdx = id % 6;
    int lid = id / 6;
    float t = float(lid) / 30000.0;
    v = t;
    float az = float(ribIdx) / 6.0 * TAU + t * TAU * 1.65 + uTime * 0.045 * uMotion;
    float rad = mix(2.8, 12.2, pow(t, 0.72)) + sin(t * PI * 4.0 + float(ribIdx)) * 0.85;
    float y = mix(0.35, 8.8, pow(t, 0.92)) + cos(t * PI * 3.0 + float(ribIdx) * 1.4) * 0.55;
    float bandW = (rr.x - 0.5) * (0.45 + 1.15 * sin(t * PI));
    float bandH = (rr.y - 0.5) * (0.28 + 0.55 * sin(t * PI));
    worldPos = vec3(cos(az) * (rad + bandW), y + bandH, sin(az) * (rad + bandW));
    float fade = sin(t * PI) * smoothstep(0.0, 0.25, uBloom * 0.85 + 0.15);
    col = mix(vec3(0.45, 0.72, 0.76), vec3(1.18, 0.92, 0.54), smoothstep(0.0, 0.85, t));
    alpha = (0.032 + 0.068 * fade) * (1.0 - abs(rr.x - 0.5) * 1.6);
    worldSize = 0.028 + rr.y * 0.020;
  } else if (id < 280000) {
    // Translucent sunlit morning clouds hovering gently above the pond
    int cid = id - 180000;
    vec2 c2 = hash21(float(cid) * 0.173 + 6.7);
    float bank = float(cid % 5);
    float az = c2.x * TAU + uTime * 0.014 * uMotion * (mod(bank, 2.0) == 0.0 ? 1.0 : -1.0);
    float rad = 7.5 + c2.y * 13.5;
    float y = 2.1 + bank * 1.55 + (dSeed - 0.5) * 1.8 + sin(az * 3.0 + bank) * 0.9;
    worldPos = vec3(cos(az) * rad, y, sin(az) * rad);
    col = mix(vec3(0.42, 0.64, 0.72), vec3(1.06, 0.92, 0.72), bank / 4.0);
    alpha = 0.028 + 0.026 * sin(uTime * 0.3 + float(cid) * 0.001);
    worldSize = 0.052 + c2.y * 0.050;
    v = bank / 4.0;
  } else if (id < 350000) {
    // 70,000 golden sunlit pollen motes rising softly out of the lotus heart!
    int mid = id - 280000;
    vec2 m2 = hash21(float(mid) * 0.291 + 4.4);
    float rise = fract(m2.y + uTime * (0.022 + 0.035 * dSeed) * uMotion);
    v = rise;
    float az = m2.x * TAU + rise * 1.2;
    float rad = 0.22 + pow(dSeed, 0.78) * (2.6 + rise * 4.2);
    worldPos = mainStemSpine(1.0) + vec3(cos(az) * rad, 0.15 + rise * 6.8, sin(az) * rad);
    col = mix(vec3(1.12, 0.76, 0.22), vec3(1.28, 1.06, 0.64), sin(rise * PI));
    alpha = sin(rise * PI) * (0.05 + 0.14 * uBloom);
    worldSize = 0.018 + dSeed * 0.022;
  } else {
    // 30,000 turquoise dappled sunlight caustics beneath pond surface!
    int cid = id - 350000;
    vec2 c2 = hash21(float(cid) * 0.157 + 12.1);
    float rad = 0.5 + sqrt(c2.x) * 14.0;
    float az = c2.y * TAU;
    worldPos = vec3(
      cos(az) * rad + sin(uTime * 0.28 + dSeed * 20.0) * 0.2 * uMotion,
      -0.18 - dSeed * 2.4,
      sin(az) * rad + cos(uTime * 0.22 + dSeed * 15.0) * 0.2 * uMotion
    );
    col = mix(vec3(0.06, 0.34, 0.34), vec3(0.28, 0.68, 0.58), 1.0 - dSeed);
    alpha = 0.09 + 0.08 * sin(uTime * 0.9 + dSeed * 30.0);
    worldSize = 0.032;
  }

  float camDist = length(uCamPos - worldPos);
  float nearFade = smoothstep(0.55, 1.85, camDist);
  float ptPx = clamp(worldSize * uPxFactor / max(0.3, camDist), 1.2, 34.0);
  vDigit = pickDigit(dSeed, v, uTime, uMotion);
  vColor = col;
  vPointPx = ptPx;
  vAlpha = alpha * nearFade;
  vCamDist = camDist;

  gl_PointSize = ptPx;
  gl_Position = uViewProj * vec4(worldPos, 1.0);
}
`;

// -----------------------------------------------------------------------------
// SHARED FRAGMENT SHADER — Silk dot from afar -> Razor-sharp full-color SDF digits zoomed in!
// -----------------------------------------------------------------------------
export const SILK_DIGIT_FRAG = `#version 300 es
precision highp float;

uniform sampler2D uSdfAtlas;
uniform float uAdditive;

in float vDigit;
in vec3 vColor;
in float vPointPx;
in float vAlpha;
in float vCamDist;

out vec4 outColor;

void main() {
  vec2 pc = gl_PointCoord;
  float dCenter = length(pc - 0.5) * 2.0;

  // Seamless zoom reveal:
  //   <= 4.2px (wide view): creamy photographic silk dot (zero visible digits!)
  //   4.2..11.5px (mid zoom): crystalline numeral texture awakens
  //   >= 11.5px (deep zoom): razor-sharp Euclidean SDF digits 0–9!
  float reveal = smoothstep(4.2, 11.5, vPointPx);
  float silkDisc = smoothstep(1.0, 0.14, dCenter);

  float mask = silkDisc;
  if (reveal > 0.01) {
    vec2 localUv = clamp(pc, 0.03, 0.97);
    float atlasU = (floor(vDigit + 0.5) + localUv.x) * 0.1;
    float sd = texture(uSdfAtlas, vec2(atlasU, 1.0 - localUv.y)).r;
    float fw = clamp(fwidth(sd) * 0.85, 0.025, 0.22);
    float glyphAlpha = smoothstep(0.45 - fw, 0.45 + fw, sd);
    mask = mix(silkDisc, glyphAlpha, reveal);
  }

  float a = mask * vAlpha;
  vec3 col = vColor;

  if (uAdditive > 0.5) {
    if (a < 0.006) discard;
    outColor = vec4(col * a, a);
  } else {
    if (mask < 0.34) discard;
    // Natural cool morning pond mist recedes distant pads & horizon ripples softly
    vec3 fogCol = vec3(0.068, 0.165, 0.185);
    float fog = smoothstep(11.0, 32.0, vCamDist) * 0.72;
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
  // Soft sunlit halation around golden sunlight, water sparkles, and luminous pearl petal rims
  float soft = smoothstep(0.58, 1.28, lum);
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

  vec3 hdr = sceneCol + bloomCol * 0.30;
  vec3 mapped = acesToneMap(hdr * 1.04);

  // Subtle natural golden-hour split-tone (cool pond shadows, warm sunlit highlights)
  float lum = dot(mapped, vec3(0.2126, 0.7152, 0.0722));
  mapped = clamp(mapped + vec3(-0.008, 0.004, 0.010) * (1.0 - lum) * 0.6 + vec3(0.012, 0.006, -0.006) * lum * 0.6, 0.0, 1.0);

  // Delicate photographic vignette
  float vig = smoothstep(1.08, 0.30, length(fromC * vec2(1.02, 1.12)));
  mapped *= mix(0.78, 1.0, vig);

  // Clean anti-banding dither
  mapped = clamp(mapped + (hash12(gl_FragCoord.xy + fract(uTime * 0.37) * 100.0) - 0.5) * 0.005, 0.0, 1.0);

  outColor = vec4(pow(max(mapped, vec3(0.0)), vec3(1.0 / 2.2)), 1.0);
}
`;
