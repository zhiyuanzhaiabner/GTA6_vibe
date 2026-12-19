import * as THREE from 'three';
import { COLLISION_GROUPS, makeCollisionGroups, WORLD } from '../core/config';
import type { DestructibleProp } from '../world/destructibles';
import type { VehicleControlInput, VehicleInstance, VehiclePhysicsContext } from './vehicleTypes';

const WORLD_UP = new THREE.Vector3(0, 1, 0);

// Suspension rays exclude the player capsule and sensors so wheels never push off the player or water plane.
const SUSPENSION_FILTER_GROUPS = makeCollisionGroups(
  COLLISION_GROUPS.VEHICLE,
  COLLISION_GROUPS.WORLD |
    COLLISION_GROUPS.VEHICLE |
    COLLISION_GROUPS.TRAFFIC |
    COLLISION_GROUPS.DESTRUCTIBLE |
    COLLISION_GROUPS.DEBRIS
);

const WEAPON_FILTER_GROUPS = makeCollisionGroups(
  COLLISION_GROUPS.VEHICLE,
  COLLISION_GROUPS.WORLD |
    COLLISION_GROUPS.VEHICLE |
    COLLISION_GROUPS.TRAFFIC |
    COLLISION_GROUPS.DESTRUCTIBLE |
    COLLISION_GROUPS.DEBRIS
);

const TANK_TRACK_OFFSETS: ReadonlyArray<readonly [number, number]> = [
  [-0.78, -0.67], // front-left
  [0.78, -0.67], // front-right
  [-0.78, 0.0], // mid-left
  [0.78, 0.0], // mid-right
  [-0.78, 0.67], // rear-left
  [0.78, 0.67], // rear-right
];

const FALLBACK_HUMVEE_WHEELS: ReadonlyArray<{ x: number; z: number; isFront: boolean; isLeft: boolean }> = [
  { x: -0.88, z: -0.62, isFront: true, isLeft: true },
  { x: 0.88, z: -0.62, isFront: true, isLeft: false },
  { x: -0.88, z: 0.62, isFront: false, isLeft: true },
  { x: 0.88, z: 0.62, isFront: false, isLeft: false },
];

const TANK_CANNON_COOLDOWN = 1.4;
const TANK_CANNON_RANGE = 320;
const TANK_CANNON_EXPLOSION_RADIUS = 16;
const TANK_CANNON_EXPLOSION_FORCE = 68000;
const TANK_CANNON_SCORCH_RADIUS = 5.2;
const TANK_MUZZLE_LOCAL_Z = 5.56;
const TANK_RECOIL_DIST = 0.45;
const TANK_PROP_CRUSH_RADIUS = 4.2;
const TANK_CAR_CRUSH_RADIUS = 4.4;

const HUMVEE_MG_COOLDOWN = 0.1;
const HUMVEE_MG_RANGE = 240;
const HUMVEE_MG_SPREAD = 0.008;
const HUMVEE_MG_DAMAGE = 55;
const HUMVEE_MG_IMPULSE = 480;
const HUMVEE_MUZZLE_LOCAL_Y = 0.02;
const HUMVEE_MUZZLE_LOCAL_Z = 1.45;
const HUMVEE_RECOIL_DIST = 0.1;

// Module-level scratch objects (zero per-frame GC allocations)
const tmpPos = new THREE.Vector3();
const tmpQuat = new THREE.Quaternion();
const tmpLinVel = new THREE.Vector3();
const tmpAngVel = new THREE.Vector3();
const tmpForward = new THREE.Vector3();
const tmpRight = new THREE.Vector3();
const tmpUp = new THREE.Vector3();
const tmpDown = new THREE.Vector3();
const tmpLocal = new THREE.Vector3();
const tmpWorldR = new THREE.Vector3();
const tmpRayOrigin = new THREE.Vector3();
const tmpPointVel = new THREE.Vector3();
const tmpApplyPt = new THREE.Vector3();
const tmpWheelFwd = new THREE.Vector3();
const tmpWheelRight = new THREE.Vector3();
const tmpImpulse = new THREE.Vector3();
const tmpTorque = new THREE.Vector3();
const tmpAxis = new THREE.Vector3();
const tmpDir = new THREE.Vector3();
const tmpMuzzlePos = new THREE.Vector3();
const tmpMuzzleBase = new THREE.Vector3();
const tmpFireDir = new THREE.Vector3();
const tmpHitPoint = new THREE.Vector3();
const tmpSavedPos = new THREE.Vector3();
const tmpSavedQuat = new THREE.Quaternion();
const tmpEuler = new THREE.Euler(0, 0, 0, 'YXZ');
const tmpAuxQuat = new THREE.Quaternion();
const tmpSmokePos = new THREE.Vector3();
const tmpBackDir = new THREE.Vector3();

function clamp(val: number, min: number, max: number): number {
  return val < min ? min : val > max ? max : val;
}

function wrapAngle(rad: number): number {
  if (!Number.isFinite(rad)) return 0;
  let a = (rad + Math.PI) % (Math.PI * 2);
  if (a < 0) a += Math.PI * 2;
  return a - Math.PI;
}

function readBodyBasis(v: VehicleInstance): number {
  const t = v.body.translation();
  const r = v.body.rotation();
  const lv = v.body.linvel();
  const av = v.body.angvel();

  tmpPos.set(t.x, t.y, t.z);
  tmpQuat.set(r.x, r.y, r.z, r.w);
  if (tmpQuat.lengthSq() < 1e-8) {
    tmpQuat.identity();
  } else {
    tmpQuat.normalize();
  }
  tmpLinVel.set(lv.x, lv.y, lv.z);
  tmpAngVel.set(av.x, av.y, av.z);

  // Unified VehicleInstance local axes: forward = -Z, right = +X, up = +Y
  tmpForward.set(0, 0, -1).applyQuaternion(tmpQuat);
  tmpRight.set(1, 0, 0).applyQuaternion(tmpQuat);
  tmpUp.set(0, 1, 0).applyQuaternion(tmpQuat);
  tmpDown.copy(tmpUp).negate();

  const rawMass = v.body.mass();
  return Number.isFinite(rawMass) && rawMass > 1 ? rawMass : Math.max(10, v.spec.mass);
}

function updateTurretAim(v: VehicleInstance, input: VehicleControlInput | null): void {
  if (!input) return;
  if (Number.isFinite(input.aimDeltaX) && input.aimDeltaX !== 0) {
    v.turretYaw = wrapAngle(v.turretYaw - input.aimDeltaX * 0.003);
  }
  if (Number.isFinite(input.aimDeltaY) && input.aimDeltaY !== 0) {
    v.cannonPitch = clamp(v.cannonPitch - input.aimDeltaY * 0.0025, -0.18, 0.55);
  }
}

function applyTurretPivotTransforms(v: VehicleInstance, recoilDist: number): void {
  const flipped = v.extra.meshFlipped === 1;
  const barrelSign = flipped ? 1 : -1;
  const turret = v.pivots.turret;
  if (turret) {
    turret.rotation.y = v.turretYaw;
  }
  const barrel = v.pivots.cannonBarrel;
  if (barrel) {
    if (v.extra.cannonBaseZInit !== 1) {
      v.extra.cannonBaseZ = barrel.position.z;
      v.extra.cannonBaseZInit = 1;
    }
    // On +Z-forward flipped models, rotation.x = -pitch elevates the barrel upward.
    barrel.rotation.x = -barrelSign * v.cannonPitch;
    const recoil = v.extra.recoil ?? 0;
    barrel.position.z = (v.extra.cannonBaseZ ?? barrel.position.z) - barrelSign * recoil * recoilDist;
  }
}

/**
 * Computes world-space muzzle tip position and normalized firing direction using the
 * current Rapier rigid body transform (saving/restoring v.root so interpolation is untouched).
 */
function computeMuzzleTransform(
  v: VehicleInstance,
  localTipY: number,
  localTipZ: number,
  recoilDist: number,
  outPos: THREE.Vector3,
  outDir: THREE.Vector3
): void {
  const flipped = v.extra.meshFlipped === 1;
  const barrelSign = flipped ? 1 : -1;
  const barrel = v.pivots.cannonBarrel;

  if (barrel) {
    tmpSavedPos.copy(v.root.position);
    tmpSavedQuat.copy(v.root.quaternion);
    v.root.position.copy(tmpPos);
    v.root.quaternion.copy(tmpQuat);
    applyTurretPivotTransforms(v, recoilDist);
    v.root.updateMatrixWorld(true);

    tmpMuzzleBase.set(0, localTipY, 0);
    barrel.localToWorld(tmpMuzzleBase);
    outPos.set(0, localTipY, barrelSign * localTipZ);
    barrel.localToWorld(outPos);
    outDir.copy(outPos).sub(tmpMuzzleBase);
    if (outDir.lengthSq() < 1e-6) {
      outDir.copy(tmpForward);
    } else {
      outDir.normalize();
    }

    v.root.position.copy(tmpSavedPos);
    v.root.quaternion.copy(tmpSavedQuat);
    v.root.updateMatrixWorld(true);
    return;
  }

  // Fallback when a GLB lacks a named Cannon_Barrel pivot
  const hy = v.spec.halfExtents[1];
  tmpEuler.set(v.cannonPitch, v.turretYaw, 0, 'YXZ');
  tmpAuxQuat.setFromEuler(tmpEuler).premultiply(tmpQuat);
  outDir.set(0, 0, -1).applyQuaternion(tmpAuxQuat).normalize();
  outPos
    .copy(tmpPos)
    .addScaledVector(tmpUp, hy + (v.spec.isTank ? 0.9 : 1.15))
    .addScaledVector(outDir, v.spec.isTank ? 4.2 : 1.6);
}

function fireTankCannon(v: VehicleInstance, mass: number, ctx: VehiclePhysicsContext): void {
  v.primaryCooldown = TANK_CANNON_COOLDOWN;
  v.extra.recoil = 1.0;

  computeMuzzleTransform(v, 0, TANK_MUZZLE_LOCAL_Z, 0, tmpMuzzlePos, tmpFireDir);

  const hit = ctx.physics.castRay(
    tmpMuzzlePos,
    tmpFireDir,
    TANK_CANNON_RANGE,
    v.body,
    WEAPON_FILTER_GROUPS,
    true
  );

  let hasImpact = false;
  let hitWater = false;
  if (hit) {
    tmpHitPoint.copy(hit.point);
    hasImpact = true;
    hitWater = hit.tag?.material === 'water';
  } else if (tmpFireDir.y < -0.01) {
    // Ocean plane is a sensor; intersect analytically if aiming down at open water.
    const tWater = (ctx.ocean.waterLevel - tmpMuzzlePos.y) / tmpFireDir.y;
    if (tWater > 0 && tWater <= TANK_CANNON_RANGE) {
      tmpHitPoint.copy(tmpMuzzlePos).addScaledVector(tmpFireDir, tWater);
      hasImpact = true;
      hitWater = true;
    } else {
      tmpHitPoint.copy(tmpMuzzlePos).addScaledVector(tmpFireDir, TANK_CANNON_RANGE);
    }
  } else {
    tmpHitPoint.copy(tmpMuzzlePos).addScaledVector(tmpFireDir, TANK_CANNON_RANGE);
  }

  // Muzzle flash, billowing smoke burst, and fast bright shell tracer
  ctx.vfx.spawnMuzzleFlash(tmpMuzzlePos, tmpFireDir, 0xffaa33);
  ctx.vfx.spawnFlash(tmpMuzzlePos, 0xffc060, 75, 32, 0.14);
  if (ctx.particleScale > 0.01) {
    const puffCount = Math.max(2, Math.round(5 * ctx.particleScale));
    for (let i = 0; i < puffCount; i++) {
      tmpSmokePos
        .copy(tmpMuzzlePos)
        .addScaledVector(tmpFireDir, 0.4 + i * 0.55)
        .addScaledVector(tmpRight, (Math.random() - 0.5) * 1.1)
        .addScaledVector(tmpUp, (Math.random() - 0.35) * 0.7);
      ctx.vfx.spawnSmoke(tmpSmokePos, 0xd4d0c8, 0.85, 3.6 + Math.random() * 1.4, 0.9 + Math.random() * 0.5);
    }
  }
  ctx.vfx.spawnTracer(tmpMuzzlePos, tmpHitPoint, 0xffd275, 520, 14);

  // Heavy cannon boom + punchy muzzle crack
  ctx.audio.playExplosion(0);
  ctx.audio.playGunshot('sniper', 1.0);

  // Backward recoil impulse applied slightly above CoM so the hull rocks back on its suspension
  const recoilMag = mass * 2.4;
  tmpApplyPt.copy(tmpPos).addScaledVector(tmpUp, v.spec.halfExtents[1] * 0.85);
  v.body.wakeUp();
  v.body.applyImpulseAtPoint(
    { x: -tmpFireDir.x * recoilMag, y: -tmpFireDir.y * recoilMag * 0.4, z: -tmpFireDir.z * recoilMag },
    { x: tmpApplyPt.x, y: tmpApplyPt.y, z: tmpApplyPt.z },
    true
  );

  // High-explosive impact detonation
  if (hasImpact) {
    const impactCopy = tmpHitPoint.clone();
    ctx.vfx.spawnExplosion(impactCopy, TANK_CANNON_EXPLOSION_RADIUS);
    if (!hitWater) {
      ctx.vfx.spawnScorch(impactCopy, TANK_CANNON_SCORCH_RADIUS);
    } else if (ctx.particleScale > 0.01) {
      ctx.vfx.spawnWaterSpray(impactCopy, Math.max(6, Math.round(14 * ctx.particleScale)));
    }
    ctx.onExplosion(impactCopy, TANK_CANNON_EXPLOSION_RADIUS, TANK_CANNON_EXPLOSION_FORCE);
  }

  ctx.onCameraShake(0.65);
}

function fireHumveeMg(v: VehicleInstance, ctx: VehiclePhysicsContext): void {
  v.primaryCooldown = HUMVEE_MG_COOLDOWN;
  v.extra.recoil = 1.0;

  computeMuzzleTransform(v, HUMVEE_MUZZLE_LOCAL_Y, HUMVEE_MUZZLE_LOCAL_Z, 0, tmpMuzzlePos, tmpFireDir);

  // Subtle heavy-MG dispersion
  tmpFireDir.addScaledVector(tmpRight, (Math.random() - 0.5) * HUMVEE_MG_SPREAD);
  tmpFireDir.addScaledVector(tmpUp, (Math.random() - 0.5) * HUMVEE_MG_SPREAD);
  tmpFireDir.normalize();

  const hit = ctx.physics.castRay(
    tmpMuzzlePos,
    tmpFireDir,
    HUMVEE_MG_RANGE,
    v.body,
    WEAPON_FILTER_GROUPS,
    true
  );

  if (hit) {
    tmpHitPoint.copy(hit.point);
  } else {
    tmpHitPoint.copy(tmpMuzzlePos).addScaledVector(tmpFireDir, HUMVEE_MG_RANGE);
  }

  ctx.vfx.spawnMuzzleFlash(tmpMuzzlePos, tmpFireDir, 0xffc055);
  ctx.vfx.spawnTracer(tmpMuzzlePos, tmpHitPoint, 0xffe494, 420, 7.5);
  ctx.audio.playGunshot('carbine', 0.85);
  ctx.onCameraShake(0.04);

  if (!hit) return;

  if (hit.tag?.kind === 'vehicle' && ctx.onVehicleBulletHit) {
    const targetVeh = hit.tag.object as VehicleInstance | undefined;
    if (targetVeh && targetVeh !== v) {
      ctx.onVehicleBulletHit(targetVeh, hit.point, hit.normal, HUMVEE_MG_DAMAGE, tmpFireDir, HUMVEE_MG_IMPULSE, tmpMuzzlePos, tmpFireDir);
      return;
    }
  }

  if (ctx.particleScale > 0.01) {
    const sparkCount = Math.max(2, Math.round(7 * ctx.particleScale));
    const sparkColor = hit.tag?.material === 'wood' ? 0xd6a56e : 0xffd275;
    ctx.vfx.spawnSparks(hit.point, hit.normal, sparkCount, sparkColor);
  }

  const mat = hit.tag?.material;
  if (mat !== 'water' && mat !== 'glass' && mat !== 'flesh' && hit.normal.lengthSq() > 1e-6) {
    ctx.vfx.spawnBulletDecal(hit.point, hit.normal, 1.2);
  }

  if (hit.tag?.kind === 'destructible') {
    const prop =
      (hit.tag.object as DestructibleProp | undefined) ?? ctx.destructibles.getPropById(hit.tag.id);
    if (prop) {
      ctx.destructibles.damageProp(prop, HUMVEE_MG_DAMAGE, hit.point, tmpFireDir, 680);
    }
  }

  const collider = ctx.physics.world.getCollider(hit.colliderHandle);
  const hitBody = collider?.parent();
  if (hitBody && hitBody.isDynamic()) {
    hitBody.wakeUp();
    hitBody.applyImpulseAtPoint(
      {
        x: tmpFireDir.x * HUMVEE_MG_IMPULSE,
        y: (tmpFireDir.y + 0.12) * HUMVEE_MG_IMPULSE,
        z: tmpFireDir.z * HUMVEE_MG_IMPULSE,
      },
      { x: hit.point.x, y: hit.point.y, z: hit.point.z },
      true
    );
  }
}

function smashNearbyProps(
  v: VehicleInstance,
  radius: number,
  impulseMag: number,
  ctx: VehiclePhysicsContext
): void {
  const props = ctx.destructibles.props;
  const hy = v.spec.halfExtents[1];
  for (let i = 0; i < props.length; i++) {
    const prop = props[i];
    if (prop.destroyed) continue;
    const pp = prop.isCustom && !prop.dynamicBody ? prop.origin : prop.mesh.position;
    const dy = Math.abs(pp.y - tmpPos.y);
    if (dy > prop.halfExtents.y + hy + 1.4) continue;
    const dx = pp.x - tmpPos.x;
    const dz = pp.z - tmpPos.z;
    const effR = radius + Math.max(prop.halfExtents.x, prop.halfExtents.z) * 0.65;
    if (dx * dx + dz * dz > effR * effR) continue;

    if (tmpLinVel.x * tmpLinVel.x + tmpLinVel.z * tmpLinVel.z > 0.5) {
      tmpDir.set(tmpLinVel.x, 0.35, tmpLinVel.z).normalize();
    } else if (dx * dx + dz * dz > 1e-4) {
      tmpDir.set(dx, 0.35, dz).normalize();
    } else {
      tmpDir.set(tmpForward.x, 0.35, tmpForward.z).normalize();
    }
    ctx.destructibles.destroyProp(prop, pp, tmpDir, impulseMag);
  }
}

function crushNearbyVehicles(
  v: VehicleInstance,
  dt: number,
  ctx: VehiclePhysicsContext
): void {
  const vehicles = ctx.vehicles;
  const hy = v.spec.halfExtents[1];
  const r2 = TANK_CAR_CRUSH_RADIUS * TANK_CAR_CRUSH_RADIUS;
  const invulnerable = Boolean(ctx.godMode.enabled && ctx.godMode.vehicleInvulnerability);
  const fxCd = Math.max(0, (v.extra.crushFxCd ?? 0) - dt);
  v.extra.crushFxCd = fxCd;

  for (let i = 0; i < vehicles.length; i++) {
    const other = vehicles[i];
    if (other === v || other.spec.domain !== 'ground') continue;
    const ot = other.body.translation();
    const dy = Math.abs(ot.y - tmpPos.y);
    if (dy > other.spec.halfExtents[1] + hy + 2.0) continue;
    const dx = ot.x - tmpPos.x;
    const dz = ot.z - tmpPos.z;
    const distSq = dx * dx + dz * dz;
    if (distSq > r2) continue;

    const dist = Math.sqrt(distSq);
    if (dist > 0.05) {
      tmpDir.set(dx / dist, 0, dz / dist);
    } else {
      tmpDir.copy(tmpForward);
      tmpDir.y = 0;
      if (tmpDir.lengthSq() < 1e-4) tmpDir.set(0, 0, -1);
      else tmpDir.normalize();
    }

    // Blend with tank forward velocity so cars are thrown violently aside or pinned downward
    const speedFactor = clamp(v.speedMs / 18, 0, 1);
    if (v.speedMs > 1.0) {
      tmpDir.x += (tmpLinVel.x / v.speedMs) * 0.45 * speedFactor;
      tmpDir.z += (tmpLinVel.z / v.speedMs) * 0.45 * speedFactor;
    }
    tmpDir.y = dist < 2.9 ? -0.35 : 0.22;
    if (tmpDir.lengthSq() < 1e-6) tmpDir.set(1, 0.2, 0);
    tmpDir.normalize();

    const otherMass = Math.max(100, other.body.mass() || other.spec.mass);
    const impulseMag = otherMass * clamp(14 + v.speedMs * 1.15, 14, 34) * Math.min(1, dt * 12);
    other.body.wakeUp();
    other.body.applyImpulse(
      { x: tmpDir.x * impulseMag, y: tmpDir.y * impulseMag, z: tmpDir.z * impulseMag },
      true
    );
    other.body.applyTorqueImpulse(
      {
        x: (Math.random() - 0.5) * impulseMag * 0.35,
        y: (tmpRight.x * tmpDir.z - tmpRight.z * tmpDir.x >= 0 ? 1 : -1) * impulseMag * 0.28,
        z: (Math.random() - 0.5) * impulseMag * 0.35,
      },
      true
    );

    const otherIsPlayer = other.extra._isDriven === 1;
    if ((!invulnerable || !otherIsPlayer) && other.spec.mass < 8000) {
      other.damageLevel = Math.min(1, other.damageLevel + dt * 1.4);
      other.health = Math.max(other.spec.maxHealth * 0.08, other.health - dt * 720);
      other.baseLocalScale.y = Math.max(0.58, other.baseLocalScale.y - dt * 0.6);
    }

    if (v.extra.crushFxCd <= 0) {
      v.extra.crushFxCd = 0.14;
      tmpHitPoint.set((tmpPos.x + ot.x) * 0.5, (tmpPos.y + ot.y) * 0.5, (tmpPos.z + ot.z) * 0.5);
      if (ctx.particleScale > 0.01) {
        ctx.vfx.spawnSparks(tmpHitPoint, WORLD_UP, Math.max(3, Math.round(9 * ctx.particleScale)), 0xffcf70);
      }
      ctx.audio.playCrash(clamp(0.45 + speedFactor * 0.5, 0.45, 0.95));
      if (v.speedMs > 2.5) {
        ctx.onCameraShake(0.14);
      }
    }
  }
}

function stepTank(
  v: VehicleInstance,
  dt: number,
  input: VehicleControlInput | null,
  ctx: VehiclePhysicsContext,
  mass: number
): void {
  const spec = v.spec;
  const gAbs = Math.abs(WORLD.GRAVITY);
  const hx = spec.halfExtents[0];
  const hy = spec.halfExtents[1];
  const hz = spec.halfExtents[2];
  const wheelR = Math.max(0.15, spec.wheelRadius);
  const rest = Math.max(0.15, spec.suspensionRest);
  const stiffness = Math.max(1000, spec.suspensionStiffness);
  const damping = Math.max(100, spec.suspensionDamping);

  const nPts = TANK_TRACK_OFFSETS.length;
  const sagExpected = clamp((mass * gAbs) / (nPts * stiffness), 0.05, rest * 0.7);
  const clearance = v.extra.groundClearance !== undefined ? v.extra.groundClearance : 0.34;
  const trackBottomBodyY = -hy - clearance;
  const anchorY = trackBottomBodyY + wheelR + rest - sagExpected;
  const rayStartPad = 0.35;
  const maxRayLen = rest + wheelR + rayStartPad;
  const maxPointForce = mass * gAbs * 1.35;

  let groundedCount = 0;

  for (let i = 0; i < nPts; i++) {
    const [fx, fz] = TANK_TRACK_OFFSETS[i];
    tmpLocal.set(fx * hx, anchorY + rayStartPad, fz * hz);
    tmpWorldR.copy(tmpLocal).applyQuaternion(tmpQuat);
    tmpRayOrigin.copy(tmpPos).add(tmpWorldR);

    const hit = ctx.physics.castRay(
      tmpRayOrigin,
      tmpDown,
      maxRayLen,
      v.body,
      SUSPENSION_FILTER_GROUPS,
      true
    );
    if (!hit) continue;

    groundedCount++;
    const dist = hit.distance - rayStartPad;
    const compression = clamp(rest + wheelR - dist, 0, rest);

    // Point velocity = linvel + angvel x r
    tmpPointVel.crossVectors(tmpAngVel, tmpWorldR).add(tmpLinVel);
    const velUp = tmpPointVel.dot(tmpUp);
    const rawForce = compression * stiffness - velUp * damping;
    const suspForce = clamp(rawForce, 0, maxPointForce);

    if (suspForce > 0) {
      const imp = suspForce * dt;
      v.body.applyImpulseAtPoint(
        { x: tmpUp.x * imp, y: tmpUp.y * imp, z: tmpUp.z * imp },
        { x: hit.point.x, y: hit.point.y, z: hit.point.z },
        true
      );
    }
  }

  v.extra.groundedCount = groundedCount;

  const throttle = input ? clamp(input.throttle, -1, 1) : 0;
  const steer = input ? clamp(input.steer, -1, 1) : 0;
  const handbrake = Boolean(input?.handbrake);
  const maxSpeedMs = spec.maxSpeedKmh / 3.6;
  const maxRevMs = maxSpeedMs * 0.55;

  const fwdSpeed = tmpLinVel.dot(tmpForward);
  const latSpeed = tmpLinVel.dot(tmpRight);

  v.forwardSpeedMs = fwdSpeed;
  v.speedMs = tmpLinVel.length();
  v.speedKmh = v.speedMs * 3.6;
  v.isDrifting = false;
  v.isAbs = false;
  v.isBoosting = false;
  v.isBraking = false;

  // Optional minor turbine surge when boosting
  const infiniteNitro = Boolean(ctx.godMode.enabled && ctx.godMode.infiniteStamina);
  if (input?.boost && throttle > 0.1 && v.nitro > 0.02) {
    v.isBoosting = true;
    if (!infiniteNitro) v.nitro = Math.max(0, v.nitro - dt * 0.25);
  } else {
    v.nitro = Math.min(1, v.nitro + dt * (infiniteNitro ? 0.5 : 0.12));
  }

  if (groundedCount > 0) {
    const grip = Math.min(1, groundedCount / 4);
    const activeMaxFwd = v.isBoosting ? maxSpeedMs * 1.24 : maxSpeedMs;
    const isReversingAgainstMotion =
      (throttle > 0.08 && fwdSpeed < -1.0) || (throttle < -0.08 && fwdSpeed > 1.0);

    // Longitudinal drive / braking / parking hold
    if (handbrake || (!input && Math.abs(fwdSpeed) < 3.0)) {
      v.isBraking = Math.abs(fwdSpeed) > 0.5 && handbrake;
      const holdImp = -fwdSpeed * mass * clamp(dt * 10.5 * grip, 0, 0.85);
      v.body.applyImpulse(
        { x: tmpForward.x * holdImp, y: tmpForward.y * holdImp, z: tmpForward.z * holdImp },
        true
      );
    } else if (isReversingAgainstMotion) {
      v.isBraking = true;
      const brakeMag = Math.min(spec.brakeForce * grip * dt, Math.abs(fwdSpeed) * mass);
      const sign = fwdSpeed > 0 ? -1 : 1;
      v.body.applyImpulse(
        { x: tmpForward.x * sign * brakeMag, y: tmpForward.y * sign * brakeMag, z: tmpForward.z * sign * brakeMag },
        true
      );
    } else if (Math.abs(throttle) > 0.02) {
      v.body.wakeUp();
      const totalEngine = spec.engineForce + (v.isBoosting ? spec.nitroForce : 0);
      const speedCap = throttle > 0 ? activeMaxFwd : maxRevMs;
      const headroom = clamp(1 - Math.abs(fwdSpeed) / Math.max(1, speedCap), 0, 1);
      // Keep ample torque near top speed and on steep SF hills
      const driveScale = 0.25 + 0.75 * Math.sqrt(headroom);
      const driveImp = throttle * totalEngine * grip * driveScale * dt;
      if ((throttle > 0 && fwdSpeed < activeMaxFwd) || (throttle < 0 && fwdSpeed > -maxRevMs)) {
        v.body.applyImpulse(
          { x: tmpForward.x * driveImp, y: tmpForward.y * driveImp, z: tmpForward.z * driveImp },
          true
        );
      }
    } else {
      // Strong track rolling resistance so the 48-ton hull stays planted on hills
      const dragImp = -fwdSpeed * mass * clamp(dt * 4.2 * grip, 0, 0.55);
      v.body.applyImpulse(
        { x: tmpForward.x * dragImp, y: tmpForward.y * dragImp, z: tmpForward.z * dragImp },
        true
      );
    }

    // Massive lateral track traction
    const latImp = -latSpeed * mass * clamp(spec.lateralGrip * grip * dt, 0, 0.85);
    v.body.applyImpulse(
      { x: tmpRight.x * latImp, y: tmpRight.y * latImp, z: tmpRight.z * latImp },
      true
    );

    // Differential skid-steering (pivots effortlessly in place or on the move)
    const speedRatio = clamp(v.speedMs / Math.max(1, maxSpeedMs), 0, 1);
    const targetYawRate = steer * (1.05 - 0.18 * speedRatio);
    const currentYawRate = tmpAngVel.dot(tmpUp);
    const iyy = (mass / 12) * ((2 * hx) * (2 * hx) + (2 * hz) * (2 * hz));
    const maxYawImp = iyy * 4.5 * dt;
    const yawImp = clamp((targetYawRate - currentYawRate) * iyy * clamp(dt * 9.5 * grip, 0, 0.85), -maxYawImp, maxYawImp);
    if (Math.abs(steer) > 0.02) v.body.wakeUp();
    v.body.applyTorqueImpulse(
      { x: tmpUp.x * yawImp, y: tmpUp.y * yawImp, z: tmpUp.z * yawImp },
      true
    );
  }

  // Gentle pitch/roll damping + upright self-righting if severely tilted
  if (tmpUp.y < 0.35 && input && (Math.abs(throttle) > 0.1 || Math.abs(steer) > 0.1)) {
    tmpAxis.crossVectors(tmpUp, WORLD_UP);
    if (tmpAxis.lengthSq() < 1e-4) tmpAxis.copy(tmpForward);
    else tmpAxis.normalize();
    const rightImp = mass * 16 * dt;
    v.body.applyTorqueImpulse(
      { x: tmpAxis.x * rightImp, y: tmpAxis.y * rightImp, z: tmpAxis.z * rightImp },
      true
    );
  }

  // Prop & civilian car crushing on contact
  v.extra.crushAccum = (v.extra.crushAccum ?? 0) + dt;
  if (v.speedMs > 0.45 || v.extra.crushAccum >= 0.08) {
    v.extra.crushAccum = 0;
    smashNearbyProps(v, TANK_PROP_CRUSH_RADIUS, 1800, ctx);
    if (v.speedMs > 0.35 || input) {
      crushNearbyVehicles(v, dt, ctx);
    }
  }

  // Turret aiming & 120mm HE main cannon
  updateTurretAim(v, input);
  v.primaryCooldown = Math.max(0, v.primaryCooldown - dt);
  if (input?.firePrimary && v.primaryCooldown <= 0) {
    fireTankCannon(v, mass, ctx);
  }

  // Telemetry (RPM & gear)
  if (!input) {
    v.rpm = 0;
    v.gear = 'N';
  } else {
    const absFwd = Math.abs(fwdSpeed);
    const ratio = clamp(absFwd / Math.max(1, maxSpeedMs), 0, 1);
    const load = Math.max(Math.abs(throttle), Math.abs(steer) * 0.65);
    v.rpm = clamp(0.18 + ratio * 0.62 + load * 0.25 + (v.isBoosting ? 0.12 : 0), 0.15, 1.0);
    if (fwdSpeed < -0.6) v.gear = 'R';
    else if (absFwd < 0.4 && Math.abs(throttle) < 0.05) v.gear = 'N';
    else v.gear = String(clamp(Math.floor(ratio * 4) + 1, 1, 4));
  }
  v.altitudeM = Math.max(0, tmpPos.y - ctx.ocean.waterLevel);
}

function stepHumvee(
  v: VehicleInstance,
  dt: number,
  input: VehicleControlInput | null,
  ctx: VehiclePhysicsContext,
  mass: number
): void {
  const spec = v.spec;
  const gAbs = Math.abs(WORLD.GRAVITY);
  const hx = spec.halfExtents[0];
  const hy = spec.halfExtents[1];
  const hz = spec.halfExtents[2];
  const wheelR = Math.max(0.15, spec.wheelRadius);
  const rest = Math.max(0.15, spec.suspensionRest);
  const stiffness = Math.max(1000, spec.suspensionStiffness);
  const damping = Math.max(100, spec.suspensionDamping);

  const throttle = input ? clamp(input.throttle, -1, 1) : 0;
  const steerInput = input ? clamp(input.steer, -1, 1) : 0;
  const handbrake = Boolean(input?.handbrake);
  const maxSpeedMs = spec.maxSpeedKmh / 3.6;
  const maxRevMs = maxSpeedMs * 0.42;

  const fwdSpeed = tmpLinVel.dot(tmpForward);
  const latSpeed = tmpLinVel.dot(tmpRight);
  const speedMs = tmpLinVel.length();

  v.forwardSpeedMs = fwdSpeed;
  v.speedMs = speedMs;
  v.speedKmh = speedMs * 3.6;

  // Nitro boost (Shift)
  const infiniteNitro = Boolean(ctx.godMode.enabled && ctx.godMode.infiniteStamina);
  if (input?.boost && throttle >= -0.05 && v.nitro > 0.02) {
    v.isBoosting = true;
    if (!infiniteNitro) v.nitro = Math.max(0, v.nitro - dt * 0.28);
  } else {
    v.isBoosting = false;
    v.nitro = Math.min(1, v.nitro + dt * (infiniteNitro ? 0.5 : 0.14));
  }

  // Smooth speed-sensitive steering
  const speedSteerScale = 1 / (1 + speedMs * 0.022);
  const targetSteer = steerInput * spec.maxSteer * speedSteerScale;
  const prevSteer = v.extra.steerAngle ?? 0;
  const steerRate = clamp(dt * 9.5, 0, 1);
  const curSteer = prevSteer + (targetSteer - prevSteer) * steerRate;
  v.extra.steerAngle = curSteer;

  const useRealWheels = v.wheels.length > 0;
  const wheelCount = useRealWheels ? v.wheels.length : FALLBACK_HUMVEE_WHEELS.length;
  const sagExpected = clamp((mass * gAbs) / (wheelCount * stiffness), 0.05, rest * 0.7);
  v.extra.sagExpected = sagExpected;

  const rayStartPad = 0.28;
  const maxRayLen = rest + wheelR + rayStartPad;
  const maxPointForce = mass * gAbs * 1.45;
  const activeMaxFwd = v.isBoosting ? maxSpeedMs * 1.28 : maxSpeedMs;
  const isReversingAgainstMotion =
    (throttle > 0.08 && fwdSpeed < -1.5) || (throttle < -0.08 && fwdSpeed > 1.5);
  v.isBraking = isReversingAgainstMotion || (handbrake && speedMs > 0.8);
  v.isAbs = isReversingAgainstMotion && speedMs > 4.0;

  let groundedCount = 0;
  let leftCompSum = 0;
  let rightCompSum = 0;
  const perWheelMass = mass / wheelCount;

  const clearance = v.extra.groundClearance !== undefined ? v.extra.groundClearance : 0.3;
  const fallbackWheelY = -hy - clearance + wheelR;

  let coastTimer = v.extra._coastTimer ?? 0;
  const isCoastingBailout = !input && coastTimer > 0;
  if (coastTimer > 0) {
    v.extra._coastTimer = Math.max(0, coastTimer - dt);
  }
  if (input && coastTimer > 0) {
    v.extra._coastTimer = 0;
  }

  for (let i = 0; i < wheelCount; i++) {
    const w = useRealWheels ? v.wheels[i] : null;
    const fb = useRealWheels ? null : FALLBACK_HUMVEE_WHEELS[i];
    const isFront = w ? w.isFront : fb!.isFront;
    const isRear = w ? w.isRear : !fb!.isFront;
    const isLeft = w ? w.isLeft : fb!.isLeft;
    const restX = w ? w.restLocalPos.x : fb!.x * hx;
    const restY = w ? w.restLocalPos.y : fallbackWheelY;
    const restZ = w ? w.restLocalPos.z : fb!.z * hz;

    const anchorY = restY + rest - sagExpected;
    tmpLocal.set(restX, anchorY + rayStartPad, restZ);
    tmpWorldR.copy(tmpLocal).applyQuaternion(tmpQuat);
    tmpRayOrigin.copy(tmpPos).add(tmpWorldR);

    const hit = ctx.physics.castRay(
      tmpRayOrigin,
      tmpDown,
      maxRayLen,
      v.body,
      SUSPENSION_FILTER_GROUPS,
      true
    );

    if (w) {
      w.steerAngle = isFront ? curSteer : 0;
    }

    if (!hit) {
      if (w) {
        w.grounded = false;
        w.compression = Math.max(0, w.compression - dt * rest * 5.0);
      }
      continue;
    }

    groundedCount++;
    const dist = hit.distance - rayStartPad;
    const compression = clamp(rest + wheelR - dist, 0, rest);
    if (w) {
      w.grounded = true;
      w.compression = compression;
      w.contactPoint.copy(hit.point);
    }
    if (isLeft) leftCompSum += compression;
    else rightCompSum += compression;

    tmpPointVel.crossVectors(tmpAngVel, tmpWorldR).add(tmpLinVel);
    const velUp = tmpPointVel.dot(tmpUp);
    const suspForce = clamp(compression * stiffness - velUp * damping, 0, maxPointForce);

    // Apply tire friction forces slightly below CoM for crisp body roll without tipping over
    tmpApplyPt.copy(hit.point).addScaledVector(tmpUp, hy * 0.72);

    if (suspForce > 0) {
      const impY = suspForce * dt;
      v.body.applyImpulseAtPoint(
        { x: tmpUp.x * impY, y: tmpUp.y * impY, z: tmpUp.z * impY },
        { x: hit.point.x, y: hit.point.y, z: hit.point.z },
        true
      );
    }

    // Wheel-aligned forward/right axes (front wheels rotated by curSteer around up)
    if (isFront && Math.abs(curSteer) > 1e-4) {
      const c = Math.cos(curSteer);
      const s = Math.sin(curSteer);
      // Rotating forward (-Z) by +steer turns toward left (-X)
      tmpWheelFwd.set(
        tmpForward.x * c - tmpRight.x * s,
        tmpForward.y * c - tmpRight.y * s,
        tmpForward.z * c - tmpRight.z * s
      );
      tmpWheelRight.set(
        tmpRight.x * c + tmpForward.x * s,
        tmpRight.y * c + tmpForward.y * s,
        tmpRight.z * c + tmpForward.z * s
      );
    } else {
      tmpWheelFwd.copy(tmpForward);
      tmpWheelRight.copy(tmpRight);
    }

    // Lateral grip
    const wheelLatVel = tmpPointVel.dot(tmpWheelRight);
    const gripCoeff = handbrake && isRear ? spec.driftGrip : spec.lateralGrip;
    const latImp = -wheelLatVel * perWheelMass * clamp(gripCoeff * dt, 0, 0.85);
    tmpImpulse.copy(tmpWheelRight).multiplyScalar(latImp);

    // Longitudinal 4x4 drive / brake / handbrake / rolling resistance
    const wheelFwdVel = tmpPointVel.dot(tmpWheelFwd);
    let longImp = 0;
    if (handbrake && isRear) {
      longImp = -wheelFwdVel * perWheelMass * clamp(dt * 9.0, 0, 0.85);
    } else if (!input) {
      longImp = -wheelFwdVel * perWheelMass * clamp(dt * (isCoastingBailout ? 0.6 : 5.0), 0, 0.65);
    } else if (isReversingAgainstMotion) {
      const absPulse = v.isAbs ? 0.82 + 0.18 * Math.sin(performance.now() * 0.045) : 1.0;
      const brakeMag = Math.min((spec.brakeForce / wheelCount) * absPulse * dt, Math.abs(wheelFwdVel) * perWheelMass);
      longImp = (wheelFwdVel > 0 ? -1 : 1) * brakeMag;
    } else if (Math.abs(throttle) > 0.02 || v.isBoosting) {
      v.body.wakeUp();
      const effThrottle = v.isBoosting ? Math.max(throttle, 0.85) : throttle;
      const cap = effThrottle >= 0 ? activeMaxFwd : maxRevMs;
      if ((effThrottle > 0 && fwdSpeed < cap) || (effThrottle < 0 && fwdSpeed > -cap)) {
        const headroom = clamp(1 - Math.abs(fwdSpeed) / Math.max(1, cap), 0, 1);
        const totalForce = spec.engineForce + (v.isBoosting ? spec.nitroForce : 0);
        const driveScale = 0.28 + 0.72 * Math.sqrt(headroom);
        longImp = effThrottle * (totalForce / wheelCount) * driveScale * dt;
      }
    } else {
      longImp = -wheelFwdVel * perWheelMass * clamp(dt * 1.4, 0, 0.3);
    }

    tmpImpulse.addScaledVector(tmpWheelFwd, longImp);
    v.body.applyImpulseAtPoint(
      { x: tmpImpulse.x, y: tmpImpulse.y, z: tmpImpulse.z },
      { x: tmpApplyPt.x, y: tmpApplyPt.y, z: tmpApplyPt.z },
      true
    );
  }

  v.extra.groundedCount = groundedCount;
  v.isDrifting = groundedCount >= 2 && speedMs > 6.0 && (handbrake || Math.abs(latSpeed) > 5.8);

  // Anti-roll bar stabilization so the high-clearance Humvee carves corners cleanly without flipping
  if (groundedCount >= 2) {
    const compDiff = leftCompSum - rightCompSum;
    const antiRollTorque = compDiff * stiffness * 0.28;
    // If left is more compressed (leaning left), apply negative torque around +Z (= positive along forward -Z)
    tmpTorque.copy(tmpForward).multiplyScalar(antiRollTorque * dt);
    v.body.applyTorqueImpulse({ x: tmpTorque.x, y: tmpTorque.y, z: tmpTorque.z }, true);
  }

  // Gentle upright recovery if flipped on roof and player holds throttle/steer
  if (tmpUp.y < 0.25 && input && (Math.abs(throttle) > 0.1 || Math.abs(steerInput) > 0.1)) {
    tmpAxis.crossVectors(tmpUp, WORLD_UP);
    if (tmpAxis.lengthSq() < 1e-4) tmpAxis.copy(tmpForward);
    else tmpAxis.normalize();
    const rightImp = mass * 10 * dt;
    v.body.applyTorqueImpulse(
      { x: tmpAxis.x * rightImp, y: tmpAxis.y * rightImp, z: tmpAxis.z * rightImp },
      true
    );
  }

  // Smash destructible props when ramming at speed
  if (speedMs > 9.0) {
    smashNearbyProps(v, Math.max(hx, hz) + 0.65, 920 + speedMs * 30, ctx);
  }

  // Roof turret aiming & .50 cal heavy MG firing
  updateTurretAim(v, input);
  v.primaryCooldown = Math.max(0, v.primaryCooldown - dt);
  if (input?.firePrimary && v.primaryCooldown <= 0) {
    fireHumveeMg(v, ctx);
  }

  // Telemetry (RPM & gear)
  if (!input) {
    v.rpm = 0;
    v.gear = 'N';
  } else {
    const absFwd = Math.abs(fwdSpeed);
    const ratio = clamp(absFwd / Math.max(1, maxSpeedMs), 0, 1);
    v.rpm = clamp(0.16 + ((ratio * 5) % 1) * 0.52 + ratio * 0.28 + Math.abs(throttle) * 0.2 + (v.isBoosting ? 0.15 : 0), 0.14, 1.0);
    if (fwdSpeed < -0.6) v.gear = 'R';
    else if (absFwd < 0.45 && Math.abs(throttle) < 0.05) v.gear = 'N';
    else v.gear = String(clamp(Math.floor(ratio * 5) + 1, 1, 5));
  }
  v.altitudeM = Math.max(0, tmpPos.y - ctx.ocean.waterLevel);
}

function ensureClonedLightMaterials(meshes: THREE.Object3D[]): void {
  for (let i = 0; i < meshes.length; i++) {
    meshes[i].traverse((node) => {
      const mesh = node as THREE.Mesh;
      if (!mesh.isMesh || !mesh.material || Array.isArray(mesh.material)) return;
      if (mesh.userData.__clonedLightMat) return;

      const mat = mesh.material as THREE.MeshBasicMaterial | THREE.MeshStandardMaterial;
      // VehicleManager pre-clones light materials and records mat.userData.baseColor before dimming;
      // reuse that clone so we never double-dim or leak undisposed materials.
      const hasManagerBase = Boolean(mat.userData && mat.userData.baseColor);
      const isStandard = 'emissive' in mat && Boolean(mat.emissive);
      if (hasManagerBase) {
        mesh.userData.__clonedLightMat = true;
        return;
      }

      const cloned = mat.clone() as THREE.MeshBasicMaterial | THREE.MeshStandardMaterial;
      mesh.material = cloned;
      mesh.userData.__clonedLightMat = true;
      if (isStandard) {
        const std = cloned as THREE.MeshStandardMaterial;
        cloned.userData.baseEmissiveColor = std.emissive.clone();
        cloned.userData.baseEmissiveIntensity = 2.0;
      } else if ('color' in cloned && cloned.color) {
        cloned.userData.baseColor = cloned.color.clone();
      }
    });
  }
}

function setLightGroupBrightness(meshes: THREE.Object3D[], factor: number): void {
  for (let i = 0; i < meshes.length; i++) {
    meshes[i].traverse((node) => {
      const mesh = node as THREE.Mesh;
      if (!mesh.isMesh || !mesh.material || Array.isArray(mesh.material)) return;
      const mat = mesh.material as THREE.MeshBasicMaterial | THREE.MeshStandardMaterial;
      if ('emissive' in mat && mat.emissive) {
        const std = mat as THREE.MeshStandardMaterial;
        const baseEmissive = std.userData?.baseEmissiveColor as THREE.Color | undefined;
        if (baseEmissive) std.emissive.copy(baseEmissive);
        const baseInt = (std.userData?.baseEmissiveIntensity as number | undefined) ?? 2.0;
        std.emissiveIntensity = baseInt * factor;
      } else if ('color' in mat && mat.color) {
        const baseCol = mat.userData?.baseColor as THREE.Color | undefined;
        if (baseCol) {
          mat.color.copy(baseCol).multiplyScalar(factor);
        }
      }
    });
  }
}

function updateVehicleLights(v: VehicleInstance): void {
  const hl = v.pivots.headlights;
  const tl = v.pivots.taillights;
  if (hl.length === 0 && tl.length === 0) return;

  // Respect VehicleManager's v.headlightsOn (which handles both dusk/dawn auto-sync and manual KeyL toggle)
  const headOn = v.headlightsOn;
  const tailMode = v.isBraking ? 2 : headOn ? 1 : 0;
  const stateKey = (headOn ? 4 : 0) + tailMode;
  if (v.extra.lastLightState === stateKey && v.extra.lightsCloned === 1) return;

  if (v.extra.lightsCloned !== 1) {
    ensureClonedLightMaterials(hl);
    ensureClonedLightMaterials(tl);
    v.extra.lightsCloned = 1;
  }

  setLightGroupBrightness(hl, headOn ? 1.05 : 0.22);
  setLightGroupBrightness(tl, tailMode === 2 ? 1.9 : tailMode === 1 ? 0.95 : 0.22);
  v.extra.lastLightState = stateKey;
}

export function stepMilitaryVehicle(
  v: VehicleInstance,
  dt: number,
  input: VehicleControlInput | null,
  ctx: VehiclePhysicsContext
): void {
  if (!Number.isFinite(dt) || dt <= 0) return;
  const stepDt = Math.min(dt, 0.05);
  const mass = readBodyBasis(v);

  if (v.isDestroyed) {
    v.forwardSpeedMs = tmpLinVel.dot(tmpForward);
    v.speedMs = tmpLinVel.length();
    v.speedKmh = v.speedMs * 3.6;
    v.isDrifting = false;
    v.isAbs = false;
    v.isBoosting = false;
    v.isBraking = false;
    v.rpm = 0;
    v.gear = 'N';
    v.altitudeM = Math.max(0, tmpPos.y - ctx.ocean.waterLevel);
    if (v.collider && v.extra._wreckFriction !== 1) {
      v.collider.setFriction(0.85);
      v.extra._wreckFriction = 1;
    }
    return;
  }

  if (v.spec.isTank || v.id === 'main_battle_tank') {
    stepTank(v, stepDt, input, ctx, mass);
  } else {
    stepHumvee(v, stepDt, input, ctx, mass);
  }
}

export function updateMilitaryVehicleVisuals(
  v: VehicleInstance,
  dt: number,
  input: VehicleControlInput | null,
  ctx: VehiclePhysicsContext
): void {
  if (!Number.isFinite(dt) || dt <= 0) return;
  if (v.isDestroyed) return;
  const frameDt = Math.min(dt, 0.05);
  const isTank = Boolean(v.spec.isTank || v.id === 'main_battle_tank');
  const flipped = v.extra.meshFlipped === 1;

  // Decay barrel recoil kickback smoothly
  const recoilDecay = isTank ? 3.2 : 12.0;
  const recoil = Math.max(0, (v.extra.recoil ?? 0) - frameDt * recoilDecay);
  v.extra.recoil = recoil;
  applyTurretPivotTransforms(v, isTank ? TANK_RECOIL_DIST : HUMVEE_RECOIL_DIST);

  // Working headlights & taillights (cloned materials only, never mutating SharedAssetCache)
  updateVehicleLights(v);

  if (isTank) {
    // Subtle rear exhaust / track dust when accelerating hard
    if (ctx.particleScale > 0.01 && (v.extra.groundedCount ?? 0) > 0) {
      const activeThrottle = input ? Math.abs(input.throttle) : 0;
      if (v.speedMs > 3.5 || activeThrottle > 0.45) {
        v.smokeAccum += frameDt;
        const interval = Math.max(0.055, 0.095 / Math.max(0.25, ctx.particleScale));
        if (v.smokeAccum >= interval) {
          v.smokeAccum = 0;
          tmpBackDir.set(0, 0, 1).applyQuaternion(v.root.quaternion);
          tmpRight.set(1, 0, 0).applyQuaternion(v.root.quaternion);
          tmpUp.set(0, 1, 0).applyQuaternion(v.root.quaternion);
          const side = Math.random() < 0.5 ? -1 : 1;
          tmpSmokePos
            .copy(v.root.position)
            .addScaledVector(tmpBackDir, v.spec.halfExtents[2] * 0.92)
            .addScaledVector(tmpRight, side * 0.75)
            .addScaledVector(tmpUp, 0.15);
          ctx.vfx.spawnSmoke(tmpSmokePos, 0x6b6862, 0.45, 2.0, 0.75);
        }
      }
    }
    return;
  }

  // Humvee wheel spin, steering, and suspension travel
  const wheelR = Math.max(0.15, v.spec.wheelRadius);
  const rest = Math.max(0.15, v.spec.suspensionRest);
  const sagExpected = v.extra.sagExpected ?? rest * 0.34;
  // On +Z-forward flipped models inside visualRoot (rotation.y = PI), forward spin is += dAngle
  const spinSign = flipped ? 1 : -1;
  const dSpin = (v.forwardSpeedMs / wheelR) * frameDt;
  let frontSteerSum = 0;
  let frontCount = 0;

  for (let i = 0; i < v.wheels.length; i++) {
    const w = v.wheels[i];
    if (w.obj.userData?._detached) continue;
    w.obj.rotation.order = 'YXZ';
    w.spinAngle = wrapAngle(w.spinAngle + spinSign * dSpin);
    w.obj.rotation.y = w.isFront ? w.steerAngle : 0;
    w.obj.rotation.x = w.spinAngle;
    const offsetY = clamp(w.compression - sagExpected, -rest * 0.45, rest * 0.55);
    const baseY = v.extra[`wheelBaseY_${w.key}`] ?? w.restLocalPos.y;
    w.obj.position.y = baseY + offsetY;
    if (w.isFront) {
      frontSteerSum += w.steerAngle;
      frontCount++;
    }
  }

  const sw = v.pivots.steeringWheel;
  if (sw && frontCount > 0) {
    const avgSteer = frontSteerSum / frontCount;
    sw.rotation.z = -spinSign * avgSteer * 3.8;
  }

  // Humvee nitro exhaust flames
  if (v.isBoosting && ctx.particleScale > 0.01) {
    v.smokeAccum += frameDt;
    const interval = Math.max(0.02, 0.032 / Math.max(0.25, ctx.particleScale));
    if (v.smokeAccum >= interval) {
      v.smokeAccum = 0;
      tmpBackDir.set(0, 0, 1).applyQuaternion(v.root.quaternion);
      tmpRight.set(1, 0, 0).applyQuaternion(v.root.quaternion);
      tmpUp.set(0, 1, 0).applyQuaternion(v.root.quaternion);
      tmpSmokePos
        .copy(v.root.position)
        .addScaledVector(tmpBackDir, v.spec.halfExtents[2] * 0.98)
        .addScaledVector(tmpRight, 0.58)
        .addScaledVector(tmpUp, -v.spec.halfExtents[1] * 0.35);
      ctx.vfx.spawnNitroFlame(tmpSmokePos, tmpBackDir);
    }
  }

  // Skid marks & tire dust on heavy drift / ABS stop
  if ((v.isDrifting || v.isAbs) && ctx.particleScale > 0.01) {
    v.skidAccum += frameDt;
    const skidInterval = Math.max(0.03, 0.048 / Math.max(0.25, ctx.particleScale));
    if (v.skidAccum >= skidInterval) {
      v.skidAccum = 0;
      tmpForward.set(0, 0, -1).applyQuaternion(v.root.quaternion);
      const yaw = Math.atan2(tmpForward.x, tmpForward.z);
      for (let i = 0; i < v.wheels.length; i++) {
        const w = v.wheels[i];
        if (!w.grounded || (!w.isRear && !v.isAbs)) continue;
        ctx.vfx.spawnSkid(w.contactPoint, yaw, 0.34, 0.9);
        if (Math.random() < 0.55) {
          ctx.vfx.spawnSmoke(w.contactPoint, 0xcbd0d6, 0.32, 1.35, 0.55);
        }
      }
    }
  }
}
