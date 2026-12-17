import * as THREE from 'three';
import type { SoundEngine } from '../core/audio';
import { COLLISION_GROUPS, makeCollisionGroups } from '../core/config';
import { PhysicsWorld, RAPIER } from '../core/physics';
import type { TextureLibrary } from '../core/textures';
import type { VfxSystem } from '../graphics/vfx';
import type { TrafficLightController } from './cityLayout';

export type DestructibleKind = 'hydrant' | 'glass' | 'lamp' | 'trafficLight' | 'barrel' | 'crate' | 'gate';

export interface DestructibleProp {
  id: string;
  kind: DestructibleKind;
  mesh: THREE.Object3D;
  origin: THREE.Vector3;
  halfExtents: THREE.Vector3;
  mass: number;
  staticCollider: RAPIER.Collider | null;
  dynamicBody: RAPIER.RigidBody | null;
  destroyed: boolean;
  health: number;
  // Hydrant continuous spray
  spraying?: boolean;
  sprayTimer?: number;
  // Lamp / traffic light extras
  lightCone?: THREE.Mesh;
  bulbMesh?: THREE.Mesh;
  lightPos?: THREE.Vector3;
  axis?: 'ns' | 'ew';
  lensRed?: THREE.Mesh;
  lensYellow?: THREE.Mesh;
  lensGreen?: THREE.Mesh;
  // Glass pane reference (frame stays intact)
  glassPane?: THREE.Mesh;
}

export class DestructibleManager {
  public props: DestructibleProp[] = [];
  private propById = new Map<string, DestructibleProp>();
  private counter = 0;

  // Shared geometries & materials for minimal draw-call overhead
  private matHydrant: THREE.MeshStandardMaterial;
  private matHydrantCap: THREE.MeshStandardMaterial;
  private matPole: THREE.MeshStandardMaterial;
  private matGlass: THREE.MeshPhysicalMaterial;
  private matBarrel: THREE.MeshStandardMaterial;
  private matBarrelBand: THREE.MeshStandardMaterial;
  private matCrate: THREE.MeshStandardMaterial;
  private matShelterFrame: THREE.MeshStandardMaterial;
  private matBulbOn: THREE.MeshBasicMaterial;
  private matBulbOff: THREE.MeshStandardMaterial;
  private matCone: THREE.MeshBasicMaterial;
  private matLensOff: THREE.MeshStandardMaterial;
  private matLensRed: THREE.MeshBasicMaterial;
  private matLensYellow: THREE.MeshBasicMaterial;
  private matLensGreen: THREE.MeshBasicMaterial;

  // Dynamic pooled streetlamp PointLights that follow the 6 closest intact lamps at night
  private lampLights: THREE.PointLight[] = [];
  private activeLamps: DestructibleProp[] = [];

  private tmpPos = new THREE.Vector3();
  private onExplosionCb?: (center: THREE.Vector3, radius: number, force: number) => void;

  constructor(
    private scene: THREE.Scene,
    private physics: PhysicsWorld,
    private vfx: VfxSystem,
    private audio: SoundEngine,
    textures: TextureLibrary
  ) {
    this.matHydrant = new THREE.MeshStandardMaterial({ color: 0xc81e1e, metalness: 0.45, roughness: 0.35 });
    this.matHydrantCap = new THREE.MeshStandardMaterial({ color: 0xe5e7eb, metalness: 0.72, roughness: 0.28 });
    this.matPole = new THREE.MeshStandardMaterial({ color: 0x3b424c, metalness: 0.78, roughness: 0.34 });
    this.matGlass = new THREE.MeshPhysicalMaterial({
      color: 0xa5d8ff,
      metalness: 0.05,
      roughness: 0.06,
      transmission: 0.0,
      transparent: true,
      opacity: 0.38,
      reflectivity: 0.95,
      envMapIntensity: 1.8,
      side: THREE.DoubleSide,
    });
    this.matBarrel = new THREE.MeshStandardMaterial({ color: 0xdc2626, metalness: 0.52, roughness: 0.38 });
    this.matBarrelBand = new THREE.MeshStandardMaterial({ color: 0xfacc15, metalness: 0.25, roughness: 0.5 });
    this.matCrate = new THREE.MeshStandardMaterial({ color: 0xa17648, map: textures.boardwalkMap, roughness: 0.85, metalness: 0.04 });
    this.matShelterFrame = new THREE.MeshStandardMaterial({ color: 0x1f252e, metalness: 0.72, roughness: 0.32 });

    this.matBulbOn = new THREE.MeshBasicMaterial({ color: 0xffdf9e });
    this.matBulbOff = new THREE.MeshStandardMaterial({ color: 0x2a2f36, roughness: 0.4 });
    // Soft Fresnel + vertical fade volumetric streetlamp glow cone (eliminates hard triangle edges)
    const coneCanvas = document.createElement('canvas');
    coneCanvas.width = 4;
    coneCanvas.height = 64;
    const cctx = coneCanvas.getContext('2d')!;
    cctx.fillStyle = '#000000';
    cctx.fillRect(0, 0, 4, 64);
    const cg = cctx.createLinearGradient(0, 0, 0, 64);
    cg.addColorStop(0.0, 'rgba(255,255,255,0.0)');
    cg.addColorStop(0.1, 'rgba(255,255,255,0.72)');
    cg.addColorStop(0.55, 'rgba(255,255,255,0.18)');
    cg.addColorStop(1.0, 'rgba(255,255,255,0.0)');
    cctx.fillStyle = cg;
    cctx.fillRect(0, 0, 4, 64);
    const coneTex = new THREE.CanvasTexture(coneCanvas);
    coneTex.colorSpace = THREE.SRGBColorSpace;
    this.matCone = new THREE.MeshBasicMaterial({
      color: 0xffcf7d,
      alphaMap: coneTex,
      transparent: true,
      opacity: 0.0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });

    this.matLensOff = new THREE.MeshStandardMaterial({ color: 0x1a1d22, roughness: 0.35 });
    this.matLensRed = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.4, 0.25, 0.2) });
    this.matLensYellow = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.4, 1.7, 0.15) });
    this.matLensGreen = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.2, 2.3, 0.75) });

    for (let i = 0; i < 6; i++) {
      const l = new THREE.PointLight(0xffcb77, 0, 28, 1.75);
      l.visible = false;
      this.scene.add(l);
      this.lampLights.push(l);
    }
  }

  public setExplosionCallback(cb: (center: THREE.Vector3, radius: number, force: number) => void): void {
    this.onExplosionCb = cb;
  }

  private nextId(kind: DestructibleKind): string {
    return `${kind}_${++this.counter}`;
  }

  private propGroupMask(): number {
    return makeCollisionGroups(
      COLLISION_GROUPS.DESTRUCTIBLE,
      COLLISION_GROUPS.WORLD |
        COLLISION_GROUPS.PLAYER |
        COLLISION_GROUPS.VEHICLE |
        COLLISION_GROUPS.TRAFFIC |
        COLLISION_GROUPS.DESTRUCTIBLE |
        COLLISION_GROUPS.DEBRIS
    );
  }

  public addHydrant(x: number, y: number, z: number): DestructibleProp {
    const g = new THREE.Group();
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.21, 0.76, 10), this.matHydrant);
    body.position.y = 0.0;
    g.add(body);

    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.18, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.5), this.matHydrantCap);
    cap.position.y = 0.36;
    g.add(cap);

    const nozzle = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.44, 8), this.matHydrantCap);
    nozzle.rotation.z = Math.PI * 0.5;
    nozzle.position.y = 0.14;
    g.add(nozzle);

    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.26, 0.1, 10), this.matHydrant);
    base.position.y = -0.35;
    g.add(base);

    const cy = y + 0.42;
    g.position.set(x, cy, z);
    this.scene.add(g);

    const id = this.nextId('hydrant');
    const prop: DestructibleProp = {
      id,
      kind: 'hydrant',
      mesh: g,
      origin: new THREE.Vector3(x, y + 0.12, z),
      halfExtents: new THREE.Vector3(0.25, 0.42, 0.25),
      mass: 48,
      staticCollider: null,
      dynamicBody: null,
      destroyed: false,
      health: 20,
      spraying: false,
      sprayTimer: 0,
    };
    prop.staticCollider = this.physics.addStaticBox(
      x,
      cy,
      z,
      0.28,
      0.44,
      0.28,
      { kind: 'destructible', id, object: prop, material: 'metal' },
      0.8,
      this.propGroupMask()
    );
    this.props.push(prop);
    this.propById.set(id, prop);
    return prop;
  }

  public addBusShelter(x: number, y: number, z: number, rotY: number): DestructibleProp {
    // Structural steel shelter frame remains standing; rear glass pane shatters into shards
    const frame = new THREE.Group();
    frame.position.set(x, y, z);
    frame.rotation.y = rotY;

    const postGeo = new THREE.BoxGeometry(0.11, 2.55, 0.11);
    for (const px of [-2.0, 2.0]) {
      const pBack = new THREE.Mesh(postGeo, this.matShelterFrame);
      pBack.position.set(px, 1.275, -0.75);
      pBack.castShadow = true;
      frame.add(pBack);
      const pFront = new THREE.Mesh(postGeo, this.matShelterFrame);
      pFront.position.set(px, 1.275, 0.55);
      pFront.castShadow = true;
      frame.add(pFront);
    }
    const roof = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.14, 1.75), this.matShelterFrame);
    roof.position.set(0, 2.58, -0.05);
    roof.castShadow = true;
    frame.add(roof);

    const bench = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.1, 0.45), this.matCrate);
    bench.position.set(0, 0.52, -0.35);
    frame.add(bench);

    // Subtle illuminated transit ad box on one end
    const adMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
    const adBox = new THREE.Mesh(new THREE.BoxGeometry(0.16, 1.7, 0.95), adMat);
    adBox.position.set(2.0, 1.25, -0.1);
    frame.add(adBox);

    this.scene.add(frame);

    // Shatterable back glass panel
    const glass = new THREE.Mesh(new THREE.BoxGeometry(3.85, 2.25, 0.06), this.matGlass);
    const localOffset = new THREE.Vector3(0, 1.28, -0.75).applyAxisAngle(new THREE.Vector3(0, 1, 0), rotY);
    glass.position.set(x + localOffset.x, y + localOffset.y, z + localOffset.z);
    glass.rotation.y = rotY;
    this.scene.add(glass);

    const quat = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), rotY);
    const id = this.nextId('glass');
    const prop: DestructibleProp = {
      id,
      kind: 'glass',
      mesh: glass,
      glassPane: glass,
      origin: glass.position.clone(),
      halfExtents: new THREE.Vector3(1.92, 1.12, 0.08),
      mass: 20,
      staticCollider: null,
      dynamicBody: null,
      destroyed: false,
      health: 10,
    };
    prop.staticCollider = this.physics.addStaticBox(
      glass.position.x,
      glass.position.y,
      glass.position.z,
      1.95,
      1.15,
      0.16,
      { kind: 'destructible', id, object: prop, material: 'glass' },
      0.4,
      this.propGroupMask(),
      quat
    );
    this.props.push(prop);
    this.propById.set(id, prop);
    return prop;
  }

  public addStreetlamp(x: number, y: number, z: number, armRotY: number, height = 7.4, addCone = true): DestructibleProp {
    const g = new THREE.Group();
    const halfH = height * 0.5;

    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.15, height, 8), this.matPole);
    g.add(pole);

    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.28, 0.42, 8), this.matPole);
    base.position.y = -halfH + 0.21;
    g.add(base);

    const arm = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.09, 0.09), this.matPole);
    arm.position.set(0.95, halfH - 0.15, 0);
    g.add(arm);

    const housing = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.11, 0.28), this.matPole);
    housing.position.set(1.88, halfH - 0.16, 0);
    g.add(housing);

    const bulb = new THREE.Mesh(new THREE.PlaneGeometry(0.56, 0.2), this.matBulbOff);
    bulb.rotation.x = Math.PI * 0.5;
    bulb.position.set(1.88, halfH - 0.225, 0);
    g.add(bulb);

    let cone: THREE.Mesh | undefined;
    if (addCone) {
      const coneGeo = new THREE.ConeGeometry(3.4, height * 0.92, 12, 1, true);
      cone = new THREE.Mesh(coneGeo, this.matCone);
      cone.position.set(1.88, -0.35, 0);
      cone.visible = false;
      g.add(cone);
    }

    const cy = y + halfH;
    g.position.set(x, cy, z);
    g.rotation.y = armRotY;
    this.scene.add(g);

    const armWorld = new THREE.Vector3(1.88, halfH - 0.35, 0).applyAxisAngle(new THREE.Vector3(0, 1, 0), armRotY);
    const id = this.nextId('lamp');
    const prop: DestructibleProp = {
      id,
      kind: 'lamp',
      mesh: g,
      origin: new THREE.Vector3(x, cy, z),
      halfExtents: new THREE.Vector3(0.22, halfH, 0.22),
      mass: 115,
      staticCollider: null,
      dynamicBody: null,
      destroyed: false,
      health: 35,
      lightCone: cone,
      bulbMesh: bulb,
      lightPos: new THREE.Vector3(x + armWorld.x, cy + armWorld.y, z + armWorld.z),
    };
    prop.staticCollider = this.physics.addStaticBox(
      x,
      cy,
      z,
      0.24,
      halfH,
      0.24,
      { kind: 'destructible', id, object: prop, material: 'metal' },
      0.7,
      this.propGroupMask()
    );
    this.props.push(prop);
    this.activeLamps.push(prop);
    this.propById.set(id, prop);
    return prop;
  }

  public addTrafficLight(x: number, y: number, z: number, rotY: number, axis: 'ns' | 'ew'): DestructibleProp {
    const height = 6.2;
    const halfH = height * 0.5;
    const g = new THREE.Group();

    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.16, height, 8), this.matPole);
    g.add(pole);

    const mast = new THREE.Mesh(new THREE.BoxGeometry(4.8, 0.14, 0.14), this.matPole);
    mast.position.set(2.3, halfH - 0.35, 0);
    g.add(mast);

    const box = new THREE.Mesh(new THREE.BoxGeometry(0.46, 1.32, 0.36), this.matShelterFrame);
    box.position.set(3.4, halfH - 1.05, 0);
    g.add(box);

    const lensGeo = new THREE.CircleGeometry(0.14, 10);
    const makeLens = (ly: number): THREE.Mesh => {
      const m = new THREE.Mesh(lensGeo, this.matLensOff);
      m.position.set(3.4, halfH - 1.05 + ly, 0.19);
      const back = new THREE.Mesh(lensGeo, this.matLensOff);
      back.rotation.y = Math.PI;
      back.position.set(0, 0, -0.38);
      m.add(back);
      g.add(m);
      return m;
    };
    const lensRed = makeLens(0.38);
    const lensYellow = makeLens(0.0);
    const lensGreen = makeLens(-0.38);

    const cy = y + halfH;
    g.position.set(x, cy, z);
    g.rotation.y = rotY;
    this.scene.add(g);

    const id = this.nextId('trafficLight');
    const prop: DestructibleProp = {
      id,
      kind: 'trafficLight',
      mesh: g,
      origin: new THREE.Vector3(x, cy, z),
      halfExtents: new THREE.Vector3(0.24, halfH, 0.24),
      mass: 165,
      staticCollider: null,
      dynamicBody: null,
      destroyed: false,
      health: 45,
      axis,
      lensRed,
      lensYellow,
      lensGreen,
    };
    prop.staticCollider = this.physics.addStaticBox(
      x,
      cy,
      z,
      0.28,
      halfH,
      0.28,
      { kind: 'destructible', id, object: prop, material: 'metal' },
      0.7,
      this.propGroupMask()
    );
    this.props.push(prop);
    this.propById.set(id, prop);
    return prop;
  }

  public addBarrel(x: number, y: number, z: number): DestructibleProp {
    const g = new THREE.Group();
    const cyl = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.34, 1.02, 12), this.matBarrel);
    cyl.castShadow = true;
    g.add(cyl);
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.352, 0.352, 0.18, 12), this.matBarrelBand);
    band.position.y = 0.08;
    g.add(band);

    const cy = y + 0.52;
    g.position.set(x, cy, z);
    this.scene.add(g);

    const id = this.nextId('barrel');
    const prop: DestructibleProp = {
      id,
      kind: 'barrel',
      mesh: g,
      origin: new THREE.Vector3(x, cy, z),
      halfExtents: new THREE.Vector3(0.34, 0.51, 0.34),
      mass: 55,
      staticCollider: null,
      dynamicBody: null,
      destroyed: false,
      health: 15,
    };
    prop.staticCollider = this.physics.addStaticBox(
      x,
      cy,
      z,
      0.36,
      0.52,
      0.36,
      { kind: 'destructible', id, object: prop, material: 'metal' },
      0.75,
      this.propGroupMask()
    );
    this.props.push(prop);
    this.propById.set(id, prop);
    return prop;
  }

  public addCrate(x: number, y: number, z: number, size = 1.05): DestructibleProp {
    const m = new THREE.Mesh(new THREE.BoxGeometry(size, size, size), this.matCrate);
    m.castShadow = true;
    m.receiveShadow = true;
    const cy = y + size * 0.5;
    m.position.set(x, cy, z);
    this.scene.add(m);

    const id = this.nextId('crate');
    const hs = size * 0.5;
    const prop: DestructibleProp = {
      id,
      kind: 'crate',
      mesh: m,
      origin: new THREE.Vector3(x, cy, z),
      halfExtents: new THREE.Vector3(hs, hs, hs),
      mass: 32,
      staticCollider: null,
      dynamicBody: null,
      destroyed: false,
      health: 15,
    };
    prop.staticCollider = this.physics.addStaticBox(
      x,
      cy,
      z,
      hs,
      hs,
      hs,
      { kind: 'destructible', id, object: prop, material: 'wood' },
      0.75,
      this.propGroupMask()
    );
    this.props.push(prop);
    this.propById.set(id, prop);
    return prop;
  }

  /**
   * Breakable security perimeter gate (airport / military checkpoint).
   * Smashes apart into a flying dynamic Rapier3D gate leaf with sparks.
   */
  public addBreakableGate(
    x: number,
    y: number,
    z: number,
    rotY: number,
    width = 9.0,
    style: 'airport' | 'military' = 'airport'
  ): DestructibleProp {
    const height = style === 'military' ? 3.4 : 2.8;
    const g = new THREE.Group();
    const frameMat = new THREE.MeshStandardMaterial({
      color: style === 'military' ? 0x3b4437 : 0x475569,
      metalness: 0.72,
      roughness: 0.38,
    });
    const meshMat = new THREE.MeshStandardMaterial({
      color: style === 'military' ? 0x525c4d : 0x94a3b8,
      metalness: 0.55,
      roughness: 0.5,
      transparent: true,
      opacity: style === 'military' ? 0.78 : 0.52,
      side: THREE.DoubleSide,
    });
    const stripeRed = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.4 });
    const stripeWht = new THREE.MeshStandardMaterial({
      color: style === 'military' ? 0xfacc15 : 0xf8fafc,
      roughness: 0.4,
    });

    // Outer steel frame
    const topBar = new THREE.Mesh(new THREE.BoxGeometry(width, 0.14, 0.14), frameMat);
    topBar.position.y = height * 0.5 - 0.07;
    g.add(topBar);
    const botBar = new THREE.Mesh(new THREE.BoxGeometry(width, 0.14, 0.14), frameMat);
    botBar.position.y = -height * 0.5 + 0.07;
    g.add(botBar);
    for (const sx of [-width * 0.5 + 0.07, 0, width * 0.5 - 0.07]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.14, height, 0.14), frameMat);
      post.position.x = sx;
      post.castShadow = true;
      g.add(post);
    }

    // Semi-transparent chain-link / reinforced grate panel
    const panel = new THREE.Mesh(new THREE.PlaneGeometry(width - 0.2, height - 0.28), meshMat);
    g.add(panel);

    // High-visibility hazard crossbar stripes
    const stripes = 6;
    const sw = (width - 0.4) / stripes;
    for (let i = 0; i < stripes; i++) {
      const s = new THREE.Mesh(
        new THREE.BoxGeometry(sw, 0.22, 0.18),
        i % 2 === 0 ? stripeRed : stripeWht
      );
      s.position.set(-width * 0.5 + 0.2 + (i + 0.5) * sw, 0.1, 0);
      g.add(s);
    }

    const cy = y + height * 0.5;
    g.position.set(x, cy, z);
    g.rotation.y = rotY;
    this.scene.add(g);

    const quat = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), rotY);
    const id = this.nextId('gate');
    const prop: DestructibleProp = {
      id,
      kind: 'gate',
      mesh: g,
      origin: new THREE.Vector3(x, cy, z),
      halfExtents: new THREE.Vector3(width * 0.5, height * 0.5, 0.16),
      mass: 240,
      staticCollider: null,
      dynamicBody: null,
      destroyed: false,
      health: style === 'military' ? 60 : 35,
    };
    prop.staticCollider = this.physics.addStaticBox(
      x,
      cy,
      z,
      width * 0.5,
      height * 0.5,
      0.22,
      { kind: 'destructible', id, object: prop, material: 'metal' },
      0.7,
      this.propGroupMask(),
      quat
    );
    this.props.push(prop);
    this.propById.set(id, prop);
    return prop;
  }

    public damageProp(
    prop: DestructibleProp,
    amount: number,
    hitPoint: THREE.Vector3,
    impulseDir: THREE.Vector3,
    impulseMag = 420
  ): boolean {
    if (prop.destroyed) {
      if (prop.dynamicBody && prop.kind !== 'glass' && prop.kind !== 'barrel') {
        prop.dynamicBody.wakeUp();
        prop.dynamicBody.applyImpulse(
          {
            x: impulseDir.x * impulseMag * 0.35,
            y: Math.max(0.25, impulseDir.y + 0.35) * impulseMag * 0.35,
            z: impulseDir.z * impulseMag * 0.35,
          },
          true
        );
      }
      return false;
    }
    prop.health -= amount;
    if (prop.health > 0) return false;
    this.destroyProp(prop, hitPoint, impulseDir, impulseMag);
    return true;
  }

  public destroyProp(
    prop: DestructibleProp,
    hitPoint: THREE.Vector3,
    impulseDir: THREE.Vector3,
    impulseMag = 520
  ): void {
    if (prop.destroyed) return;
    prop.destroyed = true;

    if (prop.staticCollider) {
      this.physics.removeCollider(prop.staticCollider);
      prop.staticCollider = null;
    }

    if (prop.kind === 'glass') {
      prop.mesh.visible = false;
      this.vfx.spawnGlassBurst(prop.mesh.position, 28);
      this.audio.playGlassShatter();
      return;
    }

    if (prop.kind === 'barrel') {
      const center = prop.mesh.position.clone();
      prop.mesh.visible = false;
      this.vfx.spawnExplosion(center, 11);
      if (this.onExplosionCb) {
        this.onExplosionCb(center, 11, 38000);
      }
      return;
    }

    if (prop.kind === 'hydrant') {
      prop.spraying = true;
      prop.sprayTimer = 35; // long dramatic fountain
      this.vfx.spawnWaterSpray(prop.origin, 14);
      this.vfx.spawnSparks(hitPoint, new THREE.Vector3(0, 1, 0), 8, 0xbae6fd);
      this.audio.playCrash(0.55);
    }

    if (prop.kind === 'lamp') {
      if (prop.lightCone) prop.lightCone.visible = false;
      if (prop.bulbMesh) prop.bulbMesh.material = this.matBulbOff;
      this.vfx.spawnSparks(hitPoint, impulseDir.clone().negate(), 16, 0xffd166);
      this.audio.playCrash(0.65);
    }

    if (prop.kind === 'trafficLight') {
      this.setLensMat(prop.lensRed, this.matLensOff);
      this.setLensMat(prop.lensYellow, this.matLensOff);
      this.setLensMat(prop.lensGreen, this.matLensOff);
      this.vfx.spawnSparks(hitPoint, impulseDir.clone().negate(), 18, 0xffd166);
      this.audio.playCrash(0.75);
    }

    if (prop.kind === 'crate') {
      this.audio.playCrash(0.42);
    }

    if (prop.kind === 'gate') {
      this.vfx.spawnSparks(hitPoint, impulseDir.clone().negate(), 22, 0xffd166);
      this.audio.playCrash(0.88);
    }

    // Spawn dynamic tumbling Rapier rigid body matching current world transform
    const pos = prop.mesh.position;
    const quat = prop.mesh.quaternion;
    const rbDesc = RAPIER.RigidBodyDesc.dynamic()
      .setTranslation(pos.x, pos.y + 0.08, pos.z)
      .setRotation({ x: quat.x, y: quat.y, z: quat.z, w: quat.w })
      .setLinearDamping(0.35)
      .setAngularDamping(0.6);
    const rb = this.physics.world.createRigidBody(rbDesc);
    const he = prop.halfExtents;
    const colDesc = RAPIER.ColliderDesc.cuboid(he.x, he.y, he.z)
      .setMass(prop.mass)
      .setFriction(0.65)
      .setRestitution(0.22)
      .setCollisionGroups(
        makeCollisionGroups(
          COLLISION_GROUPS.DEBRIS,
          COLLISION_GROUPS.WORLD | COLLISION_GROUPS.VEHICLE | COLLISION_GROUPS.DEBRIS | COLLISION_GROUPS.DESTRUCTIBLE
        )
      );
    const col = this.physics.world.createCollider(colDesc, rb);
    this.physics.registerBody(rb, { kind: 'destructible', id: prop.id, object: prop, material: 'metal' });
    this.physics.registerCollider(col, { kind: 'destructible', id: prop.id, object: prop, material: 'metal' });
    prop.dynamicBody = rb;

    const dir = impulseDir.lengthSq() > 0.001 ? impulseDir.clone().normalize() : new THREE.Vector3(0, 1, -1).normalize();
    const scale = Math.min(prop.mass * 16, impulseMag);
    rb.applyImpulse({ x: dir.x * scale, y: (Math.abs(dir.y) + 0.55) * scale, z: dir.z * scale }, true);
    rb.applyTorqueImpulse(
      {
        x: (dir.z + (Math.random() - 0.5) * 0.6) * scale * 1.15,
        y: (Math.random() - 0.5) * scale * 0.4,
        z: (-dir.x + (Math.random() - 0.5) * 0.6) * scale * 1.15,
      },
      true
    );
  }

  public explodeRadius(center: THREE.Vector3, radius: number, force: number): void {
    const r2 = radius * radius;
    const chainBarrels: DestructibleProp[] = [];
    for (const p of this.props) {
      if (p.destroyed) continue;
      const d2 = p.mesh.position.distanceToSquared(center);
      if (d2 > r2) continue;
      const d = Math.sqrt(d2);
      const falloff = 1 - d / radius;
      const dir = p.mesh.position.clone().sub(center).normalize();
      if (p.kind === 'barrel' && d > 0.2) {
        chainBarrels.push(p);
      } else {
        this.damageProp(p, 120 * falloff, p.mesh.position, dir, force * 0.04 * falloff);
      }
    }
    // Slight stagger for cinematic barrel chain reactions
    for (let i = 0; i < chainBarrels.length; i++) {
      const b = chainBarrels[i];
      setTimeout(() => {
        if (!b.destroyed) {
          this.destroyProp(b, b.mesh.position, new THREE.Vector3(0, 1, 0), 800);
        }
      }, 95 + i * 75);
    }
  }

  public getPropById(id: string): DestructibleProp | undefined {
    return this.propById.get(id);
  }

  public getCounts(): { total: number; destroyed: number; sprayingHydrants: number } {
    let destroyed = 0;
    let sprayingHydrants = 0;
    for (const p of this.props) {
      if (p.destroyed) destroyed++;
      if (p.spraying) sprayingHydrants++;
    }
    return { total: this.props.length, destroyed, sprayingHydrants };
  }

  private setLensMat(mesh: THREE.Mesh | undefined, mat: THREE.Material): void {
    if (!mesh) return;
    mesh.material = mat;
    if (mesh.children[0] instanceof THREE.Mesh) {
      mesh.children[0].material = mat;
    }
  }

  public update(dt: number, nightFactor: number, signals: TrafficLightController, cameraPos: THREE.Vector3): void {
    const lampsLit = nightFactor > 0.22;
    this.matCone.opacity = lampsLit ? (nightFactor - 0.22) * 0.11 : 0;

    for (const p of this.props) {
      if (p.dynamicBody) {
        const t = p.dynamicBody.translation();
        const r = p.dynamicBody.rotation();
        p.mesh.position.set(t.x, t.y, t.z);
        p.mesh.quaternion.set(r.x, r.y, r.z, r.w);
      }
      // Distance-cull small street props across color, SSAO, and shadow passes for high FPS
      if (p.kind !== 'gate' && !(p.destroyed && (p.kind === 'glass' || p.kind === 'barrel'))) {
        const cullDist = p.kind === 'lamp' || p.kind === 'trafficLight' ? 230 : 165;
        p.mesh.visible = p.mesh.position.distanceToSquared(cameraPos) < cullDist * cullDist;
      }
      if (p.spraying && p.sprayTimer && p.sprayTimer > 0) {
        p.sprayTimer -= dt;
        if (p.sprayTimer <= 0) {
          p.spraying = false;
        } else if (cameraPos.distanceToSquared(p.origin) < 150 * 150) {
          this.vfx.spawnWaterSpray(p.origin, 3);
        }
      }
      if (!p.destroyed && p.kind === 'lamp') {
        if (p.bulbMesh) p.bulbMesh.material = lampsLit ? this.matBulbOn : this.matBulbOff;
        if (p.lightCone) p.lightCone.visible = lampsLit && cameraPos.distanceToSquared(p.origin) < 130 * 130;
      }
      if (!p.destroyed && p.kind === 'trafficLight') {
        const state = p.axis === 'ns' ? signals.nsState : signals.ewState;
        this.setLensMat(p.lensRed, state === 'red' ? this.matLensRed : this.matLensOff);
        this.setLensMat(p.lensYellow, state === 'yellow' ? this.matLensYellow : this.matLensOff);
        this.setLensMat(p.lensGreen, state === 'green' ? this.matLensGreen : this.matLensOff);
      }
    }

    // Assign the 6 dynamic streetlamp PointLights to the nearest intact lamps at night
    if (!lampsLit) {
      for (const l of this.lampLights) l.visible = false;
      return;
    }
    const nearest: { prop: DestructibleProp; d2: number }[] = [];
    for (const p of this.activeLamps) {
      if (p.destroyed || !p.lightPos) continue;
      const d2 = this.tmpPos.copy(p.lightPos).distanceToSquared(cameraPos);
      if (d2 > 110 * 110) continue;
      nearest.push({ prop: p, d2 });
    }
    nearest.sort((a, b) => a.d2 - b.d2);
    const intensity = (nightFactor - 0.22) * 34;
    for (let i = 0; i < this.lampLights.length; i++) {
      const l = this.lampLights[i];
      const lp = i < nearest.length ? nearest[i].prop.lightPos : undefined;
      if (lp) {
        l.visible = true;
        l.position.copy(lp);
        l.intensity = intensity;
      } else {
        l.visible = false;
      }
    }
  }
}
