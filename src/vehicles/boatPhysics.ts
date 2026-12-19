import * as THREE from 'three';
import { WORLD } from '../core/config';
import type { VehicleControlInput, VehicleInstance, VehiclePhysicsContext } from './vehicleTypes';

const WORLD_UP = new THREE.Vector3(0, 1, 0);

// 6 pontoon fractions in unified body local space: forward = -Z (bow), right = +X (starboard)
// [xFrac, zFrac]
const PONTOON_FRACS: ReadonlyArray<readonly [number, number]> = [
  [-0.56, -0.68], // bow-port
  [0.56, -0.68], // bow-stbd
  [-0.78, 0.0], // mid-port
  [0.78, 0.0], // mid-stbd
  [-0.74, 0.68], // stern-port
  [0.74, 0.68], // stern-stbd
];

// Module-level scratch objects (zero per-frame GC allocations)
const tmpPos = new THREE.Vector3();
const tmpQuat = new THREE.Quaternion();
const tmpLinVel = new THREE.Vector3();
const tmpAngVel = new THREE.Vector3();
const tmpForward = new THREE.Vector3();
const tmpRight = new THREE.Vector3();
const tmpUp = new THREE.Vector3();
const tmpFwdFlat = new THREE.Vector3();
const tmpLocal = new THREE.Vector3();
const tmpWorldR = new THREE.Vector3();
const tmpWorldPt = new THREE.Vector3();
const tmpPointVel = new THREE.Vector3();
const tmpAxis = new THREE.Vector3();
const tmpWakePos = new THREE.Vector3();
const tmpBackDir = new THREE.Vector3();
const tmpSprayPos = new THREE.Vector3();

function clamp(val: number, min: number, max: number): number {
  return val < min ? min : val > max ? max : val;
}

function getWaterlineLocalY(v: VehicleInstance, isYacht: boolean): number {
  const hy = v.spec.halfExtents[1];
  if (v.extra.waterlineYInit === 1 && Number.isFinite(v.extra.waterlineY)) {
    return v.extra.waterlineY;
  }
  let wl: number;
  if (v.extra.waterlineOffsetY !== undefined && Number.isFinite(v.extra.waterlineOffsetY)) {
    wl = v.extra.waterlineOffsetY;
  } else if (v.pivots.wakeEmitters.length > 0) {
    // Procedural boat Wake_L/Wake_R pivots lie directly on the model waterline (y = 0) before child shift.
    wl = v.pivots.wakeEmitters[0].position.y;
  } else {
    wl = -hy * (isYacht ? 0.48 : 0.35);
  }
  wl = clamp(wl, -hy * 0.85, hy * 0.25);
  v.extra.waterlineY = wl;
  v.extra.waterlineYInit = 1;
  return wl;
}

export function stepBoatVehicle(
  v: VehicleInstance,
  dt: number,
  input: VehicleControlInput | null,
  ctx: VehiclePhysicsContext
): void {
  if (!Number.isFinite(dt) || dt <= 0) return;
  const stepDt = Math.min(dt, 0.05);

  const spec = v.spec;
  const isYacht = v.id === 'luxury_yacht';
  const gAbs = Math.abs(WORLD.GRAVITY);
  const hx = spec.halfExtents[0];
  const hy = spec.halfExtents[1];
  const hz = spec.halfExtents[2];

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

  const rawMass = v.body.mass();
  const mass = Number.isFinite(rawMass) && rawMass > 1 ? rawMass : Math.max(100, spec.mass);

  // 1. Multi-point Archimedes buoyancy across 6 hull pontoon samples
  const waterlineY = getWaterlineLocalY(v, isYacht);
  const draft = isYacht ? Math.min(hy * 0.58, 0.96) : Math.min(hy * 0.86, 0.56);
  const pontoonY = waterlineY - draft;
  const buoyancyStrength = 2.2;
  // At depth === draft, subRatio = 1 / buoyancyStrength so total upward force equals mass * gAbs.
  const maxSubmergeDepth = draft * buoyancyStrength;
  const nPts = PONTOON_FRACS.length;
  const vertDragK = (mass * (isYacht ? 5.6 : 6.8)) / nPts;
  const maxPointForce = (mass * gAbs * 2.4) / nPts;

  let submergedCount = 0;
  let sternSubmerged = false;

  for (let i = 0; i < nPts; i++) {
    const [fx, fz] = PONTOON_FRACS[i];
    tmpLocal.set(fx * hx, pontoonY, fz * hz);
    tmpWorldR.copy(tmpLocal).applyQuaternion(tmpQuat);
    tmpWorldPt.copy(tmpPos).add(tmpWorldR);

    const waveY = ctx.ocean.sampleWaveHeight(tmpWorldPt.x, tmpWorldPt.z);
    const depth = waveY - tmpWorldPt.y;
    if (depth <= 0) continue;

    submergedCount++;
    if (i >= 4) sternSubmerged = true;

    const subRatio = clamp(depth / Math.max(0.05, maxSubmergeDepth), 0, 1.65);
    const upForce = (mass * gAbs * buoyancyStrength * subRatio) / nPts;

    // Point velocity = linvel + angvel x r (anisotropic horizontal drag is applied below)
    tmpPointVel.crossVectors(tmpAngVel, tmpWorldR).add(tmpLinVel);
    const forceY = clamp(upForce - tmpPointVel.y * vertDragK, -maxPointForce * 0.75, maxPointForce);

    v.body.applyImpulseAtPoint(
      { x: 0, y: forceY * stepDt, z: 0 },
      { x: tmpWorldPt.x, y: tmpWorldPt.y, z: tmpWorldPt.z },
      true
    );
  }

  v.extra.submergedCount = submergedCount;
  const subFrac = submergedCount / nPts;

  const throttle = input ? clamp(input.throttle, -1, 1) : 0;
  const steer = input ? clamp(input.steer, -1, 1) : 0;
  const handbrake = Boolean(input?.handbrake);
  const maxSpeedMs = spec.maxSpeedKmh / 3.6;
  const maxRevMs = maxSpeedMs * 0.36;

  const fwdSpeed = tmpLinVel.dot(tmpForward);
  const latSpeed = tmpLinVel.dot(tmpRight);
  const speedMs = tmpLinVel.length();

  v.forwardSpeedMs = fwdSpeed;
  v.speedMs = speedMs;
  v.speedKmh = speedMs * 3.6;
  v.isDrifting = false;
  v.isAbs = false;

  // Smooth steering value for helm wheel visual
  const prevSteer = v.extra.steerAngle ?? 0;
  v.extra.steerAngle = prevSteer + (steer - prevSteer) * clamp(stepDt * 7.5, 0, 1);

  // Nitro boost (powerboat only per design, uses spec.nitroForce)
  const infiniteNitro = Boolean(ctx.godMode.enabled && ctx.godMode.infiniteStamina);
  if (!isYacht && input?.boost && throttle > 0.05 && v.nitro > 0.02) {
    v.isBoosting = true;
    if (!infiniteNitro) v.nitro = Math.max(0, v.nitro - stepDt * 0.28);
  } else {
    v.isBoosting = false;
    v.nitro = Math.min(1, v.nitro + stepDt * (infiniteNitro ? 0.5 : 0.14));
  }

  // Approximate cuboid principal moments of inertia for crisp, scale-independent torques
  const w = 2 * hx;
  const h = 2 * hy;
  const l = 2 * hz;
  const ixx = (mass / 12) * (h * h + l * l); // pitch
  const iyy = (mass / 12) * (w * w + l * l); // yaw
  const izz = (mass / 12) * (w * w + h * h); // roll

  const inWater = submergedCount > 0;
  const propInWater = sternSubmerged || submergedCount >= 3;
  const activeMaxFwd = v.isBoosting ? maxSpeedMs * 1.28 : maxSpeedMs;
  const reversingAgainstMotion =
    (throttle < -0.08 && fwdSpeed > 1.2) || (throttle > 0.08 && fwdSpeed < -1.2);
  v.isBraking = inWater && (handbrake || reversingAgainstMotion) && speedMs > 1.0;

  if (inWater) {
    // Lateral keel drag (prevents sideways sliding while allowing sweeping turns)
    const latGrip = spec.lateralGrip * (0.45 + 0.55 * subFrac);
    const latImp = -latSpeed * mass * clamp(latGrip * stepDt * 0.55, 0, 0.72);
    v.body.applyImpulse(
      { x: tmpRight.x * latImp, y: tmpRight.y * latImp, z: tmpRight.z * latImp },
      true
    );

    // Forward hull hydrodynamic drag (coasting/braking; Rapier already applies linearDamping = 0.55)
    const coasting = !propInWater || Math.abs(throttle) <= 0.02;
    const linearDrag = coasting ? (isYacht ? 0.42 : 0.34) : 0.0;
    const brakeRate = handbrake ? 2.4 * subFrac : !input ? 1.0 * subFrac : 0;
    const fwdDragImp = -fwdSpeed * mass * clamp((linearDrag * subFrac + brakeRate) * stepDt, 0, 0.65);
    if (Math.abs(fwdDragImp) > 1e-4) {
      v.body.applyImpulse(
        { x: tmpForward.x * fwdDragImp, y: tmpForward.y * fwdDragImp, z: tmpForward.z * fwdDragImp },
        true
      );
    }

    // 2. Propulsion, planing pitch, rudder yaw, and inward banking
    let targetBankRoll = 0; // positive = lean left (+Z roll torque)
    let targetPlanePitch = 0; // positive = bow up (+X pitch torque)

    if (propInWater) {
      // Project thrust mostly horizontally so bow-up planing never launches the boat skyward
      tmpFwdFlat.set(tmpForward.x, clamp(tmpForward.y, -0.14, 0.12), tmpForward.z);
      if (tmpFwdFlat.lengthSq() < 1e-6) tmpFwdFlat.set(0, 0, -1);
      else tmpFwdFlat.normalize();

      if (reversingAgainstMotion) {
        const brakeMag = Math.min(spec.brakeForce * stepDt, Math.abs(fwdSpeed) * mass);
        const sign = fwdSpeed > 0 ? -1 : 1;
        v.body.applyImpulse(
          {
            x: tmpFwdFlat.x * sign * brakeMag,
            y: tmpFwdFlat.y * sign * brakeMag,
            z: tmpFwdFlat.z * sign * brakeMag,
          },
          true
        );
      } else if (Math.abs(throttle) > 0.02 && !handbrake) {
        v.body.wakeUp();
        const cap = throttle > 0 ? activeMaxFwd : maxRevMs;
        if ((throttle > 0 && fwdSpeed < cap) || (throttle < 0 && fwdSpeed > -cap)) {
          const totalThrust =
            (throttle > 0 ? spec.engineForce : spec.brakeForce * 0.62) +
            (v.isBoosting ? spec.nitroForce : 0);
          const headroom = clamp(1 - Math.abs(fwdSpeed) / Math.max(1, cap), 0, 1);
          const thrustScale = 0.25 + 0.75 * Math.sqrt(headroom);
          // Partially offset Rapier's isotropic linearDamping (0.55) along the keel so boats reach spec.maxSpeedKmh
          const sameDir = (throttle > 0 && fwdSpeed > 0) || (throttle < 0 && fwdSpeed < 0);
          const dampComp = sameDir ? fwdSpeed * mass * 0.45 * Math.abs(throttle) * stepDt : 0;
          const thrustImp = throttle * totalThrust * thrustScale * stepDt + dampComp;
          v.body.applyImpulse(
            {
              x: tmpFwdFlat.x * thrustImp,
              y: tmpFwdFlat.y * thrustImp,
              z: tmpFwdFlat.z * thrustImp,
            },
            true
          );
        }
      }

      // Subtle bow-up planing trim & dynamic hull lift at high forward speed
      if (fwdSpeed > 4.0) {
        const planeFrac = clamp((fwdSpeed - 4.0) / Math.max(1, maxSpeedMs * 0.72), 0, 1);
        targetPlanePitch = planeFrac * (isYacht ? 0.065 : 0.19) * (0.45 + 0.55 * Math.max(0, throttle));
        if (!isYacht) {
          const liftImp = mass * gAbs * 0.14 * planeFrac * stepDt;
          v.body.applyImpulse({ x: 0, y: liftImp, z: 0 }, true);
        }
      }

      // Rudder yaw torque proportional to speed + low-speed bow-thruster maneuverability
      const speedTurn = clamp(Math.abs(fwdSpeed) / 7.5, 0, 1);
      const revSign = fwdSpeed < -1.0 ? -1 : 1;
      const maxYawRate = isYacht ? 0.62 : 1.38;
      const targetYawRate = steer * revSign * maxYawRate * (0.44 + 0.56 * speedTurn);
      const curYawRate = tmpAngVel.dot(tmpUp);
      const yawGain = isYacht ? 4.2 : 6.4;
      const maxYawImp = iyy * 4.0 * stepDt;
      const yawImp = clamp(
        (targetYawRate - curYawRate) * iyy * clamp(yawGain * stepDt, 0, 0.75),
        -maxYawImp,
        maxYawImp
      );
      if (Math.abs(steer) > 0.02) v.body.wakeUp();
      v.body.applyTorqueImpulse(
        { x: tmpUp.x * yawImp, y: tmpUp.y * yawImp, z: tmpUp.z * yawImp },
        true
      );

      // Inward throttle banking when carving turns forward
      if (fwdSpeed > 2.2 && Math.abs(steer) > 0.01) {
        const bankFrac = clamp((fwdSpeed - 2.2) / Math.max(1, maxSpeedMs * 0.58), 0, 1);
        const maxBank = isYacht ? 0.095 : 0.34;
        // Turning left (steer > 0) dips port/left side and raises right (+right.y)
        targetBankRoll = steer * bankFrac * maxBank;
      }
    }

    // Gentle upright stabilization (combines target roll bank & target planing pitch)
    const curRoll = Math.asin(clamp(tmpRight.y, -1, 1));
    const curPitch = Math.asin(clamp(tmpForward.y, -1, 1));
    const rollVel = -tmpAngVel.dot(tmpForward); // angular velocity around +Z (lean-left positive)
    const pitchVel = tmpAngVel.dot(tmpRight); // angular velocity around +X (bow-up positive)

    const rollStiff = isYacht ? 7.5 : 13.5;
    const rollDamp = isYacht ? 4.2 : 5.6;
    const pitchStiff = isYacht ? 6.0 : 9.5;
    const pitchDamp = isYacht ? 3.8 : 4.8;

    const rollImp = clamp(
      ((targetBankRoll - curRoll) * rollStiff - rollVel * rollDamp) * izz * subFrac * stepDt,
      -izz * 8.0 * stepDt,
      izz * 8.0 * stepDt
    );
    const pitchImp = clamp(
      ((targetPlanePitch - curPitch) * pitchStiff - pitchVel * pitchDamp) * ixx * subFrac * stepDt,
      -ixx * 6.0 * stepDt,
      ixx * 6.0 * stepDt
    );

    // +Z local = -tmpForward; +X local = +tmpRight
    v.body.applyTorqueImpulse(
      {
        x: -tmpForward.x * rollImp + tmpRight.x * pitchImp,
        y: -tmpForward.y * rollImp + tmpRight.y * pitchImp,
        z: -tmpForward.z * rollImp + tmpRight.z * pitchImp,
      },
      true
    );

    // Extra anti-capsize torque if violently flipped near upside-down
    if (tmpUp.y < 0.2) {
      tmpAxis.crossVectors(tmpUp, WORLD_UP);
      if (tmpAxis.lengthSq() < 1e-4) tmpAxis.copy(tmpForward);
      else tmpAxis.normalize();
      const recoverImp = izz * 12.0 * stepDt;
      v.body.applyTorqueImpulse(
        { x: tmpAxis.x * recoverImp, y: tmpAxis.y * recoverImp, z: tmpAxis.z * recoverImp },
        true
      );
    }

    // Smooth angular wave damping (paired with Rapier body angularDamping = 1.35)
    const curAv = v.body.angvel();
    const angDamp = Math.exp(-(isYacht ? 0.9 : 1.1) * subFrac * stepDt);
    v.body.setAngvel({ x: curAv.x * angDamp, y: curAv.y * angDamp, z: curAv.z * angDamp }, true);
  }

  // 4. Telemetry (RPM & gear)
  if (!input) {
    v.rpm = 0;
    v.gear = 'N';
  } else {
    const speedRatio = clamp(Math.abs(fwdSpeed) / Math.max(1, maxSpeedMs), 0, 1);
    const load = Math.abs(throttle);
    v.rpm = clamp(0.14 + speedRatio * 0.54 + load * 0.32 + (v.isBoosting ? 0.16 : 0), 0.12, 1.0);
    if (fwdSpeed < -0.7 || (throttle < -0.15 && Math.abs(fwdSpeed) <= 0.7)) {
      v.gear = 'R';
    } else if (Math.abs(fwdSpeed) < 0.45 && load < 0.05) {
      v.gear = 'N';
    } else {
      v.gear = 'D';
    }
  }
  v.altitudeM = Math.max(0, tmpPos.y - ctx.ocean.waterLevel);
}

export function updateBoatVehicleVisuals(
  v: VehicleInstance,
  dt: number,
  input: VehicleControlInput | null,
  ctx: VehiclePhysicsContext
): void {
  if (!Number.isFinite(dt) || dt <= 0) return;
  const frameDt = Math.min(dt, 0.05);
  const isYacht = v.id === 'luxury_yacht';
  const flipped = v.extra.meshFlipped === 1;
  const maxSpeedMs = Math.max(1, v.spec.maxSpeedKmh / 3.6);
  const speedRatio = clamp(v.speedMs / maxSpeedMs, 0, 1.3);

  // Spin twin marine propellers rapidly around local Z
  const props = v.pivots.propellers;
  if (props.length > 0) {
    const throttle = input ? clamp(input.throttle, -1, 1) : 0;
    const idleSpin = input ? 2.8 : 0;
    const driveSpin = (Math.abs(throttle) * 44 + speedRatio * 22 + (v.isBoosting ? 24 : 0)) * (throttle < -0.1 ? -0.7 : 1);
    const spinRate = Math.abs(throttle) > 0.03 || v.speedMs > 0.8 ? driveSpin : idleSpin;
    for (let i = 0; i < props.length; i++) {
      // Counter-rotating twin screws
      const dir = i % 2 === 0 ? 1 : -1;
      props[i].rotation.z += spinRate * dir * frameDt;
      if (props[i].rotation.z > Math.PI * 20) props[i].rotation.z -= Math.PI * 20;
      if (props[i].rotation.z < -Math.PI * 20) props[i].rotation.z += Math.PI * 20;
    }
  }

  // Rotate helm steering wheel smoothly
  const sw = v.pivots.steeringWheel;
  if (sw) {
    const steer = v.extra.steerAngle ?? 0;
    const spinSign = flipped ? 1 : -1;
    sw.rotation.z = -spinSign * steer * 2.8;
  }

  // Emit pooled whitewater wake spray from Wake_L / Wake_R (or stern fallback) when moving in water
  const submergedCount = v.extra.submergedCount ?? 0;
  if (submergedCount > 0 && v.speedMs > 1.8 && ctx.particleScale > 0.01) {
    v.wakeAccum += frameDt;
    const baseInterval = isYacht ? 0.075 : 0.042;
    const speedBoost = clamp(0.6 + speedRatio * 0.75, 0.6, 1.4);
    const interval = Math.max(0.025, baseInterval / (Math.max(0.25, ctx.particleScale) * speedBoost));

    if (v.wakeAccum >= interval) {
      v.wakeAccum = 0;
      const emitters = v.pivots.wakeEmitters;
      const sizeStart = (isYacht ? 1.55 : 0.62) * (0.65 + speedRatio * 0.55);
      const sizeEnd = (isYacht ? 5.8 : 2.85) * (0.65 + speedRatio * 0.65);
      const life = isYacht ? 1.55 : 0.95;

      if (emitters.length > 0) {
        for (let i = 0; i < emitters.length; i++) {
          emitters[i].getWorldPosition(tmpWakePos);
          const waveY = ctx.ocean.sampleWaveHeight(tmpWakePos.x, tmpWakePos.z);
          tmpWakePos.y = Math.max(tmpWakePos.y, waveY + 0.14);
          ctx.vfx.spawnSmoke(tmpWakePos, 0xeef8ff, sizeStart, sizeEnd, life);
        }
      } else {
        // Stern fallback offsets when a GLB omits Wake_* pivots
        tmpBackDir.set(0, 0, 1).applyQuaternion(v.root.quaternion);
        tmpRight.set(1, 0, 0).applyQuaternion(v.root.quaternion);
        const sternDist = v.spec.halfExtents[2] * 0.95;
        const sideDist = v.spec.halfExtents[0] * 0.62;
        for (let s = -1; s <= 1; s += 2) {
          tmpWakePos
            .copy(v.root.position)
            .addScaledVector(tmpBackDir, sternDist)
            .addScaledVector(tmpRight, s * sideDist);
          tmpWakePos.y = ctx.ocean.sampleWaveHeight(tmpWakePos.x, tmpWakePos.z) + 0.14;
          ctx.vfx.spawnSmoke(tmpWakePos, 0xeef8ff, sizeStart, sizeEnd, life);
        }
      }

      // Extra bow chine mist when planing fast on medium+ particle budgets
      if (!isYacht && v.forwardSpeedMs > 15 && ctx.particleScale >= 0.6 && Math.random() < 0.65) {
        tmpForward.set(0, 0, -1).applyQuaternion(v.root.quaternion);
        tmpRight.set(1, 0, 0).applyQuaternion(v.root.quaternion);
        const side = Math.random() < 0.5 ? -1 : 1;
        tmpSprayPos
          .copy(v.root.position)
          .addScaledVector(tmpForward, v.spec.halfExtents[2] * 0.55)
          .addScaledVector(tmpRight, side * v.spec.halfExtents[0] * 0.9);
        tmpSprayPos.y = ctx.ocean.sampleWaveHeight(tmpSprayPos.x, tmpSprayPos.z) + 0.18;
        ctx.vfx.spawnSmoke(tmpSprayPos, 0xeef8ff, 0.42, 1.85, 0.55);
      }
    }
  }
}
