import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { WORLD } from './config';
import type { PhysicsEntityTag } from './types';

export { RAPIER };

export interface RaycastHit {
  point: THREE.Vector3;
  normal: THREE.Vector3;
  distance: number;
  colliderHandle: number;
  tag: PhysicsEntityTag | undefined;
}

export class PhysicsWorld {
  public world!: RAPIER.World;
  public colliderTags = new Map<number, PhysicsEntityTag>();
  public bodyTags = new Map<number, PhysicsEntityTag>();
  private initialized = false;

  public async init(): Promise<void> {
    if (this.initialized) return;
    await RAPIER.init();
    this.world = new RAPIER.World({ x: 0, y: WORLD.GRAVITY, z: 0 });
    this.world.timestep = WORLD.FIXED_DT;
    this.world.integrationParameters.numSolverIterations = 6;
    this.initialized = true;
  }

  public step(dt = WORLD.FIXED_DT): void {
    this.world.timestep = dt;
    this.world.step();
  }

  public registerCollider(collider: RAPIER.Collider, tag: PhysicsEntityTag): void {
    this.colliderTags.set(collider.handle, tag);
  }

  public unregisterCollider(collider: RAPIER.Collider): void {
    this.colliderTags.delete(collider.handle);
  }

  public registerBody(body: RAPIER.RigidBody, tag: PhysicsEntityTag): void {
    this.bodyTags.set(body.handle, tag);
  }

  public removeBody(body: RAPIER.RigidBody): void {
    const num = body.numColliders();
    for (let i = 0; i < num; i++) {
      const c = body.collider(i);
      if (c) this.colliderTags.delete(c.handle);
    }
    this.bodyTags.delete(body.handle);
    if (this.world.getRigidBody(body.handle)) {
      this.world.removeRigidBody(body);
    }
  }

  public removeCollider(collider: RAPIER.Collider): void {
    this.colliderTags.delete(collider.handle);
    if (this.world.getCollider(collider.handle)) {
      this.world.removeCollider(collider, true);
    }
  }

  public addStaticBox(
    cx: number,
    cy: number,
    cz: number,
    hx: number,
    hy: number,
    hz: number,
    tag: PhysicsEntityTag,
    friction = 1.0,
    collisionGroups?: number,
    rotation?: THREE.Quaternion
  ): RAPIER.Collider {
    const desc = RAPIER.ColliderDesc.cuboid(hx, hy, hz)
      .setTranslation(cx, cy, cz)
      .setFriction(friction)
      .setRestitution(0.05);
    if (rotation) {
      desc.setRotation({ x: rotation.x, y: rotation.y, z: rotation.z, w: rotation.w });
    }
    if (collisionGroups !== undefined) {
      desc.setCollisionGroups(collisionGroups);
    }
    const col = this.world.createCollider(desc);
    this.registerCollider(col, tag);
    return col;
  }

  public castRay(
    origin: THREE.Vector3,
    direction: THREE.Vector3,
    maxDistance: number,
    excludeBody?: RAPIER.RigidBody,
    filterGroups?: number,
    excludeSensors = false
  ): RaycastHit | null {
    const ray = new RAPIER.Ray(
      { x: origin.x, y: origin.y, z: origin.z },
      { x: direction.x, y: direction.y, z: direction.z }
    );
    const flags = excludeSensors ? RAPIER.QueryFilterFlags.EXCLUDE_SENSORS : undefined;
    const hit = this.world.castRayAndGetNormal(
      ray,
      maxDistance,
      true,
      flags,
      filterGroups,
      undefined,
      excludeBody
    );
    if (!hit) return null;
    const toi = hit.timeOfImpact;
    return {
      point: new THREE.Vector3(
        origin.x + direction.x * toi,
        origin.y + direction.y * toi,
        origin.z + direction.z * toi
      ),
      normal: new THREE.Vector3(hit.normal.x, hit.normal.y, hit.normal.z),
      distance: toi,
      colliderHandle: hit.collider.handle,
      tag: this.colliderTags.get(hit.collider.handle),
    };
  }

  public applyRadialExplosion(
    center: THREE.Vector3,
    radius: number,
    maxImpulse: number,
    onBodyHit?: (tag: PhysicsEntityTag, falloff: number, impulse: THREE.Vector3) => void
  ): void {
    const r2 = radius * radius;
    const dir = new THREE.Vector3();
    this.world.forEachRigidBody((body) => {
      if (!body.isDynamic()) return;
      const t = body.translation();
      dir.set(t.x - center.x, t.y - center.y, t.z - center.z);
      const d2 = dir.lengthSq();
      if (d2 > r2) return;
      const d = Math.max(0.4, Math.sqrt(d2));
      const falloff = Math.pow(1 - d / radius, 1.25);
      dir.divideScalar(d);
      // Add dramatic upward lift
      dir.y = Math.max(dir.y, 0.38) + 0.35;
      dir.normalize();
      const mass = Math.max(12, body.mass());
      // Clamp acceleration for very light bodies while still throwing cars spectacularly
      const impulseMag = Math.min(maxImpulse * falloff, mass * 34 * falloff);
      const imp = dir.clone().multiplyScalar(impulseMag);
      body.wakeUp();
      body.applyImpulse({ x: imp.x, y: imp.y, z: imp.z }, true);
      body.applyTorqueImpulse(
        {
          x: (Math.random() - 0.5) * impulseMag * 0.45,
          y: (Math.random() - 0.5) * impulseMag * 0.25,
          z: (Math.random() - 0.5) * impulseMag * 0.45,
        },
        true
      );
      const tag = this.bodyTags.get(body.handle);
      if (tag && onBodyHit) onBodyHit(tag, falloff, imp);
    });
  }
}
