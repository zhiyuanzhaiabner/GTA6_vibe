import * as THREE from 'three';
import type { SoundEngine } from '../core/audio';
import { COLLISION_GROUPS, makeCollisionGroups } from '../core/config';
import { PhysicsWorld, RAPIER } from '../core/physics';
import type { TextureLibrary } from '../core/textures';
import type { SkyAtmosphere } from '../graphics/sky';

interface TrainCar {
  mesh: THREE.Group;
  body: RAPIER.RigidBody;
  length: number;
  offsetBehindLead: number;
  role: 'locomotive' | 'passenger' | 'flatbed' | 'freight';
  roofYOffset: number; // height from car center to walkable roof/deck
  currentPos: THREE.Vector3;
  currentQuat: THREE.Quaternion;
}

interface GradeCrossing {
  pos: THREE.Vector3;
  rotY: number;
  arms: THREE.Group[];
  redA: THREE.Mesh[];
  redB: THREE.Mesh[];
  armAngle: number; // 0 = open/up, PI/2 = closed/down
  active: boolean;
  bellTimer: number;
}

interface CurveSample {
  s: number;
  u: number;
  pos: THREE.Vector3;
  tangent: THREE.Vector3;
}

/**
 * Builds Solis Central Train Station, Oceanfront Elevated Station, a closed
 * hybrid elevated/ground-level railway loop circling all city districts,
 * animated railroad grade crossings with flashing lights & crossing bells,
 * and an animated 5-car metro/freight train backed by kinematic Rapier3D
 * rigid bodies so players can jump onto or ride the train.
 */
export class RailwaySystem {
  public curve!: THREE.CatmullRomCurve3;
  public totalLength = 1;
  private samples: CurveSample[] = [];
  public cars: TrainCar[] = [];
  public crossings: GradeCrossing[] = [];

  public trainDistance = 88; // start gliding through Solis Central Station & crossings
  public trainSpeed = 18.5; // m/s
  private headSpotLight: THREE.SpotLight | null = null;
  private strobeMesh: THREE.Mesh | null = null;
  private elapsed = 0;

  private matRedOn = new THREE.MeshBasicMaterial({ color: new THREE.Color(3.0, 0.2, 0.15) });
  private matRedOff = new THREE.MeshStandardMaterial({ color: 0x3b1212, roughness: 0.4 });
  private worldMask = makeCollisionGroups(COLLISION_GROUPS.WORLD, 0xffff);
  private trainMask = makeCollisionGroups(
    COLLISION_GROUPS.VEHICLE,
    COLLISION_GROUPS.WORLD | COLLISION_GROUPS.PLAYER | COLLISION_GROUPS.VEHICLE | COLLISION_GROUPS.DEBRIS | COLLISION_GROUPS.DESTRUCTIBLE
  );

  private tmpUp = new THREE.Vector3(0, 1, 0);
  private tmpMat = new THREE.Matrix4();
  private tmpQuat = new THREE.Quaternion();
  private tmpRight = new THREE.Vector3();
  private tmpPrevPos = new THREE.Vector3();
  private tmpNextPos = new THREE.Vector3();

  constructor(
    private scene: THREE.Scene,
    private physics: PhysicsWorld,
    private textures: TextureLibrary,
    private audio: SoundEngine
  ) {}

  public build(): void {
    this.buildLoopCurve();
    this.buildTrackGeometry();
    this.buildStations();
    this.buildGradeCrossings();
    this.buildTrain();
    // Snap train to initial track transforms
    this.syncTrainTransforms(0);
  }

  /**
   * Closed hybrid railway loop (~3200m) circling all 4 sides of the 4-5x expanded SF Peninsula:
   *  - South leg (Z = 406, ground level y = 0.08): passes San Solis Central Station & Port/SFO crossings
   *  - East leg (X = 408, elevated y = 6.8m): scenic elevated Embarcadero Bayfront viaduct + station
   *  - North leg (Z = -402, ground level y = 0.08): runs along North Bay waterfront under Golden Gate approach
   *  - West leg (X = -400, elevated y = 6.8m): scenic Ocean Beach coastal viaduct!
   */
  private buildLoopCurve(): void {
    const g = 0.08;
    const e = 6.8;
    const pts: THREE.Vector3[] = [
      // South straight (going east +X)
      new THREE.Vector3(-340, g, 406),
      new THREE.Vector3(-220, g, 406),
      new THREE.Vector3(0, g, 406), // San Solis Central Station
      new THREE.Vector3(180, g, 406),
      new THREE.Vector3(340, g, 406),
      // SE curve climbing onto elevated Embarcadero viaduct
      new THREE.Vector3(394, g + 2.8, 396),
      new THREE.Vector3(408, e, 340),
      // East elevated straight (going north -Z along Embarcadero)
      new THREE.Vector3(408, e, 160),
      new THREE.Vector3(408, e, 0), // Embarcadero Elevated Station
      new THREE.Vector3(408, e, -180),
      new THREE.Vector3(408, e, -340),
      // NE curve descending to North Bay waterfront
      new THREE.Vector3(394, g + 2.8, -394),
      new THREE.Vector3(330, g, -402),
      // North straight (going west -X under Golden Gate Bridge south approach)
      new THREE.Vector3(160, g, -402),
      new THREE.Vector3(0, g, -402),
      new THREE.Vector3(-160, g, -402),
      new THREE.Vector3(-330, g, -402),
      // NW curve climbing onto Ocean Beach elevated viaduct
      new THREE.Vector3(-388, g + 2.8, -392),
      new THREE.Vector3(-400, e, -330),
      // West elevated straight (going south +Z along Ocean Beach)
      new THREE.Vector3(-400, e, -120),
      new THREE.Vector3(-400, e, 120),
      new THREE.Vector3(-400, e, 330),
      // SW ramp descending back to ground level
      new THREE.Vector3(-388, g + 2.8, 394),
    ];

    this.curve = new THREE.CatmullRomCurve3(pts, true, 'catmullrom', 0.25);

    // Build uniform arc-length lookup table
    const count = 1400;
    let accum = 0;
    let prev = this.curve.getPointAt(0);
    for (let i = 0; i <= count; i++) {
      const u = i / count;
      const pos = this.curve.getPointAt(u);
      if (i > 0) accum += pos.distanceTo(prev);
      const tangent = this.curve.getTangentAt(u).normalize();
      this.samples.push({ s: accum, u, pos, tangent });
      prev = pos;
    }
    this.totalLength = accum;
  }

  public sampleAtDistance(dist: number, outPos: THREE.Vector3, outTan: THREE.Vector3): void {
    const d = ((dist % this.totalLength) + this.totalLength) % this.totalLength;
    let lo = 0;
    let hi = this.samples.length - 1;
    while (lo < hi - 1) {
      const mid = (lo + hi) >> 1;
      if (this.samples[mid].s <= d) lo = mid;
      else hi = mid;
    }
    const a = this.samples[lo];
    const b = this.samples[hi];
    const t = b.s > a.s ? (d - a.s) / (b.s - a.s) : 0;
    outPos.lerpVectors(a.pos, b.pos, t);
    outTan.lerpVectors(a.tangent, b.tangent, t).normalize();
  }

  private buildTrackGeometry(): void {
    const segCount = Math.floor(this.totalLength / 4.2);
    const step = this.totalLength / segCount;

    const ballastGeo = new THREE.BoxGeometry(3.6, 0.36, step + 0.12);
    const ballastMat = new THREE.MeshStandardMaterial({ color: 0x4b4a48, roughness: 0.96 });
    const railGeo = new THREE.BoxGeometry(0.14, 0.18, step + 0.08);
    const railMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.85, roughness: 0.32 });
    const tieGeo = new THREE.BoxGeometry(2.45, 0.14, 0.28);
    const tieMat = new THREE.MeshStandardMaterial({ color: 0x5c4632, roughness: 0.92 });
    const girderGeo = new THREE.BoxGeometry(4.4, 0.95, step + 0.2);
    const concreteMat = new THREE.MeshStandardMaterial({ map: this.textures.concreteMap, roughness: 0.86, color: 0x8f9499 });

    const ballastInst = new THREE.InstancedMesh(ballastGeo, ballastMat, segCount);
    ballastInst.receiveShadow = true;
    const railInst = new THREE.InstancedMesh(railGeo, railMat, segCount * 2);
    const tieStep = 1.65;
    const tieCount = Math.floor(this.totalLength / tieStep);
    const tieInst = new THREE.InstancedMesh(tieGeo, tieMat, tieCount);

    const girderMatrices: THREE.Matrix4[] = [];
    const pierPositions: THREE.Vector3[] = [];

    const p = new THREE.Vector3();
    const tan = new THREE.Vector3();
    const right = new THREE.Vector3();
    const dummy = new THREE.Object3D();
    const gauge = 0.78;
    let lastPierDist = -999;

    for (let i = 0; i < segCount; i++) {
      const s = (i + 0.5) * step;
      this.sampleAtDistance(s, p, tan);
      right.crossVectors(this.tmpUp, tan).normalize();
      this.tmpMat.lookAt(p.clone().add(tan), p, this.tmpUp);
      this.tmpQuat.setFromRotationMatrix(this.tmpMat);

      dummy.position.copy(p).add(new THREE.Vector3(0, 0.02, 0));
      dummy.quaternion.copy(this.tmpQuat);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      ballastInst.setMatrixAt(i, dummy.matrix);

      // Left & right steel rails
      for (const side of [-1, 1]) {
        dummy.position.copy(p).addScaledVector(right, side * gauge);
        dummy.position.y += 0.28;
        dummy.updateMatrix();
        railInst.setMatrixAt(i * 2 + (side === -1 ? 0 : 1), dummy.matrix);
      }

      // Elevated viaduct concrete box girder & supporting piers when track is above ground
      if (p.y > 0.65) {
        dummy.position.copy(p);
        dummy.position.y -= 0.52;
        dummy.updateMatrix();
        girderMatrices.push(dummy.matrix.clone());

        if (s - lastPierDist >= 22 && p.y > 1.8 && Math.abs(p.z) > 10) {
          lastPierDist = s;
          pierPositions.push(p.clone());
        }

        // Static physics box under elevated segments (every 2nd seg merged length for low collider count)
        if (i % 2 === 0) {
          this.physics.addStaticBox(
            p.x,
            p.y - 0.45,
            p.z,
            2.1,
            0.48,
            step * 1.05,
            { kind: 'ground', id: `rail_viaduct_${i}`, material: 'concrete' },
            0.95,
            this.worldMask,
            this.tmpQuat
          );
        }
      }
    }

    for (let i = 0; i < tieCount; i++) {
      const s = i * tieStep;
      this.sampleAtDistance(s, p, tan);
      this.tmpMat.lookAt(p.clone().add(tan), p, this.tmpUp);
      dummy.position.copy(p);
      dummy.position.y += 0.16;
      dummy.quaternion.setFromRotationMatrix(this.tmpMat);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      tieInst.setMatrixAt(i, dummy.matrix);
    }

    ballastInst.instanceMatrix.needsUpdate = true;
    railInst.instanceMatrix.needsUpdate = true;
    tieInst.instanceMatrix.needsUpdate = true;
    this.scene.add(ballastInst, railInst, tieInst);

    if (girderMatrices.length > 0) {
      const gInst = new THREE.InstancedMesh(girderGeo, concreteMat, girderMatrices.length);
      girderMatrices.forEach((m, i) => gInst.setMatrixAt(i, m));
      gInst.instanceMatrix.needsUpdate = true;
      gInst.castShadow = true;
      gInst.receiveShadow = true;
      this.scene.add(gInst);
    }

    if (pierPositions.length > 0) {
      const pierGeo = new THREE.CylinderGeometry(0.68, 0.85, 1.0, 10);
      const pInst = new THREE.InstancedMesh(pierGeo, concreteMat, pierPositions.length);
      pierPositions.forEach((pos, i) => {
        const h = pos.y - 0.8;
        dummy.position.set(pos.x, h * 0.5, pos.z);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, Math.max(0.5, h), 1);
        dummy.updateMatrix();
        pInst.setMatrixAt(i, dummy.matrix);
      });
      pInst.instanceMatrix.needsUpdate = true;
      pInst.castShadow = true;
      this.scene.add(pInst);
    }
  }

  /**
   * 1. Solis Central Station (X = -32, Z = 139.5) — grand vaulted glass-and-steel station with twin platforms
   * 2. Oceanfront Elevated Metro Station (X = -139, Z = 32, y = 6.2m)
   */
  private buildStations(): void {
    const concreteMat = new THREE.MeshStandardMaterial({ map: this.textures.concreteMap, roughness: 0.82, color: 0xb8bcc2 });
    const yellowMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.5 });
    const steelMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.72, roughness: 0.3 });
    const glassMat = new THREE.MeshPhysicalMaterial({
      color: 0x93c5fd,
      metalness: 0.15,
      roughness: 0.08,
      transparent: true,
      opacity: 0.42,
      side: THREE.DoubleSide,
    });

    // --- San Solis Central Station ---
    const sx = 0;
    const sz = 406;
    const len = 56;
    const platH = 1.05;
    const platD = 4.6;

    // North & South boarding platforms (leave 4.6m center gap for the train!)
    for (const side of [-1, 1]) {
      const pz = sz + side * (2.35 + platD * 0.5);
      const plat = new THREE.Mesh(new THREE.BoxGeometry(len, platH, platD), concreteMat);
      plat.position.set(sx, platH * 0.5, pz);
      plat.castShadow = true;
      plat.receiveShadow = true;
      this.scene.add(plat);
      const edge = new THREE.Mesh(new THREE.BoxGeometry(len, 0.08, 0.45), yellowMat);
      edge.position.set(sx, platH + 0.03, sz + side * 2.55);
      this.scene.add(edge);
      this.physics.addStaticBox(
        sx,
        platH * 0.5,
        pz,
        len * 0.5,
        platH * 0.5,
        platD * 0.5,
        { kind: 'ground', id: `station_platform_${side}`, material: 'concrete' },
        0.95,
        this.worldMask
      );

      // Gentle pedestrian access ramps at both ends
      for (const ex of [-1, 1]) {
        const ramp = new THREE.Mesh(new THREE.BoxGeometry(5.5, 0.25, platD - 0.6), concreteMat);
        ramp.position.set(sx + ex * (len * 0.5 + 2.5), platH * 0.45, pz);
        ramp.rotation.z = -ex * 0.19;
        this.scene.add(ramp);
      }

      // Steel support columns along platform back
      for (let cx = sx - 20; cx <= sx + 20; cx += 10) {
        const col = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.3, 8.2, 8), steelMat);
        col.position.set(cx, platH + 4.1, pz + side * 1.4);
        col.castShadow = true;
        this.scene.add(col);
      }
    }

    // Sweeping arched glass-and-steel train shed canopy spanning both platforms
    const archGeo = new THREE.CylinderGeometry(7.8, 7.8, len + 2, 18, 1, true, 0, Math.PI);
    archGeo.rotateZ(Math.PI * 0.5);
    archGeo.scale(1, 0.56, 1.0);
    const canopy = new THREE.Mesh(archGeo, glassMat);
    canopy.position.set(sx, 8.6, sz);
    this.scene.add(canopy);

    // Steel structural arch ribs
    for (let rx = sx - 20; rx <= sx + 20; rx += 10) {
      const rib = new THREE.Mesh(new THREE.TorusGeometry(7.8, 0.22, 8, 22, Math.PI), steelMat);
      rib.position.set(rx, 8.6, sz);
      rib.rotation.y = Math.PI * 0.5;
      rib.scale.set(1, 0.56, 1);
      this.scene.add(rib);
    }

    // Glowing overhead interior platform light strip
    const lightStrip = new THREE.Mesh(
      new THREE.BoxGeometry(len - 4, 0.24, 0.65),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(2.2, 2.0, 1.65) })
    );
    lightStrip.position.set(sx, 11.4, sz);
    this.scene.add(lightStrip);

    // Glowing "SOLIS CENTRAL" station marquee banners on north & south facades
    const bannerTex = this.textures.makeBannerTexture('SOLIS CENTRAL', '#0f172a', '#ffffff', '#38bdf8');
    const bannerMat = new THREE.MeshBasicMaterial({ map: bannerTex });
    for (const side of [-1, 1]) {
      const b = new THREE.Mesh(new THREE.BoxGeometry(20, 3.2, 0.35), bannerMat);
      b.position.set(sx, 9.6, sz + side * 7.6);
      this.scene.add(b);
    }

    // --- Embarcadero Elevated Metro Station (X = 408, Z = 0, y = 6.8m) ---
    const ox = 408;
    const oz = 0;
    const oy = 6.8;
    const oPlat = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.9, 36), concreteMat);
    oPlat.position.set(ox - 3.9, oy + 0.5, oz);
    oPlat.castShadow = true;
    this.scene.add(oPlat);
    const oCanopy = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.24, 34), steelMat);
    oCanopy.position.set(ox - 3.9, oy + 4.4, oz);
    this.scene.add(oCanopy);
    this.physics.addStaticBox(
      ox - 3.9,
      oy + 0.5,
      oz,
      1.9,
      0.45,
      18,
      { kind: 'ground', id: 'station_embarcadero_platform', material: 'concrete' },
      0.95,
      this.worldMask
    );
  }

  /**
   * 4 Animated railroad grade crossings with flashing alternating red lights,
   * motorized striped barrier arms, and St. Andrew's crossbucks.
   */
  private buildGradeCrossings(): void {
    const poleMat = new THREE.MeshStandardMaterial({ color: 0xd1d5db, metalness: 0.72, roughness: 0.35 });
    const whiteMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.4 });
    const redMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.4 });
    const darkMat = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.4 });

    const specs: { x: number; z: number; rotY: number }[] = [
      { x: -288, z: 406, rotY: 0 }, // SFO Airport Causeway
      { x: 288, z: 406, rotY: 0 }, // SE Port Access Blvd
      { x: 384, z: 406, rotY: 0 }, // Embarcadero South
      { x: 0, z: -402, rotY: 0 }, // North Bay Waterfront
    ];

    for (const sp of specs) {
      const crossing: GradeCrossing = {
        pos: new THREE.Vector3(sp.x, 0.1, sp.z),
        rotY: sp.rotY,
        arms: [],
        redA: [],
        redB: [],
        armAngle: 0,
        active: false,
        bellTimer: 0,
      };

      const g = new THREE.Group();
      g.position.set(sp.x, 0, sp.z);
      g.rotation.y = sp.rotY;

      for (const side of [-1, 1]) {
        const postG = new THREE.Group();
        postG.position.set(side * 6.8, 0, side * 3.4);
        if (side === 1) postG.rotation.y = Math.PI;

        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.14, 4.2, 8), poleMat);
        pole.position.y = 2.1;
        postG.add(pole);

        // Crossbuck X sign
        for (const a of [0.55, -0.55]) {
          const xb = new THREE.Mesh(new THREE.BoxGeometry(1.65, 0.24, 0.08), whiteMat);
          xb.position.set(0, 3.65, 0.12);
          xb.rotation.z = a;
          postG.add(xb);
        }

        // Dual alternating red signal lamps
        const bar = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.14, 0.14), darkMat);
        bar.position.set(0, 2.85, 0.1);
        postG.add(bar);
        const lA = new THREE.Mesh(new THREE.CircleGeometry(0.22, 10), this.matRedOff);
        lA.position.set(-0.42, 2.85, 0.19);
        const lB = new THREE.Mesh(new THREE.CircleGeometry(0.22, 10), this.matRedOff);
        lB.position.set(0.42, 2.85, 0.19);
        postG.add(lA, lB);
        crossing.redA.push(lA);
        crossing.redB.push(lB);

        // Pivot-mounted red/white striped barrier gate arm
        const pivot = new THREE.Group();
        pivot.position.set(0, 1.35, 0.18);
        const segs = 6;
        const armLen = 6.2;
        for (let i = 0; i < segs; i++) {
          const seg = new THREE.Mesh(
            new THREE.BoxGeometry(0.14, armLen / segs, 0.09),
            i % 2 === 0 ? redMat : whiteMat
          );
          seg.position.y = (i + 0.5) * (armLen / segs);
          pivot.add(seg);
        }
        postG.add(pivot);
        crossing.arms.push(pivot);
        g.add(postG);
      }

      this.scene.add(g);
      this.crossings.push(crossing);
    }
  }

  /**
   * 5-Car articulated metro/freight train with working dynamic headlights & kinematic Rapier3D bodies.
   */
  private buildTrain(): void {
    const specs: { role: TrainCar['role']; length: number; height: number; width: number }[] = [
      { role: 'locomotive', length: 13.5, height: 3.9, width: 3.0 },
      { role: 'passenger', length: 13.0, height: 3.7, width: 2.95 },
      { role: 'passenger', length: 13.0, height: 3.7, width: 2.95 },
      { role: 'flatbed', length: 12.2, height: 1.35, width: 2.95 },
      { role: 'freight', length: 12.6, height: 4.1, width: 2.9 },
    ];

    const bodySilver = new THREE.MeshPhysicalMaterial({ color: 0xdbe4ee, metalness: 0.72, roughness: 0.24, clearcoat: 0.8 });
    const stripeCyan = new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.32, metalness: 0.25 });
    const locoNavy = new THREE.MeshPhysicalMaterial({ color: 0x0f172a, metalness: 0.55, roughness: 0.28, clearcoat: 0.85 });
    const darkBogie = new THREE.MeshStandardMaterial({ color: 0x18181b, metalness: 0.65, roughness: 0.5 });
    const winLit = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.45, 1.32, 0.95) });
    const headLit = new THREE.MeshBasicMaterial({ color: new THREE.Color(3.6, 3.4, 2.8) });
    const tailLit = new THREE.MeshBasicMaterial({ color: new THREE.Color(3.0, 0.25, 0.2) });
    const woodDeck = new THREE.MeshStandardMaterial({ map: this.textures.boardwalkMap, roughness: 0.88 });
    const freightOrange = new THREE.MeshStandardMaterial({
      color: 0xea580c,
      bumpMap: this.textures.containerBump,
      bumpScale: 0.16,
      metalness: 0.38,
      roughness: 0.52,
    });

    let offset = 0;
    specs.forEach((sp, idx) => {
      if (idx > 0) {
        offset += specs[idx - 1].length * 0.5 + sp.length * 0.5 + 1.05;
      }
      const g = new THREE.Group();
      const halfH = sp.height * 0.5;

      // Wheel bogies
      for (const bz of [-sp.length * 0.33, sp.length * 0.33]) {
        const bogie = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.72, 2.8), darkBogie);
        bogie.position.y = -halfH + 0.36;
        bogie.position.z = bz;
        g.add(bogie);
      }

      if (sp.role === 'locomotive') {
        const hull = new THREE.Mesh(new THREE.BoxGeometry(sp.width, sp.height - 0.6, sp.length - 1.2), locoNavy);
        hull.position.set(0, 0.25, 0.4);
        hull.castShadow = true;
        g.add(hull);
        const nose = new THREE.Mesh(new THREE.BoxGeometry(sp.width - 0.2, sp.height - 1.1, 2.2), stripeCyan);
        nose.position.set(0, -0.05, -sp.length * 0.5 + 0.9);
        nose.rotation.x = 0.16;
        g.add(nose);
        const stripe = new THREE.Mesh(new THREE.BoxGeometry(sp.width + 0.08, 0.48, sp.length - 1.2), stripeCyan);
        stripe.position.set(0, -0.35, 0.4);
        g.add(stripe);
        const cabWin = new THREE.Mesh(new THREE.BoxGeometry(2.45, 1.05, 0.12), winLit);
        cabWin.position.set(0, 0.95, -sp.length * 0.5 + 0.05);
        g.add(cabWin);

        // Twin glowing headlights + dynamic forward SpotLight
        for (const hx of [-0.88, 0.88]) {
          const hl = new THREE.Mesh(new THREE.CircleGeometry(0.28, 10), headLit);
          hl.position.set(hx, -0.32, -sp.length * 0.5 - 0.12);
          hl.rotation.y = Math.PI;
          g.add(hl);
        }
        const spot = new THREE.SpotLight(0xfff1d0, 85, 95, Math.PI * 0.24, 0.55, 1.35);
        spot.position.set(0, 0.4, -sp.length * 0.5 - 0.2);
        const tgt = new THREE.Object3D();
        tgt.position.set(0, -1.6, -sp.length * 0.5 - 32);
        g.add(spot, tgt);
        spot.target = tgt;
        this.headSpotLight = spot;

        // Flashing amber rooftop beacon
        const strobe = new THREE.Mesh(
          new THREE.SphereGeometry(0.28, 8, 8),
          new THREE.MeshBasicMaterial({ color: new THREE.Color(3.0, 1.8, 0.15) })
        );
        strobe.position.set(0, halfH + 0.22, -3.2);
        g.add(strobe);
        this.strobeMesh = strobe;
      } else if (sp.role === 'passenger') {
        const hull = new THREE.Mesh(new THREE.BoxGeometry(sp.width, sp.height - 0.65, sp.length), bodySilver);
        hull.position.y = 0.25;
        hull.castShadow = true;
        g.add(hull);
        const stripe = new THREE.Mesh(new THREE.BoxGeometry(sp.width + 0.08, 0.42, sp.length + 0.02), stripeCyan);
        stripe.position.y = -0.45;
        g.add(stripe);
        for (const sx of [-1, 1]) {
          const winBand = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.05, sp.length - 1.4), winLit);
          winBand.position.set(sx * (sp.width * 0.5 + 0.02), 0.65, 0);
          g.add(winBand);
        }
      } else if (sp.role === 'flatbed') {
        const frame = new THREE.Mesh(new THREE.BoxGeometry(sp.width, 0.55, sp.length), darkBogie);
        frame.position.y = 0.22;
        frame.castShadow = true;
        g.add(frame);
        const deck = new THREE.Mesh(new THREE.BoxGeometry(sp.width - 0.15, 0.18, sp.length - 0.15), woodDeck);
        deck.position.y = 0.58;
        deck.receiveShadow = true;
        g.add(deck);
      } else {
        const frame = new THREE.Mesh(new THREE.BoxGeometry(sp.width, 0.55, sp.length), darkBogie);
        frame.position.y = -halfH + 0.9;
        g.add(frame);
        const box = new THREE.Mesh(new THREE.BoxGeometry(sp.width - 0.12, sp.height - 1.2, sp.length - 0.6), freightOrange);
        box.position.y = 0.52;
        box.castShadow = true;
        g.add(box);
        for (const tx of [-0.9, 0.9]) {
          const tl = new THREE.Mesh(new THREE.CircleGeometry(0.24, 10), tailLit);
          tl.position.set(tx, -0.45, sp.length * 0.5 + 0.04);
          g.add(tl);
        }
      }

      this.scene.add(g);

      // Kinematic position-based Rapier3D rigid body for riding/jumping onto the train
      const rb = this.physics.world.createRigidBody(
        RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(0, 2, 0)
      );
      const col = this.physics.world.createCollider(
        RAPIER.ColliderDesc.cuboid(sp.width * 0.5, sp.height * 0.5, sp.length * 0.5)
          .setFriction(1.25)
          .setCollisionGroups(this.trainMask),
        rb
      );
      const id = `train_car_${idx}_${sp.role}`;
      this.physics.registerBody(rb, { kind: 'vehicle', id, object: this, material: 'metal' });
      this.physics.registerCollider(col, { kind: 'vehicle', id, object: this, material: 'metal' });

      this.cars.push({
        mesh: g,
        body: rb,
        length: sp.length,
        offsetBehindLead: offset,
        role: sp.role,
        roofYOffset: halfH,
        currentPos: new THREE.Vector3(),
        currentQuat: new THREE.Quaternion(),
      });
    });
  }

  private syncTrainTransforms(dt: number): void {
    // Gently ease speed near Solis Central Station (X ≈ -32, Z ≈ 139.5) while staying continuously moving
    const lead = this.cars[0];
    if (lead && dt > 0) {
      const nearStation = Math.hypot(lead.currentPos.x + 32, lead.currentPos.z - 139.5) < 34;
      const targetSpd = nearStation ? 11.5 : 19.5;
      this.trainSpeed = THREE.MathUtils.lerp(this.trainSpeed, targetSpd, Math.min(1, dt * 1.6));
      this.trainDistance = (this.trainDistance + this.trainSpeed * dt) % this.totalLength;
    }

    const pos = new THREE.Vector3();
    const tan = new THREE.Vector3();
    for (const car of this.cars) {
      const s = this.trainDistance - car.offsetBehindLead;
      this.sampleAtDistance(s, pos, tan);
      // Forward local axis of car mesh is -Z; align -Z with tangent (+travel direction)
      this.tmpPrevPos.copy(pos);
      this.tmpNextPos.copy(pos).add(tan);
      this.tmpMat.lookAt(this.tmpPrevPos, this.tmpNextPos, this.tmpUp);
      this.tmpQuat.setFromRotationMatrix(this.tmpMat);

      const centerY = pos.y + 0.36 + car.roofYOffset;
      car.currentPos.set(pos.x, centerY, pos.z);
      car.currentQuat.copy(this.tmpQuat);

      car.mesh.position.copy(car.currentPos);
      car.mesh.quaternion.copy(car.currentQuat);

      car.body.setNextKinematicTranslation({ x: car.currentPos.x, y: car.currentPos.y, z: car.currentPos.z });
      car.body.setNextKinematicRotation({
        x: car.currentQuat.x,
        y: car.currentQuat.y,
        z: car.currentQuat.z,
        w: car.currentQuat.w,
      });
    }
    void this.tmpRight;
  }

  public stepPhysics(dt: number): void {
    this.syncTrainTransforms(dt);
  }

  public update(dt: number, sky: SkyAtmosphere, cameraPos: THREE.Vector3): void {
    this.elapsed += dt;

    // Brighter train headlight at dusk/night
    if (this.headSpotLight) {
      this.headSpotLight.intensity = THREE.MathUtils.lerp(24, 130, sky.nightFactor);
    }
    if (this.strobeMesh) {
      this.strobeMesh.visible = Math.sin(this.elapsed * 7.5) > 0;
    }

    // Update animated railroad crossings (gate arms, alternating red lamps, crossing bells)
    const flashA = Math.sin(this.elapsed * 9.5) > 0;
    for (const cr of this.crossings) {
      let minDist = Infinity;
      for (const car of this.cars) {
        const d = car.currentPos.distanceTo(cr.pos);
        if (d < minDist) minDist = d;
      }
      cr.active = minDist < 68;
      const targetAngle = cr.active ? Math.PI * 0.48 : 0;
      cr.armAngle = THREE.MathUtils.lerp(cr.armAngle, targetAngle, Math.min(1, dt * 3.8));
      for (const arm of cr.arms) {
        arm.rotation.z = -cr.armAngle;
      }

      const mA = cr.active && flashA ? this.matRedOn : this.matRedOff;
      const mB = cr.active && !flashA ? this.matRedOn : this.matRedOff;
      for (const m of cr.redA) m.material = mA;
      for (const m of cr.redB) m.material = mB;

      if (cr.active) {
        cr.bellTimer -= dt;
        if (cr.bellTimer <= 0) {
          cr.bellTimer = 0.44;
          const listenerDist = cameraPos.distanceTo(cr.pos);
          if (listenerDist < 145) {
            this.audio.playCrossingBell(Math.max(0, 1 - listenerDist / 145));
          }
        }
      } else {
        cr.bellTimer = 0;
      }
    }
  }

  /**
   * Returns an elevated viewpoint on top of the open flatbed / locomotive so the camera or player can ride the train.
   */
  public getRidePose(carIndex = 0): { pos: THREE.Vector3; lookAt: THREE.Vector3 } {
    const car = this.cars[Math.min(this.cars.length - 1, Math.max(0, carIndex))];
    const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(car.currentQuat).normalize();
    const pos = car.currentPos.clone().add(new THREE.Vector3(0, car.roofYOffset + 1.85, 0));
    const lookAt = pos.clone().addScaledVector(fwd, 38).add(new THREE.Vector3(0, -1.2, 0));
    return { pos, lookAt };
  }

  public getStats(): {
    distance: number;
    loopLength: number;
    speed: number;
    cars: number;
    activeCrossings: number;
    leadPos: { x: number; y: number; z: number };
  } {
    const lead = this.cars[0];
    return {
      distance: Number(this.trainDistance.toFixed(2)),
      loopLength: Number(this.totalLength.toFixed(1)),
      speed: Number(this.trainSpeed.toFixed(2)),
      cars: this.cars.length,
      activeCrossings: this.crossings.filter((c) => c.active).length,
      leadPos: lead
        ? {
            x: Number(lead.currentPos.x.toFixed(2)),
            y: Number(lead.currentPos.y.toFixed(2)),
            z: Number(lead.currentPos.z.toFixed(2)),
          }
        : { x: 0, y: 0, z: 0 },
    };
  }
}
