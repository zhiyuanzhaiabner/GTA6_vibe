import * as THREE from 'three';
import type { TextureLibrary } from '../core/textures';

interface Particle {
  active: boolean;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  age: number;
  life: number;
  sizeStart: number;
  sizeEnd: number;
  color: THREE.Color;
  gravity: number;
  drag: number;
  kind: 'smoke' | 'spark' | 'water' | 'glass' | 'fire' | 'shell';
  rot: number;
  rotVel: number;
}

interface Tracer {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  life: number;
  maxLife: number;
}

interface Shockwave {
  mesh: THREE.Mesh;
  age: number;
  life: number;
  maxRadius: number;
}

interface FlashLight {
  light: THREE.PointLight;
  age: number;
  life: number;
  peak: number;
}

export interface MinimapExplosion {
  x: number;
  z: number;
  age: number;
  life: number;
}

export class VfxSystem {
  private particles: Particle[] = [];
  private particleCursor = 0;
  private readonly maxParticles = 520;

  // Instanced billboards/cubes for zero-alloc high-FPS VFX
  private smokeMesh: THREE.InstancedMesh;
  private sparkMesh: THREE.InstancedMesh;
  private shellMesh: THREE.InstancedMesh;
  private readonly maxSmoke = 260;
  private readonly maxSpark = 220;
  private readonly maxShell = 120;

  // Decals (bullet holes & explosion scorch marks)
  private bulletDecals: THREE.InstancedMesh;
  private bulletDecalIdx = 0;
  private readonly maxBulletDecals = 180;

  private scorchDecals: THREE.InstancedMesh;
  private scorchDecalIdx = 0;
  private readonly maxScorchDecals = 48;

  // Tire skid marks
  private skidMesh: THREE.InstancedMesh;
  private skidIdx = 0;
  private readonly maxSkids = 360;

  private tracers: Tracer[] = [];
  private tracerGeo = new THREE.BoxGeometry(0.06, 0.06, 1.0);
  private shockwaves: Shockwave[] = [];
  private shockGeo = new THREE.RingGeometry(0.72, 1.0, 32);
  private flashes: FlashLight[] = [];
  public minimapExplosions: MinimapExplosion[] = [];

  private dummy = new THREE.Object3D();
  private tmpColor = new THREE.Color();
  private tmpQuat = new THREE.Quaternion();
  private upVec = new THREE.Vector3(0, 1, 0);
  private fwdVec = new THREE.Vector3(0, 0, 1);

  constructor(private scene: THREE.Scene, private textures: TextureLibrary) {
    for (let i = 0; i < this.maxParticles; i++) {
      this.particles.push({
        active: false,
        pos: new THREE.Vector3(),
        vel: new THREE.Vector3(),
        age: 0,
        life: 1,
        sizeStart: 1,
        sizeEnd: 2,
        color: new THREE.Color(1, 1, 1),
        gravity: 0,
        drag: 1,
        kind: 'smoke',
        rot: 0,
        rotVel: 0,
      });
    }

    // Smoke / fire puffs
    const smokeGeo = new THREE.PlaneGeometry(1, 1);
    const smokeMat = new THREE.MeshBasicMaterial({
      map: textures.smokePuff,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.smokeMesh = new THREE.InstancedMesh(smokeGeo, smokeMat, this.maxSmoke);
    this.smokeMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.smokeMesh.setColorAt(0, new THREE.Color(1, 1, 1));
    this.smokeMesh.frustumCulled = false;
    this.smokeMesh.count = 0;
    this.scene.add(this.smokeMesh);

    // Sparks / glass shards / water droplets
    const sparkGeo = new THREE.BoxGeometry(0.14, 0.14, 0.42);
    const sparkMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
    });
    this.sparkMesh = new THREE.InstancedMesh(sparkGeo, sparkMat, this.maxSpark);
    this.sparkMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.sparkMesh.setColorAt(0, new THREE.Color(1, 1, 1));
    this.sparkMesh.frustumCulled = false;
    this.sparkMesh.count = 0;
    this.scene.add(this.sparkMesh);

    // Brass ejected shell casings
    const shellGeo = new THREE.CylinderGeometry(0.018, 0.018, 0.085, 6);
    const shellMat = new THREE.MeshStandardMaterial({
      color: 0xe6b84c,
      metalness: 0.9,
      roughness: 0.25,
    });
    this.shellMesh = new THREE.InstancedMesh(shellGeo, shellMat, this.maxShell);
    this.shellMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.shellMesh.frustumCulled = false;
    this.shellMesh.count = 0;
    this.scene.add(this.shellMesh);

    // Bullet hole decals
    const bGeo = new THREE.PlaneGeometry(0.24, 0.24);
    const bMat = new THREE.MeshBasicMaterial({
      map: textures.bulletHole,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    });
    this.bulletDecals = new THREE.InstancedMesh(bGeo, bMat, this.maxBulletDecals);
    this.bulletDecals.frustumCulled = false;
    this.bulletDecals.count = 0;
    this.scene.add(this.bulletDecals);

    // Scorch decals
    const sGeo = new THREE.PlaneGeometry(1, 1);
    sGeo.rotateX(-Math.PI / 2);
    const sMat = new THREE.MeshBasicMaterial({
      map: textures.scorchMark,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    });
    this.scorchDecals = new THREE.InstancedMesh(sGeo, sMat, this.maxScorchDecals);
    this.scorchDecals.frustumCulled = false;
    this.scorchDecals.count = 0;
    this.scene.add(this.scorchDecals);

    // Skid marks
    const skGeo = new THREE.PlaneGeometry(0.32, 0.9);
    skGeo.rotateX(-Math.PI / 2);
    const skMat = new THREE.MeshBasicMaterial({
      color: 0x0d0e11,
      transparent: true,
      opacity: 0.56,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    });
    this.skidMesh = new THREE.InstancedMesh(skGeo, skMat, this.maxSkids);
    this.skidMesh.frustumCulled = false;
    this.skidMesh.count = 0;
    this.scene.add(this.skidMesh);

    // Pool of 4 reusable dynamic flash PointLights (muzzle flashes & explosions)
    for (let i = 0; i < 4; i++) {
      const light = new THREE.PointLight(0xffb454, 0, 28, 1.8);
      light.visible = false;
      this.scene.add(light);
      this.flashes.push({ light, age: 1, life: 0.1, peak: 0 });
    }
  }

  private allocParticle(): Particle {
    const p = this.particles[this.particleCursor];
    this.particleCursor = (this.particleCursor + 1) % this.maxParticles;
    p.active = true;
    p.age = 0;
    p.rot = Math.random() * Math.PI * 2;
    p.rotVel = (Math.random() - 0.5) * 4;
    return p;
  }

  public spawnFlash(pos: THREE.Vector3, color: number, intensity: number, distance: number, life: number): void {
    let slot = this.flashes[0];
    let bestScore = -1;
    for (const f of this.flashes) {
      const rem = f.light.visible ? Math.max(0, 1 - f.age / f.life) * f.peak : 0;
      const score = 10000 - rem;
      if (score > bestScore) {
        bestScore = score;
        slot = f;
      }
    }
    slot.light.color.setHex(color);
    slot.light.position.copy(pos);
    slot.light.intensity = intensity;
    slot.light.distance = distance;
    slot.light.visible = true;
    slot.age = 0;
    slot.life = life;
    slot.peak = intensity;
  }

  public spawnTracer(start: THREE.Vector3, end: THREE.Vector3, color: number, speed: number, length: number): void {
    const dir = end.clone().sub(start);
    const dist = dir.length();
    if (dist < 0.2) return;
    dir.divideScalar(dist);
    const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.95 });
    const mesh = new THREE.Mesh(this.tracerGeo, mat);
    mesh.scale.set(1, 1, Math.min(length, dist));
    mesh.position.copy(start).addScaledVector(dir, Math.min(length * 0.5, dist * 0.5));
    mesh.lookAt(end);
    this.scene.add(mesh);
    const maxLife = Math.min(0.28, dist / Math.max(40, speed));
    this.tracers.push({ mesh, vel: dir.multiplyScalar(speed), life: 0, maxLife });
  }

  public spawnMuzzleFlash(pos: THREE.Vector3, dir: THREE.Vector3, color: number): void {
    this.spawnFlash(pos, color, 18, 12, 0.055);
    for (let i = 0; i < 3; i++) {
      const p = this.allocParticle();
      p.kind = 'fire';
      p.pos.copy(pos).addScaledVector(dir, 0.15 + i * 0.12);
      p.vel.copy(dir).multiplyScalar(6 + Math.random() * 6);
      p.vel.x += (Math.random() - 0.5) * 2.5;
      p.vel.y += (Math.random() - 0.5) * 2.5;
      p.vel.z += (Math.random() - 0.5) * 2.5;
      p.life = 0.07 + Math.random() * 0.04;
      p.sizeStart = 0.48;
      p.sizeEnd = 0.12;
      p.color.setHex(color).multiplyScalar(1.8);
      p.gravity = 0;
      p.drag = 4;
    }
  }

  public spawnShell(pos: THREE.Vector3, rightDir: THREE.Vector3, upDir: THREE.Vector3): void {
    const p = this.allocParticle();
    p.kind = 'shell';
    p.pos.copy(pos);
    p.vel
      .copy(rightDir)
      .multiplyScalar(2.4 + Math.random() * 1.4)
      .addScaledVector(upDir, 1.8 + Math.random() * 1.2);
    p.vel.x += (Math.random() - 0.5) * 1.2;
    p.vel.z += (Math.random() - 0.5) * 1.2;
    p.life = 1.6;
    p.sizeStart = 1;
    p.sizeEnd = 1;
    p.gravity = -18;
    p.drag = 0.4;
    p.rotVel = 18;
  }

  public spawnBulletDecal(point: THREE.Vector3, normal: THREE.Vector3, scale = 1): void {
    this.dummy.position.copy(point).addScaledVector(normal, 0.025);
    this.tmpQuat.setFromUnitVectors(this.fwdVec, normal.clone().normalize());
    this.dummy.quaternion.copy(this.tmpQuat);
    this.dummy.rotateZ(Math.random() * Math.PI * 2);
    const s = scale * (0.8 + Math.random() * 0.45);
    this.dummy.scale.set(s, s, s);
    this.dummy.updateMatrix();
    this.bulletDecals.setMatrixAt(this.bulletDecalIdx, this.dummy.matrix);
    this.bulletDecalIdx = (this.bulletDecalIdx + 1) % this.maxBulletDecals;
    this.bulletDecals.count = Math.min(this.maxBulletDecals, this.bulletDecals.count + 1);
    this.bulletDecals.instanceMatrix.needsUpdate = true;
  }

  public spawnScorch(point: THREE.Vector3, radius: number): void {
    this.dummy.position.set(point.x, Math.max(0.035, point.y + 0.035), point.z);
    this.dummy.rotation.set(0, Math.random() * Math.PI * 2, 0);
    this.dummy.scale.set(radius * 2, 1, radius * 2);
    this.dummy.updateMatrix();
    this.scorchDecals.setMatrixAt(this.scorchDecalIdx, this.dummy.matrix);
    this.scorchDecalIdx = (this.scorchDecalIdx + 1) % this.maxScorchDecals;
    this.scorchDecals.count = Math.min(this.maxScorchDecals, this.scorchDecals.count + 1);
    this.scorchDecals.instanceMatrix.needsUpdate = true;
  }

  public spawnSkid(pos: THREE.Vector3, yaw: number, width = 0.28, length = 0.85): void {
    this.dummy.position.set(pos.x, pos.y + 0.03, pos.z);
    this.dummy.rotation.set(0, yaw, 0);
    this.dummy.scale.set(width / 0.32, 1, length / 0.9);
    this.dummy.updateMatrix();
    this.skidMesh.setMatrixAt(this.skidIdx, this.dummy.matrix);
    this.skidIdx = (this.skidIdx + 1) % this.maxSkids;
    this.skidMesh.count = Math.min(this.maxSkids, this.skidMesh.count + 1);
    this.skidMesh.instanceMatrix.needsUpdate = true;
  }

  public spawnSparks(point: THREE.Vector3, normal: THREE.Vector3, count = 10, color = 0xffcf70): void {
    for (let i = 0; i < count; i++) {
      const p = this.allocParticle();
      p.kind = 'spark';
      p.pos.copy(point);
      p.vel.set(
        normal.x * (3 + Math.random() * 8) + (Math.random() - 0.5) * 9,
        normal.y * (3 + Math.random() * 8) + Math.random() * 6,
        normal.z * (3 + Math.random() * 8) + (Math.random() - 0.5) * 9
      );
      p.life = 0.22 + Math.random() * 0.28;
      p.sizeStart = 0.65 + Math.random() * 0.55;
      p.sizeEnd = 0.05;
      p.color.setHex(color).multiplyScalar(1.6);
      p.gravity = -18;
      p.drag = 1.6;
    }
  }

  public spawnGlassBurst(point: THREE.Vector3, count = 22): void {
    for (let i = 0; i < count; i++) {
      const p = this.allocParticle();
      p.kind = 'glass';
      p.pos.copy(point).add(new THREE.Vector3((Math.random() - 0.5) * 1.4, (Math.random() - 0.5) * 1.4, (Math.random() - 0.5) * 0.4));
      p.vel.set((Math.random() - 0.5) * 11, 2 + Math.random() * 6, (Math.random() - 0.5) * 11);
      p.life = 0.65 + Math.random() * 0.65;
      p.sizeStart = 0.9 + Math.random() * 0.8;
      p.sizeEnd = 0.5;
      p.color.setHex(0xbde8ff).multiplyScalar(1.3);
      p.gravity = -19;
      p.drag = 0.8;
    }
  }

  public spawnWaterSpray(point: THREE.Vector3, count = 4): void {
    for (let i = 0; i < count; i++) {
      const p = this.allocParticle();
      p.kind = 'water';
      p.pos.copy(point);
      p.vel.set((Math.random() - 0.5) * 2.8, 12.5 + Math.random() * 4.5, (Math.random() - 0.5) * 2.8);
      p.life = 0.75 + Math.random() * 0.45;
      p.sizeStart = 0.75;
      p.sizeEnd = 0.35;
      p.color.setHex(0xd6f3ff);
      p.gravity = -20;
      p.drag = 0.5;
    }
    if (Math.random() < 0.35) {
      this.spawnSmoke(point.clone().add(new THREE.Vector3(0, 3.8, 0)), 0xe2f6ff, 1.4, 3.4, 0.55);
    }
  }

  public spawnSmoke(pos: THREE.Vector3, color: number, sizeStart = 0.6, sizeEnd = 2.6, life = 1.2): void {
    const p = this.allocParticle();
    p.kind = 'smoke';
    p.pos.copy(pos);
    p.vel.set((Math.random() - 0.5) * 1.6, 1.2 + Math.random() * 1.8, (Math.random() - 0.5) * 1.6);
    p.life = life;
    p.sizeStart = sizeStart;
    p.sizeEnd = sizeEnd;
    p.color.setHex(color);
    p.gravity = 0.6;
    p.drag = 1.4;
  }

  public spawnNitroFlame(pos: THREE.Vector3, backDir: THREE.Vector3): void {
    const p = this.allocParticle();
    p.kind = 'fire';
    p.pos.copy(pos);
    p.vel.copy(backDir).multiplyScalar(12 + Math.random() * 6);
    p.vel.x += (Math.random() - 0.5) * 1.2;
    p.vel.y += (Math.random() - 0.5) * 0.8;
    p.vel.z += (Math.random() - 0.5) * 1.2;
    p.life = 0.1 + Math.random() * 0.06;
    p.sizeStart = 0.55;
    p.sizeEnd = 0.12;
    p.color.setHex(Math.random() < 0.55 ? 0x38bdf8 : 0x818cf8).multiplyScalar(2.4);
    p.gravity = 0;
    p.drag = 2;
  }

  public spawnExplosion(center: THREE.Vector3, radius = 12): void {
    this.spawnFlash(center.clone().add(new THREE.Vector3(0, 1.8, 0)), 0xff7b29, 140, radius * 3.8, 0.42);
    this.spawnScorch(center, radius * 0.36);
    this.minimapExplosions.push({ x: center.x, z: center.z, age: 0, life: 2.2 });

    // Bright fireball core
    for (let i = 0; i < 18; i++) {
      const p = this.allocParticle();
      p.kind = 'fire';
      p.pos.copy(center).add(new THREE.Vector3((Math.random() - 0.5) * 2.2, Math.random() * 1.5, (Math.random() - 0.5) * 2.2));
      const ang = Math.random() * Math.PI * 2;
      const spd = 4 + Math.random() * 11;
      p.vel.set(Math.cos(ang) * spd, 4 + Math.random() * 10, Math.sin(ang) * spd);
      p.life = 0.42 + Math.random() * 0.36;
      p.sizeStart = 2.2 + Math.random() * 1.6;
      p.sizeEnd = 5.4 + Math.random() * 2.4;
      p.color.setHex(i % 2 === 0 ? 0xffb347 : 0xff511a).multiplyScalar(2.2);
      p.gravity = 2.5;
      p.drag = 2.6;
    }

    // Thick billowing black smoke plume
    for (let i = 0; i < 20; i++) {
      const p = this.allocParticle();
      p.kind = 'smoke';
      p.pos.copy(center).add(new THREE.Vector3((Math.random() - 0.5) * 3.2, 0.8 + Math.random() * 2.0, (Math.random() - 0.5) * 3.2));
      p.vel.set((Math.random() - 0.5) * 8, 5 + Math.random() * 9, (Math.random() - 0.5) * 8);
      p.life = 1.6 + Math.random() * 1.4;
      p.sizeStart = 2.4;
      p.sizeEnd = 8.5 + Math.random() * 3.5;
      p.color.setHex(0x1f1d1c);
      p.gravity = 1.2;
      p.drag = 1.8;
    }

    // Fiery flying sparks/embers
    this.spawnSparks(center.clone().add(new THREE.Vector3(0, 0.8, 0)), this.upVec, 34, 0xffae42);

    // Expanding shockwave ring
    const mat = new THREE.MeshBasicMaterial({
      color: 0xffd7a8,
      transparent: true,
      opacity: 0.78,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const ring = new THREE.Mesh(this.shockGeo, mat);
    ring.position.copy(center).add(new THREE.Vector3(0, 0.65, 0));
    ring.rotation.x = -Math.PI / 2;
    this.scene.add(ring);
    this.shockwaves.push({ mesh: ring, age: 0, life: 0.45, maxRadius: radius * 1.45 });
  }

  public update(dt: number, camera: THREE.Camera): void {
    // Particles -> packed instanced buffers
    let smokeCount = 0;
    let sparkCount = 0;
    let shellCount = 0;
    const camQuat = camera.quaternion;

    for (let i = 0; i < this.maxParticles; i++) {
      const p = this.particles[i];
      if (!p.active) continue;
      p.age += dt;
      if (p.age >= p.life) {
        p.active = false;
        continue;
      }
      const t = p.age / p.life;
      p.vel.y += p.gravity * dt;
      const damp = Math.exp(-p.drag * dt);
      p.vel.multiplyScalar(damp);
      p.pos.addScaledVector(p.vel, dt);
      p.rot += p.rotVel * dt;

      if (p.kind === 'shell' && p.pos.y < 0.04) {
        p.pos.y = 0.04;
        p.vel.y = Math.abs(p.vel.y) * 0.42;
        p.vel.x *= 0.6;
        p.vel.z *= 0.6;
        p.rotVel *= 0.5;
      }

      const size = THREE.MathUtils.lerp(p.sizeStart, p.sizeEnd, t);

      if ((p.kind === 'smoke' || p.kind === 'fire') && smokeCount < this.maxSmoke) {
        this.dummy.position.copy(p.pos);
        this.dummy.quaternion.copy(camQuat);
        this.dummy.rotateZ(p.rot);
        this.dummy.scale.set(size, size, size);
        this.dummy.updateMatrix();
        this.smokeMesh.setMatrixAt(smokeCount, this.dummy.matrix);
        const fade = p.kind === 'fire' ? 1 - t : Math.sin(Math.min(1, t) * Math.PI);
        this.tmpColor.copy(p.color).multiplyScalar(0.35 + fade * 0.9);
        this.smokeMesh.setColorAt(smokeCount, this.tmpColor);
        smokeCount++;
      } else if ((p.kind === 'spark' || p.kind === 'water' || p.kind === 'glass') && sparkCount < this.maxSpark) {
        this.dummy.position.copy(p.pos);
        if (p.vel.lengthSq() > 0.1) {
          this.dummy.lookAt(p.pos.x + p.vel.x, p.pos.y + p.vel.y, p.pos.z + p.vel.z);
        } else {
          this.dummy.rotation.set(p.rot, p.rot, 0);
        }
        const stretch = p.kind === 'spark' ? Math.min(2.6, 0.7 + p.vel.length() * 0.08) : 1.0;
        this.dummy.scale.set(size, size, size * stretch);
        this.dummy.updateMatrix();
        this.sparkMesh.setMatrixAt(sparkCount, this.dummy.matrix);
        this.sparkMesh.setColorAt(sparkCount, p.color);
        sparkCount++;
      } else if (p.kind === 'shell' && shellCount < this.maxShell) {
        this.dummy.position.copy(p.pos);
        this.dummy.rotation.set(p.rot, p.rot * 0.7, Math.PI * 0.5);
        this.dummy.scale.set(1, 1, 1);
        this.dummy.updateMatrix();
        this.shellMesh.setMatrixAt(shellCount, this.dummy.matrix);
        shellCount++;
      }
    }

    this.smokeMesh.count = smokeCount;
    this.smokeMesh.instanceMatrix.needsUpdate = true;
    if (this.smokeMesh.instanceColor) this.smokeMesh.instanceColor.needsUpdate = true;

    this.sparkMesh.count = sparkCount;
    this.sparkMesh.instanceMatrix.needsUpdate = true;
    if (this.sparkMesh.instanceColor) this.sparkMesh.instanceColor.needsUpdate = true;

    this.shellMesh.count = shellCount;
    this.shellMesh.instanceMatrix.needsUpdate = true;

    // Tracers
    for (let i = this.tracers.length - 1; i >= 0; i--) {
      const tr = this.tracers[i];
      tr.life += dt;
      if (tr.life >= tr.maxLife) {
        this.scene.remove(tr.mesh);
        (tr.mesh.material as THREE.Material).dispose();
        this.tracers.splice(i, 1);
        continue;
      }
      tr.mesh.position.addScaledVector(tr.vel, dt);
    }

    // Shockwaves
    for (let i = this.shockwaves.length - 1; i >= 0; i--) {
      const sw = this.shockwaves[i];
      sw.age += dt;
      if (sw.age >= sw.life) {
        this.scene.remove(sw.mesh);
        (sw.mesh.material as THREE.Material).dispose();
        this.shockwaves.splice(i, 1);
        continue;
      }
      const t = sw.age / sw.life;
      const r = 0.8 + (1 - Math.pow(1 - t, 3)) * sw.maxRadius;
      sw.mesh.scale.set(r, r, 1);
      (sw.mesh.material as THREE.MeshBasicMaterial).opacity = (1 - t) * 0.72;
    }

    // Dynamic flashes
    for (const f of this.flashes) {
      if (!f.light.visible) continue;
      f.age += dt;
      if (f.age >= f.life) {
        f.light.visible = false;
        f.light.intensity = 0;
      } else {
        const t = f.age / f.life;
        f.light.intensity = f.peak * (1 - t) * (1 - t);
      }
    }

    // Minimap explosions
    for (let i = this.minimapExplosions.length - 1; i >= 0; i--) {
      this.minimapExplosions[i].age += dt;
      if (this.minimapExplosions[i].age >= this.minimapExplosions[i].life) {
        this.minimapExplosions.splice(i, 1);
      }
    }
  }
}
