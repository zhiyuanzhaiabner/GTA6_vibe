import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { FullScreenQuad, Pass } from 'three/examples/jsm/postprocessing/Pass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { SSAOPass } from 'three/examples/jsm/postprocessing/SSAOPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import type { EnvironmentState, GraphicsSettings } from '../core/types';
import type { SkyAtmosphere } from './sky';

const VOLUMETRIC_FOG_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

const VOLUMETRIC_FOG_FRAG = /* glsl */ `
  precision highp float;
  varying vec2 vUv;

  uniform sampler2D tDiffuse;
  uniform sampler2D tDepth;
  uniform mat4 uInvProjection;
  uniform mat4 uInvView;
  uniform vec3 uCameraPos;
  uniform vec3 uSunDir;
  uniform vec3 uSunColor;
  uniform vec3 uFogColor;
  uniform float uFogDensity;
  uniform float uHeightFalloff;
  uniform float uScatterStrength;
  uniform float uRainIntensity;

  vec3 reconstructWorldPos(vec2 uv, float depth) {
    vec4 clip = vec4(uv * 2.0 - 1.0, depth * 2.0 - 1.0, 1.0);
    vec4 view = uInvProjection * clip;
    view /= max(abs(view.w), 1e-6) * sign(view.w + 1e-12);
    vec4 world = uInvView * view;
    return world.xyz;
  }

  void main() {
    vec4 base = texture2D(tDiffuse, vUv);
    float depth = texture2D(tDepth, vUv).r;

    // Sky pixels keep their crisp procedural scattering + add subtle screen-space sun shaft bloom
    vec3 worldPos = reconstructWorldPos(vUv, depth);
    vec3 ray = worldPos - uCameraPos;
    float dist = length(ray);
    vec3 rayDir = ray / max(dist, 0.0001);

    float sunCos = max(dot(rayDir, normalize(uSunDir)), 0.0);
    float miePhase = pow(sunCos, 8.0) * 0.55 + pow(sunCos, 42.0) * 0.45;

    if (depth >= 0.9999) {
      // Subtle atmospheric haze veil toward sun on sky
      vec3 skyShaft = uSunColor * miePhase * uScatterStrength * 0.14;
      gl_FragColor = vec4(base.rgb + skyShaft, base.a);
      return;
    }

    // Exponential height-fog optical depth integral (Crytek / Unreal formulation)
    float h0 = max(uCameraPos.y - 2.0, -5.0);
    float dy = rayDir.y * dist;
    float b = uHeightFalloff;
    float heightTerm = exp(-b * h0);
    float integral = abs(dy * b) > 0.001
      ? heightTerm * (1.0 - exp(-b * dy)) / (b * dy)
      : heightTerm;

    float clampedDist = min(dist, 1650.0);
    float fogFactor = 1.0 - exp(-uFogDensity * clampedDist * integral);
    fogFactor = clamp(fogFactor * (0.85 + uRainIntensity * 0.35), 0.0, 0.72);

    // Volumetric sun inscattering inside fog volume
    float shaftDist = smoothstep(18.0, 220.0, clampedDist);
    vec3 inscatter = mix(uFogColor, uSunColor * 1.15, clamp(miePhase * uScatterStrength * shaftDist, 0.0, 0.65));

    // Low-lying coastal mist tint
    vec3 col = mix(base.rgb, inscatter, fogFactor);
    gl_FragColor = vec4(col, base.a);
  }
`;

class VolumetricFogPass extends Pass {
  public uniforms: Record<string, THREE.IUniform>;
  private material: THREE.ShaderMaterial;
  private fsQuad: FullScreenQuad;
  private depthTexture: THREE.DepthTexture;
  private invProj = new THREE.Matrix4();

  constructor(private camera: THREE.PerspectiveCamera, depthTexture: THREE.DepthTexture) {
    super();
    this.depthTexture = depthTexture;
    this.needsSwap = true;
    this.uniforms = {
      tDiffuse: { value: null },
      tDepth: { value: depthTexture },
      uInvProjection: { value: new THREE.Matrix4() },
      uInvView: { value: new THREE.Matrix4() },
      uCameraPos: { value: new THREE.Vector3() },
      uSunDir: { value: new THREE.Vector3(0.4, 0.6, -0.3) },
      uSunColor: { value: new THREE.Color(0xfff1d6) },
      uFogColor: { value: new THREE.Color(0xb8d4ec) },
      uFogDensity: { value: 0.0018 },
      uHeightFalloff: { value: 0.022 },
      uScatterStrength: { value: 0.75 },
      uRainIntensity: { value: 0.0 },
    };
    this.material = new THREE.ShaderMaterial({
      vertexShader: VOLUMETRIC_FOG_VERT,
      fragmentShader: VOLUMETRIC_FOG_FRAG,
      uniforms: this.uniforms,
      depthTest: false,
      depthWrite: false,
    });
    this.fsQuad = new FullScreenQuad(this.material);
  }

  public setDepthTexture(tex: THREE.DepthTexture): void {
    this.depthTexture = tex;
    this.uniforms.tDepth.value = tex;
  }

  public override render(
    renderer: THREE.WebGLRenderer,
    writeBuffer: THREE.WebGLRenderTarget,
    readBuffer: THREE.WebGLRenderTarget
  ): void {
    // Guard against WebGL feedback loop: only bind depthTexture if it belongs to readBuffer, not writeBuffer
    if (writeBuffer.depthTexture === this.depthTexture) {
      return;
    }
    this.camera.updateMatrixWorld();
    this.invProj.copy(this.camera.projectionMatrix).invert();
    this.uniforms.tDiffuse.value = readBuffer.texture;
    this.uniforms.tDepth.value = readBuffer.depthTexture ?? this.depthTexture;
    this.uniforms.uInvProjection.value.copy(this.invProj);
    this.uniforms.uInvView.value.copy(this.camera.matrixWorld);
    this.uniforms.uCameraPos.value.copy(this.camera.position);

    if (this.renderToScreen) {
      renderer.setRenderTarget(null);
    } else {
      renderer.setRenderTarget(writeBuffer);
      if (this.clear) renderer.clear(renderer.autoClearColor, renderer.autoClearDepth, renderer.autoClearStencil);
    }
    this.fsQuad.render(renderer);
  }

  public override dispose(): void {
    this.material.dispose();
    this.fsQuad.dispose();
  }
}

export class PostProcessPipeline {
  public composer: EffectComposer;
  private renderPass: RenderPass;
  private ssaoPass: SSAOPass | null = null;
  private volumetricPass: VolumetricFogPass;
  private bloomPass: UnrealBloomPass;
  private outputPass: OutputPass;
  private rt1: THREE.WebGLRenderTarget;
  private rt2: THREE.WebGLRenderTarget;
  private depthTex1: THREE.DepthTexture;
  private depthTex2: THREE.DepthTexture;

  constructor(
    private renderer: THREE.WebGLRenderer,
    private scene: THREE.Scene,
    private camera: THREE.PerspectiveCamera,
    private settings: GraphicsSettings
  ) {
    const size = new THREE.Vector2();
    renderer.getDrawingBufferSize(size);
    const w = Math.max(1, size.x);
    const h = Math.max(1, size.y);

    // Distinct DepthTextures per ping-pong target prevent any WebGL feedback loop
    this.depthTex1 = new THREE.DepthTexture(w, h, THREE.UnsignedIntType);
    this.depthTex2 = new THREE.DepthTexture(w, h, THREE.UnsignedIntType);

    this.rt1 = new THREE.WebGLRenderTarget(w, h, {
      type: THREE.HalfFloatType,
      depthBuffer: true,
      depthTexture: this.depthTex1,
    });
    this.rt2 = new THREE.WebGLRenderTarget(w, h, {
      type: THREE.HalfFloatType,
      depthBuffer: true,
      depthTexture: this.depthTex2,
    });

    this.composer = new EffectComposer(renderer, this.rt1);
    // Replace cloned renderTarget2 (which can share depthTexture reference) with our isolated rt2
    this.composer.renderTarget2.dispose();
    this.composer.renderTarget2 = this.rt2;
    this.composer.writeBuffer = this.rt2;
    this.composer.readBuffer = this.rt1;
    this.composer.setPixelRatio(renderer.getPixelRatio());
    this.composer.setSize(window.innerWidth, window.innerHeight);

    this.renderPass = new RenderPass(scene, camera);
    this.composer.addPass(this.renderPass);

    this.volumetricPass = new VolumetricFogPass(camera, this.depthTex1);
    this.volumetricPass.enabled = settings.volumetricFog;
    this.composer.addPass(this.volumetricPass);

    // Screen-Space Ambient Occlusion (SSAO) rendered at half resolution for high FPS
    try {
      const aoW = Math.max(1, Math.floor(window.innerWidth * 0.5));
      const aoH = Math.max(1, Math.floor(window.innerHeight * 0.5));
      this.ssaoPass = new SSAOPass(scene, camera, aoW, aoH, 10);
      this.ssaoPass.kernelRadius = 2.4;
      this.ssaoPass.minDistance = 0.0014;
      this.ssaoPass.maxDistance = 0.085;
      this.ssaoPass.output = SSAOPass.OUTPUT.Default;
      this.ssaoPass.enabled = settings.ssao;
      this.composer.addPass(this.ssaoPass);
    } catch {
      this.ssaoPass = null;
    }

    // Subtle photorealistic bloom (headlights, skyscrapers at night, muzzle flashes, explosions)
    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(Math.floor(window.innerWidth * 0.5), Math.floor(window.innerHeight * 0.5)),
      0.22,
      0.38,
      1.08
    );
    this.bloomPass.enabled = settings.bloom;
    this.composer.addPass(this.bloomPass);

    // ACES Filmic tone mapping + sRGB conversion
    this.outputPass = new OutputPass();
    this.composer.addPass(this.outputPass);
  }

  public applySettings(settings: GraphicsSettings): void {
    this.settings = settings;
    this.volumetricPass.enabled = settings.volumetricFog;
    if (this.ssaoPass) this.ssaoPass.enabled = settings.ssao;
    this.bloomPass.enabled = settings.bloom;
    this.renderer.shadowMap.enabled = settings.shadows;
    const pr = Math.min(window.devicePixelRatio || 1, settings.pixelRatioCap);
    this.renderer.setPixelRatio(pr);
    this.resize(window.innerWidth, window.innerHeight);
  }

  public resize(width: number, height: number): void {
    const w = Math.max(1, width);
    const h = Math.max(1, height);
    const pr = this.renderer.getPixelRatio();
    this.renderer.setSize(w, h, false);
    this.composer.setPixelRatio(pr);
    this.composer.setSize(w, h);
    if (this.rt1.depthTexture) {
      this.volumetricPass.setDepthTexture(this.rt1.depthTexture);
    }
    const bloomScale = this.settings.ssaoScale >= 0.9 ? 1.0 : 0.5;
    this.bloomPass.setSize(Math.max(1, Math.floor(w * bloomScale)), Math.max(1, Math.floor(h * bloomScale)));
    if (this.ssaoPass) {
      const aoScale = THREE.MathUtils.clamp(this.settings.ssaoScale || 0.5, 0.35, 1.0);
      this.ssaoPass.setSize(Math.max(1, Math.floor(w * aoScale)), Math.max(1, Math.floor(h * aoScale)));
    }
  }

  public update(env: EnvironmentState, sky: SkyAtmosphere): void {
    const u = this.volumetricPass.uniforms;
    u.uSunDir.value.copy(sky.sunDir);
    u.uSunColor.value.copy(sky.sunColor);
    u.uFogColor.value.copy(sky.fogColor);
    const baseDensity = THREE.MathUtils.lerp(0.00072, 0.00115, sky.nightFactor);
    u.uFogDensity.value = baseDensity + env.rainIntensity * 0.0022;
    u.uHeightFalloff.value = THREE.MathUtils.lerp(0.024, 0.016, env.rainIntensity);
    u.uScatterStrength.value = (1 - sky.nightFactor * 0.72) * (1 - env.cloudCover * 0.55) * 0.9;
    u.uRainIntensity.value = env.rainIntensity;

    // Slightly stronger bloom at night for neon/headlight glow without washing out daylight
    this.bloomPass.strength = THREE.MathUtils.lerp(0.18, 0.38, sky.nightFactor) + env.rainIntensity * 0.06;
    this.bloomPass.threshold = THREE.MathUtils.lerp(1.12, 0.86, sky.nightFactor);
  }

  public render(): void {
    this.composer.render();
  }

  public dispose(): void {
    this.volumetricPass.dispose();
    this.ssaoPass?.dispose();
    this.bloomPass.dispose();
    this.outputPass.dispose();
    this.rt1.dispose();
    this.rt2.dispose();
    this.depthTex1.dispose();
    this.depthTex2.dispose();
  }
}
