import * as THREE from 'three';
import { COLLISION_GROUPS, makeCollisionGroups, WORLD } from '../core/config';
import { PhysicsWorld, RAPIER } from '../core/physics';
import type { TextureLibrary } from '../core/textures';
import type { SkyAtmosphere } from '../graphics/sky';
import type { VfxSystem } from '../graphics/vfx';
import type { WeatherSystem } from '../graphics/weather';
import {
  BUILDING_FOOTPRINTS,
  CITY_BLOCKS,
  getMarinBluffHeight,
  getStreetWidth,
  getTerrainHeight,
  INTERSECTIONS,
  type CityBlock,
} from './cityLayout';
import type { DestructibleManager } from './destructibles';
import { DistrictDetailsBuilder } from './districtDetails';
import { StorefrontBuilder } from './storefronts';

function seeded(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

const LETTER_PATTERNS: Record<string, string[]> = {
  S: ['111', '100', '111', '001', '111'],
  A: ['010', '101', '111', '101', '101'],
  N: ['101', '111', '111', '101', '101'],
  O: ['111', '101', '101', '101', '111'],
  L: ['100', '100', '100', '100', '111'],
  I: ['111', '010', '010', '010', '111'],
  ' ': ['00', '00', '00', '00', '00'],
};

export class CityBuilder {
  private facadeMaterials: THREE.MeshStandardMaterial[] = [];
  private brickMaterials: THREE.MeshStandardMaterial[] = [];
  private stuccoMaterials: THREE.MeshStandardMaterial[] = [];
  private victorianMaterials: THREE.MeshStandardMaterial[] = [];
  private emissiveCrownMats: THREE.MeshBasicMaterial[] = [];
  private beaconMeshes: THREE.Mesh[] = [];
  private signMaterial!: THREE.MeshStandardMaterial;
  private storefronts!: StorefrontBuilder;
  private districtDetails!: DistrictDetailsBuilder;
  private ferrisWheel: THREE.Group | null = null;
  private fountainCenters: THREE.Vector3[] = [];
  private palmPlacements: { x: number; y: number; z: number; scale: number; yaw: number; lean: number }[] = [];
  private treePlacements: { x: number; y: number; z: number; scale: number; kind: 'cypress' | 'pine' }[] = [];
  private elapsed = 0;
  private worldMask = makeCollisionGroups(COLLISION_GROUPS.WORLD, 0xffff);

  constructor(
    private scene: THREE.Scene,
    private physics: PhysicsWorld,
    private textures: TextureLibrary,
    private weather: WeatherSystem,
    private destructibles: DestructibleManager
  ) {}

  public setPropDrawDistance(dist: number): void {
    this.districtDetails?.setDrawDistance(dist);
  }

  public build(): void {
    BUILDING_FOOTPRINTS.length = 0;
    this.storefronts = new StorefrontBuilder(this.scene, this.textures);
    this.districtDetails = new DistrictDetailsBuilder(this.scene, this.physics, this.textures);

    // 1. Prepare architectural PBR facade materials (Glass, Modern Concrete, Brick, Stucco, Victorian)
    this.facadeMaterials = this.textures.facades.map((f, idx) => {
      const isGlass = idx === 0 || idx === 1 || idx === 2 || idx === 5;
      return new THREE.MeshStandardMaterial({
        map: f.map,
        roughnessMap: f.roughnessMap,
        bumpMap: f.bumpMap,
        bumpScale: isGlass ? 0.08 : 0.16,
        emissiveMap: f.emissiveMap,
        emissive: new THREE.Color(0xffffff),
        emissiveIntensity: 0.0,
        metalness: isGlass ? 0.72 : 0.14,
        roughness: 1.0,
        envMapIntensity: isGlass ? 1.45 : 0.55,
      });
    });

    this.brickMaterials = this.textures.brickFacades.map(
      (f) =>
        new THREE.MeshStandardMaterial({
          map: f.map,
          roughnessMap: f.roughnessMap,
          bumpMap: f.bumpMap,
          bumpScale: 0.22,
          emissiveMap: f.emissiveMap,
          emissive: new THREE.Color(0xffffff),
          emissiveIntensity: 0.0,
          metalness: 0.06,
          roughness: 0.96,
        })
    );

    this.stuccoMaterials = this.textures.stuccoFacades.map(
      (f) =>
        new THREE.MeshStandardMaterial({
          map: f.map,
          roughnessMap: f.roughnessMap,
          bumpMap: f.bumpMap,
          bumpScale: 0.14,
          emissiveMap: f.emissiveMap,
          emissive: new THREE.Color(0xffffff),
          emissiveIntensity: 0.0,
          metalness: 0.04,
          roughness: 0.95,
        })
    );

    this.victorianMaterials = this.textures.victorianFacades.map(
      (f) =>
        new THREE.MeshStandardMaterial({
          map: f.map,
          roughnessMap: f.roughnessMap,
          bumpMap: f.bumpMap,
          bumpScale: 0.15,
          emissiveMap: f.emissiveMap,
          emissive: new THREE.Color(0xffffff),
          emissiveIntensity: 0.0,
          metalness: 0.05,
          roughness: 0.88,
        })
    );

    // 2. Sculpted SF Peninsula terrain + sloped road network + Market St & Embarcadero boulevards
    this.buildPeninsulaTerrainAndRoads();

    // 3. Build 64 San Francisco city blocks across varied districts + buzzing storefronts & alleys
    this.buildCityBlocks();

    // 4. Build Western Ocean Beach, Boardwalk, Pier & Ferris Wheel
    this.buildBeachAndPier();

    // 5. Build Eastern Embarcadero Elevated Coastal Highway
    this.buildCoastalHighway();

    // 6. Build Northern Marin Headlands Bluffs (rocky cliffs + grassy hills framing Military Base) & landmark sign
    this.buildMarinBluffsAndSign();

    // 7. Build Destructible Street Props along sloped avenues & boulevards
    this.buildStreetProps();

    // 7b. Build 6-District Signature Landmarks (Financial Skybridges, Fisherman's Wharf Piers, Marin Scenic Overlooks)
    this.districtDetails.buildFinancialSkybridges();
    this.districtDetails.buildFishermansWharfPiers();
    this.districtDetails.buildMarinScenicOverlooks();

    // 8. Finalize instanced storefronts, district details, lanterns, dumpsters, fire escapes & foliage
    this.storefronts.finalize();
    this.districtDetails.finalize();
    this.finalizeInstancedFoliage();
  }

  private createWetAsphaltMaterial(map: THREE.Texture, repeatX: number, repeatY: number): THREE.MeshPhysicalMaterial {
    const clonedMap = map.clone();
    clonedMap.needsUpdate = true;
    clonedMap.repeat.set(repeatX, repeatY);

    const mat = new THREE.MeshPhysicalMaterial({
      map: clonedMap,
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

  /**
   * Builds the sculpted San Francisco peninsula terrain mesh + Rapier3D trimesh collider,
   * plus sloped asphalt roads conforming seamlessly to Nob Hill, Russian Hill & Twin Peaks.
   */
  private buildPeninsulaTerrainAndRoads(): void {
    const span = 824;
    const segs = 92;
    const terrainGeo = new THREE.PlaneGeometry(span, span, segs, segs);
    terrainGeo.rotateX(-Math.PI / 2);

    const pos = terrainGeo.attributes.position as THREE.BufferAttribute;
    const colors = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) {
      const wx = pos.getX(i);
      const wz = pos.getZ(i);
      const h = getTerrainHeight(wx, wz);
      // Slight dip (-0.08m) so conformed road ribbons sit cleanly without z-fighting
      pos.setY(i, h - 0.08);

      // Subtle tint: warmer concrete-slate on flat urban areas, lush olive-green tint on hill crests
      const hillT = THREE.MathUtils.clamp(h / 26, 0, 1);
      colors[i * 3] = THREE.MathUtils.lerp(0.62, 0.72, hillT);
      colors[i * 3 + 1] = THREE.MathUtils.lerp(0.64, 0.84, hillT);
      colors[i * 3 + 2] = THREE.MathUtils.lerp(0.66, 0.62, hillT);
    }
    terrainGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    terrainGeo.computeVertexNormals();

    const terrainMat = new THREE.MeshStandardMaterial({
      map: this.textures.concreteMap,
      bumpMap: this.textures.concreteBump,
      bumpScale: 0.08,
      roughnessMap: this.textures.concreteRoughness,
      vertexColors: true,
      roughness: 0.92,
      metalness: 0.03,
    });
    const terrainMesh = new THREE.Mesh(terrainGeo, terrainMat);
    terrainMesh.receiveShadow = true;
    this.scene.add(terrainMesh);

    // Textured seawall apron around the peninsula perimeter (North, East, South bay edges)
    const seawallMat = new THREE.MeshStandardMaterial({
      map: this.textures.concreteMap,
      bumpMap: this.textures.concreteBump,
      bumpScale: 0.1,
      color: 0x868a8e,
      roughness: 0.9,
    });
    const seawalls: [number, number, number, number, number, number][] = [
      [0, -2.1, -408, 824, 4.2, 6], // North waterfront seawall
      [410, -2.1, 0, 6, 4.2, 824], // East Embarcadero seawall
      [0, -2.1, 408, 824, 4.2, 6], // South waterfront seawall
    ];
    for (const [sx, sy, sz, sw, sh, sd] of seawalls) {
      const wall = new THREE.Mesh(new THREE.BoxGeometry(sw, sh, sd), seawallMat);
      wall.position.set(sx, sy, sz);
      wall.receiveShadow = true;
      this.scene.add(wall);
    }

    // Rapier3D trimesh collider for the entire sculpted SF peninsula terrain
    const vertices = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) {
      vertices[i * 3] = pos.getX(i);
      vertices[i * 3 + 1] = pos.getY(i) + 0.08;
      vertices[i * 3 + 2] = pos.getZ(i);
    }
    const idxAttr = terrainGeo.index!;
    const indices = new Uint32Array(idxAttr.count);
    for (let i = 0; i < idxAttr.count; i++) {
      indices[i] = idxAttr.getX(i);
    }
    const triCol = this.physics.world.createCollider(
      RAPIER.ColliderDesc.trimesh(vertices, indices)
        .setFriction(1.05)
        .setCollisionGroups(this.worldMask)
    );
    this.physics.registerCollider(triCol, { kind: 'ground', id: 'sf_peninsula_terrain', material: 'asphalt' });

    // Conformed sloped road ribbons (using subdivided planes whose vertices sample getTerrainHeight)
    const roadMat = this.createWetAsphaltMaterial(this.textures.road.map, 1, 4);
    const blvdMat = this.createWetAsphaltMaterial(this.textures.boulevardMap, 1, 4);
    const interMat = this.createWetAsphaltMaterial(this.textures.intersectionMap, 1, 1);

    const coords = WORLD.ROAD_COORDS;
    const makeConformedStrip = (
      x0: number,
      z0: number,
      x1: number,
      z1: number,
      width: number,
      mat: THREE.Material,
      yBias = 0.025
    ) => {
      const dx = x1 - x0;
      const dz = z1 - z0;
      const len = Math.hypot(dx, dz);
      const subL = Math.max(4, Math.round(len / 8));
      const geo = new THREE.PlaneGeometry(width, len, 2, subL);
      geo.rotateX(-Math.PI / 2);
      const angle = Math.atan2(dx, dz);
      const cx = (x0 + x1) * 0.5;
      const cz = (z0 + z1) * 0.5;
      const cosA = Math.cos(angle);
      const sinA = Math.sin(angle);
      const p = geo.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < p.count; i++) {
        const lx = p.getX(i);
        const lz = p.getZ(i);
        const wx = cx + lx * cosA + lz * sinA;
        const wz = cz - lx * sinA + lz * cosA;
        p.setXYZ(i, wx, getTerrainHeight(wx, wz) + yBias, wz);
      }
      geo.computeVertexNormals();
      const mesh = new THREE.Mesh(geo, mat);
      mesh.receiveShadow = true;
      this.scene.add(mesh);
    };

    // North-South & East-West road segments between intersections
    for (let i = 0; i < coords.length; i++) {
      const c = coords[i];
      const wNS = getStreetWidth(c, 'x');
      const wEW = getStreetWidth(c, 'z');
      const matNS = wNS > WORLD.ROAD_WIDTH ? blvdMat : roadMat;
      const matEW = wEW > WORLD.ROAD_WIDTH ? blvdMat : roadMat;

      for (let j = 0; j < coords.length - 1; j++) {
        const a = coords[j];
        const b = coords[j + 1];
        const padA_z = getStreetWidth(a, 'z') * 0.5;
        const padB_z = getStreetWidth(b, 'z') * 0.5;
        makeConformedStrip(c, a + padA_z, c, b - padB_z, wNS, matNS, 0.025);

        const padA_x = getStreetWidth(a, 'x') * 0.5;
        const padB_x = getStreetWidth(b, 'x') * 0.5;
        makeConformedStrip(a + padA_x, c, b - padB_x, c, wEW, matEW, 0.025);
      }
    }

    // Intersections with zebra crosswalks conforming to hill slope
    for (const inter of INTERSECTIONS) {
      const wx = getStreetWidth(inter.x, 'x');
      const wz = getStreetWidth(inter.z, 'z');
      const geo = new THREE.PlaneGeometry(wx, wz, 2, 2);
      geo.rotateX(-Math.PI / 2);
      const p = geo.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < p.count; i++) {
        const px = inter.x + p.getX(i);
        const pz = inter.z + p.getZ(i);
        p.setXYZ(i, px, getTerrainHeight(px, pz) + 0.04, pz);
      }
      geo.computeVertexNormals();
      const m = new THREE.Mesh(geo, interMat);
      m.receiveShadow = true;
      this.scene.add(m);
    }

    // Market St (Z = 0) palm-lined central boulevard median islands!
    const curbYellowMat = new THREE.MeshStandardMaterial({
      map: this.textures.curbYellowMap,
      roughness: 0.85,
    });
    for (let j = 0; j < coords.length - 1; j++) {
      const mx = (coords[j] + coords[j + 1]) * 0.5;
      const island = new THREE.Mesh(new THREE.BoxGeometry(58, 0.24, 2.2), curbYellowMat);
      island.position.set(mx, getTerrainHeight(mx, 0) + 0.12, 0);
      island.receiveShadow = true;
      this.scene.add(island);
      for (const ox of [-20, 0, 20]) {
        this.palmPlacements.push({
          x: mx + ox,
          y: getTerrainHeight(mx + ox, 0) + 0.24,
          z: 0,
          scale: 1.05,
          yaw: ox * 0.7,
          lean: 0.03,
        });
      }
    }
  }

  private buildCityBlocks(): void {
    const sidewalkMat = new THREE.MeshStandardMaterial({
      map: this.textures.sidewalkMap,
      bumpMap: this.textures.sidewalkBump,
      bumpScale: 0.04,
      roughnessMap: this.textures.sidewalkRoughness,
      roughness: 0.88,
      metalness: 0.03,
    });
    const curbRedMat = new THREE.MeshStandardMaterial({ map: this.textures.curbRedMap, roughness: 0.86 });
    const roofMat = new THREE.MeshStandardMaterial({
      color: 0x4b4f54,
      map: this.textures.concreteMap,
      bumpMap: this.textures.concreteBump,
      bumpScale: 0.05,
      roughness: 0.88,
    });
    const podiumMat = new THREE.MeshStandardMaterial({
      color: 0x30363f,
      map: this.textures.concreteMap,
      bumpMap: this.textures.concreteBump,
      bumpScale: 0.07,
      metalness: 0.28,
      roughness: 0.55,
    });
    const alleyWallMat = new THREE.MeshStandardMaterial({
      map: this.textures.alleyWall.map,
      bumpMap: this.textures.alleyWall.bumpMap,
      bumpScale: 0.16,
      roughnessMap: this.textures.alleyWall.roughnessMap,
      roughness: 0.92,
    });
    const brickPlazaMat = new THREE.MeshStandardMaterial({
      map: this.textures.brickPlaza.map,
      bumpMap: this.textures.brickPlaza.bumpMap,
      bumpScale: 0.08,
      roughnessMap: this.textures.brickPlaza.roughnessMap,
      roughness: 0.88,
    });
    const gableRoofMat = new THREE.MeshStandardMaterial({
      color: 0x3b424c,
      map: this.textures.concreteMap,
      roughness: 0.82,
    });

    const beaconMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(3.0, 0.25, 0.2) });
    const hvacBoxes: THREE.Matrix4[] = [];
    const dummy = new THREE.Object3D();
    const facadeCache = new Map<string, THREE.MeshStandardMaterial>();
    const crownColors = [0x38bdf8, 0xf59e0b, 0xfb7185, 0x34d399, 0xa78bfa];
    const rand = seeded(4152026);

    const getScaledFacade = (pool: THREE.MeshStandardMaterial[], idx: number, rx: number, ry: number, tag: string) => {
      const key = `${tag}_${idx}_${rx}_${ry}`;
      let mat = facadeCache.get(key);
      if (!mat) {
        const base = pool[idx % pool.length];
        const cloneRep = (tex: THREE.Texture | null): THREE.Texture | null => {
          if (!tex) return null;
          const c = tex.clone();
          c.repeat.set(rx, ry);
          c.needsUpdate = true;
          return c;
        };
        mat = base.clone();
        mat.map = cloneRep(base.map);
        mat.roughnessMap = cloneRep(base.roughnessMap);
        mat.emissiveMap = cloneRep(base.emissiveMap);
        mat.bumpMap = cloneRep(base.bumpMap);
        facadeCache.set(key, mat);
        this.facadeMaterials.push(mat);
      }
      return mat;
    };

    // Chinatown Dragon Gate archways along Grant Ave (X = 0 & X = 96)
    this.storefronts.addChinatownGate(0, -144, 0);
    this.storefronts.addChinatownGate(96, -144, 0);
    // Hanging red & gold Chinatown lanterns across Chinatown avenues
    for (const lz of [-260, -224, -160, -124]) {
      this.storefronts.addLanternString(-10, lz, 10, lz, 9.8, 9);
      this.storefronts.addLanternString(86, lz, 106, lz, 9.8, 9);
    }

    for (const block of CITY_BLOCKS) {
      // Conformed raised sidewalk pad for this block
      const swGeo = new THREE.PlaneGeometry(block.sizeX, block.sizeZ, 4, 4);
      swGeo.rotateX(-Math.PI / 2);
      const swPos = swGeo.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < swPos.count; i++) {
        const wx = block.cx + swPos.getX(i);
        const wz = block.cz + swPos.getZ(i);
        swPos.setXYZ(i, wx, getTerrainHeight(wx, wz) + WORLD.SIDEWALK_HEIGHT, wz);
      }
      swGeo.computeVertexNormals();
      const swMesh = new THREE.Mesh(swGeo, block.district === 'plaza' ? brickPlazaMat : sidewalkMat);
      swMesh.receiveShadow = true;
      this.scene.add(swMesh);

      // Painted red fire-lane curb accent strips along commercial block corners
      if (block.district === 'financial' || block.district === 'chinatown') {
        const cy = getTerrainHeight(block.cx, block.cz + block.sizeZ * 0.5) + 0.08;
        const curb = new THREE.Mesh(new THREE.BoxGeometry(12, 0.2, 0.35), curbRedMat);
        curb.position.set(block.cx - block.sizeX * 0.32, cy, block.cz + block.sizeZ * 0.5);
        this.scene.add(curb);
      }

      // Street trees along Embarcadero, Beachfront, and Plaza edges
      if (block.gx === 0 || block.gx === 7 || block.district === 'plaza') {
        const edgeX = block.sizeX * 0.5 - 2.2;
        for (const oz of [-24, 0, 24]) {
          if (rand() < 0.72) {
            const px = block.cx + (block.gx === 0 ? -edgeX : edgeX);
            const pz = block.cz + oz;
            this.palmPlacements.push({
              x: px,
              y: getTerrainHeight(px, pz) + WORLD.SIDEWALK_HEIGHT,
              z: pz,
              scale: 0.9 + rand() * 0.3,
              yaw: rand() * Math.PI * 2,
              lean: 0.04 + rand() * 0.08,
            });
          }
        }
      }

      if (block.district === 'plaza') {
        this.buildBrickPlaza(block, podiumMat);
        continue;
      }

      if (block.district === 'park') {
        this.districtDetails.buildGoldenGateParkBlock(block, this.treePlacements);
        continue;
      }

      if (block.district === 'lombard') {
        this.districtDetails.buildLombardSwitchback(block);
        continue;
      }

      if (block.district === 'victorian') {
        this.buildVictorianBlock(block, gableRoofMat, podiumMat, rand);
        continue;
      }

      // Queue district-specific streetlamps on block corners (batched via InstancedMesh)
      const cornerX = block.cx - block.sizeX * 0.48;
      const cornerZ = block.cz + block.sizeZ * 0.48;
      const cornerY = getTerrainHeight(cornerX, cornerZ) + WORLD.SIDEWALK_HEIGHT;
      if (block.district === 'financial') {
        this.districtDetails.queueDistrictLamp('led', cornerX, cornerY, cornerZ);
      } else if (block.district === 'chinatown' || block.district === 'northbeach') {
        this.districtDetails.queueDistrictLamp('amber', cornerX, cornerY, cornerZ);
        if (rand() < 0.55) {
          this.districtDetails.queueSteamVent(cornerX + 4, cornerY, cornerZ + 4);
        }
      } else if (block.district === 'mission') {
        this.districtDetails.queueDistrictLamp('sodium', cornerX, cornerY, cornerZ);
        this.districtDetails.queueChainLinkFence(block.cx, getTerrainHeight(block.cx, block.cz + block.sizeZ * 0.44) + WORLD.SIDEWALK_HEIGHT, block.cz + block.sizeZ * 0.44, 0, 18);
      } else if (block.district === 'wharf') {
        this.districtDetails.queueDistrictLamp('amber', cornerX, cornerY, cornerZ);
      }

      // Narrow graffiti-tagged back alley slicing through Chinatown, North Beach, and SoMa blocks
      if (block.hasAlley) {
        const alleyGeo = new THREE.PlaneGeometry(7.2, block.sizeZ - 2, 2, 6);
        alleyGeo.rotateX(-Math.PI / 2);
        const ap = alleyGeo.attributes.position as THREE.BufferAttribute;
        for (let i = 0; i < ap.count; i++) {
          const wx = block.cx + ap.getX(i);
          const wz = block.cz + ap.getZ(i);
          ap.setXYZ(i, wx, getTerrainHeight(wx, wz) + WORLD.SIDEWALK_HEIGHT + 0.02, wz);
        }
        alleyGeo.computeVertexNormals();
        const alleyRoad = new THREE.Mesh(alleyGeo, roofMat);
        alleyRoad.receiveShadow = true;
        this.scene.add(alleyRoad);

        // Place dumpsters along the alley edges
        for (const dz of [-18, 8]) {
          const dx = block.cx + (dz < 0 ? -2.2 : 2.2);
          const dzz = block.cz + dz;
          this.storefronts.addDumpster(dx, getTerrainHeight(dx, dzz) + WORLD.SIDEWALK_HEIGHT, dzz, dz < 0 ? Math.PI / 2 : -Math.PI / 2);
        }
      }

      // Parcel slots inside the block (leaves room for central alley when hasAlley is true)
      const slots = block.hasAlley
        ? [
            { dx: -19, dz: -16, w: 26, d: 28 },
            { dx: 19, dz: -16, w: 26, d: 28 },
            { dx: -19, dz: 16, w: 26, d: 28 },
            { dx: 19, dz: 16, w: 26, d: 28 },
          ]
        : block.district === 'financial' && (block.gx === 5 || block.gx === 6) && (block.gz === 3 || block.gz === 4)
          ? [{ dx: 0, dz: 0, w: 46, d: 46 }] // Hero Salesforce / Transamerica landmark tower
          : [
              { dx: -17.5, dz: 0, w: 29, d: 54 },
              { dx: 17.5, dz: 0, w: 29, d: 54 },
            ];

      slots.forEach((slot, sIdx) => {
        const bx = block.cx + slot.dx;
        const bz = block.cz + slot.dz;
        const bw = slot.w * (0.92 + rand() * 0.08);
        const bd = slot.d * (0.92 + rand() * 0.08);
        const baseY = getTerrainHeight(bx, bz) + WORLD.SIDEWALK_HEIGHT;

        let bh = 24;
        let mat: THREE.MeshStandardMaterial;

        if (block.district === 'financial') {
          const isHero = slots.length === 1;
          bh = isHero ? 155 + rand() * 55 : 68 + rand() * 82;
          const fi = [0, 1, 2, 5][Math.floor(rand() * 4)];
          mat = getScaledFacade(this.facadeMaterials, fi, Math.max(1, Math.round(bw / 15)), Math.max(2, Math.round(bh / 26)), 'fin');
        } else if (block.district === 'chinatown') {
          bh = 15 + rand() * 14; // 3-6 story brick buildings
          const fi = Math.floor(rand() * this.brickMaterials.length);
          mat = getScaledFacade(this.brickMaterials, fi, Math.max(1, Math.round(bw / 14)), Math.max(1, Math.round(bh / 18)), 'brick');
        } else if (block.district === 'northbeach') {
          bh = 14 + rand() * 15;
          const useBrick = rand() < 0.45;
          mat = useBrick
            ? getScaledFacade(this.brickMaterials, 0, Math.max(1, Math.round(bw / 14)), Math.max(1, Math.round(bh / 18)), 'brick')
            : getScaledFacade(this.stuccoMaterials, Math.floor(rand() * this.stuccoMaterials.length), Math.max(1, Math.round(bw / 14)), Math.max(1, Math.round(bh / 18)), 'stucco');
        } else if (block.district === 'wharf') {
          // Fisherman's Wharf & Embarcadero: 2-3 story red-brick cannery warehouses
          bh = 11 + rand() * 8;
          mat = getScaledFacade(this.brickMaterials, sIdx % this.brickMaterials.length, Math.max(2, Math.round(bw / 14)), 1, 'wharf');
        } else if (block.district === 'beachfront') {
          bh = 18 + rand() * 26;
          mat = getScaledFacade(this.facadeMaterials, [4, 3, 1][Math.floor(rand() * 3)], Math.max(1, Math.round(bw / 15)), Math.max(1, Math.round(bh / 22)), 'beach');
        } else {
          // Mission & SoMa Warehouse District: converted red-brick lofts & corrugated metal auto shops
          const isAutoShop = sIdx === 0 && rand() < 0.4;
          bh = isAutoShop ? 8.5 + rand() * 3 : 16 + rand() * 22;
          mat = isAutoShop
            ? new THREE.MeshStandardMaterial({
                color: 0x5c6876,
                map: this.textures.containerMap,
                bumpMap: this.textures.containerBump,
                bumpScale: 0.1,
                roughnessMap: this.textures.containerRoughness,
                metalness: 0.5,
                roughness: 0.65,
              })
            : getScaledFacade(this.brickMaterials, (block.gx + sIdx) % this.brickMaterials.length, Math.max(1, Math.round(bw / 14)), Math.max(1, Math.round(bh / 18)), 'mission_b');
        }

        // Deep textured foundation skirt so buildings never float on sloped SF hills
        const skirtH = 14;
        const foundation = new THREE.Mesh(new THREE.BoxGeometry(bw + 0.6, skirtH, bd + 0.6), podiumMat);
        foundation.position.set(bx, baseY - skirtH * 0.5 + 0.4, bz);
        foundation.receiveShadow = true;
        this.scene.add(foundation);

        // Main architectural shaft
        const shaft = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, bd), mat);
        shaft.position.set(bx, baseY + bh * 0.5, bz);
        shaft.castShadow = true;
        shaft.receiveShadow = true;
        this.scene.add(shaft);

        // Graffiti brick panel on the alley-facing side of buildings in alley blocks
        if (block.hasAlley) {
          const alleySide = slot.dx < 0 ? 1 : -1;
          const graffitiPanel = new THREE.Mesh(new THREE.PlaneGeometry(bd * 0.92, Math.min(7.5, bh)), alleyWallMat);
          graffitiPanel.position.set(bx + alleySide * (bw * 0.5 + 0.08), baseY + Math.min(7.5, bh) * 0.5, bz);
          graffitiPanel.rotation.y = alleySide > 0 ? Math.PI / 2 : -Math.PI / 2;
          this.scene.add(graffitiPanel);

          // Exterior steel fire escapes facing the back alley
          this.storefronts.addFireEscape(
            bx + alleySide * (bw * 0.5 + 0.65),
            baseY,
            bz,
            alleySide > 0 ? Math.PI / 2 : -Math.PI / 2,
            Math.floor(bh / 4.2)
          );
        }

        // District-specific signature architectural accents (batched InstancedMesh queues!)
        if (block.district === 'financial') {
          // Cool blue-white nighttime architectural uplighting at skyscraper base
          this.districtDetails.queueFinancialUplight(bx, baseY, bz + bd * 0.5 + 0.15, bw * 0.85, 0);
        } else if (block.district === 'chinatown' && sIdx % 2 === 0) {
          // Ornate tiered green/red pagoda roof atop Chinatown buildings
          this.districtDetails.queuePagodaRoof(bx, baseY + bh, bz, bw, bd);
        } else if (block.district === 'mission') {
          // Colorful Mission District street-art mural wall on brick lofts!
          if (rand() < 0.62) {
            const muralTex = this.textures.muralMaps[(block.gx + block.gz + sIdx) % this.textures.muralMaps.length];
            const muralMat = new THREE.MeshStandardMaterial({ map: muralTex, roughness: 0.85 });
            const muralMesh = new THREE.Mesh(new THREE.PlaneGeometry(bw * 0.86, Math.min(9.5, bh * 0.65)), muralMat);
            muralMesh.position.set(bx, baseY + Math.min(9.5, bh * 0.65) * 0.5 + 0.6, bz + bd * 0.5 + 0.1);
            this.scene.add(muralMesh);
          }
          // Classic wooden rooftop water tower on Mission/SoMa brick lofts
          if (bh > 12 && rand() < 0.55) {
            this.districtDetails.queueWaterTower(bx + (rand() - 0.5) * (bw * 0.35), baseY + bh, bz + (rand() - 0.5) * (bd * 0.35));
          }
        }

        // Buzzing ground-floor storefronts along Market St (gz=3 south edge, gz=4 north edge),
        // Embarcadero / Fisherman's Wharf (gx=7 east edge), Chinatown, North Beach & Mission dive bars!
        const facesMarketSouth = block.gz === 3 && slot.dz >= 0;
        const facesMarketNorth = block.gz === 4 && slot.dz <= 0;
        const facesEmbarcadero = block.gx === 7 && slot.dx >= 0;
        const isCommercial =
          facesMarketSouth ||
          facesMarketNorth ||
          facesEmbarcadero ||
          block.district === 'chinatown' ||
          block.district === 'northbeach' ||
          block.district === 'wharf' ||
          (block.district === 'mission' && sIdx === 0);

        if (isCommercial) {
          const presetIdx =
            block.district === 'chinatown'
              ? 5 + ((block.gx + sIdx) % 3)
              : (block.gx * 3 + block.gz * 5 + sIdx) % 8;
          if (facesMarketSouth) {
            this.storefronts.addStorefront(bx, baseY, bz + bd * 0.5, bw * 0.72, 0, presetIdx, true);
          } else if (facesMarketNorth) {
            this.storefronts.addStorefront(bx, baseY, bz - bd * 0.5, bw * 0.72, Math.PI, presetIdx, true);
          } else if (facesEmbarcadero) {
            this.storefronts.addStorefront(bx + bw * 0.5, baseY, bz, bd * 0.65, Math.PI / 2, presetIdx, true);
          } else if (rand() < 0.65) {
            const zSign = slot.dz < 0 ? -1 : 1;
            this.storefronts.addStorefront(
              bx,
              baseY,
              bz + zSign * bd * 0.5,
              bw * 0.78,
              zSign > 0 ? 0 : Math.PI,
              presetIdx,
              rand() < 0.65
            );
          }
        }

        // Textured rooftop cap
        const roofCap = new THREE.Mesh(new THREE.PlaneGeometry(bw - 0.1, bd - 0.1), roofMat);
        roofCap.rotation.x = -Math.PI / 2;
        roofCap.position.set(bx, baseY + bh + 0.05, bz);
        this.scene.add(roofCap);

        let topY = baseY + bh;
        let topW = bw;
        let topD = bd;

        // Tiered Financial District crowns, Transamerica-style pyramid & Salesforce-style luminous crown
        if (block.district === 'financial' && bh > 75) {
          const isPyramid = block.gx === 5 && block.gz === 3;
          if (isPyramid) {
            const pyrH = 74;
            const pyr = new THREE.Mesh(new THREE.CylinderGeometry(1.2, bw * 0.54, pyrH, 4), mat);
            pyr.rotation.y = Math.PI * 0.25;
            pyr.position.set(bx, topY + pyrH * 0.5, bz);
            pyr.castShadow = true;
            this.scene.add(pyr);
            topY += pyrH;
          } else {
            const tierH = 18 + rand() * 22;
            const tw = bw * 0.72;
            const td = bd * 0.72;
            const tier = new THREE.Mesh(new THREE.BoxGeometry(tw, tierH, td), mat);
            tier.position.set(bx, topY + tierH * 0.5, bz);
            tier.castShadow = true;
            this.scene.add(tier);
            topY += tierH;
            topW = tw;
            topD = td;

            const cHex = crownColors[(block.gx + block.gz + sIdx) % crownColors.length];
            const cMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(cHex).multiplyScalar(1.9) });
            this.emissiveCrownMats.push(cMat);
            const strip = new THREE.Mesh(new THREE.BoxGeometry(tw + 0.4, 0.7, td + 0.4), cMat);
            strip.position.set(bx, topY - 0.6, bz);
            this.scene.add(strip);

            if (bh > 130) {
              const spireH = 30;
              const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.65, spireH, 6), podiumMat);
              spire.position.set(bx, topY + spireH * 0.5, bz);
              this.scene.add(spire);
              const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.55, 8, 8), beaconMat);
              beacon.position.set(bx, topY + spireH + 0.2, bz);
              this.scene.add(beacon);
              this.beaconMeshes.push(beacon);
            } else if (tw >= 14 && td >= 14 && rand() < 0.45) {
              const pad = new THREE.Mesh(
                new THREE.PlaneGeometry(11, 11),
                new THREE.MeshStandardMaterial({ map: this.textures.helipadMap, roughness: 0.78 })
              );
              pad.rotation.x = -Math.PI / 2;
              pad.position.set(bx, topY + 0.08, bz);
              this.scene.add(pad);
            }
          }
        }

        // Instanced rooftop HVAC mechanical units
        if (topY < 160 && rand() < 0.75) {
          for (let h = 0; h < 2; h++) {
            dummy.position.set(bx + (rand() - 0.5) * (topW - 5), topY + 0.9, bz + (rand() - 0.5) * (topD - 5));
            dummy.rotation.set(0, 0, 0);
            dummy.scale.set(2.4 + rand() * 2.2, 1.4 + rand() * 0.9, 2.2 + rand() * 2.0);
            dummy.updateMatrix();
            hvacBoxes.push(dummy.matrix.clone());
          }
        }

        // Building Rapier3D physics collider
        this.physics.addStaticBox(
          bx,
          baseY + bh * 0.5,
          bz,
          bw * 0.5,
          bh * 0.5,
          bd * 0.5,
          { kind: 'building', id: `bldg_${block.gx}_${block.gz}_${sIdx}`, material: 'concrete' },
          0.7,
          this.worldMask
        );

        BUILDING_FOOTPRINTS.push({ x: bx, z: bz, w: bw, d: bd, h: bh, color: '#64748b' });
      });
    }

    if (hvacBoxes.length > 0) {
      const hvacMat = new THREE.MeshStandardMaterial({
        color: 0x6b727a,
        map: this.textures.concreteMap,
        roughness: 0.72,
        metalness: 0.35,
      });
      const hvacInst = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), hvacMat, hvacBoxes.length);
      hvacBoxes.forEach((m, i) => hvacInst.setMatrixAt(i, m));
      hvacInst.instanceMatrix.needsUpdate = true;
      this.scene.add(hvacInst);
    }
  }

  /**
   * Builds iconic San Francisco "Painted Ladies" colorful Victorian row houses stepped along sloped hills!
   */
  private buildVictorianBlock(
    block: CityBlock,
    gableRoofMat: THREE.MeshStandardMaterial,
    stoneMat: THREE.MeshStandardMaterial,
    rand: () => number
  ): void {
    const rows = [-20, 20];
    const cols = [-24, -12, 0, 12, 24];

    for (const dz of rows) {
      for (let ci = 0; ci < cols.length; ci++) {
        const hx = block.cx + cols[ci];
        const hz = block.cz + dz;
        const baseY = getTerrainHeight(hx, hz) + WORLD.SIDEWALK_HEIGHT;
        const hw = 10.2;
        const hd = 18.5;
        const hh = 11.2 + (ci % 3) * 1.4 + rand() * 1.6;
        const vMat = this.victorianMaterials[(block.gx + block.gz + ci) % this.victorianMaterials.length];

        // Stone retaining foundation down into the hillside so stepped row houses never float
        const base = new THREE.Mesh(new THREE.BoxGeometry(hw + 0.3, 12, hd + 0.3), stoneMat);
        base.position.set(hx, baseY - 5.8, hz);
        this.scene.add(base);

        // Victorian clapboard body
        const body = new THREE.Mesh(new THREE.BoxGeometry(hw, hh, hd), vMat);
        body.position.set(hx, baseY + hh * 0.5, hz);
        body.castShadow = true;
        body.receiveShadow = true;
        this.scene.add(body);

        // Projecting front bay window box + Victorian front stoop stairs
        const faceSign = dz < 0 ? -1 : 1;
        const bay = new THREE.Mesh(new THREE.BoxGeometry(hw * 0.56, hh * 0.78, 1.8), vMat);
        bay.position.set(hx, baseY + hh * 0.45, hz + faceSign * (hd * 0.5 + 0.8));
        this.scene.add(bay);
        this.districtDetails.queueVictorianStoop(hx, baseY, hz + faceSign * (hd * 0.5 + 1.6), faceSign > 0 ? 0 : Math.PI);
        if (ci === 0 || ci === cols.length - 1) {
          this.districtDetails.queueDistrictLamp('globe', hx, baseY, hz + faceSign * (hd * 0.5 + 3.4));
        }

        // Pitched gable roof prism
        const roofH = 3.2;
        const roof = new THREE.Mesh(new THREE.ConeGeometry(hw * 0.74, roofH, 4), gableRoofMat);
        roof.rotation.y = Math.PI * 0.25;
        roof.scale.set(1.0, 1.0, hd / hw);
        roof.position.set(hx, baseY + hh + roofH * 0.5, hz);
        roof.castShadow = true;
        this.scene.add(roof);

        this.physics.addStaticBox(
          hx,
          baseY + hh * 0.5,
          hz,
          hw * 0.5,
          hh * 0.5,
          hd * 0.5,
          { kind: 'building', id: `vic_${block.gx}_${block.gz}_${dz}_${ci}`, material: 'wood' },
          0.7,
          this.worldMask
        );
      }
    }

    // Lush hillside cypress/pine trees in the Victorian block courtyard
    for (const tx of [-18, 0, 18]) {
      const px = block.cx + tx;
      const pz = block.cz;
      this.treePlacements.push({
        x: px,
        y: getTerrainHeight(px, pz) + WORLD.SIDEWALK_HEIGHT,
        z: pz,
        scale: 0.95 + rand() * 0.4,
        kind: rand() < 0.5 ? 'cypress' : 'pine',
      });
    }
  }

  private buildBrickPlaza(block: CityBlock, stoneMat: THREE.MeshStandardMaterial): void {
    const cx = block.cx;
    const cz = block.cz;
    const baseY = getTerrainHeight(cx, cz) + WORLD.SIDEWALK_HEIGHT;

    const basin = new THREE.Mesh(new THREE.CylinderGeometry(8.5, 9.2, 1.1, 20), stoneMat);
    basin.position.set(cx, baseY + 0.55, cz);
    basin.castShadow = true;
    basin.receiveShadow = true;
    this.scene.add(basin);

    const water = new THREE.Mesh(
      new THREE.CylinderGeometry(7.7, 7.7, 0.25, 20),
      new THREE.MeshPhysicalMaterial({ color: 0x0ea5e9, roughness: 0.08, clearcoat: 1.0, metalness: 0.1 })
    );
    water.position.set(cx, baseY + 0.96, cz);
    this.scene.add(water);

    const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 2.0, 4.4, 12), stoneMat);
    spire.position.set(cx, baseY + 2.3, cz);
    spire.castShadow = true;
    this.scene.add(spire);

    this.fountainCenters.push(new THREE.Vector3(cx, baseY + 4.5, cz));

    this.physics.addStaticBox(
      cx,
      baseY + 0.6,
      cz,
      8.6,
      0.6,
      8.6,
      { kind: 'building', id: `plaza_fountain_${block.gx}_${block.gz}`, material: 'concrete' },
      0.8,
      this.worldMask
    );

    // Corner planters with palms
    for (const [dx, dz] of [
      [-22, -22],
      [22, -22],
      [-22, 22],
      [22, 22],
    ]) {
      const px = cx + dx;
      const pz = cz + dz;
      this.palmPlacements.push({
        x: px,
        y: getTerrainHeight(px, pz) + WORLD.SIDEWALK_HEIGHT,
        z: pz,
        scale: 1.15,
        yaw: dx * 0.2,
        lean: 0.05,
      });
    }
  }

  private buildBeachAndPier(): void {
    const sandGeo = new THREE.PlaneGeometry(130, 820, 14, 48);
    sandGeo.rotateX(-Math.PI / 2);
    const pos = sandGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const wx = pos.getX(i) - 462;
      const wz = pos.getZ(i);
      const t = THREE.MathUtils.clamp((WORLD.BEACH_BOARDWALK_X - wx) / 68, 0, 1);
      pos.setY(i, 0.14 * (1 - t) + (WORLD.OCEAN_LEVEL - 1.8) * t + Math.sin(wz * 0.035) * 0.14);
    }
    sandGeo.computeVertexNormals();
    const sandMat = new THREE.MeshStandardMaterial({
      map: this.textures.sandMap,
      bumpMap: this.textures.sandBump,
      bumpScale: 0.12,
      roughness: 0.94,
    });
    const sandMesh = new THREE.Mesh(sandGeo, sandMat);
    sandMesh.position.set(-462, 0, 0);
    sandMesh.receiveShadow = true;
    this.scene.add(sandMesh);

    this.physics.addStaticBox(
      -445,
      -0.6,
      0,
      45,
      0.6,
      405,
      { kind: 'ground', id: 'ocean_beach_sand', material: 'sand' },
      1.1,
      this.worldMask
    );

    // Wooden boardwalk along Ocean Beach
    const boardMat = new THREE.MeshStandardMaterial({ map: this.textures.boardwalkMap, roughness: 0.86 });
    const boardwalk = new THREE.Mesh(new THREE.BoxGeometry(10, 0.35, 790), boardMat);
    boardwalk.position.set(WORLD.BEACH_BOARDWALK_X, 0.22, 0);
    boardwalk.receiveShadow = true;
    this.scene.add(boardwalk);

    // Oceanfront palm promenade
    const rand = seeded(8842);
    for (let z = -360; z <= 360; z += 26) {
      this.palmPlacements.push({
        x: WORLD.BEACH_BOARDWALK_X - 7,
        y: 0.1,
        z,
        scale: 1.0 + rand() * 0.35,
        yaw: rand() * Math.PI * 2,
        lean: 0.08 + rand() * 0.1,
      });
    }

    // Long wooden pier extending into the Pacific + animated Ferris Wheel
    const pierZ = -48;
    const pierLen = 148;
    const pierDeck = new THREE.Mesh(new THREE.BoxGeometry(pierLen, 0.7, 18), boardMat);
    pierDeck.position.set(-478, 3.2, pierZ);
    pierDeck.castShadow = true;
    pierDeck.receiveShadow = true;
    this.scene.add(pierDeck);

    this.physics.addStaticBox(
      -478,
      3.2,
      pierZ,
      pierLen * 0.5,
      0.35,
      9,
      { kind: 'ground', id: 'ocean_pier', material: 'wood' },
      0.95,
      this.worldMask
    );

    // Pier wooden pilings
    const pileMat = new THREE.MeshStandardMaterial({ color: 0x4c3b2a, roughness: 0.95 });
    const pileGeo = new THREE.CylinderGeometry(0.35, 0.4, 8.5, 6);
    const piles = new THREE.InstancedMesh(pileGeo, pileMat, 24);
    const d = new THREE.Object3D();
    let pi = 0;
    for (let x = -414; x >= -544; x -= 12) {
      for (const side of [-7.5, 7.5]) {
        if (pi >= 24) break;
        d.position.set(x, -1.0, pierZ + side);
        d.updateMatrix();
        piles.setMatrixAt(pi++, d.matrix);
      }
    }
    piles.instanceMatrix.needsUpdate = true;
    this.scene.add(piles);

    // Illuminated Pier Ferris Wheel
    const wheelGroup = new THREE.Group();
    const wheelMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, metalness: 0.4, roughness: 0.35 });
    const rim = new THREE.Mesh(new THREE.TorusGeometry(15.5, 0.45, 8, 28), wheelMat);
    wheelGroup.add(rim);
    const neonRimMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0x38bdf8).multiplyScalar(1.8) });
    this.emissiveCrownMats.push(neonRimMat);
    const neonRim = new THREE.Mesh(new THREE.TorusGeometry(15.0, 0.16, 6, 28), neonRimMat);
    wheelGroup.add(neonRim);

    const gondolaColors = [0xef4444, 0xf59e0b, 0x10b981, 0x3b82f6, 0xec4899, 0x8b5cf6];
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const spoke = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 31, 5), wheelMat);
      spoke.rotation.z = a;
      wheelGroup.add(spoke);
      const pod = new THREE.Mesh(
        new THREE.BoxGeometry(1.9, 2.2, 1.9),
        new THREE.MeshStandardMaterial({ color: gondolaColors[i % gondolaColors.length], roughness: 0.4 })
      );
      pod.position.set(Math.cos(a) * 15.5, Math.sin(a) * 15.5, 0);
      wheelGroup.add(pod);
    }
    wheelGroup.position.set(-530, 21.5, pierZ);
    this.scene.add(wheelGroup);
    this.ferrisWheel = wheelGroup;

    // A-frame support legs for Ferris wheel
    for (const side of [-2.4, 2.4]) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.55, 20, 6), wheelMat);
      leg.position.set(-530, 12.5, pierZ + side);
      this.scene.add(leg);
    }
  }

  private buildCoastalHighway(): void {
    const hwyX = WORLD.HIGHWAY_X; // 432
    const hwyY = WORLD.HIGHWAY_Y; // 10.5
    const hwyW = WORLD.HIGHWAY_WIDTH;
    const hwyLen = 780;

    const concreteMat = new THREE.MeshStandardMaterial({
      map: this.textures.concreteMap,
      bumpMap: this.textures.concreteBump,
      bumpScale: 0.08,
      roughness: 0.88,
      color: 0x8c9094,
    });
    const hwyRoadMat = this.createWetAsphaltMaterial(this.textures.road.map, 1, 24);

    const deck = new THREE.Mesh(new THREE.BoxGeometry(hwyW, 1.1, hwyLen), [
      concreteMat,
      concreteMat,
      hwyRoadMat,
      concreteMat,
      concreteMat,
      concreteMat,
    ]);
    deck.position.set(hwyX, hwyY, 0);
    deck.castShadow = true;
    deck.receiveShadow = true;
    this.scene.add(deck);

    this.physics.addStaticBox(
      hwyX,
      hwyY,
      0,
      hwyW * 0.5,
      0.55,
      hwyLen * 0.5,
      { kind: 'ground', id: 'embarcadero_skyway', material: 'asphalt' },
      1.05,
      this.worldMask
    );

    // Instanced concrete support piers
    const pierGeo = new THREE.BoxGeometry(2.4, hwyY + 3, 2.4);
    const pierCount = 16 * 2;
    const piers = new THREE.InstancedMesh(pierGeo, concreteMat, pierCount);
    const d = new THREE.Object3D();
    let idx = 0;
    for (let z = -360; z <= 360; z += 48) {
      if (idx + 2 > pierCount) break;
      for (const ox of [-7.2, 7.2]) {
        d.position.set(hwyX + ox, (hwyY - 3) * 0.5, z);
        d.updateMatrix();
        piers.setMatrixAt(idx++, d.matrix);
      }
    }
    piers.instanceMatrix.needsUpdate = true;
    this.scene.add(piers);

    // Overhead highway directional gantry sign
    const signTex = this.textures.makeHighwaySignTexture('BAY SKYWAY 101', 'GOLDEN GATE · SFO · PORT', '↑');
    const signBoard = new THREE.Mesh(
      new THREE.BoxGeometry(14, 4.4, 0.4),
      new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.45 })
    );
    signBoard.position.set(hwyX, hwyY + 7.2, 48);
    this.scene.add(signBoard);
  }

  /**
   * Sculpted Marin Headlands coastal bluffs & grassy hills across the Golden Gate Strait
   * framing the Northern Military Base plateau (Y = 28m) + giant "SAN SOLIS" sign.
   */
  private buildMarinBluffsAndSign(): void {
    const w = 1420;
    const d = 760;
    const cx = 20;
    const cz = -1260;
    const geo = new THREE.PlaneGeometry(w, d, 84, 52);
    geo.rotateX(-Math.PI / 2);

    const pos = geo.attributes.position as THREE.BufferAttribute;
    const colors = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) {
      const wx = cx + pos.getX(i);
      const wz = cz + pos.getZ(i);
      const h = getMarinBluffHeight(wx, wz);
      pos.setY(i, h);

      // Blend rocky Marin chert cliff color on lower steep slopes with coastal grass on upper hills
      const grassT = THREE.MathUtils.clamp((h - 14) / 26, 0, 1);
      colors[i * 3] = THREE.MathUtils.lerp(0.62, 0.85, grassT);
      colors[i * 3 + 1] = THREE.MathUtils.lerp(0.52, 0.92, grassT);
      colors[i * 3 + 2] = THREE.MathUtils.lerp(0.44, 0.68, grassT);
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();

    const bluffMat = new THREE.MeshStandardMaterial({
      map: this.textures.grass.map,
      bumpMap: this.textures.cliff.bumpMap,
      bumpScale: 0.25,
      roughnessMap: this.textures.grass.roughnessMap,
      vertexColors: true,
      roughness: 0.94,
    });
    const bluffMesh = new THREE.Mesh(geo, bluffMat);
    bluffMesh.position.set(cx, 0, cz);
    bluffMesh.receiveShadow = true;
    this.scene.add(bluffMesh);

    // Rapier3D trimesh collider for Marin Headlands bluffs
    const verts = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) {
      verts[i * 3] = cx + pos.getX(i);
      verts[i * 3 + 1] = pos.getY(i);
      verts[i * 3 + 2] = cz + pos.getZ(i);
    }
    const idxAttr = geo.index!;
    const indices = new Uint32Array(idxAttr.count);
    for (let i = 0; i < idxAttr.count; i++) indices[i] = idxAttr.getX(i);
    const col = this.physics.world.createCollider(
      RAPIER.ColliderDesc.trimesh(verts, indices).setFriction(1.0).setCollisionGroups(this.worldMask)
    );
    this.physics.registerCollider(col, { kind: 'ground', id: 'marin_headlands_bluffs', material: 'sand' });

    // Scatter hillside pine & cypress trees on the Marin Headlands ridges (outside military airfield)
    const rand = seeded(1937);
    for (let i = 0; i < 140; i++) {
      const tx = cx + (rand() - 0.5) * 1040;
      const tz = cz + (rand() - 0.5) * 580;
      if (
        tx > WORLD.MILITARY_MIN_X - 25 &&
        tx < WORLD.MILITARY_MAX_X + 25 &&
        tz > WORLD.MILITARY_MIN_Z - 25 &&
        tz < WORLD.MILITARY_MAX_Z + 25
      ) {
        continue;
      }
      const ty = getMarinBluffHeight(tx, tz);
      if (ty > 16) {
        this.treePlacements.push({
          x: tx,
          y: ty - 0.3,
          z: tz,
          scale: 1.2 + rand() * 0.85,
          kind: rand() < 0.55 ? 'pine' : 'cypress',
        });
      }
    }

    // Iconic illuminated "SAN SOLIS" hillside landmark sign on the western Marin Headlands peak
    this.signMaterial = new THREE.MeshStandardMaterial({
      color: 0xf8fafc,
      emissive: new THREE.Color(0xfff1d0),
      emissiveIntensity: 0.2,
      roughness: 0.45,
    });
    const text = 'SAN SOLIS';
    let cursorX = -435;
    const signZ = -1045;
    for (const ch of text) {
      const pattern = LETTER_PATTERNS[ch] ?? LETTER_PATTERNS[' '];
      const rows = pattern.length;
      const cols = pattern[0].length;
      const baseH = getMarinBluffHeight(cursorX + 4, signZ);
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          if (pattern[r][c] !== '1') continue;
          const blk = new THREE.Mesh(new THREE.BoxGeometry(3.2, 3.2, 1.4), this.signMaterial);
          blk.position.set(cursorX + c * 3.4, baseH + (rows - 1 - r) * 3.4 + 2.4, signZ);
          blk.castShadow = true;
          this.scene.add(blk);
        }
      }
      cursorX += cols * 3.4 + 3.2;
    }
  }

  private buildStreetProps(): void {
    const coords = WORLD.ROAD_COORDS;
    const rand = seeded(9182);

    // Streetlamps & traffic lights at key intersections (batched & distance-culled inside DestructibleManager)
    for (const inter of INTERSECTIONS) {
      const y = getTerrainHeight(inter.x, inter.z);
      const offX = getStreetWidth(inter.x, 'x') * 0.5 + 1.8;
      const offZ = getStreetWidth(inter.z, 'z') * 0.5 + 1.8;
      if (inter.isBoulevard || (inter.ix % 2 === 0 && inter.iz % 2 === 0)) {
        this.destructibles.addTrafficLight(inter.x + offX, y, inter.z + offZ, 0, 'ns');
        this.destructibles.addTrafficLight(inter.x - offX, y, inter.z - offZ, Math.PI, 'ns');
      }
      if ((inter.ix + inter.iz) % 2 === 0) {
        this.destructibles.addStreetlamp(inter.x - offX, y, inter.z + offZ, 0);
      }
    }

    // Fire hydrants, glass bus shelters, explosive barrels & crates along Market St & central avenues
    for (let i = 1; i < coords.length - 1; i++) {
      const mx = (coords[i] + coords[i + 1]) * 0.5;
      const yMarket = getTerrainHeight(mx, 14);
      this.destructibles.addHydrant(mx - 16, yMarket + WORLD.SIDEWALK_HEIGHT, 13.8);
      this.destructibles.addBusShelter(mx + 6, yMarket + WORLD.SIDEWALK_HEIGHT, 14.5, 0);
      if (i % 2 === 0) {
        this.destructibles.addHydrant(mx + 14, getTerrainHeight(mx + 14, -13.8) + WORLD.SIDEWALK_HEIGHT, -13.8);
      }
    }

    // Extra interactive destructible barrels & crates near plazas & Chinatown alleys
    for (let k = 0; k < 14; k++) {
      const bx = -160 + k * 28;
      const bz = rand() < 0.5 ? 16.5 : -16.5;
      const by = getTerrainHeight(bx, bz) + WORLD.SIDEWALK_HEIGHT;
      if (k % 2 === 0) this.destructibles.addBarrel(bx, by, bz);
      else this.destructibles.addCrate(bx, by, bz);
    }
  }

  private finalizeInstancedFoliage(): void {
    const dummy = new THREE.Object3D();

    // 1. Palm trees (trunk + frond canopy in 2 draw calls)
    if (this.palmPlacements.length > 0) {
      const trunkGeo = new THREE.CylinderGeometry(0.18, 0.36, 9.5, 6);
      trunkGeo.translate(0, 4.75, 0);
      const trunkMat = new THREE.MeshStandardMaterial({ color: 0x6f5842, roughness: 0.94 });
      const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, this.palmPlacements.length);
      trunks.castShadow = true;

      const crownGeo = new THREE.ConeGeometry(3.4, 2.2, 7);
      crownGeo.translate(0, 9.6, 0);
      const crownMat = new THREE.MeshStandardMaterial({ color: 0x2e6f40, roughness: 0.82 });
      const crowns = new THREE.InstancedMesh(crownGeo, crownMat, this.palmPlacements.length);
      crowns.castShadow = true;

      this.palmPlacements.forEach((p, i) => {
        dummy.position.set(p.x, p.y, p.z);
        dummy.rotation.set(p.lean, p.yaw, 0);
        dummy.scale.setScalar(p.scale);
        dummy.updateMatrix();
        trunks.setMatrixAt(i, dummy.matrix);
        crowns.setMatrixAt(i, dummy.matrix);
      });
      trunks.instanceMatrix.needsUpdate = true;
      crowns.instanceMatrix.needsUpdate = true;
      this.scene.add(trunks, crowns);
    }

    // 2. Cypress & Pine hillside trees (2 draw calls)
    if (this.treePlacements.length > 0) {
      const trunkGeo = new THREE.CylinderGeometry(0.24, 0.42, 4.2, 6);
      trunkGeo.translate(0, 2.1, 0);
      const trunkMat = new THREE.MeshStandardMaterial({ color: 0x523c2c, roughness: 0.95 });
      const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, this.treePlacements.length);

      const foliageGeo = new THREE.ConeGeometry(2.6, 8.8, 7);
      foliageGeo.translate(0, 7.2, 0);
      const foliageMat = new THREE.MeshStandardMaterial({ color: 0x2a5436, roughness: 0.88 });
      const foliage = new THREE.InstancedMesh(foliageGeo, foliageMat, this.treePlacements.length);
      foliage.castShadow = true;

      this.treePlacements.forEach((t, i) => {
        dummy.position.set(t.x, t.y, t.z);
        dummy.rotation.set(0, i * 1.1, 0);
        const sx = t.kind === 'cypress' ? t.scale * 0.62 : t.scale * 1.15;
        dummy.scale.set(sx, t.scale, sx);
        dummy.updateMatrix();
        trunks.setMatrixAt(i, dummy.matrix);
        foliage.setMatrixAt(i, dummy.matrix);
      });
      trunks.instanceMatrix.needsUpdate = true;
      foliage.instanceMatrix.needsUpdate = true;
      this.scene.add(trunks, foliage);
    }
  }

  public update(dt: number, sky: SkyAtmosphere, vfx: VfxSystem, cameraPos: THREE.Vector3): void {
    this.elapsed += dt;

    // Nighttime building window & storefront illumination
    const windowEmissive = sky.nightFactor * 1.35;
    for (const m of this.facadeMaterials) m.emissiveIntensity = windowEmissive;
    for (const m of this.brickMaterials) m.emissiveIntensity = windowEmissive * 0.95;
    for (const m of this.stuccoMaterials) m.emissiveIntensity = windowEmissive * 0.95;
    for (const m of this.victorianMaterials) m.emissiveIntensity = windowEmissive * 1.05;

    this.storefronts.update(sky.nightFactor);
    this.districtDetails.update(dt, sky, vfx, cameraPos);

    if (this.signMaterial) {
      this.signMaterial.emissiveIntensity = 0.25 + sky.nightFactor * 1.65;
    }

    // Rotate ocean pier Ferris wheel
    if (this.ferrisWheel) {
      this.ferrisWheel.rotation.z += dt * 0.18;
    }

    // Blink supertall aviation beacons
    const blink = Math.sin(this.elapsed * 3.4) > 0.2;
    for (const b of this.beaconMeshes) {
      b.visible = blink || sky.nightFactor < 0.2;
    }

    // Subtle plaza fountain mist particles when camera is near
    for (const fc of this.fountainCenters) {
      if (cameraPos.distanceToSquared(fc) < 130 * 130 && Math.random() < dt * 16) {
        vfx.spawnWaterSpray(fc);
      }
    }
  }
}
