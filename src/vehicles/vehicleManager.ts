import * as THREE from 'three';
import type { AssetLoader } from '../assets/assetLoader';
import type { CharacterArchetype, CharacterJoints, RosterVehicleId } from '../assets/types';
import type { SoundEngine } from '../core/audio';
import { COLLISION_GROUPS, makeCollisionGroups, WORLD } from '../core/config';
import type { InputManager } from '../core/input';
import { RAPIER, type PhysicsWorld } from '../core/physics';
import type { GodModeState, GraphicsPreset, VehicleType } from '../core/types';
import type { VfxSystem } from '../graphics/vfx';
import type { PlayerController } from '../player/playerController';
import { getTerrainHeight } from '../world/cityLayout';
import type { DestructibleManager } from '../world/destructibles';
import type { OceanSystem } from '../world/oceanBuoyancy';
import {
  stepAircraftVehicle,
  updateAircraftProjectiles,
  updateAircraftVehicleVisuals,
} from './aircraftPhysics';
import { stepBoatVehicle, updateBoatVehicleVisuals } from './boatPhysics';
import { stepGroundVehicle, updateGroundVehicleVisuals } from './groundPhysics';
import { stepMilitaryVehicle, updateMilitaryVehicleVisuals } from './militaryPhysics';
import {
  VEHICLE_SPECS,
  createEmptyVehicleInput,
  getParticleScaleForPreset,
  type VehicleCameraMode,
  type VehicleControlInput,
  type VehicleDetachablePart,
  type VehicleDomain,
  type VehicleHandlingSpec,
  type VehicleHudSnapshot,
  type VehicleInstance,
  type VehiclePhysicsContext,
  type VehicleWindowRuntime,
  type WheelRuntime,
} from './vehicleTypes';

const MAX_VEHICLES = 28;
const IDLE_SLEEP_DIST = 260;
const IDLE_SLEEP_DIST_SQ = IDLE_SLEEP_DIST * IDLE_SLEEP_DIST;
const VISUAL_UPDATE_DIST = 380;
const VISUAL_UPDATE_DIST_SQ = VISUAL_UPDATE_DIST * VISUAL_UPDATE_DIST;
const NIGHT_HEADLIGHT_THRESHOLD = 0.25;

// Phase 4.5 interactive doors, carjacking, bailout & multi-stage destruction constants
const BAILOUT_SPEED_MS = 5.5;
const FIRE_COUNTDOWN_SEC = 3.8;
const BURNOUT_DURATION_SEC = 18.0;
const MAX_DETACHED_DEBRIS = 28;
const DEBRIS_LIFETIME_SEC = 12.0;
const MAX_RAGDOLL_NPCS = 12;
const RAGDOLL_NPC_LIFETIME_SEC = 14.0;
const CHAIN_EXPLOSION_BASE_DELAY = 0.08;

interface DetachedDebrisPart {
  obj: THREE.Object3D;
  body: RAPIER.RigidBody | null;
  age: number;
  maxAge: number;
}

interface RagdollNpc {
  root: THREE.Object3D;
  joints: CharacterJoints;
  body: RAPIER.RigidBody;
  age: number;
  maxAge: number;
}

interface PendingChainExplosion {
  vehicle: VehicleInstance;
  delay: number;
}

export interface VehicleSpawnOptions {
  occupied?: boolean;
  npcArchetype?: CharacterArchetype;
}

export interface VehicleExitInfo {
  bailedOut: boolean;
  damage: number;
  speedKmh: number;
}

function normalizeNodeName(name: string): string {
  return name.replace(/\.\d+$/, '');
}

function poseSeatedNpc(joints: CharacterJoints): void {
  joints.hips.position.y = 0.62;
  joints.hips.rotation.set(0, 0, 0);
  joints.spine.rotation.set(0.08, 0, 0);
  joints.head.rotation.set(-0.04, 0, 0);
  joints.armL.rotation.set(-1.12, -0.18, 0.14);
  joints.armR.rotation.set(-1.12, 0.18, -0.14);
  joints.legL.rotation.set(-1.42, 0, 0.1);
  joints.legR.rotation.set(-1.42, 0, -0.1);
}

function defaultNpcArchetypeFor(spec: VehicleHandlingSpec): CharacterArchetype {
  if (spec.isTank || spec.isHumvee) return 'military_soldier';
  if (spec.hasSiren) return 'police_officer';
  return Math.random() < 0.45 ? 'business_suit' : 'civilian_casual';
}

/**
 * Per-vehicle longitudinal offset (in raw procedural model space, BEFORE PI flip)
 * so the Rapier collider cuboid and visual mesh align cleanly around the hull/fuselage center.
 */
const PROCEDURAL_Z_OFFSET: Partial<Record<RosterVehicleId, number>> = {
  main_battle_tank: 0.2,
  powerboat: 0.2,
  luxury_yacht: 0.6,
  stealth_fighter: 1.3,
  vtol_jumpjet: 1.1,
  carrier_fighter: 1.2,
  airliner: -1.2,
  business_jet: 0.0,
  stunt_plane: -0.25,
  cargo_turboprop: -1.4,
  attack_heli: -2.0,
};

/**
 * Low-Y bounding thresholds (raw procedural model space) used to isolate unnamed
 * landing-gear struts and tires on fixed-wing aircraft for smooth G-key retraction.
 */
const AIRCRAFT_GEAR_BOUNDS: Partial<
  Record<RosterVehicleId, { minY: number; maxY: number; maxAbsX: number }>
> = {
  stealth_fighter: { minY: 0.48, maxY: 1.35, maxAbsX: 2.5 },
  vtol_jumpjet: { minY: 0.48, maxY: 1.25, maxAbsX: 2.2 },
  carrier_fighter: { minY: 0.48, maxY: 1.32, maxAbsX: 2.4 },
  airliner: { minY: 0.65, maxY: 2.35, maxAbsX: 4.2 },
  business_jet: { minY: 0.45, maxY: 1.35, maxAbsX: 2.4 },
  stunt_plane: { minY: 0.25, maxY: 1.28, maxAbsX: 1.5 },
  cargo_turboprop: { minY: 0.6, maxY: 1.38, maxAbsX: 2.6 },
};

/** Roof lightbar beacon placement (raw procedural model space, y=0 at tire bottom). */
const SIREN_BEACON_LAYOUT: Partial<
  Record<RosterVehicleId, { y: number; z: number; width: number; redBoth?: boolean }>
> = {
  police_cruiser: { y: 1.59, z: -0.02, width: 1.32 },
  swat_van: { y: 2.47, z: -1.28, width: 1.48 },
  fire_truck: { y: 2.79, z: -4.18, width: 2.1, redBoth: true },
  ambulance: { y: 2.24, z: -1.22, width: 1.78, redBoth: true },
};

export interface VehicleAudioParams {
  inVehicle: boolean;
  vehicleType: VehicleType | null;
  rpm: number;
  throttle: number;
  skid: number;
  nitro: boolean;
  sirenLevel: number;
}

export interface MinimapVehicleEntry {
  x: number;
  z: number;
  yaw: number;
  isPolice: boolean;
  isPlayer: boolean;
  isHeli: boolean;
  domain: VehicleDomain;
  id: RosterVehicleId;
}

function normalizeAngle(angle: number): number {
  if (!Number.isFinite(angle)) return 0;
  const twoPi = Math.PI * 2;
  return ((((angle + Math.PI) % twoPi) + twoPi) % twoPi) - Math.PI;
}

function dampAngle(current: number, target: number, lambda: number, dt: number): number {
  const diff = normalizeAngle(target - current);
  return current + diff * (1 - Math.exp(-lambda * dt));
}

function computeGroundClearance(spec: VehicleHandlingSpec): number {
  if (spec.domain === 'boat' || spec.domain === 'aircraft') return 0;
  if (spec.isTank) return 0.2;
  if (spec.isMotorcycle) return 0.16;
  return Math.min(0.32, Math.max(0.16, spec.wheelRadius * 0.56));
}

function mapToAudioVehicleType(v: VehicleInstance): VehicleType {
  if (v.spec.isHelicopter) return 'helicopter';
  if (v.id === 'vtol_jumpjet' && v.vtolMode) return 'helicopter';
  if (v.id === 'stunt_plane' || v.id === 'cargo_turboprop') return 'helicopter';
  if (v.spec.isMotorcycle) return 'motorcycle';
  switch (v.id) {
    case 'hypercar':
    case 'supercar_v12':
    case 'jdm_tuner':
    case 'stealth_fighter':
    case 'carrier_fighter':
    case 'vtol_jumpjet':
    case 'airliner':
    case 'business_jet':
      return 'supercar';
    case 'muscle_1969':
    case 'pony_v8':
    case 'powerboat':
      return 'muscle';
    case 'police_cruiser':
    case 'ambulance':
      return 'police';
    default:
      return 'suv';
  }
}

function cloneMaterialsOnce(
  objects: THREE.Object3D[],
  createdMats: Map<string, THREE.Material>
): void {
  const cloneOne = (mat: THREE.Material): THREE.Material => {
    const existing = createdMats.get(mat.uuid);
    if (existing) return existing;
    const cloned = mat.clone();
    createdMats.set(mat.uuid, cloned);
    return cloned;
  };
  for (let i = 0; i < objects.length; i++) {
    objects[i].traverse((node) => {
      const mesh = node as THREE.Mesh;
      if (!mesh.isMesh || !mesh.material) return;
      if (Array.isArray(mesh.material)) {
        mesh.material = mesh.material.map(cloneOne);
      } else {
        mesh.material = cloneOne(mesh.material);
      }
    });
  }
}

function applyLightEmissiveState(objects: THREE.Object3D[], on: boolean): void {
  const scale = on ? 1.0 : 0.22;
  for (let i = 0; i < objects.length; i++) {
    objects[i].traverse((node) => {
      const mesh = node as THREE.Mesh;
      if (!mesh.isMesh || !mesh.material || Array.isArray(mesh.material)) return;
      const mat = mesh.material as THREE.MeshBasicMaterial | THREE.MeshStandardMaterial;
      if ('emissiveIntensity' in mat && typeof mat.emissiveIntensity === 'number') {
        mat.emissiveIntensity = on ? 2.0 : 0.08;
      } else if ('color' in mat && mat.color) {
        if (!mat.userData.baseColor) {
          mat.userData.baseColor = mat.color.clone();
        }
        const base = mat.userData.baseColor as THREE.Color;
        mat.color.copy(base).multiplyScalar(scale);
      }
    });
  }
}

/**
 * Manages the lifecycle, Rapier3D bodies, enter/exit flow, 3 camera modes,
 * domain physics dispatch, audio snapshots, and showcase spawning for all 32 vehicles.
 */
export class VehicleManager {
  public activeVehicle: VehicleInstance | null = null;
  public vehicles: VehicleInstance[] = [];
  public cameraMode: VehicleCameraMode = 'chase';

  private readonly ctx: VehiclePhysicsContext;
  private uidCounter = 0;

  // Shared beacon geometry & dedicated charred wreck materials (never mutating SharedAssetCache)
  private readonly sirenBeaconGeo = new THREE.BoxGeometry(1, 0.11, 0.24);
  private readonly matCharredHull = new THREE.MeshStandardMaterial({
    color: 0x161719,
    roughness: 0.96,
    metalness: 0.18,
  });
  private readonly matCharredRust = new THREE.MeshStandardMaterial({
    color: 0x3b261c,
    roughness: 0.92,
    metalness: 0.22,
  });
  private readonly ownedMaterials = new Map<string, THREE.Material[]>();
  private readonly vehicleCollisionMask = makeCollisionGroups(
    COLLISION_GROUPS.VEHICLE,
    COLLISION_GROUPS.WORLD |
      COLLISION_GROUPS.VEHICLE |
      COLLISION_GROUPS.PLAYER |
      COLLISION_GROUPS.TRAFFIC |
      COLLISION_GROUPS.PED |
      COLLISION_GROUPS.DESTRUCTIBLE |
      COLLISION_GROUPS.DEBRIS
  );
  private readonly debrisCollisionMask = makeCollisionGroups(
    COLLISION_GROUPS.DEBRIS,
    COLLISION_GROUPS.WORLD |
      COLLISION_GROUPS.VEHICLE |
      COLLISION_GROUPS.DEBRIS |
      COLLISION_GROUPS.DESTRUCTIBLE
  );
  private readonly worldOnlyMask = makeCollisionGroups(0xffff, COLLISION_GROUPS.WORLD);
  private readonly camCollisionMask = makeCollisionGroups(
    0xffff,
    COLLISION_GROUPS.WORLD | COLLISION_GROUPS.DESTRUCTIBLE
  );
  private readonly exitBlockMask = makeCollisionGroups(
    0xffff,
    COLLISION_GROUPS.WORLD | COLLISION_GROUPS.VEHICLE | COLLISION_GROUPS.DESTRUCTIBLE
  );

  // Detached parts, ragdolled carjacked NPCs, and chain-reaction explosion queue
  private readonly activeDebrisParts: DetachedDebrisPart[] = [];
  private readonly activeRagdollNpcs: RagdollNpc[] = [];
  private readonly pendingExplosions: PendingChainExplosion[] = [];
  private inExplosionDispatch = false;
  private explosionHookCalled = false;
  private readonly windowRaycaster = new THREE.Raycaster();
  private readonly destroyedVehicleIds = new Set<string>();
  public lastExitInfo: VehicleExitInfo | null = null;

  // Cached player physics handles while seated inside a vehicle (prevents self-collision)
  private seatedPlayer: PlayerController | null = null;
  private seatedPlayerBody: RAPIER.RigidBody | null = null;
  private seatedPlayerCollider: RAPIER.Collider | null = null;
  private savedPlayerCollisionGroups: number | null = null;

  // Per-frame input & sub-step guards (prevents double-toggles & double consumeLook())
  private lastActiveInput: VehicleControlInput | null = null;
  private lastFrameInputRef: VehicleControlInput | null = null;
  private readonly repeatStepInput: VehicleControlInput = createEmptyVehicleInput();
  private readonly visualStepInput: VehicleControlInput = createEmptyVehicleInput();
  private steppedThisFrame = false;
  private hasFrameAim = false;
  private frameAimDX = 0;
  private frameAimDY = 0;

  // Smooth camera state
  private camYawOffset = 0;
  private camPitch = 0.22;
  private camIdleTimer = 0;
  private smoothedChaseYaw = 0;
  private smoothedChasePitch = 0.22;
  private currentCamDist = 6.5;
  private chaseInitialized = false;
  private orbitAngle = 0.65;
  private orbitPitch = 0.28;
  private needsFovReset = false;
  private readonly lastCameraPos = new THREE.Vector3();

  // Reusable scratch math objects (zero per-frame heap allocations)
  private readonly tmpPos = new THREE.Vector3();
  private readonly tmpQuat = new THREE.Quaternion();
  private readonly tmpFwd = new THREE.Vector3();
  private readonly tmpRight = new THREE.Vector3();
  private readonly tmpUp = new THREE.Vector3(0, 1, 0);
  private readonly tmpVecA = new THREE.Vector3();
  private readonly tmpVecB = new THREE.Vector3();
  private readonly tmpPivot = new THREE.Vector3();
  private readonly tmpDesiredCam = new THREE.Vector3();
  private readonly tmpLookTarget = new THREE.Vector3();
  private readonly tmpRayDir = new THREE.Vector3();
  private readonly tmpDown = new THREE.Vector3(0, -1, 0);
  private readonly tmpBox = new THREE.Box3();
  private readonly tmpCenter = new THREE.Vector3();
  private readonly tmpSize = new THREE.Vector3();
  private readonly tmpInvMat = new THREE.Matrix4();
  private readonly tmpLocalHit = new THREE.Vector3();
  private readonly tmpEnginePos = new THREE.Vector3();
  private readonly tmpLinVel = new THREE.Vector3();
  private readonly tmpEjectVel = new THREE.Vector3();
  private readonly tmpSpinImp = new THREE.Vector3();
  private readonly tmpStandPos = new THREE.Vector3();
  private readonly tmpSeatPos = new THREE.Vector3();
  private readonly tmpRayDirNorm = new THREE.Vector3();
  private readonly tmpNpcOffset = new THREE.Vector3();

  constructor(
    private readonly scene: THREE.Scene,
    private readonly physics: PhysicsWorld,
    private readonly assetLoader: AssetLoader,
    vfx: VfxSystem,
    private readonly audio: SoundEngine,
    private readonly ocean: OceanSystem,
    destructibles: DestructibleManager,
    godMode: GodModeState,
    onExplosion: (center: THREE.Vector3, radius: number, force: number) => void,
    onCameraShake: (amount: number) => void
  ) {
    this.ctx = {
      scene,
      physics,
      vfx,
      audio,
      ocean,
      destructibles,
      godMode,
      vehicles: this.vehicles,
      particleScale: getParticleScaleForPreset('medium'),
      nightFactor: 0,
      onExplosion,
      onCameraShake,
      onVehicleBulletHit: (vehicle, hitPoint, hitNormal, damage, impulseDir, impulseMag, rayOrigin, rayDir) => {
        this.handleBulletHit(vehicle, hitPoint, hitNormal, damage, impulseDir, impulseMag, rayOrigin, rayDir);
      },
    };
    this.ctx.vfx.setQualityScale(this.ctx.particleScale);
  }

  public setGraphicsPreset(preset: GraphicsPreset): void {
    this.ctx.particleScale = getParticleScaleForPreset(preset);
    this.ctx.vfx.setQualityScale(this.ctx.particleScale);
  }

  public async spawnVehicle(
    id: RosterVehicleId,
    pos: THREE.Vector3,
    yaw = 0,
    paintHex?: number,
    options?: VehicleSpawnOptions
  ): Promise<VehicleInstance> {
    const asset = await this.assetLoader.loadVehicle(id, paintHex);
    const spec = VEHICLE_SPECS[id];
    const uid = `veh_${id}_${++this.uidCounter}`;

    // Keep total vehicle count bounded for low-tier GPU/CPU budgets
    while (this.vehicles.length >= MAX_VEHICLES) {
      const victim = this.vehicles.find((v) => v !== this.activeVehicle);
      if (!victim) break;
      this.removeVehicle(victim);
    }

    asset.root.position.set(0, 0, 0);
    asset.root.rotation.set(0, 0, 0);
    asset.root.scale.set(1, 1, 1);
    asset.root.updateMatrixWorld(true);

    // Determine whether raw asset faces +Z and must be flipped to unified -Z forward
    let needsFlipY = asset.source === 'procedural' && spec.domain !== 'ground';
    if (asset.source === 'glb') {
      const fl = asset.pivots.wheels.Wheel_FL;
      const rl = asset.pivots.wheels.Wheel_RL;
      if (fl && rl) {
        fl.getWorldPosition(this.tmpVecA);
        rl.getWorldPosition(this.tmpVecB);
        if (this.tmpVecA.z > this.tmpVecB.z + 0.1) {
          needsFlipY = true;
        }
      }
    }

    const [hx, hy, hz] = spec.halfExtents;
    const clearance = computeGroundClearance(spec);
    let offsetX = 0;
    let offsetY = hy + clearance;
    let offsetZ = PROCEDURAL_Z_OFFSET[id] ?? 0;

    if (id === 'powerboat') {
      offsetY = 0.28;
    } else if (id === 'luxury_yacht') {
      offsetY = 1.05;
    } else if (asset.source === 'glb') {
      this.tmpBox.setFromObject(asset.root);
      if (!this.tmpBox.isEmpty()) {
        this.tmpBox.getCenter(this.tmpCenter);
        offsetX = this.tmpCenter.x;
        offsetY = this.tmpBox.min.y + hy + clearance;
        offsetZ = this.tmpCenter.z;
      }
    }

    // Build body-aligned root and shift direct children so body origin sits at collider center
    // and procedural wheel objects retain `obj.position.y === restLocalPos.y`.
    const root = new THREE.Group();
    root.name = uid;
    const visualRoot = new THREE.Group();
    visualRoot.name = 'visualRoot';
    if (needsFlipY) {
      visualRoot.rotation.y = Math.PI;
    }

    // Detect aircraft landing gear before shifting (raw model space has y=0 at ground)
    const landingGearMeshes =
      spec.domain === 'aircraft' ? this.collectLandingGear(id, asset.root, asset.source) : [];

    const directChildren = [...asset.root.children];
    for (let i = 0; i < directChildren.length; i++) {
      const child = directChildren[i];
      child.position.x -= offsetX;
      child.position.y -= offsetY;
      child.position.z -= offsetZ;
      visualRoot.add(child);
    }
    root.add(visualRoot);
    root.updateMatrixWorld(true);

    // Clone headlight & taillight materials once per vehicle so SharedAssetCache is never mutated
    const clonedLightMats = new Map<string, THREE.Material>();
    cloneMaterialsOnce(asset.pivots.headlights, clonedLightMats);
    cloneMaterialsOnce(asset.pivots.taillights, clonedLightMats);

    // Collect standardized wheels in unified v.root (body) space
    const wheels: WheelRuntime[] = [];
    const extra: Record<string, number> = {
      meshFlipped: needsFlipY ? 1 : 0,
      meshOffsetY: offsetY,
      meshOffsetZ: offsetZ,
      groundClearance: clearance,
      headlightManual: 0,
      lastAutoNight: this.ctx.nightFactor > NIGHT_HEADLIGHT_THRESHOLD ? 1 : 0,
    };

    const wheelEntries = Object.entries(asset.pivots.wheels);
    for (let i = 0; i < wheelEntries.length; i++) {
      const [key, obj] = wheelEntries[i];
      const upper = key.toUpperCase();
      const suffix = upper.replace(/^WHEEL_/, '');
      const isFront = suffix === 'FL' || suffix === 'FR' || suffix === 'F';
      const isRear =
        suffix === 'RL' ||
        suffix === 'RR' ||
        suffix === 'RL2' ||
        suffix === 'RR2' ||
        suffix === 'R';

      const restLocalPos = new THREE.Vector3();
      obj.getWorldPosition(restLocalPos);
      root.worldToLocal(restLocalPos);

      const isLeft =
        suffix === 'FL' ||
        suffix === 'RL' ||
        suffix === 'RL2' ||
        (suffix !== 'F' && suffix !== 'R' && restLocalPos.x < -0.05);

      // Ensure Y-steer is applied before X-spin so front wheels never wobble
      obj.rotation.order = 'YXZ';
      extra[`wheelBaseY_${key}`] = obj.position.y;

      wheels.push({
        key,
        obj,
        restLocalPos,
        isFront,
        isRear,
        isLeft,
        steerAngle: 0,
        spinAngle: 0,
        compression: 0,
        grounded: false,
        contactPoint: new THREE.Vector3(),
      });
    }

    // Cache or synthesize emergency siren beacon meshes (per-vehicle materials, never shared)
    const sirenLights = spec.hasSiren
      ? this.setupSirenLights(id, visualRoot, spec, offsetY, offsetZ)
      : [];

    const owned: THREE.Material[] = [...clonedLightMats.values()];
    for (let i = 0; i < sirenLights.length; i++) {
      const m = sirenLights[i].material;
      if (m && !Array.isArray(m)) owned.push(m);
    }
    this.ownedMaterials.set(uid, owned);

    const safeX = Number.isFinite(pos.x) ? pos.x : 0;
    const safeY = Number.isFinite(pos.y) ? pos.y : hy + 1;
    const safeZ = Number.isFinite(pos.z) ? pos.z : 0;
    const safeYaw = Number.isFinite(yaw) ? yaw : 0;

    this.tmpQuat.setFromAxisAngle(this.tmpUp, safeYaw);
    root.position.set(safeX, safeY, safeZ);
    root.quaternion.copy(this.tmpQuat);
    this.scene.add(root);

    // Create Rapier3D dynamic rigid body & cuboid collider
    let linDamp = 0.08;
    let angDamp = 0.45;
    let friction = 0.22;
    let restitution = 0.04;
    if (spec.isTank) {
      linDamp = 0.15;
      angDamp = 1.25;
      friction = 0.25;
      restitution = 0.02;
    } else if (spec.isHumvee) {
      linDamp = 0.1;
      angDamp = 0.55;
      friction = 0.22;
    } else if (spec.domain === 'aircraft') {
      linDamp = 0.04;
      angDamp = 0.85;
      friction = 0.12;
      restitution = 0.05;
    } else if (spec.domain === 'boat') {
      linDamp = 0.55;
      angDamp = 1.35;
      friction = 0.15;
      restitution = 0.08;
    }

    const rbDesc = RAPIER.RigidBodyDesc.dynamic()
      .setTranslation(safeX, safeY, safeZ)
      .setRotation({ x: this.tmpQuat.x, y: this.tmpQuat.y, z: this.tmpQuat.z, w: this.tmpQuat.w })
      .setLinearDamping(linDamp)
      .setAngularDamping(angDamp)
      .setCcdEnabled(spec.maxSpeedKmh >= 240);
    const body = this.physics.world.createRigidBody(rbDesc);

    const colDesc = RAPIER.ColliderDesc.cuboid(hx, hy, hz)
      .setMass(spec.mass)
      .setFriction(friction)
      .setRestitution(restitution)
      .setCollisionGroups(this.vehicleCollisionMask);
    const collider = this.physics.world.createCollider(colDesc, body);

    const headlightsOn = this.ctx.nightFactor > NIGHT_HEADLIGHT_THRESHOLD;
    applyLightEmissiveState(asset.pivots.headlights, headlightsOn);
    applyLightEmissiveState(asset.pivots.taillights, headlightsOn);

    // Fallback-collect Door_*, Window_* (shatterableGlass), and detachablePart nodes inside visualRoot
    // in case a procedural builder or GLB did not populate asset.pivots.doors/windows.
    const seenWindows = new Set<THREE.Mesh>();
    const windows: VehicleWindowRuntime[] = [];
    const detachableParts: VehicleDetachablePart[] = [];
    const detachableAncestors = new Set<THREE.Object3D>();
    const registerWindow = (mesh: THREE.Mesh) => {
      if (seenWindows.has(mesh)) return;
      seenWindows.add(mesh);
      // Compute local bounding sphere inside unpositioned `root` (handles PI-flipped visualRoot cleanly)
      this.tmpBox.setFromObject(mesh);
      const localCenter = new THREE.Vector3();
      let localRadius = 0.55;
      if (!this.tmpBox.isEmpty()) {
        this.tmpBox.getCenter(localCenter);
        this.tmpBox.getSize(this.tmpSize);
        localRadius = Math.max(0.28, this.tmpSize.length() * 0.5);
      } else {
        mesh.getWorldPosition(localCenter);
      }
      windows.push({
        mesh,
        shattered: false,
        health: 18,
        localCenter,
        localRadius,
      });
    };

    for (let i = 0; i < asset.pivots.windows.length; i++) {
      registerWindow(asset.pivots.windows[i]);
    }
    visualRoot.traverse((obj) => {
      if (obj === visualRoot) return;
      const rawName = obj.name || '';
      const norm = rawName ? normalizeNodeName(rawName) : '';
      if (norm.startsWith('Door_') && !asset.pivots.doors[norm]) {
        asset.pivots.doors[norm] = obj;
      }
      if ((obj as THREE.Mesh).isMesh && (norm.startsWith('Window_') || obj.userData?.shatterableGlass === true)) {
        const mesh = obj as THREE.Mesh;
        if (!seenWindows.has(mesh)) {
          asset.pivots.windows.push(mesh);
          registerWindow(mesh);
        }
      }
      if (obj.userData?.detachablePart === true) {
        // Avoid double-detaching a child whose ancestor is already marked detachable
        let p: THREE.Object3D | null = obj.parent;
        let ancestorDetachable = false;
        while (p && p !== visualRoot) {
          if (detachableAncestors.has(p)) {
            ancestorDetachable = true;
            break;
          }
          p = p.parent;
        }
        if (!ancestorDetachable) {
          detachableAncestors.add(obj);
          detachableParts.push({ obj, detached: false });
        }
      }
    });

    const inst: VehicleInstance = {
      uid,
      id,
      spec,
      root,
      pivots: asset.pivots,
      body,
      collider,
      wheels,
      health: spec.maxHealth,
      nitro: 1.0,
      speedMs: 0,
      speedKmh: 0,
      forwardSpeedMs: 0,
      rpm: 0.12,
      gear: spec.domain === 'aircraft' ? 'GND' : 'N',
      isDrifting: false,
      isAbs: false,
      isBoosting: false,
      isBraking: false,
      sirenOn: false,
      headlightsOn,
      vtolMode: false,
      gearDown: true,
      gearProgress: 1.0,
      airThrottle: 0,
      altitudeM: Math.max(0, safeY - this.ocean.waterLevel),
      turretYaw: 0,
      cannonPitch: 0,
      primaryCooldown: 0,
      secondaryCooldown: 0,
      damageLevel: 0,
      prevSpeedMs: 0,
      skidAccum: 0,
      smokeAccum: 0,
      wakeAccum: 0,
      sirenLights,
      landingGearMeshes,
      baseLocalScale: new THREE.Vector3(1, 1, 1),
      doorAngleFL: 0,
      doorTargetFL: 0,
      doorAngleFR: 0,
      doorTargetFR: 0,
      doorCloseTimerFL: 0,
      doorCloseTimerFR: 0,
      windows,
      detachableParts,
      damageStage: 'ok',
      isDestroyed: false,
      fireTimer: 0,
      fireAccum: 0,
      burnoutTimer: 0,
      npcDriver: null,
      enterAnim: null,
      hasBulletHoles: 0,
      extra,
    };

    const tag = { kind: 'vehicle' as const, id: uid, object: inst, material: 'metal' as const };
    this.physics.registerBody(body, tag);
    this.physics.registerCollider(collider, tag);
    this.vehicles.push(inst);

    if (options?.occupied) {
      await this.assignNpcDriver(inst, options.npcArchetype);
    }
    return inst;
  }

  /**
   * Loads a smooth Phase 2 NPC character, poses them seated at the driver offset,
   * and parents them inside `v.root` so the vehicle is visibly occupied and carjackable.
   */
  public async assignNpcDriver(v: VehicleInstance, archetype?: CharacterArchetype): Promise<void> {
    if (v.isDestroyed) return;
    const chosen = archetype ?? defaultNpcArchetypeFor(v.spec);
    const asset = await this.assetLoader.loadCharacter(chosen, Math.floor(Math.random() * 6));
    if (v.isDestroyed || this.destroyedVehicleIds.has(v.uid) || !this.vehicles.includes(v)) {
      return;
    }
    if (v.npcDriver) {
      v.npcDriver.asset.root.parent?.remove(v.npcDriver.asset.root);
      v.npcDriver = null;
    }
    poseSeatedNpc(asset.joints);
    const [sx, sy, sz] = v.spec.seatOffset;
    asset.root.position.set(sx, sy - 1.08, sz + 0.06);
    // Characters face local +Z; rotate PI so driver faces forward (-Z) inside v.root
    asset.root.rotation.set(0, Math.PI, 0);
    v.root.add(asset.root);
    v.npcDriver = { asset, archetype: chosen };
  }

  public removeVehicle(veh: VehicleInstance): void {
    this.destroyedVehicleIds.add(veh.uid);
    const idx = this.vehicles.indexOf(veh);
    if (idx >= 0) {
      this.vehicles.splice(idx, 1);
    }
    for (let i = this.pendingExplosions.length - 1; i >= 0; i--) {
      if (this.pendingExplosions[i].vehicle === veh) {
        this.pendingExplosions.splice(i, 1);
      }
    }
    if (veh.enterAnim) {
      veh.enterAnim.player.setDoorActionAnim(null);
      veh.enterAnim.player.setVisible(true);
      veh.enterAnim = null;
    }
    if (veh.npcDriver) {
      veh.npcDriver.asset.root.parent?.remove(veh.npcDriver.asset.root);
      veh.npcDriver = null;
    }
    if (this.activeVehicle === veh) {
      const prevPlayer = this.seatedPlayer;
      this.unlockSeatedPlayerPhysics();
      prevPlayer?.setVisible(true);
      this.activeVehicle = null;
      this.needsFovReset = true;
      this.lastActiveInput = null;
      this.lastFrameInputRef = null;
      this.hasFrameAim = false;
      this.frameAimDX = 0;
      this.frameAimDY = 0;
    }
    this.ctx.vfx.clearAttachedDecals(veh.root);
    this.scene.remove(veh.root);
    this.physics.removeBody(veh.body);
    const mats = this.ownedMaterials.get(veh.uid);
    if (mats) {
      for (let i = 0; i < mats.length; i++) mats[i].dispose();
      this.ownedMaterials.delete(veh.uid);
    }
  }

  /**
   * Computes a clean resting Y height for spawning a vehicle at (x, z).
   * Useful for showcase parking and external spawners.
   */
  public getGroundedSpawnY(id: RosterVehicleId, x: number, z: number): number {
    const spec = VEHICLE_SPECS[id];
    if (spec.domain === 'boat') {
      const waveY = this.ocean.sampleWaveHeight(x, z);
      const offset = id === 'luxury_yacht' ? 1.05 : 0.32;
      return waveY + offset;
    }
    const approxY = getTerrainHeight(x, z);
    const probeOrigin = new THREE.Vector3(x, approxY + 60, z);
    const hit = this.physics.castRay(
      probeOrigin,
      this.tmpDown,
      140,
      undefined,
      this.worldOnlyMask,
      true
    );
    const groundY = hit ? hit.point.y : approxY;
    return groundY + spec.halfExtents[1] + computeGroundClearance(spec) + 0.08;
  }

  /**
   * Spawns showcase vehicles across the 2x expanded San Solis world using WORLD.* bounds,
   * including occupied NPC-driven vehicles near Market St spawn for immediate carjacking.
   */
  public async spawnParkedShowcase(): Promise<void> {
    const placements: readonly {
      id: RosterVehicleId;
      x: number;
      z: number;
      yaw: number;
      occupied?: boolean;
      npcArchetype?: CharacterArchetype;
    }[] = [
      // Market St south asphalt lane (Z ∈ [-12, 12]), right in front of player spawn (52, 1.5, 16)
      { id: 'hypercar', x: 59, z: 7.6, yaw: -Math.PI * 0.5 },
      { id: 'police_cruiser', x: 43, z: 7.6, yaw: -Math.PI * 0.5 },
      // Occupied vehicles immediately carjackable on spawn
      { id: 'sf_taxi', x: 72, z: 7.6, yaw: -Math.PI * 0.5, occupied: true, npcArchetype: 'civilian_casual' },
      { id: 'luxury_sedan', x: 86, z: 7.6, yaw: -Math.PI * 0.5, occupied: true, npcArchetype: 'business_suit' },
      // SFO International Airport open apron (2x expanded WORLD.* coordinates)
      { id: 'stealth_fighter', x: WORLD.AIRPORT_MIN_X + 360, z: WORLD.AIRPORT_MIN_Z + 220, yaw: -Math.PI * 0.5 },
      { id: 'airliner', x: WORLD.AIRPORT_MIN_X + 620, z: WORLD.AIRPORT_MIN_Z + 240, yaw: Math.PI * 0.5 },
      // Fort Solis Military Base plateau (Y = WORLD.MILITARY_BASE_Y)
      { id: 'main_battle_tank', x: WORLD.MILITARY_MIN_X + 260, z: WORLD.MILITARY_MAX_Z - 180, yaw: Math.PI },
      {
        id: 'military_humvee',
        x: WORLD.MILITARY_MIN_X + 300,
        z: WORLD.MILITARY_MAX_Z - 180,
        yaw: Math.PI,
        occupied: true,
        npcArchetype: 'military_soldier',
      },
      // Marin & Wine Country (north of Fort Solis)
      { id: 'muscle_1969', x: 0, z: WORLD.COUNTRYSIDE_MAX_Z - 120, yaw: Math.PI },
      // SE Port open waterfront water
      { id: 'powerboat', x: WORLD.PORT_MIN_X + 180, z: WORLD.PORT_MIN_Z + 520, yaw: 0 },
    ];

    await Promise.all(
      placements.map((p) => {
        const y = this.getGroundedSpawnY(p.id, p.x, p.z);
        return this.spawnVehicle(
          p.id,
          new THREE.Vector3(p.x, y, p.z),
          p.yaw,
          undefined,
          p.occupied ? { occupied: true, npcArchetype: p.npcArchetype } : undefined
        );
      })
    );
  }

  public getInteractPrompt(veh: VehicleInstance): string {
    if (veh.isDestroyed) return `${veh.spec.name} · Wrecked`;
    if (veh.npcDriver !== null) return `E · Carjack ${veh.spec.name}`;
    return `Press E to Enter ${veh.spec.name}`;
  }

  public canEnterVehicle(veh: VehicleInstance): boolean {
    return !veh.isDestroyed;
  }

  public findNearestVehicle(pos: THREE.Vector3, maxDist = 5.5): VehicleInstance | null {
    let best: VehicleInstance | null = null;
    let bestEdgeDist = Infinity;

    for (let i = 0; i < this.vehicles.length; i++) {
      const v = this.vehicles[i];
      if (v === this.activeVehicle) continue;
      const t = v.body.translation();
      const dy = Math.abs(pos.y - t.y);
      const maxDy = Math.max(4.5, v.spec.halfExtents[1] + 3.0);
      if (dy > maxDy) continue;

      const footprint = Math.max(v.spec.halfExtents[0], v.spec.halfExtents[2]);
      const reach = maxDist + footprint;
      const dx = pos.x - t.x;
      const dz = pos.z - t.z;
      const distSq = dx * dx + dz * dz + dy * dy;
      if (distSq > reach * reach) continue;

      const edgeDist = Math.sqrt(distSq) - footprint;
      if (edgeDist < bestEdgeDist) {
        bestEdgeDist = edgeDist;
        best = v;
      }
    }
    return best;
  }

  public enterVehicle(veh: VehicleInstance, player: PlayerController): void {
    if (this.activeVehicle === veh) return;
    if (veh.isDestroyed) {
      this.audio.playUiTick(220);
      return;
    }
    if (this.activeVehicle) {
      if (this.activeVehicle.enterAnim) {
        const prevAnim = this.activeVehicle.enterAnim;
        prevAnim.player.setDoorActionAnim(null);
        if (prevAnim.isCarjack && !prevAnim.npcEjected && this.activeVehicle.npcDriver) {
          const [sx, sy, sz] = this.activeVehicle.spec.seatOffset;
          this.activeVehicle.npcDriver.asset.root.position.set(sx, sy - 1.08, sz + 0.06);
          this.activeVehicle.npcDriver.asset.root.rotation.set(0, Math.PI, 0);
          poseSeatedNpc(this.activeVehicle.npcDriver.asset.joints);
        }
        this.activeVehicle.enterAnim = null;
        this.activeVehicle.doorTargetFL = 0;
      }
      this.activeVehicle.isBoosting = false;
      this.activeVehicle.isDrifting = false;
      this.activeVehicle.isAbs = false;
      this.activeVehicle.isBraking = false;
    }

    this.activeVehicle = veh;
    this.needsFovReset = false;
    veh.body.wakeUp();

    // Recover any ragdoll & park player physics collider at seat so it never collides during boarding
    this.computeSeatWorldPos(veh, this.tmpVecA);
    player.teleport(this.tmpVecA.x, this.tmpVecA.y, this.tmpVecA.z);
    this.lockSeatedPlayerPhysics(player);

    const doorFL = veh.pivots.doors.Door_FL;
    const hasDoorFL = Boolean(doorFL && !doorFL.userData?._detached);
    const isCarjack = veh.npcDriver !== null;

    if (hasDoorFL || isCarjack) {
      const maxOpen = hasDoorFL ? Math.abs(Number(doorFL!.userData?.maxOpenAngle) || 1.05) : 1.05;
      if (hasDoorFL) {
        veh.doorTargetFL = -maxOpen;
        veh.doorCloseTimerFL = 0;
      }
      veh.enterAnim = {
        phase: 'open',
        timer: 0,
        duration: isCarjack ? 0.78 : 0.42,
        isCarjack,
        player,
        npcEjected: false,
      };
      player.setVisible(true);
      this.updateEnterAnim(veh, 0, player);
    } else {
      player.setDoorActionAnim(null);
      player.setVisible(false);
    }

    // Reset camera cleanly behind the entered vehicle (slightly left during carjack to frame Door_FL)
    this.cameraMode = 'chase';
    this.camYawOffset = isCarjack ? -0.45 : hasDoorFL ? -0.24 : 0;
    this.camPitch = 0.22;
    this.camIdleTimer = 0;
    this.orbitAngle = 0.65;
    this.orbitPitch = 0.28;
    this.currentCamDist = veh.spec.camDist;
    this.chaseInitialized = false;

    this.lastActiveInput = null;
    this.lastFrameInputRef = null;
    this.hasFrameAim = false;
    this.frameAimDX = 0;
    this.frameAimDY = 0;
    this.audio.playUiTick(isCarjack ? 360 : 520);
  }

  public exitVehicle(player: PlayerController): VehicleInstance | null {
    const veh = this.activeVehicle;
    if (!veh) return null;

    // Cancel any in-progress boarding/carjack animation cleanly
    if (veh.enterAnim) {
      const anim = veh.enterAnim;
      anim.player.setDoorActionAnim(null);
      if (anim.isCarjack && !anim.npcEjected && veh.npcDriver) {
        const [sx, sy, sz] = veh.spec.seatOffset;
        veh.npcDriver.asset.root.position.set(sx, sy - 1.08, sz + 0.06);
        veh.npcDriver.asset.root.rotation.set(0, Math.PI, 0);
        poseSeatedNpc(veh.npcDriver.asset.joints);
      }
      veh.enterAnim = null;
    }

    const t = veh.body.translation();
    const r = veh.body.rotation();
    const lv = veh.body.linvel();
    this.tmpPos.set(t.x, t.y, t.z);
    this.tmpQuat.set(r.x, r.y, r.z, r.w);
    this.tmpLinVel.set(lv.x, lv.y, lv.z);

    this.tmpFwd.set(0, 0, -1).applyQuaternion(this.tmpQuat);
    this.tmpFwd.y = 0;
    if (this.tmpFwd.lengthSq() < 0.0001) this.tmpFwd.set(0, 0, -1);
    this.tmpFwd.normalize();
    this.tmpRight.crossVectors(this.tmpFwd, this.tmpUp).normalize();

    const speedMs = Math.max(veh.speedMs, this.tmpLinVel.length());
    const speedKmh = speedMs * 3.6;
    const isBailout = speedMs >= BAILOUT_SPEED_MS;

    const doorFL = veh.pivots.doors.Door_FL;
    const hasDoorFL = Boolean(doorFL && !doorFL.userData?._detached);
    if (hasDoorFL) {
      const maxOpen = Math.abs(Number(doorFL!.userData?.maxOpenAngle) || 1.05);
      veh.doorTargetFL = -maxOpen;
      veh.doorCloseTimerFL = isBailout ? 1.4 : 0.75;
    }

    const sideDist = veh.spec.halfExtents[0] + (isBailout ? 1.45 : 1.6);
    const rearDist = veh.spec.halfExtents[2] + 2.2;
    const candidates: readonly [number, number][] = [
      [-sideDist, 0], // driver left
      [sideDist, 0],  // passenger right
      [0, -rearDist], // rear
      [0, rearDist],  // front
    ];

    const rayStart = this.tmpPivot.set(t.x, t.y + 0.45, t.z);
    let chosen: THREE.Vector3 | null = null;
    let chosenSideSign = -1;
    const waterY = this.ocean.sampleWaveHeight(t.x, t.z);
    const airborne = veh.spec.domain === 'aircraft' && veh.altitudeM > 5.0;

    for (let i = 0; i < candidates.length; i++) {
      const [rightOff, fwdOff] = candidates[i];
      const cx = t.x + this.tmpRight.x * rightOff + this.tmpFwd.x * fwdOff;
      const cz = t.z + this.tmpRight.z * rightOff + this.tmpFwd.z * fwdOff;

      this.tmpRayDir.set(cx - rayStart.x, 0, cz - rayStart.z);
      const dist = this.tmpRayDir.length();
      if (dist < 0.1) continue;
      this.tmpRayDir.divideScalar(dist);

      const blocked = this.physics.castRay(
        rayStart,
        this.tmpRayDir,
        dist + 0.45,
        veh.body,
        this.exitBlockMask,
        true
      );
      if (blocked) continue;

      let cy = t.y + 0.5;
      if (!airborne) {
        const downOrigin = this.tmpVecB.set(cx, t.y + Math.max(2.2, veh.spec.halfExtents[1] + 1.0), cz);
        const groundHit = this.physics.castRay(
          downOrigin,
          this.tmpDown,
          12.0,
          veh.body,
          this.exitBlockMask,
          true
        );
        const localWaterY = this.ocean.sampleWaveHeight(cx, cz);
        if (groundHit) {
          cy = Math.max(groundHit.point.y + 1.05, localWaterY + 0.4);
        } else {
          cy = Math.max(t.y + 0.2, localWaterY + 0.4);
        }
      }

      chosen = new THREE.Vector3(cx, cy, cz);
      if (rightOff > 0) chosenSideSign = 1;
      break;
    }

    if (!chosen) {
      chosen = new THREE.Vector3(
        t.x,
        Math.max(t.y + veh.spec.halfExtents[1] + 1.6, waterY + 1.0),
        t.z
      );
    }

    this.unlockSeatedPlayerPhysics();
    player.setDoorActionAnim(null);
    player.teleport(chosen.x, chosen.y, chosen.z);
    player.yaw = Math.atan2(-this.tmpFwd.x, -this.tmpFwd.z);
    player.setVisible(true);

    veh.isBoosting = false;
    veh.isDrifting = false;
    veh.isAbs = false;
    veh.isBraking = false;

    if (isBailout) {
      // High-speed bailout tumble carrying ~78% of vehicle velocity + outward/upward kick
      this.tmpEjectVel
        .copy(this.tmpLinVel)
        .multiplyScalar(0.78)
        .addScaledVector(this.tmpRight, chosenSideSign * 3.4);
      this.tmpEjectVel.y = Math.max(this.tmpEjectVel.y, 0) + 2.4;

      const spinMag = THREE.MathUtils.clamp(95 + speedMs * 6.5, 95, 320);
      this.tmpSpinImp.set(
        (Math.random() - 0.5) * spinMag + this.tmpRight.x * spinMag * 0.45,
        (Math.random() - 0.5) * spinMag * 0.5,
        (Math.random() - 0.5) * spinMag + this.tmpRight.z * spinMag * 0.45
      );
      const tumbleDur = THREE.MathUtils.clamp(0.8 + speedMs * 0.038, 0.9, 2.3);
      player.triggerBailoutRagdoll(this.tmpEjectVel, this.tmpSpinImp, tumbleDur);

      const rawDamage = Math.round(Math.max(0, (speedKmh - 18) * 0.68));
      const appliedDamage = player.applyDamage(rawDamage, this.ctx.godMode);
      this.ctx.onCameraShake(THREE.MathUtils.clamp(0.22 + speedMs * 0.015, 0.22, 0.78));
      this.audio.playCrash(THREE.MathUtils.clamp(speedMs / 35, 0.25, 0.95));

      // Keep vehicle coasting smoothly instead of freezing instantly
      veh.extra._coastTimer = 2.8;
      veh.body.wakeUp();
      this.lastExitInfo = {
        bailedOut: true,
        damage: appliedDamage,
        speedKmh: Math.round(speedKmh),
      };
    } else {
      this.audio.playUiTick(420);
      this.lastExitInfo = {
        bailedOut: false,
        damage: 0,
        speedKmh: Math.round(speedKmh),
      };
    }

    this.activeVehicle = null;
    this.needsFovReset = true;
    this.lastActiveInput = null;
    this.lastFrameInputRef = null;
    this.hasFrameAim = false;
    this.frameAimDX = 0;
    this.frameAimDY = 0;
    return veh;
  }

  public cycleCameraMode(): VehicleCameraMode {
    if (this.cameraMode === 'chase') {
      this.cameraMode = 'hood';
    } else if (this.cameraMode === 'hood') {
      this.cameraMode = 'orbit';
      this.orbitAngle = 0.65;
      this.orbitPitch = 0.28;
    } else {
      this.cameraMode = 'chase';
      this.camYawOffset = 0;
      this.camPitch = 0.22;
      this.chaseInitialized = false;
    }
    return this.cameraMode;
  }

  public toggleHeadlights(): boolean {
    if (!this.activeVehicle) return false;
    this.activeVehicle.headlightsOn = !this.activeVehicle.headlightsOn;
    this.activeVehicle.extra.headlightManual = 1;
    applyLightEmissiveState(this.activeVehicle.pivots.headlights, this.activeVehicle.headlightsOn);
    applyLightEmissiveState(
      this.activeVehicle.pivots.taillights,
      this.activeVehicle.headlightsOn || this.activeVehicle.isBraking
    );
    return this.activeVehicle.headlightsOn;
  }

  public stepPhysics(dt: number, activeInput: VehicleControlInput | null): void {
    if (!Number.isFinite(dt) || dt <= 0) return;
    const safeDt = Math.min(dt, 0.05);

    let stepInput: VehicleControlInput | null = null;
    if (activeInput) {
      if (!this.steppedThisFrame || activeInput !== this.lastFrameInputRef) {
        this.lastFrameInputRef = activeInput;
        this.lastActiveInput = activeInput;
        this.frameAimDX += Number.isFinite(activeInput.aimDeltaX) ? activeInput.aimDeltaX : 0;
        this.frameAimDY += Number.isFinite(activeInput.aimDeltaY) ? activeInput.aimDeltaY : 0;
        if (activeInput.aimDeltaX !== 0 || activeInput.aimDeltaY !== 0) {
          this.hasFrameAim = true;
        }
        stepInput = activeInput;
      } else {
        // Subsequent physics sub-step in the same render frame: do not re-fire edge toggles or mouse deltas
        const r = this.repeatStepInput;
        r.throttle = activeInput.throttle;
        r.steer = activeInput.steer;
        r.pitch = activeInput.pitch;
        r.roll = activeInput.roll;
        r.handbrake = activeInput.handbrake;
        r.boost = activeInput.boost;
        r.firePrimary = activeInput.firePrimary;
        r.fireSecondary = activeInput.fireSecondary;
        r.aimDeltaX = 0;
        r.aimDeltaY = 0;
        r.toggleSirenOrVtol = false;
        r.toggleGear = false;
        stepInput = r;
      }
    } else {
      this.lastActiveInput = null;
    }
    this.steppedThisFrame = true;

    const refPos = this.tmpVecB;
    if (this.activeVehicle) {
      const at = this.activeVehicle.body.translation();
      refPos.set(at.x, at.y, at.z);
    } else {
      refPos.copy(this.lastCameraPos);
    }

    for (let i = 0; i < this.vehicles.length; i++) {
      const v = this.vehicles[i];
      const isActive = v === this.activeVehicle;
      const t = v.body.translation();
      v.prevSpeedMs = v.speedMs;

      // Optimize distant idle non-boat vehicles by skipping heavy suspension raycasts
      if (!isActive && v.spec.domain !== 'boat') {
        const dx = t.x - refPos.x;
        const dz = t.z - refPos.z;
        if (dx * dx + dz * dz > IDLE_SLEEP_DIST_SQ && v.speedMs < 0.5) {
          const lv = v.body.linvel();
          const curSpd = Math.hypot(lv.x, lv.y, lv.z);
          if (curSpd < 0.5) {
            v.speedMs = curSpd;
            v.speedKmh = curSpd * 3.6;
            continue;
          }
        }
      }

      const inp = isActive && !v.enterAnim && !v.isDestroyed ? stepInput : null;
      switch (v.spec.domain) {
        case 'ground':
          stepGroundVehicle(v, safeDt, inp, this.ctx);
          break;
        case 'military':
          stepMilitaryVehicle(v, safeDt, inp, this.ctx);
          break;
        case 'aircraft':
          stepAircraftVehicle(v, safeDt, inp, this.ctx);
          break;
        case 'boat':
          stepBoatVehicle(v, safeDt, inp, this.ctx);
          break;
      }

      // Guard Rapier velocities against NaN explosions
      const lv = v.body.linvel();
      if (!Number.isFinite(lv.x) || !Number.isFinite(lv.y) || !Number.isFinite(lv.z)) {
        v.body.setLinvel({ x: 0, y: 0, z: 0 }, false);
      }
      const av = v.body.angvel();
      if (!Number.isFinite(av.x) || !Number.isFinite(av.y) || !Number.isFinite(av.z)) {
        v.body.setAngvel({ x: 0, y: 0, z: 0 }, false);
      }
      if (!Number.isFinite(v.speedMs)) v.speedMs = 0;
      if (!Number.isFinite(v.speedKmh)) v.speedKmh = 0;
    }

    // Keep seated player rigid body parked cleanly at the vehicle seat during sub-steps
    if (this.activeVehicle && this.seatedPlayerBody) {
      this.computeSeatWorldPos(this.activeVehicle, this.tmpVecA);
      this.seatedPlayerBody.setTranslation(
        { x: this.tmpVecA.x, y: this.tmpVecA.y, z: this.tmpVecA.z },
        false
      );
      this.seatedPlayerBody.setLinvel({ x: 0, y: 0, z: 0 }, false);
      this.seatedPlayerBody.setAngvel({ x: 0, y: 0, z: 0 }, false);
    }
  }

  public update(
    dt: number,
    camera: THREE.PerspectiveCamera,
    input: InputManager,
    player: PlayerController,
    nightFactor: number,
    updateCamera: boolean,
    lookDelta?: { dx: number; dy: number }
  ): void {
    const safeDt = Math.min(Math.max(Number.isFinite(dt) ? dt : 0.016, 0.0001), 0.05);
    this.ctx.nightFactor = nightFactor;
    this.lastCameraPos.copy(camera.position);

    // Resolve mouse look once per frame without ever double-calling input.consumeLook()
    let lookDX = 0;
    let lookDY = 0;
    if (this.activeVehicle && updateCamera && !input.uiBlocking) {
      if (lookDelta !== undefined) {
        lookDX = lookDelta.dx;
        lookDY = lookDelta.dy;
      } else if (this.hasFrameAim) {
        lookDX = this.frameAimDX;
        lookDY = this.frameAimDY;
      } else {
        const consumed = input.consumeLook();
        lookDX = consumed.dx;
        lookDY = consumed.dy;
      }
    }

    // Prepare visual input (edge toggles & mouse deltas are always consumed during stepPhysics)
    let activeVisualInput: VehicleControlInput | null = null;
    if (this.lastActiveInput) {
      const vi = this.visualStepInput;
      const src = this.lastActiveInput;
      vi.throttle = src.throttle;
      vi.steer = src.steer;
      vi.pitch = src.pitch;
      vi.roll = src.roll;
      vi.handbrake = src.handbrake;
      vi.boost = src.boost;
      vi.firePrimary = src.firePrimary;
      vi.fireSecondary = src.fireSecondary;
      vi.aimDeltaX = 0;
      vi.aimDeltaY = 0;
      vi.toggleSirenOrVtol = false;
      vi.toggleGear = false;
      activeVisualInput = vi;
    }

    const isNight = nightFactor > NIGHT_HEADLIGHT_THRESHOLD;

    for (let i = 0; i < this.vehicles.length; i++) {
      const v = this.vehicles[i];
      const isActive = v === this.activeVehicle;
      const t = v.body.translation();
      const r = v.body.rotation();

      v.root.position.set(t.x, t.y, t.z);
      v.root.quaternion.set(r.x, r.y, r.z, r.w);

      // Auto-sync night headlights across dusk/dawn transitions unless manually toggled
      const wasAutoNight = v.extra.lastAutoNight === 1;
      if (isNight !== wasAutoNight) {
        v.extra.lastAutoNight = isNight ? 1 : 0;
        v.extra.headlightManual = 0;
      }
      if (!v.extra.headlightManual && v.headlightsOn !== isNight) {
        v.headlightsOn = isNight;
        if (v.spec.domain === 'aircraft' || v.spec.domain === 'boat') {
          applyLightEmissiveState(v.pivots.headlights, isNight);
        }
      }

      const dx = t.x - this.lastCameraPos.x;
      const dz = t.z - this.lastCameraPos.z;
      const nearOrMoving =
        isActive || dx * dx + dz * dz <= VISUAL_UPDATE_DIST_SQ || v.speedMs > 0.5 || v.sirenOn;

      if (nearOrMoving) {
        const inp = isActive && !v.enterAnim && !v.isDestroyed ? activeVisualInput : null;
        switch (v.spec.domain) {
          case 'ground':
            updateGroundVehicleVisuals(v, safeDt, inp, this.ctx);
            break;
          case 'military':
            updateMilitaryVehicleVisuals(v, safeDt, inp, this.ctx);
            break;
          case 'aircraft':
            updateAircraftVehicleVisuals(v, safeDt, inp, this.ctx);
            break;
          case 'boat':
            updateBoatVehicleVisuals(v, safeDt, inp, this.ctx);
            break;
        }
        this.updateVehicleDoors(v, safeDt);
      }

      // Sync external crash/belly-slide HP drops into smoke/fire/wreck stages & emit particles
      this.stepDamageEffects(v, safeDt, nearOrMoving);

      // Keep fallback roof siren beacons hidden when siren is turned off or vehicle is destroyed
      if ((!v.sirenOn || v.isDestroyed) && v.sirenLights.length > 0) {
        for (let s = 0; s < v.sirenLights.length; s++) {
          if (v.sirenLights[s].userData.isFallbackSiren) {
            v.sirenLights[s].visible = false;
          }
        }
      }

      // Non-destructive crash deformation along baseLocalScale (never mutates shared geometry)
      const dmg = THREE.MathUtils.clamp(v.damageLevel, 0, 1);
      v.root.scale.set(
        v.baseLocalScale.x * (1 + dmg * 0.03),
        v.baseLocalScale.y * (1 - dmg * 0.05),
        v.baseLocalScale.z * (1 - dmg * 0.08)
      );
    }

    // Advance chain-reaction explosions, detached tumbling parts, and ragdolled NPCs
    this.updatePendingExplosions(safeDt);
    this.updateDetachedDebris(safeDt);
    this.updateRagdollNpcs(safeDt);
    updateAircraftProjectiles(safeDt, this.ctx);

    if (this.activeVehicle) {
      if (this.activeVehicle.enterAnim) {
        this.updateEnterAnim(this.activeVehicle, safeDt, player);
      } else {
        this.syncPlayerToSeat(this.activeVehicle, player);
      }
      if (updateCamera && this.activeVehicle) {
        // Gently ease camera back behind vehicle once boarding/carjack animation finishes
        if (!this.activeVehicle.enterAnim && Math.abs(this.camYawOffset) > 0.01 && this.camIdleTimer > 0.25 && Math.abs(lookDX) < 0.01) {
          this.camYawOffset = dampAngle(this.camYawOffset, 0, 3.2, safeDt);
        }
        this.updateVehicleCamera(
          safeDt,
          this.activeVehicle,
          camera,
          lookDX,
          lookDY,
          input.uiBlocking
        );
      }
    } else if (this.needsFovReset) {
      // Smoothly return speed-widened FOV to default 62° after exiting without fighting sniper scope
      if (camera.fov < 50 || Math.abs(camera.fov - 62) <= 0.05) {
        if (camera.fov >= 50) {
          camera.fov = 62;
          camera.updateProjectionMatrix();
        }
        this.needsFovReset = false;
      } else {
        camera.fov = THREE.MathUtils.damp(camera.fov, 62, 6, safeDt);
        camera.updateProjectionMatrix();
      }
    }

    // Reset per-frame input latches
    this.steppedThisFrame = false;
    this.lastFrameInputRef = null;
    this.hasFrameAim = false;
    this.frameAimDX = 0;
    this.frameAimDY = 0;
  }

  public getHudSnapshot(): VehicleHudSnapshot {
    const v = this.activeVehicle;
    if (!v) {
      return {
        inVehicle: false,
        id: null,
        name: '',
        domain: null,
        speedKmh: 0,
        gear: 'N',
        rpm: 0,
        nitro: 0,
        healthPct: 100,
        altitudeM: 0,
        airThrottle: 0,
        isDrifting: false,
        isAbs: false,
        isBoosting: false,
        sirenOn: false,
        headlightsOn: false,
        vtolMode: false,
        gearDown: true,
        hasSiren: false,
        hasWeapons: false,
        isVtol: false,
        isDestroyed: false,
        damageStage: 'ok',
        cameraMode: this.cameraMode,
      };
    }

    const maxHp = Math.max(1, v.spec.maxHealth);
    return {
      inVehicle: true,
      id: v.id,
      name: v.spec.name,
      domain: v.spec.domain,
      speedKmh: Math.round(Math.abs(v.speedKmh)),
      gear: v.gear,
      rpm: THREE.MathUtils.clamp(v.rpm, 0, 1),
      nitro: THREE.MathUtils.clamp(v.nitro, 0, 1),
      healthPct: Math.round(THREE.MathUtils.clamp((v.health / maxHp) * 100, 0, 100)),
      altitudeM: Math.round(Math.max(0, v.altitudeM)),
      airThrottle: THREE.MathUtils.clamp(v.airThrottle, 0, 1),
      isDrifting: v.isDrifting,
      isAbs: v.isAbs,
      isBoosting: v.isBoosting,
      sirenOn: v.sirenOn,
      headlightsOn: v.headlightsOn,
      vtolMode: v.vtolMode,
      gearDown: v.gearDown,
      hasSiren: Boolean(v.spec.hasSiren),
      hasWeapons: Boolean(v.spec.hasWeapons),
      isVtol: Boolean(v.spec.isVtol),
      isDestroyed: v.isDestroyed,
      damageStage: v.damageStage,
      cameraMode: this.cameraMode,
    };
  }

  public getAudioParams(): VehicleAudioParams {
    const v = this.activeVehicle;
    const listener = this.tmpVecA;
    if (v) {
      const t = v.body.translation();
      listener.set(t.x, t.y, t.z);
    } else {
      listener.copy(this.lastCameraPos);
    }

    let sirenLevel = 0;
    for (let i = 0; i < this.vehicles.length; i++) {
      const other = this.vehicles[i];
      if (!other.sirenOn) continue;
      if (other === v) {
        sirenLevel = 1;
        break;
      }
      const ot = other.body.translation();
      const d = Math.hypot(ot.x - listener.x, ot.y - listener.y, ot.z - listener.z);
      const level = 1 / (1 + d * 0.032);
      if (level > sirenLevel) sirenLevel = level;
    }

    if (!v) {
      return {
        inVehicle: false,
        vehicleType: null,
        rpm: 0,
        throttle: 0,
        skid: 0,
        nitro: false,
        sirenLevel,
      };
    }

    const isJet =
      v.spec.domain === 'aircraft' &&
      !v.spec.isHelicopter &&
      v.id !== 'stunt_plane' &&
      v.id !== 'cargo_turboprop' &&
      !(v.id === 'vtol_jumpjet' && v.vtolMode);
    const throttle =
      v.spec.domain === 'aircraft'
        ? THREE.MathUtils.clamp(v.airThrottle, 0, 1)
        : Math.abs(this.lastActiveInput?.throttle ?? 0);
    const skid = v.isDrifting ? 0.85 : v.isAbs ? 0.55 : 0;

    return {
      inVehicle: true,
      vehicleType: mapToAudioVehicleType(v),
      rpm: THREE.MathUtils.clamp(v.rpm, 0, 1),
      throttle,
      skid,
      nitro: v.isBoosting || (isJet && v.airThrottle > 0.78),
      sirenLevel,
    };
  }

  public getMinimapVehicles(): MinimapVehicleEntry[] {
    const out: MinimapVehicleEntry[] = [];
    for (let i = 0; i < this.vehicles.length; i++) {
      const v = this.vehicles[i];
      const t = v.body.translation();
      const r = v.body.rotation();
      this.tmpQuat.set(r.x, r.y, r.z, r.w);
      this.tmpFwd.set(0, 0, -1).applyQuaternion(this.tmpQuat);
      const yaw = Math.atan2(-this.tmpFwd.x, -this.tmpFwd.z);
      out.push({
        x: t.x,
        z: t.z,
        yaw,
        isPolice: Boolean(v.spec.hasSiren),
        isPlayer: v === this.activeVehicle,
        isHeli: v.spec.domain === 'aircraft',
        domain: v.spec.domain,
        id: v.id,
      });
    }
    return out;
  }

  private collectLandingGear(
    id: RosterVehicleId,
    assetRoot: THREE.Group,
    source: 'glb' | 'procedural'
  ): THREE.Object3D[] {
    const found: THREE.Object3D[] = [];
    const nameRegex = /gear|strut|skid|wheel/i;
    const excludeRegex = /rotor|propeller|wing|navlight|cannon|afterburner|engine|steering/i;

    assetRoot.traverse((obj) => {
      if (!obj.name || obj === assetRoot) return;
      if (nameRegex.test(obj.name) && !excludeRegex.test(obj.name)) {
        found.push(obj);
      }
    });
    if (found.length > 0 || source === 'glb') return found;

    const bounds = AIRCRAFT_GEAR_BOUNDS[id];
    if (!bounds) return found;

    // Collect unnamed low-Y gear meshes and wrap each in a pivot anchored at its top attachment
    const candidates: { mesh: THREE.Mesh; maxY: number }[] = [];
    assetRoot.updateMatrixWorld(true);
    for (let i = 0; i < assetRoot.children.length; i++) {
      const child = assetRoot.children[i];
      const mesh = child as THREE.Mesh;
      if (!mesh.isMesh || (mesh.name && excludeRegex.test(mesh.name))) continue;
      this.tmpBox.setFromObject(mesh);
      if (this.tmpBox.isEmpty()) continue;
      this.tmpBox.getCenter(this.tmpCenter);
      if (
        this.tmpBox.min.y < bounds.minY &&
        this.tmpBox.max.y <= bounds.maxY &&
        Math.abs(this.tmpCenter.x) <= bounds.maxAbsX
      ) {
        candidates.push({ mesh, maxY: this.tmpBox.max.y });
      }
    }

    for (let i = 0; i < candidates.length; i++) {
      const { mesh, maxY } = candidates[i];
      const pivot = new THREE.Group();
      pivot.name = `LandingGear_${i}`;
      pivot.position.set(mesh.position.x, maxY, mesh.position.z);
      mesh.position.x = 0;
      mesh.position.y -= maxY;
      mesh.position.z = 0;
      assetRoot.remove(mesh);
      pivot.add(mesh);
      assetRoot.add(pivot);
      found.push(pivot);
    }

    return found;
  }

  private setupSirenLights(
    id: RosterVehicleId,
    visualRoot: THREE.Group,
    spec: VehicleHandlingSpec,
    offsetY: number,
    offsetZ: number
  ): THREE.Mesh[] {
    const lights: THREE.Mesh[] = [];
    const nameRegex = /siren|lightbar|beacon/i;
    visualRoot.traverse((node) => {
      const mesh = node as THREE.Mesh;
      if (mesh.isMesh && mesh.name && nameRegex.test(mesh.name)) {
        if (mesh.material && !Array.isArray(mesh.material)) {
          mesh.material = mesh.material.clone();
        }
        lights.push(mesh);
      }
    });
    if (lights.length > 0) return lights;

    const layout = SIREN_BEACON_LAYOUT[id] ?? {
      y: spec.halfExtents[1] * 2 + computeGroundClearance(spec) + 0.08,
      z: 0,
      width: spec.halfExtents[0] * 1.15,
    };
    const sideW = layout.width * 0.38;
    const redMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(0xff1a24).multiplyScalar(2.6),
      toneMapped: false,
    });
    const rightHex = layout.redBoth ? 0xffffff : 0x1e78ff;
    const rightMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(rightHex).multiplyScalar(2.6),
      toneMapped: false,
    });

    const leftBeacon = new THREE.Mesh(this.sirenBeaconGeo, redMat);
    leftBeacon.name = 'Siren_L';
    leftBeacon.scale.set(sideW, 1, 1);
    leftBeacon.position.set(-layout.width * 0.3, layout.y - offsetY, layout.z - offsetZ);
    leftBeacon.visible = false;
    leftBeacon.userData.isFallbackSiren = true;
    leftBeacon.userData.sirenColor = 'red';
    visualRoot.add(leftBeacon);

    const rightBeacon = new THREE.Mesh(this.sirenBeaconGeo, rightMat);
    rightBeacon.name = 'Siren_R';
    rightBeacon.scale.set(sideW, 1, 1);
    rightBeacon.position.set(layout.width * 0.3, layout.y - offsetY, layout.z - offsetZ);
    rightBeacon.visible = false;
    rightBeacon.userData.isFallbackSiren = true;
    rightBeacon.userData.sirenColor = layout.redBoth ? 'white' : 'blue';
    visualRoot.add(rightBeacon);

    lights.push(leftBeacon, rightBeacon);
    return lights;
  }

  private lockSeatedPlayerPhysics(player: PlayerController): void {
    this.unlockSeatedPlayerPhysics();
    this.seatedPlayer = player;

    for (const [handle, tag] of this.physics.bodyTags) {
      if (tag.kind === 'player' && (tag.object === player || tag.id === 'player')) {
        const body = this.physics.world.getRigidBody(handle);
        if (body) {
          this.seatedPlayerBody = body;
          body.setGravityScale(0, false);
          body.setLinvel({ x: 0, y: 0, z: 0 }, false);
          body.setAngvel({ x: 0, y: 0, z: 0 }, false);
          if (body.numColliders() > 0) {
            const col = body.collider(0);
            if (col) {
              this.seatedPlayerCollider = col;
              this.savedPlayerCollisionGroups = col.collisionGroups();
              col.setCollisionGroups(0);
              col.setSensor(true);
              col.setEnabled(false);
            }
          }
          break;
        }
      }
    }
  }

  private unlockSeatedPlayerPhysics(): void {
    if (this.seatedPlayerCollider) {
      if (this.physics.world.getCollider(this.seatedPlayerCollider.handle)) {
        if (this.savedPlayerCollisionGroups !== null) {
          this.seatedPlayerCollider.setCollisionGroups(this.savedPlayerCollisionGroups);
        }
        this.seatedPlayerCollider.setSensor(false);
        this.seatedPlayerCollider.setEnabled(true);
      }
      this.seatedPlayerCollider = null;
      this.savedPlayerCollisionGroups = null;
    }
    if (this.seatedPlayerBody) {
      if (this.physics.world.getRigidBody(this.seatedPlayerBody.handle)) {
        this.seatedPlayerBody.setGravityScale(1, true);
      }
      this.seatedPlayerBody = null;
    }
    this.seatedPlayer = null;
  }

  private computeSeatWorldPos(veh: VehicleInstance, out: THREE.Vector3): THREE.Vector3 {
    const t = veh.body.translation();
    const r = veh.body.rotation();
    this.tmpQuat.set(r.x, r.y, r.z, r.w);
    const [sx, sy, sz] = veh.spec.seatOffset;
    out.set(sx, sy, sz).applyQuaternion(this.tmpQuat);
    out.x += t.x;
    out.y += t.y;
    out.z += t.z;
    return out;
  }

  private syncPlayerToSeat(veh: VehicleInstance, player: PlayerController): void {
    this.computeSeatWorldPos(veh, this.tmpVecA);
    if (this.seatedPlayerBody) {
      this.seatedPlayerBody.setTranslation(
        { x: this.tmpVecA.x, y: this.tmpVecA.y, z: this.tmpVecA.z },
        false
      );
      this.seatedPlayerBody.setLinvel({ x: 0, y: 0, z: 0 }, false);
      this.seatedPlayerBody.setAngvel({ x: 0, y: 0, z: 0 }, false);
    } else {
      player.teleport(this.tmpVecA.x, this.tmpVecA.y, this.tmpVecA.z);
    }
    player.root.position.copy(this.tmpVecA);
  }

  private updateVehicleCamera(
    dt: number,
    v: VehicleInstance,
    camera: THREE.PerspectiveCamera,
    lookDX: number,
    lookDY: number,
    uiBlocking: boolean
  ): void {
    const spec = v.spec;
    const t = v.body.translation();
    const r = v.body.rotation();
    this.tmpPos.set(t.x, t.y, t.z);
    this.tmpQuat.set(r.x, r.y, r.z, r.w);
    this.tmpFwd.set(0, 0, -1).applyQuaternion(this.tmpQuat);

    const speedRatio = THREE.MathUtils.clamp(
      Math.abs(v.speedKmh) / Math.max(1, spec.maxSpeedKmh),
      0,
      1.35
    );

    if (this.cameraMode === 'hood') {
      const [hx, hy, hz] = spec.hoodOffset;
      this.tmpDesiredCam.set(hx, hy, hz).applyQuaternion(this.tmpQuat).add(this.tmpPos);
      camera.position.copy(this.tmpDesiredCam);
      camera.quaternion.copy(this.tmpQuat);

      const targetFov = THREE.MathUtils.clamp(65 + speedRatio * 12 + (v.isBoosting ? 4 : 0), 62, 84);
      const nextFov = THREE.MathUtils.damp(camera.fov, targetFov, 7, dt);
      if (Math.abs(camera.fov - nextFov) > 0.02) {
        camera.fov = nextFov;
        camera.updateProjectionMatrix();
      }
      return;
    }

    if (this.cameraMode === 'orbit') {
      if (!uiBlocking && (Math.abs(lookDX) > 0.01 || Math.abs(lookDY) > 0.01)) {
        this.orbitAngle = normalizeAngle(this.orbitAngle - lookDX * 0.003);
        this.orbitPitch = THREE.MathUtils.clamp(this.orbitPitch + lookDY * 0.0024, 0.02, 1.25);
      } else {
        this.orbitAngle = normalizeAngle(this.orbitAngle + dt * 0.28);
      }

      this.tmpPivot.set(t.x, t.y + spec.halfExtents[1] * 0.35 + 0.35, t.z);
      const orbitDist = spec.camDist * 1.18;
      const cosP = Math.cos(this.orbitPitch);
      const sinP = Math.sin(this.orbitPitch);
      this.tmpDesiredCam.set(
        this.tmpPivot.x + Math.sin(this.orbitAngle) * cosP * orbitDist,
        this.tmpPivot.y + sinP * orbitDist,
        this.tmpPivot.z + Math.cos(this.orbitAngle) * cosP * orbitDist
      );

      this.applyCameraCollisionAndWaterClamp(v, this.tmpPivot, this.tmpDesiredCam, dt, camera);
      camera.up.set(0, 1, 0);
      camera.lookAt(this.tmpPivot);

      const nextFov = THREE.MathUtils.damp(camera.fov, 58, 6, dt);
      if (Math.abs(camera.fov - nextFov) > 0.02) {
        camera.fov = nextFov;
        camera.updateProjectionMatrix();
      }
      return;
    }

    // CHASE CAMERA
    const flatLenSq = this.tmpFwd.x * this.tmpFwd.x + this.tmpFwd.z * this.tmpFwd.z;
    const hullYaw =
      flatLenSq > 0.001
        ? Math.atan2(-this.tmpFwd.x, -this.tmpFwd.z)
        : this.smoothedChaseYaw;

    if (!this.chaseInitialized) {
      this.smoothedChaseYaw = hullYaw;
      this.smoothedChasePitch = 0.22;
      this.currentCamDist = spec.camDist;
      this.chaseInitialized = true;
    }

    this.tmpPivot.set(t.x, t.y + spec.halfExtents[1] * 0.45 + spec.camHeight * 0.3, t.z);
    let desiredYaw = hullYaw;
    let desiredPitch = this.camPitch;
    let desiredDist = spec.camDist + (v.isBoosting ? 1.0 : 0) + Math.min(1.6, v.speedMs * 0.022);
    let lookAheadDist = Math.max(8, spec.halfExtents[2] * 2.2);

    if (spec.isTank || spec.isHumvee) {
      // Track the mouse-aimed 360° turret directly for crisp aiming
      const turretTargetYaw = normalizeAngle(hullYaw + v.turretYaw);
      this.smoothedChaseYaw = dampAngle(this.smoothedChaseYaw, turretTargetYaw, 14, dt);
      desiredYaw = this.smoothedChaseYaw;
      desiredPitch = THREE.MathUtils.clamp(0.2 - v.cannonPitch * 0.48, -0.14, 0.72);
      this.smoothedChasePitch = THREE.MathUtils.damp(this.smoothedChasePitch, desiredPitch, 12, dt);
      desiredPitch = this.smoothedChasePitch;
      lookAheadDist = 26;
    } else if (spec.domain === 'aircraft') {
      // Mouse drives cyclic/pitch/roll on aircraft, so keep chase cam locked smoothly behind flight path
      const followRate = !spec.isHelicopter && !v.vtolMode && v.altitudeM > 3 ? 6.5 : 5.0;
      this.smoothedChaseYaw = dampAngle(this.smoothedChaseYaw, hullYaw, followRate, dt);
      const flightPitch =
        !spec.isHelicopter && !v.vtolMode && v.altitudeM > 3
          ? THREE.MathUtils.clamp(0.16 - this.tmpFwd.y * 0.55, -0.45, 0.65)
          : 0.24;
      this.smoothedChasePitch = THREE.MathUtils.damp(this.smoothedChasePitch, flightPitch, 5.5, dt);
      desiredYaw = this.smoothedChaseYaw;
      desiredPitch = this.smoothedChasePitch;
      desiredDist = spec.camDist * (1 + speedRatio * 0.16) + (v.isBoosting ? 3.0 : 0);
      lookAheadDist = Math.max(20, spec.halfExtents[2] * 3.0);
    } else {
      // Ground & Boat: mouse orbit look-around that gently returns behind vehicle when driving
      if (!uiBlocking && (Math.abs(lookDX) > 0.01 || Math.abs(lookDY) > 0.01)) {
        this.camYawOffset = normalizeAngle(this.camYawOffset - lookDX * 0.0026);
        this.camPitch = THREE.MathUtils.clamp(this.camPitch + lookDY * 0.0022, -0.1, 1.05);
        this.camIdleTimer = 0;
      } else {
        this.camIdleTimer += dt;
        if (this.camIdleTimer > 1.05 && v.speedMs > 1.2) {
          this.camYawOffset = dampAngle(this.camYawOffset, 0, 2.8, dt);
          this.camPitch = THREE.MathUtils.damp(this.camPitch, 0.22, 2.5, dt);
        }
      }
      const yawRate = 4.2 + Math.min(6.0, v.speedMs * 0.14);
      this.smoothedChaseYaw = dampAngle(this.smoothedChaseYaw, hullYaw, yawRate, dt);
      desiredYaw = normalizeAngle(this.smoothedChaseYaw + this.camYawOffset);
      desiredPitch = this.camPitch;
    }

    const cosP = Math.cos(desiredPitch);
    const sinP = Math.sin(desiredPitch);
    const sinY = Math.sin(desiredYaw);
    const cosY = Math.cos(desiredYaw);
    // Forward direction of desiredYaw is (-sinY, 0, -cosY), so behind is (+sinY, 0, +cosY)
    this.tmpDesiredCam.set(
      this.tmpPivot.x + sinY * cosP * desiredDist,
      this.tmpPivot.y + sinP * desiredDist + spec.camHeight * 0.18,
      this.tmpPivot.z + cosY * cosP * desiredDist
    );

    this.applyCameraCollisionAndWaterClamp(v, this.tmpPivot, this.tmpDesiredCam, dt, camera);

    const lookYOffset =
      spec.domain === 'aircraft'
        ? this.tmpFwd.y * 4.0
        : spec.isTank || spec.isHumvee
          ? 0.4 + Math.sin(v.cannonPitch) * lookAheadDist * 0.45
          : 0.25;
    this.tmpLookTarget.set(
      this.tmpPivot.x - sinY * lookAheadDist * 0.25,
      this.tmpPivot.y + lookYOffset,
      this.tmpPivot.z - cosY * lookAheadDist * 0.25
    );
    camera.up.set(0, 1, 0);
    camera.lookAt(this.tmpLookTarget);

    const targetFov = THREE.MathUtils.clamp(62 + speedRatio * 14 + (v.isBoosting ? 5 : 0), 60, 84);
    const nextFov = THREE.MathUtils.damp(camera.fov, targetFov, 6.5, dt);
    if (Math.abs(camera.fov - nextFov) > 0.02) {
      camera.fov = nextFov;
      camera.updateProjectionMatrix();
    }
  }

  private applyCameraCollisionAndWaterClamp(
    v: VehicleInstance,
    pivot: THREE.Vector3,
    desired: THREE.Vector3,
    dt: number,
    camera: THREE.PerspectiveCamera
  ): void {
    const minWaterY = this.ocean.waterLevel + 0.55;
    if (desired.y < minWaterY) desired.y = minWaterY;

    this.tmpRayDir.subVectors(desired, pivot);
    const fullDist = this.tmpRayDir.length();
    let allowedDist = fullDist;

    if (fullDist > 0.05) {
      this.tmpRayDir.divideScalar(fullDist);
      const hit = this.physics.castRay(
        pivot,
        this.tmpRayDir,
        fullDist + 0.35,
        v.body,
        this.camCollisionMask,
        true
      );
      if (hit) {
        allowedDist = Math.max(1.2, hit.distance - 0.45);
      }
      const lambda = allowedDist < this.currentCamDist ? 24 : 8.5;
      this.currentCamDist = THREE.MathUtils.damp(this.currentCamDist, allowedDist, lambda, dt);
      camera.position.copy(pivot).addScaledVector(this.tmpRayDir, this.currentCamDist);
    } else {
      camera.position.copy(desired);
    }

    if (camera.position.y < minWaterY) {
      camera.position.y = minWaterY;
    }
  }

  // ---------------------------------------------------------------------------
  // Phase 4.5: Animated Doors, Carjacking Pull-Out, Glass, Bullet Holes & Wrecks
  // ---------------------------------------------------------------------------

  private updateVehicleDoors(v: VehicleInstance, dt: number): void {
    const doorFL = v.pivots.doors.Door_FL;
    if (doorFL && !doorFL.userData?._detached) {
      if (v.doorCloseTimerFL > 0) {
        v.doorCloseTimerFL = Math.max(0, v.doorCloseTimerFL - dt);
        if (v.doorCloseTimerFL <= 0 && !v.enterAnim) {
          v.doorTargetFL = 0;
        }
      }
      const lambdaFL = v.doorTargetFL === 0 ? 11.0 : 14.0;
      v.doorAngleFL = THREE.MathUtils.damp(v.doorAngleFL, v.doorTargetFL, lambdaFL, dt);
      if (Math.abs(v.doorAngleFL) < 0.002 && v.doorTargetFL === 0) {
        v.doorAngleFL = 0;
      }
      // Right-hand rule around +Y swings Door_FL outward with negative angle for both -Z and +Z-flipped models
      doorFL.rotation.y = v.doorAngleFL;
    }

    const doorFR = v.pivots.doors.Door_FR;
    if (doorFR && !doorFR.userData?._detached) {
      if (v.doorCloseTimerFR > 0) {
        v.doorCloseTimerFR = Math.max(0, v.doorCloseTimerFR - dt);
        if (v.doorCloseTimerFR <= 0) {
          v.doorTargetFR = 0;
        }
      }
      const lambdaFR = v.doorTargetFR === 0 ? 11.0 : 14.0;
      v.doorAngleFR = THREE.MathUtils.damp(v.doorAngleFR, v.doorTargetFR, lambdaFR, dt);
      if (Math.abs(v.doorAngleFR) < 0.002 && v.doorTargetFR === 0) {
        v.doorAngleFR = 0;
      }
      doorFR.rotation.y = v.doorAngleFR;
    }
  }

  private updateEnterAnim(v: VehicleInstance, dt: number, player: PlayerController): void {
    const anim = v.enterAnim;
    if (!anim) return;

    anim.timer += dt;
    const u = THREE.MathUtils.clamp(anim.timer / Math.max(0.05, anim.duration), 0, 1);

    const t = v.body.translation();
    const r = v.body.rotation();
    this.tmpPos.set(t.x, t.y, t.z);
    this.tmpQuat.set(r.x, r.y, r.z, r.w);
    this.tmpRight.set(1, 0, 0).applyQuaternion(this.tmpQuat);

    const [sx, sy, sz] = v.spec.seatOffset;
    const standLocalX = -(v.spec.halfExtents[0] + 0.92);
    const groundOffY = -(v.spec.halfExtents[1] + (v.extra.groundClearance ?? 0.22)) + 0.9;
    this.tmpStandPos.set(standLocalX, groundOffY, sz).applyQuaternion(this.tmpQuat).add(this.tmpPos);
    this.tmpSeatPos.set(sx, sy, sz).applyQuaternion(this.tmpQuat).add(this.tmpPos);

    // Character raw forward is +Z, so facing vehicle right (+X) aims into the open driver seat
    const faceCarYaw = Math.atan2(this.tmpRight.x, this.tmpRight.z);

    if (anim.isCarjack) {
      if (u < 0.22) {
        anim.phase = 'open';
        player.root.position.copy(this.tmpStandPos);
        player.root.rotation.set(0, faceCarYaw, 0);
        player.setDoorActionAnim('carjack', u);
      } else if (u < 0.62) {
        anim.phase = 'pullout';
        const p = (u - 0.22) / 0.4;
        const ease = p * p * (3 - 2 * p);
        player.root.position.copy(this.tmpStandPos);
        player.root.rotation.set(0, faceCarYaw, 0);
        player.setDoorActionAnim('carjack', u);

        if (v.npcDriver) {
          const npcRoot = v.npcDriver.asset.root;
          npcRoot.position.set(
            THREE.MathUtils.lerp(sx, -(v.spec.halfExtents[0] + 1.48), ease),
            THREE.MathUtils.lerp(sy - 1.08, groundOffY - 0.85, ease),
            sz + 0.06 + ease * 0.18
          );
          npcRoot.rotation.set(ease * 0.28, Math.PI - ease * 1.15, ease * 0.35);
          const nj = v.npcDriver.asset.joints;
          nj.armL.rotation.x = -1.2 - Math.sin(p * 14) * 0.6;
          nj.armR.rotation.x = -1.0 + Math.cos(p * 14) * 0.6;
          nj.legL.rotation.x = -1.1 + Math.sin(p * 10) * 0.45;
          nj.legR.rotation.x = -1.1 - Math.sin(p * 10) * 0.45;
        }
      } else {
        if (!anim.npcEjected) {
          anim.npcEjected = true;
          this.ejectNpcRagdoll(v, false);
        }
        anim.phase = 'board';
        const p = (u - 0.62) / 0.38;
        const ease = p * p * (3 - 2 * p);
        player.root.position.lerpVectors(this.tmpStandPos, this.tmpSeatPos, ease);
        player.root.rotation.set(0, faceCarYaw, 0);
        player.setDoorActionAnim('carjack', u);
      }
    } else {
      if (u < 0.36) {
        anim.phase = 'open';
        player.root.position.copy(this.tmpStandPos);
        player.root.rotation.set(0, faceCarYaw, 0);
        player.setDoorActionAnim('enter', u);
      } else {
        anim.phase = 'board';
        const p = (u - 0.36) / 0.64;
        const ease = p * p * (3 - 2 * p);
        player.root.position.lerpVectors(this.tmpStandPos, this.tmpSeatPos, ease);
        player.root.rotation.set(0, faceCarYaw, 0);
        player.setDoorActionAnim('enter', u);
      }
    }

    if (u >= 1) {
      player.setDoorActionAnim(null);
      player.setVisible(false);
      this.syncPlayerToSeat(v, player);
      v.doorTargetFL = 0;
      v.doorCloseTimerFL = 0;
      v.enterAnim = null;
    }
  }

  private ejectNpcRagdoll(v: VehicleInstance, fromExplosion: boolean): void {
    const driver = v.npcDriver;
    if (!driver) return;
    v.npcDriver = null;

    const npcRoot = driver.asset.root;
    npcRoot.updateWorldMatrix(true, false);
    this.scene.attach(npcRoot);

    while (this.activeRagdollNpcs.length >= MAX_RAGDOLL_NPCS) {
      const oldest = this.activeRagdollNpcs.shift();
      if (oldest) {
        this.scene.remove(oldest.root);
        this.physics.removeBody(oldest.body);
      }
    }

    const pos = npcRoot.position;
    const quat = npcRoot.quaternion;
    const rbDesc = RAPIER.RigidBodyDesc.dynamic()
      .setTranslation(pos.x, pos.y + 0.55, pos.z)
      .setRotation({ x: quat.x, y: quat.y, z: quat.z, w: quat.w })
      .setLinearDamping(0.28)
      .setAngularDamping(0.45);
    const body = this.physics.world.createRigidBody(rbDesc);
    const colDesc = RAPIER.ColliderDesc.cuboid(0.32, 0.72, 0.24)
      .setMass(72)
      .setFriction(0.75)
      .setRestitution(0.14)
      .setCollisionGroups(this.debrisCollisionMask);
    const col = this.physics.world.createCollider(colDesc, body);
    const tag = { kind: 'pedestrian' as const, id: `ragdoll_${v.uid}_${Date.now()}`, material: 'flesh' as const };
    this.physics.registerBody(body, tag);
    this.physics.registerCollider(col, tag);

    const vt = v.body.rotation();
    this.tmpQuat.set(vt.x, vt.y, vt.z, vt.w);
    this.tmpNpcOffset.set(-1, 0, 0).applyQuaternion(this.tmpQuat);
    const sideSpd = fromExplosion ? 9.5 : 4.8;
    const upSpd = fromExplosion ? 7.5 : 2.6;
    const lv = v.body.linvel();
    body.setLinvel(
      {
        x: lv.x * 0.5 + this.tmpNpcOffset.x * sideSpd + (Math.random() - 0.5) * 1.6,
        y: upSpd,
        z: lv.z * 0.5 + this.tmpNpcOffset.z * sideSpd + (Math.random() - 0.5) * 1.6,
      },
      true
    );
    const spin = fromExplosion ? 240 : 120;
    body.applyTorqueImpulse(
      {
        x: (Math.random() - 0.5) * spin,
        y: (Math.random() - 0.5) * spin * 0.6,
        z: (Math.random() - 0.5) * spin,
      },
      true
    );

    if (!fromExplosion) {
      this.audio.playCrash(0.28);
    }

    this.activeRagdollNpcs.push({
      root: npcRoot,
      joints: driver.asset.joints,
      body,
      age: 0,
      maxAge: RAGDOLL_NPC_LIFETIME_SEC,
    });
  }

  private updateRagdollNpcs(dt: number): void {
    for (let i = this.activeRagdollNpcs.length - 1; i >= 0; i--) {
      const npc = this.activeRagdollNpcs[i];
      npc.age += dt;
      if (npc.age >= npc.maxAge || !this.physics.world.getRigidBody(npc.body.handle)) {
        this.scene.remove(npc.root);
        this.physics.removeBody(npc.body);
        this.activeRagdollNpcs.splice(i, 1);
        continue;
      }
      const t = npc.body.translation();
      const r = npc.body.rotation();
      npc.root.position.set(t.x, t.y - 0.5, t.z);
      npc.root.quaternion.set(r.x, r.y, r.z, r.w);

      // Decay limb flail smoothly as the NPC settles on the pavement
      const energy = Math.max(0.08, 1 - npc.age / 2.2);
      const ph = npc.age * 11.0;
      const j = npc.joints;
      j.spine.rotation.x = THREE.MathUtils.damp(j.spine.rotation.x, Math.sin(ph) * 0.35 * energy, 10, dt);
      j.armL.rotation.x = THREE.MathUtils.damp(j.armL.rotation.x, -1.0 + Math.cos(ph * 1.1) * 0.9 * energy, 10, dt);
      j.armL.rotation.z = THREE.MathUtils.damp(j.armL.rotation.z, 0.72 * energy + 0.25, 10, dt);
      j.armR.rotation.x = THREE.MathUtils.damp(j.armR.rotation.x, -1.0 + Math.sin(ph * 1.2) * 0.9 * energy, 10, dt);
      j.armR.rotation.z = THREE.MathUtils.damp(j.armR.rotation.z, -0.72 * energy - 0.25, 10, dt);
      j.legL.rotation.x = THREE.MathUtils.damp(j.legL.rotation.x, Math.sin(ph * 0.9) * 0.7 * energy, 10, dt);
      j.legR.rotation.x = THREE.MathUtils.damp(j.legR.rotation.x, -Math.sin(ph * 0.9) * 0.7 * energy, 10, dt);
    }
  }

  /**
   * Handles gunfire impacts on vehicles: shatters hit Window_* panes with glass shards,
   * attaches pooled local-space bullet-hole decals to body metal, spawns sparks,
   * and applies caliber-scaled damage (respecting God Mode only on `this.activeVehicle`).
   */
  public handleBulletHit(
    vehicle: VehicleInstance,
    hitPoint: THREE.Vector3,
    hitNormal: THREE.Vector3,
    damage: number,
    impulseDir: THREE.Vector3,
    impulseMag: number,
    rayOrigin?: THREE.Vector3,
    rayDir?: THREE.Vector3
  ): { shatteredWindow: boolean; stageChanged: boolean } {
    let shatteredWindow = false;
    let hitWindow: VehicleWindowRuntime | null = null;

    // 1. Test intact shatterable windows (raycast first, local bounding-sphere proximity fallback)
    const intactMeshes: THREE.Mesh[] = [];
    const windowByMesh = new Map<THREE.Object3D, VehicleWindowRuntime>();
    for (let i = 0; i < vehicle.windows.length; i++) {
      const w = vehicle.windows[i];
      if (!w.shattered && w.mesh.visible) {
        intactMeshes.push(w.mesh);
        windowByMesh.set(w.mesh, w);
      }
    }

    if (intactMeshes.length > 0) {
      vehicle.root.updateMatrixWorld(true);
      if (rayOrigin) {
        if (rayDir && rayDir.lengthSq() > 1e-6) {
          this.tmpRayDirNorm.copy(rayDir).normalize();
        } else {
          this.tmpRayDirNorm.copy(impulseDir).normalize();
        }
        const hitDist = rayOrigin.distanceTo(hitPoint);
        this.windowRaycaster.set(rayOrigin, this.tmpRayDirNorm);
        this.windowRaycaster.near = 0;
        this.windowRaycaster.far = hitDist + 2.0;
        const hits = this.windowRaycaster.intersectObjects(intactMeshes, false);
        if (hits.length > 0) {
          hitWindow = windowByMesh.get(hits[0].object) ?? null;
        }
      }

      if (!hitWindow) {
        this.tmpInvMat.copy(vehicle.root.matrixWorld).invert();
        this.tmpLocalHit.copy(hitPoint).applyMatrix4(this.tmpInvMat);
        let bestDist = Infinity;
        for (let i = 0; i < vehicle.windows.length; i++) {
          const w = vehicle.windows[i];
          if (w.shattered || !w.mesh.visible) continue;
          const d = this.tmpLocalHit.distanceTo(w.localCenter);
          if (d <= w.localRadius + 0.14 && d < bestDist) {
            bestDist = d;
            hitWindow = w;
          }
        }
      }
    }

    if (hitWindow) {
      hitWindow.health -= damage;
      if (hitWindow.health <= 0) {
        this.shatterWindow(vehicle, hitWindow, hitPoint, hitNormal);
        shatteredWindow = true;
      } else {
        this.ctx.vfx.spawnGlassBurst(hitPoint, hitNormal, Math.max(4, Math.round(6 * this.ctx.particleScale)));
      }
    } else {
      // Metal/body hit: attach local-space bullet-hole decal so it moves with the vehicle
      const decalScale = damage >= 150 ? 0.22 : damage >= 40 ? 0.15 : 0.12;
      this.ctx.vfx.spawnAttachedBulletHole(vehicle.root, hitPoint, hitNormal, decalScale);
      vehicle.hasBulletHoles++;
      const sparkCount = Math.max(3, Math.round((damage >= 150 ? 12 : 7) * this.ctx.particleScale));
      this.ctx.vfx.spawnSparks(hitPoint, hitNormal, sparkCount, 0xffd275);
    }

    // 2. Apply weapon-caliber-scaled HP damage & rock impulse
    const stageChanged = this.applyVehicleDamage(vehicle, damage, hitPoint, impulseDir, impulseMag);
    return { shatteredWindow, stageChanged };
  }

  private shatterWindow(
    vehicle: VehicleInstance,
    w: VehicleWindowRuntime,
    hitPoint?: THREE.Vector3,
    hitNormal?: THREE.Vector3,
    silent = false
  ): void {
    if (w.shattered) return;
    w.shattered = true;
    w.health = 0;
    w.mesh.visible = false;
    void vehicle;

    if (!silent) {
      const burstPt = hitPoint ?? this.tmpVecA;
      if (!hitPoint) {
        w.mesh.getWorldPosition(this.tmpVecA);
      }
      const nrm = hitNormal ?? this.tmpUp;
      const count = Math.max(8, Math.round(16 * this.ctx.particleScale));
      this.ctx.vfx.spawnGlassBurst(burstPt, nrm, count, 0xb8e6ff);
      this.audio.playGlassShatter();
    }
  }

  /**
   * Applies damage to a vehicle. `godMode.enabled && godMode.vehicleInvulnerability`
   * protects ONLY `this.activeVehicle` so parked/unmanned cars remain destructible.
   */
  public applyVehicleDamage(
    v: VehicleInstance,
    amount: number,
    hitPoint?: THREE.Vector3,
    impulseDir?: THREE.Vector3,
    impulseMag?: number
  ): boolean {
    if (v.isDestroyed || !Number.isFinite(amount) || amount <= 0) return false;

    const protectedByGod =
      v === this.activeVehicle &&
      this.ctx.godMode.enabled &&
      this.ctx.godMode.vehicleInvulnerability;

    if (hitPoint && impulseDir && impulseMag && impulseMag > 0 && v.body.isDynamic()) {
      v.body.wakeUp();
      const clampedImp = Math.min(impulseMag * 8, v.spec.mass * 1.4);
      v.body.applyImpulseAtPoint(
        {
          x: impulseDir.x * clampedImp,
          y: (impulseDir.y + 0.1) * clampedImp,
          z: impulseDir.z * clampedImp,
        },
        { x: hitPoint.x, y: hitPoint.y, z: hitPoint.z },
        true
      );
    }

    if (protectedByGod) return false;

    v.health = Math.max(0, v.health - amount);
    v.damageLevel = Math.min(1, v.damageLevel + (amount / Math.max(1, v.spec.maxHealth)) * 0.45);
    return this.evaluateDamageStage(v);
  }

  /**
   * Applies radial explosion damage to all nearby vehicles (with staggered chain-reaction queue).
   */
  public applyExplosionDamage(
    center: THREE.Vector3,
    radius: number,
    force: number,
    maxDamage = 1400,
    sourceVehicle?: VehicleInstance
  ): void {
    this.explosionHookCalled = true;
    void force;
    const r = Math.max(1, radius);
    const newlyKilled: VehicleInstance[] = [];

    for (let i = 0; i < this.vehicles.length; i++) {
      const v = this.vehicles[i];
      if (v.isDestroyed || v === sourceVehicle) continue;
      if (this.pendingExplosions.some((p) => p.vehicle === v)) continue;

      const t = v.body.translation();
      const dist = Math.hypot(t.x - center.x, t.y - center.y, t.z - center.z);
      const footprint = Math.max(v.spec.halfExtents[0], v.spec.halfExtents[2]);
      const effDist = Math.max(0, dist - footprint * 0.5);
      if (effDist >= r) continue;

      const protectedByGod =
        v === this.activeVehicle &&
        this.ctx.godMode.enabled &&
        this.ctx.godMode.vehicleInvulnerability;
      if (protectedByGod) continue;

      const falloff = THREE.MathUtils.clamp(1 - effDist / r, 0.08, 1);
      const dmg = maxDamage * falloff;
      v.health = Math.max(0, v.health - dmg);
      v.damageLevel = Math.min(1, v.damageLevel + (dmg / Math.max(1, v.spec.maxHealth)) * 0.55);

      if (v.health <= 0) {
        newlyKilled.push(v);
      } else {
        this.evaluateDamageStage(v);
      }
    }

    for (let i = 0; i < newlyKilled.length; i++) {
      const delay = this.inExplosionDispatch
        ? CHAIN_EXPLOSION_BASE_DELAY + i * 0.06
        : 0.01 + i * 0.06;
      this.pendingExplosions.push({ vehicle: newlyKilled[i], delay });
    }
  }

  private evaluateDamageStage(v: VehicleInstance): boolean {
    if (v.isDestroyed) return false;
    const ratio = v.health / Math.max(1, v.spec.maxHealth);
    if (ratio <= 0) {
      this.explodeVehicle(v);
      return true;
    }
    if (ratio <= 0.25 && v.damageStage !== 'fire') {
      v.damageStage = 'fire';
      v.fireTimer = FIRE_COUNTDOWN_SEC;
      v.fireAccum = 0;
      return true;
    }
    if (ratio <= 0.55 && v.damageStage === 'ok') {
      v.damageStage = 'smoke';
      v.fireAccum = 0;
      return true;
    }
    return false;
  }

  private computeEngineWorldPos(v: VehicleInstance, out: THREE.Vector3): THREE.Vector3 {
    const t = v.body.translation();
    const r = v.body.rotation();
    this.tmpQuat.set(r.x, r.y, r.z, r.w);
    const [, hy, hz] = v.spec.halfExtents;
    const localZ =
      v.spec.domain === 'aircraft'
        ? v.spec.isHelicopter
          ? 0
          : hz * 0.25
        : v.spec.domain === 'boat'
          ? hz * 0.45
          : -hz * 0.72;
    out.set(0, hy * 0.55, localZ).applyQuaternion(this.tmpQuat);
    out.x += t.x;
    out.y += t.y;
    out.z += t.z;
    return out;
  }

  private stepDamageEffects(v: VehicleInstance, dt: number, nearOrMoving: boolean): void {
    // Catch HP drops caused directly by ground/aircraft/military crash physics
    if (!v.isDestroyed) {
      const stageChanged = this.evaluateDamageStage(v);
      if (stageChanged && v.isDestroyed) return;
    }

    const pScale = THREE.MathUtils.clamp(this.ctx.particleScale, 0.25, 1.0);

    if (v.damageStage === 'smoke') {
      if (!nearOrMoving) return;
      v.fireAccum += dt * pScale;
      const interval = 0.14;
      if (v.fireAccum >= interval) {
        v.fireAccum = Math.min(v.fireAccum - interval, interval);
        this.computeEngineWorldPos(v, this.tmpEnginePos);
        this.ctx.vfx.spawnSmoke(this.tmpEnginePos, 0x26262a, 0.45, 2.2, 1.2);
      }
      return;
    }

    if (v.damageStage === 'fire') {
      const protectedByGod =
        v === this.activeVehicle &&
        this.ctx.godMode.enabled &&
        this.ctx.godMode.vehicleInvulnerability;
      if (!protectedByGod) {
        v.fireTimer -= dt;
        v.health = Math.max(0, v.health - v.spec.maxHealth * 0.08 * dt);
      }
      if (nearOrMoving) {
        v.fireAccum += dt * pScale;
        const interval = 0.065;
        if (v.fireAccum >= interval) {
          v.fireAccum = Math.min(v.fireAccum - interval, interval);
          this.computeEngineWorldPos(v, this.tmpEnginePos);
          this.ctx.vfx.spawnVehicleFire(this.tmpEnginePos, 1.0);
        }
      }
      if (!protectedByGod && (v.fireTimer <= 0 || v.health <= 0)) {
        this.explodeVehicle(v);
      }
      return;
    }

    if (v.isDestroyed && v.burnoutTimer > 0) {
      v.burnoutTimer = Math.max(0, v.burnoutTimer - dt);
      if (!nearOrMoving) return;
      v.fireAccum += dt * pScale;
      const interval = 0.22;
      if (v.fireAccum >= interval) {
        v.fireAccum = Math.min(v.fireAccum - interval, interval);
        this.computeEngineWorldPos(v, this.tmpEnginePos);
        this.ctx.vfx.spawnSmoke(this.tmpEnginePos, 0x1e1e20, 0.55, 2.5, 1.35);
      }
    }
  }

  private explodeVehicle(v: VehicleInstance): void {
    if (v.isDestroyed) return;
    v.isDestroyed = true;
    v.damageStage = 'wreck';
    v.health = 0;
    v.fireTimer = 0;
    v.burnoutTimer = BURNOUT_DURATION_SEC;
    v.sirenOn = false;
    v.headlightsOn = false;
    v.isBoosting = false;
    v.isDrifting = false;
    v.isAbs = false;
    v.isBraking = false;

    const t = v.body.translation();
    const center = new THREE.Vector3(t.x, t.y, t.z);
    const expRadius = Math.max(12, v.spec.halfExtents[2] * 3.8);
    const expForce = Math.max(48000, v.spec.mass * 32);

    // 1. Eject any NPC driver or active player before swapping materials/detaching parts
    if (v.enterAnim) {
      v.enterAnim.player.setDoorActionAnim(null);
      v.enterAnim = null;
    }
    if (v.npcDriver) {
      this.ejectNpcRagdoll(v, true);
    }
    if (this.activeVehicle === v && this.seatedPlayer) {
      const player = this.seatedPlayer;
      this.unlockSeatedPlayerPhysics();
      const ejectDir = new THREE.Vector3(-1, 0, 0).applyQuaternion(v.root.quaternion).normalize();
      const ep = center.clone().addScaledVector(ejectDir, v.spec.halfExtents[0] + 1.8);
      ep.y += 1.0;
      player.teleport(ep.x, ep.y, ep.z);
      player.setVisible(true);
      this.tmpEjectVel.copy(ejectDir).multiplyScalar(8.5);
      this.tmpEjectVel.y = 6.2;
      this.tmpSpinImp.set(220, 90, -180);
      player.triggerBailoutRagdoll(this.tmpEjectVel, this.tmpSpinImp, 2.0);
      player.applyDamage(85, this.ctx.godMode);
      this.activeVehicle = null;
      this.needsFovReset = true;
      this.lastActiveInput = null;
      this.lastFrameInputRef = null;
      this.hasFrameAim = false;
      this.frameAimDX = 0;
      this.frameAimDY = 0;
    }

    // 2. Shatter all remaining intact windows (single combined burst to protect Intel HD 6000)
    let hadIntactWindow = false;
    for (let i = 0; i < v.windows.length; i++) {
      if (!v.windows[i].shattered) {
        hadIntactWindow = true;
        this.shatterWindow(v, v.windows[i], undefined, undefined, true);
      }
    }
    if (hadIntactWindow) {
      this.ctx.vfx.spawnGlassBurst(center, this.tmpUp, Math.max(10, Math.round(20 * this.ctx.particleScale)), 0xb8e6ff);
    }

    // 3. Swap exterior materials to dedicated charred/rust mats (never mutating SharedAssetCache!)
    this.swapToCharredMaterials(v);

    // 4. Detach up to 5 detachable parts as tumbling physics debris
    this.detachPartsOnExplosion(v, center);

    // 5. Classic GTA hop + tumbling impulse on the wrecked chassis
    if (v.body.isDynamic()) {
      v.body.wakeUp();
      const m = Math.max(100, v.body.mass() || v.spec.mass);
      v.body.applyImpulse(
        {
          x: (Math.random() - 0.5) * m * 2.2,
          y: m * 9.5,
          z: (Math.random() - 0.5) * m * 2.2,
        },
        true
      );
      v.body.applyTorqueImpulse(
        {
          x: (Math.random() - 0.5) * m * 4.5,
          y: (Math.random() - 0.5) * m * 2.8,
          z: (Math.random() - 0.5) * m * 4.5,
        },
        true
      );
    }

    // 6. Multi-stage GTA fireball, explosion audio, camera shake & radial physics blast
    this.ctx.vfx.spawnGtaExplosion(center, expRadius);
    const dist = this.lastCameraPos.distanceTo(center);
    this.audio.playExplosion(dist);
    this.ctx.onCameraShake(THREE.MathUtils.clamp(1.1 - dist / 75, 0.15, 1.0));

    this.explosionHookCalled = false;
    this.inExplosionDispatch = true;
    try {
      this.ctx.onExplosion(center, expRadius, expForce);
    } finally {
      this.inExplosionDispatch = false;
    }
    if (!this.explosionHookCalled) {
      this.applyExplosionDamage(center, expRadius, expForce, 1400, v);
    }
  }

  private swapToCharredMaterials(v: VehicleInstance): void {
    applyLightEmissiveState(v.pivots.headlights, false);
    applyLightEmissiveState(v.pivots.taillights, false);
    for (let i = 0; i < v.sirenLights.length; i++) {
      if (v.sirenLights[i].userData?.isFallbackSiren) {
        v.sirenLights[i].visible = false;
      }
    }
    let idx = 0;
    v.root.traverse((node) => {
      if (!(node as THREE.Mesh).isMesh) return;
      const mesh = node as THREE.Mesh;
      if (mesh.userData?.isVfxDecal || mesh.userData?.isFallbackSiren) return;
      if (!mesh.visible) return;
      idx++;
      const useRust = idx % 7 === 0;
      const targetMat = useRust ? this.matCharredRust : this.matCharredHull;
      if (Array.isArray(mesh.material)) {
        mesh.material = mesh.material.map(() => targetMat);
      } else {
        mesh.material = targetMat;
      }
    });
  }

  private detachPartsOnExplosion(v: VehicleInstance, center: THREE.Vector3): void {
    if (v.detachableParts.length === 0) return;
    const maxTotal = Math.max(8, Math.round(MAX_DETACHED_DEBRIS * Math.max(0.35, this.ctx.particleScale)));
    let detachedCount = 0;

    for (let i = 0; i < v.detachableParts.length && detachedCount < 5; i++) {
      const part = v.detachableParts[i];
      if (part.detached || !part.obj.parent) continue;
      part.detached = true;
      part.obj.userData._detached = true;
      detachedCount++;

      part.obj.updateWorldMatrix(true, false);
      this.scene.attach(part.obj);

      while (this.activeDebrisParts.length >= maxTotal) {
        const oldest = this.activeDebrisParts.shift();
        if (oldest) {
          this.scene.remove(oldest.obj);
          if (oldest.body) this.physics.removeBody(oldest.body);
        }
      }

      this.tmpBox.setFromObject(part.obj);
      this.tmpBox.getSize(this.tmpSize);
      const hx = THREE.MathUtils.clamp(this.tmpSize.x * 0.5, 0.16, 1.4);
      const hy = THREE.MathUtils.clamp(this.tmpSize.y * 0.5, 0.12, 0.9);
      const hz = THREE.MathUtils.clamp(this.tmpSize.z * 0.5, 0.16, 1.6);

      const pos = part.obj.position;
      const quat = part.obj.quaternion;
      const rbDesc = RAPIER.RigidBodyDesc.dynamic()
        .setTranslation(pos.x, pos.y + 0.15, pos.z)
        .setRotation({ x: quat.x, y: quat.y, z: quat.z, w: quat.w })
        .setLinearDamping(0.2)
        .setAngularDamping(0.25);
      const rb = this.physics.world.createRigidBody(rbDesc);
      const colDesc = RAPIER.ColliderDesc.cuboid(hx, hy, hz)
        .setMass(28)
        .setFriction(0.65)
        .setRestitution(0.24)
        .setCollisionGroups(this.debrisCollisionMask);
      const col = this.physics.world.createCollider(colDesc, rb);
      const tag = { kind: 'debris' as const, id: `debris_${v.uid}_${i}`, material: 'metal' as const };
      this.physics.registerBody(rb, tag);
      this.physics.registerCollider(col, tag);

      const outX = pos.x - center.x + (Math.random() - 0.5) * 1.4;
      const outZ = pos.z - center.z + (Math.random() - 0.5) * 1.4;
      const len = Math.hypot(outX, outZ) || 1;
      const spd = 8 + Math.random() * 10;
      rb.setLinvel(
        {
          x: (outX / len) * spd,
          y: 10 + Math.random() * 8,
          z: (outZ / len) * spd,
        },
        true
      );
      rb.applyTorqueImpulse(
        {
          x: (Math.random() - 0.5) * 140,
          y: (Math.random() - 0.5) * 120,
          z: (Math.random() - 0.5) * 140,
        },
        true
      );

      this.activeDebrisParts.push({
        obj: part.obj,
        body: rb,
        age: 0,
        maxAge: DEBRIS_LIFETIME_SEC,
      });
    }
  }

  private updateDetachedDebris(dt: number): void {
    for (let i = this.activeDebrisParts.length - 1; i >= 0; i--) {
      const d = this.activeDebrisParts[i];
      d.age += dt;
      if (d.age >= d.maxAge || (d.body && !this.physics.world.getRigidBody(d.body.handle))) {
        this.scene.remove(d.obj);
        if (d.body) this.physics.removeBody(d.body);
        this.activeDebrisParts.splice(i, 1);
        continue;
      }
      if (d.body) {
        const t = d.body.translation();
        const r = d.body.rotation();
        d.obj.position.set(t.x, t.y, t.z);
        d.obj.quaternion.set(r.x, r.y, r.z, r.w);
      }
    }
  }

  private updatePendingExplosions(dt: number): void {
    for (let i = this.pendingExplosions.length - 1; i >= 0; i--) {
      const item = this.pendingExplosions[i];
      item.delay -= dt;
      if (item.delay <= 0) {
        this.pendingExplosions.splice(i, 1);
        if (!item.vehicle.isDestroyed && this.vehicles.includes(item.vehicle)) {
          this.explodeVehicle(item.vehicle);
        }
      }
    }
  }
}
