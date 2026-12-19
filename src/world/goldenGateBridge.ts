import * as THREE from 'three';
import { COLLISION_GROUPS, makeCollisionGroups, WORLD } from '../core/config';
import type { PhysicsWorld } from '../core/physics';
import type { TextureLibrary } from '../core/textures';
import type { SkyAtmosphere } from '../graphics/sky';
import type { WeatherSystem } from '../graphics/weather';

/**
 * Iconic International Orange Golden Gate-style Suspension Bridge spanning the
 * Golden Gate Strait from the San Francisco peninsula (Z = -768) to the
 * Northern Military Base Bluffs (Z = -1888) along X = 0 (1120m total span).
 */
export class GoldenGateBridge {
  private worldMask = makeCollisionGroups(COLLISION_GROUPS.WORLD, 0xffff);
  private beacons: THREE.Mesh[] = [];
  private lampBulbs: THREE.MeshBasicMaterial[] = [];
  private elapsed = 0;

  // Key 2x bridge span coordinates (1120m total)
  private readonly x = WORLD.BRIDGE_X; // 0
  private readonly zSouthStart = WORLD.BRIDGE_SOUTH_Z; // -768 (meets SF north boulevard)
  private readonly zSouthAnchor = -978; // 210m south approach ramp
  private readonly zSouthTower = -1148; // 170m south side span
  private readonly zNorthTower = -1508; // 360m main suspension span (midZ = -1328)
  private readonly zNorthAnchor = -1678; // 170m north side span
  private readonly zNorthEnd = WORLD.BRIDGE_NORTH_Z; // -1888 (meets Fort Solis bluffs at y=32)
  private readonly deckWidth = 28; // wide 4-lane roadway + twin pedestrian walkways
  private readonly towerTopY = 176;
  private readonly anchorDeckY = 36.0;

  constructor(
    private scene: THREE.Scene,
    private physics: PhysicsWorld,
    private textures: TextureLibrary,
    private weather: WeatherSystem
  ) {}

  /**
   * Smooth longitudinal deck profile connecting SF peninsula (y=0 at Z=-768)
   * over the arched main span (y=BRIDGE_DECK_Y=44 at center Z=-1328) to Marin bluffs (y=32 at Z=-1888).
   */
  public getDeckY(z: number): number {
    if (z >= this.zSouthStart) return 0;
    if (z <= this.zNorthEnd) return WORLD.MILITARY_BASE_Y;

    if (z > this.zSouthAnchor) {
      // South approach ramp: Z = -768 (y=0) -> Z = -978 (y=36)
      const t = (this.zSouthStart - z) / (this.zSouthStart - this.zSouthAnchor);
      const s = t * t * (3 - 2 * t);
      return this.anchorDeckY * s;
    }
    if (z < this.zNorthAnchor) {
      // North approach ramp: Z = -1678 (y=36) -> Z = -1888 (y=32)
      const t = (this.zNorthAnchor - z) / (this.zNorthAnchor - this.zNorthEnd);
      const s = t * t * (3 - 2 * t);
      return this.anchorDeckY * (1 - s) + WORLD.MILITARY_BASE_Y * s;
    }
    // Graceful parabolic main suspension arch: y = 36 at anchors -> y = 44 at midspan
    const midZ = (this.zSouthAnchor + this.zNorthAnchor) * 0.5;
    const halfSpan = (this.zSouthAnchor - this.zNorthAnchor) * 0.5;
    const u = (z - midZ) / halfSpan; // -1..1
    return this.anchorDeckY + (1 - u * u) * (WORLD.BRIDGE_DECK_Y - this.anchorDeckY);
  }

  /**
   * Catenary suspension cable height between anchorages and twin Art Deco towers.
   */
  private getCableY(z: number): number {
    const towerY = this.towerTopY - 3;
    const anchorTieY = this.anchorDeckY + 3.0;
    const midLowY = WORLD.BRIDGE_DECK_Y + 4.8;
    if (z >= this.zSouthTower && z <= this.zSouthAnchor) {
      const t = (z - this.zSouthTower) / (this.zSouthAnchor - this.zSouthTower);
      return towerY * (1 - t) * (1 - t) + anchorTieY * (1 - (1 - t) * (1 - t));
    }
    if (z <= this.zNorthTower && z >= this.zNorthAnchor) {
      const t = (this.zNorthTower - z) / (this.zNorthTower - this.zNorthAnchor);
      return towerY * (1 - t) * (1 - t) + anchorTieY * (1 - (1 - t) * (1 - t));
    }
    // Main span parabola between zSouthTower and zNorthTower
    const midZ = (this.zSouthTower + this.zNorthTower) * 0.5;
    const half = (this.zSouthTower - this.zNorthTower) * 0.5;
    const u = (z - midZ) / half; // -1..1
    return midLowY + u * u * (towerY - midLowY);
  }

  public build(): void {
    const orangeSteelMat = new THREE.MeshStandardMaterial({
      map: this.textures.bridgeSteel.map,
      bumpMap: this.textures.bridgeSteel.bumpMap,
      bumpScale: 0.14,
      roughnessMap: this.textures.bridgeSteel.roughnessMap,
      metalness: 0.42,
      roughness: 0.52,
    });

    const darkCableMat = new THREE.MeshStandardMaterial({
      color: 0xb63329,
      metalness: 0.55,
      roughness: 0.4,
    });

    const concreteMat = new THREE.MeshStandardMaterial({
      map: this.textures.concreteMap,
      bumpMap: this.textures.concreteBump,
      bumpScale: 0.08,
      roughnessMap: this.textures.concreteRoughness,
      color: 0xa4a6a2,
      roughness: 0.9,
    });

    const roadMap = this.textures.boulevardMap.clone();
    roadMap.repeat.set(1, 1);
    roadMap.needsUpdate = true;
    const deckRoadMat = new THREE.MeshPhysicalMaterial({
      map: roadMap,
      roughnessMap: this.textures.road.puddleRoughness,
      bumpMap: this.textures.road.bumpMap,
      bumpScale: 0.03,
      metalness: 0.05,
      roughness: 0.92,
      clearcoat: 0.0,
      clearcoatRoughness: 0.42,
    });
    this.weather.wetMaterials.push(deckRoadMat);

    const sidewalkMat = new THREE.MeshStandardMaterial({
      map: this.textures.sidewalkMap,
      bumpMap: this.textures.sidewalkBump,
      bumpScale: 0.04,
      roughness: 0.88,
    });

    // 1. Segmented sloped bridge deck + truss underside + Rapier3D physics colliders
    const segs = 44;
    const totalSpan = this.zSouthStart - this.zNorthEnd; // 1120m
    const dz = totalSpan / segs;

    const lampPostGeo = new THREE.CylinderGeometry(0.14, 0.2, 7.2, 6);
    const lampBulbMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.4, 1.9, 1.1) });
    this.lampBulbs.push(lampBulbMat);
    const lampPostMatrices: THREE.Matrix4[] = [];
    const lampBulbMatrices: THREE.Matrix4[] = [];
    const dummy = new THREE.Object3D();

    for (let i = 0; i < segs; i++) {
      const z0 = this.zSouthStart - i * dz;
      const z1 = z0 - dz;
      const zm = (z0 + z1) * 0.5;
      const y0 = this.getDeckY(z0);
      const y1 = this.getDeckY(z1);
      const ym = (y0 + y1) * 0.5;
      const dy = y1 - y0;
      const segLen = Math.hypot(dz, dy);
      const pitch = Math.atan2(dy, dz); // rotation around X so -Z tilts up when dy > 0

      const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), pitch);

      // Wide 4-lane asphalt roadway surface
      const roadMesh = new THREE.Mesh(new THREE.BoxGeometry(this.deckWidth - 5.2, 0.45, segLen + 0.18), deckRoadMat);
      roadMesh.position.set(this.x, ym - 0.22, zm);
      roadMesh.quaternion.copy(q);
      roadMesh.receiveShadow = true;
      this.scene.add(roadMesh);

      // Structural International Orange steel stiffening truss under deck
      const trussH = zm < this.zSouthAnchor && zm > this.zNorthAnchor ? 5.2 : 3.2;
      const truss = new THREE.Mesh(
        new THREE.BoxGeometry(this.deckWidth + 1.0, trussH, segLen + 0.18),
        orangeSteelMat
      );
      truss.position.set(this.x, ym - trussH * 0.5 - 0.42, zm);
      truss.quaternion.copy(q);
      truss.castShadow = true;
      truss.receiveShadow = true;
      this.scene.add(truss);

      // Raised pedestrian walkways + safety guardrails on both sides
      for (const side of [-1, 1]) {
        const walk = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.42, segLen + 0.14), sidewalkMat);
        walk.position.set(this.x + side * (this.deckWidth * 0.5 - 1.3), ym + 0.05, zm);
        walk.quaternion.copy(q);
        this.scene.add(walk);

        const rail = new THREE.Mesh(new THREE.BoxGeometry(0.36, 1.45, segLen + 0.14), orangeSteelMat);
        rail.position.set(this.x + side * (this.deckWidth * 0.5 + 0.12), ym + 0.78, zm);
        rail.quaternion.copy(q);
        this.scene.add(rail);
      }

      // Bridge streetlights every 2nd segment
      if (i % 2 === 1) {
        for (const side of [-1, 1]) {
          const lx = this.x + side * (this.deckWidth * 0.5 - 0.65);
          dummy.position.set(lx, ym + 3.6, zm);
          dummy.rotation.set(0, 0, 0);
          dummy.scale.set(1, 1, 1);
          dummy.updateMatrix();
          lampPostMatrices.push(dummy.matrix.clone());

          dummy.position.set(lx - side * 1.15, ym + 7.0, zm);
          dummy.scale.set(1.3, 0.36, 0.55);
          dummy.updateMatrix();
          lampBulbMatrices.push(dummy.matrix.clone());
        }
      }

      // Approach viaduct piers under south & north ramps
      if ((zm > this.zSouthAnchor + 14 || zm < this.zNorthAnchor - 14) && i % 2 === 0 && ym > 3.5) {
        const pierH = ym + 8;
        for (const side of [-1, 1]) {
          const pier = new THREE.Mesh(new THREE.BoxGeometry(3.2, pierH, 3.2), concreteMat);
          pier.position.set(this.x + side * 9.8, ym - pierH * 0.5 - 1.6, zm);
          pier.castShadow = true;
          pier.receiveShadow = true;
          this.scene.add(pier);
        }
      }

      // Clean Rapier3D drivable box collider for this segment
      this.physics.addStaticBox(
        this.x,
        ym - 0.6,
        zm,
        this.deckWidth * 0.5,
        0.6,
        segLen * 0.52,
        { kind: 'ground', id: `gg_bridge_deck_${i}`, material: 'asphalt' },
        1.05,
        this.worldMask,
        q
      );

      // Guardrail side colliders so vehicles stay on the bridge
      for (const side of [-1, 1]) {
        this.physics.addStaticBox(
          this.x + side * (this.deckWidth * 0.5 + 0.4),
          ym + 0.95,
          zm,
          0.42,
          1.15,
          segLen * 0.52,
          { kind: 'building', id: `gg_rail_${i}_${side}`, material: 'metal' },
          0.6,
          this.worldMask,
          q
        );
      }
    }

    // Smooth concrete abutment aprons at south (Z=-768) and north (Z=-1888) ends
    for (const [az, ay] of [
      [this.zSouthStart + 6, 0],
      [this.zNorthEnd - 8, WORLD.MILITARY_BASE_Y],
    ]) {
      const apron = new THREE.Mesh(new THREE.BoxGeometry(this.deckWidth + 4, 1.2, 20), concreteMat);
      apron.position.set(this.x, ay - 0.6, az);
      apron.receiveShadow = true;
      this.scene.add(apron);
      this.physics.addStaticBox(
        this.x,
        ay - 0.6,
        az,
        this.deckWidth * 0.5 + 2,
        0.6,
        10,
        { kind: 'ground', id: `gg_abutment_${az}`, material: 'concrete' },
        1.05,
        this.worldMask
      );
    }

    // Instanced bridge lamp posts & glowing fixtures
    const postInst = new THREE.InstancedMesh(lampPostGeo, orangeSteelMat, lampPostMatrices.length);
    lampPostMatrices.forEach((m, idx) => postInst.setMatrixAt(idx, m));
    postInst.instanceMatrix.needsUpdate = true;
    this.scene.add(postInst);

    const bulbInst = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), lampBulbMat, lampBulbMatrices.length);
    lampBulbMatrices.forEach((m, idx) => bulbInst.setMatrixAt(idx, m));
    bulbInst.instanceMatrix.needsUpdate = true;
    this.scene.add(bulbInst);

    // 2. Massive Concrete Anchorages at South & North ends of the suspension span
    for (const az of [this.zSouthAnchor, this.zNorthAnchor]) {
      const anch = new THREE.Mesh(new THREE.BoxGeometry(46, 48, 32), concreteMat);
      anch.position.set(this.x, 18, az);
      anch.castShadow = true;
      anch.receiveShadow = true;
      this.scene.add(anch);

      // Decorative Art Deco concrete pylon caps
      for (const side of [-1, 1]) {
        const pylon = new THREE.Mesh(new THREE.BoxGeometry(6.4, 56, 9.5), concreteMat);
        pylon.position.set(this.x + side * 18.4, 24, az);
        pylon.castShadow = true;
        this.scene.add(pylon);
      }
    }

    // 3. Twin Iconic Art Deco Stepped International Orange Towers
    const beaconMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(3.5, 0.25, 0.2) });
    for (const tz of [this.zSouthTower, this.zNorthTower]) {
      // Reinforced concrete caisson foundation pier emerging from strait water
      const caisson = new THREE.Mesh(new THREE.BoxGeometry(52, 22, 20), concreteMat);
      caisson.position.set(this.x, 3, tz);
      caisson.castShadow = true;
      caisson.receiveShadow = true;
      this.scene.add(caisson);

      // Twin stepped Art Deco tower legs (clear of the 28m deck + guardrails)
      const legHalfX = 18.4;
      const tiers = [
        { y0: 10, y1: 52, w: 7.4, d: 10.2 },
        { y0: 52, y1: 96, w: 6.2, d: 8.6 },
        { y0: 96, y1: 138, w: 5.1, d: 7.2 },
        { y0: 138, y1: this.towerTopY, w: 4.1, d: 5.8 },
      ];
      for (const side of [-1, 1]) {
        const lx = this.x + side * legHalfX;
        for (const t of tiers) {
          const h = t.y1 - t.y0;
          const leg = new THREE.Mesh(new THREE.BoxGeometry(t.w, h, t.d), orangeSteelMat);
          leg.position.set(lx, t.y0 + h * 0.5, tz);
          leg.castShadow = true;
          leg.receiveShadow = true;
          this.scene.add(leg);
        }
        // Cable saddle housing at tower peak
        const saddle = new THREE.Mesh(new THREE.BoxGeometry(5.0, 3.8, 7.2), orangeSteelMat);
        saddle.position.set(lx, this.towerTopY + 1.4, tz);
        this.scene.add(saddle);

        // Pulsing red aviation beacon at peak
        const beacon = new THREE.Mesh(new THREE.SphereGeometry(1.15, 10, 10), beaconMat);
        beacon.position.set(lx, this.towerTopY + 4.8, tz);
        this.scene.add(beacon);
        this.beacons.push(beacon);
      }

      // Horizontal Art Deco portal struts connecting the twin legs (above deck height = 44!)
      const strutHeights = [26, 72, 104, 134, 162];
      for (const sy of strutHeights) {
        const strut = new THREE.Mesh(new THREE.BoxGeometry(legHalfX * 2 - 2, 6.0, 4.8), orangeSteelMat);
        strut.position.set(this.x, sy, tz);
        strut.castShadow = true;
        this.scene.add(strut);
      }
    }

    // 4. Sweeping Catenary Main Suspension Cables + Instanced Vertical Suspender Ropes
    const cableXOffset = 18.4;
    const suspMatrices: THREE.Matrix4[] = [];
    const suspGeo = new THREE.CylinderGeometry(0.18, 0.18, 1, 6);

    for (const side of [-1, 1]) {
      const cx = this.x + side * cableXOffset;
      const pts: THREE.Vector3[] = [];
      const steps = 64;
      for (let i = 0; i <= steps; i++) {
        const z = this.zSouthAnchor + (this.zNorthAnchor - this.zSouthAnchor) * (i / steps);
        pts.push(new THREE.Vector3(cx, this.getCableY(z), z));
      }
      const curve = new THREE.CatmullRomCurve3(pts);
      const cableGeo = new THREE.TubeGeometry(curve, 72, 1.0, 8, false);
      const cableMesh = new THREE.Mesh(cableGeo, darkCableMat);
      cableMesh.castShadow = true;
      this.scene.add(cableMesh);

      // Vertical suspender ropes every 18m across the entire 700m suspended span
      for (let z = this.zSouthAnchor - 18; z >= this.zNorthAnchor + 18; z -= 18) {
        if (Math.abs(z - this.zSouthTower) < 10 || Math.abs(z - this.zNorthTower) < 10) continue;
        const topY = this.getCableY(z);
        const botY = this.getDeckY(z);
        const h = Math.max(1, topY - botY);
        dummy.position.set(cx, botY + h * 0.5, z);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, h, 1);
        dummy.updateMatrix();
        suspMatrices.push(dummy.matrix.clone());
      }
    }

    const suspInst = new THREE.InstancedMesh(suspGeo, orangeSteelMat, suspMatrices.length);
    suspMatrices.forEach((m, idx) => suspInst.setMatrixAt(idx, m));
    suspInst.instanceMatrix.needsUpdate = true;
    this.scene.add(suspInst);

    // Outrigger steel floorbeams tying suspender cables cleanly into deck edge
    const beamMatrices: THREE.Matrix4[] = [];
    for (const side of [-1, 1]) {
      for (let z = this.zSouthAnchor - 18; z >= this.zNorthAnchor + 18; z -= 18) {
        if (Math.abs(z - this.zSouthTower) < 10 || Math.abs(z - this.zNorthTower) < 10) continue;
        const botY = this.getDeckY(z);
        dummy.position.set(this.x + side * (this.deckWidth * 0.5 + 2.2), botY - 0.45, z);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        beamMatrices.push(dummy.matrix.clone());
      }
    }
    if (beamMatrices.length > 0) {
      const beamInst = new THREE.InstancedMesh(
        new THREE.BoxGeometry(4.8, 0.65, 0.65),
        orangeSteelMat,
        beamMatrices.length
      );
      beamMatrices.forEach((m, idx) => beamInst.setMatrixAt(idx, m));
      beamInst.instanceMatrix.needsUpdate = true;
      this.scene.add(beamInst);
    }
  }

  public update(dt: number, sky: SkyAtmosphere): void {
    this.elapsed += dt;
    const blink = Math.sin(this.elapsed * 3.1) > 0.15;
    for (const b of this.beacons) {
      b.visible = blink || sky.nightFactor < 0.2;
    }
    const lampBright = 0.25 + sky.nightFactor * 2.4;
    for (const m of this.lampBulbs) {
      m.color.setRGB(lampBright * 1.15, lampBright * 0.9, lampBright * 0.52);
    }
  }
}
