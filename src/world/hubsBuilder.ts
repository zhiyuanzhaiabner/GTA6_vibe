import * as THREE from 'three';
import { COLLISION_GROUPS, makeCollisionGroups, WORLD } from '../core/config';
import { PhysicsWorld } from '../core/physics';
import type { TextureLibrary } from '../core/textures';
import type { GraphicsPreset } from '../core/types';
import type { SkyAtmosphere } from '../graphics/sky';
import type { WeatherSystem } from '../graphics/weather';
import type { DestructibleManager } from './destructibles';
import { MilitaryBaseBuilder } from './militaryBaseBuilder';

function seeded(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/**
 * Builds the three 2x-expanded San Francisco Bay infrastructure hubs
 * with rich procedural PBR textures and clean Rapier3D collision geometry:
 *  1. SFO International Airport (SW Bay Peninsula: X ∈ [-2120, -880], Z ∈ [1020, 2120])
 *  2. San Solis Container Shipping Port (SE Bay Waterfront: X ∈ [460, 1740], Z ∈ [880, 1860])
 *  3. Fort Solis Air Base (Northern Marin Bluffs: X ∈ [-320, 680], Z ∈ [-2680, -1888], Y = 32m)
 *     — delegated cleanly to `MilitaryBaseBuilder` (60+ distinct modeled object types).
 */
export class HubsBuilder {
  private worldMask = makeCollisionGroups(COLLISION_GROUPS.WORLD, 0xffff);
  private rotatingObjects: { obj: THREE.Object3D; speed: number }[] = [];
  private approachStrobes: THREE.Mesh[] = [];
  private terminalGlassMats: THREE.MeshStandardMaterial[] = [];
  private shadowCasters: THREE.Object3D[] = [];
  private detailInstances: { mesh: THREE.InstancedMesh; fullCount: number; lowFraction: number }[] = [];
  private detailGroups: THREE.Group[] = [];
  private elapsed = 0;

  public readonly militaryBase: MilitaryBaseBuilder;

  public readonly hubSummary = {
    airportRunways: 2,
    airportHangars: 4,
    airportGates: 0,
    portCranesAdded: 7,
    portPiers: 2,
    portBoatRamps: 2,
    portShips: 2,
    militaryHangars: 4,
    militaryBunkers: 4,
    militaryWatchtowers: 6,
    militaryRadars: 4,
    militaryTankBays: 4,
    militaryGates: 3,
    militaryDistinctTypes: 0,
    militaryTotalObjects: 0,
  };

  constructor(
    private scene: THREE.Scene,
    private physics: PhysicsWorld,
    private textures: TextureLibrary,
    private weather: WeatherSystem,
    private destructibles: DestructibleManager
  ) {
    this.militaryBase = new MilitaryBaseBuilder(this.scene, this.physics, this.textures, this.destructibles);
    const milStats = this.militaryBase.getStats();
    this.hubSummary.militaryDistinctTypes = milStats.distinctObjectTypes;
    this.hubSummary.militaryTotalObjects = milStats.totalObjects;
  }

  public build(): void {
    this.buildConnectorRoads();
    this.buildAirport();
    this.buildExpandedPort();
  }

  private markShadow(obj: THREE.Object3D, cast = true, receive = true): void {
    obj.castShadow = cast;
    obj.receiveShadow = receive;
    if (cast) this.shadowCasters.push(obj);
  }

  private makeWetRoad(repeatX: number, repeatY: number): THREE.MeshPhysicalMaterial {
    const map = this.textures.road.map.clone();
    map.repeat.set(repeatX, repeatY);
    map.needsUpdate = true;
    const mat = new THREE.MeshPhysicalMaterial({
      map,
      roughnessMap: this.textures.road.puddleRoughness,
      bumpMap: this.textures.road.bumpMap,
      bumpScale: 0.035,
      metalness: 0.06,
      roughness: 0.94,
      clearcoat: 0.0,
      clearcoatRoughness: 0.45,
      envMapIntensity: 0.6,
    });
    this.weather.wetMaterials.push(mat);
    return mat;
  }

  private makeConcreteMat(color = 0x868a8e): THREE.MeshStandardMaterial {
    return new THREE.MeshStandardMaterial({
      color,
      map: this.textures.concreteMap,
      bumpMap: this.textures.concreteBump,
      bumpScale: 0.08,
      roughnessMap: this.textures.concreteRoughness,
      roughness: 0.9,
    });
  }

  private addCausewaySegment(
    cx: number,
    cz: number,
    widthX: number,
    depthZ: number,
    roadWidth: number,
    orientedEW: boolean,
    id: string,
    concreteMat: THREE.MeshStandardMaterial
  ): void {
    const deck = new THREE.Mesh(new THREE.BoxGeometry(widthX, 3.2, depthZ), concreteMat);
    deck.position.set(cx, -1.6, cz);
    deck.receiveShadow = true;
    this.scene.add(deck);
    this.physics.addStaticBox(
      cx,
      -1.6,
      cz,
      widthX * 0.5,
      1.6,
      depthZ * 0.5,
      { kind: 'ground', id, material: 'asphalt' },
      1.05,
      this.worldMask
    );

    const len = orientedEW ? widthX : depthZ;
    const repeats = Math.max(2, Math.round(len / 28));
    const roadMesh = new THREE.Mesh(new THREE.PlaneGeometry(roadWidth, len), this.makeWetRoad(1, repeats));
    if (orientedEW) {
      roadMesh.rotation.set(-Math.PI / 2, 0, Math.PI / 2);
      roadMesh.position.set(cx, 0.035, cz);
    } else {
      roadMesh.rotation.x = -Math.PI / 2;
      roadMesh.position.set(cx, 0.032, cz);
    }
    roadMesh.receiveShadow = true;
    this.scene.add(roadMesh);

    // Low concrete parapet curb shoulders along outer edges
    const railH = 0.65;
    const railT = 0.55;
    for (const side of [-1, 1]) {
      const railGeo = orientedEW
        ? new THREE.BoxGeometry(len, railH, railT)
        : new THREE.BoxGeometry(railT, railH, len);
      const rail = new THREE.Mesh(railGeo, concreteMat);
      if (orientedEW) {
        rail.position.set(cx, railH * 0.5, cz + side * (depthZ * 0.5 - railT * 0.5));
      } else {
        rail.position.set(cx + side * (widthX * 0.5 - railT * 0.5), railH * 0.5, cz);
      }
      this.scene.add(rail);
    }
  }

  /**
   * Connects the 2x SF perimeter boulevards (±768) cleanly to SFO International Airport (SW)
   * and San Solis Container Shipping Port (SE).
   * (Fort Solis Air Base connects directly to the North end of the Golden Gate Bridge at X=0, Z=-1888!)
   */
  private buildConnectorRoads(): void {
    const concreteMat = this.makeConcreteMat(0x7a7e84);

    // 1A. SFO Main Terminal Freeway Causeway: south from X=-632 (Z=768 -> 1142) to elbow (-632, 1160), then west to X=-884
    this.addCausewaySegment(-632, 955, 36, 374, 24, false, 'sfo_causeway_main_ns', concreteMat);
    this.addCausewaySegment(-767, 1160, 234, 36, 24, true, 'sfo_causeway_main_ew', concreteMat);
    // Corner elbow apron patch so transition at (-632, 1160) is seamless with zero bisecting curb
    const mainElbow = new THREE.Mesh(new THREE.BoxGeometry(36, 3.2, 36), concreteMat);
    mainElbow.position.set(-632, -1.6, 1160);
    this.scene.add(mainElbow);
    const mainElbowRoad = new THREE.Mesh(new THREE.PlaneGeometry(36, 36), this.makeWetRoad(1, 1));
    mainElbowRoad.rotation.x = -Math.PI / 2;
    mainElbowRoad.position.set(-632, 0.036, 1160);
    mainElbowRoad.receiveShadow = true;
    this.scene.add(mainElbowRoad);
    this.physics.addStaticBox(-632, -1.6, 1160, 18, 1.6, 18, { kind: 'ground', id: 'sfo_elbow_main', material: 'asphalt' }, 1.05, this.worldMask);

    // 1B. SFO North Cargo Ramp Connector: south from X=-768 (Z=768 -> 1044) to elbow (-768, 1060), then west to X=-884
    this.addCausewaySegment(-768, 906, 32, 276, 20, false, 'sfo_causeway_north_ns', concreteMat);
    this.addCausewaySegment(-834, 1060, 100, 32, 20, true, 'sfo_causeway_north_ew', concreteMat);
    const northElbow = new THREE.Mesh(new THREE.BoxGeometry(32, 3.2, 32), concreteMat);
    northElbow.position.set(-768, -1.6, 1060);
    this.scene.add(northElbow);
    const northElbowRoad = new THREE.Mesh(new THREE.PlaneGeometry(32, 32), this.makeWetRoad(1, 1));
    northElbowRoad.rotation.x = -Math.PI / 2;
    northElbowRoad.position.set(-768, 0.036, 1060);
    northElbowRoad.receiveShadow = true;
    this.scene.add(northElbowRoad);
    this.physics.addStaticBox(-768, -1.6, 1060, 16, 1.6, 16, { kind: 'ground', id: 'sfo_elbow_north', material: 'asphalt' }, 1.05, this.worldMask);

    // 2. SE Container Port Connector Boulevards extending straight south from X=512, 640 & 768 (Z=768 -> 896)
    for (const rx of [512, 640, 768]) {
      this.addCausewaySegment(rx, 832, 30, 132, 20, false, `port_conn_${rx}`, concreteMat);
    }
  }

  /**
   * 1. SFO International Airport (WORLD.AIRPORT_MIN_X..MAX_X, MIN_Z..MAX_Z -> [-2120, -880] × [1020, 2120])
   */
  private buildAirport(): void {
    const minX = WORLD.AIRPORT_MIN_X; // -2120
    const maxX = WORLD.AIRPORT_MAX_X; // -880
    const minZ = WORLD.AIRPORT_MIN_Z; // 1020
    const maxZ = WORLD.AIRPORT_MAX_Z; // 2120
    const w = maxX - minX; // 1240
    const d = maxZ - minZ; // 1100
    const cx = (minX + maxX) * 0.5; // -1500
    const cz = (minZ + maxZ) * 0.5; // 1570

    const tarmacMap = this.textures.concreteMap.clone();
    tarmacMap.repeat.set(52, 46);
    tarmacMap.needsUpdate = true;
    const tarmacMat = new THREE.MeshPhysicalMaterial({
      color: 0x3b4048,
      map: tarmacMap,
      roughnessMap: this.textures.road.puddleRoughness,
      roughness: 0.9,
      metalness: 0.05,
      clearcoat: 0.0,
      clearcoatRoughness: 0.4,
    });
    this.weather.wetMaterials.push(tarmacMat);

    const seawallMat = this.makeConcreteMat(0x70767e);
    const deck = new THREE.Mesh(new THREE.BoxGeometry(w, 3.8, d), [
      seawallMat,
      seawallMat,
      tarmacMat,
      seawallMat,
      seawallMat,
      seawallMat,
    ]);
    deck.position.set(cx, -1.9, cz);
    deck.receiveShadow = true;
    this.scene.add(deck);
    this.physics.addStaticBox(
      cx,
      -1.9,
      cz,
      w * 0.5,
      1.9,
      d * 0.5,
      { kind: 'ground', id: 'sfo_tarmac', material: 'asphalt' },
      1.05,
      this.worldMask
    );

    // Coastal turf grass medians separating runways & taxiways
    const grassMat = new THREE.MeshStandardMaterial({
      map: this.textures.grass.map,
      bumpMap: this.textures.grass.bumpMap,
      bumpScale: 0.06,
      roughness: 0.94,
    });
    for (const [gx, gz, gw, gd] of [
      [-1500, 1620, 1080, 44],
      [-1500, 1850, 1040, 42],
      [-1500, 2070, 1120, 54],
    ]) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(gw, gd), grassMat);
      m.rotation.x = -Math.PI / 2;
      m.position.set(gx, 0.02, gz);
      m.receiveShadow = true;
      this.scene.add(m);
    }

    // Parallel Taxiway Alpha linking hangars & terminal apron to both runways
    const taxiMat = new THREE.MeshStandardMaterial({ color: 0x333840, roughness: 0.92 });
    const mainTaxi = new THREE.Mesh(new THREE.PlaneGeometry(1100, 30), taxiMat);
    mainTaxi.rotation.x = -Math.PI / 2;
    mainTaxi.position.set(-1510, 0.028, 1525);
    mainTaxi.receiveShadow = true;
    this.scene.add(mainTaxi);

    // Yellow taxiway centerline stripe
    const stripeMat = new THREE.MeshBasicMaterial({ color: 0xfacc15 });
    const taxiLine = new THREE.Mesh(new THREE.PlaneGeometry(1080, 0.9), stripeMat);
    taxiLine.rotation.x = -Math.PI / 2;
    taxiLine.position.set(-1510, 0.036, 1525);
    this.scene.add(taxiLine);

    // Cross-connector taxiways linking taxiway to runway 28L & 28R
    for (const tx of [-2020, -1720, -1380, -1040]) {
      const conn = new THREE.Mesh(new THREE.PlaneGeometry(28, 440), taxiMat);
      conn.rotation.x = -Math.PI / 2;
      conn.position.set(tx, 0.026, 1745);
      conn.receiveShadow = true;
      this.scene.add(conn);
    }

    // Two long 1100m parallel international runways
    const edgeLightMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.4, 2.2, 1.5) });
    const strobeMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(3.2, 3.4, 4.0) });
    const lightGeo = new THREE.BoxGeometry(0.55, 0.55, 0.55);

    const addRunway = (x0: number, x1: number, z: number, rw: number, lA: string, lB: string) => {
      const len = x1 - x0;
      const rcx = (x0 + x1) * 0.5;
      const tex = this.textures.makeRunwayTexture(lA, lB, false);
      const rMat = new THREE.MeshPhysicalMaterial({
        map: tex,
        roughnessMap: this.textures.road.puddleRoughness,
        roughness: 0.92,
        metalness: 0.04,
      });
      this.weather.wetMaterials.push(rMat);
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(len, rw), rMat);
      mesh.rotation.x = -Math.PI / 2;
      mesh.position.set(rcx, 0.038, z);
      mesh.receiveShadow = true;
      this.scene.add(mesh);

      // Instanced emissive runway edge lights
      const countPerSide = 36;
      const inst = new THREE.InstancedMesh(lightGeo, edgeLightMat, countPerSide * 2);
      const dObj = new THREE.Object3D();
      let idx = 0;
      for (let i = 0; i < countPerSide; i++) {
        const lx = x0 + 18 + (len - 36) * (i / (countPerSide - 1));
        for (const side of [-1, 1]) {
          dObj.position.set(lx, 0.3, z + side * (rw * 0.5 + 1.4));
          dObj.updateMatrix();
          inst.setMatrixAt(idx++, dObj.matrix);
        }
      }
      inst.instanceMatrix.needsUpdate = true;
      this.scene.add(inst);

      // Sequenced approach strobes off the west threshold
      for (let k = 0; k < 6; k++) {
        const s = new THREE.Mesh(new THREE.SphereGeometry(0.65, 8, 8), strobeMat);
        s.position.set(x0 - 20 - k * 24, 0.85, z);
        this.scene.add(s);
        this.approachStrobes.push(s);
      }
    };

    addRunway(-2070, -970, 1736, 52, '28L', '10R');
    addRunway(-2070, -970, 1964, 52, '28R', '10L');

    // Grand SFO Glass Terminal Building + 6 Jet Bridges
    const termGlass = new THREE.MeshStandardMaterial({
      map: this.textures.facades[0].map,
      emissiveMap: this.textures.facades[0].emissiveMap,
      emissive: new THREE.Color(0xffffff),
      emissiveIntensity: 0.2,
      metalness: 0.72,
      roughness: 0.16,
    });
    this.terminalGlassMats.push(termGlass);
    const termWall = this.makeConcreteMat(0xd4d8de);

    const tx = -1320;
    const tz = 1230;
    const termMain = new THREE.Mesh(new THREE.BoxGeometry(320, 22, 64), termGlass);
    termMain.position.set(tx, 11, tz);
    this.markShadow(termMain);
    this.scene.add(termMain);
    this.physics.addStaticBox(
      tx,
      11,
      tz,
      160,
      11,
      32,
      { kind: 'building', id: 'sfo_terminal', material: 'concrete' },
      0.7,
      this.worldMask
    );

    const termRoof = new THREE.Mesh(new THREE.BoxGeometry(338, 2.4, 78), termWall);
    termRoof.position.set(tx, 23.2, tz);
    this.markShadow(termRoof);
    this.scene.add(termRoof);

    const signTex = this.textures.makeBannerTexture('SAN SOLIS INTL · SFO', '#0f172a', '#f8fafc', '#38bdf8');
    const signMesh = new THREE.Mesh(new THREE.BoxGeometry(74, 7.2, 0.8), new THREE.MeshStandardMaterial({ map: signTex }));
    signMesh.position.set(tx, 26.8, tz - 38.2);
    this.scene.add(signMesh);

    // 6 Jet Bridges extending toward the apron
    for (let i = 0; i < 6; i++) {
      const jx = tx - 120 + i * 48;
      const jb = new THREE.Mesh(new THREE.BoxGeometry(5.6, 4.4, 42), termWall);
      jb.position.set(jx, 7.2, tz + 50);
      this.markShadow(jb);
      this.scene.add(jb);
    }

    // Tall Glass ATC Control Tower with Rotating Radar
    const atcX = -1030;
    const atcZ = 1240;
    const atcShaft = new THREE.Mesh(new THREE.CylinderGeometry(6.4, 9.2, 64, 12), termWall);
    atcShaft.position.set(atcX, 32, atcZ);
    this.markShadow(atcShaft);
    this.scene.add(atcShaft);
    const atcCab = new THREE.Mesh(new THREE.CylinderGeometry(12.6, 9.0, 10.5, 12), termGlass);
    atcCab.position.set(atcX, 68.5, atcZ);
    this.markShadow(atcCab);
    this.scene.add(atcCab);
    const atcCap = new THREE.Mesh(new THREE.CylinderGeometry(13.6, 13.6, 1.8, 12), termWall);
    atcCap.position.set(atcX, 74.4, atcZ);
    this.scene.add(atcCap);
    const radar = new THREE.Mesh(new THREE.BoxGeometry(11.4, 2.0, 0.7), new THREE.MeshStandardMaterial({ color: 0xf8fafc, metalness: 0.6 }));
    radar.position.set(atcX, 77.6, atcZ);
    this.scene.add(radar);
    this.rotatingObjects.push({ obj: radar, speed: 1.5 });
    this.physics.addStaticBox(
      atcX,
      36,
      atcZ,
      9.2,
      36,
      9.2,
      { kind: 'building', id: 'sfo_atc_tower', material: 'concrete' },
      0.7,
      this.worldMask
    );

    // 4 Spacious Open Drive-Through Aircraft Hangars (open on +Z side toward runways)
    const hangarWall = new THREE.MeshStandardMaterial({
      color: 0x9aa4b0,
      map: this.textures.corrugatedMetal.map,
      bumpMap: this.textures.corrugatedMetal.bumpMap,
      bumpScale: 0.1,
      roughnessMap: this.textures.corrugatedMetal.roughnessMap,
      metalness: 0.5,
      roughness: 0.52,
    });
    for (let i = 0; i < 4; i++) {
      const hx = -1965 + i * 116;
      const hz = 1315;
      this.buildOpenHangar(hx, 0, hz, 74, 24, 60, hangarWall, `sfo_hangar_${i}`);
    }

    // Apron floodlight masts (grouped as toggleable secondary detail on Low preset)
    const sfoDetail = new THREE.Group();
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.7, roughness: 0.4 });
    const bulbMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.9, 1.85, 1.65) });
    for (let i = 0; i < 7; i++) {
      const px = -1920 + i * 150;
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.38, 22, 6), poleMat);
      pole.position.set(px, 11, 1465);
      sfoDetail.add(pole);
      const lamp = new THREE.Mesh(new THREE.BoxGeometry(5.2, 0.7, 1.0), bulbMat);
      lamp.position.set(px, 22.3, 1465);
      sfoDetail.add(lamp);
    }
    this.scene.add(sfoDetail);
    this.detailGroups.push(sfoDetail);

    // Breakable Airport Perimeter Security Gates on both causeway entrances
    this.destructibles.addBreakableGate(-902, 0, 1160, Math.PI / 2, 18, 'airport');
    this.destructibles.addBreakableGate(-902, 0, 1060, Math.PI / 2, 16, 'airport');
    this.hubSummary.airportGates = 2;
  }

  private buildOpenHangar(
    cx: number,
    baseY: number,
    cz: number,
    w: number,
    h: number,
    d: number,
    mat: THREE.Material,
    idPrefix: string
  ): void {
    const t = 1.8;
    const wL = new THREE.Mesh(new THREE.BoxGeometry(t, h, d), mat);
    wL.position.set(cx - w * 0.5 + t * 0.5, baseY + h * 0.5, cz);
    this.markShadow(wL);
    this.scene.add(wL);
    this.physics.addStaticBox(
      cx - w * 0.5 + t * 0.5,
      baseY + h * 0.5,
      cz,
      t * 0.5,
      h * 0.5,
      d * 0.5,
      { kind: 'building', id: `${idPrefix}_l`, material: 'metal' },
      0.7,
      this.worldMask
    );

    const wR = new THREE.Mesh(new THREE.BoxGeometry(t, h, d), mat);
    wR.position.set(cx + w * 0.5 - t * 0.5, baseY + h * 0.5, cz);
    this.markShadow(wR);
    this.scene.add(wR);
    this.physics.addStaticBox(
      cx + w * 0.5 - t * 0.5,
      baseY + h * 0.5,
      cz,
      t * 0.5,
      h * 0.5,
      d * 0.5,
      { kind: 'building', id: `${idPrefix}_r`, material: 'metal' },
      0.7,
      this.worldMask
    );

    const wB = new THREE.Mesh(new THREE.BoxGeometry(w, h, t), mat);
    wB.position.set(cx, baseY + h * 0.5, cz - d * 0.5 + t * 0.5);
    this.markShadow(wB);
    this.scene.add(wB);
    this.physics.addStaticBox(
      cx,
      baseY + h * 0.5,
      cz - d * 0.5 + t * 0.5,
      w * 0.5,
      h * 0.5,
      t * 0.5,
      { kind: 'building', id: `${idPrefix}_b`, material: 'metal' },
      0.7,
      this.worldMask
    );

    const roof = new THREE.Mesh(new THREE.BoxGeometry(w + 1.8, 1.8, d + 1.8), mat);
    roof.position.set(cx, baseY + h + 0.9, cz);
    this.markShadow(roof);
    this.scene.add(roof);
    this.physics.addStaticBox(
      cx,
      baseY + h + 0.9,
      cz,
      w * 0.5,
      0.9,
      d * 0.5,
      { kind: 'building', id: `${idPrefix}_roof`, material: 'metal' },
      0.7,
      this.worldMask
    );
  }

  /**
   * 2. San Solis Container Shipping Port (WORLD.PORT_MIN_X..MAX_X, MIN_Z..MAX_Z -> [460, 1740] × [880, 1860])
   */
  private buildExpandedPort(): void {
    const minX = WORLD.PORT_MIN_X; // 460
    const maxX = WORLD.PORT_MAX_X; // 1740
    const minZ = WORLD.PORT_MIN_Z; // 880
    const quayZ = 1330;
    const w = maxX - minX; // 1280
    const d = quayZ - minZ; // 450
    const cx = (minX + maxX) * 0.5; // 1100
    const cz = (minZ + quayZ) * 0.5; // 1105

    const concreteMat = this.makeConcreteMat(0x7c828a);
    const apron = new THREE.Mesh(new THREE.BoxGeometry(w, 3.8, d), concreteMat);
    apron.position.set(cx, -1.9, cz);
    apron.receiveShadow = true;
    this.scene.add(apron);
    this.physics.addStaticBox(
      cx,
      -1.9,
      cz,
      w * 0.5,
      1.9,
      d * 0.5,
      { kind: 'ground', id: 'port_apron', material: 'concrete' },
      1.0,
      this.worldMask
    );

    // Two long cargo ship finger piers jutting south into the bay (Z = 1330 -> 1840)
    for (const [px, id] of [
      [840, 'port_pier_west'],
      [1360, 'port_pier_east'],
    ] as [number, string][]) {
      const pier = new THREE.Mesh(new THREE.BoxGeometry(88, 3.8, 510), concreteMat);
      pier.position.set(px, -1.9, quayZ + 255);
      this.markShadow(pier);
      this.scene.add(pier);
      this.physics.addStaticBox(
        px,
        -1.9,
        quayZ + 255,
        44,
        1.9,
        255,
        { kind: 'ground', id, material: 'concrete' },
        1.0,
        this.worldMask
      );
    }

    // Two sloped Boat Launch Ramps dipping smoothly below OCEAN_LEVEL (-1.3m)
    for (const [rx, id] of [
      [620, 'port_ramp_west'],
      [1580, 'port_ramp_east'],
    ] as [number, string][]) {
      const rampGeo = new THREE.BoxGeometry(28, 0.9, 38);
      const ramp = new THREE.Mesh(rampGeo, concreteMat);
      ramp.position.set(rx, -1.6, quayZ + 18);
      ramp.rotation.x = 0.14;
      ramp.receiveShadow = true;
      this.scene.add(ramp);
      const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), 0.14);
      this.physics.addStaticBox(
        rx,
        -1.6,
        quayZ + 18,
        14,
        0.45,
        19,
        { kind: 'ground', id, material: 'concrete' },
        1.0,
        this.worldMask,
        q
      );
    }

    // Transit Warehouse Shed (open-ended steel logistics hall)
    const shedMat = new THREE.MeshStandardMaterial({
      color: 0x6b7280,
      map: this.textures.corrugatedMetal.map,
      bumpMap: this.textures.corrugatedMetal.bumpMap,
      bumpScale: 0.1,
      roughness: 0.6,
      metalness: 0.45,
    });
    this.buildOpenHangar(1100, 0, 965, 130, 14, 48, shedMat, 'port_transit_shed');

    // 7 Towering Ship-to-Shore Gantry Cranes
    const craneMat = new THREE.MeshStandardMaterial({ color: 0xea580c, metalness: 0.45, roughness: 0.42 });
    const craneBlueMat = new THREE.MeshStandardMaterial({ color: 0x0284c7, metalness: 0.45, roughness: 0.42 });
    const cranePositions: [number, number, boolean][] = [
      [864, 1430, true],
      [864, 1590, false],
      [864, 1745, true],
      [1384, 1430, false],
      [1384, 1590, true],
      [1384, 1745, false],
      [1100, 1302, true],
    ];
    for (const [gx, gz, isOrange] of cranePositions) {
      const m = isOrange ? craneMat : craneBlueMat;
      const g = new THREE.Group();
      for (const lx of [-8, 8]) {
        for (const lz of [-8, 8]) {
          const leg = new THREE.Mesh(new THREE.BoxGeometry(1.8, 42, 1.8), m);
          leg.position.set(lx, 21, lz);
          this.markShadow(leg);
          g.add(leg);
        }
      }
      const boom = new THREE.Mesh(new THREE.BoxGeometry(62, 2.8, 7.2), m);
      boom.position.set(18, 42, 0);
      this.markShadow(boom);
      g.add(boom);
      const cab = new THREE.Mesh(new THREE.BoxGeometry(4.2, 3.6, 4.2), this.makeConcreteMat(0xf8fafc));
      cab.position.set(24, 38.5, 0);
      g.add(cab);
      g.position.set(gx, 0, gz);
      this.scene.add(g);
    }

    // Instanced Multi-Color Corrugated Steel Shipping Containers
    const contMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: this.textures.containerMap,
      bumpMap: this.textures.containerBump,
      bumpScale: 0.12,
      roughnessMap: this.textures.containerRoughness,
      metalness: 0.48,
      roughness: 0.65,
    });
    const contGeo = new THREE.BoxGeometry(12, 3.0, 2.8);
    const contColors = [0xc81e1e, 0x1d4ed8, 0x047857, 0xd97706, 0x475569, 0x0f766e];
    const rand = seeded(8080);
    const mats: THREE.Matrix4[] = [];
    const cols: THREE.Color[] = [];
    const dummy = new THREE.Object3D();

    for (let row = 0; row < 5; row++) {
      for (let col = 0; col < 18; col++) {
        const stacks = 1 + Math.floor(rand() * 3);
        const bx = 560 + col * 62 + (rand() - 0.5) * 6;
        const bz = 1040 + row * 48;
        for (let s = 0; s < stacks; s++) {
          dummy.position.set(bx, 1.5 + s * 3.05, bz);
          dummy.rotation.set(0, (rand() - 0.5) * 0.05, 0);
          dummy.updateMatrix();
          mats.push(dummy.matrix.clone());
          cols.push(new THREE.Color(contColors[Math.floor(rand() * contColors.length)]));
        }
        this.physics.addStaticBox(
          bx,
          stacks * 1.5,
          bz,
          6.0,
          stacks * 1.5,
          1.4,
          { kind: 'building', id: `cont_${row}_${col}`, material: 'metal' },
          0.8,
          this.worldMask
        );
      }
    }

    const contInst = new THREE.InstancedMesh(contGeo, contMat, mats.length);
    mats.forEach((m, i) => {
      contInst.setMatrixAt(i, m);
      contInst.setColorAt(i, cols[i]);
    });
    contInst.instanceMatrix.needsUpdate = true;
    if (contInst.instanceColor) contInst.instanceColor.needsUpdate = true;
    this.markShadow(contInst);
    this.scene.add(contInst);
    this.detailInstances.push({ mesh: contInst, fullCount: mats.length, lowFraction: 0.65 });

    // Two Docked Container Cargo Ships alongside East & West Piers
    const buildCargoShip = (shipX: number, shipZ: number, hullHex: number) => {
      const hull = new THREE.Mesh(
        new THREE.BoxGeometry(36, 15, 220),
        new THREE.MeshStandardMaterial({ color: hullHex, roughness: 0.72, metalness: 0.3 })
      );
      hull.position.set(shipX, 4.5, shipZ);
      this.markShadow(hull);
      this.scene.add(hull);
      const bridge = new THREE.Mesh(new THREE.BoxGeometry(30, 28, 26), this.makeConcreteMat(0xe2e8f0));
      bridge.position.set(shipX, 23, shipZ - 76);
      this.markShadow(bridge);
      this.scene.add(bridge);
      const deckStack = new THREE.Mesh(
        new THREE.BoxGeometry(28, 12, 130),
        new THREE.MeshStandardMaterial({ color: 0x1d4ed8, map: this.textures.containerMap, roughness: 0.62 })
      );
      deckStack.position.set(shipX, 18, shipZ + 22);
      this.scene.add(deckStack);
    };
    buildCargoShip(1450, 1590, 0x7f1d1d);
    buildCargoShip(930, 1650, 0x1e3a5f);
  }

  public setGraphicsPreset(preset: GraphicsPreset): void {
    this.militaryBase.setGraphicsPreset(preset);
    const enableShadows = preset !== 'low';
    for (const obj of this.shadowCasters) {
      obj.castShadow = enableShadows;
    }
    const isLow = preset === 'low';
    for (const di of this.detailInstances) {
      di.mesh.count = isLow ? Math.max(1, Math.floor(di.fullCount * di.lowFraction)) : di.fullCount;
    }
    for (const grp of this.detailGroups) {
      grp.visible = !isLow;
    }
  }

  public update(dt: number, skyOrNightFactor: SkyAtmosphere | number): void {
    const nightFactor = typeof skyOrNightFactor === 'number' ? skyOrNightFactor : skyOrNightFactor.nightFactor;
    this.elapsed += dt;

    for (const r of this.rotatingObjects) {
      r.obj.rotation.y += dt * r.speed;
    }

    // Sequenced airport approach rabbit strobes
    const activeIdx = Math.floor(this.elapsed * 9) % Math.max(1, this.approachStrobes.length);
    this.approachStrobes.forEach((m, i) => {
      m.visible = i === activeIdx || i === (activeIdx + 6) % this.approachStrobes.length;
    });

    for (const m of this.terminalGlassMats) {
      m.emissiveIntensity = 0.25 + nightFactor * 1.25;
    }

    this.militaryBase.update(dt, nightFactor);
  }
}
