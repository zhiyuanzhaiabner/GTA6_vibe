import * as THREE from 'three';
import type { AircraftId } from '../assets/types';
import { COLLISION_GROUPS, makeCollisionGroups, WORLD } from '../core/config';
import type { DestructibleProp } from '../world/destructibles';
import type {
  VehicleControlInput,
  VehicleInstance,
  VehiclePhysicsContext,
} from './vehicleTypes';

interface AircraftTuning {
  liftoffSpeed: number; // m/s where wings cleanly balance gravity
  cruiseSpeed: number; // m/s dry max throttle equilibrium
  maxSpeed: number; // m/s afterburner / boost cap
  pitchRate: number; // rad/s
  rollRate: number; // rad/s
  yawRate: number; // rad/s
  angResponse: number; // 1/s angular rate tracking stiffness
  wingAlignRate: number; // 1/s velocity-to-nose alignment (induced lateral/vertical drag)
  autoLevelRoll: number; // gentle self-level gain when roll input is neutral
  autoLevelPitch: number; // gentle self-level gain when pitch input is neutral
  isHelicopter: boolean;
  isVtol: boolean;
  vtolMaxSpeed: number;
  vtolClimbAccel: number;
  vtolDescendAccel: number;
  vtolMaxTiltPitch: number; // rad
  vtolMaxTiltRoll: number; // rad
  vtolYawRate: number; // rad/s
  wingtipSpan: number; // half-span for high-speed contrails (body-local X)
  wingtipZ: number; // body-local Z (+ is aft)
  wingtipY: number; // body-local Y
}

const AIRCRAFT_TUNING: Record<AircraftId, AircraftTuning> = {
  stealth_fighter: {
    liftoffSpeed: 40,
    cruiseSpeed: 138,
    maxSpeed: 192, // ~691 km/h supersonic with afterburner
    pitchRate: 1.95,
    rollRate: 3.15,
    yawRate: 0.95,
    angResponse: 8.5,
    wingAlignRate: 3.4,
    autoLevelRoll: 0.24,
    autoLevelPitch: 0.18,
    isHelicopter: false,
    isVtol: false,
    vtolMaxSpeed: 0,
    vtolClimbAccel: 0,
    vtolDescendAccel: 0,
    vtolMaxTiltPitch: 0,
    vtolMaxTiltRoll: 0,
    vtolYawRate: 0,
    wingtipSpan: 6.2,
    wingtipZ: 3.85,
    wingtipY: 0.26,
  },
  vtol_jumpjet: {
    liftoffSpeed: 36,
    cruiseSpeed: 118,
    maxSpeed: 164, // ~590 km/h
    pitchRate: 1.82,
    rollRate: 2.85,
    yawRate: 0.92,
    angResponse: 8.0,
    wingAlignRate: 3.2,
    autoLevelRoll: 0.28,
    autoLevelPitch: 0.22,
    isHelicopter: false,
    isVtol: true,
    vtolMaxSpeed: 64,
    vtolClimbAccel: 17.0,
    vtolDescendAccel: 13.0,
    vtolMaxTiltPitch: 0.44,
    vtolMaxTiltRoll: 0.48,
    vtolYawRate: 1.55,
    wingtipSpan: 4.9,
    wingtipZ: 2.75,
    wingtipY: 0.33,
  },
  carrier_fighter: {
    liftoffSpeed: 37,
    cruiseSpeed: 128,
    maxSpeed: 180, // ~648 km/h
    pitchRate: 1.88,
    rollRate: 2.95,
    yawRate: 0.96,
    angResponse: 8.2,
    wingAlignRate: 3.3,
    autoLevelRoll: 0.26,
    autoLevelPitch: 0.2,
    isHelicopter: false,
    isVtol: false,
    vtolMaxSpeed: 0,
    vtolClimbAccel: 0,
    vtolDescendAccel: 0,
    vtolMaxTiltPitch: 0,
    vtolMaxTiltRoll: 0,
    vtolYawRate: 0,
    wingtipSpan: 6.2,
    wingtipZ: 2.9,
    wingtipY: 0.38,
  },
  airliner: {
    liftoffSpeed: 52,
    cruiseSpeed: 108,
    maxSpeed: 130, // ~468 km/h
    pitchRate: 0.72,
    rollRate: 0.85,
    yawRate: 0.42,
    angResponse: 3.4,
    wingAlignRate: 1.9,
    autoLevelRoll: 0.78,
    autoLevelPitch: 0.58,
    isHelicopter: false,
    isVtol: false,
    vtolMaxSpeed: 0,
    vtolClimbAccel: 0,
    vtolDescendAccel: 0,
    vtolMaxTiltPitch: 0,
    vtolMaxTiltRoll: 0,
    vtolYawRate: 0,
    wingtipSpan: 14.3,
    wingtipZ: 2.75,
    wingtipY: 0.55,
  },
  business_jet: {
    liftoffSpeed: 42,
    cruiseSpeed: 112,
    maxSpeed: 140, // ~504 km/h
    pitchRate: 1.22,
    rollRate: 1.65,
    yawRate: 0.65,
    angResponse: 5.5,
    wingAlignRate: 2.55,
    autoLevelRoll: 0.52,
    autoLevelPitch: 0.42,
    isHelicopter: false,
    isVtol: false,
    vtolMaxSpeed: 0,
    vtolClimbAccel: 0,
    vtolDescendAccel: 0,
    vtolMaxTiltPitch: 0,
    vtolMaxTiltRoll: 0,
    vtolYawRate: 0,
    wingtipSpan: 7.15,
    wingtipZ: 2.1,
    wingtipY: -0.02,
  },
  stunt_plane: {
    liftoffSpeed: 25,
    cruiseSpeed: 64,
    maxSpeed: 84, // ~302 km/h
    pitchRate: 2.35,
    rollRate: 3.85,
    yawRate: 1.35,
    angResponse: 10.0,
    wingAlignRate: 3.9,
    autoLevelRoll: 0.14,
    autoLevelPitch: 0.14,
    isHelicopter: false,
    isVtol: false,
    vtolMaxSpeed: 0,
    vtolClimbAccel: 0,
    vtolDescendAccel: 0,
    vtolMaxTiltPitch: 0,
    vtolMaxTiltRoll: 0,
    vtolYawRate: 0,
    wingtipSpan: 3.9,
    wingtipZ: -1.2,
    wingtipY: 0.26,
  },
  cargo_turboprop: {
    liftoffSpeed: 38,
    cruiseSpeed: 82,
    maxSpeed: 104, // ~374 km/h
    pitchRate: 0.86,
    rollRate: 1.02,
    yawRate: 0.52,
    angResponse: 4.0,
    wingAlignRate: 2.15,
    autoLevelRoll: 0.72,
    autoLevelPitch: 0.55,
    isHelicopter: false,
    isVtol: false,
    vtolMaxSpeed: 0,
    vtolClimbAccel: 0,
    vtolDescendAccel: 0,
    vtolMaxTiltPitch: 0,
    vtolMaxTiltRoll: 0,
    vtolYawRate: 0,
    wingtipSpan: 13.5,
    wingtipZ: -2.75,
    wingtipY: 1.82,
  },
  attack_heli: {
    liftoffSpeed: 18,
    cruiseSpeed: 62,
    maxSpeed: 80, // ~288 km/h
    pitchRate: 1.5,
    rollRate: 1.8,
    yawRate: 1.7,
    angResponse: 6.8,
    wingAlignRate: 1.2,
    autoLevelRoll: 0.9,
    autoLevelPitch: 0.9,
    isHelicopter: true,
    isVtol: false,
    vtolMaxSpeed: 76,
    vtolClimbAccel: 16.5,
    vtolDescendAccel: 12.5,
    vtolMaxTiltPitch: 0.52,
    vtolMaxTiltRoll: 0.55,
    vtolYawRate: 1.7,
    wingtipSpan: 2.9,
    wingtipZ: -0.45,
    wingtipY: 0.0,
  },
};

const GRAVITY = Math.abs(WORLD.GRAVITY);
const SOFT_CEILING_START = 720;
const SOFT_CEILING_Y = 790;
// Dynamic flight bounds derived from WORLD.* so aircraft cover the full expanded 2x map & countryside
const WORLD_BOUND_X_MAX = Math.max(1450, Math.abs(WORLD.AIRPORT_MIN_X) + 750, WORLD.PORT_MAX_X + 750);
const WORLD_BOUND_X_SOFT = WORLD_BOUND_X_MAX - 160;
const WORLD_BOUND_Z_MIN = Math.min(-1450, WORLD.MILITARY_MIN_Z - 1950);
const WORLD_BOUND_Z_MIN_SOFT = WORLD_BOUND_Z_MIN + 160;
const WORLD_BOUND_Z_MAX = Math.max(1450, WORLD.AIRPORT_MAX_Z + 750, WORLD.PORT_MAX_Z + 750);
const WORLD_BOUND_Z_MAX_SOFT = WORLD_BOUND_Z_MAX - 160;
const GEAR_TOGGLE_MIN_ALT = 4.0;
const PROJECTILE_POOL_SIZE = 36;

const GROUND_RAY_MASK = makeCollisionGroups(0xffff, COLLISION_GROUPS.WORLD);
const WEAPON_RAY_MASK = makeCollisionGroups(
  0xffff,
  COLLISION_GROUPS.WORLD |
    COLLISION_GROUPS.VEHICLE |
    COLLISION_GROUPS.TRAFFIC |
    COLLISION_GROUPS.PED |
    COLLISION_GROUPS.DESTRUCTIBLE |
    COLLISION_GROUPS.DEBRIS
);

// Reusable scratch math objects (zero per-frame heap allocations)
const WORLD_UP = new THREE.Vector3(0, 1, 0);
const WORLD_DOWN = new THREE.Vector3(0, -1, 0);
const _pos = new THREE.Vector3();
const _vel = new THREE.Vector3();
const _angVel = new THREE.Vector3();
const _localAngVel = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _invQuat = new THREE.Quaternion();
const _fwd = new THREE.Vector3();
const _right = new THREE.Vector3();
const _up = new THREE.Vector3();
const _rayOrigin = new THREE.Vector3();
const _impulse = new THREE.Vector3();
const _vtolImpulse = new THREE.Vector3();
const _wingImpulse = new THREE.Vector3();
const _muzzle = new THREE.Vector3();
const _shotDir = new THREE.Vector3();
const _hitEnd = new THREE.Vector3();
const _fxPos = new THREE.Vector3();
const _fxDir = new THREE.Vector3();
const _projDir = new THREE.Vector3();
const _projSmoke = new THREE.Vector3();
const _flatFwd = new THREE.Vector3();
const _flatRight = new THREE.Vector3();

type ProjectileKind = 'missile' | 'rocket' | 'heavy_rocket';

interface PooledProjectile {
  active: boolean;
  kind: ProjectileKind;
  mesh: THREE.Group;
  bodyMesh: THREE.Mesh;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  age: number;
  maxLife: number;
  accel: number;
  maxSpeed: number;
  gravity: number;
  smokeAccum: number;
  radius: number;
  force: number;
  ownerHandle: number;
  attachedScene: THREE.Scene | null;
}

// Lazy-initialized shared geometry/material assets for the projectile pool
let projBodyGeo: THREE.CylinderGeometry | null = null;
let projNoseGeo: THREE.ConeGeometry | null = null;
let projFinGeo: THREE.BoxGeometry | null = null;
let projGlowGeo: THREE.SphereGeometry | null = null;
let matMissileBody: THREE.MeshStandardMaterial | null = null;
let matRocketBody: THREE.MeshStandardMaterial | null = null;
let matProjDark: THREE.MeshStandardMaterial | null = null;
let matProjFin: THREE.MeshStandardMaterial | null = null;
let matProjGlow: THREE.MeshBasicMaterial | null = null;
let projectilePool: PooledProjectile[] | null = null;

function ensureProjectilePool(): PooledProjectile[] {
  if (projectilePool) return projectilePool;

  projBodyGeo = new THREE.CylinderGeometry(0.11, 0.11, 1.55, 8);
  projNoseGeo = new THREE.ConeGeometry(0.115, 0.42, 8);
  projFinGeo = new THREE.BoxGeometry(0.46, 0.03, 0.34);
  projGlowGeo = new THREE.SphereGeometry(0.16, 6, 6);

  matMissileBody = new THREE.MeshStandardMaterial({
    color: 0xe6ebf0,
    metalness: 0.42,
    roughness: 0.32,
  });
  matRocketBody = new THREE.MeshStandardMaterial({
    color: 0x4b5544,
    metalness: 0.4,
    roughness: 0.5,
  });
  matProjDark = new THREE.MeshStandardMaterial({
    color: 0x20252d,
    metalness: 0.78,
    roughness: 0.34,
  });
  matProjFin = new THREE.MeshStandardMaterial({
    color: 0x9aa4b2,
    metalness: 0.85,
    roughness: 0.25,
  });
  matProjGlow = new THREE.MeshBasicMaterial({
    color: new THREE.Color(0xff942e).multiplyScalar(2.2),
    toneMapped: false,
  });

  projectilePool = [];
  for (let i = 0; i < PROJECTILE_POOL_SIZE; i++) {
    // Nose oriented along +Z so Object3D.lookAt aligns nose with velocity
    const group = new THREE.Group();
    group.name = `AircraftProjectile_${i}`;
    group.visible = false;

    const bodyMesh = new THREE.Mesh(projBodyGeo, matMissileBody);
    bodyMesh.rotation.x = Math.PI * 0.5;
    group.add(bodyMesh);

    const nose = new THREE.Mesh(projNoseGeo, matProjDark);
    nose.rotation.x = Math.PI * 0.5;
    nose.position.z = 0.98;
    group.add(nose);

    const finH = new THREE.Mesh(projFinGeo, matProjFin);
    finH.position.z = -0.6;
    group.add(finH);

    const finV = new THREE.Mesh(projFinGeo, matProjFin);
    finV.rotation.z = Math.PI * 0.5;
    finV.position.z = -0.6;
    group.add(finV);

    const glow = new THREE.Mesh(projGlowGeo, matProjGlow);
    glow.position.z = -0.84;
    group.add(glow);

    projectilePool.push({
      active: false,
      kind: 'missile',
      mesh: group,
      bodyMesh,
      pos: new THREE.Vector3(),
      vel: new THREE.Vector3(),
      age: 0,
      maxLife: 6.0,
      accel: 50,
      maxSpeed: 240,
      gravity: 2.0,
      smokeAccum: 0,
      radius: 14,
      force: 55000,
      ownerHandle: -1,
      attachedScene: null,
    });
  }

  return projectilePool;
}

function safeNum(val: number, fallback = 0): number {
  return Number.isFinite(val) ? val : fallback;
}

function clamp(val: number, lo: number, hi: number): number {
  if (!Number.isFinite(val)) return lo;
  return val < lo ? lo : val > hi ? hi : val;
}

function getTuning(v: VehicleInstance): AircraftTuning {
  return AIRCRAFT_TUNING[v.id as AircraftId] ?? AIRCRAFT_TUNING.business_jet;
}

function spawnPooledProjectile(
  ctx: VehiclePhysicsContext,
  ownerHandle: number,
  kind: ProjectileKind,
  origin: THREE.Vector3,
  dir: THREE.Vector3,
  launchSpeed: number,
  accel: number,
  maxSpeed: number,
  gravity: number,
  maxLife: number,
  radius: number,
  force: number
): void {
  const pool = ensureProjectilePool();
  let slot = pool[0];
  let oldestAge = -1;
  for (let i = 0; i < pool.length; i++) {
    const candidate = pool[i];
    if (!candidate.active) {
      slot = candidate;
      break;
    }
    if (candidate.age > oldestAge) {
      oldestAge = candidate.age;
      slot = candidate;
    }
  }

  if (slot.attachedScene !== ctx.scene) {
    if (slot.attachedScene) {
      slot.attachedScene.remove(slot.mesh);
    }
    ctx.scene.add(slot.mesh);
    slot.attachedScene = ctx.scene;
  }

  slot.active = true;
  slot.kind = kind;
  slot.pos.copy(origin);
  slot.vel.copy(dir).multiplyScalar(launchSpeed);
  slot.age = 0;
  slot.maxLife = maxLife;
  slot.accel = accel;
  slot.maxSpeed = maxSpeed;
  slot.gravity = gravity;
  slot.smokeAccum = 0;
  slot.radius = radius;
  slot.force = force;
  slot.ownerHandle = ownerHandle;

  slot.bodyMesh.material = kind === 'missile' ? matMissileBody! : matRocketBody!;
  const scale = kind === 'missile' ? 1.08 : kind === 'heavy_rocket' ? 0.96 : 0.78;
  slot.mesh.scale.setScalar(scale);
  slot.mesh.position.copy(origin);
  slot.mesh.lookAt(origin.x + dir.x, origin.y + dir.y, origin.z + dir.z);
  slot.mesh.visible = true;
}

function detonateProjectile(
  slot: PooledProjectile,
  point: THREE.Vector3,
  ctx: VehiclePhysicsContext,
  waterHit: boolean
): void {
  slot.active = false;
  slot.mesh.visible = false;

  const impact = point.clone();
  if (waterHit) {
    ctx.vfx.spawnWaterSpray(impact, Math.max(4, Math.round(14 * ctx.particleScale)));
    ctx.vfx.spawnExplosion(impact, slot.radius * 0.85);
  } else {
    ctx.vfx.spawnExplosion(impact, slot.radius);
    ctx.vfx.spawnScorch(impact, slot.radius * 0.4);
  }
  ctx.onExplosion(impact, slot.radius, slot.force);
}

function fireAutocannon(
  v: VehicleInstance,
  localOffsetX: number,
  localOffsetY: number,
  localOffsetZ: number,
  spread: number,
  range: number,
  ctx: VehiclePhysicsContext
): void {
  // Compute muzzle & aim from body physics transform (unified forward = -Z)
  _muzzle.set(localOffsetX, localOffsetY, localOffsetZ).applyQuaternion(_quat).add(_pos);

  const angle = Math.random() * Math.PI * 2;
  const rad = Math.sqrt(Math.random()) * spread;
  _shotDir
    .copy(_fwd)
    .addScaledVector(_right, Math.cos(angle) * rad)
    .addScaledVector(_up, Math.sin(angle) * rad);
  const lenSq = _shotDir.lengthSq();
  if (lenSq > 1e-8) {
    _shotDir.multiplyScalar(1 / Math.sqrt(lenSq));
  } else {
    _shotDir.copy(_fwd);
  }

  const hit = ctx.physics.castRay(_muzzle, _shotDir, range, v.body, WEAPON_RAY_MASK, true);
  if (hit) {
    _hitEnd.copy(hit.point);

    let handledByVehicle = false;
    // Direct destructible prop hit
    if (hit.tag?.kind === 'destructible') {
      const prop =
        (hit.tag.object as DestructibleProp | undefined) ??
        ctx.destructibles.getPropById(hit.tag.id);
      if (prop) {
        ctx.destructibles.damageProp(prop, 65, hit.point, _shotDir, 760);
      }
    } else if (hit.tag?.kind === 'vehicle' && ctx.onVehicleBulletHit) {
      const targetVeh = hit.tag.object as VehicleInstance | undefined;
      if (targetVeh && targetVeh !== v) {
        ctx.onVehicleBulletHit(targetVeh, hit.point, hit.normal, 95, _shotDir, 950, _muzzle, _shotDir);
        handledByVehicle = true;
      }
    }

    // Direct impulse on dynamic rigid bodies
    if (!handledByVehicle) {
      const col = ctx.physics.world.getCollider(hit.colliderHandle);
      const hitBody = col?.parent();
      if (hitBody && hitBody.isDynamic() && hitBody.handle !== v.body.handle) {
        hitBody.wakeUp();
        const imp = 950;
        hitBody.applyImpulseAtPoint(
          {
            x: _shotDir.x * imp,
            y: (_shotDir.y + 0.2) * imp,
            z: _shotDir.z * imp,
          },
          { x: hit.point.x, y: hit.point.y, z: hit.point.z },
          true
        );
      }
    }

    // Lightweight explosive impact VFX (avoids flooding smoke pool at 14 Hz)
    const pScale = clamp(ctx.particleScale, 0.25, 1.0);
    ctx.vfx.spawnFlash(hit.point, 0xffaa3b, 46, 20, 0.12);
    ctx.vfx.spawnSparks(hit.point, hit.normal, Math.max(3, Math.round(9 * pScale)), 0xffc864);
    if (Math.random() < 0.65 * pScale) {
      ctx.vfx.spawnSmoke(hit.point, 0x3b3835, 0.65, 2.5, 0.55);
    }
    if (!handledByVehicle && hit.tag?.material !== 'water' && hit.tag?.material !== 'glass') {
      ctx.vfx.spawnBulletDecal(hit.point, hit.normal, 1.75);
    }

    // Small explosive splash (pushes nearby rigid bodies + destroys nearby props)
    ctx.onExplosion(hit.point.clone(), 5, 18000);
  } else {
    _hitEnd.copy(_muzzle).addScaledVector(_shotDir, range);
  }

  ctx.vfx.spawnTracer(_muzzle, _hitEnd, 0xffd269, 580, 14.0);
  ctx.vfx.spawnMuzzleFlash(_muzzle, _shotDir, 0xffb347);
  ctx.audio.playGunshot('minigun', 0.72);
  ctx.onCameraShake(0.055);
}

function firePodOrdnance(
  v: VehicleInstance,
  kind: ProjectileKind,
  localX: number,
  localY: number,
  localZ: number,
  fwdSpeed: number,
  extraSpeed: number,
  accel: number,
  maxSpeed: number,
  gravity: number,
  maxLife: number,
  radius: number,
  force: number,
  ctx: VehiclePhysicsContext
): void {
  _muzzle.set(localX, localY, localZ).applyQuaternion(_quat).add(_pos);
  const launchSpeed = Math.max(0, fwdSpeed) + extraSpeed;

  spawnPooledProjectile(
    ctx,
    v.body.handle,
    kind,
    _muzzle,
    _fwd,
    launchSpeed,
    accel,
    Math.max(maxSpeed, launchSpeed + 35),
    gravity,
    maxLife,
    radius,
    force
  );

  ctx.vfx.spawnMuzzleFlash(_muzzle, _fwd, 0xff8533);
  if (ctx.particleScale >= 0.35) {
    _fxPos.copy(_muzzle).addScaledVector(_fwd, -1.1);
    ctx.vfx.spawnSmoke(_fxPos, 0xd8dde3, 0.55, 2.2, 0.75);
  }
}

function stepAircraftWeapons(
  v: VehicleInstance,
  dt: number,
  input: VehicleControlInput | null,
  fwdSpeed: number,
  ctx: VehiclePhysicsContext
): void {
  if (v.primaryCooldown > 0) {
    v.primaryCooldown = Math.max(0, v.primaryCooldown - dt);
  }
  if (v.secondaryCooldown > 0) {
    v.secondaryCooldown = Math.max(0, v.secondaryCooldown - dt);
  }

  if (!input || !v.spec.hasWeapons) return;

  const id = v.id as AircraftId;

  if (id === 'stealth_fighter' || id === 'carrier_fighter') {
    if (input.firePrimary && v.primaryCooldown <= 0) {
      v.primaryCooldown = 0.07;
      fireAutocannon(v, 0, -0.08, -7.75, 0.008, 480, ctx);
    }
    if (input.fireSecondary && v.secondaryCooldown <= 0) {
      v.secondaryCooldown = 0.65;
      const side = (v.extra.secSide ?? 1) >= 0 ? 1 : -1;
      v.extra.secSide = -side;
      firePodOrdnance(
        v,
        'missile',
        side * 2.65,
        -0.42,
        -2.2,
        fwdSpeed,
        175,
        65,
        295,
        1.6,
        6.5,
        18,
        72000,
        ctx
      );
      ctx.audio.playGunshot('rpg', 0.9);
      ctx.onCameraShake(0.18);
    }
  } else if (id === 'vtol_jumpjet') {
    if (input.firePrimary && v.primaryCooldown <= 0) {
      v.primaryCooldown = 0.28;
      const side = (v.extra.priSide ?? 1) >= 0 ? 1 : -1;
      v.extra.priSide = -side;
      firePodOrdnance(
        v,
        'rocket',
        side * 2.7,
        -0.25,
        -1.05,
        fwdSpeed,
        138,
        42,
        225,
        3.0,
        5.5,
        13,
        52000,
        ctx
      );
      ctx.audio.playGunshot('rpg', 0.78);
      ctx.onCameraShake(0.13);
    }
    if (input.fireSecondary && v.secondaryCooldown <= 0) {
      v.secondaryCooldown = 0.9;
      for (const side of [-1, 1]) {
        firePodOrdnance(
          v,
          'heavy_rocket',
          side * 2.85,
          -0.28,
          -1.2,
          fwdSpeed,
          152,
          52,
          250,
          2.4,
          6.0,
          16,
          66000,
          ctx
        );
      }
      ctx.audio.playGunshot('rpg', 0.96);
      ctx.onCameraShake(0.24);
    }
  } else if (id === 'attack_heli') {
    if (input.firePrimary && v.primaryCooldown <= 0) {
      v.primaryCooldown = 0.28;
      const side = (v.extra.priSide ?? 1) >= 0 ? 1 : -1;
      v.extra.priSide = -side;
      firePodOrdnance(
        v,
        'rocket',
        side * 1.55,
        -0.35,
        -3.65,
        fwdSpeed,
        125,
        36,
        200,
        3.2,
        5.5,
        13,
        52000,
        ctx
      );
      ctx.audio.playGunshot('rpg', 0.8);
      ctx.onCameraShake(0.13);
    }
    if (input.fireSecondary && v.secondaryCooldown <= 0) {
      v.secondaryCooldown = 0.09;
      v.extra.cannonRecoil = 1.0;
      fireAutocannon(v, 0, -0.62, -7.35, 0.011, 420, ctx);
    }
  }
}

function getAfterburnerFlameChildren(ab: THREE.Object3D): THREE.Object3D[] | null {
  // Procedural afterburner groups store [nozzleShroud, flameOuter, flameCore]
  if (ab.children.length >= 2) {
    let hasMeshBasic = false;
    for (let i = 1; i < ab.children.length; i++) {
      const child = ab.children[i] as THREE.Mesh;
      if (child.isMesh && (child.material as THREE.MeshBasicMaterial)?.isMeshBasicMaterial) {
        hasMeshBasic = true;
        break;
      }
    }
    if (hasMeshBasic) {
      return ab.children;
    }
  }
  return null;
}

export function stepAircraftVehicle(
  v: VehicleInstance,
  dt: number,
  input: VehicleControlInput | null,
  ctx: VehiclePhysicsContext
): void {
  const safeDt = Number.isFinite(dt) ? clamp(dt, 0, 0.05) : 0;
  if (safeDt <= 0) return;

  const body = v.body;
  if (!body || !body.isDynamic()) return;

  const cfg = getTuning(v);
  const spec = v.spec;
  const hy = Math.max(0.4, spec.halfExtents[1]);
  const rawMass = body.mass();
  const mass = Number.isFinite(rawMass) && rawMass > 10 ? rawMass : Math.max(200, spec.mass);

  // One-time initialization of aircraft state bag & collider bounce
  if (!v.extra.airInit) {
    v.extra.airInit = 1;
    v.extra.vtolBlend = cfg.isHelicopter || (cfg.isVtol && v.vtolMode) ? 1 : 0;
    v.extra.rotorSpool = 0;
    v.extra.prevVtolToggle = 0;
    v.extra.prevGearToggle = 0;
    v.extra.priSide = 1;
    v.extra.secSide = 1;
    v.extra.cannonRecoil = 0;
    v.extra.fxAccum = 0;
    v.extra.dustAccum = 0;
    v.extra.vfxTime = Math.random() * 100;
    v.extra.lastFriction = -1;
    if (cfg.isHelicopter) {
      v.gearDown = true;
      v.gearProgress = 1;
    }
    if (v.collider) {
      v.collider.setRestitution(0.02);
    }
  }

  // Read Rapier rigid-body state (unified body-local: forward = -Z, right = +X, up = +Y)
  const tr = body.translation();
  const rot = body.rotation();
  const lv = body.linvel();
  const av = body.angvel();

  _pos.set(safeNum(tr.x), safeNum(tr.y), safeNum(tr.z));
  _quat.set(safeNum(rot.x), safeNum(rot.y), safeNum(rot.z), safeNum(rot.w, 1));
  if (_quat.lengthSq() > 1e-8) {
    _quat.normalize();
  } else {
    _quat.identity();
  }
  _invQuat.copy(_quat).invert();

  _vel.set(safeNum(lv.x), safeNum(lv.y), safeNum(lv.z));
  _angVel.set(safeNum(av.x), safeNum(av.y), safeNum(av.z));

  _fwd.set(0, 0, -1).applyQuaternion(_quat);
  _right.set(1, 0, 0).applyQuaternion(_quat);
  _up.set(0, 1, 0).applyQuaternion(_quat);

  const speedMs = _vel.length();
  const fwdSpeed = _vel.dot(_fwd);
  const rightSpeed = _vel.dot(_right);
  const upSpeed = _vel.dot(_up);

  // Downward altitude raycast (world surfaces & ocean floor guard)
  _rayOrigin.set(_pos.x, _pos.y + 0.25, _pos.z);
  const groundHit = ctx.physics.castRay(_rayOrigin, WORLD_DOWN, 780, body, GROUND_RAY_MASK, true);
  const surfaceY = groundHit ? Math.max(WORLD.OCEAN_LEVEL, groundHit.point.y) : WORLD.OCEAN_LEVEL;
  const bottomY = _pos.y - hy;
  const agl = Math.max(0, bottomY - surfaceY);
  const isOverSolidGround = groundHit !== null && groundHit.point.y >= WORLD.OCEAN_LEVEL - 0.2;
  const isGrounded = isOverSolidGround && agl <= 0.48 && _up.y > 0.42;

  v.altitudeM = agl;
  v.prevSpeedMs = v.speedMs;
  v.speedMs = speedMs;
  v.speedKmh = speedMs * 3.6;
  v.forwardSpeedMs = fwdSpeed;
  v.isDrifting = false;
  v.isAbs = false;

  if (v.isDestroyed) {
    v.isBoosting = false;
    v.isBraking = false;
    v.airThrottle = 0;
    v.rpm = 0;
    v.gear = 'GND';
    v.extra.rotorSpool = Math.max(0, safeNum(v.extra.rotorSpool, 0) - 0.8 * safeDt);
    if (v.collider && v.extra._wreckFriction !== 1) {
      v.collider.setFriction(0.85);
      v.extra._wreckFriction = 1;
    }
    return;
  }

  // Sanitise pilot controls
  const occupied = input !== null;
  const throttleIn = occupied ? clamp(input.throttle, -1, 1) : 0;
  const steerIn = occupied ? clamp(input.steer, -1, 1) : 0; // A=+1 left, D=-1 right
  const pitchIn = occupied ? clamp(input.pitch, -1, 1) : 0; // ArrowDown=+1 nose up, ArrowUp=-1 nose down
  const rollIn = occupied ? clamp(input.roll, -1, 1) : 0; // ArrowLeft=+1 roll left, ArrowRight=-1 roll right
  const handbrake = occupied ? Boolean(input.handbrake) : false;
  const boostHeld = occupied ? Boolean(input.boost) : false;

  // Edge-triggered H (VTOL toggle) & G (landing gear toggle) to avoid double-toggling across physics substeps
  const rawVtolToggle = occupied && Boolean(input.toggleSirenOrVtol);
  if (rawVtolToggle && !v.extra.prevVtolToggle && cfg.isVtol) {
    v.vtolMode = !v.vtolMode;
    if (v.vtolMode) {
      v.airThrottle = clamp(Math.max(v.airThrottle, 0.55), 0.45, 0.85);
      v.extra.rotorSpool = Math.max(v.extra.rotorSpool ?? 0, 0.78);
    } else {
      v.airThrottle = Math.max(v.airThrottle, 0.78);
      // Forward transition kick so jet catches lift cleanly
      if (!isGrounded && fwdSpeed < cfg.liftoffSpeed * 0.9) {
        const kick = Math.min(28, cfg.liftoffSpeed - Math.max(0, fwdSpeed));
        body.applyImpulse(
          { x: _fwd.x * kick * mass * 0.55, y: 2.0 * mass, z: _fwd.z * kick * mass * 0.55 },
          true
        );
      }
    }
    ctx.audio.playUiTick(v.vtolMode ? 760 : 540);
  }
  v.extra.prevVtolToggle = rawVtolToggle ? 1 : 0;

  const rawGearToggle = occupied && Boolean(input.toggleGear);
  if (rawGearToggle && !v.extra.prevGearToggle && !cfg.isHelicopter && agl > GEAR_TOGGLE_MIN_ALT) {
    v.gearDown = !v.gearDown;
    ctx.audio.playUiTick(v.gearDown ? 420 : 620);
  }
  v.extra.prevGearToggle = rawGearToggle ? 1 : 0;
  if (cfg.isHelicopter) {
    v.gearDown = true;
  }

  // Smooth VTOL <-> jet transition blend (0 = fixed-wing, 1 = rotor/VTOL hover)
  let vtolBlend = safeNum(v.extra.vtolBlend, cfg.isHelicopter ? 1 : 0);
  if (cfg.isHelicopter) {
    vtolBlend = 1;
    v.vtolMode = false;
  } else if (cfg.isVtol) {
    const targetBlend = v.vtolMode ? 1 : 0;
    const blendStep = 2.2 * safeDt;
    if (vtolBlend < targetBlend) vtolBlend = Math.min(targetBlend, vtolBlend + blendStep);
    else if (vtolBlend > targetBlend) vtolBlend = Math.max(targetBlend, vtolBlend - blendStep);
  } else {
    vtolBlend = 0;
    v.vtolMode = false;
  }
  v.extra.vtolBlend = vtolBlend;

  const inRotorMode = vtolBlend > 0.5;
  const godActive = Boolean(ctx.godMode.enabled);

  // Throttle & rotor spool management
  let rotorSpool = safeNum(v.extra.rotorSpool, 0);
  if (cfg.isHelicopter || v.vtolMode) {
    if (occupied) {
      const spoolRate = cfg.isVtol ? 1.85 : throttleIn > 0.05 || !isGrounded ? 1.65 : 0.9;
      rotorSpool = clamp(rotorSpool + spoolRate * safeDt, 0, 1);
    } else {
      rotorSpool = clamp(rotorSpool - 0.34 * safeDt, 0, 1);
    }
    v.airThrottle = occupied
      ? clamp(rotorSpool * (0.48 + 0.52 * clamp((throttleIn + 1) * 0.5, 0, 1)), 0, 1)
      : rotorSpool * 0.2;
  } else {
    rotorSpool = clamp(rotorSpool - 1.2 * safeDt, 0, 1);
    if (occupied) {
      if (throttleIn > 0.02) {
        v.airThrottle = clamp(v.airThrottle + throttleIn * 0.72 * safeDt, 0, 1);
      } else if (throttleIn < -0.02) {
        v.airThrottle = clamp(v.airThrottle + throttleIn * 0.92 * safeDt, 0, 1);
      }
      if (boostHeld && throttleIn >= -0.05) {
        v.airThrottle = clamp(v.airThrottle + 1.55 * safeDt, 0, 1);
      }
    } else {
      v.airThrottle = clamp(v.airThrottle - 0.45 * safeDt, 0, 1);
    }
  }
  v.extra.rotorSpool = rotorSpool;

  // Braking & afterburner/boost state
  const isBraking =
    occupied &&
    !inRotorMode &&
    (handbrake || (throttleIn < -0.1 && (isGrounded ? fwdSpeed > 0.6 : v.airThrottle < 0.16)));
  v.isBraking = isBraking;

  const canBoost =
    occupied &&
    boostHeld &&
    !isBraking &&
    (godActive || v.nitro > (v.isBoosting ? 0.01 : 0.06)) &&
    (inRotorMode ? rotorSpool > 0.55 : v.airThrottle > 0.22);
  v.isBoosting = canBoost;

  if (canBoost) {
    if (!godActive) {
      v.nitro = clamp(v.nitro - 0.11 * safeDt, 0, 1);
    }
  } else {
    v.nitro = clamp(v.nitro + 0.22 * safeDt, 0, 1);
  }

  // Telemetry RPM & gear readout ('GND' | 'VTOL' | 'FLY')
  if (cfg.isHelicopter) {
    v.rpm = clamp(rotorSpool * (0.55 + 0.45 * v.airThrottle) + (canBoost ? 0.1 : 0), 0, 1);
  } else if (cfg.isVtol && vtolBlend > 0.25) {
    v.rpm = clamp(
      rotorSpool * (0.48 + 0.46 * v.airThrottle) + (canBoost ? 0.14 : 0),
      0,
      1
    );
  } else {
    v.rpm = clamp(
      (occupied ? 0.14 : 0) + v.airThrottle * 0.72 + (canBoost ? 0.14 : 0),
      0,
      1
    );
  }

  if (agl < 0.75 && isOverSolidGround) {
    v.gear = 'GND';
  } else if (cfg.isVtol && vtolBlend > 0.5) {
    v.gear = 'VTOL';
  } else {
    v.gear = 'FLY';
  }

  // Step airborne weapons (active even when grounded if player fires)
  stepAircraftWeapons(v, safeDt, input, fwdSpeed, ctx);

  // Dynamically tune collider friction so landing gear rolls smoothly on runways
  if (v.collider) {
    let targetFriction: number;
    if (!occupied && speedMs < 1.5 && v.airThrottle < 0.05) {
      targetFriction = 0.75; // hold parked aircraft firmly on slopes/aprons
    } else if (!v.gearDown && !cfg.isHelicopter) {
      targetFriction = 0.65; // belly slide friction
    } else if (isBraking) {
      targetFriction = 0.52;
    } else if (cfg.isHelicopter && throttleIn <= 0.05 && isGrounded) {
      targetFriction = 0.62;
    } else {
      targetFriction = 0.035; // smooth low-drag rolling wheels
    }
    if (Math.abs(targetFriction - safeNum(v.extra.lastFriction, -1)) > 0.02) {
      v.collider.setFriction(targetFriction);
      v.extra.lastFriction = targetFriction;
    }
  }

  // If unoccupied, grounded, and practically stationary, allow Rapier to stay asleep
  if (!occupied && isGrounded && speedMs < 0.35 && v.airThrottle < 0.02) {
    return;
  }

  // Soft ceiling reduction factor above 585m
  const ceilingFactor =
    _pos.y > SOFT_CEILING_START
      ? clamp((SOFT_CEILING_Y - _pos.y) / (SOFT_CEILING_Y - SOFT_CEILING_START), 0, 1)
      : 1.0;

  // Compute local angular velocity for rate-based flight control
  _localAngVel.copy(_angVel).applyQuaternion(_invQuat);
  const curPitch = Math.asin(clamp(_fwd.y, -1, 1)); // + = nose up
  const curRoll = Math.atan2(_right.y, _up.y); // + = right wing up (banked left)

  _wingImpulse.set(0, 0, 0);
  _vtolImpulse.set(0, 0, 0);
  let wingTargetWx = 0;
  let wingTargetWy = 0;
  let wingTargetWz = 0;
  let vtolTargetWx = 0;
  let vtolTargetWy = 0;
  let vtolTargetWz = 0;

  const wingWeight = 1 - vtolBlend;

  // -------------------------------------------------------------------------
  // 1. FIXED-WING AERODYNAMICS
  // -------------------------------------------------------------------------
  if (wingWeight > 0.001) {
    const dryAccel = Math.max(8, spec.engineForce / mass);
    const boostAccel = Math.max(4, spec.nitroForce / mass);

    // Calibrate quadratic drag so dry full throttle cruises cleanly at cfg.cruiseSpeed
    const cLin = 0.045;
    const cruise2 = Math.max(100, cfg.cruiseSpeed * cfg.cruiseSpeed);
    const cQuad = Math.max(0.00035, (dryAccel - cLin * cfg.cruiseSpeed) / cruise2);

    let thrustAccel = v.airThrottle * dryAccel;
    if (canBoost) {
      // Calibrate boost so aircraft actually reaches cfg.maxSpeed smoothly
      const maxDrag = cLin * cfg.maxSpeed + cQuad * cfg.maxSpeed * cfg.maxSpeed;
      const neededBoost = Math.max(boostAccel, (maxDrag - dryAccel) * 1.12);
      thrustAccel += neededBoost;
    }

    // Reverse taxi on ground when holding S at low speed
    if (occupied && isGrounded && throttleIn < -0.15 && v.airThrottle <= 0.06 && fwdSpeed <= 0.8) {
      if (fwdSpeed > -8.5) {
        thrustAccel = throttleIn * Math.max(5.5, (spec.brakeForce / mass) * 0.65);
      } else {
        thrustAccel = 0;
      }
    }

    _wingImpulse.addScaledVector(_fwd, thrustAccel * safeDt);

    // Parasitic forward drag + extra airbrake/gear drag
    const gearDrag = !isGrounded && v.gearDown ? 0.08 : 0.0;
    const airbrakeDrag = !isGrounded && isBraking ? 1.15 : 0.0;
    const fwdDragAccel =
      (cLin + gearDrag + airbrakeDrag) * fwdSpeed + cQuad * fwdSpeed * Math.abs(fwdSpeed);
    _wingImpulse.addScaledVector(_fwd, -fwdDragAccel * safeDt);

    // Soft overspeed damping above target speed envelope
    const envelopeMax = canBoost ? cfg.maxSpeed : cfg.cruiseSpeed * 1.06;
    if (fwdSpeed > envelopeMax) {
      const excess = fwdSpeed - envelopeMax;
      _wingImpulse.addScaledVector(_fwd, -excess * 2.8 * safeDt);
    }

    // Ground rolling braking
    if (isGrounded && (isBraking || (!occupied && Math.abs(fwdSpeed) > 0.2))) {
      const brakeDecel = Math.max(10, spec.brakeForce / mass) * (handbrake ? 1.35 : 0.95);
      const stopDelta = clamp(-fwdSpeed, -brakeDecel * safeDt, brakeDecel * safeDt);
      _wingImpulse.addScaledVector(_fwd, stopDelta);
    }

    // Aerodynamic lift proportional to airspeed squared (normalized at cfg.liftoffSpeed)
    const speedRatio = clamp(Math.max(0, fwdSpeed) / cfg.liftoffSpeed, 0, 1.65);
    const liftFrac = Math.min(1.0, speedRatio * speedRatio);

    let aoa = 0;
    if (speedMs > 6) {
      aoa = clamp(-upSpeed / speedMs, -0.42, 0.52);
    }

    if (liftFrac > 0.005) {
      const cosPitch = Math.hypot(_fwd.x, _fwd.z);
      const cosBank = cosPitch > 0.08 ? clamp(_up.y / cosPitch, -1, 1) : 1.0;

      let liftG: number;
      if (cosBank >= 0.08) {
        // Balance pitch-projected gravity exactly while gently supporting 30-45 deg banked turns
        const bankHold = 0.65 / Math.max(0.42, cosBank) + 0.35;
        liftG = liftFrac * cosPitch * bankHold * (1.0 + Math.max(-0.2, aoa * 0.65));
      } else {
        // Inverted / steep knife-edge: keep aerobatics smooth without slamming downward
        liftG = liftFrac * cosPitch * 0.08;
      }

      // On the runway, keep wheels lightly planted until pilot rotates or passes Vr+18%
      if (isGrounded) {
        const rotating = pitchIn > 0.06 && fwdSpeed > cfg.liftoffSpeed * 0.8;
        if (rotating) {
          liftG = Math.max(liftG, clamp(1.06 + pitchIn * 0.28, 1.0, 1.34));
        } else if (fwdSpeed < cfg.liftoffSpeed * 1.18) {
          liftG = Math.min(liftG, 0.86);
        } else {
          liftG = Math.min(liftG, 1.1);
        }
      }

      liftG *= ceilingFactor;
      _wingImpulse.addScaledVector(_up, liftG * GRAVITY * safeDt);
    }

    // Align velocity toward nose (induced lateral & vertical wing drag) for crisp banked turns
    if (!isGrounded) {
      const latBlend = 1 - Math.exp(-cfg.wingAlignRate * (0.28 + 0.72 * liftFrac) * safeDt);
      const vertBlend = 1 - Math.exp(-cfg.wingAlignRate * 0.76 * liftFrac * safeDt);
      const shedRight = rightSpeed * latBlend;
      const shedUp = upSpeed * vertBlend;
      _wingImpulse.addScaledVector(_right, -shedRight);
      _wingImpulse.addScaledVector(_up, -shedUp);

      // Conserve part of shed slip energy into forward airspeed during high-speed turns
      if (fwdSpeed > cfg.liftoffSpeed * 0.75) {
        const redirected = (Math.abs(shedRight) + Math.abs(shedUp)) * 0.42;
        const maxAdd = Math.max(0, envelopeMax - fwdSpeed);
        _wingImpulse.addScaledVector(_fwd, Math.min(redirected, maxAdd * 0.25));
      }
    } else if (v.gearDown) {
      // Strong tire lateral grip while rolling on the runway
      const tireGrip = 1 - Math.exp(-spec.lateralGrip * safeDt);
      _wingImpulse.addScaledVector(_right, -rightSpeed * tireGrip);
    } else {
      // Belly sliding drag
      const slideGrip = 1 - Math.exp(-3.2 * safeDt);
      _wingImpulse.addScaledVector(_right, -rightSpeed * slideGrip);
      _wingImpulse.addScaledVector(_fwd, -fwdSpeed * (1 - Math.exp(-1.4 * safeDt)));
    }

    // Fixed-wing angular velocity targets
    const airAuth = clamp(0.32 + 0.68 * (Math.max(0, fwdSpeed) / cfg.liftoffSpeed), 0.32, 1.0);
    if (isGrounded) {
      const canRotate = fwdSpeed > cfg.liftoffSpeed * 0.55;
      if (pitchIn > 0.04 && canRotate) {
        const rotFrac = clamp((fwdSpeed - cfg.liftoffSpeed * 0.5) / (cfg.liftoffSpeed * 0.45), 0.25, 1.0);
        const desiredTakeoffPitch = 0.26 * pitchIn * rotFrac;
        wingTargetWx = clamp((desiredTakeoffPitch - curPitch) * 4.5, -0.5, cfg.pitchRate * 0.7);
      } else {
        // Keep nose wheel planted level on runway
        wingTargetWx = clamp(-curPitch * 5.2, -1.2, 1.2);
      }
      // Keep wings level on ground
      wingTargetWz = clamp(-curRoll * 6.0, -1.8, 1.8);

      // Nosewheel steering (with gentle pivot assist at low speed so players can line up easily)
      if (Math.abs(steerIn) > 0.01) {
        const dirSign = fwdSpeed < -0.5 ? -1 : 1;
        const rollSpeedFactor = clamp(Math.abs(fwdSpeed) / 5.0, 0.32, 1.0);
        const highSpeedFade = clamp(1.0 - Math.max(0, Math.abs(fwdSpeed) - 35) / 90, 0.42, 1.0);
        wingTargetWy = steerIn * spec.maxSteer * 2.1 * dirSign * rollSpeedFactor * highSpeedFade;
      }
    } else {
      wingTargetWx = pitchIn * cfg.pitchRate * airAuth;
      wingTargetWz = rollIn * cfg.rollRate * airAuth;
      wingTargetWy = steerIn * cfg.yawRate * airAuth;

      // Coordinated bank-to-turn yaw (right.y > 0 means banked left -> yaw left +Y)
      if (_up.y > 0.15 && Math.abs(_right.y) > 0.08) {
        const coordYaw = _right.y * 0.58 * clamp(liftFrac, 0.15, 1.0);
        wingTargetWy += coordYaw * _up.y;
        wingTargetWx += Math.abs(_right.y) * 0.12 * clamp(liftFrac, 0.2, 1.0);
      }

      // Gentle auto-level when roughly upright and controls are neutral
      if (Math.abs(rollIn) < 0.05 && _up.y > 0.35 && Math.abs(curRoll) < 1.15) {
        wingTargetWz -= curRoll * cfg.autoLevelRoll * clamp(speedRatio, 0.25, 1.0);
      }
      if (Math.abs(pitchIn) < 0.05 && _up.y > 0.42 && fwdSpeed > cfg.liftoffSpeed * 0.85) {
        wingTargetWx -= curPitch * cfg.autoLevelPitch;
      }

      // Gentle stall recovery nose-drop when flying slowly with neutral/high pitch
      if (fwdSpeed < cfg.liftoffSpeed * 0.68 && _up.y > 0.1) {
        const stallFrac = clamp(1 - Math.max(0, fwdSpeed) / (cfg.liftoffSpeed * 0.68), 0, 1);
        wingTargetWx -= stallFrac * 0.55;
      }
    }
  }

  // -------------------------------------------------------------------------
  // 2. HELICOPTER & VTOL HOVER FLIGHT
  // -------------------------------------------------------------------------
  if (vtolBlend > 0.001) {
    const collective = occupied ? throttleIn : -0.25;
    const groundedIdle = isGrounded && collective <= 0.03;

    if (!groundedIdle && rotorSpool > 0.12) {
      const boostMult = canBoost ? 1.38 : 1.0;
      const tiltComp = _up.y > 0.2 ? clamp(1 / Math.max(0.55, _up.y), 1.0, 1.85) : 1.0;
      const hoverAccel = GRAVITY * tiltComp * rotorSpool * ceilingFactor;

      const collectAccel =
        collective >= 0
          ? collective * cfg.vtolClimbAccel * boostMult * ceilingFactor
          : collective * cfg.vtolDescendAccel;

      const totalLift = Math.max(0, hoverAccel + collectAccel);
      _vtolImpulse.addScaledVector(_up, totalLift * safeDt);

      // Extra forward surge when holding Shift & pitching forward in VTOL/heli
      if (canBoost) {
        _flatFwd.set(_fwd.x, 0, _fwd.z);
        const fLen = _flatFwd.length();
        if (fLen > 1e-4) {
          _flatFwd.multiplyScalar(1 / fLen);
          const surge = cfg.vtolClimbAccel * 0.55;
          _vtolImpulse.addScaledVector(_flatFwd, surge * safeDt);
        }
      }

      // Vertical hover-assist damping (neutral W/S holds steady altitude!)
      if (occupied && Math.abs(collective) < 0.08 && !isGrounded) {
        const hoverDamp = 1 - Math.exp(-3.0 * safeDt);
        _vtolImpulse.y -= _vel.y * hoverDamp;
      } else {
        const maxClimb = canBoost ? 34 : 26;
        const maxSink = -24;
        if (_vel.y > maxClimb) _vtolImpulse.y -= (_vel.y - maxClimb) * 4.5 * safeDt;
        else if (_vel.y < maxSink) _vtolImpulse.y -= (_vel.y - maxSink) * 4.5 * safeDt;
      }

      // Horizontal air drag (low while tilting for responsive ~230+ km/h cruise; stronger when neutral to hover-brake)
      const cyclicActive = Math.abs(pitchIn) > 0.06 || Math.abs(rollIn) > 0.06;
      const hDragRate = cyclicActive ? 0.22 : 1.45;
      const hDamp = 1 - Math.exp(-hDragRate * safeDt);
      _vtolImpulse.x -= _vel.x * hDamp;
      _vtolImpulse.z -= _vel.z * hDamp;

      // Soft horizontal speed cap
      const hSpeed = Math.hypot(_vel.x, _vel.z);
      const hCap = cfg.vtolMaxSpeed * (canBoost ? 1.2 : 1.0);
      if (hSpeed > hCap && hSpeed > 1e-4) {
        const excess = (hSpeed - hCap) * 3.5 * safeDt;
        _vtolImpulse.x -= (_vel.x / hSpeed) * excess;
        _vtolImpulse.z -= (_vel.z / hSpeed) * excess;
      }
    } else if (isGrounded) {
      // Settle smoothly on skids/gear without drifting
      const gDamp = 1 - Math.exp(-5.0 * safeDt);
      _vtolImpulse.x -= _vel.x * gDamp;
      _vtolImpulse.z -= _vel.z * gDamp;
    } else {
      // Unoccupied falling heli: gentle autorotation drag
      const autoDamp = 1 - Math.exp(-0.9 * safeDt);
      _vtolImpulse.x -= _vel.x * autoDamp;
      _vtolImpulse.y -= Math.min(0, _vel.y) * (1 - Math.exp(-1.2 * safeDt));
      _vtolImpulse.z -= _vel.z * autoDamp;
    }

    // Cyclic pitch/roll tilt controller with smooth self-leveling when neutral
    if (groundedIdle || !occupied) {
      vtolTargetWx = clamp(-curPitch * 5.0, -1.5, 1.5);
      vtolTargetWz = clamp(-curRoll * 5.0, -1.5, 1.5);
      vtolTargetWy = occupied ? steerIn * cfg.vtolYawRate * 0.25 : 0;
    } else {
      const targetPitch = pitchIn * cfg.vtolMaxTiltPitch;
      const targetRoll = rollIn * cfg.vtolMaxTiltRoll;
      const pitchGain = Math.abs(pitchIn) > 0.05 ? 4.8 : 3.4;
      const rollGain = Math.abs(rollIn) > 0.05 ? 5.2 : 3.6;
      vtolTargetWx = clamp((targetPitch - curPitch) * pitchGain, -2.4, 2.4);
      vtolTargetWz = clamp((targetRoll - curRoll) * rollGain, -2.8, 2.8);
      vtolTargetWy = steerIn * cfg.vtolYawRate;
    }
  }

  // Combine velocity deltas (per unit mass -> multiply by mass for Rapier impulse)
  _impulse
    .copy(_wingImpulse)
    .multiplyScalar(wingWeight)
    .addScaledVector(_vtolImpulse, vtolBlend);

  // Smooth touchdown suspension damper when close to ground (prevents bouncing wildly)
  if (isOverSolidGround && agl < spec.suspensionRest + 0.12 && _up.y > 0.5) {
    if (_vel.y < -0.5) {
      const absorb = v.gearDown ? 6.5 : 4.2;
      _impulse.y += Math.min(-_vel.y * 0.72, -_vel.y * absorb * safeDt);
    }
  }

  // Ocean splash / buoyancy cushion so aircraft never plunge endlessly into the void
  const waveY = ctx.ocean.sampleWaveHeight(_pos.x, _pos.z);
  const submerge = waveY - bottomY;
  if (submerge > 0 && !isOverSolidGround) {
    const subRatio = clamp(submerge / Math.max(1.2, hy * 1.4), 0, 1.6);
    _impulse.y += GRAVITY * 1.55 * subRatio * safeDt;
    const wDamp = 1 - Math.exp(-2.6 * subRatio * safeDt);
    _impulse.x -= _vel.x * wDamp;
    _impulse.y -= _vel.y * (1 - Math.exp(-3.4 * subRatio * safeDt));
    _impulse.z -= _vel.z * wDamp;
  }

  // Soft ceiling enforcement at y = 640
  if (_pos.y > SOFT_CEILING_Y) {
    const over = _pos.y - SOFT_CEILING_Y;
    _impulse.y -= (over * 6.5 + Math.max(0, _vel.y) * 3.8) * safeDt;
  } else if (_pos.y > SOFT_CEILING_START && _vel.y > 0) {
    const t = (_pos.y - SOFT_CEILING_START) / (SOFT_CEILING_Y - SOFT_CEILING_START);
    _impulse.y -= _vel.y * t * 2.5 * safeDt;
  }

  // World bounds gentle nudge back inside the expanded playable region
  if (_pos.x > WORLD_BOUND_X_SOFT) {
    const over = _pos.x - WORLD_BOUND_X_SOFT;
    const push = _pos.x > WORLD_BOUND_X_MAX ? 26 + (_pos.x - WORLD_BOUND_X_MAX) * 2.6 : over * 0.55;
    _impulse.x -= (push + Math.max(0, _vel.x) * 1.8) * safeDt;
  } else if (_pos.x < -WORLD_BOUND_X_SOFT) {
    const over = -WORLD_BOUND_X_SOFT - _pos.x;
    const push = _pos.x < -WORLD_BOUND_X_MAX ? 26 + (-WORLD_BOUND_X_MAX - _pos.x) * 2.6 : over * 0.55;
    _impulse.x += (push + Math.max(0, -_vel.x) * 1.8) * safeDt;
  }

  if (_pos.z > WORLD_BOUND_Z_MAX_SOFT) {
    const over = _pos.z - WORLD_BOUND_Z_MAX_SOFT;
    const push = _pos.z > WORLD_BOUND_Z_MAX ? 26 + (_pos.z - WORLD_BOUND_Z_MAX) * 2.6 : over * 0.55;
    _impulse.z -= (push + Math.max(0, _vel.z) * 1.8) * safeDt;
  } else if (_pos.z < WORLD_BOUND_Z_MIN_SOFT) {
    const over = WORLD_BOUND_Z_MIN_SOFT - _pos.z;
    const push = _pos.z < WORLD_BOUND_Z_MIN ? 26 + (WORLD_BOUND_Z_MIN - _pos.z) * 2.6 : over * 0.55;
    _impulse.z += (push + Math.max(0, -_vel.z) * 1.8) * safeDt;
  }

  // Apply linear impulse (NaN-guarded)
  const ix = safeNum(_impulse.x * mass);
  const iy = safeNum(_impulse.y * mass);
  const iz = safeNum(_impulse.z * mass);
  if (ix * ix + iy * iy + iz * iz > 1e-6) {
    body.applyImpulse({ x: ix, y: iy, z: iz }, true);
  }

  // Blend angular velocity toward target flight rates in body-local space
  const targetWx = wingTargetWx * wingWeight + vtolTargetWx * vtolBlend;
  const targetWy = wingTargetWy * wingWeight + vtolTargetWy * vtolBlend;
  const targetWz = wingTargetWz * wingWeight + vtolTargetWz * vtolBlend;

  const angResp = cfg.angResponse * wingWeight + 6.8 * vtolBlend;
  const angAlpha = 1 - Math.exp(-angResp * safeDt);

  // If unoccupied in midair, preserve spin slightly while gently damping
  if (occupied || isGrounded) {
    _localAngVel.x += (targetWx - _localAngVel.x) * angAlpha;
    _localAngVel.y += (targetWy - _localAngVel.y) * angAlpha;
    _localAngVel.z += (targetWz - _localAngVel.z) * angAlpha;
  } else {
    const damp = Math.exp(-2.2 * safeDt);
    _localAngVel.multiplyScalar(damp);
  }

  // Clamp peak angular speed to avoid extreme collision tumbling
  const angMagSq = _localAngVel.lengthSq();
  if (angMagSq > 5.5 * 5.5) {
    _localAngVel.multiplyScalar(5.5 / Math.sqrt(angMagSq));
  }

  _angVel.copy(_localAngVel).applyQuaternion(_quat);
  body.setAngvel(
    {
      x: safeNum(_angVel.x),
      y: safeNum(_angVel.y),
      z: safeNum(_angVel.z),
    },
    true
  );

  // Keep slight belly-slide damage when scraping runway with gear retracted
  if (
    isGrounded &&
    !v.gearDown &&
    !cfg.isHelicopter &&
    speedMs > 8 &&
    !(ctx.godMode.enabled && ctx.godMode.vehicleInvulnerability)
  ) {
    v.health = Math.max(0, v.health - speedMs * 2.4 * safeDt);
  }
}

export function updateAircraftVehicleVisuals(
  v: VehicleInstance,
  dt: number,
  input: VehicleControlInput | null,
  ctx: VehiclePhysicsContext
): void {
  const safeDt = Number.isFinite(dt) ? clamp(dt, 0, 0.05) : 0;
  if (safeDt <= 0) return;

  if (v.isDestroyed) {
    v.isBoosting = false;
    v.airThrottle = 0;
    for (let i = 0; i < v.pivots.afterburners.length; i++) {
      const ab = v.pivots.afterburners[i];
      const children = getAfterburnerFlameChildren(ab);
      if (children) {
        for (let c = 1; c < children.length; c++) children[c].visible = false;
      } else {
        ab.visible = false;
      }
    }
    return;
  }

  const cfg = getTuning(v);
  const pivots = v.pivots;
  const vfxTime = safeNum(v.extra.vfxTime, 0) + safeDt;
  v.extra.vfxTime = vfxTime;

  const rotorSpool = safeNum(v.extra.rotorSpool, 0);
  const vtolBlend = safeNum(v.extra.vtolBlend, cfg.isHelicopter ? 1 : 0);
  const occupied = input !== null;

  // 1. Spin propellers (stunt_plane, cargo_turboprop) around local Z
  if (pivots.propellers.length > 0) {
    const propRate =
      (occupied ? 7.5 : 0) +
      v.airThrottle * 52 +
      (v.isBoosting ? 18 : 0) +
      v.speedMs * 0.22;
    if (propRate > 0.05) {
      for (let i = 0; i < pivots.propellers.length; i++) {
        pivots.propellers[i].rotation.z += safeDt * propRate;
      }
    }
  }

  // 2. Spin helicopter rotors (Rotor_Main around Y, Rotor_Tail around X)
  if (pivots.rotorMain) {
    const mainRate = rotorSpool * (28 + v.airThrottle * 14) + (v.isBoosting ? 6 : 0);
    if (mainRate > 0.05) {
      pivots.rotorMain.rotation.y += safeDt * mainRate;
    }
  }
  if (pivots.rotorTail) {
    const yawBoost = input ? Math.abs(input.steer) * 14 : 0;
    const tailRate = rotorSpool * (42 + yawBoost);
    if (tailRate > 0.05) {
      pivots.rotorTail.rotation.x += safeDt * tailRate;
    }
  }

  // 3. Chin cannon recoil animation on attack_heli
  if (pivots.cannonBarrel) {
    const barrel = pivots.cannonBarrel;
    if (barrel.userData.baseZ === undefined) {
      barrel.userData.baseZ = barrel.position.z;
    }
    let recoil = safeNum(v.extra.cannonRecoil, 0);
    if (recoil > 0.001) {
      recoil = Math.max(0, recoil - safeDt * 12.0);
      v.extra.cannonRecoil = recoil;
      const kickSign = v.extra.meshFlipped ? -1 : 1; // barrel extends +Z on flipped procedural model
      barrel.position.z = (barrel.userData.baseZ as number) + kickSign * recoil * 0.24;
    } else if (barrel.position.z !== (barrel.userData.baseZ as number)) {
      barrel.position.z = barrel.userData.baseZ as number;
    }
  }

  // 4. Afterburner nozzle vectoring (VTOL) & flame length/visibility pulsing
  const throttle = clamp(v.airThrottle, 0, 1);
  const flameActive = v.isBoosting || throttle > 0.08;
  const baseFlameLen = v.isBoosting
    ? 1.75
    : flameActive
      ? 0.28 + throttle * 0.85
      : 0.0;
  const vecSign = v.extra.meshFlipped ? -1 : 1; // flames point local -Z on flipped model

  for (let i = 0; i < pivots.afterburners.length; i++) {
    const ab = pivots.afterburners[i];

    if (cfg.isVtol) {
      ab.rotation.x = vecSign * vtolBlend * (Math.PI * 0.45);
    }

    const flicker =
      Math.sin(vfxTime * 58 + i * 2.1) * (v.isBoosting ? 0.28 : 0.1) +
      Math.sin(vfxTime * 91 + i * 3.7) * (v.isBoosting ? 0.12 : 0.04);
    const lenScale = flameActive ? Math.max(0.18, baseFlameLen + flicker) : 0;
    const widthScale = v.isBoosting ? 1.18 + flicker * 0.18 : 0.82 + throttle * 0.22;

    const children = getAfterburnerFlameChildren(ab);
    if (children) {
      // Keep metallic nozzle shroud (children[0]) visible & unscaled; animate flame meshes only
      ab.visible = true;
      for (let c = 1; c < children.length; c++) {
        const flame = children[c];
        if (flame.userData.baseZ === undefined) {
          flame.userData.baseZ = flame.position.z;
        }
        flame.visible = flameActive;
        if (flameActive) {
          // Circular afterburners (vtol_jumpjet, carrier_fighter) use CylinderGeometry rotated PI/2 around X (length = local Y)
          if (Math.abs(flame.rotation.x) > 0.5) {
            flame.scale.set(widthScale, lenScale, widthScale);
          } else {
            flame.scale.set(widthScale, widthScale, lenScale);
          }
          flame.position.z = (flame.userData.baseZ as number) * (0.35 + 0.65 * lenScale);
        }
      }
    } else {
      // Fallback for custom GLB afterburner flame-only nodes
      ab.visible = lenScale > 0.08;
      if (ab.visible) {
        ab.scale.set(widthScale, widthScale, lenScale);
      }
    }
  }

  // 5. Retractable landing gear animation (v.gearProgress 1 -> 0)
  if (!cfg.isHelicopter) {
    const targetGear = v.gearDown ? 1 : 0;
    const gearStep = 1.25 * safeDt;
    if (v.gearProgress < targetGear) {
      v.gearProgress = Math.min(targetGear, v.gearProgress + gearStep);
    } else if (v.gearProgress > targetGear) {
      v.gearProgress = Math.max(targetGear, v.gearProgress - gearStep);
    }

    const prog = clamp(v.gearProgress, 0, 1);
    const ease = prog * prog * (3 - 2 * prog);
    // VehicleManager wraps procedural gear meshes in upper-attachment pivots, so a modest tuck stays inside the belly
    const tuckOffset = Math.min(0.42, v.spec.halfExtents[1] * 0.22);
    const visible = prog >= 0.08;

    for (let i = 0; i < v.landingGearMeshes.length; i++) {
      const m = v.landingGearMeshes[i];
      if (m.userData.airGearInit === undefined) {
        m.userData.airGearInit = true;
        m.userData.baseY = m.position.y;
        m.userData.baseSX = m.scale.x || 1;
        m.userData.baseSY = m.scale.y || 1;
        m.userData.baseSZ = m.scale.z || 1;
      }
      m.visible = visible;
      if (visible) {
        const sx = m.userData.baseSX as number;
        const sy = m.userData.baseSY as number;
        const sz = m.userData.baseSZ as number;
        const xyFactor = 0.42 + 0.58 * ease;
        m.scale.set(sx * xyFactor, sy * Math.max(0.05, ease), sz * xyFactor);
        m.position.y = (m.userData.baseY as number) + (1 - ease) * tuckOffset;
      }
    }
  } else {
    v.gearProgress = 1;
  }

  // 6. Exhaust / afterburner / wingtip contrail smoke (throttled by ctx.particleScale)
  const pScale = clamp(ctx.particleScale, 0.2, 1.0);
  const fxAccum = safeNum(v.extra.fxAccum, 0) + safeDt;
  const fxInterval = (v.isBoosting ? 0.05 : 0.14) / pScale;

  if (fxAccum >= fxInterval) {
    v.extra.fxAccum = 0;
    if (cfg.isVtol && vtolBlend > 0.05) {
      const ang = vtolBlend * (Math.PI * 0.45);
      _fxDir.set(0, -Math.sin(ang), Math.cos(ang)).applyQuaternion(v.root.quaternion);
    } else {
      _fxDir.set(0, 0, 1).applyQuaternion(v.root.quaternion); // aft direction in world space
    }

    if (v.isBoosting && pivots.afterburners.length > 0) {
      for (let i = 0; i < pivots.afterburners.length; i++) {
        pivots.afterburners[i].getWorldPosition(_fxPos);
        _fxPos.addScaledVector(_fxDir, 1.15);
        ctx.vfx.spawnSmoke(_fxPos, 0xdce4ec, 0.45, 2.3, 0.65);
        if (Math.random() < 0.65 * pScale) {
          ctx.vfx.spawnNitroFlame(_fxPos, _fxDir);
        }
      }
    } else if (
      !cfg.isHelicopter &&
      (v.isBoosting || (throttle > 0.85 && v.speedMs > 95 && v.altitudeM > 12))
    ) {
      // Faint wingtip contrails at high speed
      _flatRight.set(1, 0, 0).applyQuaternion(v.root.quaternion);
      _flatFwd.set(0, 1, 0).applyQuaternion(v.root.quaternion); // reused scratch for up
      for (const side of [-1, 1]) {
        if (Math.random() > pScale) continue;
        _fxPos
          .copy(v.root.position)
          .addScaledVector(_flatRight, side * cfg.wingtipSpan)
          .addScaledVector(_flatFwd, cfg.wingtipY)
          .addScaledVector(_fxDir, cfg.wingtipZ);
        ctx.vfx.spawnSmoke(_fxPos, 0xe8eff5, 0.35, 1.85, 0.72);
      }
    }

    // Belly-slide sparks when scraping ground without landing gear
    if (v.altitudeM < 0.55 && !v.gearDown && !cfg.isHelicopter && v.speedMs > 7) {
      _fxPos.copy(v.root.position);
      _fxPos.y -= v.spec.halfExtents[1] * 0.85;
      ctx.vfx.spawnSparks(_fxPos, WORLD_UP, Math.max(2, Math.round(5 * pScale)), 0xffcf70);
    }
  } else {
    v.extra.fxAccum = fxAccum;
  }

  // 7. Subtle rotor-wash / VTOL downwash dust when hovering low over ground
  if ((cfg.isHelicopter || (cfg.isVtol && vtolBlend > 0.5)) && rotorSpool > 0.65 && v.altitudeM < 5.5) {
    const dustAccum = safeNum(v.extra.dustAccum, 0) + safeDt;
    const dustInterval = 0.095 / pScale;
    if (dustAccum >= dustInterval) {
      v.extra.dustAccum = 0;
      const ang = Math.random() * Math.PI * 2;
      const rad = 2.0 + Math.random() * 3.2;
      _fxPos.set(
        v.root.position.x + Math.cos(ang) * rad,
        Math.max(WORLD.OCEAN_LEVEL + 0.1, v.root.position.y - v.spec.halfExtents[1] - v.altitudeM + 0.25),
        v.root.position.z + Math.sin(ang) * rad
      );
      const isWater = _fxPos.y <= WORLD.OCEAN_LEVEL + 0.35;
      ctx.vfx.spawnSmoke(_fxPos, isWater ? 0xdff4ff : 0xc8c2b4, 0.9, 3.6, 0.75);
    } else {
      v.extra.dustAccum = dustAccum;
    }
  }
}

export function updateAircraftProjectiles(
  dt: number,
  ctx: VehiclePhysicsContext
): void {
  if (!projectilePool) return;
  const safeDt = Number.isFinite(dt) ? clamp(dt, 0, 0.05) : 0;
  if (safeDt <= 0) return;

  const pScale = clamp(ctx.particleScale, 0.25, 1.0);
  const smokeInterval = 0.022 / pScale;

  for (let i = 0; i < projectilePool.length; i++) {
    const slot = projectilePool[i];
    if (!slot.active) continue;

    slot.age += safeDt;

    // Rocket motor thrust + slight ballistic drop
    const speed = slot.vel.length();
    if (speed > 1e-4 && speed < slot.maxSpeed) {
      const nextSpeed = Math.min(slot.maxSpeed, speed + slot.accel * safeDt);
      slot.vel.multiplyScalar(nextSpeed / speed);
    }
    slot.vel.y -= slot.gravity * safeDt;

    const curSpeed = slot.vel.length();
    const stepDist = curSpeed * safeDt;
    if (curSpeed > 1e-4) {
      _projDir.copy(slot.vel).multiplyScalar(1 / curSpeed);
    } else {
      _projDir.set(0, -1, 0);
    }

    // Safely exclude firing aircraft body if it still exists in Rapier
    const ownerBody =
      slot.ownerHandle >= 0
        ? ctx.physics.world.getRigidBody(slot.ownerHandle) ?? undefined
        : undefined;

    const hit = ctx.physics.castRay(
      slot.pos,
      _projDir,
      stepDist + 0.65,
      ownerBody,
      WEAPON_RAY_MASK,
      true
    );

    if (hit) {
      detonateProjectile(slot, hit.point, ctx, hit.tag?.material === 'water');
      continue;
    }

    slot.pos.addScaledVector(slot.vel, safeDt);
    slot.mesh.position.copy(slot.pos);
    slot.mesh.lookAt(
      slot.pos.x + _projDir.x,
      slot.pos.y + _projDir.y,
      slot.pos.z + _projDir.z
    );

    // Smoke trail
    slot.smokeAccum += safeDt;
    if (slot.smokeAccum >= smokeInterval) {
      slot.smokeAccum = 0;
      _projSmoke.copy(slot.pos).addScaledVector(_projDir, -0.9);
      const smokeCol = slot.kind === 'missile' ? 0xe5e9ee : 0xd2d7de;
      ctx.vfx.spawnSmoke(_projSmoke, smokeCol, 0.36, 2.25, 0.88);
    }

    // Water splash check
    const waveY = ctx.ocean.sampleWaveHeight(slot.pos.x, slot.pos.z);
    if (slot.pos.y <= waveY) {
      slot.pos.y = waveY;
      detonateProjectile(slot, slot.pos, ctx, true);
      continue;
    }

    // Lifetime expiration (detonate in air) or far out-of-bounds cleanup (silent)
    if (
      Math.abs(slot.pos.x) > WORLD_BOUND_X_MAX + 400 ||
      slot.pos.z > WORLD_BOUND_Z_MAX + 400 ||
      slot.pos.z < WORLD_BOUND_Z_MIN - 400 ||
      slot.pos.y > SOFT_CEILING_Y + 180
    ) {
      slot.active = false;
      slot.mesh.visible = false;
    } else if (slot.age >= slot.maxLife) {
      detonateProjectile(slot, slot.pos, ctx, false);
    }
  }
}
