import * as THREE from 'three';
import { AssetLoader } from '../assets/assetLoader';
import type { CharacterJoints, LoadedCharacterAsset } from '../assets/types';
import { COLLISION_GROUPS, makeCollisionGroups } from '../core/config';
import { InputManager } from '../core/input';
import { PhysicsWorld, RAPIER } from '../core/physics';
import type { GodModeState } from '../core/types';
import { OceanSystem } from '../world/oceanBuoyancy';

export interface PlayerStateSnapshot {
  health: number;
  maxHealth: number;
  stamina: number;
  isGrounded: boolean;
  isSwimming: boolean;
  isSprinting: boolean;
  isRagdoll: boolean;
  speed: number;
}

const CAPSULE_HALF_HEIGHT = 0.55;
const CAPSULE_RADIUS = 0.35;
const FOOT_OFFSET_Y = -(CAPSULE_HALF_HEIGHT + CAPSULE_RADIUS); // -0.90m (capsule bottom = feet)
const HIPS_REST_Y = 0.96;

const WALK_SPEED = 4.8;
const SPRINT_SPEED = 9.0;
const AIM_WALK_SPEED = 3.2;
const SWIM_SPEED = 4.4;
const SWIM_SPRINT_SPEED = 6.8;
const JUMP_IMPULSE_VEL = 9.4;
const SUPER_JUMP_MULTIPLIER = 2.3;

const MOUSE_SENSITIVITY = 0.0024;
const MIN_PITCH = -1.12;
const MAX_PITCH = 1.22;

const CAM_NORMAL_DIST = 4.25;
const CAM_AIM_DIST = 1.95;
const CAM_NORMAL_SHOULDER = 0.58;
const CAM_AIM_SHOULDER = 0.7;
const CAM_NORMAL_HEIGHT = 0.24;
const CAM_AIM_HEIGHT = 0.16;

function normalizeAngle(angle: number): number {
  let a = angle;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

function dampAngle(current: number, target: number, lambda: number, dt: number): number {
  const diff = normalizeAngle(target - current);
  return current + diff * (1 - Math.exp(-lambda * dt));
}

export class PlayerController {
  public root: THREE.Group;
  public weaponMount: THREE.Group;
  public yaw = 0;
  public pitch = -0.14;
  public health = 100;
  public maxHealth = 100;
  public stamina = 100;
  public isRagdoll = false;
  public isSwimming = false;
  public isGrounded = false;

  private body: RAPIER.RigidBody | null = null;
  private collider: RAPIER.Collider | null = null;
  private characterAsset: LoadedCharacterAsset | null = null;
  private joints: CharacterJoints | null = null;

  private characterYaw = Math.PI;
  private isSprinting = false;
  private horizontalSpeed = 0;
  private walkPhase = 0;
  private swimPhase = 0;
  private idleTime = 0;
  private jumpCooldown = 0;
  private ragdollTimer = 0;
  private ragdollMinDuration = 0;
  private ragdollAutoDuration = 3.8;
  private isBailoutRagdoll = false;
  private isDowned = false;
  private respawnTimer = 0;
  private aimBlend = 0;
  private currentCamDist = CAM_NORMAL_DIST;
  private initialized = false;

  private readonly groundNormal = new THREE.Vector3(0, 1, 0);
  private readonly camCollisionMask = makeCollisionGroups(
    0xffff,
    COLLISION_GROUPS.WORLD | COLLISION_GROUPS.VEHICLE | COLLISION_GROUPS.DESTRUCTIBLE
  );

  // Reusable scratch vectors/quaternions (zero per-frame heap allocations)
  private readonly tmpPos = new THREE.Vector3();
  private readonly tmpVel = new THREE.Vector3();
  private readonly tmpForward = new THREE.Vector3();
  private readonly tmpRight = new THREE.Vector3();
  private readonly tmpMove = new THREE.Vector3();
  private readonly tmpRayOrigin = new THREE.Vector3();
  private readonly tmpRayDir = new THREE.Vector3();
  private readonly tmpPivot = new THREE.Vector3();
  private readonly tmpLookDir = new THREE.Vector3();
  private readonly tmpDesiredCam = new THREE.Vector3();
  private readonly tmpCamTarget = new THREE.Vector3();
  private readonly tmpQuat = new THREE.Quaternion();
  private readonly tmpUp = new THREE.Vector3(0, 1, 0);
  private readonly tmpMuzzleLocal = new THREE.Vector3(0, 0.04, 0.44);

  constructor(
    private readonly scene: THREE.Scene,
    private readonly physics: PhysicsWorld,
    private readonly assetLoader: AssetLoader
  ) {
    this.root = new THREE.Group();
    this.root.name = 'PlayerControllerRoot';

    this.weaponMount = new THREE.Group();
    this.weaponMount.name = 'weaponMount';
    this.weaponMount.position.set(0, -0.58, 0.03);
    // Align weaponMount so when Arm_R is raised forward (rx ≈ -PI/2), +Y is up and +Z is forward
    this.weaponMount.rotation.set(Math.PI * 0.5, 0, 0);

    this.scene.add(this.root);
  }

  public async init(spawnPos: THREE.Vector3): Promise<void> {
    if (this.initialized) {
      this.teleport(spawnPos.x, spawnPos.y, spawnPos.z);
      return;
    }

    // 1. Load smooth anatomical 'civilian_casual' character rig from Phase 2 AssetLoader
    const asset = await this.assetLoader.loadCharacter('civilian_casual', 0);
    this.characterAsset = asset;
    this.joints = asset.joints;

    // Position visual rig so feet (y=0 in rig local space) rest at bottom of physics capsule
    asset.root.position.set(0, FOOT_OFFSET_Y, 0);
    this.root.add(asset.root);

    // Attach weaponMount to Arm_R hand so WeaponSystem can mount held 3D weapons cleanly
    this.joints.armR.add(this.weaponMount);

    // 2. Create Rapier3D dynamic capsule rigid body with locked rotations while upright
    const bodyDesc = RAPIER.RigidBodyDesc.dynamic()
      .setTranslation(spawnPos.x, spawnPos.y, spawnPos.z)
      .setLinearDamping(0.25)
      .setAngularDamping(2.0)
      .lockRotations()
      .setCcdEnabled(true);

    this.body = this.physics.world.createRigidBody(bodyDesc);

    const playerGroups = makeCollisionGroups(
      COLLISION_GROUPS.PLAYER,
      COLLISION_GROUPS.WORLD |
        COLLISION_GROUPS.VEHICLE |
        COLLISION_GROUPS.TRAFFIC |
        COLLISION_GROUPS.PED |
        COLLISION_GROUPS.DESTRUCTIBLE |
        COLLISION_GROUPS.DEBRIS
    );

    const colDesc = RAPIER.ColliderDesc.capsule(CAPSULE_HALF_HEIGHT, CAPSULE_RADIUS)
      .setMass(78)
      .setFriction(0.0)
      .setFrictionCombineRule(RAPIER.CoefficientCombineRule.Min)
      .setRestitution(0.0)
      .setCollisionGroups(playerGroups);

    this.collider = this.physics.world.createCollider(colDesc, this.body);

    const tag = { kind: 'player' as const, id: 'player', object: this, material: 'flesh' as const };
    this.physics.registerBody(this.body, tag);
    this.physics.registerCollider(this.collider, tag);

    this.root.position.copy(spawnPos);
    this.characterYaw = this.yaw + Math.PI;
    this.root.rotation.set(0, this.characterYaw, 0);
    this.initialized = true;
  }

  public update(
    dt: number,
    input: InputManager,
    camera: THREE.PerspectiveCamera,
    ocean: OceanSystem,
    godMode: GodModeState,
    aiming: boolean,
    recoilPitchKick: number,
    hasWeapon: boolean
  ): void {
    if (!this.body) return;
    const clampedDt = Math.min(Math.max(dt, 0.0001), 0.05);
    this.idleTime += clampedDt;
    if (this.jumpCooldown > 0) this.jumpCooldown = Math.max(0, this.jumpCooldown - clampedDt);

    // Maintain God Mode vitals
    if (godMode.enabled && godMode.infiniteHealth) {
      this.health = this.maxHealth;
      if (this.isDowned) {
        this.isDowned = false;
        this.respawnTimer = 0;
      }
    }
    if (godMode.enabled && godMode.infiniteStamina) {
      this.stamina = 100;
    }

    // 1. Mouse look (orbit camera yaw/pitch)
    if (!input.uiBlocking) {
      const look = input.consumeLook();
      if (look.dx !== 0 || look.dy !== 0) {
        this.yaw = normalizeAngle(this.yaw - look.dx * MOUSE_SENSITIVITY);
        this.pitch = THREE.MathUtils.clamp(
          this.pitch - look.dy * MOUSE_SENSITIVITY,
          MIN_PITCH,
          MAX_PITCH
        );
      }
    }

    const t = this.body.translation();
    const lv = this.body.linvel();
    this.tmpPos.set(t.x, t.y, t.z);
    this.tmpVel.set(lv.x, lv.y, lv.z);

    // 2. Ragdoll state handling
    if (this.isRagdoll) {
      this.ragdollTimer += clampedDt;
      this.isGrounded = false;
      this.isSwimming = false;
      this.isSprinting = false;
      this.horizontalSpeed = Math.hypot(this.tmpVel.x, this.tmpVel.z);

      // Downed sandbox recovery: tumble for 2.4s then restore cleanly without soft-locking
      let shouldRecover = false;
      if (this.isDowned) {
        this.respawnTimer -= clampedDt;
        if (this.respawnTimer <= 0) {
          this.isDowned = false;
          this.respawnTimer = 0;
          this.health = this.maxHealth;
          this.stamina = 100;
          shouldRecover = true;
        }
      } else {
        const canManualRecover = this.ragdollTimer >= this.ragdollMinDuration;
        const spaceRecover = canManualRecover && input.wasPressed('Space');
        const autoLimit =
          !this.isBailoutRagdoll && godMode.enabled
            ? Math.min(this.ragdollAutoDuration, 1.6)
            : this.ragdollAutoDuration;
        shouldRecover = spaceRecover || this.ragdollTimer >= autoLimit;
      }

      if (shouldRecover) {
        this.recoverRagdoll();
      } else {
        // Apply water buoyancy even while ragdolled if player falls into the bay
        const water = ocean.getWaterInfo(this.tmpPos.x, this.tmpPos.y, this.tmpPos.z);
        if (water.inWater && water.depth > 0.1) {
          const upVel = THREE.MathUtils.clamp((water.surfaceY - this.tmpPos.y) * 5.0, -4, 5);
          this.body.setLinvel(
            {
              x: this.tmpVel.x * Math.exp(-2.5 * clampedDt),
              y: THREE.MathUtils.lerp(this.tmpVel.y, upVel, 1 - Math.exp(-5 * clampedDt)),
              z: this.tmpVel.z * Math.exp(-2.5 * clampedDt),
            },
            true
          );
        }
        this.syncVisualTransformRagdoll();
        this.animateRagdollJoints(clampedDt);
        this.updateOrbitCamera(clampedDt, camera, false, 0);
        return;
      }
    }

    // 3. Water & Grounded detection
    const water = ocean.getWaterInfo(this.tmpPos.x, this.tmpPos.y - 0.12, this.tmpPos.z);
    const enterWater = water.inWater && water.depth > 0.28;
    const stayWater = this.isSwimming && water.inWater && water.depth > 0.14;
    this.isSwimming = enterWater || stayWater;

    if (this.isSwimming) {
      this.isGrounded = false;
      this.groundNormal.set(0, 1, 0);
    } else {
      this.checkGrounded(this.tmpPos);
    }

    // 4. Read WASD + Sprint + Jump movement input
    let moveForward = 0;
    let moveRight = 0;
    if (input.isDown('KeyW') || input.isDown('ArrowUp')) moveForward += 1;
    if (input.isDown('KeyS') || input.isDown('ArrowDown')) moveForward -= 1;
    if (input.isDown('KeyD') || input.isDown('ArrowRight')) moveRight += 1;
    if (input.isDown('KeyA') || input.isDown('ArrowLeft')) moveRight -= 1;

    const hasMoveInput = moveForward !== 0 || moveRight !== 0;

    // Camera-relative horizontal basis
    this.tmpForward.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    this.tmpRight.set(Math.cos(this.yaw), 0, -Math.sin(this.yaw));

    this.tmpMove.set(0, 0, 0);
    if (hasMoveInput) {
      this.tmpMove
        .addScaledVector(this.tmpForward, moveForward)
        .addScaledVector(this.tmpRight, moveRight)
        .normalize();
    }

    const wantsSprint =
      (input.isDown('ShiftLeft') || input.isDown('ShiftRight')) &&
      hasMoveInput &&
      !aiming;

    const infiniteStamina = godMode.enabled && godMode.infiniteStamina;
    if (wantsSprint && (infiniteStamina || this.stamina > 2)) {
      this.isSprinting = true;
      if (!infiniteStamina) {
        this.stamina = Math.max(0, this.stamina - 18 * clampedDt);
      }
    } else {
      this.isSprinting = false;
      if (!infiniteStamina) {
        this.stamina = Math.min(100, this.stamina + 22 * clampedDt);
      }
    }

    // 5. Apply movement physics (Swimming vs Ground/Air)
    let nextVx = this.tmpVel.x;
    let nextVy = this.tmpVel.y;
    let nextVz = this.tmpVel.z;

    if (this.isSwimming) {
      const targetSpeed = this.isSprinting ? SWIM_SPRINT_SPEED : SWIM_SPEED;
      const desiredVx = this.tmpMove.x * targetSpeed;
      const desiredVz = this.tmpMove.z * targetSpeed;
      const accel = 1 - Math.exp(-5.5 * clampedDt);
      nextVx = THREE.MathUtils.lerp(nextVx, desiredVx, accel);
      nextVz = THREE.MathUtils.lerp(nextVz, desiredVz, accel);

      // Smooth water surface buoyancy keeping head cleanly above wave surface
      const treadLift = input.isDown('Space') ? 0.28 : 0;
      const targetSurfaceBodyY = water.surfaceY - 0.18 + treadLift;
      const depthError = targetSurfaceBodyY - this.tmpPos.y;
      const targetVy = THREE.MathUtils.clamp(depthError * 6.5, -5.5, 5.5);
      nextVy = THREE.MathUtils.lerp(nextVy, targetVy, 1 - Math.exp(-7.0 * clampedDt));
    } else {
      const targetSpeed = aiming
        ? AIM_WALK_SPEED
        : this.isSprinting
          ? SPRINT_SPEED
          : WALK_SPEED;

      let desiredVx = this.tmpMove.x * targetSpeed;
      let desiredVz = this.tmpMove.z * targetSpeed;
      let slopeVy: number | null = null;

      // Smooth slope projection on San Francisco hills
      if (this.isGrounded && hasMoveInput && this.groundNormal.y < 0.995 && this.groundNormal.y > 0.45) {
        const dot = this.tmpMove.dot(this.groundNormal);
        const sx = this.tmpMove.x - this.groundNormal.x * dot;
        const sy = -this.groundNormal.y * dot;
        const sz = this.tmpMove.z - this.groundNormal.z * dot;
        const len = Math.hypot(sx, sy, sz);
        if (len > 0.001) {
          desiredVx = (sx / len) * targetSpeed;
          slopeVy = (sy / len) * targetSpeed;
          desiredVz = (sz / len) * targetSpeed;
        }
      }

      const accelRate = this.isGrounded ? (hasMoveInput ? 14.0 : 16.0) : 4.2;
      const blend = 1 - Math.exp(-accelRate * clampedDt);
      nextVx = THREE.MathUtils.lerp(nextVx, desiredVx, blend);
      nextVz = THREE.MathUtils.lerp(nextVz, desiredVz, blend);

      if (this.isGrounded && this.jumpCooldown <= 0) {
        if (slopeVy !== null) {
          // Follow uphill/downhill slope smoothly without bouncing off hill crests
          nextVy = THREE.MathUtils.lerp(nextVy, Math.min(slopeVy, 7.5), 1 - Math.exp(-16 * clampedDt));
          if (slopeVy <= 0.05) {
            nextVy = Math.min(nextVy, -1.2);
          }
        } else if (!hasMoveInput && nextVy > -0.5 && nextVy < 1.0) {
          nextVy = -0.35;
        }
      }

      // Jump (with 2.3x Super-Jump in God Mode)
      if (input.wasPressed('Space') && this.isGrounded && this.jumpCooldown <= 0) {
        const mult = godMode.enabled && godMode.superJump ? SUPER_JUMP_MULTIPLIER : 1.0;
        nextVy = JUMP_IMPULSE_VEL * mult;
        this.isGrounded = false;
        this.jumpCooldown = 0.22;
      }
    }

    this.body.setLinvel({ x: nextVx, y: nextVy, z: nextVz }, true);
    this.horizontalSpeed = Math.hypot(nextVx, nextVz);

    // 6. Character facing yaw
    if (aiming || (hasWeapon && recoilPitchKick > 0.005)) {
      const targetYaw = normalizeAngle(this.yaw + Math.PI);
      this.characterYaw = dampAngle(this.characterYaw, targetYaw, 18.0, clampedDt);
    } else if (hasMoveInput) {
      const moveYaw = Math.atan2(this.tmpMove.x, this.tmpMove.z);
      this.characterYaw = dampAngle(this.characterYaw, moveYaw, 11.5, clampedDt);
    }

    // 7. Sync visual root transform & animate procedural skeletal joints
    const updatedT = this.body.translation();
    this.tmpPos.set(updatedT.x, updatedT.y, updatedT.z);
    this.root.position.copy(this.tmpPos);
    this.tmpQuat.setFromAxisAngle(this.tmpUp, this.characterYaw);
    this.root.quaternion.copy(this.tmpQuat);

    this.animateUprightJoints(clampedDt, aiming, recoilPitchKick, hasWeapon, nextVy);

    // 8. Third-person orbit camera with Rapier3D collision zoom
    this.updateOrbitCamera(clampedDt, camera, aiming, recoilPitchKick);
  }

  private checkGrounded(pos: THREE.Vector3): void {
    if (!this.body || this.jumpCooldown > 0) {
      this.isGrounded = false;
      return;
    }

    const rayMax = CAPSULE_HALF_HEIGHT + CAPSULE_RADIUS + 0.16;
    this.tmpRayDir.set(0, -1, 0);

    // Primary center ray + 4 perimeter probes so curbs/stairs never flicker grounded state
    const offsets: readonly [number, number][] = [
      [0, 0],
      [0.2, 0],
      [-0.2, 0],
      [0, 0.2],
      [0, -0.2],
    ];

    for (let i = 0; i < offsets.length; i++) {
      this.tmpRayOrigin.set(pos.x + offsets[i][0], pos.y, pos.z + offsets[i][1]);
      const hit = this.physics.castRay(
        this.tmpRayOrigin,
        this.tmpRayDir,
        rayMax,
        this.body,
        undefined,
        true
      );
      if (hit && hit.normal.y > 0.45) {
        this.isGrounded = true;
        this.groundNormal.copy(hit.normal);
        return;
      }
    }

    this.isGrounded = false;
    this.groundNormal.set(0, 1, 0);
  }

  private animateUprightJoints(
    dt: number,
    aiming: boolean,
    recoilPitchKick: number,
    hasWeapon: boolean,
    velY: number
  ): void {
    const j = this.joints;
    if (!j) return;

    const damp = (cur: number, target: number, lambda = 14) =>
      THREE.MathUtils.damp(cur, target, lambda, dt);

    let hipsY = HIPS_REST_Y;
    let hipsRx = 0;
    let hipsRz = 0;
    let spineRx = 0;
    let spineRy = 0;
    let spineRz = 0;
    let headRx = 0;
    let headRy = 0;
    let armLRx = 0;
    let armLRy = 0;
    let armLRz = 0.06;
    let armRRx = 0;
    let armRRy = 0;
    let armRRz = -0.06;
    let legLRx = 0;
    let legLRz = 0;
    let legRRx = 0;
    let legRRz = 0;

    if (this.isSwimming) {
      const swimFactor = THREE.MathUtils.clamp(this.horizontalSpeed / SWIM_SPEED, 0, 1.3);
      this.swimPhase += dt * (4.2 + swimFactor * 5.0);

      // Horizontal swimming posture pitched forward into the water
      hipsRx = THREE.MathUtils.lerp(0.28, 1.18, Math.min(1, swimFactor));
      hipsY = HIPS_REST_Y + Math.sin(this.swimPhase * 0.5) * 0.03;
      spineRx = 0.12 * swimFactor;
      // Tilt head up to stay above the wave surface
      headRx = -hipsRx * 0.72;

      // Flutter kick legs
      const kickAmp = 0.34 + 0.28 * Math.min(1, swimFactor);
      legLRx = Math.sin(this.swimPhase * 1.45) * kickAmp + 0.15;
      legRRx = -Math.sin(this.swimPhase * 1.45) * kickAmp + 0.15;

      // Alternating freestyle / breaststroke arm strokes
      if (swimFactor > 0.2) {
        const strokeL = Math.sin(this.swimPhase);
        const strokeR = Math.sin(this.swimPhase + Math.PI);
        armLRx = -1.65 + strokeL * 0.95;
        armRRx = -1.65 + strokeR * 0.95;
        armLRz = 0.32 + Math.cos(this.swimPhase) * 0.28;
        armRRz = -0.32 - Math.cos(this.swimPhase + Math.PI) * 0.28;
        spineRy = Math.sin(this.swimPhase) * 0.16;
      } else {
        // Treading water
        armLRx = -0.45 + Math.sin(this.swimPhase) * 0.25;
        armRRx = -0.45 - Math.sin(this.swimPhase) * 0.25;
        armLRz = 0.45 + Math.cos(this.swimPhase) * 0.2;
        armRRz = -0.45 - Math.cos(this.swimPhase) * 0.2;
      }
    } else if (!this.isGrounded) {
      // Airborne / jumping posture
      const rise = THREE.MathUtils.clamp(velY / 10, -1, 1);
      hipsY = HIPS_REST_Y + 0.02;
      spineRx = 0.08 - rise * 0.08;
      legLRx = -0.38 + rise * 0.12;
      legRRx = 0.32 - rise * 0.1;
      armLRx = -0.25 - rise * 0.25;
      armRRx = -0.25 - rise * 0.25;
      armLRz = 0.38;
      armRRz = -0.38;
    } else if (this.horizontalSpeed > 0.25) {
      // Walking & Sprinting cycle
      const sprintBlend = this.isSprinting ? 1 : 0;
      const speedNorm = THREE.MathUtils.clamp(this.horizontalSpeed / WALK_SPEED, 0.2, 2.0);
      this.walkPhase += dt * (3.2 + this.horizontalSpeed * (this.isSprinting ? 1.25 : 1.65));

      const stride = Math.sin(this.walkPhase);
      const bounce = Math.abs(Math.sin(this.walkPhase));

      const legAmp = THREE.MathUtils.lerp(0.54, 0.96, sprintBlend) * Math.min(1.15, speedNorm);
      const armAmp = THREE.MathUtils.lerp(0.42, 0.85, sprintBlend) * Math.min(1.15, speedNorm);

      hipsY = HIPS_REST_Y + bounce * THREE.MathUtils.lerp(0.032, 0.068, sprintBlend);
      hipsRz = stride * THREE.MathUtils.lerp(0.025, 0.045, sprintBlend);
      spineRx = THREE.MathUtils.lerp(0.06, 0.22, sprintBlend);
      spineRy = -stride * THREE.MathUtils.lerp(0.06, 0.13, sprintBlend);
      headRx = -spineRx * 0.45;

      legLRx = stride * legAmp;
      legRRx = -stride * legAmp;
      armLRx = -stride * armAmp;
      armRRx = stride * armAmp;
      armLRz = 0.08 + sprintBlend * 0.06;
      armRRz = -0.08 - sprintBlend * 0.06;
    } else {
      // Idle breathing
      const breath = Math.sin(this.idleTime * 2.1);
      hipsY = HIPS_REST_Y + breath * 0.008;
      spineRx = breath * 0.022;
      headRy = Math.sin(this.idleTime * 0.65) * 0.08;
      armLRz = 0.07 + breath * 0.015;
      armRRz = -0.07 - breath * 0.015;
    }

    // Upper-body weapon stance & aiming overlay (when not swimming)
    if (hasWeapon && !this.isSwimming) {
      const aimPitch = THREE.MathUtils.clamp(this.pitch, -0.85, 0.85);
      const recoil = THREE.MathUtils.clamp(recoilPitchKick, 0, 0.35);

      if (aiming || recoil > 0.008) {
        // Active two-handed aim over the right shoulder with pitch & recoil kickback
        spineRx = spineRx * 0.35 - aimPitch * 0.26 - recoil * 0.45;
        spineRy = -0.14;
        headRx = -aimPitch * 0.55 - recoil * 0.2;
        headRy = 0.1;

        armRRx = -Math.PI * 0.48 - aimPitch * 0.82 - recoil * 1.6;
        armRRy = 0.08;
        armRRz = -0.04;

        armLRx = -Math.PI * 0.38 - aimPitch * 0.6 - recoil * 0.9;
        armLRy = -0.44;
        armLRz = 0.14;
      } else {
        // Low-ready weapon carry while walking/sprinting/idle
        armRRx = -0.52 + Math.sin(this.walkPhase) * (this.horizontalSpeed > 0.3 ? 0.14 : 0.02);
        armRRy = 0.04;
        armRRz = -0.06;
      }
    }

    // Smoothly damp all 7 skeletal joints
    j.hips.position.y = damp(j.hips.position.y, hipsY, 16);
    j.hips.rotation.x = damp(j.hips.rotation.x, hipsRx, 12);
    j.hips.rotation.z = damp(j.hips.rotation.z, hipsRz, 14);

    j.spine.rotation.x = damp(j.spine.rotation.x, spineRx, 16);
    j.spine.rotation.y = damp(j.spine.rotation.y, spineRy, 16);
    j.spine.rotation.z = damp(j.spine.rotation.z, spineRz, 14);

    j.head.rotation.x = damp(j.head.rotation.x, headRx, 16);
    j.head.rotation.y = damp(j.head.rotation.y, headRy, 12);

    j.armL.rotation.x = damp(j.armL.rotation.x, armLRx, 18);
    j.armL.rotation.y = damp(j.armL.rotation.y, armLRy, 16);
    j.armL.rotation.z = damp(j.armL.rotation.z, armLRz, 16);

    j.armR.rotation.x = damp(j.armR.rotation.x, armRRx, 22);
    j.armR.rotation.y = damp(j.armR.rotation.y, armRRy, 18);
    j.armR.rotation.z = damp(j.armR.rotation.z, armRRz, 18);

    j.legL.rotation.x = damp(j.legL.rotation.x, legLRx, 16);
    j.legL.rotation.z = damp(j.legL.rotation.z, legLRz, 14);

    j.legR.rotation.x = damp(j.legR.rotation.x, legRRx, 16);
    j.legR.rotation.z = damp(j.legR.rotation.z, legRRz, 14);
  }

  private syncVisualTransformRagdoll(): void {
    if (!this.body) return;
    const t = this.body.translation();
    const r = this.body.rotation();
    this.root.position.set(t.x, t.y, t.z);
    this.root.quaternion.set(r.x, r.y, r.z, r.w);
  }

  private animateRagdollJoints(dt: number): void {
    const j = this.joints;
    if (!j || !this.body) return;

    const av = this.body.angvel();
    const spinEnergy = Math.min(1.5, Math.hypot(av.x, av.y, av.z) * 0.25 + 0.35);
    const t = this.ragdollTimer * 11.5;

    const damp = (cur: number, target: number) => THREE.MathUtils.damp(cur, target, 12, dt);

    j.hips.position.y = damp(j.hips.position.y, HIPS_REST_Y);
    j.hips.rotation.x = damp(j.hips.rotation.x, Math.sin(t * 0.7) * 0.25 * spinEnergy);
    j.spine.rotation.x = damp(j.spine.rotation.x, Math.cos(t * 0.85) * 0.45 * spinEnergy);
    j.spine.rotation.z = damp(j.spine.rotation.z, Math.sin(t * 0.9) * 0.35 * spinEnergy);
    j.head.rotation.x = damp(j.head.rotation.x, Math.sin(t * 1.1) * 0.5 * spinEnergy);
    j.head.rotation.y = damp(j.head.rotation.y, Math.cos(t * 0.95) * 0.4 * spinEnergy);

    j.armL.rotation.x = damp(j.armL.rotation.x, -0.9 + Math.sin(t * 1.25) * 1.1 * spinEnergy);
    j.armL.rotation.z = damp(j.armL.rotation.z, 0.75 + Math.cos(t * 1.1) * 0.5 * spinEnergy);
    j.armR.rotation.x = damp(j.armR.rotation.x, -0.9 + Math.cos(t * 1.3) * 1.1 * spinEnergy);
    j.armR.rotation.z = damp(j.armR.rotation.z, -0.75 - Math.sin(t * 1.15) * 0.5 * spinEnergy);

    j.legL.rotation.x = damp(j.legL.rotation.x, Math.sin(t * 1.15 + 1.0) * 0.9 * spinEnergy);
    j.legL.rotation.z = damp(j.legL.rotation.z, 0.22 * spinEnergy);
    j.legR.rotation.x = damp(j.legR.rotation.x, Math.cos(t * 1.2 + 0.5) * 0.9 * spinEnergy);
    j.legR.rotation.z = damp(j.legR.rotation.z, -0.22 * spinEnergy);
  }

  private updateOrbitCamera(
    dt: number,
    camera: THREE.PerspectiveCamera,
    aiming: boolean,
    recoilPitchKick: number
  ): void {
    const targetAim = aiming && !this.isRagdoll ? 1 : 0;
    this.aimBlend = THREE.MathUtils.damp(this.aimBlend, targetAim, 12.0, dt);

    const desiredDist = THREE.MathUtils.lerp(CAM_NORMAL_DIST, CAM_AIM_DIST, this.aimBlend);
    const shoulderOffset = THREE.MathUtils.lerp(CAM_NORMAL_SHOULDER, CAM_AIM_SHOULDER, this.aimBlend);
    const heightOffset = THREE.MathUtils.lerp(CAM_NORMAL_HEIGHT, CAM_AIM_HEIGHT, this.aimBlend);

    const effectivePitch = THREE.MathUtils.clamp(
      this.pitch + recoilPitchKick * 0.45,
      MIN_PITCH - 0.1,
      MAX_PITCH + 0.15
    );

    const pivotY = this.isSwimming || this.isRagdoll ? 0.35 : 0.62;
    this.tmpPivot.set(this.tmpPos.x, this.tmpPos.y + pivotY, this.tmpPos.z);

    const cosP = Math.cos(effectivePitch);
    const sinP = Math.sin(effectivePitch);
    const sinY = Math.sin(this.yaw);
    const cosY = Math.cos(this.yaw);

    this.tmpLookDir.set(-sinY * cosP, sinP, -cosY * cosP).normalize();
    this.tmpRight.set(cosY, 0, -sinY);

    // Desired unobstructed camera position behind right shoulder
    this.tmpDesiredCam
      .copy(this.tmpPivot)
      .addScaledVector(this.tmpLookDir, -desiredDist)
      .addScaledVector(this.tmpRight, shoulderOffset);
    this.tmpDesiredCam.y += heightOffset;

    // Rapier3D camera collision zoom raycast from head/pivot to desired camera position
    this.tmpRayDir.subVectors(this.tmpDesiredCam, this.tmpPivot);
    const fullDist = this.tmpRayDir.length();
    let allowedDist = fullDist;

    if (fullDist > 0.01 && this.body) {
      this.tmpRayDir.divideScalar(fullDist);
      const hit = this.physics.castRay(
        this.tmpPivot,
        this.tmpRayDir,
        fullDist + 0.25,
        this.body,
        this.camCollisionMask,
        true
      );
      if (hit) {
        allowedDist = Math.max(0.55, hit.distance - 0.32);
      }
    }

    // Fast pull-in when hitting geometry, smooth ease-out when clear
    const camLambda = allowedDist < this.currentCamDist ? 28.0 : 9.0;
    this.currentCamDist = THREE.MathUtils.damp(this.currentCamDist, allowedDist, camLambda, dt);

    camera.position
      .copy(this.tmpPivot)
      .addScaledVector(this.tmpRayDir, this.currentCamDist);

    // Look down the over-the-shoulder aim line so center crosshair aligns cleanly
    this.tmpCamTarget
      .copy(this.tmpPivot)
      .addScaledVector(this.tmpRight, shoulderOffset * 0.92)
      .addScaledVector(this.tmpLookDir, 32.0);
    this.tmpCamTarget.y += heightOffset * 0.4;

    camera.lookAt(this.tmpCamTarget);
  }

  public getPosition(out?: THREE.Vector3): THREE.Vector3 {
    const target = out ?? new THREE.Vector3();
    if (this.body) {
      const t = this.body.translation();
      return target.set(t.x, t.y, t.z);
    }
    return target.copy(this.root.position);
  }

  public getForward(out?: THREE.Vector3): THREE.Vector3 {
    const target = out ?? new THREE.Vector3();
    return target.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw)).normalize();
  }

  public getWeaponMuzzleWorld(out?: THREE.Vector3): THREE.Vector3 {
    const target = out ?? new THREE.Vector3();
    if (this.joints) {
      this.root.updateMatrixWorld(true);
      target.copy(this.tmpMuzzleLocal);
      this.weaponMount.localToWorld(target);
      return target;
    }
    this.getPosition(target);
    this.getForward(this.tmpForward);
    target.addScaledVector(this.tmpForward, 0.75);
    target.y += 0.45;
    return target;
  }

  /**
   * Applies damage to the player. Bypassed ONLY when `godMode.enabled && godMode.infiniteHealth`.
   * Returns actual damage applied. On 0 HP, triggers a 2.4s ragdoll tumble and auto-recovers cleanly.
   */
  public applyDamage(amount: number, godMode: GodModeState): number {
    if (!Number.isFinite(amount) || amount <= 0) return 0;
    if (godMode.enabled && godMode.infiniteHealth) return 0;
    if (this.isDowned) return 0;

    const prev = this.health;
    this.health = Math.max(0, this.health - amount);
    const applied = prev - this.health;

    if (this.health <= 0) {
      this.isDowned = true;
      this.respawnTimer = 2.4;
      if (!this.isRagdoll) {
        this.triggerRagdoll();
      }
      this.ragdollMinDuration = Math.max(this.ragdollMinDuration, 2.4);
      this.ragdollAutoDuration = Math.max(this.ragdollAutoDuration, 2.4);
    }
    return applied;
  }

  /**
   * Launches the player into a high-speed bailout ragdoll carrying the inherited vehicle velocity,
   * locking manual recovery briefly during the tumble before recovering smoothly to feet.
   */
  public triggerBailoutRagdoll(
    velocity: THREE.Vector3,
    spinImpulse?: THREE.Vector3,
    duration = 1.4
  ): void {
    if (!this.body) return;
    const safeDur = THREE.MathUtils.clamp(Number.isFinite(duration) ? duration : 1.4, 0.7, 3.0);
    this.isRagdoll = true;
    this.isBailoutRagdoll = true;
    this.ragdollTimer = 0;
    this.ragdollMinDuration = Math.min(safeDur * 0.72, 1.55);
    this.ragdollAutoDuration = safeDur;
    this.isGrounded = false;
    this.isSprinting = false;
    this.isSwimming = false;

    this.body.lockRotations(false, true);
    this.body.setAngularDamping(0.35);
    this.body.setLinearDamping(0.12);
    this.body.wakeUp();

    const vx = Number.isFinite(velocity.x) ? velocity.x : 0;
    const vy = Number.isFinite(velocity.y) ? velocity.y : 2.0;
    const vz = Number.isFinite(velocity.z) ? velocity.z : 0;
    this.body.setLinvel({ x: vx, y: vy, z: vz }, true);

    if (spinImpulse) {
      this.body.applyTorqueImpulse(
        {
          x: Number.isFinite(spinImpulse.x) ? spinImpulse.x : 0,
          y: Number.isFinite(spinImpulse.y) ? spinImpulse.y : 0,
          z: Number.isFinite(spinImpulse.z) ? spinImpulse.z : 0,
        },
        true
      );
    } else {
      this.body.applyTorqueImpulse({ x: 165, y: 65, z: -135 }, true);
    }
  }

  /**
   * Drives a lightweight procedural pose on the player's skeletal joints during vehicle entry
   * or NPC carjacking pull-out sequences (pass `null` to restore normal upright animation).
   */
  public setDoorActionAnim(kind: 'enter' | 'carjack' | null, t = 0): void {
    const j = this.joints;
    if (!j) return;
    const u = THREE.MathUtils.clamp(t, 0, 1);

    if (kind === null) {
      j.hips.position.y = HIPS_REST_Y;
      j.hips.rotation.set(0, 0, 0);
      j.spine.rotation.set(0, 0, 0);
      j.head.rotation.set(0, 0, 0);
      j.armL.rotation.set(0, 0, 0.06);
      j.armR.rotation.set(0, 0, -0.06);
      j.legL.rotation.set(0, 0, 0);
      j.legR.rotation.set(0, 0, 0);
      return;
    }

    if (kind === 'enter') {
      if (u < 0.4) {
        const p = u / 0.4;
        const ease = p * p * (3 - 2 * p);
        j.hips.position.y = HIPS_REST_Y;
        j.hips.rotation.set(0, 0, 0);
        j.spine.rotation.set(0.1 * ease, -0.22 * ease, 0);
        j.head.rotation.set(0, 0.12 * ease, 0);
        j.armR.rotation.set(-1.18 * ease, 0.24 * ease, -0.1);
        j.armL.rotation.set(-0.25 * ease, 0, 0.14);
        j.legL.rotation.set(0, 0, 0);
        j.legR.rotation.set(0, 0, 0);
      } else {
        const p = (u - 0.4) / 0.6;
        const stride = Math.sin(p * Math.PI);
        j.hips.position.y = HIPS_REST_Y - 0.18 * p;
        j.hips.rotation.set(0, 0, 0);
        j.spine.rotation.set(0.1 + 0.22 * p, -0.22 * (1 - p), 0);
        j.head.rotation.set(-0.14 * p, 0, 0);
        j.armR.rotation.set(-1.18 * (1 - p * 0.55), 0.18, -0.1);
        j.armL.rotation.set(-0.65 * p, -0.18 * p, 0.14);
        j.legL.rotation.set(-0.82 * stride - 0.35 * p, 0, 0);
        j.legR.rotation.set(0.45 * stride - 0.35 * p, 0, 0);
      }
      return;
    }

    // 'carjack': reach in & grab driver -> yank sideways out -> duck & board
    if (u < 0.3) {
      const p = u / 0.3;
      const ease = p * p * (3 - 2 * p);
      j.hips.position.y = HIPS_REST_Y - 0.06 * ease;
      j.hips.rotation.set(0, 0, 0);
      j.spine.rotation.set(0.32 * ease, -0.14 * ease, 0);
      j.head.rotation.set(-0.15 * ease, 0, 0);
      j.armL.rotation.set(-1.45 * ease, -0.28 * ease, 0.18);
      j.armR.rotation.set(-1.52 * ease, 0.28 * ease, -0.18);
      j.legL.rotation.set(-0.28 * ease, 0, 0);
      j.legR.rotation.set(0.24 * ease, 0, 0);
    } else if (u < 0.72) {
      const p = (u - 0.3) / 0.42;
      const pull = p * p * (3 - 2 * p);
      j.hips.position.y = HIPS_REST_Y - 0.06 + 0.04 * pull;
      j.hips.rotation.set(0, 0, -0.14 * pull);
      j.spine.rotation.set(0.32 - 0.42 * pull, -0.14 + 0.92 * pull, -0.12 * pull);
      j.head.rotation.set(0, -0.32 * pull, 0);
      j.armL.rotation.set(-1.45 + 0.62 * pull, -0.28 - 0.25 * pull, 0.32 * pull + 0.12);
      j.armR.rotation.set(-1.52 + 0.58 * pull, 0.28 + 0.15 * pull, -0.28 * pull - 0.12);
      j.legL.rotation.set(-0.28 + 0.18 * pull, 0, 0);
      j.legR.rotation.set(0.24 - 0.18 * pull, 0, 0);
    } else {
      const p = (u - 0.72) / 0.28;
      const stride = Math.sin(p * Math.PI);
      j.hips.position.y = HIPS_REST_Y - 0.02 - 0.18 * p;
      j.hips.rotation.set(0, 0, -0.14 * (1 - p));
      j.spine.rotation.set(-0.1 + 0.38 * p, 0.78 * (1 - p), -0.12 * (1 - p));
      j.head.rotation.set(-0.15 * p, -0.32 * (1 - p), 0);
      j.armL.rotation.set(-0.83 - 0.2 * p, -0.2 * p, 0.14);
      j.armR.rotation.set(-0.94 - 0.1 * p, 0.2 * p, -0.14);
      j.legL.rotation.set(-0.85 * stride - 0.35 * p, 0, 0);
      j.legR.rotation.set(0.45 * stride - 0.35 * p, 0, 0);
    }
  }

  public triggerRagdoll(impulse?: THREE.Vector3): void {
    if (!this.body) return;
    this.isRagdoll = true;
    this.isBailoutRagdoll = false;
    this.ragdollTimer = 0;
    this.ragdollMinDuration = 0;
    this.ragdollAutoDuration = 3.8;
    this.isGrounded = false;
    this.isSprinting = false;

    this.body.lockRotations(false, true);
    this.body.setAngularDamping(0.45);
    this.body.setLinearDamping(0.15);
    this.body.wakeUp();

    if (impulse) {
      this.body.applyImpulse({ x: impulse.x, y: impulse.y, z: impulse.z }, true);
    } else {
      // Dramatic test tumble forward + upward
      const fx = -Math.sin(this.yaw);
      const fz = -Math.cos(this.yaw);
      this.body.applyImpulse({ x: fx * 260, y: 320, z: fz * 260 }, true);
    }

    this.body.applyTorqueImpulse(
      {
        x: (Math.random() - 0.5) * 140 + 45,
        y: (Math.random() - 0.5) * 90,
        z: (Math.random() - 0.5) * 140,
      },
      true
    );
  }

  public recoverRagdoll(): void {
    if (!this.body) return;
    const t = this.body.translation();
    this.isRagdoll = false;
    this.isBailoutRagdoll = false;
    this.ragdollTimer = 0;
    this.ragdollMinDuration = 0;
    this.ragdollAutoDuration = 3.8;

    this.body.lockRotations(true, true);
    this.body.setRotation({ x: 0, y: 0, z: 0, w: 1 }, true);
    this.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
    this.body.setLinvel({ x: 0, y: 1.2, z: 0 }, true);
    this.body.setTranslation({ x: t.x, y: t.y + 0.35, z: t.z }, true);
    this.body.setLinearDamping(0.25);
    this.body.setAngularDamping(2.0);
    this.body.wakeUp();

    this.root.position.set(t.x, t.y + 0.35, t.z);
    this.root.quaternion.setFromAxisAngle(this.tmpUp, this.characterYaw);
  }

  public teleport(x: number, y: number, z: number): void {
    if (this.isDowned) {
      this.isDowned = false;
      this.respawnTimer = 0;
      if (this.health <= 0) this.health = this.maxHealth;
    }
    if (this.isRagdoll) {
      this.recoverRagdoll();
    }
    if (this.body) {
      this.body.setTranslation({ x, y, z }, true);
      this.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
      this.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
      this.body.wakeUp();
    }
    this.root.position.set(x, y, z);
    this.isSwimming = false;
    this.isGrounded = false;
  }

  public setVisible(visible: boolean): void {
    this.root.visible = visible;
  }

  public getSnapshot(): PlayerStateSnapshot {
    return {
      health: this.health,
      maxHealth: this.maxHealth,
      stamina: this.stamina,
      isGrounded: this.isGrounded,
      isSwimming: this.isSwimming,
      isSprinting: this.isSprinting,
      isRagdoll: this.isRagdoll,
      speed: this.horizontalSpeed,
    };
  }
}
