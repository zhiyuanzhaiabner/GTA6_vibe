import * as THREE from 'three';
import { COLLISION_GROUPS, makeCollisionGroups, WORLD } from '../core/config';
import type {
  VehicleControlInput,
  VehicleInstance,
  VehiclePhysicsContext,
  WheelRuntime,
} from './vehicleTypes';

// ---------------------------------------------------------------------------
// Constants & collision mask
// ---------------------------------------------------------------------------

const WHEEL_RAY_GROUPS = makeCollisionGroups(
  COLLISION_GROUPS.VEHICLE,
  COLLISION_GROUPS.WORLD |
    COLLISION_GROUPS.VEHICLE |
    COLLISION_GROUPS.TRAFFIC |
    COLLISION_GROUPS.DESTRUCTIBLE
);

const MAX_DT = 0.05;
const MIN_DT = 1e-5;
const TWO_PI = Math.PI * 2;
const GEAR_THRESHOLDS = [0, 0.2, 0.38, 0.55, 0.72, 0.87, 1.35] as const;

interface DriveProfile {
  frontBias: number;
  rearBias: number;
  torqueBoost: number;
  hillAssist: number;
  downforce: number;
  antiRoll: number;
  isElectric?: boolean;
  singleExhaustX?: number;
}

const DEFAULT_PROFILE: DriveProfile = {
  frontBias: 0.35,
  rearBias: 0.65,
  torqueBoost: 1.15,
  hillAssist: 0.28,
  downforce: 0.14,
  antiRoll: 0.35,
};

const DRIVE_PROFILES: Record<string, DriveProfile> = {
  hypercar: { frontBias: 0.42, rearBias: 0.58, torqueBoost: 1.24, hillAssist: 0.25, downforce: 0.42, antiRoll: 0.5 },
  supercar_v12: { frontBias: 0.38, rearBias: 0.62, torqueBoost: 1.22, hillAssist: 0.25, downforce: 0.38, antiRoll: 0.48 },
  muscle_1969: { frontBias: 0.16, rearBias: 0.84, torqueBoost: 1.32, hillAssist: 0.28, downforce: 0.18, antiRoll: 0.36 },
  pony_v8: { frontBias: 0.18, rearBias: 0.82, torqueBoost: 1.28, hillAssist: 0.28, downforce: 0.22, antiRoll: 0.4 },
  jdm_tuner: { frontBias: 0.18, rearBias: 0.82, torqueBoost: 1.26, hillAssist: 0.28, downforce: 0.28, antiRoll: 0.42, singleExhaustX: 0.56 },
  luxury_sedan: { frontBias: 0.35, rearBias: 0.65, torqueBoost: 1.18, hillAssist: 0.3, downforce: 0.16, antiRoll: 0.44 },
  hatchback: { frontBias: 0.62, rearBias: 0.38, torqueBoost: 1.18, hillAssist: 0.32, downforce: 0.14, antiRoll: 0.44 },
  sf_taxi: { frontBias: 0.58, rearBias: 0.42, torqueBoost: 1.2, hillAssist: 0.38, downforce: 0.12, antiRoll: 0.46 },
  luxury_suv: { frontBias: 0.48, rearBias: 0.52, torqueBoost: 1.24, hillAssist: 0.45, downforce: 0.12, antiRoll: 0.68 },
  offroad_pickup: { frontBias: 0.5, rearBias: 0.5, torqueBoost: 1.32, hillAssist: 0.55, downforce: 0.1, antiRoll: 0.65 },
  retro_van: { frontBias: 0.45, rearBias: 0.55, torqueBoost: 1.24, hillAssist: 0.48, downforce: 0.08, antiRoll: 0.72 },
  box_truck: { frontBias: 0.4, rearBias: 0.6, torqueBoost: 1.38, hillAssist: 0.68, downforce: 0.08, antiRoll: 0.88 },
  semi_truck: { frontBias: 0.35, rearBias: 0.65, torqueBoost: 1.45, hillAssist: 0.75, downforce: 0.1, antiRoll: 0.9 },
  city_bus: { frontBias: 0.4, rearBias: 0.6, torqueBoost: 1.42, hillAssist: 0.72, downforce: 0.08, antiRoll: 0.92 },
  sf_cable_car: { frontBias: 0.5, rearBias: 0.5, torqueBoost: 1.8, hillAssist: 0.9, downforce: 0.1, antiRoll: 0.95, isElectric: true },
  police_cruiser: { frontBias: 0.35, rearBias: 0.65, torqueBoost: 1.28, hillAssist: 0.4, downforce: 0.22, antiRoll: 0.54 },
  swat_van: { frontBias: 0.48, rearBias: 0.52, torqueBoost: 1.36, hillAssist: 0.62, downforce: 0.12, antiRoll: 0.85 },
  fire_truck: { frontBias: 0.42, rearBias: 0.58, torqueBoost: 1.42, hillAssist: 0.74, downforce: 0.1, antiRoll: 0.92 },
  ambulance: { frontBias: 0.46, rearBias: 0.54, torqueBoost: 1.32, hillAssist: 0.58, downforce: 0.1, antiRoll: 0.82 },
  superbike: { frontBias: 0.0, rearBias: 1.0, torqueBoost: 1.28, hillAssist: 0.32, downforce: 0.18, antiRoll: 0.0, singleExhaustX: 0.22 },
};

// ---------------------------------------------------------------------------
// Per-vehicle cached runtime data (WeakMaps -> zero GC leaks on removal)
// ---------------------------------------------------------------------------

interface SimWheel {
  runtime: WheelRuntime | null;
  restLocalPos: THREE.Vector3;
  isFront: boolean;
  isRear: boolean;
  isLeft: boolean;
  steerAngle: number;
  spinAngle: number;
  compression: number;
  visualCompression: number;
  grounded: boolean;
  contactPoint: THREE.Vector3;
  weightShare: number;
  suspForce: number;
  hitNormal: THREE.Vector3;
  latSlip: number;
  initialObjY: number;
  parentScaleY: number;
}

interface WheelRigCache {
  sourceCount: number;
  wheels: SimWheel[];
  pairs: [number, number][];
}

type EmissiveCapableMaterial = THREE.Material & {
  color?: THREE.Color;
  emissive?: THREE.Color;
  emissiveIntensity?: number;
};

interface ClonedLightMat {
  mat: THREE.Material;
  baseColor: THREE.Color;
  hasEmissive: boolean;
  baseEmissive: THREE.Color;
  baseEmissiveIntensity: number;
  initialVisible: boolean;
  isFallbackSiren: boolean;
  mesh: THREE.Mesh;
}

interface LightRigCache {
  headlights: ClonedLightMat[];
  taillights: ClonedLightMat[];
  sirens: ClonedLightMat[];
  sirenSourceCount: number;
  lastHeadMul: number;
  lastTailMul: number;
  wasSirenOn: boolean;
}

interface EulerSnapshot {
  x: number;
  y: number;
  z: number;
}

const wheelRigCache = new WeakMap<VehicleInstance, WheelRigCache>();
const lightRigCache = new WeakMap<VehicleInstance, LightRigCache>();
const steeringBaseCache = new WeakMap<THREE.Object3D, EulerSnapshot>();

// ---------------------------------------------------------------------------
// Module-level scratch objects (zero per-frame allocations)
// ---------------------------------------------------------------------------

const _bodyPos = new THREE.Vector3();
const _bodyQuat = new THREE.Quaternion();
const _linVel = new THREE.Vector3();
const _angVel = new THREE.Vector3();
const _forward = new THREE.Vector3();
const _back = new THREE.Vector3();
const _right = new THREE.Vector3();
const _up = new THREE.Vector3();
const _down = new THREE.Vector3();
const _rayDir = new THREE.Vector3();
const _worldDown = new THREE.Vector3(0, -1, 0);
const _rayOrigin = new THREE.Vector3();
const _relPt = new THREE.Vector3();
const _cross = new THREE.Vector3();
const _wheelVel = new THREE.Vector3();
const _wheelFwd = new THREE.Vector3();
const _wheelRight = new THREE.Vector3();
const _projFwd = new THREE.Vector3();
const _projRight = new THREE.Vector3();
const _steerQuat = new THREE.Quaternion();
const _forcePt = new THREE.Vector3();
const _impulse = new THREE.Vector3();
const _sparkPos = new THREE.Vector3();
const _sparkNormal = new THREE.Vector3();
const _smokePos = new THREE.Vector3();
const _exhaustPos = new THREE.Vector3();
const _probeDir = new THREE.Vector3();
const _hitPt = new THREE.Vector3();
const _tmpColor = new THREE.Color();
const _sirenRed = new THREE.Color(2.4, 0.14, 0.18);
const _sirenBlue = new THREE.Color(0.14, 0.65, 2.5);

// Separate plain vectors passed synchronously to Rapier WASM calls
const _rImp = { x: 0, y: 0, z: 0 };
const _rPt = { x: 0, y: 0, z: 0 };
const _rTorque = { x: 0, y: 0, z: 0 };

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function finiteOr(v: number, fallback: number): number {
  return Number.isFinite(v) ? v : fallback;
}

function getProfile(v: VehicleInstance): DriveProfile {
  return DRIVE_PROFILES[v.id] ?? DEFAULT_PROFILE;
}

function getGravityMag(ctx: VehiclePhysicsContext): number {
  const gy = ctx.physics.world?.gravity?.y;
  if (typeof gy === 'number' && Number.isFinite(gy) && Math.abs(gy) > 0.1) {
    return Math.abs(gy);
  }
  return Math.abs(WORLD.GRAVITY);
}

function getBodyMass(v: VehicleInstance): number {
  const bm = v.body ? v.body.mass() : NaN;
  if (Number.isFinite(bm) && bm > 1) return bm;
  return Math.max(10, v.spec.mass);
}

function computeStaticSag(v: VehicleInstance, mass: number, gravity: number, wheelCount: number): number {
  const suspRest = Math.max(0.15, v.spec.suspensionRest);
  const k = Math.max(100, v.spec.suspensionStiffness);
  const count = Math.max(1, wheelCount);
  const avgLoad = (mass * gravity) / count;
  return clamp(avgLoad / k, suspRest * 0.12, suspRest * 0.65);
}

function getSimWheelRig(v: VehicleInstance): WheelRigCache {
  const cached = wheelRigCache.get(v);
  if (cached && cached.sourceCount === v.wheels.length) {
    return cached;
  }

  const wheels: SimWheel[] = [];
  if (v.wheels.length > 0) {
    for (let i = 0; i < v.wheels.length; i++) {
      const rw = v.wheels[i];
      const isFront = rw.isFront || (!rw.isRear && rw.restLocalPos.z < 0);
      const isRear = rw.isRear || !isFront;
      const isLeft = rw.isLeft || rw.restLocalPos.x < 0;
      let parentScaleY = 1;
      if (rw.obj && rw.obj.parent && rw.obj.parent !== v.root) {
        const sy = Math.abs(rw.obj.parent.scale.y);
        if (Number.isFinite(sy) && sy > 0.01) parentScaleY = sy;
      }
      wheels.push({
        runtime: rw,
        restLocalPos: rw.restLocalPos.clone(),
        isFront,
        isRear,
        isLeft,
        steerAngle: finiteOr(rw.steerAngle, 0),
        spinAngle: finiteOr(rw.spinAngle, 0),
        compression: finiteOr(rw.compression, 0),
        visualCompression: finiteOr(rw.compression, 0),
        grounded: rw.grounded,
        contactPoint: rw.contactPoint.clone(),
        weightShare: 1 / v.wheels.length,
        suspForce: 0,
        hitNormal: new THREE.Vector3(0, 1, 0),
        latSlip: 0,
        initialObjY: rw.obj ? rw.obj.position.y : rw.restLocalPos.y,
        parentScaleY,
      });
    }
  } else {
    // Fallback for .glb vehicles with 0 named wheel pivots: 4 virtual corners
    const [hx, hy, hz] = v.spec.halfExtents;
    const wheelR = Math.max(0.14, v.spec.wheelRadius);
    const clearance = finiteOr(v.extra.groundClearance, Math.min(0.24, wheelR * 0.45));
    const wx = Math.max(0.25, hx * 0.84);
    const wz = Math.max(0.45, hz * 0.66);
    const wy = -hy - clearance + wheelR;
    const corners: [number, number, boolean, boolean][] = [
      [-wx, -wz, true, true],
      [wx, -wz, true, false],
      [-wx, wz, false, true],
      [wx, wz, false, false],
    ];
    for (let i = 0; i < corners.length; i++) {
      const [cx, cz, isFront, isLeft] = corners[i];
      wheels.push({
        runtime: null,
        restLocalPos: new THREE.Vector3(cx, wy, cz),
        isFront,
        isRear: !isFront,
        isLeft,
        steerAngle: 0,
        spinAngle: 0,
        compression: 0,
        visualCompression: 0,
        grounded: false,
        contactPoint: new THREE.Vector3(),
        weightShare: 0.25,
        suspForce: 0,
        hitNormal: new THREE.Vector3(0, 1, 0),
        latSlip: 0,
        initialObjY: wy,
        parentScaleY: 1,
      });
    }
  }

  // Solve longitudinal pitch balance so asymmetric/6-wheel vehicles (e.g. semi_truck) sit level at rest
  let frontCount = 0;
  let rearCount = 0;
  let frontZSum = 0;
  let rearZSum = 0;
  for (let i = 0; i < wheels.length; i++) {
    const w = wheels[i];
    if (w.isFront) {
      frontCount++;
      frontZSum += w.restLocalPos.z;
    } else {
      rearCount++;
      rearZSum += w.restLocalPos.z;
    }
  }
  if (frontCount > 0 && rearCount > 0) {
    const meanFrontZ = frontZSum / frontCount;
    const meanRearZ = rearZSum / rearCount;
    const wheelbase = meanRearZ - meanFrontZ;
    if (wheelbase > 0.2) {
      const frontTotal = clamp(meanRearZ / wheelbase, 0.28, 0.72);
      const rearTotal = 1 - frontTotal;
      for (let i = 0; i < wheels.length; i++) {
        const w = wheels[i];
        w.weightShare = w.isFront ? frontTotal / frontCount : rearTotal / rearCount;
      }
    }
  }

  // Pair left/right wheels on matching axles for anti-roll bars
  const pairs: [number, number][] = [];
  const used = new Uint8Array(wheels.length);
  for (let i = 0; i < wheels.length; i++) {
    if (used[i] || !wheels[i].isLeft) continue;
    let bestJ = -1;
    let bestDz = 0.55;
    for (let j = 0; j < wheels.length; j++) {
      if (i === j || used[j] || wheels[j].isLeft) continue;
      if (Math.abs(wheels[i].restLocalPos.x - wheels[j].restLocalPos.x) < 0.2) continue;
      const dz = Math.abs(wheels[i].restLocalPos.z - wheels[j].restLocalPos.z);
      if (dz < bestDz) {
        bestDz = dz;
        bestJ = j;
      }
    }
    if (bestJ >= 0) {
      used[i] = 1;
      used[bestJ] = 1;
      pairs.push([i, bestJ]);
    }
  }

  const rig: WheelRigCache = { sourceCount: v.wheels.length, wheels, pairs };
  wheelRigCache.set(v, rig);
  return rig;
}

function pollSirenToggle(v: VehicleInstance, input: VehicleControlInput | null): void {
  if (!v.spec.hasSiren) return;
  const pressed = Boolean(input && input.toggleSirenOrVtol);
  const wasHeld = v.extra._sirenBtnHeld === 1;
  if (pressed && !wasHeld) {
    v.sirenOn = !v.sirenOn;
  }
  v.extra._sirenBtnHeld = pressed ? 1 : 0;
}

function syncBodyFrame(v: VehicleInstance): void {
  const t = v.body.translation();
  const r = v.body.rotation();
  const lv = v.body.linvel();
  const av = v.body.angvel();
  _bodyPos.set(t.x, t.y, t.z);
  _bodyQuat.set(r.x, r.y, r.z, r.w).normalize();
  _linVel.set(lv.x, lv.y, lv.z);
  _angVel.set(av.x, av.y, av.z);

  // Unified local frame: forward = -Z, back = +Z, right = +X, up = +Y
  _forward.set(0, 0, -1).applyQuaternion(_bodyQuat);
  _back.copy(_forward).negate();
  _right.set(1, 0, 0).applyQuaternion(_bodyQuat);
  _up.set(0, 1, 0).applyQuaternion(_bodyQuat);
  _down.copy(_up).negate();
}

function pointVelocityInto(worldPt: THREE.Vector3, out: THREE.Vector3): void {
  _relPt.subVectors(worldPt, _bodyPos);
  _cross.crossVectors(_angVel, _relPt);
  out.addVectors(_linVel, _cross);
}

function cloneMaterialEntry(
  mesh: THREE.Mesh,
  mat: THREE.Material,
  dedupMap: Map<THREE.Material, THREE.Material> | null,
  alreadyPerVehicle: boolean
): { target: THREE.Material; entry: ClonedLightMat | null } {
  if (dedupMap) {
    const existing = dedupMap.get(mat);
    if (existing) {
      return { target: existing, entry: null };
    }
  }

  // Reuse per-vehicle materials already owned/cloned by VehicleManager (so removeVehicle disposes them);
  // otherwise clone once so SharedAssetCache is never mutated globally.
  const target = alreadyPerVehicle || mat.userData?._groundOwned === true ? mat : mat.clone();
  target.userData._groundOwned = true;
  if (dedupMap) {
    dedupMap.set(mat, target);
  }

  const anyMat = target as EmissiveCapableMaterial;
  // VehicleManager may pre-dim daytime headlights and stash the true full-brightness HDR color in userData.baseColor
  const storedBase =
    mat.userData?.baseColor instanceof THREE.Color
      ? mat.userData.baseColor
      : target.userData?.baseColor instanceof THREE.Color
        ? target.userData.baseColor
        : null;
  const baseColor = storedBase
    ? storedBase.clone()
    : anyMat.color instanceof THREE.Color
      ? anyMat.color.clone()
      : new THREE.Color(1, 1, 1);
  if (!target.userData.baseColor) {
    target.userData.baseColor = baseColor.clone();
  }

  const hasEmissive = anyMat.emissive instanceof THREE.Color;
  const baseEmissive = hasEmissive ? anyMat.emissive!.clone() : new THREE.Color(0, 0, 0);
  const rawEmissiveInt =
    hasEmissive && typeof anyMat.emissiveIntensity === 'number' && Number.isFinite(anyMat.emissiveIntensity)
      ? anyMat.emissiveIntensity
      : 1.0;
  // If VehicleManager pre-dimmed a GLB MeshStandardMaterial to 0.08 on daytime spawn, restore nominal full intensity
  const baseEmissiveIntensity = rawEmissiveInt < 0.2 ? 2.0 : rawEmissiveInt;

  return {
    target,
    entry: {
      mat: target,
      baseColor,
      hasEmissive,
      baseEmissive,
      baseEmissiveIntensity,
      initialVisible: mesh.visible,
      isFallbackSiren: Boolean(mesh.userData?.isFallbackSiren),
      mesh,
    },
  };
}

function collectAndCloneLightObjects(
  objects: THREE.Object3D[],
  shareWithinGroup: boolean
): ClonedLightMat[] {
  const entries: ClonedLightMat[] = [];
  const dedup = shareWithinGroup ? new Map<THREE.Material, THREE.Material>() : null;

  for (let i = 0; i < objects.length; i++) {
    const rootObj = objects[i];
    if (!rootObj) continue;
    rootObj.traverse((node) => {
      if (!(node as THREE.Mesh).isMesh) return;
      const mesh = node as THREE.Mesh;
      const isFallback = Boolean(mesh.userData?.isFallbackSiren);
      if (Array.isArray(mesh.material)) {
        const nextMats = mesh.material.slice();
        let changed = false;
        for (let m = 0; m < nextMats.length; m++) {
          const orig = nextMats[m];
          if (!orig) continue;
          const ownedByVm = orig.userData?.baseColor instanceof THREE.Color;
          const res = cloneMaterialEntry(mesh, orig, dedup, ownedByVm && shareWithinGroup);
          if (res.target !== orig) {
            nextMats[m] = res.target;
            changed = true;
          }
          if (res.entry) entries.push(res.entry);
        }
        if (changed) mesh.material = nextMats;
      } else if (mesh.material) {
        const ownedByVm =
          (isFallback && !shareWithinGroup) ||
          (mesh.material.userData?.baseColor instanceof THREE.Color && shareWithinGroup);
        const res = cloneMaterialEntry(mesh, mesh.material, dedup, ownedByVm);
        if (res.target !== mesh.material) {
          mesh.material = res.target;
        }
        if (res.entry) entries.push(res.entry);
      }
    });
  }
  return entries;
}

function getLightRigCache(v: VehicleInstance): LightRigCache {
  let cache = lightRigCache.get(v);
  if (!cache) {
    cache = {
      headlights: collectAndCloneLightObjects(v.pivots.headlights, true),
      taillights: collectAndCloneLightObjects(v.pivots.taillights, true),
      sirens: collectAndCloneLightObjects(v.sirenLights, false),
      sirenSourceCount: v.sirenLights.length,
      lastHeadMul: -1,
      lastTailMul: -1,
      wasSirenOn: !v.sirenOn,
    };
    lightRigCache.set(v, cache);
  } else if (cache.sirenSourceCount !== v.sirenLights.length) {
    cache.sirens = collectAndCloneLightObjects(v.sirenLights, false);
    cache.sirenSourceCount = v.sirenLights.length;
    cache.wasSirenOn = !v.sirenOn;
  }
  return cache;
}

function applyLightMultiplier(entry: ClonedLightMat, mul: number, overrideColor?: THREE.Color): void {
  const anyMat = entry.mat as EmissiveCapableMaterial;
  if (entry.hasEmissive && anyMat.emissive) {
    if (overrideColor) {
      anyMat.emissive.copy(overrideColor);
    } else if (entry.baseEmissive.r + entry.baseEmissive.g + entry.baseEmissive.b > 0.01) {
      anyMat.emissive.copy(entry.baseEmissive);
    } else {
      anyMat.emissive.copy(entry.baseColor);
    }
    anyMat.emissiveIntensity = mul <= 0.25 ? 0 : Math.max(0.8, entry.baseEmissiveIntensity) * mul;
  } else if (anyMat.color) {
    if (overrideColor) {
      anyMat.color.copy(overrideColor).multiplyScalar(mul);
    } else {
      anyMat.color.copy(entry.baseColor).multiplyScalar(mul);
    }
  }
}

function checkDestructibleKnockdown(
  v: VehicleInstance,
  dt: number,
  mass: number,
  ctx: VehiclePhysicsContext
): void {
  const minSpeed = mass >= 3500 ? 6.5 : 8.0;
  if (v.speedMs < minSpeed) return;

  const props = ctx.destructibles.props;
  if (props.length === 0) return;

  const [hx, hy, hz] = v.spec.halfExtents;
  const moveSign = v.forwardSpeedMs >= -1.0 ? 1 : -1;
  if (v.speedMs > 1.0) {
    _probeDir.copy(_linVel).multiplyScalar(1 / v.speedMs);
  } else {
    _probeDir.copy(_forward).multiplyScalar(moveSign);
  }

  // Look slightly ahead of the bumper so static prop colliders shatter right before blocking the chassis
  const lookAhead = clamp(v.speedMs * dt * 1.85, 0.45, 1.45);
  const vehReach = Math.hypot(hx, hz) + lookAhead;
  const fwdXZLen = Math.hypot(_forward.x, _forward.z);
  const fx = fwdXZLen > 1e-4 ? _forward.x / fwdXZLen : 0;
  const fz = fwdXZLen > 1e-4 ? _forward.z / fwdXZLen : -1;
  const segHalfLen = hz + lookAhead * 0.5;
  const segCenterOffset = moveSign * lookAhead * 0.5;
  const segCx = _bodyPos.x + fx * segCenterOffset;
  const segCz = _bodyPos.z + fz * segCenterOffset;
  const bumperX = segCx + fx * (moveSign * segHalfLen);
  const bumperZ = segCz + fz * (moveSign * segHalfLen);
  const hitRadius = hx + 0.36;
  const hitRadiusSq = hitRadius * hitRadius;

  let hitAny = false;
  for (let i = 0; i < props.length; i++) {
    const prop = props[i];
    if (prop.destroyed) continue;

    const pPos = prop.isCustom && !prop.dynamicBody ? prop.origin : prop.mesh.position;
    const pHe = prop.halfExtents;
    const maxPropR = Math.max(pHe.x, pHe.z);
    const coarse = vehReach + maxPropR + 0.5;
    const dx = pPos.x - segCx;
    const dz = pPos.z - segCz;
    if (dx * dx + dz * dz > coarse * coarse) continue;

    if (Math.abs(pPos.y - _bodyPos.y) > hy + pHe.y + 0.65) continue;

    const rotY = prop.mesh.rotation.y;
    const cosY = Math.cos(-rotY);
    const sinY = Math.sin(-rotY);

    // Test both leading bumper point (handles diagonal hits on wide 9m gates) and closest centerline point
    let rdx = bumperX - pPos.x;
    let rdz = bumperZ - pPos.z;
    let lx = rdx * cosY + rdz * sinY;
    let lz = -rdx * sinY + rdz * cosY;
    let ox = lx - clamp(lx, -pHe.x, pHe.x);
    let oz = lz - clamp(lz, -pHe.z, pHe.z);
    let hxWorld = bumperX;
    let hzWorld = bumperZ;

    if (ox * ox + oz * oz > hitRadiusSq) {
      const proj = clamp(dx * fx + dz * fz, -segHalfLen, segHalfLen);
      const vx = segCx + fx * proj;
      const vz = segCz + fz * proj;
      rdx = vx - pPos.x;
      rdz = vz - pPos.z;
      lx = rdx * cosY + rdz * sinY;
      lz = -rdx * sinY + rdz * cosY;
      ox = lx - clamp(lx, -pHe.x, pHe.x);
      oz = lz - clamp(lz, -pHe.z, pHe.z);
      if (ox * ox + oz * oz > hitRadiusSq) continue;
      hxWorld = vx;
      hzWorld = vz;
    }

    _hitPt.set(hxWorld, _bodyPos.y - hy * 0.15, hzWorld);
    const massFactor = clamp(mass / 1200, 0.55, 4.0);
    const damageAmt = Math.max(48, v.speedMs * 9.0 * massFactor);
    const impulseMag = clamp(v.speedMs * Math.sqrt(mass) * 1.45, 420, 2800);
    if (ctx.destructibles.damageProp(prop, damageAmt, _hitPt, _probeDir, impulseMag)) {
      hitAny = true;
    }
  }

  if (hitAny && v.extra._isDriven === 1) {
    ctx.onCameraShake(clamp(0.06 + (v.speedMs / 60) * 0.12, 0.06, 0.18));
  }
}

// ---------------------------------------------------------------------------
// Public API (EXACTLY 2 exports)
// ---------------------------------------------------------------------------

export function stepGroundVehicle(
  v: VehicleInstance,
  rawDt: number,
  input: VehicleControlInput | null,
  ctx: VehiclePhysicsContext
): void {
  const dt = clamp(finiteOr(rawDt, 0), 0, MAX_DT);
  if (dt <= MIN_DT) return;

  const body = v.body;
  if (!body || !body.isDynamic()) return;

  const spec = v.spec;
  const profile = getProfile(v);
  const mass = getBodyMass(v);
  const gravity = getGravityMag(ctx);
  const [hxRaw, hyRaw, hzRaw] = spec.halfExtents;
  const hx = Math.max(0.2, hxRaw);
  const hy = Math.max(0.2, hyRaw);
  const hz = Math.max(0.4, hzRaw);
  const wheelRadius = Math.max(0.12, spec.wheelRadius);
  const suspRest = Math.max(0.15, spec.suspensionRest);
  const maxSpeedMs = Math.max(10, spec.maxSpeedKmh / 3.6);
  const maxRevMs = Math.min(18, maxSpeedMs * 0.28);
  const maxSteer = Math.max(0.1, spec.maxSteer);
  const maxHealth = Math.max(1, spec.maxHealth);

  const isDriven = input !== null;
  v.extra._isDriven = isDriven ? 1 : 0;

  pollSirenToggle(v, input);

  const throttle = isDriven ? clamp(finiteOr(input.throttle, 0), -1, 1) : 0;
  const steerInput = isDriven ? clamp(finiteOr(input.steer, 0), -1, 1) : 0;
  const handbrake = isDriven && Boolean(input.handbrake);
  const wantsBoost = isDriven && Boolean(input.boost);
  const hasActiveControl =
    isDriven && (Math.abs(throttle) > 0.02 || Math.abs(steerInput) > 0.02 || handbrake || wantsBoost);

  if (hasActiveControl && body.isSleeping()) {
    body.wakeUp();
  }

  syncBodyFrame(v);

  const prevForwardMs = finiteOr(v.extra._prevFwdMs, _linVel.dot(_forward));
  v.speedMs = finiteOr(_linVel.length(), 0);
  v.speedKmh = v.speedMs * 3.6;
  v.forwardSpeedMs = finiteOr(_linVel.dot(_forward), 0);
  v.extra._prevFwdMs = v.forwardSpeedMs;

  if (v.isDestroyed) {
    v.isDrifting = false;
    v.isAbs = false;
    v.isBoosting = false;
    v.isBraking = false;
    v.sirenOn = false;
    v.rpm = 0;
    v.gear = 'N';
    v.extra.skidIntensity = 0;
    if (v.collider && v.extra._wreckFriction !== 1) {
      v.collider.setFriction(0.85);
      v.extra._wreckFriction = 1;
    }
    return;
  }

  if (v.extra._gInit !== 1) {
    v.prevSpeedMs = v.speedMs;
    v.extra._gInit = 1;
    v.extra._crashCd = 0;
  }

  // Cooldown for crash sparks/damage
  const crashCd = Math.max(0, finiteOr(v.extra._crashCd, 0) - dt);
  v.extra._crashCd = crashCd;

  // High-speed crash detection (sharp speed drop > 11 m/s)
  const speedDrop = v.prevSpeedMs - v.speedMs;
  if (speedDrop > 11.0 && crashCd <= 0) {
    const intensity = clamp((speedDrop - 11.0) / 28.0, 0.25, 1.0);
    v.extra._crashCd = 0.35;

    const hitSign = prevForwardMs >= -0.5 ? 1 : -1;
    _sparkPos
      .copy(_bodyPos)
      .addScaledVector(_forward, hitSign * hz * 0.96)
      .addScaledVector(_up, -hy * 0.15);
    _sparkNormal.copy(_forward).multiplyScalar(-hitSign).addScaledVector(_up, 0.35).normalize();

    const pScale = clamp(finiteOr(ctx.particleScale, 0.7), 0.15, 1.0);
    const sparkCount = Math.max(4, Math.round((8 + intensity * 14) * pScale));
    ctx.vfx.spawnSparks(_sparkPos, _sparkNormal, sparkCount, 0xffcf70);
    ctx.audio.playCrash(intensity);

    if (isDriven) {
      ctx.onCameraShake(clamp(0.18 + intensity * 0.52, 0.18, 0.75));
    }

    const invuln = isDriven && ctx.godMode.enabled && ctx.godMode.vehicleInvulnerability;
    if (!invuln) {
      v.damageLevel = clamp(finiteOr(v.damageLevel, 0) + 0.08 + intensity * 0.22, 0, 1);
      const dmg = maxHealth * (0.04 + intensity * 0.16);
      v.health = clamp(finiteOr(v.health, maxHealth) - dmg, 0, maxHealth);
    }
  }
  v.prevSpeedMs = v.speedMs;

  // If parked and fast asleep, skip heavy raycasts
  if (!isDriven && body.isSleeping() && v.speedMs < 0.05) {
    v.isDrifting = false;
    v.isAbs = false;
    v.isBoosting = false;
    v.isBraking = false;
    v.extra.skidIntensity = 0;
    v.gear = 'N';
    v.rpm = 0;
    return;
  }

  // Smooth speed-sensitive steering angle
  const speedRatio = clamp(Math.abs(v.forwardSpeedMs) / maxSpeedMs, 0, 1.3);
  const speedSteerFactor = spec.isMotorcycle
    ? lerp(1.0, 0.28, Math.pow(speedRatio, 0.8))
    : lerp(1.0, 0.34, Math.pow(speedRatio, 0.78));
  const driftSteerBonus = v.isDrifting ? 1.18 : 1.0;
  const targetSteer = steerInput * maxSteer * speedSteerFactor * driftSteerBonus;
  let curSteer = finiteOr(v.extra._steerAngle, 0);
  const steerRate =
    Math.abs(targetSteer) < Math.abs(curSteer) || targetSteer * curSteer < 0 ? 11.5 : 8.5;
  curSteer += (targetSteer - curSteer) * (1 - Math.exp(-steerRate * dt));
  v.extra._steerAngle = curSteer;

  // Nitro boost state (before tire force so effectiveMaxMs includes boost)
  const infiniteNitro = ctx.godMode.enabled && ctx.godMode.infiniteStamina;
  const currentNitro = clamp(finiteOr(v.nitro, 1), 0, 1);
  if (wantsBoost && throttle >= -0.05 && (infiniteNitro || currentNitro > 0.02)) {
    v.isBoosting = true;
    v.nitro = infiniteNitro ? 1.0 : Math.max(0, currentNitro - dt * 0.24);
  } else {
    v.isBoosting = false;
    const regenRate = infiniteNitro ? 1.0 : v.isDrifting ? 0.14 : 0.075;
    v.nitro = Math.min(1.0, currentNitro + dt * regenRate);
  }

  // -------------------------------------------------------------------------
  // 1. Raycast / wheel suspension
  // -------------------------------------------------------------------------
  const rig = getSimWheelRig(v);
  const wheels = rig.wheels;
  const wheelCount = wheels.length;
  const staticSag = computeStaticSag(v, mass, gravity, wheelCount);
  const baseK = Math.max(100, spec.suspensionStiffness);
  const baseC = Math.max(10, spec.suspensionDamping);
  const minOriginY = -hy + 0.12;
  const ownHandle = v.collider ? v.collider.handle : -1;

  let groundedCount = 0;
  let groundedFrontCount = 0;
  let groundedRearCount = 0;

  if (spec.isMotorcycle && _up.y > 0.35) {
    // Keep leaning superbike tires in contact with flat asphalt at deep lean angles
    _rayDir.copy(_down).lerp(_worldDown, 0.45).normalize();
  } else {
    _rayDir.copy(_down);
  }

  for (let i = 0; i < wheelCount; i++) {
    const w = wheels[i];
    w.steerAngle = w.isFront ? curSteer : 0;
    w.suspForce = 0;
    w.latSlip = 0;

    // Anchor strut top so static equilibrium (compression === staticSag) sits at exact design wheel height
    const mountY = w.restLocalPos.y + (suspRest - staticSag);
    const extraLift = mountY < minOriginY ? minOriginY - mountY : 0;
    const rayOriginLocalY = mountY + extraLift;
    const maxRayDist = extraLift + suspRest + wheelRadius;

    _rayOrigin
      .set(w.restLocalPos.x, rayOriginLocalY, w.restLocalPos.z)
      .applyQuaternion(_bodyQuat)
      .add(_bodyPos);

    const hit = ctx.physics.castRay(_rayOrigin, _rayDir, maxRayDist, body, WHEEL_RAY_GROUPS, true);

    if (hit && hit.colliderHandle !== ownHandle) {
      if (hit.normal.lengthSq() > 1e-4) {
        w.hitNormal.copy(hit.normal).normalize();
      } else {
        w.hitNormal.copy(_up);
      }

      // Ignore near-vertical wall scrapes
      if (w.hitNormal.dot(_up) > 0.25) {
        const springLen = clamp(hit.distance - extraLift - wheelRadius, 0, suspRest);
        const compression = clamp(suspRest - springLen, 0, suspRest);
        w.compression = compression;
        w.grounded = true;
        w.contactPoint.copy(hit.point);

        groundedCount++;
        if (w.isFront) groundedFrontCount++;
        if (w.isRear) groundedRearCount++;

        const shareScale = clamp(w.weightShare * wheelCount, 0.55, 1.55);
        const wheelStaticLoad = mass * gravity * w.weightShare;
        const wheelK = baseK * shareScale;
        const wheelC = baseC * shareScale;

        // Point-velocity damping eliminates spikes when crossing curbs or landing
        pointVelocityInto(w.contactPoint, _wheelVel);
        const compVel = clamp(-_wheelVel.dot(_up), -14, 14);
        const springF = wheelK * compression;
        const dampF = clamp(wheelC * compVel, -wheelStaticLoad * 2.8, wheelStaticLoad * 3.0);
        const maxWheelF = wheelStaticLoad * 4.2;
        const totalF = clamp(springF + dampF, 0, maxWheelF);
        w.suspForce = totalF;

        if (totalF > 0.01) {
          // Blend slightly toward contact normal for smooth slope climbing
          _impulse.copy(_up).lerp(w.hitNormal, 0.35).normalize().multiplyScalar(totalF * dt);
          _rImp.x = _impulse.x;
          _rImp.y = _impulse.y;
          _rImp.z = _impulse.z;
          _rPt.x = w.contactPoint.x;
          _rPt.y = w.contactPoint.y;
          _rPt.z = w.contactPoint.z;
          body.applyImpulseAtPoint(_rImp, _rPt, hasActiveControl);
        }
      } else {
        w.grounded = false;
        w.compression = Math.max(0, w.compression - dt * 2.8);
      }
    } else {
      w.grounded = false;
      w.compression = Math.max(0, w.compression - dt * 2.8);
    }
  }

  // Anti-roll bar impulses between paired left/right wheels (keeps tall trucks/buses/cable cars upright)
  if (!spec.isMotorcycle && profile.antiRoll > 0 && groundedCount >= 2) {
    const pairs = rig.pairs;
    const antiRollStiff = baseK * profile.antiRoll * 0.55;
    for (let i = 0; i < pairs.length; i++) {
      const wL = wheels[pairs[i][0]];
      const wR = wheels[pairs[i][1]];
      if (!wL.grounded && !wR.grounded) continue;
      const diff = wL.compression - wR.compression;
      const maxArF = mass * gravity * 0.65;
      const arF = clamp(diff * antiRollStiff, -maxArF, maxArF);
      const arImp = arF * dt;
      if (wL.grounded) {
        _rImp.x = _up.x * arImp;
        _rImp.y = _up.y * arImp;
        _rImp.z = _up.z * arImp;
        _rPt.x = wL.contactPoint.x;
        _rPt.y = wL.contactPoint.y;
        _rPt.z = wL.contactPoint.z;
        body.applyImpulseAtPoint(_rImp, _rPt, hasActiveControl);
      }
      if (wR.grounded) {
        _rImp.x = -_up.x * arImp;
        _rImp.y = -_up.y * arImp;
        _rImp.z = -_up.z * arImp;
        _rPt.x = wR.contactPoint.x;
        _rPt.y = wR.contactPoint.y;
        _rPt.z = wR.contactPoint.z;
        body.applyImpulseAtPoint(_rImp, _rPt, hasActiveControl);
      }
    }
  }

  // -------------------------------------------------------------------------
  // 2. Drive, ABS braking, lateral grip & handbrake drifting
  // -------------------------------------------------------------------------
  let driveInput = 0;
  let brakeInput = 0;
  if (v.forwardSpeedMs > 1.2 && throttle < -0.05) {
    brakeInput = -throttle;
  } else if (v.forwardSpeedMs < -1.2 && throttle > 0.05) {
    brakeInput = throttle;
  } else {
    driveInput = throttle;
  }
  v.isBraking = brakeInput > 0.05 || handbrake;

  // ABS pulse modulation when braking hard at speed > 3 m/s
  let absPulse = 1.0;
  if (brakeInput > 0.35 && Math.abs(v.forwardSpeedMs) > 3.0 && groundedCount > 0 && !handbrake) {
    v.isAbs = true;
    const phase = (finiteOr(v.extra._absPhase, 0) + dt * 16.0 * TWO_PI) % TWO_PI;
    v.extra._absPhase = phase;
    absPulse = 0.72 + 0.28 * Math.sin(phase);
  } else {
    v.isAbs = false;
  }

  // Smooth drift-grip recovery so releasing Space eases gracefully out of a powerslide
  let driftBlend = finiteOr(v.extra._driftBlend, 0);
  if (handbrake) {
    driftBlend += (1 - driftBlend) * (1 - Math.exp(-16 * dt));
  } else if (v.isDrifting && Math.abs(throttle) > 0.25) {
    driftBlend += (0.55 - driftBlend) * (1 - Math.exp(-4.5 * dt));
  } else {
    driftBlend += (0 - driftBlend) * (1 - Math.exp(-5.0 * dt));
  }
  v.extra._driftBlend = driftBlend;

  const effectiveMaxMs = v.isBoosting ? maxSpeedMs * 1.26 : maxSpeedMs;
  const torqueCurve = lerp(profile.torqueBoost * 1.15, profile.torqueBoost * 0.68, clamp(speedRatio, 0, 1));
  // Roll-center lever arm: keeps juicy squat/dive/roll while stopping tall vehicles from flipping
  const maxMomentArm = spec.isMotorcycle ? clamp(hy * 0.2, 0.06, 0.14) : clamp(hy * 0.42, 0.16, 0.44);

  // Keep vehicle coasting gently after a high-speed player bailout instead of freezing immediately
  let coastTimer = finiteOr(v.extra._coastTimer, 0);
  const isCoastingBailout = !isDriven && coastTimer > 0;
  if (coastTimer > 0) {
    coastTimer = Math.max(0, coastTimer - dt);
    v.extra._coastTimer = coastTimer;
  }
  if (isDriven && coastTimer > 0) {
    v.extra._coastTimer = 0;
  }

  let maxRearSlip = 0;
  let maxAllSlip = 0;

  if (groundedCount > 0) {
    // Normalize drive bias across currently grounded axles
    let activeFrontBias = groundedFrontCount > 0 ? profile.frontBias : 0;
    let activeRearBias = groundedRearCount > 0 ? profile.rearBias : 0;
    const biasSum = activeFrontBias + activeRearBias;
    if (biasSum > 1e-4) {
      activeFrontBias /= biasSum;
      activeRearBias /= biasSum;
    } else if (groundedFrontCount > 0) {
      activeFrontBias = 1;
    } else {
      activeRearBias = 1;
    }

    for (let i = 0; i < wheelCount; i++) {
      const w = wheels[i];
      if (!w.grounded) continue;

      // Steered wheel basis vectors projected onto ground contact plane
      _steerQuat.setFromAxisAngle(_up, w.steerAngle);
      _wheelFwd.copy(_forward).applyQuaternion(_steerQuat);
      _wheelRight.copy(_right).applyQuaternion(_steerQuat);

      _projFwd.copy(_wheelFwd).addScaledVector(w.hitNormal, -_wheelFwd.dot(w.hitNormal));
      if (_projFwd.lengthSq() > 1e-4) _projFwd.normalize();
      else _projFwd.copy(_wheelFwd);

      _projRight.copy(_wheelRight).addScaledVector(w.hitNormal, -_wheelRight.dot(w.hitNormal));
      if (_projRight.lengthSq() > 1e-4) _projRight.normalize();
      else _projRight.copy(_wheelRight);

      // Force application point at tuned roll/pitch center above contact patch
      _relPt.subVectors(w.contactPoint, _bodyPos);
      const distBelow = -_relPt.dot(_up);
      const lift = distBelow > maxMomentArm ? distBelow - maxMomentArm : 0;
      _forcePt.copy(w.contactPoint).addScaledVector(_up, lift);

      pointVelocityInto(w.contactPoint, _wheelVel);
      const longVel = _wheelVel.dot(_projFwd);
      const latVel = _wheelVel.dot(_projRight);
      const absLat = Math.abs(latVel);
      w.latSlip = absLat;
      if (absLat > maxAllSlip) maxAllSlip = absLat;
      if (w.isRear && absLat > maxRearSlip) maxRearSlip = absLat;

      const wheelMass = mass / groundedCount;
      const wheelStaticLoad = mass * gravity * w.weightShare;
      const loadFactor = clamp(w.suspForce / Math.max(1, wheelStaticLoad), 0.35, 1.85);

      // --- Lateral friction ---
      let grip = spec.lateralGrip;
      let frictionCapMult = 1.38;
      if (w.isRear && driftBlend > 0.01) {
        grip = lerp(spec.lateralGrip, spec.driftGrip, driftBlend);
        frictionCapMult = lerp(1.38, 0.5, driftBlend);
      } else if (w.isFront && v.isAbs) {
        // ABS preserves crisp front steering authority under heavy braking
        grip *= 1.12;
      }

      const gripDt = Math.min(0.82, grip * loadFactor * dt);
      let latImpulse = -latVel * wheelMass * gripDt;
      const maxLatImpulse = wheelStaticLoad * frictionCapMult * dt;
      latImpulse = clamp(latImpulse, -maxLatImpulse, maxLatImpulse);

      // --- Longitudinal drive / braking / handbrake / rolling hold ---
      let longForce = 0;

      if (handbrake && w.isRear) {
        const hbForce = (spec.brakeForce * 0.44) / Math.max(1, groundedRearCount);
        const stopForce = (-longVel * wheelMass) / dt;
        longForce = clamp(stopForce * 0.65, -hbForce, hbForce);
      } else if (brakeInput > 0.01) {
        const brakeBias = w.isFront ? 0.58 / Math.max(1, groundedFrontCount) : 0.42 / Math.max(1, groundedRearCount);
        const bMag = spec.brakeForce * brakeBias * brakeInput * absPulse;
        const stopForce = (-longVel * wheelMass) / dt;
        longForce = clamp(stopForce, -bMag, bMag);
      } else if (Math.abs(driveInput) > 0.01) {
        const axleShare =
          w.isFront
            ? activeFrontBias / Math.max(1, groundedFrontCount)
            : activeRearBias / Math.max(1, groundedRearCount);
        if (driveInput > 0) {
          const capFactor =
            v.forwardSpeedMs >= effectiveMaxMs
              ? 0
              : clamp(1 - Math.pow(Math.max(0, v.forwardSpeedMs) / effectiveMaxMs, 4), 0.12, 1);
          longForce = spec.engineForce * axleShare * driveInput * torqueCurve * capFactor;
          // Uphill grade assist (strongest on SF cable car and heavy trucks)
          if (_projFwd.y > 0.04) {
            longForce += wheelStaticLoad * _projFwd.y * profile.hillAssist * driveInput * 1.4;
          }
        } else {
          const revCapFactor =
            v.forwardSpeedMs <= -maxRevMs
              ? 0
              : clamp(1 - Math.pow(Math.max(0, -v.forwardSpeedMs) / maxRevMs, 3), 0.15, 1);
          longForce = spec.engineForce * 0.52 * axleShare * driveInput * revCapFactor;
        }
      } else {
        // Coasting rolling resistance + strong parked hill-hold so idle cars don't roll down SF hills
        const holdRate = isCoastingBailout ? 0.42 : !isDriven ? 9.5 : Math.abs(longVel) < 0.7 ? 7.5 : 0.55;
        const holdDt = Math.min(0.85, holdRate * dt);
        longForce = (-longVel * wheelMass * holdDt) / dt;
      }

      const longImpulse = longForce * dt;
      _impulse
        .copy(_projRight)
        .multiplyScalar(latImpulse)
        .addScaledVector(_projFwd, longImpulse);

      if (_impulse.lengthSq() > 1e-8) {
        _rImp.x = _impulse.x;
        _rImp.y = _impulse.y;
        _rImp.z = _impulse.z;
        _rPt.x = _forcePt.x;
        _rPt.y = _forcePt.y;
        _rPt.z = _forcePt.z;
        body.applyImpulseAtPoint(_rImp, _rPt, hasActiveControl);
      }
    }

    // Subtle steering yaw damping & counter-steer drift assist
    const bodyLatVel = _linVel.dot(_right);
    const yawRate = _angVel.dot(_up);
    const yawInertia = (mass * (hx * hx + hz * hz)) / 3;
    let yawAccel = 0;

    if (handbrake && Math.abs(v.forwardSpeedMs) > 5.0 && !spec.isMotorcycle) {
      const dirSign = v.forwardSpeedMs >= 0 ? 1 : -1;
      // Kick tail out when turning in; damp spinout when counter-steering
      if (Math.abs(steerInput) > 0.05) {
        yawAccel += steerInput * dirSign * 2.4;
      }
      yawAccel -= yawRate * 1.65;
    } else if (v.isAbs) {
      // Prevent spinouts during ABS braking
      yawAccel -= yawRate * 3.8;
    } else if (v.isDrifting && !spec.isMotorcycle) {
      // Smooth controllable drift angle stabilization
      const counterSteering = steerInput * bodyLatVel < -0.25;
      yawAccel -= yawRate * (counterSteering ? 2.4 : 1.15);
    } else if (spec.isMotorcycle && groundedFrontCount > 0 && Math.abs(v.forwardSpeedMs) > 1.0) {
      // Crisp counter-balanced bike turn-in
      const dirSign = v.forwardSpeedMs >= 0 ? 1 : -1;
      const turnGain = clamp(Math.abs(v.forwardSpeedMs) / 14, 0.25, 1.0);
      yawAccel += (curSteer / maxSteer) * dirSign * turnGain * 2.6 - yawRate * 1.8;
    } else if (!isDriven && Math.abs(yawRate) > 0.01) {
      yawAccel -= yawRate * 5.0;
    }

    // Also add slight low-speed turn assist for very long vehicles (bus/semi/fire truck/cable car)
    if (!spec.isMotorcycle && hz > 3.2 && groundedFrontCount > 0 && Math.abs(v.forwardSpeedMs) > 1.0 && !handbrake) {
      const dirSign = v.forwardSpeedMs >= 0 ? 1 : -1;
      yawAccel += (curSteer / maxSteer) * dirSign * clamp(Math.abs(v.forwardSpeedMs) / 16, 0.2, 0.85) * 1.05;
    }

    if (Math.abs(yawAccel) > 1e-4) {
      const tImp = clamp(yawAccel, -8, 8) * yawInertia * dt;
      _rTorque.x = _up.x * tImp;
      _rTorque.y = _up.y * tImp;
      _rTorque.z = _up.z * tImp;
      body.applyTorqueImpulse(_rTorque, hasActiveControl);
    }

    // Aerodynamic downforce & gentle overspeed drag
    const downforceMag = mass * profile.downforce * speedRatio * speedRatio * 9.5;
    const overSpeed = Math.abs(v.forwardSpeedMs) - effectiveMaxMs;
    const dragMag = overSpeed > 0 ? overSpeed * mass * 2.8 : 0;
    if (downforceMag > 1 || dragMag > 1) {
      const fwdSign = v.forwardSpeedMs >= 0 ? 1 : -1;
      _rImp.x = (-_up.x * downforceMag - _forward.x * fwdSign * dragMag) * dt;
      _rImp.y = (-_up.y * downforceMag - _forward.y * fwdSign * dragMag) * dt;
      _rImp.z = (-_up.z * downforceMag - _forward.z * fwdSign * dragMag) * dt;
      body.applyImpulse(_rImp, false);
    }

    // Update drifting state with hysteresis
    const bodyLatSpeed = Math.abs(bodyLatVel);
    if (v.isDrifting) {
      v.isDrifting =
        !profile.isElectric &&
        groundedRearCount > 0 &&
        v.speedMs > 4.5 &&
        (maxRearSlip > 2.2 || bodyLatSpeed > 2.8 || (handbrake && v.speedMs > 5.5));
    } else {
      v.isDrifting =
        !profile.isElectric &&
        groundedRearCount > 0 &&
        v.speedMs > 6.5 &&
        (maxRearSlip > (handbrake ? 2.4 : 4.6) || (handbrake && Math.abs(steerInput) > 0.15 && v.speedMs > 9.0));
    }
  } else {
    v.isDrifting = false;
    // Gentle airborne angular stabilization so SF hill jumps feel cinematic
    const airDamp = 1.15;
    const ix = (mass * (hy * hy + hz * hz)) / 3;
    const iy = (mass * (hx * hx + hz * hz)) / 3;
    const iz = (mass * (hx * hx + hy * hy)) / 3;
    _rTorque.x = -_angVel.x * ix * airDamp * dt * 0.25;
    _rTorque.y = -_angVel.y * iy * airDamp * dt * 0.25;
    _rTorque.z = -_angVel.z * iz * airDamp * dt * 0.25;
    body.applyTorqueImpulse(_rTorque, false);
  }

  // Skid intensity bag (0..1) for audio integration
  const rawSkid = v.isDrifting
    ? clamp(maxRearSlip / 9.0, 0.35, 1.0)
    : v.isAbs
      ? clamp(v.speedMs / 28.0, 0.25, 0.78)
      : handbrake && v.speedMs > 4.0 && groundedRearCount > 0
        ? 0.55
        : clamp((maxAllSlip - 5.2) / 8.0, 0, 0.5);
  v.extra.skidIntensity = profile.isElectric ? 0 : rawSkid;

  // -------------------------------------------------------------------------
  // 3. Nitro boost impulse
  // -------------------------------------------------------------------------
  if (v.isBoosting) {
    const airScale = groundedCount > 0 ? 1.0 : 0.35;
    const capBoost = v.forwardSpeedMs < effectiveMaxMs * 1.06 ? 1.0 : 0.15;
    const boostImp = spec.nitroForce * airScale * capBoost * dt;
    _rImp.x = _forward.x * boostImp;
    _rImp.y = _forward.y * boostImp;
    _rImp.z = _forward.z * boostImp;
    // Apply slightly below CoM for dramatic acceleration squat
    const squatArm = Math.min(0.26, hy * 0.28);
    _rPt.x = _bodyPos.x - _up.x * squatArm;
    _rPt.y = _bodyPos.y - _up.y * squatArm;
    _rPt.z = _bodyPos.z - _up.z * squatArm;
    body.applyImpulseAtPoint(_rImp, _rPt, true);
  }

  // -------------------------------------------------------------------------
  // 4. Motorcycle gyro stabilization & tall-vehicle anti-flip / self-righting
  // -------------------------------------------------------------------------
  const rollInertia = (mass * (hx * hx + hy * hy)) / 3;
  if (spec.isMotorcycle) {
    // Positive rotation around +Z (back) tilts +Y (up) toward -X (left), making right.y > 0
    const currentRollLeft = Math.atan2(_right.y, _up.y);
    const speedLeanFactor = clamp(Math.abs(v.forwardSpeedMs) / 26.0, 0, 1);
    const leanSign = v.forwardSpeedMs >= -0.5 ? 1 : -1;
    const targetRollLeft =
      isDriven && groundedCount > 0
        ? clamp(leanSign * (curSteer / maxSteer) * speedLeanFactor * 0.56, -0.6, 0.6)
        : 0;
    const rollRate = _angVel.dot(_back);
    const kp = 88.0;
    const kd = 16.5;
    const rollAccel = clamp((targetRollLeft - currentRollLeft) * kp - rollRate * kd, -65, 65);
    const rollImp = rollAccel * rollInertia * dt;
    _rTorque.x = _back.x * rollImp;
    _rTorque.y = _back.y * rollImp;
    _rTorque.z = _back.z * rollImp;
    body.applyTorqueImpulse(_rTorque, hasActiveControl);

    // Mild pitch stabilization to prevent accidental backflips/endos
    const pitchInertia = (mass * (hy * hy + hz * hz)) / 3;
    const pitchRate = _angVel.dot(_right);
    const pitchAngle = Math.asin(clamp(_forward.y, -1, 1));
    const pitchCorr = clamp(-pitchAngle * 14.0 - pitchRate * 5.2, -22, 22) * pitchInertia * dt;
    if (groundedCount < 2 || Math.abs(pitchAngle) > 0.32) {
      _rTorque.x = _right.x * pitchCorr;
      _rTorque.y = _right.y * pitchCorr;
      _rTorque.z = _right.z * pitchCorr;
      body.applyTorqueImpulse(_rTorque, hasActiveControl);
    }
  } else if (groundedCount > 0 && hy >= 0.72 && _up.y > 0.25 && _up.y < 0.86) {
    // Soft upright safety net for tall trucks, buses, vans, and cable cars
    const rollLeft = Math.atan2(_right.y, _up.y);
    const rollRate = _angVel.dot(_back);
    const corr = clamp(-rollLeft * 22.0 - rollRate * 4.5, -18, 18) * rollInertia * dt;
    _rTorque.x = _back.x * corr;
    _rTorque.y = _back.y * corr;
    _rTorque.z = _back.z * corr;
    body.applyTorqueImpulse(_rTorque, false);
  } else if (isDriven && _up.y < 0.15 && v.speedMs < 4.0 && (Math.abs(steerInput) > 0.15 || Math.abs(throttle) > 0.2)) {
    // GTA-style self-righting rock when player flips upside down
    const rollDir = steerInput !== 0 ? Math.sign(steerInput) : _right.y >= 0 ? -1 : 1;
    const rollImp = rollDir * 7.5 * rollInertia * dt;
    _rTorque.x = _back.x * rollImp;
    _rTorque.y = _back.y * rollImp;
    _rTorque.z = _back.z * rollImp;
    body.applyTorqueImpulse(_rTorque, true);
  }

  // -------------------------------------------------------------------------
  // 5. Update wheel spin angles & mirror back to WheelRuntime
  // -------------------------------------------------------------------------
  const spinSign = v.extra.meshFlipped === 1 ? 1 : -1;
  for (let i = 0; i < wheelCount; i++) {
    const w = wheels[i];
    let spinSpeed = v.forwardSpeedMs;
    if (handbrake && w.isRear) {
      spinSpeed = 0;
    } else if (v.isAbs) {
      spinSpeed *= 0.45 + 0.45 * absPulse;
    } else if (w.grounded && driveInput > 0.75 && v.speedMs < 6.0 && (w.isRear ? profile.rearBias > 0.3 : profile.frontBias > 0.3)) {
      spinSpeed += 7.5;
    }
    w.spinAngle = (w.spinAngle + spinSign * (spinSpeed / wheelRadius) * dt) % TWO_PI;

    if (w.runtime) {
      w.runtime.steerAngle = w.steerAngle;
      w.runtime.spinAngle = w.spinAngle;
      w.runtime.compression = w.compression;
      w.runtime.grounded = w.grounded;
      w.runtime.contactPoint.copy(w.contactPoint);
    }
  }

  // -------------------------------------------------------------------------
  // 6. Realistic gear ('R', 'N', '1'..'6') & RPM (0..1)
  // -------------------------------------------------------------------------
  const fwd = v.forwardSpeedMs;
  let targetRpm = 0.14;
  if (fwd < -0.6 || (fwd < 0.25 && throttle < -0.1)) {
    v.gear = 'R';
    targetRpm = clamp(0.18 + (Math.abs(fwd) / maxRevMs) * 0.78, 0.14, 0.98);
  } else if (Math.abs(fwd) < 0.35 && Math.abs(throttle) < 0.08) {
    v.gear = 'N';
    targetRpm = isDriven ? 0.15 : 0.0;
  } else if (profile.isElectric) {
    v.gear = '1';
    targetRpm = clamp(0.12 + (Math.max(0, fwd) / maxSpeedMs) * 0.88, 0.12, 1.0);
  } else {
    const norm = Math.max(0, fwd) / maxSpeedMs;
    let gIdx = 0;
    for (let g = 0; g < 6; g++) {
      if (norm >= GEAR_THRESHOLDS[g]) gIdx = g;
    }
    v.gear = String(gIdx + 1);
    const lo = GEAR_THRESHOLDS[gIdx];
    const hi = GEAR_THRESHOLDS[gIdx + 1];
    const bandFrac = clamp((norm - lo) / Math.max(0.05, hi - lo), 0, 1);
    targetRpm = clamp(
      (gIdx === 0 ? 0.18 : 0.34) + bandFrac * (gIdx === 0 ? 0.78 : 0.64) + (v.isBoosting ? 0.08 : 0),
      0.14,
      1.0
    );
  }
  const curRpm = clamp(finiteOr(v.rpm, 0), 0, 1);
  v.rpm = clamp(curRpm + (targetRpm - curRpm) * (1 - Math.exp(-12 * dt)), 0, 1);

  // -------------------------------------------------------------------------
  // 7. Forward proximity destructible prop knockdown
  // -------------------------------------------------------------------------
  checkDestructibleKnockdown(v, dt, mass, ctx);
}

export function updateGroundVehicleVisuals(
  v: VehicleInstance,
  rawDt: number,
  input: VehicleControlInput | null,
  ctx: VehiclePhysicsContext
): void {
  const dt = clamp(finiteOr(rawDt, 0), 0, MAX_DT);
  if (v.isDestroyed) {
    v.sirenOn = false;
    v.headlightsOn = false;
    v.isBoosting = false;
    v.isDrifting = false;
    v.isBraking = false;
    if (v.sirenLights.length > 0) {
      for (let i = 0; i < v.sirenLights.length; i++) {
        if (v.sirenLights[i].userData.isFallbackSiren) v.sirenLights[i].visible = false;
      }
    }
    return;
  }
  pollSirenToggle(v, input);

  const spec = v.spec;
  const profile = getProfile(v);
  const rig = getSimWheelRig(v);
  const wheels = rig.wheels;
  const wheelCount = wheels.length;
  const mass = getBodyMass(v);
  const gravity = getGravityMag(ctx);
  const staticSag = computeStaticSag(v, mass, gravity, wheelCount);
  const wheelRadius = Math.max(0.12, spec.wheelRadius);
  const suspRest = Math.max(0.15, spec.suspensionRest);
  const maxDroop = Math.min(wheelRadius * 0.45, staticSag * 1.15);
  const maxBump = Math.min(wheelRadius * 0.36, suspRest * 0.45);
  const compLerp = dt > MIN_DT ? 1 - Math.exp(-20 * dt) : 1;

  // 1. Wheel spin, steer, and vertical suspension travel
  let avgSteer = 0;
  let frontSteerCount = 0;
  for (let i = 0; i < wheelCount; i++) {
    const w = wheels[i];
    if (w.isFront) {
      avgSteer += w.steerAngle;
      frontSteerCount++;
    }
    w.visualCompression += (w.compression - w.visualCompression) * compLerp;
    if (!w.runtime || !w.runtime.obj) continue;

    const obj = w.runtime.obj;
    if (obj.userData?._detached) continue;
    obj.rotation.order = 'YXZ';
    obj.rotation.y = w.isFront ? w.steerAngle : 0;
    obj.rotation.x = w.spinAngle;
    obj.rotation.z = 0;

    const deltaY = clamp(w.visualCompression - staticSag, -maxDroop, maxBump);
    obj.position.y = w.initialObjY + deltaY / w.parentScaleY;
  }

  // 2. Steering wheel / motorcycle handlebar pivot
  const sw = v.pivots.steeringWheel;
  if (sw) {
    let base = steeringBaseCache.get(sw);
    if (!base) {
      base = { x: sw.rotation.x, y: sw.rotation.y, z: sw.rotation.z };
      steeringBaseCache.set(sw, base);
    }
    const steerAngle = frontSteerCount > 0 ? avgSteer / frontSteerCount : finiteOr(v.extra._steerAngle, 0);
    if (spec.isMotorcycle) {
      sw.rotation.x = base.x;
      sw.rotation.y = base.y + steerAngle * 0.95;
      sw.rotation.z = base.z;
    } else {
      sw.rotation.x = base.x;
      sw.rotation.y = base.y;
      sw.rotation.z = base.z + steerAngle * 4.2;
    }
  }

  // 3. Non-destructive crash deformation (scales v.root around v.baseLocalScale, never mutating geometry)
  const dmg = clamp(finiteOr(v.damageLevel, 0), 0, 1);
  v.root.scale.set(
    v.baseLocalScale.x * (1 + dmg * 0.045),
    v.baseLocalScale.y * (1 - dmg * 0.075),
    v.baseLocalScale.z * (1 - dmg * 0.085)
  );

  // 4. Per-vehicle cloned headlight, taillight & siren materials (never mutate SharedAssetCache)
  const lights = getLightRigCache(v);
  const headMul = v.headlightsOn ? 1.2 : 0.18;
  if (Math.abs(headMul - lights.lastHeadMul) > 0.01) {
    lights.lastHeadMul = headMul;
    lights.lastTailMul = -1; // VehicleManager.toggleHeadlights also modifies taillights
    for (let i = 0; i < lights.headlights.length; i++) {
      applyLightMultiplier(lights.headlights[i], headMul);
    }
  }

  const tailMul = v.isBraking ? 1.75 : v.gear === 'R' ? 1.05 : v.headlightsOn ? 0.72 : 0.18;
  if (Math.abs(tailMul - lights.lastTailMul) > 0.01) {
    lights.lastTailMul = tailMul;
    for (let i = 0; i < lights.taillights.length; i++) {
      applyLightMultiplier(lights.taillights[i], tailMul);
    }
  }

  if (spec.hasSiren && lights.sirens.length > 0) {
    if (v.sirenOn) {
      const phase = (finiteOr(v.extra._sirenPhase, 0) + dt * 3.8) % 1.0;
      v.extra._sirenPhase = phase;
      const isPoliceColors = v.id === 'police_cruiser' || v.id === 'swat_van';
      for (let i = 0; i < lights.sirens.length; i++) {
        const entry = lights.sirens[i];
        const isEven = i % 2 === 0;
        // Crisp double-strobe wig-wag pattern
        const half = isEven ? phase * 2 : ((phase + 0.5) % 1) * 2;
        const isFlash = (half >= 0.0 && half < 0.22) || (half >= 0.34 && half < 0.62);

        if (entry.isFallbackSiren) {
          // Overlay beacon mesh: toggle visibility cleanly so the underlying procedural lightbar shows when off
          entry.mesh.visible = isFlash;
          if (isFlash) {
            applyLightMultiplier(entry, 1.8);
          }
          continue;
        }

        entry.mesh.visible = true;
        const mul = isFlash ? 2.0 : 0.15;
        let override: THREE.Color | undefined;
        if (isPoliceColors) {
          // Tint neutral/white fallback lenses red/blue; preserve already-colored meshes
          const c = entry.baseColor;
          const chroma = Math.max(c.r, c.g, c.b) - Math.min(c.r, c.g, c.b);
          if (chroma < 0.25) {
            override = isEven ? _sirenRed : _sirenBlue;
          }
        }
        applyLightMultiplier(entry, mul, override);
      }
      lights.wasSirenOn = true;
    } else if (lights.wasSirenOn) {
      for (let i = 0; i < lights.sirens.length; i++) {
        const entry = lights.sirens[i];
        entry.mesh.visible = entry.initialVisible;
        _tmpColor.copy(entry.baseColor);
        applyLightMultiplier(entry, 0.16, _tmpColor);
      }
      lights.wasSirenOn = false;
    }
  }

  // 5. Pooled VFX (nitro flames, skid marks, tire smoke, damaged engine smoke)
  if (dt <= MIN_DT || !v.body) return;
  const pScale = clamp(finiteOr(ctx.particleScale, 0.7), 0.15, 1.0);
  const [hx, hy, hz] = spec.halfExtents;
  syncBodyFrame(v);

  // Nitro exhaust flames
  if (v.isBoosting) {
    const nitroAccum = finiteOr(v.extra._nitroAccum, 0) + dt * pScale;
    const nitroInterval = 0.028;
    if (nitroAccum >= nitroInterval) {
      v.extra._nitroAccum = Math.min(nitroAccum - nitroInterval, nitroInterval);
      const ey = -hy * 0.52;
      const ez = hz + 0.18;
      if (profile.singleExhaustX !== undefined) {
        _exhaustPos
          .copy(_bodyPos)
          .addScaledVector(_right, profile.singleExhaustX)
          .addScaledVector(_up, ey)
          .addScaledVector(_back, ez);
        ctx.vfx.spawnNitroFlame(_exhaustPos, _back);
      } else {
        const ex = Math.min(0.54, hx * 0.44);
        _exhaustPos
          .copy(_bodyPos)
          .addScaledVector(_right, -ex)
          .addScaledVector(_up, ey)
          .addScaledVector(_back, ez);
        ctx.vfx.spawnNitroFlame(_exhaustPos, _back);
        if (pScale >= 0.45) {
          _exhaustPos
            .copy(_bodyPos)
            .addScaledVector(_right, ex)
            .addScaledVector(_up, ey)
            .addScaledVector(_back, ez);
          ctx.vfx.spawnNitroFlame(_exhaustPos, _back);
        }
      }
    } else {
      v.extra._nitroAccum = nitroAccum;
    }
  } else {
    v.extra._nitroAccum = 0;
  }

  // Skid marks & tire smoke
  const handbrake = Boolean(input && input.handbrake);
  const wantSkid =
    !profile.isElectric &&
    v.speedMs > 3.0 &&
    (v.isDrifting || v.isAbs || (handbrake && v.speedMs > 4.5));
  if (wantSkid) {
    v.skidAccum += dt;
    const skidInterval = 0.036 / pScale;
    if (v.skidAccum >= skidInterval) {
      v.skidAccum = Math.min(v.skidAccum - skidInterval, skidInterval);
      const horizSq = _linVel.x * _linVel.x + _linVel.z * _linVel.z;
      const yaw = horizSq > 0.25 ? Math.atan2(_linVel.x, _linVel.z) : Math.atan2(_forward.x, _forward.z);
      const width = spec.isMotorcycle ? 0.16 : clamp(wheelRadius * 0.72, 0.22, 0.42);
      const length = clamp(v.speedMs * skidInterval * 1.15, 0.55, 1.65);
      for (let i = 0; i < wheelCount; i++) {
        const w = wheels[i];
        if (!w.grounded) continue;
        if (!v.isAbs && !w.isRear && w.latSlip < 5.5) continue;
        ctx.vfx.spawnSkid(w.contactPoint, yaw, width, length);
      }
    }
  } else {
    v.skidAccum = 0;
  }

  const wantSmoke =
    !profile.isElectric &&
    (v.isDrifting || (v.isAbs && v.speedMs > 12.0) || (handbrake && v.speedMs > 6.0));
  if (wantSmoke) {
    v.smokeAccum += dt;
    const smokeInterval = 0.055 / pScale;
    if (v.smokeAccum >= smokeInterval) {
      v.smokeAccum = Math.min(v.smokeAccum - smokeInterval, smokeInterval);
      const lowTier = pScale < 0.5;
      const altIdx = Math.floor(finiteOr(v.extra._smokeAlt, 0));
      v.extra._smokeAlt = (altIdx + 1) % 2;
      let emitted = 0;
      for (let i = 0; i < wheelCount; i++) {
        const w = wheels[i];
        if (!w.grounded) continue;
        if (!v.isAbs && !w.isRear) continue;
        if (lowTier && (emitted++ % 2) !== altIdx) continue;
        _smokePos.copy(w.contactPoint).addScaledVector(_up, 0.12);
        ctx.vfx.spawnSmoke(_smokePos, 0xd8dde6, 0.36, 1.6, 0.7);
      }
    }
  } else {
    v.smokeAccum = 0;
  }

  // Dark hood smoke on heavily damaged vehicles (VehicleManager owns smoke/fire/wreck stages)
  if (dmg > 0.5 && v.damageStage === 'ok') {
    const dmgAccum = finiteOr(v.extra._dmgSmokeAccum, 0) + dt * pScale;
    const dmgInterval = lerp(0.28, 0.09, clamp((dmg - 0.5) * 2, 0, 1));
    if (dmgAccum >= dmgInterval) {
      v.extra._dmgSmokeAccum = Math.min(dmgAccum - dmgInterval, dmgInterval);
      _smokePos
        .copy(_bodyPos)
        .addScaledVector(_forward, hz * 0.72)
        .addScaledVector(_up, hy * 0.55);
      const shade = dmg > 0.8 ? 0x26262a : 0x565a62;
      ctx.vfx.spawnSmoke(_smokePos, shade, 0.34, 1.55, 0.95);
    } else {
      v.extra._dmgSmokeAccum = dmgAccum;
    }
  }
}
