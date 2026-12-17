import * as THREE from 'three';
import { COLLISION_GROUPS, makeCollisionGroups, WORLD } from '../core/config';
import { PhysicsWorld, RAPIER } from '../core/physics';
import type { TextureLibrary } from '../core/textures';
import type { SkyAtmosphere } from '../graphics/sky';

const OCEAN_VERT = /* glsl */ `
  uniform float uTime;
  varying vec3 vWorldPos;
  varying vec3 vNormal;
  varying float vWave;

  float shoreCalmFactor(vec2 p) {
    // Calm waves near western Ocean Beach (x > -475), SE port harbor, and SW SFO airport peninsula
    float westBeach = clamp((-458.0 - p.x) / 48.0, 0.16, 1.0);
    float inPortX = smoothstep(210.0, 260.0, p.x) * (1.0 - smoothstep(860.0, 930.0, p.x));
    float inPortZ = smoothstep(410.0, 460.0, p.y) * (1.0 - smoothstep(930.0, 1020.0, p.y));
    float portCalm = 1.0 - inPortX * inPortZ * 0.72;
    float inAirX = smoothstep(-1090.0, -1040.0, p.x) * (1.0 - smoothstep(-460.0, -420.0, p.x));
    float inAirZ = smoothstep(510.0, 560.0, p.y) * (1.0 - smoothstep(1060.0, 1120.0, p.y));
    float airCalm = 1.0 - inAirX * inAirZ * 0.75;
    float inBeachZ = step(p.y, 410.0) * step(-410.0, p.y);
    float southBeach = inBeachZ * (1.0 - westBeach);
    return clamp((1.0 - southBeach) * portCalm * airCalm, 0.16, 1.0);
  }

  float waveHeight(vec2 p, float t) {
    float w = 0.0;
    w += sin(p.x * 0.068 + p.y * 0.028 + t * 1.42) * 0.28;
    w += sin(p.x * 0.038 - p.y * 0.082 + t * 1.08) * 0.21;
    w += sin(p.x * 0.155 + p.y * 0.12 - t * 2.05) * 0.085;
    w += cos(p.x * 0.021 + p.y * 0.019 - t * 0.72) * 0.14;
    return w;
  }

  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    float calm = shoreCalmFactor(wp.xz);
    float h = waveHeight(wp.xz, uTime) * calm;
    wp.y += h;
    vWave = h;

    float e = 0.85;
    float hx = waveHeight(wp.xz + vec2(e, 0.0), uTime) * calm;
    float hz = waveHeight(wp.xz + vec2(0.0, e), uTime) * calm;
    vNormal = normalize(vec3(h - hx, e, h - hz));
    vWorldPos = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const OCEAN_FRAG = /* glsl */ `
  precision highp float;
  uniform float uTime;
  uniform vec3 uSunDir;
  uniform vec3 uSunColor;
  uniform vec3 uZenithColor;
  uniform vec3 uHorizonColor;
  uniform float uNightFactor;
  uniform float uRainIntensity;
  uniform sampler2D uNormalMap;

  varying vec3 vWorldPos;
  varying vec3 vNormal;
  varying float vWave;

  void main() {
    vec2 uv1 = vWorldPos.xz * 0.019 + vec2(uTime * 0.034, uTime * 0.017);
    vec2 uv2 = vWorldPos.xz * 0.037 + vec2(-uTime * 0.023, uTime * 0.029);
    vec3 n1 = texture2D(uNormalMap, uv1).rgb * 2.0 - 1.0;
    vec3 n2 = texture2D(uNormalMap, uv2).rgb * 2.0 - 1.0;
    float chop = 0.30 + uRainIntensity * 0.22;
    vec3 detailN = normalize(vec3((n1.x + n2.x) * chop, 1.0, (n1.y + n2.y) * chop));
    vec3 N = normalize(mix(vNormal, detailN, 0.56));

    vec3 V = normalize(cameraPosition - vWorldPos);
    vec3 L = normalize(uSunDir);
    vec3 H = normalize(L + V);

    // Coastal turquoise shallows near western Ocean Beach & SE port edges
    float distWestShore = max(0.0, -450.0 - vWorldPos.x);
    float shallowBeach = exp(-distWestShore * 0.022) * step(vWorldPos.z, 415.0) * step(-415.0, vWorldPos.z);
    float distPort = max(0.0, vWorldPos.z - 640.0);
    float shallowPort = exp(-distPort * 0.032) * step(230.0, vWorldPos.x) * step(vWorldPos.x, 890.0);
    float shallow = clamp(shallowBeach + shallowPort * 0.65, 0.0, 1.0);

    vec3 deepCol = mix(vec3(0.015, 0.105, 0.195), vec3(0.007, 0.026, 0.058), uNightFactor);
    vec3 shallowCol = mix(vec3(0.045, 0.44, 0.50), vec3(0.012, 0.095, 0.14), uNightFactor);
    vec3 waterBase = mix(deepCol, shallowCol, shallow);

    // Subtle subsurface scattering glow on sunlit wave crests
    float sss = pow(max(dot(V, -L + N * 0.45), 0.0), 3.0) * smoothstep(-0.1, 0.45, vWave);
    waterBase += vec3(0.03, 0.34, 0.36) * sss * (1.0 - uNightFactor) * 0.55;

    // Schlick Fresnel sky reflection
    float fresnel = pow(1.0 - max(dot(N, V), 0.0), 4.2);
    fresnel = clamp(0.06 + fresnel * 0.88, 0.0, 0.94);
    vec3 skyRefl = mix(uZenithColor * 0.72, uHorizonColor * 1.1, fresnel);
    vec3 col = mix(waterBase, skyRefl, fresnel);

    // Crisp sun specular glitter path
    float spec = pow(max(dot(N, H), 0.0), 230.0) * 4.2 + pow(max(dot(N, H), 0.0), 28.0) * 0.24;
    float sunVis = smoothstep(-0.05, 0.12, L.y) * (1.0 - uRainIntensity * 0.65);
    col += uSunColor * spec * sunVis;

    // Moon shimmer at night
    vec3 ML = normalize(-uSunDir);
    vec3 MH = normalize(ML + V);
    float mSpec = pow(max(dot(N, MH), 0.0), 120.0) * 1.05 * uNightFactor;
    col += vec3(0.65, 0.82, 1.0) * mSpec;

    // Rolling shoreline surf foam tucked right against the western Ocean Beach waterline
    float nearWestBeach = step(vWorldPos.x, -444.0) * step(-478.0, vWorldPos.x) * step(vWorldPos.z, 405.0) * step(-405.0, vWorldPos.z);
    float foamWave = sin(distWestShore * 0.85 - uTime * 2.4 + n1.x * 2.2);
    float foamBand = smoothstep(13.5, 0.5, distWestShore) * nearWestBeach;
    float foam = smoothstep(0.32, 0.8, foamWave * 0.5 + 0.5) * foamBand;
    foam = max(foam, smoothstep(3.5, 0.0, distWestShore) * 0.82 * nearWestBeach);

    // Faint whitecaps on high open-ocean wave crests during storm/wind
    float crestFoam = smoothstep(0.38 - uRainIntensity * 0.15, 0.62, vWave + n2.x * 0.14) * (0.2 + uRainIntensity * 0.55);
    foam = clamp(foam + crestFoam, 0.0, 0.88);
    col = mix(col, vec3(0.92, 0.96, 0.99) * (1.0 - uNightFactor * 0.72), foam);

    // Distance atmospheric horizon blend (tuned for 4-5x expanded SF Bay)
    float camDist = length(cameraPosition - vWorldPos);
    float fogT = 1.0 - exp(-pow(camDist * 0.00052, 1.65));
    col = mix(col, uHorizonColor, clamp(fogT, 0.0, 0.97));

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
    // 1. Dynamic custom-shader ocean mesh covering all coastal hubs & distant horizons
    this.material = new THREE.ShaderMaterial({
      vertexShader: OCEAN_VERT,
      fragmentShader: OCEAN_FRAG,
      uniforms: {
        uTime: { value: 0 },
        uSunDir: { value: new THREE.Vector3(0.4, 0.6, -0.3) },
        uSunColor: { value: new THREE.Color(0xfff1d6) },
        uZenithColor: { value: new THREE.Color(0x165bc2) },
        uHorizonColor: { value: new THREE.Color(0xaed4f5) },
        uNightFactor: { value: 0.0 },
        uRainIntensity: { value: 0.0 },
        uNormalMap: { value: textures.waterNormal },
      },
    });

    const oceanGeo = new THREE.PlaneGeometry(8400, 8400, 128, 128);
    oceanGeo.rotateX(-Math.PI / 2);
    this.mesh = new THREE.Mesh(oceanGeo, this.material);
    this.mesh.position.set(0, this.waterLevel, -120);
    this.scene.add(this.mesh);

    // 2. Rapier3D physics buoyancy sensor plane (ready for swimming & boat entry detection)
    const sensorDesc = RAPIER.ColliderDesc.cuboid(4200, 0.25, 4200)
      .setTranslation(0, this.waterLevel - 0.15, -120)
      .setSensor(true);
    this.sensorCollider = this.physics.world.createCollider(sensorDesc);
    this.physics.registerCollider(this.sensorCollider, {
      kind: 'ground',
      id: 'ocean_buoyancy_plane',
      object: this,
      material: 'water',
    });

    // 3. Underwater seabed floor so sinking bodies/wrecks stop cleanly below water
    const seabedDesc = RAPIER.ColliderDesc.cuboid(4200, 1.0, 4200)
      .setTranslation(0, this.waterLevel - 9.5, -120)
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
   * Exact CPU counterpart of OCEAN_VERT's waveHeight for deterministic buoyancy physics.
   */
  public sampleWaveHeight(x: number, z: number, t = this.elapsed): number {
    const westBeach = clamp01((-458.0 - x) / 48.0);
    const westCalm = Math.max(0.16, westBeach);
    const inPortX = smoothstep(210.0, 260.0, x) * (1.0 - smoothstep(860.0, 930.0, x));
    const inPortZ = smoothstep(410.0, 460.0, z) * (1.0 - smoothstep(930.0, 1020.0, z));
    const portCalm = 1.0 - inPortX * inPortZ * 0.72;
    const inAirX = smoothstep(-1090.0, -1040.0, x) * (1.0 - smoothstep(-460.0, -420.0, x));
    const inAirZ = smoothstep(510.0, 560.0, z) * (1.0 - smoothstep(1060.0, 1120.0, z));
    const airCalm = 1.0 - inAirX * inAirZ * 0.75;
    const southBeach = z <= 410.0 && z >= -410.0 ? 1.0 - westCalm : 0.0;
    const calm = Math.max(0.16, clamp01((1.0 - southBeach) * portCalm * airCalm));

    const w =
      Math.sin(x * 0.068 + z * 0.028 + t * 1.42) * 0.28 +
      Math.sin(x * 0.038 - z * 0.082 + t * 1.08) * 0.21 +
      Math.sin(x * 0.155 + z * 0.12 - t * 2.05) * 0.085 +
      Math.cos(x * 0.021 + z * 0.019 - t * 0.72) * 0.14;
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

    // 4 Illuminated maritime navigation buoys (Golden Gate strait, SE Port channel & Ocean Beach pier)
    const buoys: { x: number; z: number; color: number; label: string }[] = [
      { x: -72, z: -664, color: 0xef4444, label: 'buoy_golden_gate_w' },
      { x: 72, z: -664, color: 0x22c55e, label: 'buoy_golden_gate_e' },
      { x: 540, z: 860, color: 0xef4444, label: 'buoy_port_channel' },
      { x: -585, z: -48, color: 0x22c55e, label: 'buoy_pier_approach' },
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

    // 2 Sleek floating harbor speedboats moored beside the SE Port boat launch ramps
    const boats: { x: number; z: number; yaw: number; accent: number; label: string }[] = [
      { x: 312, z: 710, yaw: Math.PI + 0.12, accent: 0x0ea5e9, label: 'boat_ramp_west' },
      { x: 790, z: 710, yaw: Math.PI - 0.18, accent: 0xf43f5e, label: 'boat_ramp_east' },
    ];
    for (const bt of boats) {
      const g = new THREE.Group();
      const hullMat = new THREE.MeshPhysicalMaterial({
        color: 0xf8fafc,
        clearcoat: 0.9,
        clearcoatRoughness: 0.1,
        roughness: 0.25,
      });
      const stripeMat = new THREE.MeshStandardMaterial({ color: bt.accent, roughness: 0.35, metalness: 0.2 });
      const hull = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.95, 6.4), hullMat);
      hull.castShadow = true;
      g.add(hull);
      const bow = new THREE.Mesh(new THREE.ConeGeometry(1.65, 2.2, 4), hullMat);
      bow.rotation.set(-Math.PI * 0.5, Math.PI * 0.25, 0);
      bow.scale.set(1.0, 1.0, 0.42);
      bow.position.set(0, 0.02, -4.1);
      g.add(bow);
      const stripe = new THREE.Mesh(new THREE.BoxGeometry(2.48, 0.22, 6.2), stripeMat);
      stripe.position.y = 0.18;
      g.add(stripe);
      const windshield = new THREE.Mesh(
        new THREE.BoxGeometry(2.05, 0.62, 1.3),
        new THREE.MeshPhysicalMaterial({ color: 0x0f172a, metalness: 0.6, roughness: 0.08, clearcoat: 1.0 })
      );
      windshield.position.set(0, 0.72, -1.0);
      windshield.rotation.x = 0.32;
      g.add(windshield);
      const cabin = new THREE.Mesh(
        new THREE.BoxGeometry(1.85, 0.35, 2.4),
        new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.8 })
      );
      cabin.position.set(0, 0.46, 0.9);
      g.add(cabin);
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
        // Upward buoyancy force distributed across sample pontoons
        const upForce = (mass * gAbs * cfg.buoyancyStrength * subRatio) / nPts;

        // Point velocity = linvel + angvel x r (for realistic vertical/horizontal water damping)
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

  public update(dt: number, sky: SkyAtmosphere, rainIntensity: number): void {
    this.elapsed += dt;
    const u = this.material.uniforms;
    u.uTime.value = this.elapsed;
    u.uSunDir.value.copy(sky.sunDir);
    u.uSunColor.value.copy(sky.sunColor);
    u.uZenithColor.value.copy(sky.skyMaterial.uniforms.uZenithColor.value);
    u.uHorizonColor.value.copy(sky.horizonColor);
    u.uNightFactor.value = sky.nightFactor;
    u.uRainIntensity.value = rainIntensity;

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
      sampleY: Number(this.sampleWaveHeight(-280, 0).toFixed(3)),
      buoys: this.buoyantBodies.map((b) => ({
        label: b.label ?? 'body',
        y: Number(b.body.translation().y.toFixed(3)),
      })),
    };
  }
}
