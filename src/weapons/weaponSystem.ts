import * as THREE from 'three';
import type { SoundEngine } from '../core/audio';
import { COLLISION_GROUPS, makeCollisionGroups, WEAPON_LIST, WEAPONS, WORLD } from '../core/config';
import type { InputManager } from '../core/input';
import { PhysicsWorld, RAPIER } from '../core/physics';
import type { GodModeState, WeaponId, WeaponSpec } from '../core/types';
import type { VfxSystem } from '../graphics/vfx';
import type { VehicleInstance } from '../vehicles/vehicleTypes';
import type { DestructibleManager, DestructibleProp } from '../world/destructibles';

export type VehicleHitHandler = (
  vehicle: VehicleInstance,
  point: THREE.Vector3,
  normal: THREE.Vector3,
  damage: number,
  dir: THREE.Vector3,
  impulse: number,
  rayOrigin: THREE.Vector3
) => void;

export interface WeaponHudState {
  weapon: WeaponSpec;
  activeStickies: number;
  crosshairSpread: number;
  hitmarkerAlpha: number;
  scoped: boolean;
  recoilKick: number;
}

interface ActiveRocket {
  mesh: THREE.Group;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  age: number;
  maxLife: number;
  smokeAccum: number;
  radius: number;
  force: number;
}

interface ActiveSticky {
  mesh: THREE.Group;
  led: THREE.Mesh;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  stuck: boolean;
  age: number;
  radius: number;
  force: number;
  attachedBody: RAPIER.RigidBody | null;
  localOffset: THREE.Vector3;
  localQuat: THREE.Quaternion;
}

interface PendingDetonation {
  sticky: ActiveSticky;
  delay: number;
}

const MAX_ACTIVE_STICKIES = 16;

const DEFAULT_MAG_SIZE: Record<WeaponId, number> = {
  pistol: 12,
  pdw: 32,
  carbine: 30,
  sniper: 5,
  shotgun: 8,
  minigun: 150,
  rpg: 1,
  sticky: 5,
};

export class WeaponSystem {
  public currentId: WeaponId = 'carbine';
  public scoped = false;
  public activeStickiesCount = 0;

  private weaponRigGroup = new THREE.Group();
  private weaponMeshes = new Map<WeaponId, THREE.Group>();
  private minigunBarrels: THREE.Group | null = null;
  private heldStickyLed: THREE.Mesh | null = null;

  // Shared materials for held weapons & projectiles
  private matGunmetal: THREE.MeshStandardMaterial;
  private matPolymer: THREE.MeshStandardMaterial;
  private matChrome: THREE.MeshStandardMaterial;
  private matWood: THREE.MeshStandardMaterial;
  private matOlive: THREE.MeshStandardMaterial;
  private matC4Body: THREE.MeshStandardMaterial;
  private matLedRed: THREE.MeshBasicMaterial;
  private matRocketGlow: THREE.MeshBasicMaterial;

  // Shared projectile geometries
  private rocketBodyGeo = new THREE.CylinderGeometry(0.055, 0.055, 0.62, 8);
  private rocketNoseGeo = new THREE.ConeGeometry(0.085, 0.24, 8);
  private rocketFinGeo = new THREE.BoxGeometry(0.18, 0.015, 0.14);
  private rocketGlowGeo = new THREE.SphereGeometry(0.065, 6, 6);
  private stickyBrickGeo = new THREE.BoxGeometry(0.2, 0.075, 0.13);
  private stickyStrapGeo = new THREE.BoxGeometry(0.045, 0.082, 0.138);
  private stickyLedGeo = new THREE.SphereGeometry(0.018, 6, 6);

  // Firing & feel state
  private fireCooldown = 0;
  private reloadTimer = 0;
  private ammoInMag: Record<WeaponId, number>;
  private minigunSpin = 0;
  private crosshairSpread = 0;
  private hitmarkerAlpha = 0;
  private recoilKick = 0;
  private elapsedTime = 0;

  // Sniper FOV state
  private baseFov: number | null = null;
  private controllingFov = false;

  // Active projectiles
  private rockets: ActiveRocket[] = [];
  private stickies: ActiveSticky[] = [];
  private pendingDetonations: PendingDetonation[] = [];

  // Optional callback routing hitscan vehicle hits to VehicleManager (avoids circular imports)
  private vehicleHitHandler: VehicleHitHandler | null = null;

  // Raycast filter: hit everything except player capsule
  private readonly rayFilterGroups = makeCollisionGroups(
    0xffff,
    COLLISION_GROUPS.WORLD |
      COLLISION_GROUPS.VEHICLE |
      COLLISION_GROUPS.TRAFFIC |
      COLLISION_GROUPS.PED |
      COLLISION_GROUPS.DESTRUCTIBLE |
      COLLISION_GROUPS.DEBRIS
  );

  // Reusable scratch math objects
  private tmpCamPos = new THREE.Vector3();
  private tmpCamDir = new THREE.Vector3();
  private tmpCamRight = new THREE.Vector3();
  private tmpCamUp = new THREE.Vector3();
  private tmpShotDir = new THREE.Vector3();
  private tmpHitEnd = new THREE.Vector3();
  private tmpTarget = new THREE.Vector3();
  private tmpVecA = new THREE.Vector3();
  private tmpVecB = new THREE.Vector3();
  private tmpQuatA = new THREE.Quaternion();
  private tmpQuatB = new THREE.Quaternion();
  private readonly upAxis = new THREE.Vector3(0, 1, 0);

  constructor(
    private scene: THREE.Scene,
    private physics: PhysicsWorld,
    private vfx: VfxSystem,
    private audio: SoundEngine,
    private destructibles: DestructibleManager,
    private onExplosion: (center: THREE.Vector3, radius: number, force: number) => void
  ) {
    this.ammoInMag = { ...DEFAULT_MAG_SIZE };

    this.matGunmetal = new THREE.MeshStandardMaterial({
      color: 0x262b33,
      metalness: 0.82,
      roughness: 0.34,
    });
    this.matPolymer = new THREE.MeshStandardMaterial({
      color: 0x16191f,
      metalness: 0.22,
      roughness: 0.68,
    });
    this.matChrome = new THREE.MeshStandardMaterial({
      color: 0xa7b0bd,
      metalness: 0.92,
      roughness: 0.2,
    });
    this.matWood = new THREE.MeshStandardMaterial({
      color: 0x6b4426,
      metalness: 0.08,
      roughness: 0.72,
    });
    this.matOlive = new THREE.MeshStandardMaterial({
      color: 0x4b593c,
      metalness: 0.35,
      roughness: 0.56,
    });
    this.matC4Body = new THREE.MeshStandardMaterial({
      color: 0xb9a882,
      metalness: 0.1,
      roughness: 0.78,
    });
    this.matLedRed = new THREE.MeshBasicMaterial({
      color: 0xff2d20,
    });
    this.matRocketGlow = new THREE.MeshBasicMaterial({
      color: 0xff9b38,
    });

    this.weaponRigGroup.name = 'WeaponRig';
    this.buildHeldWeaponMeshes();
    this.updateHeldVisibility();
  }

  public setVehicleHitHandler(cb: VehicleHitHandler | null): void {
    this.vehicleHitHandler = cb;
  }

  public attachToMount(mount: THREE.Group): void {
    if (this.weaponRigGroup.parent) {
      this.weaponRigGroup.parent.remove(this.weaponRigGroup);
    }
    this.weaponRigGroup.position.set(0, 0, 0);
    this.weaponRigGroup.rotation.set(0, 0, 0);
    mount.add(this.weaponRigGroup);
    this.updateHeldVisibility();
  }

  public selectWeapon(id: WeaponId): void {
    if (!WEAPONS[id]) return;
    if (this.currentId === id) return;
    this.currentId = id;
    this.scoped = false;
    this.minigunSpin = 0;
    this.reloadTimer = 0;
    this.fireCooldown = Math.min(this.fireCooldown, 0.12);
    this.updateHeldVisibility();
    this.audio.playUiTick(780);
  }

  public cycleWeapon(delta: number): void {
    if (delta === 0) return;
    const idx = WEAPON_LIST.findIndex((w) => w.id === this.currentId);
    const step = delta > 0 ? 1 : -1;
    const nextIdx = (idx + step + WEAPON_LIST.length) % WEAPON_LIST.length;
    this.selectWeapon(WEAPON_LIST[nextIdx].id);
  }

  public detonateStickies(): number {
    const count = this.stickies.length;
    if (count === 0) return 0;

    this.audio.playBeep(2100, 0.08, 0.11);

    const toDetonate = this.stickies.splice(0, this.stickies.length);
    this.activeStickiesCount = 0;

    for (let i = 0; i < toDetonate.length; i++) {
      const sticky = toDetonate[i];
      if (i === 0) {
        this.explodeStickyNow(sticky);
      } else {
        this.pendingDetonations.push({ sticky, delay: i * 0.055 });
      }
    }
    return count;
  }

  public getStickyPositions(): { x: number; z: number }[] {
    return this.stickies.map((s) => ({ x: s.pos.x, z: s.pos.z }));
  }

  public update(
    dt: number,
    input: InputManager,
    camera: THREE.PerspectiveCamera,
    muzzleWorldPos: THREE.Vector3,
    godMode: GodModeState,
    canFire: boolean,
    aiming: boolean
  ): WeaponHudState {
    const clampedDt = Math.min(dt, 0.05);
    this.elapsedTime += clampedDt;

    // 1. Mouse wheel weapon cycling when active and UI not blocking
    if (!input.uiBlocking && canFire) {
      const wheel = input.consumeWheel();
      if (wheel !== 0) {
        this.cycleWeapon(wheel);
      }
    }

    const spec = WEAPONS[this.currentId];

    // 2. Cooldowns & decay
    if (this.fireCooldown > 0) this.fireCooldown = Math.max(0, this.fireCooldown - clampedDt);
    if (this.reloadTimer > 0) {
      this.reloadTimer = Math.max(0, this.reloadTimer - clampedDt);
      if (this.reloadTimer === 0) {
        this.ammoInMag[this.currentId] = DEFAULT_MAG_SIZE[this.currentId];
      }
    }
    this.crosshairSpread = Math.max(0, this.crosshairSpread - clampedDt * 3.2);
    this.hitmarkerAlpha = Math.max(0, this.hitmarkerAlpha - clampedDt * 3.6);
    this.recoilKick = Math.max(0, this.recoilKick - clampedDt * 7.5);

    // 3. Sniper scope & smooth FOV zoom
    const wantsScope = Boolean(spec.hasScope && aiming && canFire && !input.uiBlocking);
    this.scoped = wantsScope;
    this.updateCameraFov(clampedDt, camera, wantsScope);
    this.weaponRigGroup.visible = !this.scoped;

    // 4. Held weapon recoil animation, minigun barrel spin, held C4 LED blink
    this.weaponRigGroup.position.set(0, 0, this.recoilKick * 0.085);
    this.weaponRigGroup.rotation.set(this.recoilKick * 0.16, 0, 0);
    if (this.heldStickyLed && this.currentId === 'sticky') {
      this.heldStickyLed.visible = Math.sin(this.elapsedTime * 8.0) > -0.1;
    }

    // 5. Sticky bomb RMB detonation shortcut when sticky is equipped
    if (
      this.currentId === 'sticky' &&
      this.stickies.length > 0 &&
      canFire &&
      !input.uiBlocking &&
      input.wasMousePressed(2)
    ) {
      this.detonateStickies();
    }

    // 6. Firing logic
    const lmbHeld = !input.uiBlocking && input.isMouseDown(0);
    const lmbPressed = !input.uiBlocking && input.wasMousePressed(0);
    const infiniteAmmo = Boolean(godMode.enabled && godMode.infiniteAmmo);

    if (this.currentId === 'minigun') {
      const spinTime = spec.spinUpTime ?? 0.22;
      if (canFire && lmbHeld) {
        this.minigunSpin = Math.min(1, this.minigunSpin + clampedDt / spinTime);
      } else {
        this.minigunSpin = Math.max(0, this.minigunSpin - clampedDt * 2.4);
      }
      if (this.minigunBarrels && this.minigunSpin > 0.01) {
        this.minigunBarrels.rotation.z += clampedDt * (5 + this.minigunSpin * 38);
      }
    } else if (this.minigunSpin > 0) {
      this.minigunSpin = Math.max(0, this.minigunSpin - clampedDt * 3.0);
    }

    const wantsFire = canFire && (spec.automatic ? lmbHeld : lmbPressed);
    const spinReady = !spec.spinUpTime || this.minigunSpin >= 0.99;

    if (wantsFire && spinReady && this.fireCooldown <= 0 && (infiniteAmmo || this.reloadTimer <= 0)) {
      if (!infiniteAmmo && this.ammoInMag[this.currentId] <= 0) {
        this.reloadTimer = 1.25;
        this.audio.playUiTick(420);
      } else {
        this.fireWeapon(spec, camera, muzzleWorldPos, aiming);
        this.fireCooldown = 1 / Math.max(0.1, spec.fireRate);
        if (!infiniteAmmo) {
          this.ammoInMag[this.currentId] = Math.max(0, this.ammoInMag[this.currentId] - 1);
          if (this.ammoInMag[this.currentId] === 0) {
            this.reloadTimer = 1.25;
          }
        }
      }
    }

    // 7. Step active projectiles & queued sticky detonations
    this.updateRockets(clampedDt);
    this.updateStickies(clampedDt);
    this.updatePendingDetonations(clampedDt);
    this.activeStickiesCount = this.stickies.length;

    return {
      weapon: spec,
      activeStickies: this.activeStickiesCount,
      crosshairSpread: this.crosshairSpread,
      hitmarkerAlpha: this.hitmarkerAlpha,
      scoped: this.scoped,
      recoilKick: this.recoilKick,
    };
  }

  private updateCameraFov(dt: number, camera: THREE.PerspectiveCamera, wantsScope: boolean): void {
    if (wantsScope) {
      if (!this.controllingFov) {
        this.baseFov = camera.fov;
        this.controllingFov = true;
      }
      const nextFov = THREE.MathUtils.lerp(camera.fov, 18, 1 - Math.exp(-14 * dt));
      if (Math.abs(nextFov - camera.fov) > 0.01) {
        camera.fov = nextFov;
        camera.updateProjectionMatrix();
      }
    } else if (this.controllingFov && this.baseFov !== null) {
      const nextFov = THREE.MathUtils.lerp(camera.fov, this.baseFov, 1 - Math.exp(-12 * dt));
      if (Math.abs(this.baseFov - nextFov) < 0.08) {
        camera.fov = this.baseFov;
        camera.updateProjectionMatrix();
        this.controllingFov = false;
      } else {
        camera.fov = nextFov;
        camera.updateProjectionMatrix();
      }
    }
  }

  private fireWeapon(
    spec: WeaponSpec,
    camera: THREE.PerspectiveCamera,
    muzzleWorldPos: THREE.Vector3,
    aiming: boolean
  ): void {
    camera.getWorldPosition(this.tmpCamPos);
    camera.getWorldDirection(this.tmpCamDir);
    this.tmpCamRight.set(1, 0, 0).applyQuaternion(camera.quaternion).normalize();
    this.tmpCamUp.set(0, 1, 0).applyQuaternion(camera.quaternion).normalize();

    if (spec.isProjectile === 'rpg') {
      this.fireRocket(spec, muzzleWorldPos);
    } else if (spec.isProjectile === 'sticky') {
      this.throwSticky(spec, muzzleWorldPos);
    } else {
      this.fireHitscan(spec, muzzleWorldPos, aiming);
    }

    this.recoilKick = Math.min(1, this.recoilKick + spec.recoilPitch * 14);
    this.crosshairSpread = Math.min(1, this.crosshairSpread + spec.recoilPitch * 8.5 + 0.08);
  }

  private fireHitscan(spec: WeaponSpec, muzzleWorldPos: THREE.Vector3, aiming: boolean): void {
    const baseSpread = spec.spread * (this.scoped ? 0.12 : aiming ? 0.45 : 1.0);
    const dynamicSpread = baseSpread + this.crosshairSpread * spec.spread * 0.5;
    let hitRegistered = false;

    for (let i = 0; i < spec.pellets; i++) {
      // Uniform disk spread perpendicular to camera aim vector
      const angle = Math.random() * Math.PI * 2;
      const radius = Math.sqrt(Math.random()) * dynamicSpread;
      this.tmpShotDir
        .copy(this.tmpCamDir)
        .addScaledVector(this.tmpCamRight, Math.cos(angle) * radius)
        .addScaledVector(this.tmpCamUp, Math.sin(angle) * radius)
        .normalize();

      const hit = this.physics.castRay(
        this.tmpCamPos,
        this.tmpShotDir,
        spec.range,
        undefined,
        this.rayFilterGroups,
        true
      );

      if (hit) {
        this.tmpHitEnd.copy(hit.point);
        if (this.handleBulletImpact(spec, hit.point, hit.normal, this.tmpShotDir, hit.colliderHandle, hit.tag)) {
          hitRegistered = true;
        }
      } else {
        this.tmpHitEnd.copy(this.tmpCamPos).addScaledVector(this.tmpShotDir, spec.range);
      }

      this.vfx.spawnTracer(
        muzzleWorldPos,
        this.tmpHitEnd,
        spec.tracerColor,
        spec.tracerSpeed,
        spec.tracerLength
      );
    }

    this.vfx.spawnMuzzleFlash(muzzleWorldPos, this.tmpCamDir, spec.muzzleColor);
    if (spec.ejectShell) {
      this.vfx.spawnShell(muzzleWorldPos, this.tmpCamRight, this.tmpCamUp);
    }
    this.audio.playGunshot(spec.id);

    if (hitRegistered) {
      this.hitmarkerAlpha = 1.0;
    }
  }

  private handleBulletImpact(
    spec: WeaponSpec,
    point: THREE.Vector3,
    normal: THREE.Vector3,
    shotDir: THREE.Vector3,
    colliderHandle: number,
    tag: { kind: string; id: string; object?: unknown; material?: string } | undefined
  ): boolean {
    let hitTarget = false;
    let handledByVehicle = false;
    let skipStaticDecal = false;

    // 1. Destructible props (hydrants, storefront glass, streetlamps, barrels, crates, indoor props, gates)
    if (tag?.kind === 'destructible') {
      const prop =
        (tag.object as DestructibleProp | undefined) ?? this.destructibles.getPropById(tag.id);
      if (prop) {
        const impulseMag = Math.max(220, spec.impulse * 16);
        const justDestroyed = this.destructibles.damageProp(prop, spec.damage, point, shotDir, impulseMag);
        if (justDestroyed || prop.kind === 'glass' || prop.shatterOnHit || prop.destroyed) {
          skipStaticDecal = true;
        }
        hitTarget = true;
      }
    } else if (tag?.kind === 'vehicle') {
      hitTarget = true;
      const veh = tag.object as VehicleInstance | undefined;
      if (veh && this.vehicleHitHandler) {
        this.vehicleHitHandler(veh, point, normal, spec.damage, shotDir, spec.impulse, this.tmpCamPos);
        handledByVehicle = true;
      }
    } else if (tag?.kind === 'traffic' || tag?.kind === 'pedestrian') {
      hitTarget = true;
    }

    // 2. Apply physical impulse to any dynamic Rapier rigid body (skip duplicate if VehicleManager handled it)
    if (!handledByVehicle) {
      const collider = this.physics.world.getCollider(colliderHandle);
      const body = collider?.parent();
      if (body && body.isDynamic()) {
        body.wakeUp();
        const impScale = spec.impulse * 14;
        body.applyImpulseAtPoint(
          {
            x: shotDir.x * impScale,
            y: (shotDir.y + 0.15) * impScale,
            z: shotDir.z * impScale,
          },
          { x: point.x, y: point.y, z: point.z },
          true
        );
        hitTarget = true;
      }
    }

    // 3. Impact decals & sparks (VehicleManager owns attached local-space bullet holes & glass bursts)
    if (!handledByVehicle) {
      const mat = tag?.material;
      if (!skipStaticDecal && mat !== 'water' && mat !== 'glass' && mat !== 'flesh') {
        const decalScale = spec.id === 'sniper' ? 1.45 : spec.id === 'shotgun' ? 0.72 : 1.0;
        this.vfx.spawnBulletDecal(point, normal, decalScale);
      }

      if (mat !== 'glass') {
        const sparkCount = spec.id === 'shotgun' ? 4 : spec.id === 'sniper' ? 14 : 8;
        const sparkColor =
          mat === 'metal' || tag?.kind === 'vehicle'
            ? 0xffd275
            : mat === 'wood'
              ? 0xd6a56e
              : 0xffe4a8;
        this.vfx.spawnSparks(point, normal, sparkCount, sparkColor);
      }
    }

    return hitTarget;
  }

  private fireRocket(spec: WeaponSpec, muzzleWorldPos: THREE.Vector3): void {
    // Raycast from camera center so rocket converges cleanly on the reticle
    const aimHit = this.physics.castRay(
      this.tmpCamPos,
      this.tmpCamDir,
      spec.range,
      undefined,
      this.rayFilterGroups,
      true
    );
    if (aimHit && aimHit.distance > 3.0) {
      this.tmpTarget.copy(aimHit.point);
    } else {
      this.tmpTarget.copy(this.tmpCamPos).addScaledVector(this.tmpCamDir, spec.range);
    }

    const dir = this.tmpTarget.clone().sub(muzzleWorldPos).normalize();
    const spawnPos = muzzleWorldPos.clone().addScaledVector(dir, 0.45);

    const mesh = new THREE.Group();
    const body = new THREE.Mesh(this.rocketBodyGeo, this.matOlive);
    body.rotation.x = Math.PI * 0.5;
    mesh.add(body);

    const nose = new THREE.Mesh(this.rocketNoseGeo, this.matGunmetal);
    nose.rotation.x = Math.PI * 0.5;
    nose.position.z = 0.4;
    mesh.add(nose);

    const finH = new THREE.Mesh(this.rocketFinGeo, this.matChrome);
    finH.position.z = -0.24;
    mesh.add(finH);

    const finV = new THREE.Mesh(this.rocketFinGeo, this.matChrome);
    finV.rotation.z = Math.PI * 0.5;
    finV.position.z = -0.24;
    mesh.add(finV);

    const glow = new THREE.Mesh(this.rocketGlowGeo, this.matRocketGlow);
    glow.position.z = -0.34;
    mesh.add(glow);

    mesh.position.copy(spawnPos);
    mesh.lookAt(spawnPos.x + dir.x, spawnPos.y + dir.y, spawnPos.z + dir.z);
    this.scene.add(mesh);

    this.rockets.push({
      mesh,
      pos: spawnPos,
      vel: dir.clone().multiplyScalar(spec.tracerSpeed),
      age: 0,
      maxLife: 7.0,
      smokeAccum: 0,
      radius: spec.explosionRadius ?? 15,
      force: spec.explosionForce ?? 56000,
    });

    this.vfx.spawnMuzzleFlash(muzzleWorldPos, dir, spec.muzzleColor);
    this.vfx.spawnSmoke(
      muzzleWorldPos.clone().addScaledVector(dir, -0.55),
      0xd1d5db,
      0.55,
      2.4,
      0.95
    );
    this.audio.playGunshot('rpg');
  }

  private throwSticky(spec: WeaponSpec, muzzleWorldPos: THREE.Vector3): void {
    // Enforce cap by removing oldest sticky if full
    if (this.stickies.length >= MAX_ACTIVE_STICKIES) {
      const oldest = this.stickies.shift();
      if (oldest) this.scene.remove(oldest.mesh);
    }

    const dir = this.tmpCamDir.clone();
    dir.y += 0.22;
    dir.normalize();

    const spawnPos = muzzleWorldPos.clone().addScaledVector(dir, 0.35);

    const mesh = new THREE.Group();
    const brick = new THREE.Mesh(this.stickyBrickGeo, this.matC4Body);
    mesh.add(brick);

    const strapL = new THREE.Mesh(this.stickyStrapGeo, this.matPolymer);
    strapL.position.x = -0.055;
    mesh.add(strapL);

    const strapR = new THREE.Mesh(this.stickyStrapGeo, this.matPolymer);
    strapR.position.x = 0.055;
    mesh.add(strapR);

    const led = new THREE.Mesh(this.stickyLedGeo, this.matLedRed);
    led.position.set(0, 0.048, 0);
    mesh.add(led);

    mesh.position.copy(spawnPos);
    this.scene.add(mesh);

    this.stickies.push({
      mesh,
      led,
      pos: spawnPos,
      vel: dir.multiplyScalar(spec.tracerSpeed),
      stuck: false,
      age: 0,
      radius: spec.explosionRadius ?? 14,
      force: spec.explosionForce ?? 52000,
      attachedBody: null,
      localOffset: new THREE.Vector3(),
      localQuat: new THREE.Quaternion(),
    });
    this.activeStickiesCount = this.stickies.length;

    this.audio.playGunshot('sticky');
  }

  private updateRockets(dt: number): void {
    for (let i = this.rockets.length - 1; i >= 0; i--) {
      const r = this.rockets[i];
      r.age += dt;
      // Subtle ballistic arc
      r.vel.y -= 2.4 * dt;

      const speed = r.vel.length();
      const stepDist = speed * dt;
      this.tmpVecA.copy(r.vel).divideScalar(Math.max(0.001, speed));

      const hit = this.physics.castRay(
        r.pos,
        this.tmpVecA,
        stepDist + 0.45,
        undefined,
        this.rayFilterGroups,
        true
      );

      if (hit) {
        this.triggerRocketExplosion(r, hit.point);
        this.rockets.splice(i, 1);
        continue;
      }

      r.pos.addScaledVector(r.vel, dt);
      r.mesh.position.copy(r.pos);
      r.mesh.lookAt(r.pos.x + r.vel.x, r.pos.y + r.vel.y, r.pos.z + r.vel.z);

      r.smokeAccum += dt;
      if (r.smokeAccum >= 0.024) {
        r.smokeAccum = 0;
        this.tmpVecB.copy(r.pos).addScaledVector(this.tmpVecA, -0.42);
        this.vfx.spawnSmoke(this.tmpVecB, 0xd8dde3, 0.35, 2.3, 0.95);
      }

      if (r.pos.y <= WORLD.OCEAN_LEVEL || r.age >= r.maxLife) {
        this.triggerRocketExplosion(r, r.pos);
        this.rockets.splice(i, 1);
      }
    }
  }

  private triggerRocketExplosion(rocket: ActiveRocket, point: THREE.Vector3): void {
    this.scene.remove(rocket.mesh);
    this.vfx.spawnGtaExplosion(point, rocket.radius);
    this.onExplosion(point.clone(), rocket.radius, rocket.force);
    this.hitmarkerAlpha = 1.0;
  }

  private updateStickies(dt: number): void {
    for (let i = this.stickies.length - 1; i >= 0; i--) {
      const s = this.stickies[i];
      s.age += dt;

      if (!s.stuck) {
        s.vel.y += WORLD.GRAVITY * dt;
        const stepDist = s.vel.length() * dt;
        if (stepDist > 0.0001) {
          this.tmpVecA.copy(s.vel).divideScalar(stepDist / dt);
          const hit = this.physics.castRay(
            s.pos,
            this.tmpVecA,
            stepDist + 0.14,
            undefined,
            this.rayFilterGroups,
            true
          );

          if (hit) {
            this.stickBombToSurface(s, hit.point, hit.normal, hit.colliderHandle);
          } else {
            s.pos.addScaledVector(s.vel, dt);
            s.mesh.position.copy(s.pos);
            s.mesh.rotation.x += dt * 7.5;
            s.mesh.rotation.z += dt * 5.2;

            if (s.pos.y <= 0.06) {
              s.pos.y = 0.06;
              this.stickBombToSurface(s, s.pos, this.upAxis, -1);
            }
          }
        }
      } else if (s.attachedBody) {
        // Follow dynamic vehicle / prop rigid body if still alive in physics world
        if (this.physics.world.getRigidBody(s.attachedBody.handle)) {
          const t = s.attachedBody.translation();
          const r = s.attachedBody.rotation();
          this.tmpQuatA.set(r.x, r.y, r.z, r.w);
          s.pos.copy(s.localOffset).applyQuaternion(this.tmpQuatA).add(this.tmpVecA.set(t.x, t.y, t.z));
          s.mesh.position.copy(s.pos);
          s.mesh.quaternion.copy(this.tmpQuatA).multiply(s.localQuat);
        } else {
          s.attachedBody = null;
        }
      }

      // Blinking red LED indicator
      s.led.visible = Math.sin(s.age * (s.stuck ? 10.0 : 5.0)) > -0.15;
    }
  }

  private stickBombToSurface(
    sticky: ActiveSticky,
    point: THREE.Vector3,
    normal: THREE.Vector3,
    colliderHandle: number
  ): void {
    sticky.stuck = true;
    sticky.vel.set(0, 0, 0);
    sticky.pos.copy(point).addScaledVector(normal, 0.055);
    sticky.mesh.position.copy(sticky.pos);

    const n = this.tmpVecB.copy(normal).normalize();
    sticky.mesh.quaternion.setFromUnitVectors(this.upAxis, n);

    if (colliderHandle >= 0) {
      const collider = this.physics.world.getCollider(colliderHandle);
      const body = collider?.parent();
      if (body && body.isDynamic()) {
        sticky.attachedBody = body;
        const t = body.translation();
        const r = body.rotation();
        this.tmpQuatA.set(r.x, r.y, r.z, r.w);
        this.tmpQuatB.copy(this.tmpQuatA).invert();
        sticky.localOffset
          .copy(sticky.pos)
          .sub(this.tmpVecA.set(t.x, t.y, t.z))
          .applyQuaternion(this.tmpQuatB);
        sticky.localQuat.copy(this.tmpQuatB).multiply(sticky.mesh.quaternion);
      }
    }

    this.audio.playBeep(1520, 0.06, 0.09);
  }

  private updatePendingDetonations(dt: number): void {
    for (let i = this.pendingDetonations.length - 1; i >= 0; i--) {
      const item = this.pendingDetonations[i];
      item.delay -= dt;
      if (item.delay <= 0) {
        this.explodeStickyNow(item.sticky);
        this.pendingDetonations.splice(i, 1);
      }
    }
  }

  private explodeStickyNow(sticky: ActiveSticky): void {
    // Refresh position one last time if attached to a moving body
    if (sticky.attachedBody && this.physics.world.getRigidBody(sticky.attachedBody.handle)) {
      const t = sticky.attachedBody.translation();
      const r = sticky.attachedBody.rotation();
      this.tmpQuatA.set(r.x, r.y, r.z, r.w);
      sticky.pos
        .copy(sticky.localOffset)
        .applyQuaternion(this.tmpQuatA)
        .add(this.tmpVecA.set(t.x, t.y, t.z));
    }
    this.scene.remove(sticky.mesh);
    this.vfx.spawnGtaExplosion(sticky.pos, sticky.radius);
    this.onExplosion(sticky.pos.clone(), sticky.radius, sticky.force);
    this.hitmarkerAlpha = 1.0;
  }

  private updateHeldVisibility(): void {
    for (const [id, group] of this.weaponMeshes) {
      group.visible = id === this.currentId;
    }
  }

  private buildHeldWeaponMeshes(): void {
    const addBox = (
      parent: THREE.Group,
      w: number,
      h: number,
      d: number,
      x: number,
      y: number,
      z: number,
      mat: THREE.Material,
      rotX = 0
    ): THREE.Mesh => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
      m.position.set(x, y, z);
      if (rotX !== 0) m.rotation.x = rotX;
      m.castShadow = true;
      parent.add(m);
      return m;
    };

    const addCyl = (
      parent: THREE.Group,
      rTop: number,
      rBot: number,
      len: number,
      x: number,
      y: number,
      z: number,
      mat: THREE.Material,
      rotX = Math.PI * 0.5
    ): THREE.Mesh => {
      const m = new THREE.Mesh(new THREE.CylinderGeometry(rTop, rBot, len, 8), mat);
      m.position.set(x, y, z);
      m.rotation.x = rotX;
      m.castShadow = true;
      parent.add(m);
      return m;
    };

    // 1. Heavy Pistol (.50)
    const pistol = new THREE.Group();
    addBox(pistol, 0.042, 0.052, 0.24, 0, 0.045, -0.07, this.matGunmetal); // slide
    addBox(pistol, 0.036, 0.032, 0.2, 0, 0.012, -0.05, this.matPolymer); // frame
    addBox(pistol, 0.034, 0.115, 0.052, 0, -0.045, 0.01, this.matPolymer, 0.22); // grip
    addCyl(pistol, 0.012, 0.012, 0.05, 0, 0.048, -0.2, this.matChrome); // muzzle tip
    this.registerWeaponMesh('pistol', pistol);

    // 2. Combat PDW (9mm SMG)
    const pdw = new THREE.Group();
    addBox(pdw, 0.052, 0.075, 0.34, 0, 0.05, -0.1, this.matPolymer); // receiver
    addBox(pdw, 0.044, 0.025, 0.22, 0, 0.095, -0.12, this.matGunmetal); // top rail
    addCyl(pdw, 0.015, 0.015, 0.16, 0, 0.055, -0.34, this.matGunmetal); // barrel
    addBox(pdw, 0.034, 0.11, 0.05, 0, -0.04, 0.01, this.matPolymer, 0.2); // grip
    addBox(pdw, 0.028, 0.17, 0.042, 0, -0.06, -0.14, this.matGunmetal, 0.12); // extended mag
    addBox(pdw, 0.026, 0.085, 0.032, 0, -0.025, -0.23, this.matPolymer); // foregrip
    this.registerWeaponMesh('pdw', pdw);

    // 3. Carbine Rifle (MK II)
    const carbine = new THREE.Group();
    addBox(carbine, 0.056, 0.082, 0.38, 0, 0.055, -0.11, this.matGunmetal); // receiver
    addBox(carbine, 0.05, 0.058, 0.28, 0, 0.055, -0.38, this.matPolymer); // handguard
    addCyl(carbine, 0.014, 0.014, 0.24, 0, 0.058, -0.58, this.matGunmetal); // barrel
    addBox(carbine, 0.044, 0.095, 0.22, 0, 0.035, 0.16, this.matPolymer); // stock
    addBox(carbine, 0.034, 0.115, 0.052, 0, -0.04, 0.0, this.matPolymer, 0.22); // grip
    addBox(carbine, 0.03, 0.17, 0.058, 0, -0.065, -0.17, this.matGunmetal, 0.18); // curved mag
    addBox(carbine, 0.036, 0.042, 0.09, 0, 0.115, -0.12, this.matPolymer); // optic sight
    this.registerWeaponMesh('carbine', carbine);

    // 4. Heavy Sniper (.50 BMG)
    const sniper = new THREE.Group();
    addBox(sniper, 0.064, 0.088, 0.48, 0, 0.055, -0.14, this.matGunmetal); // heavy receiver
    addCyl(sniper, 0.018, 0.022, 0.62, 0, 0.062, -0.66, this.matGunmetal); // long barrel
    addBox(sniper, 0.055, 0.04, 0.09, 0, 0.062, -0.98, this.matChrome); // muzzle brake
    addBox(sniper, 0.05, 0.11, 0.28, 0, 0.032, 0.22, this.matPolymer); // stock
    addBox(sniper, 0.036, 0.11, 0.05, 0, -0.04, 0.02, this.matPolymer, 0.2); // grip
    addBox(sniper, 0.036, 0.11, 0.1, 0, -0.04, -0.18, this.matGunmetal); // .50 mag
    addCyl(sniper, 0.026, 0.022, 0.32, 0, 0.135, -0.16, this.matPolymer); // telescopic scope
    this.registerWeaponMesh('sniper', sniper);

    // 5. Pump Shotgun (12G)
    const shotgun = new THREE.Group();
    addBox(shotgun, 0.058, 0.078, 0.3, 0, 0.05, -0.08, this.matGunmetal); // receiver
    addCyl(shotgun, 0.018, 0.018, 0.54, 0, 0.072, -0.46, this.matGunmetal); // upper barrel
    addCyl(shotgun, 0.015, 0.015, 0.44, 0, 0.038, -0.41, this.matChrome); // tube mag
    addBox(shotgun, 0.056, 0.056, 0.2, 0, 0.036, -0.38, this.matWood); // pump forend
    addBox(shotgun, 0.048, 0.095, 0.28, 0, 0.01, 0.18, this.matWood, 0.15); // wood stock
    this.registerWeaponMesh('shotgun', shotgun);

    // 6. M134 Minigun
    const minigun = new THREE.Group();
    addCyl(minigun, 0.095, 0.095, 0.36, 0, 0.02, -0.08, this.matGunmetal); // motor housing
    addBox(minigun, 0.12, 0.14, 0.16, 0.08, -0.07, -0.04, this.matOlive); // ammo drum
    addBox(minigun, 0.03, 0.12, 0.24, 0, 0.14, -0.1, this.matPolymer); // top carry handle
    const barrelCluster = new THREE.Group();
    barrelCluster.position.set(0, 0.02, -0.52);
    for (let i = 0; i < 6; i++) {
      const ang = (i / 6) * Math.PI * 2;
      addCyl(
        barrelCluster,
        0.013,
        0.013,
        0.58,
        Math.cos(ang) * 0.048,
        Math.sin(ang) * 0.048,
        0,
        this.matChrome
      );
    }
    addCyl(barrelCluster, 0.068, 0.068, 0.035, 0, 0, -0.18, this.matGunmetal); // front clamp
    addCyl(barrelCluster, 0.068, 0.068, 0.035, 0, 0, 0.12, this.matGunmetal); // rear clamp
    minigun.add(barrelCluster);
    this.minigunBarrels = barrelCluster;
    this.registerWeaponMesh('minigun', minigun);

    // 7. RPG-7 Launcher
    const rpg = new THREE.Group();
    addCyl(rpg, 0.044, 0.044, 0.96, 0, 0.09, -0.12, this.matOlive); // main launch tube
    addCyl(rpg, 0.056, 0.056, 0.32, 0, 0.09, -0.04, this.matWood); // wood heat shield
    addCyl(rpg, 0.064, 0.042, 0.18, 0, 0.09, 0.42, this.matGunmetal); // rear exhaust cone
    addCyl(rpg, 0.078, 0.036, 0.22, 0, 0.09, -0.68, this.matOlive); // warhead body
    addCyl(rpg, 0.012, 0.078, 0.18, 0, 0.09, -0.88, this.matGunmetal); // warhead nose cone
    addBox(rpg, 0.036, 0.12, 0.052, 0, -0.01, -0.12, this.matPolymer, 0.18); // front pistol grip
    this.registerWeaponMesh('rpg', rpg);

    // 8. Sticky Bombs (C4 Brick)
    const sticky = new THREE.Group();
    const brick = new THREE.Mesh(this.stickyBrickGeo, this.matC4Body);
    brick.position.set(0, 0.02, -0.06);
    brick.rotation.x = 0.35;
    sticky.add(brick);
    const strap1 = new THREE.Mesh(this.stickyStrapGeo, this.matPolymer);
    strap1.position.set(-0.055, 0.02, -0.06);
    strap1.rotation.x = 0.35;
    sticky.add(strap1);
    const strap2 = new THREE.Mesh(this.stickyStrapGeo, this.matPolymer);
    strap2.position.set(0.055, 0.02, -0.06);
    strap2.rotation.x = 0.35;
    sticky.add(strap2);
    const led = new THREE.Mesh(this.stickyLedGeo, this.matLedRed);
    led.position.set(0, 0.065, -0.06);
    sticky.add(led);
    this.heldStickyLed = led;
    this.registerWeaponMesh('sticky', sticky);
  }

  private registerWeaponMesh(id: WeaponId, group: THREE.Group): void {
    group.name = `Weapon_${id}`;
    group.visible = false;
    this.weaponRigGroup.add(group);
    this.weaponMeshes.set(id, group);
  }
}
