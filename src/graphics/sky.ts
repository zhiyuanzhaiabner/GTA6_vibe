import * as THREE from 'three';
import type { EnvironmentState } from '../core/types';

const SKY_VERT = /* glsl */ `
  varying vec3 vWorldDir;
  void main() {
    vWorldDir = position;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vec4 mvPosition = viewMatrix * wp;
    gl_Position = projectionMatrix * mvPosition;
  }
`;

const SKY_FRAG = /* glsl */ `
  precision highp float;
  varying vec3 vWorldDir;

  uniform vec3 uSunDir;
  uniform vec3 uMoonDir;
  uniform vec3 uZenithColor;
  uniform vec3 uHorizonColor;
  uniform vec3 uGroundColor;
  uniform vec3 uSunColor;
  uniform float uSunIntensity;
  uniform float uMoonIntensity;
  uniform float uNightFactor;
  uniform float uCloudCover;
  uniform float uTime;

  float hash21(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }

  float noise2(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float a = hash21(i);
    float b = hash21(i + vec2(1.0, 0.0));
    float c = hash21(i + vec2(0.0, 1.0));
    float d = hash21(i + vec2(1.0, 1.0));
    return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
  }

  float fbm(vec2 p) {
    float v = 0.0;
    float a = 0.52;
    mat2 rot = mat2(0.8, 0.6, -0.6, 0.8);
    for (int i = 0; i < 4; i++) {
      v += a * noise2(p);
      p = rot * p * 2.05 + vec2(17.1, 31.7);
      a *= 0.5;
    }
    return v;
  }

  void main() {
    vec3 dir = normalize(vWorldDir);
    float up = dir.y;

    // Rayleigh-inspired vertical gradient
    float horizonBlend = pow(max(1.0 - clamp(up, 0.0, 1.0), 1e-5), 2.8);
    vec3 sky = mix(uZenithColor, uHorizonColor, horizonBlend);

    // Subtle below-horizon ground bounce for PMREM reflections
    if (up < 0.0) {
      sky = mix(uHorizonColor, uGroundColor, clamp(-up * 4.5, 0.0, 1.0));
    }

    // Mie forward scattering halo around sun
    float sunCos = max(dot(dir, normalize(uSunDir)), 0.0);
    float mieWide = pow(max(sunCos, 1e-5), 6.0) * 0.35;
    float mieTight = pow(max(sunCos, 1e-5), 96.0) * 1.15;
    float sunDisc = smoothstep(0.9991, 0.99965, sunCos) * 8.0;
    float dayVis = (1.0 - uCloudCover * 0.72) * smoothstep(-0.08, 0.08, uSunDir.y);
    sky += uSunColor * (mieWide + mieTight) * dayVis * uSunIntensity;
    sky += uSunColor * sunDisc * dayVis * uSunIntensity * 1.6;

    // Sunset/sunrise warm horizon band near sun azimuth (guarded against zenith singularity)
    float twilight = smoothstep(0.38, -0.05, uSunDir.y) * smoothstep(-0.22, 0.02, uSunDir.y);
    float dirXZLen = length(dir.xz);
    vec2 dirAz = dirXZLen > 1e-4 ? dir.xz / dirXZLen : vec2(1.0, 0.0);
    float sunXZLen = length(uSunDir.xz);
    vec2 sunAz = sunXZLen > 1e-4 ? uSunDir.xz / sunXZLen : vec2(1.0, 0.0);
    float warmAz = pow(max(dot(dirAz, sunAz), 1e-5), 2.5);
    sky += vec3(1.15, 0.38, 0.14) * twilight * warmAz * horizonBlend * (1.0 - uCloudCover * 0.55) * 0.95;

    // Restrained moon disc & soft cool-silver halo at night (avoids bloom/PMREM glare)
    float moonCos = max(dot(dir, normalize(uMoonDir)), 0.0);
    float moonDisc = smoothstep(0.99935, 0.9997, moonCos) * 0.95;
    float moonHalo = pow(max(moonCos, 1e-5), 42.0) * 0.055;
    float moonVis = smoothstep(-0.04, 0.12, uMoonDir.y) * (1.0 - uCloudCover * 0.85);
    sky += vec3(0.76, 0.84, 0.95) * (moonDisc + moonHalo) * uNightFactor * moonVis * uMoonIntensity;

    // Crisp procedural stars at night
    if (uNightFactor > 0.05 && up > 0.05) {
      vec2 starUv = floor(dir.xz / (up + 0.35) * 260.0);
      float s = hash21(starUv);
      if (s > 0.9965) {
        float twinkle = 0.65 + 0.35 * sin(uTime * 2.8 + s * 900.0);
        float starBright = smoothstep(0.9965, 0.9999, s) * twinkle * smoothstep(0.05, 0.38, up);
        sky += vec3(0.85, 0.92, 1.0) * starBright * uNightFactor * (1.0 - uCloudCover * 0.9) * 1.4;
      }
    }

    // Layered drifting procedural clouds
    if (up > 0.025) {
      vec2 cloudUv = dir.xz / (up + 0.18) * 1.35 + vec2(uTime * 0.0085, uTime * 0.0032);
      float n1 = fbm(cloudUv);
      float n2 = fbm(cloudUv * 2.2 - vec2(uTime * 0.012, -uTime * 0.006));
      float density = n1 * 0.68 + n2 * 0.32;
      float coverage = mix(0.62, 0.30, uCloudCover);
      float cloud = smoothstep(coverage, coverage + 0.24, density);
      cloud *= smoothstep(0.025, 0.22, up);

      // Self-shadowing approximation toward sun
      vec2 shadowUv = cloudUv + normalize(uSunDir.xz + vec2(0.0001)) * 0.14;
      float nShadow = fbm(shadowUv);
      float lit = clamp(1.0 - (nShadow - n1) * 2.8, 0.22, 1.0);
      float silverLining = pow(max(sunCos, 1e-5), 10.0) * (1.0 - cloud * 0.45) * 0.65 * dayVis;

      vec3 cloudBase = mix(uHorizonColor * 0.62, vec3(0.14, 0.17, 0.22), uCloudCover * 0.65);
      vec3 cloudLit = mix(vec3(1.02, 0.99, 0.96), uSunColor * 1.15, twilight * 0.7);
      cloudLit = mix(cloudLit, vec3(0.12, 0.16, 0.24), uNightFactor);
      cloudBase = mix(cloudBase, vec3(0.04, 0.06, 0.1), uNightFactor);

      vec3 cloudCol = mix(cloudBase, cloudLit, lit * (0.45 + 0.55 * (1.0 - uCloudCover * 0.5)));
      cloudCol += uSunColor * silverLining;
      sky = mix(sky, cloudCol, cloud * (0.78 + uCloudCover * 0.2));
    }

    gl_FragColor = vec4(sky, 1.0);
  }
`;

export class SkyAtmosphere {
  public skyMesh: THREE.Mesh;
  public skyMaterial: THREE.ShaderMaterial;
  public sunLight: THREE.DirectionalLight;
  public hemiLight: THREE.HemisphereLight;
  public fillLight: THREE.DirectionalLight;
  public sunDir = new THREE.Vector3(0.5, 0.6, 0.4).normalize();
  public moonDir = new THREE.Vector3(-0.5, -0.6, -0.4).normalize();
  public nightFactor = 0;
  public fogColor = new THREE.Color(0xb8d4ec);
  public horizonColor = new THREE.Color(0xc8e0f4);
  public sunColor = new THREE.Color(0xfff1d6);
  private districtFogTint = new THREE.Vector3(1, 1, 1);
  private districtNightMood = new THREE.Color(0x3b82f6);
  private targetNightMood = new THREE.Color(0x3b82f6);

  private pmrem: THREE.PMREMGenerator;
  private envScene: THREE.Scene;
  private envSkyMesh: THREE.Mesh;
  private envCityBlocks: THREE.Mesh[] = [];
  private envRT: THREE.WebGLRenderTarget | null = null;
  private lastEnvTime = -999;
  private lastEnvCloud = -1;
  private lastEnvNight = -1;
  private elapsed = 0;
  private lightningFlash = 0;

  constructor(private renderer: THREE.WebGLRenderer, private scene: THREE.Scene) {
    this.skyMaterial = new THREE.ShaderMaterial({
      vertexShader: SKY_VERT,
      fragmentShader: SKY_FRAG,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: {
        uSunDir: { value: this.sunDir.clone() },
        uMoonDir: { value: this.moonDir.clone() },
        uZenithColor: { value: new THREE.Color(0x1f6fd1) },
        uHorizonColor: { value: new THREE.Color(0xbcdcf7) },
        uGroundColor: { value: new THREE.Color(0x3a3d42) },
        uSunColor: { value: new THREE.Color(0xfff1d6) },
        uSunIntensity: { value: 1.0 },
        uMoonIntensity: { value: 1.0 },
        uNightFactor: { value: 0.0 },
        uCloudCover: { value: 0.2 },
        uTime: { value: 0.0 },
      },
    });

    const skyGeo = new THREE.SphereGeometry(10800, 36, 22);
    this.skyMesh = new THREE.Mesh(skyGeo, this.skyMaterial);
    this.skyMesh.frustumCulled = false;
    this.skyMesh.renderOrder = -100;
    this.scene.add(this.skyMesh);

    // Primary shadow-casting directional sun/moon light
    this.sunLight = new THREE.DirectionalLight(0xfff2da, 3.0);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(1536, 1536);
    this.sunLight.shadow.camera.near = 10;
    this.sunLight.shadow.camera.far = 920;
    const d = 120;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.00045;
    this.sunLight.shadow.normalBias = 0.04;
    this.sunLight.shadow.radius = 2.4;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    // Sky/ground hemisphere bounce
    this.hemiLight = new THREE.HemisphereLight(0x9bc8ff, 0x4b473e, 0.85);
    this.scene.add(this.hemiLight);

    // Subtle cool sky/ocean rim fill light from opposite side
    this.fillLight = new THREE.DirectionalLight(0x8ec5ff, 0.45);
    this.fillLight.position.set(-120, 48, -60);
    this.scene.add(this.fillLight);

    // Dedicated lightweight PMREM environment scene (sky + luminous city silhouette at night)
    this.pmrem = new THREE.PMREMGenerator(renderer);
    this.pmrem.compileEquirectangularShader();
    this.envScene = new THREE.Scene();
    this.envSkyMesh = new THREE.Mesh(new THREE.SphereGeometry(60, 20, 12), this.skyMaterial);
    this.envScene.add(this.envSkyMesh);

    const blockGeo = new THREE.BoxGeometry(1, 1, 1);
    const cityGlowPalette = [0xffc978, 0xffe4b5, 0x93c5fd, 0xffd28a, 0x7dd3fc, 0xfdba74];
    for (let i = 0; i < 32; i++) {
      const a = (i / 32) * Math.PI * 2;
      const r = 42;
      const mat = new THREE.MeshBasicMaterial({ color: cityGlowPalette[i % cityGlowPalette.length] });
      const m = new THREE.Mesh(blockGeo, mat);
      m.position.set(Math.cos(a) * r, -1 + (i % 5) * 1.8, Math.sin(a) * r);
      m.scale.set(1.8 + (i % 3) * 1.1, 4.5 + (i % 5) * 2.8, 1.8);
      m.visible = false;
      this.envScene.add(m);
      this.envCityBlocks.push(m);
    }

    // Standard fallback FogExp2 synced with atmospheric horizon (2x expanded world)
    this.scene.fog = new THREE.FogExp2(0xb8d4ec, 0.00042);
  }

  public triggerLightning(strength = 1.0): void {
    this.lightningFlash = Math.max(this.lightningFlash, strength);
  }

  public applyDistrictMood(fogTint: [number, number, number], nightMoodHex: number, dt: number): void {
    const k = 1 - Math.exp(-1.6 * dt);
    this.districtFogTint.x += (fogTint[0] - this.districtFogTint.x) * k;
    this.districtFogTint.y += (fogTint[1] - this.districtFogTint.y) * k;
    this.districtFogTint.z += (fogTint[2] - this.districtFogTint.z) * k;
    this.targetNightMood.setHex(nightMoodHex);
    this.districtNightMood.lerp(this.targetNightMood, k);
  }

  public setShadowMapSize(size: number): void {
    const clamped = Math.max(512, Math.min(4096, size));
    const d = clamped >= 4096 ? 240 : clamped >= 2048 ? 175 : 120;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.camera.updateProjectionMatrix();
    if (this.sunLight.shadow.mapSize.x !== clamped) {
      this.sunLight.shadow.mapSize.set(clamped, clamped);
      if (this.sunLight.shadow.map) {
        this.sunLight.shadow.map.dispose();
        this.sunLight.shadow.map = null;
      }
    }
  }

  public update(dt: number, env: EnvironmentState, focusPos: THREE.Vector3, forceEnv = false): void {
    this.elapsed += dt;
    this.skyMaterial.uniforms.uTime.value = this.elapsed;

    // Decay lightning flash
    this.lightningFlash = Math.max(0, this.lightningFlash - dt * 4.2);

    // Sun angle from timeOfDay (6 = sunrise East +X, 12 = noon zenith, 18 = sunset West -X over ocean!)
    const dayAngle = ((env.timeOfDay - 6) / 24) * Math.PI * 2;
    const sunY = Math.sin(dayAngle) * 0.88;
    const sunX = Math.cos(dayAngle);
    const sunZ = -0.34;
    this.sunDir.set(sunX, sunY, sunZ).normalize();
    this.moonDir.copy(this.sunDir).negate();

    // Smooth day/twilight/night factors
    const elev = this.sunDir.y;
    const dayFactor = THREE.MathUtils.smoothstep(elev, -0.05, 0.24);
    const twilight =
      THREE.MathUtils.smoothstep(elev, -0.18, 0.02) *
      (1 - THREE.MathUtils.smoothstep(elev, 0.04, 0.28));
    this.nightFactor = 1 - THREE.MathUtils.smoothstep(elev, -0.14, 0.08);
    const storm = Math.min(1, env.cloudCover * 0.75 + env.rainIntensity * 0.45);

    // Palette interpolation
    const cZenithDay = new THREE.Color(0x165bc2);
    const cZenithSunset = new THREE.Color(0x283568);
    const cZenithNight = new THREE.Color(0x040914);
    const cZenithStorm = new THREE.Color(0x1e2834);

    const cHorizDay = new THREE.Color(0xaed4f5);
    const cHorizSunset = new THREE.Color(0xf48c5b);
    const cHorizNight = new THREE.Color(0x0f1a2d);
    const cHorizStorm = new THREE.Color(0x46525f);

    const cSunDay = new THREE.Color(0xfff4df);
    const cSunSunset = new THREE.Color(0xff8c42);

    const zenith = cZenithNight.clone().lerp(cZenithDay, dayFactor).lerp(cZenithSunset, twilight * 0.8);
    zenith.lerp(cZenithStorm.clone().multiplyScalar(1 - this.nightFactor * 0.78), storm * 0.82);

    const horiz = cHorizNight.clone().lerp(cHorizDay, dayFactor).lerp(cHorizSunset, twilight * 0.92);
    horiz.lerp(cHorizStorm.clone().multiplyScalar(1 - this.nightFactor * 0.78), storm * 0.82);

    const ground = new THREE.Color(0x3a3e44).lerp(new THREE.Color(0x0c111b), this.nightFactor);

    this.sunColor.copy(cSunDay).lerp(cSunSunset, twilight * 0.9);
    this.horizonColor.copy(horiz);
    this.fogColor.copy(horiz);
    this.fogColor.r = Math.min(1, this.fogColor.r * this.districtFogTint.x);
    this.fogColor.g = Math.min(1, this.fogColor.g * this.districtFogTint.y);
    this.fogColor.b = Math.min(1, this.fogColor.b * this.districtFogTint.z);

    if (this.lightningFlash > 0.01) {
      zenith.addScalar(this.lightningFlash * 0.65);
      horiz.addScalar(this.lightningFlash * 0.55);
    }

    const u = this.skyMaterial.uniforms;
    u.uSunDir.value.copy(this.sunDir);
    u.uMoonDir.value.copy(this.moonDir);
    u.uZenithColor.value.copy(zenith);
    u.uHorizonColor.value.copy(horiz);
    u.uGroundColor.value.copy(ground);
    u.uSunColor.value.copy(this.sunColor);
    u.uSunIntensity.value = 1.0 - storm * 0.65;
    u.uNightFactor.value = this.nightFactor;
    u.uCloudCover.value = env.cloudCover;

    // Position primary light (sun by day, moon by night) with shadow-texel snapping to stop shimmer
    const activeDir = this.sunDir.y > -0.02 ? this.sunDir : this.moonDir;
    const clampedDir = activeDir.clone();
    if (clampedDir.y < 0.22) {
      clampedDir.y = 0.22;
      clampedDir.normalize();
    }
    const snap = 2.0;
    const tx = Math.round(focusPos.x / snap) * snap;
    const ty = Math.max(0, Math.round(focusPos.y / snap) * snap);
    const tz = Math.round(focusPos.z / snap) * snap;
    this.sunLight.target.position.set(tx, ty, tz);
    this.sunLight.position.set(tx + clampedDir.x * 260, ty + clampedDir.y * 260, tz + clampedDir.z * 260);
    this.sunLight.target.updateMatrixWorld();

    if (this.sunDir.y > -0.02) {
      this.sunLight.color.copy(this.sunColor);
      this.sunLight.intensity = (0.6 + dayFactor * 2.95) * (1 - storm * 0.62) + this.lightningFlash * 4.0;
    } else {
      this.sunLight.color.setHex(0x90b6ea);
      this.sunLight.intensity = 0.22 + (1 - storm) * 0.16 + this.lightningFlash * 4.5;
    }

    this.hemiLight.color.copy(zenith).lerp(horiz, 0.55);
    this.hemiLight.groundColor.copy(ground);
    this.hemiLight.intensity = THREE.MathUtils.lerp(0.95, 0.44, this.nightFactor) + this.lightningFlash * 1.4;

    if (this.nightFactor > 0.35) {
      this.fillLight.color.copy(this.districtNightMood);
    } else {
      this.fillLight.color.setHex(0x9bd0ff);
    }
    this.fillLight.intensity = THREE.MathUtils.lerp(0.45, 0.32, this.nightFactor);

    // Keep sky dome centered on player
    this.skyMesh.position.set(focusPos.x, 0, focusPos.z);

    // Update built-in fog (tuned for 2x expanded SF Bay & Marin vistas)
    if (this.scene.fog instanceof THREE.FogExp2) {
      this.scene.fog.color.copy(this.fogColor);
      const baseDensity = THREE.MathUtils.lerp(0.00028, 0.00048, this.nightFactor);
      this.scene.fog.density = baseDensity + env.rainIntensity * 0.0011 + env.cloudCover * 0.00018;
    }

    // Balanced night exposure so streets remain legible without blown-out moon reflections
    this.renderer.toneMappingExposure = THREE.MathUtils.lerp(1.02, 1.06, this.nightFactor) - storm * 0.06;

    // Refresh PMREM environment map lazily when lighting changes meaningfully
    const timeChanged = Math.abs(env.timeOfDay - this.lastEnvTime) > 0.28;
    const cloudChanged = Math.abs(env.cloudCover - this.lastEnvCloud) > 0.14;
    const nightChanged = Math.abs(this.nightFactor - this.lastEnvNight) > 0.1;
    if (forceEnv || timeChanged || cloudChanged || nightChanged || !this.envRT) {
      this.rebuildEnvMap(env);
    }
  }

  private rebuildEnvMap(env: EnvironmentState): void {
    const showNeon = this.nightFactor > 0.25;
    const warmCool = [0.09, 0.11, 0.57, 0.08, 0.55, 0.1];
    for (let i = 0; i < this.envCityBlocks.length; i++) {
      const m = this.envCityBlocks[i];
      m.visible = showNeon;
      if (showNeon) {
        const mat = m.material as THREE.MeshBasicMaterial;
        mat.color.setHSL(warmCool[i % warmCool.length], 0.52, 0.2 * this.nightFactor + 0.05);
      }
    }
    const prev = this.envRT;
    // Dampen moon disc/halo while baking PMREM so clearcoats and wet roads don't blow out at night
    this.skyMaterial.uniforms.uMoonIntensity.value = 0.28;
    this.envRT = this.pmrem.fromScene(this.envScene, 0.035);
    this.skyMaterial.uniforms.uMoonIntensity.value = 1.0;
    this.scene.environment = this.envRT.texture;
    this.scene.environmentIntensity = THREE.MathUtils.lerp(0.92, 0.40, this.nightFactor) * (1 - env.cloudCover * 0.22);
    if (prev) prev.dispose();
    this.lastEnvTime = env.timeOfDay;
    this.lastEnvCloud = env.cloudCover;
    this.lastEnvNight = this.nightFactor;
  }

  public dispose(): void {
    this.envRT?.dispose();
    this.pmrem.dispose();
  }
}
