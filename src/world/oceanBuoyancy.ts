import * as THREE from 'three';
import { COLLISION_GROUPS, makeCollisionGroups, WORLD } from '../core/config';
import { PhysicsWorld, RAPIER } from '../core/physics';
import type { TextureLibrary } from '../core/textures';
import type { SkyAtmosphere } from '../graphics/sky';

const OCEAN_RADIUS = 14000;
const OCEAN_ANGULAR_SEGS = 96;
const OCEAN_RADIAL_SEGS = 76;

const SHORE_CALM_GLSL = /* glsl */ `
  float sdBox2D(vec2 p, vec4 box) {
    vec2 d = abs(p - box.xy) - box.zw;
    return length(max(d, vec2(0.0))) + min(max(d.x, d.y), 0.0);
  }

  float shoreCalmFactor(vec2 p) {
    float d = sdBox2D(p, uCityBox);
    d = min(d, sdBox2D(p, uAirportBox));
    d = min(d, sdBox2D(p, uPortBox));
    d = min(d, sdBox2D(p, uMilitaryBox));
    d = min(d, sdBox2D(p, uCountryBox));
    float coastCalm = mix(0.16, 1.0, smoothstep(4.0, 96.0, d));

    float dBasin = sdBox2D(p, uPortBasinBox);
    float basinCalm = mix(0.28, 1.0, smoothstep(-10.0, 85.0, dBasin));
    return clamp(coastCalm * basinCalm, 0.16, 1.0);
  }
`;

// Long-wavelength, low-steepness multi-directional ocean swells (all wavelengths >= 117m)
// Shared exactly between OCEAN_VERT, OCEAN_FRAG analytical gradient, and CPU sampleWaveHeight.
const SWELL_CONSTANTS = {
  k1x: 0.049,
  k1z: 0.021,
  w1: 1.12,
  a1: 0.24, // lambda ~ 117.9m
  k2x: 0.022,
  k2z: -0.043,
  w2: 0.92,
  a2: 0.19, // lambda ~ 130.1m
  k3x: -0.031,
  k3z: 0.024,
  w3: -0.74,
  a3: 0.14, // lambda ~ 160.3m
  k4x: 0.014,
  k4z: 0.021,
  w4: 0.54,
  a4: 0.10, // lambda ~ 249.0m
} as const;

const OCEAN_VERT = /* glsl */ `
  uniform float uTime;
  uniform vec4 uCityBox;
  uniform vec4 uAirportBox;
  uniform vec4 uPortBox;
  uniform vec4 uPortBasinBox;
  uniform vec4 uMilitaryBox;
  uniform vec4 uCountryBox;

  varying vec3 vWorldPos;
  varying float vWave;

  ${SHORE_CALM_GLSL}

  void main() {
    // Keep the radial disc smoothly locked to cameraPosition.xz for dense resolution
    // everywhere around the viewer with zero square-grid seams.
    vec4 wp = modelMatrix * vec4(position, 1.0);
    wp.x += cameraPosition.x;
    wp.z += cameraPosition.z;

    float rDist = length(position.xz);
    vec2 p = wp.xz;
    float calm = shoreCalmFactor(p);

    // Distance-attenuate each swell strictly before radial ring spacing reaches Nyquist
    // (lambda / dr >= 2.0 at fadeout), while OCEAN_FRAG retains exact analytical gradients.
    float f1 = smoothstep(620.0, 180.0, rDist);
    float f2 = smoothstep(720.0, 220.0, rDist);
    float f3 = smoothstep(1020.0, 320.0, rDist);
    float f4 = smoothstep(1680.0, 500.0, rDist);

    float h = 0.0;
    h += sin(p.x * 0.049 + p.y * 0.021 + uTime * 1.12) * 0.24 * f1;
    h += sin(p.x * 0.022 - p.y * 0.043 + uTime * 0.92) * 0.19 * f2;
    h += sin(-p.x * 0.031 + p.y * 0.024 - uTime * 0.74) * 0.14 * f3;
    h += sin(p.x * 0.014 + p.y * 0.021 + uTime * 0.54) * 0.10 * f4;
    h *= calm;

    wp.y += h;
    vWave = h;
    vWorldPos = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const OCEAN_FRAG = /* glsl */ `
  precision highp float;

  uniform float uTime;
  uniform vec3 uSunDir;
  uniform vec3 uMoonDir;
  uniform vec3 uSunColor;
  uniform vec3 uZenithColor;
  uniform vec3 uHorizonColor;
  uniform float uNightFactor;
  uniform float uRainIntensity;
  uniform float uCloudCover;
  uniform float uQuality;
  uniform sampler2D uNormalMap;

  uniform vec4 uCityBox;
  uniform vec4 uAirportBox;
  uniform vec4 uPortBox;
  uniform vec4 uPortBasinBox;
  uniform vec4 uPortPiers;
  uniform float uPortPierHalfW;
  uniform vec4 uMilitaryBox;
  uniform vec4 uCountryBox;
  uniform vec4 uBeachInfo;

  varying vec3 vWorldPos;
  varying float vWave;

  ${SHORE_CALM_GLSL}

  float sdRoundedBox2D(vec2 p, vec4 box, float r) {
    vec2 d = abs(p - box.xy) - max(box.zw - vec2(r), vec2(0.0));
    return length(max(d, vec2(0.0))) + min(max(d.x, d.y), 0.0) - r;
  }

  float smin(float a, float b, float k) {
    float h = clamp(0.5 + 0.5 * (b - a) / k, 0.0, 1.0);
    return mix(b, a, h) - k * h * (1.0 - h);
  }

  // Smooth continuous signed distance to the nearest landmass (positive in open water).
  float distToCoast(vec2 p, out float dPiers) {
    float dCity = sdRoundedBox2D(p, uCityBox, 28.0);
    float dAir = sdRoundedBox2D(p, uAirportBox, 24.0);
    float dPort = sdRoundedBox2D(p, uPortBox, 10.0);
    float dMil = sdRoundedBox2D(p, uMilitaryBox, 90.0);

    // Subtle organic coastline undulation along the northern Marin/countryside shore
    // while keeping the Golden Gate Bridge landing crisp near x = 0.
    float northCoastRipple = (sin(p.x * 0.0028 + 0.4) * 28.0 + cos(p.x * 0.0071 - 0.9) * 12.0)
      * (1.0 - exp(-pow(max(abs(p.x) / 260.0, 1e-4), 2.0)));
    vec2 pCountry = vec2(p.x, p.y - northCoastRipple);
    float dCountry = sdRoundedBox2D(pCountry, uCountryBox, 140.0);

    float dPierW = sdRoundedBox2D(p, vec4(uPortPiers.x, uPortPiers.z, uPortPierHalfW, uPortPiers.w), 4.0);
    float dPierE = sdRoundedBox2D(p, vec4(uPortPiers.y, uPortPiers.z, uPortPierHalfW, uPortPiers.w), 4.0);
    dPiers = min(dPierW, dPierE);

    float d = smin(dCity, dPort, 22.0);
    d = smin(d, dAir, 26.0);
    float dNorth = smin(dMil, dCountry, 48.0);
    d = smin(d, dNorth, 32.0);
    d = min(d, dPiers);
    return d;
  }

  vec2 swellGradAndHeight(vec2 p, float t, out float hOut) {
    float p1 = p.x * 0.049 + p.y * 0.021 + t * 1.12;
    float p2 = p.x * 0.022 - p.y * 0.043 + t * 0.92;
    float p3 = -p.x * 0.031 + p.y * 0.024 - t * 0.74;
    float p4 = p.x * 0.014 + p.y * 0.021 + t * 0.54;

    hOut = sin(p1) * 0.24 + sin(p2) * 0.19 + sin(p3) * 0.14 + sin(p4) * 0.10;

    vec2 g = vec2(0.0);
    g += cos(p1) * 0.24 * vec2(0.049, 0.021);
    g += cos(p2) * 0.19 * vec2(0.022, -0.043);
    g += cos(p3) * 0.14 * vec2(-0.031, 0.024);
    g += cos(p4) * 0.10 * vec2(0.014, 0.021);
    return g;
  }

  vec2 sampleOctaveGrad(vec2 p, float scale, mat2 rot, mat2 invRot, vec2 drift, vec2 warp, float warpAmt) {
    vec2 uv = rot * ((p + warp * warpAmt) * scale) + drift;
    vec2 g = texture2D(uNormalMap, uv).rg * 2.0 - 1.0;
    return invRot * g;
  }

  void main() {
    vec2 p = vWorldPos.xz;
    vec3 toCam = cameraPosition - vWorldPos;
    float camDist = max(length(toCam), 0.001);
    vec3 V = toCam / camDist;

    float calm = shoreCalmFactor(p);

    // 1. Analytical per-pixel macro swell height & gradient (zero triangle-edge normal aliasing)
    float swellH = 0.0;
    vec2 swellGrad = swellGradAndHeight(p, uTime, swellH);
    float swellFade = mix(0.24, 1.0, smoothstep(6200.0, 480.0, camDist));
    swellGrad *= calm * swellFade;

    // 2. Low-frequency non-periodic domain warp + rotated incommensurate-frequency normal octaves
    vec2 warp = vec2(
      sin(p.x * 0.0057 + p.y * 0.0031 + uTime * 0.11) + 0.5 * cos(p.y * 0.0113 - uTime * 0.07),
      cos(p.x * 0.0029 - p.y * 0.0063 - uTime * 0.09) + 0.5 * sin(p.x * 0.0097 + uTime * 0.08)
    ) * 5.2;

    // Non-axis-aligned, non-orthogonal rotation pairs: 13, 50, 92, 131, 168 deg
    mat2 r1 = mat2(0.97437, 0.22495, -0.22495, 0.97437);
    mat2 i1 = mat2(0.97437, -0.22495, 0.22495, 0.97437);
    mat2 r2 = mat2(0.64279, 0.76604, -0.76604, 0.64279);
    mat2 i2 = mat2(0.64279, -0.76604, 0.76604, 0.64279);
    mat2 r3 = mat2(-0.03490, 0.99939, -0.99939, -0.03490);
    mat2 i3 = mat2(-0.03490, -0.99939, 0.99939, -0.03490);
    mat2 r4 = mat2(-0.65606, 0.75471, -0.75471, -0.65606);
    mat2 i4 = mat2(-0.65606, -0.75471, 0.75471, -0.65606);
    mat2 r5 = mat2(-0.97815, 0.20791, -0.20791, -0.97815);
    mat2 i5 = mat2(-0.97815, -0.20791, 0.20791, -0.97815);

    // Grazing-angle-aware effective distance removes moire and tiling across the far bay
    float effDist = max(camDist * 0.68, camDist / max(abs(V.y) * 1.9 + 0.26, 0.26));

    vec2 g1 = sampleOctaveGrad(p, 0.0083, r1, i1, vec2(uTime * 0.011, uTime * 0.006), warp, 1.45);
    vec2 flowWarp = warp + g1 * 4.8;
    vec2 g2 = sampleOctaveGrad(p, 0.0191, r2, i2, vec2(-uTime * 0.017, uTime * 0.013), flowWarp, 0.95);
    vec2 g3 = sampleOctaveGrad(p, 0.0417, r3, i3, vec2(uTime * 0.024, -uTime * 0.021), flowWarp, 0.60);

    float w1 = mix(0.08, 1.0, smoothstep(3200.0, 180.0, effDist));
    float w2 = smoothstep(1450.0, 75.0, effDist);
    float w3 = smoothstep(580.0, 32.0, effDist);

    vec2 detailGrad = g1 * (0.42 * w1) + g2 * (0.30 * w2) + g3 * (0.22 * w3);

    if (uQuality > 0.35) {
      float q4 = smoothstep(0.35, 0.60, uQuality);
      float w4 = smoothstep(230.0, 16.0, effDist) * q4;
      if (w4 > 0.002) {
        vec2 g4 = sampleOctaveGrad(p, 0.0893, r4, i4, vec2(-uTime * 0.036, uTime * 0.028), flowWarp, 0.35);
        detailGrad += g4 * (0.16 * w4);
      }
    }
    if (uQuality > 0.68) {
      float q5 = smoothstep(0.68, 0.92, uQuality);
      float w5 = smoothstep(98.0, 7.0, effDist) * q5;
      if (w5 > 0.002) {
        vec2 g5 = sampleOctaveGrad(p, 0.1730, r5, i5, vec2(uTime * 0.049, uTime * 0.039), flowWarp, 0.20);
        detailGrad += g5 * (0.11 * w5);
      }
    }

    // Subtle non-repeating warped mid-long analytical chop keeps high-altitude bay silky & continuous
    vec2 pw = p + warp * 0.9;
    float m1 = pw.x * 0.089 - pw.y * 0.099 + uTime * 1.65;
    float m2 = -pw.x * 0.071 + pw.y * 0.048 - uTime * 1.32;
    float macroFade = smoothstep(4600.0, 240.0, camDist) * 0.45;
    swellGrad += (cos(m1) * vec2(0.089, -0.099) * 0.18 + cos(m2) * vec2(-0.071, 0.048) * 0.22) * macroFade * calm;

    float chop = (0.28 + uRainIntensity * 0.24) * (0.48 + 0.52 * calm);
    vec2 totalGrad = swellGrad * 1.25 + detailGrad * chop;
    float gLen = length(totalGrad);
    if (gLen > 0.62) {
      totalGrad *= 0.62 / gLen;
    }
    vec3 N = normalize(vec3(-totalGrad.x, 1.0, -totalGrad.y));

    vec3 L = normalize(uSunDir);
    vec3 hv = L + V;
    vec3 H = dot(hv, hv) > 1e-6 ? normalize(hv) : N;
    float NdV = max(dot(N, V), 0.0);
    float sunVis = smoothstep(-0.04, 0.14, L.y) * (1.0 - uRainIntensity * 0.68) * (1.0 - uCloudCover * 0.45);

    // 3. Depth-based color absorption from continuous coastline SDF
    float dPiers = 9999.0;
    float dCoast = distToCoast(p, dPiers);

    float inBeachZ = smoothstep(uBeachInfo.y - 40.0, uBeachInfo.y + 30.0, p.y)
      * (1.0 - smoothstep(uBeachInfo.z - 30.0, uBeachInfo.z + 40.0, p.y));
    float westBeachMask = inBeachZ * (1.0 - smoothstep(uBeachInfo.x - 140.0, uBeachInfo.x + 25.0, p.x));
    float slope = mix(0.42, 0.24, westBeachMask);
    float dPos = max(dCoast, 0.0);
    float approxDepth = dPos * slope + smoothstep(0.0, 120.0, dPos) * 8.0;

    // Linear-space palette tuned for ACES Filmic: turquoise-emerald -> teal-cerulean -> deep Pacific navy
    vec3 shallowDay = vec3(0.028, 0.445, 0.425);
    vec3 midDay = vec3(0.012, 0.160, 0.245);
    vec3 deepDay = vec3(0.005, 0.036, 0.088);

    float stormDesat = clamp(uRainIntensity * 0.55 + uCloudCover * 0.22, 0.0, 0.72);
    shallowDay = mix(shallowDay, vec3(0.032, 0.145, 0.155), stormDesat * 0.65);
    midDay = mix(midDay, vec3(0.014, 0.055, 0.088), stormDesat * 0.70);
    deepDay = mix(deepDay, vec3(0.006, 0.018, 0.034), stormDesat * 0.75);

    vec3 shallowCol = mix(shallowDay, vec3(0.006, 0.048, 0.062), uNightFactor);
    vec3 midCol = mix(midDay, vec3(0.004, 0.020, 0.040), uNightFactor);
    vec3 deepCol = mix(deepDay, vec3(0.002, 0.008, 0.022), uNightFactor);

    float tMid = smoothstep(0.0, 15.0, approxDepth);
    float tDeep = smoothstep(10.0, 44.0, approxDepth);
    vec3 waterBase = mix(mix(shallowCol, midCol, tMid), deepCol, tDeep);

    // Subtle sunlit subsurface scattering teal glow through raised wave crests
    float sssAlign = pow(max(dot(V, normalize(-L + N * 0.55)), 1e-5), 3.2);
    float sssCrest = smoothstep(-0.08, 0.42, vWave + swellH * calm * 0.35);
    float sssRim = 0.25 + 0.75 * (1.0 - NdV);
    waterBase += vec3(0.018, 0.26, 0.25) * (sssAlign * 0.85 + 0.16) * sssCrest * sssRim
      * sunVis * (0.55 + 0.45 * (1.0 - tDeep));

    // 4. Physical Schlick Fresnel sky + procedural city skyline & Golden Gate reflections
    float fresnel = 0.02 + 0.98 * pow(max(1.0 - NdV, 1e-5), 5.0);
    float distRough = smoothstep(250.0, 4200.0, camDist);
    float reflDamp = clamp(1.0 - uRainIntensity * 0.32 - distRough * 0.14, 0.50, 1.0);
    fresnel = clamp(fresnel * reflDamp * smoothstep(0.0, 1.6, approxDepth + 0.25), 0.02, 0.92);

    vec3 R = reflect(-V, N);
    float rUp = max(R.y, 0.02 * (1.0 - NdV));
    vec3 skyRefl = mix(uZenithColor * 0.76, uHorizonColor * 1.04, pow(max(1.0 - clamp(rUp, 0.0, 1.0), 1e-5), 2.6));

    // Subtle dusk/night reflected SF skyline & Golden Gate waterfront glow band
    float twilight = smoothstep(0.28, -0.04, L.y) * smoothstep(-0.18, 0.04, L.y);
    float duskNight = clamp(uNightFactor + twilight * 0.65, 0.0, 1.0);
    if (duskNight > 0.02 && rUp < 0.28 && uQuality > 0.35) {
      vec2 rAz = normalize(R.xz + vec2(1e-5, 0.0));
      float az = atan(rAz.y, rAz.x);

      vec2 toCity = -p;
      float cityDist = max(length(toCity), 1.0);
      float cityAlign = pow(max(dot(rAz, toCity / cityDist), 1e-5), 4.0) * smoothstep(5400.0, 420.0, cityDist);
      float skylineBand = smoothstep(0.0, 0.024, rUp) * (1.0 - smoothstep(0.055, 0.24, rUp));
      float colShimmer = 0.55 + 0.25 * sin(az * 29.0 + N.x * 5.0) + 0.20 * cos(az * 53.0 - N.z * 6.0);
      float warmCool = 0.5 + 0.5 * sin(az * 17.0 + 1.3);
      vec3 cityGlow = mix(vec3(0.95, 0.54, 0.20), vec3(0.16, 0.64, 0.90), warmCool * 0.42);
      skyRefl += cityGlow * cityAlign * skylineBand * colShimmer * duskNight * 0.22;

      vec2 toGG = vec2(0.0, uBeachInfo.w) - p;
      float ggDist = max(length(toGG), 1.0);
      float ggAlign = pow(max(dot(rAz, toGG / ggDist), 1e-5), 10.0) * smoothstep(3400.0, 160.0, ggDist);
      float ggBand = smoothstep(0.0, 0.018, rUp) * (1.0 - smoothstep(0.04, 0.16, rUp));
      float ggShimmer = 0.62 + 0.38 * sin(az * 41.0 + N.x * 6.5);
      skyRefl += vec3(0.98, 0.32, 0.10) * ggAlign * ggBand * ggShimmer * duskNight * 0.20;
    }

    vec3 col = mix(waterBase, skyRefl, fresnel);

    // 5. Crisp sun specular glitter path (sensibly clamped)
    float NdH = max(dot(N, H), 0.0);
    float spec = pow(max(NdH, 1e-5), 420.0) * 2.8 + pow(max(NdH, 1e-5), 48.0) * 0.14;
    spec = min(spec * sunVis, 3.8);
    col += uSunColor * spec;

    // 6. Soft, restrained silvery moonlight shimmer (never triggers harsh bloom)
    vec3 ML = normalize(uMoonDir);
    vec3 mhv = ML + V;
    vec3 MH = dot(mhv, mhv) > 1e-6 ? normalize(mhv) : N;
    float mNdH = max(dot(N, MH), 0.0);
    float mSpec = pow(max(mNdH, 1e-5), 260.0) * 0.18 + pow(max(mNdH, 1e-5), 42.0) * 0.025;
    mSpec *= uNightFactor * smoothstep(0.02, 0.28, ML.y)
      * (1.0 - uRainIntensity * 0.78) * (1.0 - uCloudCover * 0.65);
    mSpec = min(mSpec, 0.22);
    col += vec3(0.76, 0.84, 0.96) * mSpec;

    // 7. Multi-layered organic animated shoreline foam, port pier collars & storm whitecaps
    float foamFade = smoothstep(2600.0, 380.0, camDist);
    float foam = 0.0;
    if (foamFade > 0.005) {
      float foamNoise = (g2.x - g2.y) * 0.45 + (g3.x + g3.y) * 0.35 + g1.x * 0.20;
      float foamDetail = (g3.x - g3.y) * 0.55 + g2.y * 0.45;
      float inWaterMask = smoothstep(-3.0, -0.2, dCoast);

      // Slight extra surf energy in the Golden Gate strait
      float ggProximity = exp(-pow(max(abs(p.x) / 380.0, 1e-4), 2.0))
        * exp(-pow(max(abs(p.y - uBeachInfo.w) / 720.0, 1e-4), 2.0));
      float surfWidth = mix(11.0, 18.0, westBeachMask) + ggProximity * 3.0;
      float dSurf = dCoast + foamNoise * 3.4;

      float sw1 = sin(dSurf * 0.72 - uTime * 2.15 + foamDetail * 2.6);
      float sw2 = sin(dSurf * 1.18 - uTime * 1.48 - foamNoise * 3.1 + 1.7);
      float env = smoothstep(surfWidth, 0.3, dCoast) * inWaterMask;
      float line1 = smoothstep(0.42, 0.86, sw1 * 0.5 + 0.5) * smoothstep(surfWidth, 1.8, dCoast);
      float line2 = smoothstep(0.56, 0.90, sw2 * 0.5 + 0.5) * smoothstep(surfWidth * 0.65, 0.5, dCoast) * 0.72;
      float lacy = smoothstep(-0.26, 0.42, foamDetail + (1.0 - clamp(dPos / surfWidth, 0.0, 1.0)) * 0.46);
      float collar = smoothstep(3.0 + foamNoise * 1.2, -0.2, dCoast) * (0.65 + 0.35 * lacy) * inWaterMask;
      float shoreFoam = max((line1 + line2) * lacy * env, collar);

      // Lapping collar foam around SE port piers
      float pierInWater = smoothstep(-2.5, -0.2, dPiers);
      float pierBand = smoothstep(7.5 + foamNoise * 1.8, -0.4, dPiers) * pierInWater;
      float pierRipple = smoothstep(0.28, 0.82, sin(dPiers * 1.08 - uTime * 1.85 + foamDetail * 2.4) * 0.5 + 0.5);
      float pierFoam = max(smoothstep(2.2, 0.0, dPiers) * 0.58 * pierInWater, pierBand * pierRipple * lacy * 0.48);

      // Gentle open-ocean storm whitecaps
      float crestFoam = smoothstep(0.38 - uRainIntensity * 0.14, 0.66, swellH * calm + foamNoise * 0.18)
        * (0.12 + uRainIntensity * 0.48);

      foam = clamp((max(shoreFoam, pierFoam) + crestFoam) * foamFade, 0.0, 0.84);
    }

    vec3 foamDay = vec3(0.86, 0.92, 0.96);
    vec3 foamNight = uHorizonColor * 0.62 + vec3(0.05, 0.07, 0.10);
    col = mix(col, mix(foamDay, foamNight, uNightFactor * 0.9), foam);

    // 8. Seamless exponential atmospheric horizon blend for 2x expanded bay
    float fogDensity = 0.00024 + uRainIntensity * 0.00048 + uCloudCover * 0.00008;
    float fogT = 1.0 - exp(-pow(max(camDist * fogDensity, 1e-5), 1.6));
    fogT = max(fogT, smoothstep(10600.0, 13700.0, camDist));
    col = mix(col, uHorizonColor, clamp(fogT, 0.0, 1.0));

    gl_FragColor = vec4(col, 1.0);
  }
`;

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function smoothstep(e0: number, e1: number, x: number): number {
  const t = clamp01((x - e0) / (e1 - e0));
  return t * t * (3 - 2 * t);
}

function sdBox2D(px: number, pz: number, box: THREE.Vector4): number {
  const dx = Math.abs(px - box.x) - box.z;
  const dz = Math.abs(pz - box.y) - box.w;
  return Math.hypot(Math.max(dx, 0), Math.max(dz, 0)) + Math.min(Math.max(dx, dz), 0);
}

function makeBoxVec4(minX: number, maxX: number, minZ: number, maxZ: number): THREE.Vector4 {
  return new THREE.Vector4((minX + maxX) * 0.5, (minZ + maxZ) * 0.5, (maxX - minX) * 0.5, (maxZ - minZ) * 0.5);
}

/**
 * Single continuous quadratic/quartic radial disc mesh centered at (0, 0, 0).
 * Inner rings are ~3.5m apart and stretch smoothly to 14km with zero square-grid seams.
 */
function createRadialOceanGeometry(radius: number, angularSegs: number, radialSegs: number): THREE.BufferGeometry {
  const vertexCount = 1 + angularSegs * radialSegs;
  const positions = new Float32Array(vertexCount * 3);
  positions[0] = 0;
  positions[1] = 0;
  positions[2] = 0;

  let ptr = 3;
  for (let r = 1; r <= radialSegs; r++) {
    const t = r / radialSegs;
    const dist = radius * ((240 * t + 1800 * t * t + 11960 * t * t * t * t) / 14000);
    for (let a = 0; a < angularSegs; a++) {
      const ang = (a / angularSegs) * Math.PI * 2;
      positions[ptr++] = Math.cos(ang) * dist;
      positions[ptr++] = 0;
      positions[ptr++] = Math.sin(ang) * dist;
    }
  }

  const triCount = angularSegs + (radialSegs - 1) * angularSegs * 2;
  const indices = new Uint16Array(triCount * 3);
  let iPtr = 0;

  // Center fan (CCW viewed from +Y looking down -Y)
  for (let a = 0; a < angularSegs; a++) {
    const nextA = (a + 1) % angularSegs;
    indices[iPtr++] = 0;
    indices[iPtr++] = 1 + nextA;
    indices[iPtr++] = 1 + a;
  }

  // Concentric rings
  for (let r = 1; r < radialSegs; r++) {
    const innerStart = 1 + (r - 1) * angularSegs;
    const outerStart = 1 + r * angularSegs;
    for (let a = 0; a < angularSegs; a++) {
      const nextA = (a + 1) % angularSegs;
      const i00 = innerStart + a;
      const i01 = innerStart + nextA;
      const i10 = outerStart + a;
      const i11 = outerStart + nextA;

      indices[iPtr++] = i00;
      indices[iPtr++] = i01;
      indices[iPtr++] = i11;

      indices[iPtr++] = i00;
      indices[iPtr++] = i11;
      indices[iPtr++] = i10;
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setIndex(new THREE.BufferAttribute(indices, 1));
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, 0), radius + 2000);
  return geo;
}

/**
 * Shared tapered deep-V planform speedboat hull shape (2D +Y maps to forward -Z after rotateX(-PI/2)).
 */
function createBoatHullShape(): THREE.Shape {
  const s = new THREE.Shape();
  s.moveTo(-1.02, -3.2);
  s.bezierCurveTo(-1.28, -2.0, -1.32, 0.2, -0.92, 2.0);
  s.quadraticCurveTo(-0.48, 3.25, 0, 3.95);
  s.quadraticCurveTo(0.48, 3.25, 0.92, 2.0);
  s.bezierCurveTo(1.32, 0.2, 1.28, -2.0, 1.02, -3.2);
  s.quadraticCurveTo(0, -3.35, -1.02, -3.2);
  return s;
}

export interface BuoyantBodyConfig {
  body: RAPIER.RigidBody;
  mesh?: THREE.Object3D;
  samplePoints: THREE.Vector3[]; // local-space flotation pontoons / hull corners
  buoyancyStrength: number; // multiplier on mass * |g|
  linearDrag: number;
  angularDrag: number;
  maxSubmergeDepth?: number;
  label?: string;
}

export interface WaterSample {
  inWater: boolean;
  surfaceY: number;
  depth: number;
  normalY: number;
}

export class OceanSystem {
  public mesh: THREE.Mesh;
  public material: THREE.ShaderMaterial;
  public sensorCollider: RAPIER.Collider;
  public seabedCollider: RAPIER.Collider;
  public readonly waterLevel = WORLD.OCEAN_LEVEL;
  public buoyantBodies: BuoyantBodyConfig[] = [];
  private buoyBeacons: { mesh: THREE.Mesh; phase: number }[] = [];
  private elapsed = 0;

  private readonly cityBox: THREE.Vector4;
  private readonly airportBox: THREE.Vector4;
  private readonly portBox: THREE.Vector4;
  private readonly portBasinBox: THREE.Vector4;
  private readonly militaryBox: THREE.Vector4;
  private readonly countryBox: THREE.Vector4;

  private tmpWorld = new THREE.Vector3();
  private tmpQuat = new THREE.Quaternion();
  private tmpPos = new THREE.Vector3();
  private tmpPointVel = new THREE.Vector3();
  private tmpAngVel = new THREE.Vector3();
  private tmpR = new THREE.Vector3();

  constructor(
    private scene: THREE.Scene,
    private physics: PhysicsWorld,
    textures: TextureLibrary
  ) {
    // Derive coastline bounding boxes directly from existing WORLD.* constants
    const portW = WORLD.PORT_MAX_X - WORLD.PORT_MIN_X;
    const portD = WORLD.PORT_MAX_Z - WORLD.PORT_MIN_Z;
    const portQuayZ = WORLD.PORT_MIN_Z + portD * 0.45;
    const pierWestX = WORLD.PORT_MIN_X + portW * 0.28;
    const pierEastX = WORLD.PORT_MIN_X + portW * 0.69;
    const pierLen = portD * 0.44;
    const pierHalfW = Math.max(16, portW * 0.032);
    const bridgeMidZ = (WORLD.BRIDGE_SOUTH_Z + WORLD.BRIDGE_NORTH_Z) * 0.5;

    this.cityBox = makeBoxVec4(WORLD.BEACH_WATERLINE_X, WORLD.CITY_MAX + 12, WORLD.CITY_MIN, WORLD.CITY_MAX);
    this.airportBox = makeBoxVec4(WORLD.AIRPORT_MIN_X, WORLD.AIRPORT_MAX_X, WORLD.AIRPORT_MIN_Z, WORLD.AIRPORT_MAX_Z);
    this.portBox = makeBoxVec4(WORLD.PORT_MIN_X, WORLD.PORT_MAX_X, WORLD.PORT_MIN_Z, portQuayZ);
    this.portBasinBox = makeBoxVec4(WORLD.PORT_MIN_X - 40, WORLD.PORT_MAX_X + 60, portQuayZ - 20, WORLD.PORT_MAX_Z + 50);
    this.militaryBox = makeBoxVec4(
      WORLD.MILITARY_MIN_X - 180,
      WORLD.MILITARY_MAX_X + 180,
      WORLD.MILITARY_MIN_Z,
      WORLD.MILITARY_MAX_Z + 40
    );
    // Northern Marin/countryside coast derived from MILITARY_MAX_Z + 60 spanning x in [-2400, 2400]
    this.countryBox = makeBoxVec4(-2400, 2400, WORLD.MILITARY_MIN_Z - 1800, WORLD.MILITARY_MAX_Z + 60);

    // 1. Single continuous camera-tracking radial-disc ocean shader covering 2x expanded bay
    this.material = new THREE.ShaderMaterial({
      vertexShader: OCEAN_VERT,
      fragmentShader: OCEAN_FRAG,
      uniforms: {
        uTime: { value: 0 },
        uSunDir: { value: new THREE.Vector3(0.4, 0.6, -0.3).normalize() },
        uMoonDir: { value: new THREE.Vector3(-0.4, -0.6, 0.3).normalize() },
        uSunColor: { value: new THREE.Color(0xfff1d6) },
        uZenithColor: { value: new THREE.Color(0x165bc2) },
        uHorizonColor: { value: new THREE.Color(0xaed4f5) },
        uNightFactor: { value: 0.0 },
        uRainIntensity: { value: 0.0 },
        uCloudCover: { value: 0.2 },
        uQuality: { value: 1.0 },
        uNormalMap: { value: textures.waterNormal },
        uCityBox: { value: this.cityBox },
        uAirportBox: { value: this.airportBox },
        uPortBox: { value: this.portBox },
        uPortBasinBox: { value: this.portBasinBox },
        uPortPiers: { value: new THREE.Vector4(pierWestX, pierEastX, portQuayZ + pierLen * 0.5, pierLen * 0.5) },
        uPortPierHalfW: { value: pierHalfW },
        uMilitaryBox: { value: this.militaryBox },
        uCountryBox: { value: this.countryBox },
        uBeachInfo: { value: new THREE.Vector4(WORLD.BEACH_WATERLINE_X, WORLD.CITY_MIN, WORLD.CITY_MAX, bridgeMidZ) },
      },
    });

    const oceanGeo = createRadialOceanGeometry(OCEAN_RADIUS, OCEAN_ANGULAR_SEGS, OCEAN_RADIAL_SEGS);
    this.mesh = new THREE.Mesh(oceanGeo, this.material);
    this.mesh.position.set(0, this.waterLevel, 0);
    this.mesh.frustumCulled = false;
    this.scene.add(this.mesh);

    // 2. Rapier3D physics buoyancy sensor plane spanning 2x expanded ocean & northern coast
    const sensorDesc = RAPIER.ColliderDesc.cuboid(11000, 0.25, 11000)
      .setTranslation(0, this.waterLevel - 0.15, -900)
      .setSensor(true);
    this.sensorCollider = this.physics.world.createCollider(sensorDesc);
    this.physics.registerCollider(this.sensorCollider, {
      kind: 'ground',
      id: 'ocean_buoyancy_plane',
      object: this,
      material: 'water',
    });

    // 3. Underwater seabed floor so sinking bodies/wrecks stop cleanly below water
    const seabedDesc = RAPIER.ColliderDesc.cuboid(11000, 1.0, 11000)
      .setTranslation(0, this.waterLevel - 9.5, -900)
      .setFriction(0.95)
      .setCollisionGroups(makeCollisionGroups(COLLISION_GROUPS.WORLD, 0xffff));
    this.seabedCollider = this.physics.world.createCollider(seabedDesc);
    this.physics.registerCollider(this.seabedCollider, {
      kind: 'ground',
      id: 'ocean_seabed',
      material: 'sand',
    });

    // 4. Spawn live floating maritime channel buoys & speedboats near the port/airport/beach
    this.spawnFloatingProps();
  }

  /**
   * Adjust ocean fragment shader normal-octave quality (0 = 3 octaves, 1 = 5 octaves).
   */
  public setQuality(level: number): void {
    this.material.uniforms.uQuality.value = clamp01(level);
  }

  private shoreCalmFactor(x: number, z: number): number {
    let d = sdBox2D(x, z, this.cityBox);
    d = Math.min(d, sdBox2D(x, z, this.airportBox));
    d = Math.min(d, sdBox2D(x, z, this.portBox));
    d = Math.min(d, sdBox2D(x, z, this.militaryBox));
    d = Math.min(d, sdBox2D(x, z, this.countryBox));
    const coastCalm = 0.16 + 0.84 * smoothstep(4.0, 96.0, d);

    const dBasin = sdBox2D(x, z, this.portBasinBox);
    const basinCalm = 0.28 + 0.72 * smoothstep(-10.0, 85.0, dBasin);
    return Math.max(0.16, clamp01(coastCalm * basinCalm));
  }

  /**
   * Exact CPU counterpart of OCEAN_VERT's long-wavelength swell formula for deterministic buoyancy physics.
   */
  public sampleWaveHeight(x: number, z: number, t = this.elapsed): number {
    const calm = this.shoreCalmFactor(x, z);
    const s = SWELL_CONSTANTS;
    const w =
      Math.sin(x * s.k1x + z * s.k1z + t * s.w1) * s.a1 +
      Math.sin(x * s.k2x + z * s.k2z + t * s.w2) * s.a2 +
      Math.sin(x * s.k3x + z * s.k3z + t * s.w3) * s.a3 +
      Math.sin(x * s.k4x + z * s.k4z + t * s.w4) * s.a4;
    return this.waterLevel + w * calm;
  }

  public getWaterInfo(x: number, y: number, z: number): WaterSample {
    const surfaceY = this.sampleWaveHeight(x, z);
    const depth = surfaceY - y;
    const e = 0.7;
    const hx = this.sampleWaveHeight(x + e, z);
    const hz = this.sampleWaveHeight(x, z + e);
    const ny = e / Math.hypot(surfaceY - hx, e, surfaceY - hz);
    return { inWater: depth > 0, surfaceY, depth: Math.max(0, depth), normalY: ny };
  }

  public registerBody(cfg: BuoyantBodyConfig): void {
    this.buoyantBodies.push(cfg);
  }

  public unregisterBody(body: RAPIER.RigidBody): void {
    this.buoyantBodies = this.buoyantBodies.filter((b) => b.body.handle !== body.handle);
  }

  private spawnFloatingProps(): void {
    const dynamicMask = makeCollisionGroups(
      COLLISION_GROUPS.DEBRIS,
      COLLISION_GROUPS.WORLD | COLLISION_GROUPS.VEHICLE | COLLISION_GROUPS.DEBRIS | COLLISION_GROUPS.DESTRUCTIBLE
    );

    const bridgeMidZ = (WORLD.BRIDGE_SOUTH_Z + WORLD.BRIDGE_NORTH_Z) * 0.5;
    const portW = WORLD.PORT_MAX_X - WORLD.PORT_MIN_X;
    const portD = WORLD.PORT_MAX_Z - WORLD.PORT_MIN_Z;
    const cityMidZ = (WORLD.CITY_MIN + WORLD.CITY_MAX) * 0.5;

    // 4 Illuminated maritime navigation buoys (Golden Gate strait, SE Port channel & Ocean Beach pier)
    const buoys: { x: number; z: number; color: number; label: string }[] = [
      { x: WORLD.BRIDGE_X - 110, z: bridgeMidZ, color: 0xef4444, label: 'buoy_golden_gate_w' },
      { x: WORLD.BRIDGE_X + 110, z: bridgeMidZ, color: 0x22c55e, label: 'buoy_golden_gate_e' },
      { x: WORLD.PORT_MIN_X + portW * 0.48, z: WORLD.PORT_MAX_Z + 60, color: 0xef4444, label: 'buoy_port_channel' },
      { x: WORLD.BEACH_WATERLINE_X - 210, z: cityMidZ - 90, color: 0x22c55e, label: 'buoy_pier_approach' },
    ];
    buoys.forEach((b, i) => {
      const g = new THREE.Group();
      const base = new THREE.Mesh(
        new THREE.CylinderGeometry(1.15, 0.9, 1.4, 12),
        new THREE.MeshStandardMaterial({ color: b.color, metalness: 0.35, roughness: 0.42 })
      );
      g.add(base);
      const tower = new THREE.Mesh(
        new THREE.CylinderGeometry(0.28, 0.65, 2.2, 6),
        new THREE.MeshStandardMaterial({ color: 0xf8fafc, metalness: 0.5, roughness: 0.4 })
      );
      tower.position.y = 1.75;
      g.add(tower);
      const beacon = new THREE.Mesh(
        new THREE.SphereGeometry(0.28, 8, 8),
        new THREE.MeshBasicMaterial({ color: new THREE.Color(b.color).multiplyScalar(2.6) })
      );
      beacon.position.y = 3.0;
      g.add(beacon);
      this.buoyBeacons.push({ mesh: beacon, phase: i * 1.4 });
      g.position.set(b.x, this.waterLevel, b.z);
      this.scene.add(g);

      const rb = this.physics.world.createRigidBody(
        RAPIER.RigidBodyDesc.dynamic()
          .setTranslation(b.x, this.waterLevel + 0.2, b.z)
          .setLinearDamping(1.2)
          .setAngularDamping(2.0)
      );
      const col = this.physics.world.createCollider(
        RAPIER.ColliderDesc.cylinder(1.2, 1.05).setMass(260).setCollisionGroups(dynamicMask),
        rb
      );
      this.physics.registerBody(rb, { kind: 'debris', id: b.label, material: 'metal' });
      this.physics.registerCollider(col, { kind: 'debris', id: b.label, material: 'metal' });
      this.registerBody({
        body: rb,
        mesh: g,
        samplePoints: [
          new THREE.Vector3(0.85, -0.45, 0),
          new THREE.Vector3(-0.85, -0.45, 0),
          new THREE.Vector3(0, -0.45, 0.85),
          new THREE.Vector3(0, -0.45, -0.85),
        ],
        buoyancyStrength: 1.85,
        linearDrag: 2.6,
        angularDrag: 2.8,
        label: b.label,
      });
    });

    // Shared sleek extruded deep-V hull geometries for moored harbor speedboats
    const hullShape = createBoatHullShape();
    const upperHullGeo = new THREE.ExtrudeGeometry(hullShape, {
      depth: 0.62,
      bevelEnabled: true,
      bevelThickness: 0.14,
      bevelSize: 0.08,
      bevelSegments: 2,
      curveSegments: 10,
    });
    upperHullGeo.rotateX(-Math.PI * 0.5);
    upperHullGeo.translate(0, -0.22, 0);

    const keelGeo = new THREE.ExtrudeGeometry(hullShape, {
      depth: 0.34,
      bevelEnabled: true,
      bevelThickness: 0.12,
      bevelSize: 0.06,
      bevelSegments: 2,
      curveSegments: 10,
    });
    keelGeo.rotateX(-Math.PI * 0.5);
    keelGeo.scale(0.76, 1.0, 0.90);
    keelGeo.translate(0, -0.52, -0.05);

    const stripeGeo = new THREE.ExtrudeGeometry(hullShape, {
      depth: 0.14,
      bevelEnabled: true,
      bevelThickness: 0.03,
      bevelSize: 0.10,
      bevelSegments: 1,
      curveSegments: 10,
    });
    stripeGeo.rotateX(-Math.PI * 0.5);
    stripeGeo.scale(1.01, 1.0, 1.005);
    stripeGeo.translate(0, 0.14, 0);

    const deckMat = new THREE.MeshStandardMaterial({ color: 0xc29b6d, roughness: 0.78, metalness: 0.05 });
    const glassMat = new THREE.MeshPhysicalMaterial({
      color: 0x0f1f30,
      metalness: 0.35,
      roughness: 0.08,
      clearcoat: 0.9,
      transparent: true,
      opacity: 0.68,
    });
    const trimMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.55, metalness: 0.45 });
    const seatMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.65 });

    // 2 Sleek floating harbor speedboats moored inside the SE Port boat launch areas
    const boatZ = WORLD.PORT_MIN_Z + portD * 0.56;
    const boats: { x: number; z: number; yaw: number; accent: number; label: string }[] = [
      { x: WORLD.PORT_MIN_X + Math.min(140, portW * 0.115), z: boatZ, yaw: Math.PI + 0.12, accent: 0x0ea5e9, label: 'boat_ramp_west' },
      { x: WORLD.PORT_MAX_X - Math.min(160, portW * 0.125), z: boatZ, yaw: Math.PI - 0.18, accent: 0xf43f5e, label: 'boat_ramp_east' },
    ];
    for (const bt of boats) {
      const g = new THREE.Group();
      const hullMat = new THREE.MeshPhysicalMaterial({
        color: 0xf8fafc,
        clearcoat: 0.85,
        clearcoatRoughness: 0.12,
        roughness: 0.25,
      });
      const stripeMat = new THREE.MeshStandardMaterial({ color: bt.accent, roughness: 0.35, metalness: 0.22 });

      const upperHull = new THREE.Mesh(upperHullGeo, hullMat);
      upperHull.castShadow = true;
      g.add(upperHull);

      const keel = new THREE.Mesh(keelGeo, stripeMat);
      g.add(keel);

      const stripe = new THREE.Mesh(stripeGeo, stripeMat);
      g.add(stripe);

      // Recessed teak-toned cockpit floor
      const deck = new THREE.Mesh(new THREE.BoxGeometry(1.78, 0.1, 3.85), deckMat);
      deck.position.set(0, 0.52, 0.55);
      g.add(deck);

      // Wraparound sloped windshield (center + swept side wings)
      const wsCenter = new THREE.Mesh(new THREE.BoxGeometry(1.72, 0.56, 0.08), glassMat);
      wsCenter.position.set(0, 0.78, -1.05);
      wsCenter.rotation.x = 0.48;
      g.add(wsCenter);
      for (const side of [-1, 1]) {
        const wsSide = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.44, 1.35), glassMat);
        wsSide.position.set(side * 0.90, 0.72, -0.35);
        wsSide.rotation.set(0.14, side * -0.10, side * 0.18);
        g.add(wsSide);
      }

      // Helm console, twin bucket seats & aft sunpad
      const consoleMesh = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.36, 0.58), trimMat);
      consoleMesh.position.set(0, 0.72, -0.62);
      g.add(consoleMesh);
      for (const side of [-0.46, 0.46]) {
        const seat = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.48, 0.56), seatMat);
        seat.position.set(side, 0.76, 0.25);
        g.add(seat);
      }
      const sunpad = new THREE.Mesh(new THREE.BoxGeometry(1.72, 0.24, 1.35), seatMat);
      sunpad.position.set(0, 0.64, 1.85);
      g.add(sunpad);

      // Twin compact outboard cowlings at transom
      for (const side of [-0.38, 0.38]) {
        const motor = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.12, 0.92, 8), trimMat);
        motor.position.set(side, 0.22, 3.22);
        motor.rotation.x = -0.14;
        g.add(motor);
      }

      g.position.set(bt.x, this.waterLevel, bt.z);
      this.scene.add(g);

      const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), bt.yaw);
      const rb = this.physics.world.createRigidBody(
        RAPIER.RigidBodyDesc.dynamic()
          .setTranslation(bt.x, this.waterLevel + 0.15, bt.z)
          .setRotation({ x: q.x, y: q.y, z: q.z, w: q.w })
          .setLinearDamping(1.1)
          .setAngularDamping(1.8)
      );
      const col = this.physics.world.createCollider(
        RAPIER.ColliderDesc.cuboid(1.2, 0.55, 3.4).setMass(920).setCollisionGroups(dynamicMask),
        rb
      );
      this.physics.registerBody(rb, { kind: 'debris', id: bt.label, material: 'metal' });
      this.physics.registerCollider(col, { kind: 'debris', id: bt.label, material: 'metal' });
      this.registerBody({
        body: rb,
        mesh: g,
        samplePoints: [
          new THREE.Vector3(-1.05, -0.32, -2.5),
          new THREE.Vector3(1.05, -0.32, -2.5),
          new THREE.Vector3(-1.05, -0.32, 2.5),
          new THREE.Vector3(1.05, -0.32, 2.5),
        ],
        buoyancyStrength: 2.55,
        linearDrag: 1.9,
        angularDrag: 2.4,
        label: bt.label,
      });
    }
  }

  /**
   * Apply multi-point Archimedes buoyancy & hydrodynamic drag during the fixed physics step.
   */
  public stepPhysics(dt: number): void {
    const gAbs = Math.abs(WORLD.GRAVITY);
    for (const cfg of this.buoyantBodies) {
      const rb = cfg.body;
      if (!rb.isDynamic()) continue;
      const t = rb.translation();
      const r = rb.rotation();
      const lv = rb.linvel();
      const av = rb.angvel();
      this.tmpPos.set(t.x, t.y, t.z);
      this.tmpQuat.set(r.x, r.y, r.z, r.w);
      this.tmpAngVel.set(av.x, av.y, av.z);

      const nPts = cfg.samplePoints.length;
      const mass = Math.max(10, rb.mass());
      const maxD = cfg.maxSubmergeDepth ?? 1.4;
      let submergedCount = 0;

      for (let i = 0; i < nPts; i++) {
        this.tmpR.copy(cfg.samplePoints[i]).applyQuaternion(this.tmpQuat);
        this.tmpWorld.copy(this.tmpPos).add(this.tmpR);
        const waveY = this.sampleWaveHeight(this.tmpWorld.x, this.tmpWorld.z);
        const depth = waveY - this.tmpWorld.y;
        if (depth <= 0) continue;

        submergedCount++;
        const subRatio = Math.min(1.5, depth / maxD);
        const upForce = (mass * gAbs * cfg.buoyancyStrength * subRatio) / nPts;

        this.tmpPointVel.crossVectors(this.tmpAngVel, this.tmpR);
        this.tmpPointVel.x += lv.x;
        this.tmpPointVel.y += lv.y;
        this.tmpPointVel.z += lv.z;

        const dragK = (mass * cfg.linearDrag) / nPts;
        const fx = -this.tmpPointVel.x * dragK * 0.65;
        const fy = upForce - this.tmpPointVel.y * dragK * 1.15;
        const fz = -this.tmpPointVel.z * dragK * 0.65;

        rb.applyImpulseAtPoint(
          { x: fx * dt, y: fy * dt, z: fz * dt },
          { x: this.tmpWorld.x, y: this.tmpWorld.y, z: this.tmpWorld.z },
          true
        );
      }

      if (submergedCount > 0) {
        const subFrac = submergedCount / nPts;
        const angDamp = Math.exp(-cfg.angularDrag * subFrac * dt);
        rb.setAngvel({ x: av.x * angDamp, y: av.y * angDamp, z: av.z * angDamp }, true);
      }
    }
  }

  public update(dt: number, sky: SkyAtmosphere, rainIntensity: number, cloudCover?: number): void {
    this.elapsed += dt;
    const u = this.material.uniforms;
    const resolvedCloud =
      cloudCover !== undefined
        ? cloudCover
        : Number((sky.skyMaterial.uniforms.uCloudCover?.value as number | undefined) ?? 0);

    u.uTime.value = this.elapsed;
    u.uSunDir.value.copy(sky.sunDir);
    u.uMoonDir.value.copy(sky.moonDir);
    u.uSunColor.value.copy(sky.sunColor);
    u.uZenithColor.value.copy(sky.skyMaterial.uniforms.uZenithColor.value);
    u.uHorizonColor.value.copy(sky.horizonColor);
    u.uNightFactor.value = sky.nightFactor;
    u.uRainIntensity.value = rainIntensity;
    u.uCloudCover.value = clamp01(resolvedCloud);

    // Sync floating visual meshes from Rapier bodies
    for (const cfg of this.buoyantBodies) {
      if (!cfg.mesh) continue;
      const t = cfg.body.translation();
      const r = cfg.body.rotation();
      cfg.mesh.position.set(t.x, t.y, t.z);
      cfg.mesh.quaternion.set(r.x, r.y, r.z, r.w);
    }

    // Blink maritime buoy navigation beacons
    for (const b of this.buoyBeacons) {
      b.mesh.visible = Math.sin(this.elapsed * 2.8 + b.phase) > 0.1 || sky.nightFactor < 0.15;
    }
  }

  public getStats(): { waterLevel: number; floatingBodies: number; sampleY: number; buoys: { label: string; y: number }[] } {
    return {
      waterLevel: this.waterLevel,
      floatingBodies: this.buoyantBodies.length,
      sampleY: Number(this.sampleWaveHeight(WORLD.BEACH_WATERLINE_X - 180, 0).toFixed(3)),
      buoys: this.buoyantBodies.map((b) => ({
        label: b.label ?? 'body',
        y: Number(b.body.translation().y.toFixed(3)),
      })),
    };
  }
}
