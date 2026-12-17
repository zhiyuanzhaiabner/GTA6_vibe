import * as THREE from 'three';
import { COLLISION_GROUPS, makeCollisionGroups, WORLD } from '../core/config';
import { PhysicsWorld } from '../core/physics';
import type { TextureLibrary } from '../core/textures';
import type { SkyAtmosphere } from '../graphics/sky';
import type { WeatherSystem } from '../graphics/weather';
import type { DestructibleManager } from './destructibles';

function seeded(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/**
 * Builds the three spacious 4-5x expanded San Francisco Bay infrastructure hubs
 * with rich procedural PBR textures and clean Rapier3D collision geometry:
 *  1. SFO International Airport (SW Bay Peninsula: X ∈ [-1060, -450], Z ∈ [540, 1080])
 *  2. Container Shipping Port (SE Bay Waterfront: X ∈ [240, 880], Z ∈ [440, 940])
 *  3. Fort Solis Military Base (Northern Marin Bluffs at Golden Gate North End: X ∈ [-220, 340], Z ∈ [-1340, -944], Y = 28m)
 */
export class HubsBuilder {
  private worldMask = makeCollisionGroups(COLLISION_GROUPS.WORLD, 0xffff);
  private rotatingObjects: { obj: THREE.Object3D; speed: number }[] = [];
  private approachStrobes: THREE.Mesh[] = [];
  private watchtowerCones: THREE.Mesh[] = [];
  private terminalGlassMats: THREE.MeshStandardMaterial[] = [];
  private elapsed = 0;

  public readonly hubSummary = {
    airportRunways: 2,
    airportHangars: 3,
    airportGates: 0,
    portCranesAdded: 5,
    portPiers: 2,
    portBoatRamps: 2,
    militaryHangars: 4,
    militaryBunkers: 3,
    militaryWatchtowers: 6,
    militaryRadars: 3,
    militaryTankBays: 4,
    militaryGates: 0,
  };

  constructor(
    private scene: THREE.Scene,
    private physics: PhysicsWorld,
    private textures: TextureLibrary,
    private weather: WeatherSystem,
    private destructibles: DestructibleManager
  ) {}

  public build(): void {
    this.buildConnectorRoads();
    this.buildAirport();
    this.buildExpandedPort();
    this.buildMilitaryBase();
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

  /**
   * Connects the expanded SF road grid to SFO Airport (SW) and Container Shipping Port (SE).
   * (Fort Solis Military Base connects directly to the North end of the Golden Gate Bridge at X=0, Z=-944!)
   */
  private buildConnectorRoads(): void {
    const concreteMat = this.makeConcreteMat(0x7a7e84);

    // 1. SFO Airport Freeway Causeway: shoots south from X=-288 (Z=384 -> 580) then west across bay to X=-480
    const southDeck = new THREE.Mesh(new THREE.BoxGeometry(28, 3.2, 206), concreteMat);
    southDeck.position.set(-288, -1.6, 487);
    southDeck.receiveShadow = true;
    this.scene.add(southDeck);
    this.physics.addStaticBox(-288, -1.6, 487, 14, 1.6, 103, { kind: 'ground', id: 'sfo_causeway_ns', material: 'asphalt' }, 1.05, this.worldMask);

    const southRoad = new THREE.Mesh(new THREE.PlaneGeometry(18, 206), this.makeWetRoad(1, 10));
    southRoad.rotation.x = -Math.PI / 2;
    southRoad.position.set(-288, 0.03, 487);
    southRoad.receiveShadow = true;
    this.scene.add(southRoad);

    const westDeck = new THREE.Mesh(new THREE.BoxGeometry(210, 3.2, 28), concreteMat);
    westDeck.position.set(-385, -1.6, 580);
    westDeck.receiveShadow = true;
    this.scene.add(westDeck);
    this.physics.addStaticBox(-385, -1.6, 580, 105, 1.6, 14, { kind: 'ground', id: 'sfo_causeway_ew', material: 'asphalt' }, 1.05, this.worldMask);

    const westRoad = new THREE.Mesh(new THREE.PlaneGeometry(18, 210), this.makeWetRoad(1, 10));
    westRoad.rotation.set(-Math.PI / 2, 0, Math.PI / 2);
    westRoad.position.set(-385, 0.035, 580);
    westRoad.receiveShadow = true;
    this.scene.add(westRoad);

    // 2. SE Port Connector Boulevards extending south from X=288 and X=384 into the port apron (Z=384..450)
    for (const rx of [288, 384]) {
      const pDeck = new THREE.Mesh(new THREE.BoxGeometry(26, 3.2, 74), concreteMat);
      pDeck.position.set(rx, -1.6, 420);
      this.scene.add(pDeck);
      this.physics.addStaticBox(rx, -1.6, 420, 13, 1.6, 37, { kind: 'ground', id: `port_conn_${rx}`, material: 'asphalt' }, 1.05, this.worldMask);

      const pRoad = new THREE.Mesh(new THREE.PlaneGeometry(18, 74), this.makeWetRoad(1, 4));
      pRoad.rotation.x = -Math.PI / 2;
      pRoad.position.set(rx, 0.03, 420);
      pRoad.receiveShadow = true;
      this.scene.add(pRoad);
    }
  }

  /**
   * 1. SFO International Airport (X ∈ [-1060, -450], Z ∈ [540, 1080])
   */
  private buildAirport(): void {
    const minX = WORLD.AIRPORT_MIN_X;
    const maxX = WORLD.AIRPORT_MAX_X;
    const minZ = WORLD.AIRPORT_MIN_Z;
    const maxZ = WORLD.AIRPORT_MAX_Z;
    const w = maxX - minX; // 610
    const d = maxZ - minZ; // 540
    const cx = (minX + maxX) * 0.5;
    const cz = (minZ + maxZ) * 0.5;

    const tarmacMap = this.textures.concreteMap.clone();
    tarmacMap.repeat.set(28, 24);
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
    this.physics.addStaticBox(cx, -1.9, cz, w * 0.5, 1.9, d * 0.5, { kind: 'ground', id: 'sfo_tarmac', material: 'asphalt' }, 1.05, this.worldMask);

    // Coastal turf grass medians separating runways & taxiways
    const grassMat = new THREE.MeshStandardMaterial({
      map: this.textures.grass.map,
      bumpMap: this.textures.grass.bumpMap,
      bumpScale: 0.06,
      roughness: 0.94,
    });
    for (const [gx, gz, gw, gd] of [
      [-755, 810, 520, 22],
      [-755, 920, 490, 20],
      [-755, 1045, 550, 28],
    ]) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(gw, gd), grassMat);
      m.rotation.x = -Math.PI / 2;
      m.position.set(gx, 0.02, gz);
      m.receiveShadow = true;
      this.scene.add(m);
    }

    // Two long 540m parallel runways
    const edgeLightMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.4, 2.2, 1.5) });
    const strobeMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(3.2, 3.4, 4.0) });
    const lightGeo = new THREE.BoxGeometry(0.45, 0.45, 0.45);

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
      mesh.position.set(rcx, 0.035, z);
      mesh.receiveShadow = true;
      this.scene.add(mesh);

      // Instanced emissive runway edge lights
      const countPerSide = 22;
      const inst = new THREE.InstancedMesh(lightGeo, edgeLightMat, countPerSide * 2);
      const dObj = new THREE.Object3D();
      let idx = 0;
      for (let i = 0; i < countPerSide; i++) {
        const lx = x0 + 14 + (len - 28) * (i / (countPerSide - 1));
        for (const side of [-1, 1]) {
          dObj.position.set(lx, 0.25, z + side * (rw * 0.5 + 1.1));
          dObj.updateMatrix();
          inst.setMatrixAt(idx++, dObj.matrix);
        }
      }
      inst.instanceMatrix.needsUpdate = true;
      this.scene.add(inst);

      // Sequenced approach strobes off the west threshold
      for (let k = 0; k < 5; k++) {
        const s = new THREE.Mesh(new THREE.SphereGeometry(0.55, 8, 8), strobeMat);
        s.position.set(x0 - 16 - k * 14, 0.7, z);
        this.scene.add(s);
        this.approachStrobes.push(s);
      }
    };

    addRunway(-1030, -485, 868, 38, '28L', '10R');
    addRunway(-1030, -485, 982, 38, '28R', '10L');

    // Curved SFO Glass Terminal Building + 4 Jet Bridges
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

    const tx = -660;
    const tz = 615;
    const termMain = new THREE.Mesh(new THREE.BoxGeometry(168, 17, 38), termGlass);
    termMain.position.set(tx, 8.5, tz);
    termMain.castShadow = true;
    termMain.receiveShadow = true;
    this.scene.add(termMain);
    this.physics.addStaticBox(tx, 8.5, tz, 84, 8.5, 19, { kind: 'building', id: 'sfo_terminal', material: 'concrete' }, 0.7, this.worldMask);

    const termRoof = new THREE.Mesh(new THREE.BoxGeometry(178, 1.8, 46), termWall);
    termRoof.position.set(tx, 17.8, tz);
    termRoof.castShadow = true;
    this.scene.add(termRoof);

    const signTex = this.textures.makeBannerTexture('SAN SOLIS INTL · SFO', '#0f172a', '#f8fafc', '#38bdf8');
    const signMesh = new THREE.Mesh(new THREE.BoxGeometry(46, 4.6, 0.5), new THREE.MeshStandardMaterial({ map: signTex }));
    signMesh.position.set(tx, 19.6, tz - 22.8);
    this.scene.add(signMesh);

    // 4 Jet Bridges extending toward the apron
    for (let i = 0; i < 4; i++) {
      const jx = tx - 56 + i * 38;
      const jb = new THREE.Mesh(new THREE.BoxGeometry(4.4, 3.6, 26), termWall);
      jb.position.set(jx, 6.2, tz + 31);
      jb.castShadow = true;
      this.scene.add(jb);
    }

    // Tall Glass ATC Control Tower with Rotating Radar
    const atcX = -515;
    const atcZ = 620;
    const atcShaft = new THREE.Mesh(new THREE.CylinderGeometry(4.6, 6.8, 44, 10), termWall);
    atcShaft.position.set(atcX, 22, atcZ);
    atcShaft.castShadow = true;
    this.scene.add(atcShaft);
    const atcCab = new THREE.Mesh(new THREE.CylinderGeometry(9.2, 6.6, 7.5, 10), termGlass);
    atcCab.position.set(atcX, 47.5, atcZ);
    atcCab.castShadow = true;
    this.scene.add(atcCab);
    const atcCap = new THREE.Mesh(new THREE.CylinderGeometry(9.8, 9.8, 1.4, 10), termWall);
    atcCap.position.set(atcX, 51.8, atcZ);
    this.scene.add(atcCap);
    const radar = new THREE.Mesh(new THREE.BoxGeometry(8.2, 1.6, 0.5), new THREE.MeshStandardMaterial({ color: 0xf8fafc, metalness: 0.6 }));
    radar.position.set(atcX, 54.4, atcZ);
    this.scene.add(radar);
    this.rotatingObjects.push({ obj: radar, speed: 1.5 });
    this.physics.addStaticBox(atcX, 26, atcZ, 6.8, 26, 6.8, { kind: 'building', id: 'sfo_atc_tower', material: 'concrete' }, 0.7, this.worldMask);

    // 3 Open Drive-Through Aircraft Hangars (open on +Z side toward runways)
    const hangarWall = new THREE.MeshStandardMaterial({
      color: 0x9aa4b0,
      map: this.textures.containerMap,
      bumpMap: this.textures.containerBump,
      bumpScale: 0.08,
      metalness: 0.45,
      roughness: 0.55,
    });
    for (let i = 0; i < 3; i++) {
      const hx = -980 + i * 74;
      const hz = 650;
      this.buildOpenHangar(hx, 0, hz, 46, 18, 42, hangarWall, `sfo_hangar_${i}`);
    }

    // Breakable Airport Perimeter Security Gates on the approach road
    this.destructibles.addBreakableGate(-464, 0, 580, Math.PI / 2);
    this.hubSummary.airportGates++;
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
    const t = 1.4;
    // Left wall
    const wL = new THREE.Mesh(new THREE.BoxGeometry(t, h, d), mat);
    wL.position.set(cx - w * 0.5 + t * 0.5, baseY + h * 0.5, cz);
    wL.castShadow = true;
    wL.receiveShadow = true;
    this.scene.add(wL);
    this.physics.addStaticBox(cx - w * 0.5 + t * 0.5, baseY + h * 0.5, cz, t * 0.5, h * 0.5, d * 0.5, { kind: 'building', id: `${idPrefix}_l`, material: 'metal' }, 0.7, this.worldMask);

    // Right wall
    const wR = new THREE.Mesh(new THREE.BoxGeometry(t, h, d), mat);
    wR.position.set(cx + w * 0.5 - t * 0.5, baseY + h * 0.5, cz);
    wR.castShadow = true;
    wR.receiveShadow = true;
    this.scene.add(wR);
    this.physics.addStaticBox(cx + w * 0.5 - t * 0.5, baseY + h * 0.5, cz, t * 0.5, h * 0.5, d * 0.5, { kind: 'building', id: `${idPrefix}_r`, material: 'metal' }, 0.7, this.worldMask);

    // Back wall (-Z)
    const wB = new THREE.Mesh(new THREE.BoxGeometry(w, h, t), mat);
    wB.position.set(cx, baseY + h * 0.5, cz - d * 0.5 + t * 0.5);
    wB.castShadow = true;
    wB.receiveShadow = true;
    this.scene.add(wB);
    this.physics.addStaticBox(cx, baseY + h * 0.5, cz - d * 0.5 + t * 0.5, w * 0.5, h * 0.5, t * 0.5, { kind: 'building', id: `${idPrefix}_b`, material: 'metal' }, 0.7, this.worldMask);

    // Roof
    const roof = new THREE.Mesh(new THREE.BoxGeometry(w + 1.2, 1.4, d + 1.2), mat);
    roof.position.set(cx, baseY + h + 0.7, cz);
    roof.castShadow = true;
    roof.receiveShadow = true;
    this.scene.add(roof);
    this.physics.addStaticBox(cx, baseY + h + 0.7, cz, w * 0.5, 0.7, d * 0.5, { kind: 'building', id: `${idPrefix}_roof`, material: 'metal' }, 0.7, this.worldMask);
  }

  /**
   * 2. Container Shipping Port (SE Bay Waterfront: X ∈ [240, 880], Z ∈ [440, 940])
   */
  private buildExpandedPort(): void {
    const minX = WORLD.PORT_MIN_X;
    const maxX = WORLD.PORT_MAX_X;
    const minZ = WORLD.PORT_MIN_Z;
    const quayZ = 665;
    const w = maxX - minX; // 640
    const d = quayZ - minZ; // 225
    const cx = (minX + maxX) * 0.5;
    const cz = (minZ + quayZ) * 0.5;

    const concreteMat = this.makeConcreteMat(0x7c828a);
    const apron = new THREE.Mesh(new THREE.BoxGeometry(w, 3.8, d), concreteMat);
    apron.position.set(cx, -1.9, cz);
    apron.receiveShadow = true;
    this.scene.add(apron);
    this.physics.addStaticBox(cx, -1.9, cz, w * 0.5, 1.9, d * 0.5, { kind: 'ground', id: 'port_apron', material: 'concrete' }, 1.0, this.worldMask);

    // Two long cargo ship finger piers jutting south into the bay
    for (const [px, id] of [
      [420, 'port_pier_west'],
      [680, 'port_pier_east'],
    ] as [number, string][]) {
      const pier = new THREE.Mesh(new THREE.BoxGeometry(44, 3.8, 220), concreteMat);
      pier.position.set(px, -1.9, quayZ + 110);
      pier.castShadow = true;
      pier.receiveShadow = true;
      this.scene.add(pier);
      this.physics.addStaticBox(px, -1.9, quayZ + 110, 22, 1.9, 110, { kind: 'ground', id, material: 'concrete' }, 1.0, this.worldMask);
    }

    // Two sloped Boat Launch Ramps dipping smoothly below OCEAN_LEVEL (-1.3m)
    for (const [rx, id] of [
      [312, 'port_ramp_west'],
      [790, 'port_ramp_east'],
    ] as [number, string][]) {
      const rampGeo = new THREE.BoxGeometry(20, 0.8, 32);
      const ramp = new THREE.Mesh(rampGeo, concreteMat);
      ramp.position.set(rx, -1.45, quayZ + 14);
      ramp.rotation.x = 0.14;
      ramp.receiveShadow = true;
      this.scene.add(ramp);
      const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), 0.14);
      this.physics.addStaticBox(rx, -1.45, quayZ + 14, 10, 0.4, 16, { kind: 'ground', id, material: 'concrete' }, 1.0, this.worldMask, q);
    }

    // 5 Towering Ship-to-Shore Gantry Cranes
    const craneMat = new THREE.MeshStandardMaterial({ color: 0xea580c, metalness: 0.45, roughness: 0.42 });
    const craneBlueMat = new THREE.MeshStandardMaterial({ color: 0x0284c7, metalness: 0.45, roughness: 0.42 });
    const cranePositions: [number, number, boolean][] = [
      [398, 720, true],
      [398, 810, false],
      [658, 720, false],
      [658, 810, true],
      [540, 646, true],
    ];
    for (const [gx, gz, isOrange] of cranePositions) {
      const m = isOrange ? craneMat : craneBlueMat;
      const g = new THREE.Group();
      for (const lx of [-6, 6]) {
        for (const lz of [-6, 6]) {
          const leg = new THREE.Mesh(new THREE.BoxGeometry(1.4, 34, 1.4), m);
          leg.position.set(lx, 17, lz);
          leg.castShadow = true;
          g.add(leg);
        }
      }
      const boom = new THREE.Mesh(new THREE.BoxGeometry(46, 2.2, 6), m);
      boom.position.set(8, 34, 0);
      boom.castShadow = true;
      g.add(boom);
      g.position.set(gx, 0, gz);
      this.scene.add(g);
    }

    // Instanced Multi-Color Corrugated Steel Shipping Containers (using containerMap + bump + roughness!)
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
      for (let col = 0; col < 14; col++) {
        const stacks = 1 + Math.floor(rand() * 3);
        const bx = 310 + col * 36 + (rand() - 0.5) * 4;
        const bz = 478 + row * 32;
        for (let s = 0; s < stacks; s++) {
          dummy.position.set(bx, 1.5 + s * 3.05, bz);
          dummy.rotation.set(0, (rand() - 0.5) * 0.05, 0);
          dummy.updateMatrix();
          mats.push(dummy.matrix.clone());
          cols.push(new THREE.Color(contColors[Math.floor(rand() * contColors.length)]));
        }
        // Stack physics collider
        this.physics.addStaticBox(bx, stacks * 1.5, bz, 6.0, stacks * 1.5, 1.4, { kind: 'building', id: `cont_${row}_${col}`, material: 'metal' }, 0.8, this.worldMask);
      }
    }

    const contInst = new THREE.InstancedMesh(contGeo, contMat, mats.length);
    mats.forEach((m, i) => {
      contInst.setMatrixAt(i, m);
      contInst.setColorAt(i, cols[i]);
    });
    contInst.instanceMatrix.needsUpdate = true;
    if (contInst.instanceColor) contInst.instanceColor.needsUpdate = true;
    contInst.castShadow = true;
    contInst.receiveShadow = true;
    this.scene.add(contInst);

    // Docked Container Cargo Ship alongside East Pier
    const shipX = 738;
    const shipZ = 780;
    const hull = new THREE.Mesh(
      new THREE.BoxGeometry(28, 12, 138),
      new THREE.MeshStandardMaterial({ color: 0x7f1d1d, roughness: 0.72, metalness: 0.3 })
    );
    hull.position.set(shipX, 3.5, shipZ);
    hull.castShadow = true;
    this.scene.add(hull);
    const bridge = new THREE.Mesh(new THREE.BoxGeometry(22, 22, 18), this.makeConcreteMat(0xe2e8f0));
    bridge.position.set(shipX, 18, shipZ - 48);
    bridge.castShadow = true;
    this.scene.add(bridge);
  }

  /**
   * 3. Fort Solis Military Base perched atop the Northern Marin Headlands Bluffs (Y = 28m)
   *    Connected directly to the north exit of the Golden Gate Bridge (X = 0, Z = -944)!
   */
  private buildMilitaryBase(): void {
    const minX = WORLD.MILITARY_MIN_X; // -220
    const maxX = WORLD.MILITARY_MAX_X; // 340
    const minZ = WORLD.MILITARY_MIN_Z; // -1340
    const maxZ = WORLD.MILITARY_MAX_Z; // -944
    const baseY = WORLD.MILITARY_BASE_Y; // 28
    const w = maxX - minX; // 560
    const d = maxZ - minZ; // 396
    const cx = (minX + maxX) * 0.5;
    const cz = (minZ + maxZ) * 0.5;

    const concreteMat = this.makeConcreteMat(0x6c706a);
    const plateau = new THREE.Mesh(new THREE.BoxGeometry(w, 4.0, d), concreteMat);
    plateau.position.set(cx, baseY - 2.0, cz);
    plateau.receiveShadow = true;
    this.scene.add(plateau);
    this.physics.addStaticBox(cx, baseY - 2.0, cz, w * 0.5, 2.0, d * 0.5, { kind: 'ground', id: 'fort_solis_plateau', material: 'concrete' }, 1.05, this.worldMask);

    // Reinforced military concrete runway (09 / 27)
    const rTex = this.textures.makeRunwayTexture('09', '27', true);
    const rMat = new THREE.MeshPhysicalMaterial({
      map: rTex,
      roughnessMap: this.textures.road.puddleRoughness,
      roughness: 0.9,
      metalness: 0.05,
    });
    this.weather.wetMaterials.push(rMat);
    const runway = new THREE.Mesh(new THREE.PlaneGeometry(460, 34), rMat);
    runway.rotation.x = -Math.PI / 2;
    runway.position.set(cx, baseY + 0.04, -1245);
    runway.receiveShadow = true;
    this.scene.add(runway);

    // Entry road leading from Golden Gate Bridge North Exit (X=0, Z=-944) into the base
    const entryRoad = new THREE.Mesh(new THREE.PlaneGeometry(20, 140), this.makeWetRoad(1, 6));
    entryRoad.rotation.x = -Math.PI / 2;
    entryRoad.position.set(0, baseY + 0.04, -1014);
    entryRoad.receiveShadow = true;
    this.scene.add(entryRoad);

    // Breakable Military Security Gate right off the Golden Gate Bridge north exit!
    this.destructibles.addBreakableGate(0, baseY, -962, 0);
    this.hubSummary.militaryGates++;

    // 4 Open Fighter Jet Hangars
    const milWall = new THREE.MeshStandardMaterial({
      color: 0x5c6458,
      map: this.textures.concreteMap,
      bumpMap: this.textures.concreteBump,
      bumpScale: 0.1,
      roughness: 0.85,
    });
    for (let i = 0; i < 4; i++) {
      this.buildOpenHangar(-140 + i * 76, baseY, -1145, 42, 15, 36, milWall, `mil_hangar_${i}`);
    }

    // 3 Reinforced Concrete Bunkers
    for (let i = 0; i < 3; i++) {
      const bx = 130 + i * 62;
      const bz = -1040;
      const bunker = new THREE.Mesh(new THREE.BoxGeometry(34, 8.5, 22), concreteMat);
      bunker.position.set(bx, baseY + 4.25, bz);
      bunker.castShadow = true;
      bunker.receiveShadow = true;
      this.scene.add(bunker);
      this.physics.addStaticBox(bx, baseY + 4.25, bz, 17, 4.25, 11, { kind: 'building', id: `mil_bunker_${i}`, material: 'concrete' }, 0.8, this.worldMask);
    }

    // 3 Rotating Military Radar Dishes
    const dishMat = new THREE.MeshStandardMaterial({ color: 0xd1d5db, metalness: 0.55, roughness: 0.35 });
    for (const [rx, rz] of [
      [-170, -1010],
      [260, -1120],
      [285, -1260],
    ]) {
      const base = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 4.4, 12, 8), concreteMat);
      base.position.set(rx, baseY + 6, rz);
      this.scene.add(base);
      const dish = new THREE.Mesh(new THREE.SphereGeometry(5.5, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.45), dishMat);
      dish.position.set(rx, baseY + 15.5, rz);
      dish.rotation.x = 0.6;
      this.scene.add(dish);
      this.rotatingObjects.push({ obj: dish, speed: 0.9 });
    }

    // 6 Perimeter Watchtowers with Sweeping Searchlight Cones
    const coneMat = new THREE.MeshBasicMaterial({
      color: 0xfff3c4,
      transparent: true,
      opacity: 0.0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });
    const towers: [number, number][] = [
      [-205, -960],
      [325, -960],
      [-205, -1320],
      [325, -1320],
      [-28, -962],
      [28, -962],
    ];
    for (const [tx, tz] of towers) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(3.4, 16, 3.4), concreteMat);
      post.position.set(tx, baseY + 8, tz);
      post.castShadow = true;
      this.scene.add(post);
      const cab = new THREE.Mesh(new THREE.BoxGeometry(5.4, 3.6, 5.4), milWall);
      cab.position.set(tx, baseY + 17.5, tz);
      this.scene.add(cab);

      const cone = new THREE.Mesh(new THREE.ConeGeometry(7.5, 42, 12, 1, true), coneMat);
      cone.position.set(tx, baseY + 16, tz);
      cone.rotation.z = 0.65;
      this.scene.add(cone);
      this.watchtowerCones.push(cone);
      this.rotatingObjects.push({ obj: cone, speed: 0.45 });
    }
  }

  public update(dt: number, sky: SkyAtmosphere): void {
    this.elapsed += dt;
    for (const r of this.rotatingObjects) {
      r.obj.rotation.y += dt * r.speed;
    }
    // Sequenced airport approach rabbit strobes
    const activeIdx = Math.floor(this.elapsed * 9) % Math.max(1, this.approachStrobes.length);
    this.approachStrobes.forEach((m, i) => {
      m.visible = i === activeIdx || i === (activeIdx + 5) % this.approachStrobes.length;
    });
    for (const m of this.terminalGlassMats) {
      m.emissiveIntensity = 0.25 + sky.nightFactor * 1.25;
    }
    for (const c of this.watchtowerCones) {
      (c.material as THREE.MeshBasicMaterial).opacity = sky.nightFactor * 0.16;
    }
  }
}
