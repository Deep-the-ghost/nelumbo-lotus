// Custom GLSL ES 3.00 shaders for the Lotus in Numerals WebGL2 engine.
// Includes:
//  1) Backdrop atmosphere shader (multi-radial moonlit pond gradient + dither)
//  2) Main SDF numeral shader (GPU hinged bloom, subsurface scattering, Fresnel,
//     3 live OKLCH-calibrated palettes, mathematical digit cycling, water reflection mode)
//  3) Luminous additive ambient shader (pollen, dew sparkles, caustics, depth mist)
//  4) HDR Bloom bright-pass, separable Gaussian blur, ACES filmic composite + grain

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
uniform float uElevation; // camera pitch factor (0 low under leaves -> 1 overhead)
uniform vec3 uThemeWeights; // x: Nocturne, y: Blueprint, z: Porcelain

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

void main() {
  vec2 uv = vUv;
  float drift = sin(uTime * 0.08) * 0.03;

  // Nocturne — Velvet deep abyssal teal-slate pond sky (LINEAR light)
  vec3 nDeep = vec3(0.0006, 0.0016, 0.0032);
  vec3 nHorizon = vec3(0.0028, 0.0074, 0.0132);
  vec3 nMoon = vec3(0.014, 0.028, 0.040);
  vec3 nRose = vec3(0.028, 0.007, 0.017);
  float hBand = exp(-pow((uv.y - (0.44 + uElevation * 0.12)) * 2.4, 2.0));
  float moonSpot = exp(-dot((uv - vec2(0.55 + drift, 0.56)) * vec2(1.2, 1.5), (uv - vec2(0.55 + drift, 0.56)) * vec2(1.2, 1.5)) * 2.8);
  float bloomWarmth = exp(-dot((uv - vec2(0.52, 0.50)) * vec2(1.4, 1.5), (uv - vec2(0.52, 0.50)) * vec2(1.4, 1.5)) * 4.0) * uBloom;
  vec3 colNocturne = mix(nDeep, nHorizon, clamp(uv.y * 0.55 + hBand * 0.72, 0.0, 1.0));
  colNocturne += nMoon * moonSpot * 0.58;
  colNocturne += nRose * bloomWarmth * 0.28;

  // Blueprint — Architectural Prussian slate drafting plate (LINEAR light)
  vec3 bDeep = vec3(0.0014, 0.0052, 0.0145);
  vec3 bMid = vec3(0.0048, 0.0155, 0.0345);
  vec3 bGlow = vec3(0.014, 0.040, 0.072);
  vec3 colBlueprint = mix(bDeep, bMid, hBand * 0.75 + uv.y * 0.25);
  colBlueprint += bGlow * moonSpot * 0.52;
  // Subtle architectural grid watermark in background
  vec2 gUv = uv * vec2(16.0, 9.0);
  vec2 grid = abs(fract(gUv - 0.5) - 0.5) / max(fwidth(gUv), vec2(0.001));
  float gLine = 1.0 - min(min(grid.x, grid.y), 1.0);
  colBlueprint += vec3(0.012, 0.032, 0.056) * gLine * 0.38;

  // Porcelain — Warm alabaster botanical print paper (LINEAR light)
  vec3 pBase = vec3(0.865, 0.842, 0.798);
  vec3 pWarm = vec3(0.920, 0.900, 0.864);
  vec3 pEdge = vec3(0.775, 0.742, 0.692);
  float pVig = smoothstep(0.15, 1.1, length((uv - 0.5) * vec2(1.1, 1.0)));
  vec3 colPorcelain = mix(pWarm, pBase, smoothstep(0.1, 0.9, uv.y));
  colPorcelain = mix(colPorcelain, pEdge, pVig * 0.65);

  vec3 col = colNocturne * uThemeWeights.x
           + colBlueprint * uThemeWeights.y
           + colPorcelain * uThemeWeights.z;

  // Tiny anti-banding dither (critical for silky dark gradients!)
  col += (hash21(gl_FragCoord.xy + fract(uTime * 0.01)) - 0.5) * mix(0.0008, 0.004, uThemeWeights.z);
  outColor = vec4(col, 1.0);
}
`;

export const NUMERAL_VERT = `#version 300 es
precision highp float;

// Unit quad corner (-0.5..+0.5)
layout(location = 0) in vec2 aCorner;
// Per-instance attributes (divisor = 1)
layout(location = 1) in vec3 aPos;
layout(location = 2) in vec3 aNormal;
layout(location = 3) in vec3 aTangent;
layout(location = 4) in vec4 aMeta;    // (partType, size, vCoord, uCoord)
layout(location = 5) in vec4 aPivot;   // (pivotX, pivotY, pivotZ, azimuth)
layout(location = 6) in vec4 aAnim;    // (digitSeed, openAngle, closedAngle, phase)
layout(location = 7) in vec4 aExtra;   // (whorlNorm, digitCode, toneBias, specialFlag)
layout(location = 8) in vec4 aMisc;    // (curlAmount, twistAngle, auxParam)

uniform mat4 uViewProj;
uniform vec3 uCamPos;
uniform float uTime;
uniform float uMotion;       // 0.0 if prefers-reduced-motion else 1.0
uniform float uBloom;        // 0.0 closed bud -> 1.0 full bloom
uniform float uIsReflection; // 0.0 normal pass, 1.0 planar mirrored water reflection
uniform float uDensityScale; // subtle scale boost / trim from user studio control
uniform int uGlyphMode;      // 0: digits 0-9, 1: binary 0-1, 2: fibonacci 1/2/3/5/8, 3: primes 2/3/5/7
uniform float uFocusDist;

out vec2 vCorner;
out float vDigit;
out vec3 vWorldPos;
out vec3 vNormal;
out float vPart;
out float vVCoord;
out float vUCoord;
out float vWhorl;
out float vToneBias;
out float vFlag;
out float vSeed;
out float vBloomLocal;
out float vCamDist;
out float vGraze;

vec3 swayOffset(float y, float t, float motion) {
  float h = clamp((y + 0.2) / 2.25, 0.0, 1.25);
  float s = h * h;
  return vec3(
    sin(t * 0.58) * 0.055 * s + sin(t * 1.15 + y * 0.7) * 0.015 * s,
    0.0,
    cos(t * 0.43) * 0.038 * s
  ) * motion;
}

float chooseDigit(float rawDigit, float seed, float vCoord, float phase, float time, float motion, int mode) {
  // Subtle mathematical shimmer wave traveling base-to-tip
  float cycle = floor(time * 0.85 * motion + seed * 19.0 - vCoord * 3.5 + phase * 0.6);
  float d = mod(rawDigit + max(0.0, mod(cycle, 10.0)) * step(0.84, fract(sin(seed * 91.7 + floor(time * 0.65 * motion)) * 43758.5)), 10.0);

  if (mode == 1) {
    return mod(floor(d), 2.0);
  } else if (mode == 2) {
    float idx = mod(floor(d), 5.0);
    if (idx < 0.5) return 1.0;
    if (idx < 1.5) return 2.0;
    if (idx < 2.5) return 3.0;
    if (idx < 3.5) return 5.0;
    return 8.0;
  } else if (mode == 3) {
    float idx = mod(floor(d), 4.0);
    if (idx < 0.5) return 2.0;
    if (idx < 1.5) return 3.0;
    if (idx < 2.5) return 5.0;
    return 7.0;
  }
  return clamp(floor(d), 0.0, 9.0);
}

void main() {
  float partType = aMeta.x;
  float size = aMeta.y * uDensityScale;
  float vCoord = aMeta.z;
  float uCoord = aMeta.w;
  float az = aPivot.w;
  float seed = aAnim.x;
  float openAngle = aAnim.y;
  float closedAngle = aAnim.z;
  float phase = aAnim.w;
  float whorlNorm = aExtra.x;
  float digitCode = aExtra.y;
  float toneBias = aExtra.z;
  float flag = aExtra.w;
  float curlAmount = aMisc.x;
  float twistAngle = aMisc.y;

  vec3 worldPos;
  vec3 worldN;
  vec3 worldT;
  float localBloom = 1.0;

  if (partType < 1.5) {
    // PETAL (0) or STAMEN (1): GPU hinged bloom articulation around receptacle ring!
    float isStamen = step(0.5, partType);
    // Natural outer-to-inner botanical bloom wave with subtle golden-angle stagger
    float delay = mix(whorlNorm * 0.44, 0.52 + (whorlNorm - 0.72) * 0.45, isStamen);
    delay += (sin(az * 2.0 + phase) * 0.035 + 0.035);
    float raw = clamp((uBloom - delay * 0.62) / max(0.2, 1.0 - delay * 0.62), 0.0, 1.0);
    // Smooth organic deceleration with subtle breath
    localBloom = mix(raw * raw * (3.0 - 2.0 * raw), 1.0 - pow(1.0 - raw, 3.0), 0.42);

    float breath = (sin(uTime * 0.92 + phase + az * 1.5) * 0.024 + sin(uTime * 1.65 + vCoord * 2.4 + phase) * 0.012) * uMotion * (0.35 + 0.65 * localBloom);
    float reflex = curlAmount * localBloom * pow(max(vCoord, 0.0), 2.35);
    float theta = mix(closedAngle, openAngle, localBloom) + breath + reflex;

    // Slight tip peeling outward on outer/mid whorls as they open
    vec3 lp = aPos;
    lp.z += curlAmount * 0.20 * localBloom * pow(max(vCoord, 0.0), 2.6);

    float ct = cos(theta), st = sin(theta);
    // Hinge rotation: tilts +Y upward into +Z outward radial
    vec3 rp = vec3(lp.x, lp.y * ct - lp.z * st, lp.y * st + lp.z * ct);
    vec3 rn = vec3(aNormal.x, aNormal.y * ct - aNormal.z * st, aNormal.y * st + aNormal.z * ct);
    vec3 rt = vec3(aTangent.x, aTangent.y * ct - aTangent.z * st, aTangent.y * st + aTangent.z * ct);

    // Subtle organic petal twist around vertical axis
    float cw = cos(twistAngle), sw = sin(twistAngle);
    rp = vec3(rp.x * cw - rp.z * sw, rp.y, rp.x * sw + rp.z * cw);
    rn = vec3(rn.x * cw - rn.z * sw, rn.y, rn.x * sw + rn.z * cw);
    rt = vec3(rt.x * cw - rt.z * sw, rt.y, rt.x * sw + rt.z * cw);

    // Map local (T, Y, R) into world space around pivot azimuth
    float ca = cos(az), sa = sin(az);
    vec3 R = vec3(ca, 0.0, sa);
    vec3 T = vec3(-sa, 0.0, ca);

    worldPos = aPivot.xyz + T * rp.x + vec3(0.0, rp.y, 0.0) + R * rp.z;
    worldPos += swayOffset(worldPos.y, uTime, uMotion);
    worldN = normalize(T * rn.x + vec3(0.0, rn.y, 0.0) + R * rn.z);
    worldT = normalize(T * rt.x + vec3(0.0, rt.y, 0.0) + R * rt.z);
  } else if (partType < 2.5) {
    // SEED POD (2): gently sways attached to stem apex
    worldPos = aPos + swayOffset(aPos.y, uTime, uMotion);
    worldN = normalize(aNormal);
    worldT = normalize(aTangent);
    localBloom = uBloom;
  } else if (partType < 3.5) {
    // STEM / PETIOLE / ROOT (3): sways smoothly from base into head
    worldPos = aPos + swayOffset(aPos.y, uTime, uMotion);
    worldN = normalize(aNormal);
    worldT = normalize(aTangent);
    localBloom = uBloom;
  } else if (partType < 4.5) {
    // LOTUS PADS (4): gentle pond bobbing & edge flutter
    float bob = sin(uTime * 0.72 + phase) * 0.028 * uMotion;
    float edgeWave = sin(uTime * 1.15 + az * 3.0 + phase) * 0.018 * pow(vCoord, 1.8) * uMotion;
    worldPos = aPos + vec3(0.0, bob + edgeWave, 0.0);
    if (whorlNorm > 0.5) {
      // Aerial elevated pads sway gently with wind
      worldPos += swayOffset(aPos.y * 0.65, uTime * 0.9, uMotion) * 0.6;
    }
    worldN = normalize(aNormal);
    worldT = normalize(aTangent);
    localBloom = uBloom;
  } else {
    // WATER RIPPLES (5): concentric expanding geodesic wave rings
    float rad = aMisc.z;
    float wave1 = sin(rad * 2.8 - uTime * 1.65 * uMotion) * 0.024 * exp(-rad * 0.14);
    float wave2 = sin(rad * 5.2 - uTime * 2.35 * uMotion + az * 2.0) * 0.008 * exp(-rad * 0.18);
    float bloomPulse = sin(rad * 2.0 - uBloom * 8.0) * 0.018 * exp(-rad * 0.22) * (1.0 - abs(uBloom * 2.0 - 1.0));
    worldPos = aPos + vec3(0.0, wave1 + wave2 + bloomPulse, 0.0);
    worldN = normalize(vec3(-cos(az) * (wave1 * 1.8), 1.0, -sin(az) * (wave1 * 1.8)));
    worldT = normalize(aTangent);
    localBloom = uBloom;
  }

  // Planar water reflection flip & concentric ripple distortion
  if (uIsReflection > 0.5) {
    if (worldPos.y < 0.01 || partType > 4.5) {
      gl_Position = vec4(2.0, 2.0, 2.0, 1.0); // clip below water & skip water plane
      return;
    }
    float distR = length(worldPos.xz);
    float rip = sin(distR * 4.5 - uTime * 1.9 * uMotion) * 0.032 + cos(worldPos.z * 6.0 + uTime * 1.4 * uMotion) * 0.018;
    worldPos.x += rip * (0.4 + 0.6 * clamp(worldPos.y * 0.4, 0.0, 1.0));
    worldPos.z += rip * 0.7;
    worldPos.y = -worldPos.y * 0.96 - 0.015;
    worldN = vec3(worldN.x, -worldN.y, worldN.z);
  }

  // Orientation basis: surface-tangent digits with slight camera-facing lift at extreme grazing angles!
  vec3 toCam = normalize(uCamPos - worldPos);
  vec3 rawCamRight = cross(vec3(0.0, 1.0, 0.0), toCam);
  float camRightLen = length(rawCamRight);
  vec3 camRight = camRightLen > 0.01 ? rawCamRight / camRightLen : vec3(1.0, 0.0, 0.0);
  vec3 camUp = normalize(cross(toCam, camRight));

  vec3 quadRight;
  vec3 quadUp;
  float ndotv = dot(worldN, toCam);
  float absNV = abs(ndotv);
  // Flip normal for double-sided readability & lighting when viewed from underneath leaves / inside petals
  vec3 effN = ndotv < 0.0 ? -worldN : worldN;

  if (partType > 0.5 && partType < 1.5) {
    // Stamens & anthers billboard cleanly so golden pollen crown gleams from every angle!
    quadRight = camRight;
    quadUp = camUp;
  } else if (partType > 4.5) {
    // Water ripples lie flat along the pond plane facing up
    quadUp = normalize(worldT);
    vec3 rawWR = cross(quadUp, worldN);
    quadRight = length(rawWR) > 0.01 ? normalize(rawWR) : camRight;
    if (dot(quadRight, camRight) < 0.0) quadRight = -quadRight;
  } else {
    // Surface-aligned digits curving sculpturally around petals, leaves, stem & seed pod!
    vec3 surfUp = normalize(worldT);
    vec3 rawSR = cross(surfUp, effN);
    vec3 surfRight = length(rawSR) > 0.01 ? normalize(rawSR) : camRight;
    // At razor-thin grazing edges, smoothly blend partially toward billboard so silhouettes never vanish!
    float grazeLift = smoothstep(0.32, 0.02, absNV) * 0.48;
    quadRight = normalize(mix(surfRight, camRight, grazeLift));
    quadUp = normalize(mix(surfUp, camUp, grazeLift));
  }

  float camDist = length(uCamPos - worldPos);
  // Subtle optical depth-of-field bokeh softening size swell away from focal plane
  float coc = clamp(abs(camDist - uFocusDist) / 9.5, 0.0, 1.0);
  float finalSize = size * (1.0 + coc * 0.14);
  if (partType > 0.5 && partType < 1.5 && flag > 3.5) {
    finalSize *= 1.12;
  }

  vec3 offset = quadRight * (aCorner.x * finalSize) + quadUp * (aCorner.y * finalSize);
  vec3 finalPos = worldPos + offset;

  vCorner = aCorner;
  vDigit = chooseDigit(digitCode, seed, vCoord, phase, uTime, uMotion, uGlyphMode);
  vWorldPos = worldPos;
  vNormal = effN;
  vPart = partType;
  vVCoord = vCoord;
  vUCoord = uCoord;
  vWhorl = whorlNorm;
  vToneBias = toneBias;
  vFlag = flag;
  vSeed = seed;
  vBloomLocal = localBloom;
  vCamDist = camDist;
  vGraze = absNV;

  gl_Position = uViewProj * vec4(finalPos, 1.0);
}
`;

export const NUMERAL_FRAG = `#version 300 es
precision highp float;

in vec2 vCorner;
in float vDigit;
in vec3 vWorldPos;
in vec3 vNormal;
in float vPart;
in float vVCoord;
in float vUCoord;
in float vWhorl;
in float vToneBias;
in float vFlag;
in float vSeed;
in float vBloomLocal;
in float vCamDist;
in float vGraze;

uniform sampler2D uSdfAtlas;
uniform vec3 uCamPos;
uniform float uTime;
uniform float uBloom;
uniform float uIsReflection;
uniform float uFocusDist;
uniform vec3 uThemeWeights; // x: Nocturne, y: Blueprint, z: Porcelain

out vec4 outColor;

vec3 shadeNocturne(vec3 basePos, vec3 N, vec3 V, vec3 L, vec3 Lrim) {
  float ndl = max(dot(N, L), 0.0);
  float wrap = clamp((dot(N, L) + 0.42) / 1.42, 0.0, 1.0);
  float fresnel = pow(1.0 - max(dot(N, V), 0.0), 2.8);
  // Transmitted backlit subsurface scattering when light passes through thin lotus petals/leaves!
  float sss = pow(clamp(dot(V, -L) * 0.55 + 0.45, 0.0, 1.0), 2.4) * (0.4 + 0.6 * (1.0 - vGraze * 0.45));
  vec3 H = normalize(L + V);
  float spec = pow(max(dot(N, H), 0.0), 36.0);
  float rimLight = max(dot(N, Lrim), 0.0) * fresnel;

  vec3 col = vec3(0.0);

  if (vPart < 0.5) {
    // PETAL & CALYX SEPAL
    if (vFlag > 6.5 && vFlag < 7.5) {
      // Calyx sepal: muted bronze-sage transitioning to dusky plum tip
      vec3 baseC = vec3(0.11, 0.24, 0.19);
      vec3 tipC = vec3(0.46, 0.20, 0.29);
      vec3 albedo = mix(baseC, tipC, smoothstep(0.15, 0.92, vVCoord));
      col = albedo * (0.34 + 0.72 * wrap) + vec3(0.55, 0.78, 0.68) * rimLight * 0.45;
      col += albedo * sss * 0.35;
    } else {
      // Sacred Lotus Petal: deep rosewood heart -> blush-rose belly -> translucent pearl ivory crest!
      vec3 innerBase = vec3(0.26, 0.024, 0.088);
      vec3 midBlush = mix(vec3(0.68, 0.16, 0.32), vec3(0.86, 0.48, 0.60), vWhorl * 0.55);
      vec3 pearlTip = vec3(1.00, 0.84, 0.89);
      vec3 heartGlow = vec3(1.02, 0.66, 0.22); // warm golden bounce from stamens near base!

      vec3 albedo = mix(innerBase, midBlush, smoothstep(0.0, 0.55, vVCoord));
      albedo = mix(albedo, pearlTip, smoothstep(0.55, 1.0, vVCoord));
      // Inner whorls pick up warm golden pollen radiance near their bases
      albedo = mix(albedo, heartGlow, vWhorl * (1.0 - smoothstep(0.0, 0.46, vVCoord)) * 0.55 * vBloomLocal);

      float isMargin = step(1.5, vFlag) * step(vFlag, 2.5);
      float isKeel = step(2.5, vFlag) * step(vFlag, 3.5);
      float isVein = step(0.5, vFlag) * step(vFlag, 1.5);

      albedo *= (1.0 + vToneBias * 0.35);
      col = albedo * (0.30 + 0.76 * wrap);
      // Warm translucent rose subsurface scattering
      col += vec3(0.96, 0.36, 0.55) * sss * (0.28 + 0.32 * vVCoord);
      // Subtle specular & pearl rim luminescence
      col += vec3(1.0, 0.94, 0.96) * spec * 0.42;
      col += mix(vec3(0.82, 0.92, 0.96), vec3(1.0, 0.86, 0.92), vVCoord) * fresnel * (0.36 + 0.25 * isMargin);
      // Brighter razor-crisp margin, keel & rib highlights (delicate sheen, never blown out!)
      col *= (1.0 + isMargin * 0.16 + isKeel * 0.10 + isVein * 0.08);
    }
  } else if (vPart < 1.5) {
    // STAMEN FILAMENTS & ANTHERS
    float isAnther = step(3.5, vFlag);
    vec3 filBase = vec3(0.62, 0.34, 0.09);
    vec3 filMid = vec3(0.92, 0.66, 0.24);
    vec3 antherGlow = vec3(1.12, 0.90, 0.44); // rich warm saffron gold bloom trigger!
    vec3 albedo = mix(filBase, filMid, vVCoord);
    col = mix(albedo * (0.48 + 0.52 * wrap), antherGlow * (0.85 + 0.22 * sin(uTime * 1.4 + vSeed * 12.0)), isAnther);
    col *= (0.72 + 0.36 * vBloomLocal);
  } else if (vPart < 2.5) {
    // SEED POD / RECEPTACLE
    float isSeed = step(4.5, vFlag) * step(vFlag, 5.5);
    float isRim = step(1.5, vFlag) * step(vFlag, 2.5);
    vec3 podSide = mix(vec3(0.16, 0.32, 0.24), vec3(0.45, 0.62, 0.42), vVCoord);
    vec3 podTop = mix(vec3(0.42, 0.52, 0.28), vec3(0.78, 0.66, 0.32), clamp(vToneBias + 0.4, 0.0, 1.0));
    vec3 albedo = mix(podSide, podTop, step(0.95, vVCoord));
    col = albedo * (0.34 + 0.72 * wrap) + vec3(0.95, 0.84, 0.45) * rimLight * 0.35;
    if (isSeed > 0.5) {
      col = vec3(1.18, 0.96, 0.48); // luminous Fibonacci seed pearls!
    } else if (isRim > 0.5) {
      col *= 1.24;
    }
  } else if (vPart < 3.5) {
    // STEM, PETIOLES & ROOTS
    float isNode = step(5.5, vFlag);
    float aboveWater = smoothstep(-0.35, 0.25, basePos.y);
    vec3 rootC = vec3(0.012, 0.042, 0.046);
    vec3 stemC = mix(vec3(0.028, 0.095, 0.068), vec3(0.085, 0.255, 0.175), clamp(basePos.y * 0.45, 0.0, 1.0));
    vec3 albedo = mix(rootC, stemC, aboveWater);
    col = albedo * (0.32 + 0.76 * wrap) + vec3(0.48, 0.76, 0.68) * rimLight * 0.58 * aboveWater;
    col *= (1.0 + isNode * 0.38);
  } else if (vPart < 4.5) {
    // FLOATING & AERIAL LOTUS PADS (dramatic backlit emerald veins from underneath!)
    float isVein = step(0.5, vFlag) * step(vFlag, 1.5);
    float isRim = step(1.5, vFlag) * step(vFlag, 2.5);
    vec3 innerSage = vec3(0.022, 0.072, 0.056);
    vec3 outerJade = vec3(0.065, 0.225, 0.165);
    vec3 rimMint = vec3(0.36, 0.68, 0.55);
    vec3 veinLight = vec3(0.22, 0.54, 0.42);
    vec3 albedo = mix(innerSage, outerJade, smoothstep(0.0, 0.85, vVCoord));
    albedo = mix(albedo, veinLight, isVein * 0.62);
    albedo = mix(albedo, rimMint, isRim * 0.68);
    // Underside backlit translucency makes the opening low-angle shot GLOW like stained glass!
    float underGlow = smoothstep(0.3, -0.4, vNormal.y) * 0.0 + (1.0 - smoothstep(0.0, 2.2, vCamDist * 0.3));
    col = albedo * (0.30 + 0.72 * wrap + underGlow * 0.08);
    col += vec3(0.32, 0.68, 0.56) * sss * (0.35 + 0.35 * isVein);
    col += vec3(0.75, 0.92, 0.86) * spec * 0.26;
    col += vec3(0.64, 0.88, 0.80) * fresnel * (0.28 + 0.30 * isRim);
    // Faint warm bounce under aerial pads from blooming lotus above!
    float petalBounce = exp(-length(basePos.xz) * 0.52) * vBloomLocal * 0.22;
    col += vec3(0.88, 0.52, 0.62) * petalBounce * smoothstep(0.4, 1.5, basePos.y);
  } else {
    // CONCENTRIC WATER RIPPLES (linear light)
    float rad = length(basePos.xz);
    float ringWave = 0.5 + 0.5 * sin(rad * 2.8 - uTime * 1.65);
    vec3 deepWater = vec3(0.008, 0.028, 0.044);
    vec3 crestWater = vec3(0.042, 0.115, 0.145);
    vec3 bloomReflect = mix(vec3(0.42, 0.09, 0.19), vec3(0.66, 0.42, 0.14), exp(-rad * 0.55));
    float reflAmt = exp(-rad * 0.25) * (0.24 + 0.58 * uBloom) * (0.50 + 0.50 * ringWave);
    col = mix(deepWater, crestWater, ringWave * 0.68);
    col = mix(col, bloomReflect, reflAmt * 0.66);
    col += vec3(0.14, 0.34, 0.42) * fresnel * 0.42;
  }

  return col;
}

vec3 shadeBlueprint(vec3 basePos, vec3 N, vec3 V, vec3 L) {
  float wrap = clamp((dot(N, L) + 0.5) / 1.5, 0.0, 1.0);
  float fresnel = pow(1.0 - max(dot(N, V), 0.0), 2.2);
  float isEdge = step(1.5, vFlag) * step(vFlag, 2.5);
  float isVein = step(0.5, vFlag) * step(vFlag, 1.5);
  float isAnther = step(3.5, vFlag) * step(vFlag, 4.5);
  float isSeed = step(4.5, vFlag) * step(vFlag, 5.5);

  vec3 col;
  if (vPart < 0.5) {
    col = mix(vec3(0.05, 0.20, 0.40), vec3(0.32, 0.60, 0.78), vVCoord * 0.78 + vWhorl * 0.22);
    col *= (0.34 + 0.58 * wrap + isEdge * 0.24 + isVein * 0.12);
    col += vec3(0.20, 0.48, 0.68) * fresnel * 0.26;
  } else if (vPart < 1.5) {
    col = mix(vec3(0.58, 0.36, 0.08), vec3(0.95, 0.68, 0.28), max(vVCoord, isAnther));
  } else if (vPart < 2.5) {
    col = isSeed > 0.5 ? vec3(0.95, 0.66, 0.24) : vec3(0.22, 0.46, 0.64) * (0.40 + 0.55 * wrap);
  } else if (vPart < 4.5) {
    col = mix(vec3(0.05, 0.16, 0.26), vec3(0.18, 0.42, 0.58), vVCoord * 0.55 + isVein * 0.30 + isEdge * 0.32);
    col *= (0.36 + 0.56 * wrap);
  } else {
    float rad = length(basePos.xz);
    float ring = 0.5 + 0.5 * sin(rad * 2.8 - uTime * 1.65);
    col = mix(vec3(0.03, 0.10, 0.18), vec3(0.14, 0.34, 0.48), ring * 0.5 + exp(-rad * 0.3) * 0.28);
  }
  return col;
}

vec3 shadePorcelain(vec3 basePos, vec3 N, vec3 V, vec3 L) {
  float wrap = clamp((dot(N, L) + 0.55) / 1.55, 0.0, 1.0);
  float isEdge = step(1.5, vFlag) * step(vFlag, 2.5);
  float isVein = step(0.5, vFlag) * step(vFlag, 1.5);
  float isAnther = step(3.5, vFlag) * step(vFlag, 4.5);
  float isSeed = step(4.5, vFlag) * step(vFlag, 5.5);

  // Inverted museum copperplate botanical print on warm alabaster paper!
  vec3 col;
  if (vPart < 0.5) {
    if (vFlag > 6.5 && vFlag < 7.5) {
      col = mix(vec3(0.18, 0.28, 0.22), vec3(0.42, 0.16, 0.24), vVCoord);
    } else {
      vec3 deepCarmine = vec3(0.42, 0.08, 0.20);
      vec3 roseInk = vec3(0.68, 0.20, 0.36);
      vec3 softBlush = vec3(0.76, 0.42, 0.54);
      col = mix(deepCarmine, roseInk, vVCoord * 0.65 + (1.0 - wrap) * 0.25);
      col = mix(col, softBlush, vVCoord * 0.35 * wrap);
      col *= (0.72 + 0.28 * (1.0 - isEdge * 0.4 - isVein * 0.2));
    }
  } else if (vPart < 1.5) {
    col = mix(vec3(0.56, 0.30, 0.04), vec3(0.76, 0.46, 0.08), max(vVCoord, isAnther));
  } else if (vPart < 2.5) {
    col = isSeed > 0.5 ? vec3(0.72, 0.42, 0.04) : mix(vec3(0.16, 0.30, 0.24), vec3(0.32, 0.40, 0.20), vVCoord);
  } else if (vPart < 4.5) {
    col = mix(vec3(0.08, 0.24, 0.19), vec3(0.20, 0.42, 0.34), vVCoord * 0.5 + (1.0 - wrap) * 0.2);
    col *= (1.0 - isEdge * 0.25 - isVein * 0.18);
  } else {
    float rad = length(basePos.xz);
    float ring = 0.5 + 0.5 * sin(rad * 2.8 - uTime * 1.65);
    col = mix(vec3(0.52, 0.58, 0.58), vec3(0.22, 0.32, 0.36), ring * 0.45 + exp(-rad * 0.28) * 0.35);
  }
  return col;
}

void main() {
  // Clamp local UV strictly inside single digit cell (prevents linear filter atlas bleeding!)
  vec2 localUv = clamp(vCorner + 0.5, 0.04, 0.96);
  float atlasU = (floor(vDigit + 0.5) + localUv.x) * 0.1;
  float sd = texture(uSdfAtlas, vec2(atlasU, localUv.y)).r;

  // Screen-space derivative anti-aliasing + crisp stroke preservation at distance
  float coc = clamp(abs(vCamDist - uFocusDist) / 11.0, 0.0, 1.0);
  float fw = clamp(fwidth(sd) * 0.78, 0.015, 0.16) + coc * 0.028;
  float threshold = 0.39 - coc * 0.03;
  float alpha = smoothstep(threshold - fw, threshold + fw, sd);

  if (alpha < 0.28) discard;

  vec3 N = normalize(vNormal);
  vec3 V = normalize(uCamPos - vWorldPos);
  // Dual-key cinematic museum lighting: warm moonlit upper-right key + cool teal under-fill rim
  vec3 Lkey = normalize(vec3(0.45, 0.78, 0.42));
  vec3 Lrim = normalize(vec3(-0.62, 0.18, -0.76));

  vec3 col = shadeNocturne(vWorldPos, N, V, Lkey, Lrim) * uThemeWeights.x
           + shadeBlueprint(vWorldPos, N, V, Lkey) * uThemeWeights.y
           + shadePorcelain(vWorldPos, N, V, Lkey) * uThemeWeights.z;

  // Subtle planar mirror reflection attenuation, tint & horizon fade
  if (uIsReflection > 0.5) {
    float depthFade = exp(-abs(vWorldPos.y) * 0.36);
    float radFade = exp(-length(vWorldPos.xz) * 0.08);
    float reflStrength = depthFade * radFade * (uThemeWeights.z > 0.5 ? 0.34 : 0.62);
    vec3 pondTint = vec3(0.0020, 0.0060, 0.0110) * uThemeWeights.x
                  + vec3(0.0018, 0.0075, 0.0185) * uThemeWeights.y
                  + vec3(0.82, 0.80, 0.76) * uThemeWeights.z;
    col = mix(pondTint, col, reflStrength);
  }

  // Atmospheric depth fog smoothly recedes far water digits & background pads
  vec3 fogColor = vec3(0.0025, 0.0070, 0.0125) * uThemeWeights.x
                + vec3(0.0022, 0.0095, 0.0215) * uThemeWeights.y
                + vec3(0.865, 0.842, 0.798) * uThemeWeights.z;
  float fogStart = vPart > 4.5 ? 3.8 : 7.5;
  float fogEnd = vPart > 4.5 ? 14.5 : 22.0;
  float fogAmt = smoothstep(fogStart, fogEnd, vCamDist);
  if (vPart > 4.5) {
    float edgeFade = smoothstep(13.5, 6.0, length(vWorldPos.xz));
    fogAmt = max(fogAmt, 1.0 - edgeFade);
  }
  col = mix(col, fogColor, clamp(fogAmt * 0.92, 0.0, 0.95));

  outColor = vec4(col, alpha);
}
`;

export const AMBIENT_VERT = `#version 300 es
precision highp float;

layout(location = 0) in vec2 aCorner;
layout(location = 1) in vec3 aPos;
layout(location = 2) in vec3 aNormal;
layout(location = 3) in vec3 aTangent;
layout(location = 4) in vec4 aMeta;
layout(location = 5) in vec4 aPivot;
layout(location = 6) in vec4 aAnim;
layout(location = 7) in vec4 aExtra;
layout(location = 8) in vec4 aMisc;

uniform mat4 uViewProj;
uniform vec3 uCamPos;
uniform float uTime;
uniform float uMotion;
uniform float uBloom;

out vec2 vCorner;
out float vDigit;
out float vFlag;
out float vAlpha;
out float vPhase;

vec3 swayOffset(float y, float t, float motion) {
  float h = clamp((y + 0.2) / 2.25, 0.0, 1.25);
  float s = h * h;
  return vec3(sin(t * 0.58) * 0.055 * s, 0.0, cos(t * 0.43) * 0.038 * s) * motion;
}

void main() {
  float size = aMeta.y;
  float vCoord = aMeta.z;
  float az = aPivot.w;
  float seed = aAnim.x;
  float openAngle = aAnim.y;
  float closedAngle = aAnim.z;
  float phase = aAnim.w;
  float whorlNorm = aExtra.x;
  float digit = aExtra.y;
  float flag = aExtra.w;
  float curlAmount = aMisc.x;
  float twistAngle = aMisc.y;
  float speed = aMisc.z;

  vec3 worldPos = aPos;
  float alpha = 0.5;

  if (flag > 9.5 && flag < 10.5) {
    // DEW on petal tips — follows exact same GPU hinge bloom rig!
    float delay = whorlNorm * 0.44 + (sin(az * 2.0 + phase) * 0.035 + 0.035);
    float raw = clamp((uBloom - delay * 0.62) / max(0.2, 1.0 - delay * 0.62), 0.0, 1.0);
    float localBloom = mix(raw * raw * (3.0 - 2.0 * raw), 1.0 - pow(1.0 - raw, 3.0), 0.42);
    float breath = (sin(uTime * 0.92 + phase + az * 1.5) * 0.024) * uMotion * (0.35 + 0.65 * localBloom);
    float theta = mix(closedAngle, openAngle, localBloom) + breath + curlAmount * localBloom * pow(vCoord, 2.35);
    vec3 lp = aPos;
    lp.z += curlAmount * 0.20 * localBloom * pow(vCoord, 2.6);
    float ct = cos(theta), st = sin(theta);
    vec3 rp = vec3(lp.x, lp.y * ct - lp.z * st, lp.y * st + lp.z * ct);
    float cw = cos(twistAngle), sw = sin(twistAngle);
    rp = vec3(rp.x * cw - rp.z * sw, rp.y, rp.x * sw + rp.z * cw);
    float ca = cos(az), sa = sin(az);
    worldPos = aPivot.xyz + vec3(-sa, 0.0, ca) * rp.x + vec3(0.0, rp.y, 0.0) + vec3(ca, 0.0, sa) * rp.z;
    worldPos += swayOffset(worldPos.y, uTime, uMotion);
    alpha = (0.38 + 0.55 * pow(max(0.0, sin(uTime * 1.8 + phase * 3.0)), 3.0)) * (0.3 + 0.7 * localBloom);
  } else if (flag > 8.5 && flag < 9.5) {
    // GOLDEN POLLEN rising softly from the blooming heart
    float rise = fract(aMeta.z + uTime * 0.045 * speed * uMotion);
    float rDrift = sin(uTime * 0.5 + phase) * 0.16 * uMotion;
    worldPos.x += cos(az) * (rise * 0.75 + rDrift);
    worldPos.z += sin(az) * (rise * 0.75 + rDrift);
    worldPos.y = aPivot.y + 0.25 + rise * 3.6;
    alpha = sin(rise * 3.14159) * (0.10 + 0.34 * uBloom) * (0.65 + 0.35 * sin(uTime * 2.2 + phase));
    size *= (0.75 + 0.45 * sin(rise * 3.14159));
  } else if (flag > 7.5 && flag < 8.5) {
    // SUBMERGED CAUSTICS drifting deep below waterline
    worldPos.x += sin(uTime * 0.35 + phase) * 0.18 * uMotion;
    worldPos.z += cos(uTime * 0.28 + phase) * 0.18 * uMotion;
    alpha = 0.12 + 0.14 * sin(uTime * 1.2 + phase);
  } else {
    // Whisper-subtle atmospheric mist dust & leaf rim dew
    worldPos.y += sin(uTime * 0.28 + phase) * 0.12 * uMotion;
    worldPos.x += cos(uTime * 0.18 + phase) * 0.10 * uMotion;
    alpha = (0.045 + 0.085 * (0.5 + 0.5 * sin(uTime * 0.9 + phase))) * clamp(speed + 0.1, 0.2, 0.85);
  }

  vec3 toCam = normalize(uCamPos - worldPos);
  vec3 rawCR = cross(vec3(0.0, 1.0, 0.0), toCam);
  vec3 camRight = length(rawCR) > 0.01 ? normalize(rawCR) : vec3(1.0, 0.0, 0.0);
  vec3 camUp = normalize(cross(toCam, camRight));

  float camDist = length(uCamPos - worldPos);
  alpha *= smoothstep(0.6, 1.9, camDist) * smoothstep(22.0, 8.0, camDist);

  vCorner = aCorner;
  vDigit = mod(floor(digit + uTime * 0.2 * uMotion * step(0.8, seed)), 10.0);
  vFlag = flag;
  vAlpha = alpha;
  vPhase = phase;

  gl_Position = uViewProj * vec4(worldPos + (camRight * aCorner.x + camUp * aCorner.y) * size, 1.0);
}
`;

export const AMBIENT_FRAG = `#version 300 es
precision highp float;

in vec2 vCorner;
in float vDigit;
in float vFlag;
in float vAlpha;
in float vPhase;

uniform sampler2D uSdfAtlas;
uniform vec3 uThemeWeights;

out vec4 outColor;

void main() {
  vec2 localUv = clamp(vCorner + 0.5, 0.04, 0.96);
  float atlasU = (floor(vDigit + 0.5) + localUv.x) * 0.1;
  float sd = texture(uSdfAtlas, vec2(atlasU, localUv.y)).r;
  // Slightly softer luminous halo around pollen & dew glints
  float glyph = smoothstep(0.32, 0.58, sd);
  float halo = smoothstep(0.55, 0.0, length(vCorner)) * 0.25;
  float mask = clamp(glyph + halo, 0.0, 1.0);
  if (mask < 0.04 || vAlpha < 0.02) discard;

  vec3 col;
  if (vFlag > 9.5 && vFlag < 10.5) {
    // Dew glint pearl-cyan
    col = mix(vec3(0.95, 0.98, 1.25), vec3(0.45, 0.62, 0.68), uThemeWeights.z);
  } else if (vFlag > 8.5 && vFlag < 9.5) {
    // Golden pollen mote
    col = vec3(1.18, 0.90, 0.44) * uThemeWeights.x
        + vec3(0.75, 0.96, 1.15) * uThemeWeights.y
        + vec3(0.76, 0.50, 0.12) * uThemeWeights.z;
  } else if (vFlag > 7.5 && vFlag < 8.5) {
    // Underwater teal caustic
    col = vec3(0.24, 0.68, 0.66) * uThemeWeights.x
        + vec3(0.28, 0.72, 0.92) * uThemeWeights.y
        + vec3(0.20, 0.44, 0.42) * uThemeWeights.z;
  } else {
    // Atmospheric mist dust
    col = vec3(0.62, 0.72, 0.78) * uThemeWeights.x
        + vec3(0.45, 0.78, 0.95) * uThemeWeights.y
        + vec3(0.48, 0.44, 0.40) * uThemeWeights.z;
  }

  outColor = vec4(col * mask * vAlpha, mask * vAlpha);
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
uniform float uThreshold;
out vec4 outColor;
void main() {
  vec3 c = texture(uScene, vUv).rgb;
  float lum = dot(c, vec3(0.2126, 0.7152, 0.0722));
  float soft = smoothstep(uThreshold - 0.18, uThreshold + 0.35, lum);
  outColor = vec4(c * soft, 1.0);
}
`;

export const BLUR_FRAG = `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uTex;
uniform vec2 uDir; // texel offset direction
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
uniform float uBloomStrength;
uniform vec3 uThemeWeights;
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
  // Micro radial chromatic dispersion only near far corners for genuine lens optics
  vec2 fromC = vUv - 0.5;
  float r2 = dot(fromC, fromC);
  float disp = r2 * 0.0022 * (1.0 - uThemeWeights.z);
  vec3 sceneCol;
  sceneCol.r = texture(uScene, vUv + fromC * disp).r;
  sceneCol.g = texture(uScene, vUv).g;
  sceneCol.b = texture(uScene, vUv - fromC * disp).b;

  vec3 bloomCol = texture(uBloomTex, vUv).rgb;
  // Disable heavy additive glow on Porcelain botanical print mode!
  float glowAmt = uBloomStrength * mix(1.0, 0.0, uThemeWeights.z);
  vec3 hdr = sceneCol + bloomCol * glowAmt;

  // ACES filmic tone mapping (dark modes) vs faithful paper preservation (Porcelain)
  vec3 mappedDark = acesToneMap(hdr * 1.02);
  // Subtle cinematic split-tone: deep teal shadows + gentle champagne-warm highlights
  float lum = dot(mappedDark, vec3(0.2126, 0.7152, 0.0722));
  vec3 tealShadow = vec3(-0.008, 0.004, 0.012);
  vec3 warmHigh = vec3(0.012, 0.006, -0.004);
  mappedDark = clamp(mappedDark + tealShadow * (1.0 - lum) * 0.65 + warmHigh * lum * 0.6, 0.0, 1.0);

  vec3 mappedPaper = clamp(hdr, 0.0, 1.0);
  // Gentle curve contrast on paper print
  mappedPaper = pow(mappedPaper, vec3(0.98));

  vec3 col = mix(mappedDark, mappedPaper, uThemeWeights.z);

  // Subtle radial vignette framing the lotus cleanly
  float vig = smoothstep(0.95, 0.30, length(fromC * vec2(1.05, 1.15)));
  col *= mix(mix(0.72, 1.0, vig), mix(0.94, 1.0, vig), uThemeWeights.z);

  // Whisper-fine organic film grain (0.8%) kills gradient banding without speckling darks!
  float grain = (hash12(gl_FragCoord.xy + fract(uTime * 0.73) * 100.0) - 0.5) * 0.008;
  col = clamp(col + grain, 0.0, 1.0);

  // Gamma encode to sRGB for display
  col = pow(max(col, vec3(0.0)), vec3(1.0 / 2.2));
  outColor = vec4(col, 1.0);
}
`;
