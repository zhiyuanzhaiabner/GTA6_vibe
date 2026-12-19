import * as THREE from 'three';
import { COLLISION_GROUPS, WORLD, makeCollisionGroups } from '../core/config';
import { PhysicsWorld, RAPIER } from '../core/physics';
import type { TextureLibrary } from '../core/textures';
import type { GraphicsPreset } from '../core/types';
import {
  COUNTRYSIDE_PADS,
  CURVED_ROADS,
  type PolylineRoad,
  distanceToRoadPolylines,
  getTerrainHeight,
  isOnAnyRoad,
} from './cityLayout';
import type { TreeLibrary, TreeSpeciesId } from './treeLibrary';

interface BarnSpec {
  id: string;
  name: string;
  styleSignature: string;
  x: number;
  z: number;
  rotY: number;
  footprintRadius: number;
}

interface VineyardPlot {
  id: string;
  cx: number;
  cz: number;
  width: number;
  depth: number;
  rotY: number;
  rowSpacing: number;
}

interface FarmhouseSpec {
  id: string;
  x: number;
  z: number;
  rotY: number;
  wallColor: number;
  roofColor: number;
  trimColor: number;
  style: 'gabled-wrap' | 'two-story' | 'l-ranch' | 'stone-cottage';
}

const COUNTRY_ROAD_IDS = new Set([
  'hwy101_countryside',
  'sonoma_spur_w',
  'napa_ridge_e',
  'vineyard_dirt_1',
  'vineyard_dirt_2',
]);

const BARN_SPECS: readonly BarnSpec[] = [
  {
    id: 'barn_classic_gambrel',
    name: 'Red Gambrel Dairy Barn',
    styleSignature: 'gambrel-concrete-silo-pulley-hood',
    x: -310,
    z: -2960,
    rotY: 0.35,
    footprintRadius: 20,
  },
  {
    id: 'barn_monitor_raised',
    name: 'Timber Monitor Barn',
    styleSignature: 'monitor-clerestory-tractor-leanto',
    x: -1140,
    z: -2900,
    rotY: -0.42,
    footprintRadius: 22,
  },
  {
    id: 'barn_gothic_arch',
    name: 'Gothic Arch Timber Barn',
    styleSignature: 'gothic-arch-stone-base-twin-vents',
    x: -1480,
    z: -3680,
    rotY: 0.78,
    footprintRadius: 21,
  },
  {
    id: 'barn_octagonal_round',
    name: 'Sonoma Octagonal Press Barn',
    styleSignature: 'octagonal-two-tier-lantern-porch',
    x: -320,
    z: -3780,
    rotY: 0.15,
    footprintRadius: 19,
  },
  {
    id: 'barn_saltbox_bank',
    name: 'Saltbox Bank Barn',
    styleSignature: 'saltbox-asymmetric-stone-cellar-ramp',
    x: 1140,
    z: -2980,
    rotY: -0.55,
    footprintRadius: 23,
  },
  {
    id: 'barn_l_shaped_stable',
    name: 'Whitewashed L-Shaped Stable',
    styleSignature: 'l-shaped-whitewash-dutch-doors-corral',
    x: 1620,
    z: -3420,
    rotY: -1.2,
    footprintRadius: 25,
  },
  {
    id: 'barn_stone_winery',
    name: 'Napa Fieldstone Barrel Barn',
    styleSignature: 'fieldstone-timber-barrel-arch-pergola',
    x: 506,
    z: -3294,
    rotY: 0.22,
    footprintRadius: 21,
  },
  {
    id: 'barn_twin_gable_dutch',
    name: 'Twin-Gable Dutch Hay Barn',
    styleSignature: 'twin-gable-wagon-breezeway-windmill',
    x: 640,
    z: -3720,
    rotY: 0.48,
    footprintRadius: 26,
  },
];

const VINEYARD_PLOTS: readonly VineyardPlot[] = [
  { id: 'vine_sonoma_north', cx: -150, cz: -3640, width: 150, depth: 108, rotY: 0.14, rowSpacing: 8.5 },
  { id: 'vine_sonoma_valley', cx: -120, cz: -3160, width: 160, depth: 116, rotY: -0.09, rowSpacing: 8.5 },
  { id: 'vine_napa_south', cx: 760, cz: -3015, width: 145, depth: 96, rotY: 0.08, rowSpacing: 8.5 },
  { id: 'vine_napa_terrace', cx: 860, cz: -3470, width: 160, depth: 104, rotY: -0.11, rowSpacing: 8.5 },
  { id: 'vine_sonoma_west', cx: -1340, cz: -3420, width: 145, depth: 102, rotY: 0.24, rowSpacing: 9.0 },
  { id: 'vine_mayacamas', cx: -560, cz: -4080, width: 140, depth: 92, rotY: -0.07, rowSpacing: 9.0 },
];

const FARMHOUSE_SPECS: readonly FarmhouseSpec[] = [
  {
    id: 'farmhouse_solis_estate',
    x: 438,
    z: -3308,
    rotY: 0.2,
    wallColor: 0xeee6d6,
    roofColor: 0x4b433c,
    trimColor: 0xf7f5f0,
    style: 'gabled-wrap',
  },
  {
    id: 'farmhouse_sonoma_ranch',
    x: -1086,
    z: -2948,
    rotY: -0.38,
    wallColor: 0xd9cdb8,
    roofColor: 0x5c3c31,
    trimColor: 0xf4efe6,
    style: 'l-ranch',
  },
  {
    id: 'farmhouse_west_cottage',
    x: -1526,
    z: -3614,
    rotY: 0.85,
    wallColor: 0x9b9588,
    roofColor: 0x3b4448,
    trimColor: 0xe9e4da,
    style: 'stone-cottage',
  },
  {
    id: 'farmhouse_napa_manor',
    x: 1188,
    z: -3044,
    rotY: -0.62,
    wallColor: 0xe8e2d0,
    roofColor: 0x454a42,
    trimColor: 0xffffff,
    style: 'two-story',
  },
];

function makeRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function makeCanvasTexture(
  w: number,
  h: number,
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void,
  opts?: { repeatX?: number; repeatY?: number; srgb?: boolean; clamp?: boolean }
): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  draw(ctx, w, h);
  const tex = new THREE.CanvasTexture(c);
  const wrap = opts?.clamp ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
  tex.wrapS = wrap;
  tex.wrapT = wrap;
  tex.repeat.set(opts?.repeatX ?? 1, opts?.repeatY ?? 1);
  tex.colorSpace = opts?.srgb === false ? THREE.NoColorSpace : THREE.SRGBColorSpace;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

export class CountrysideBuilder {
  public readonly occupiedFootprints: Array<{ x: number; z: number; r: number }> = [];

  private scene: THREE.Scene;
  private physics: PhysicsWorld;
  private textures: TextureLibrary;
  private treeLibrary?: TreeLibrary;
  private worldMask: number;

  private shadowMeshes: THREE.Object3D[] = [];
  private windmillRotors: THREE.Object3D[] = [];

  private vineCanopyMesh?: THREE.InstancedMesh;
  private vinePostMesh?: THREE.InstancedMesh;
  private vineWireMesh?: THREE.InstancedMesh;
  private vineTrunkMesh?: THREE.InstancedMesh;
  private vineCanopyFull = 0;
  private vinePostFull = 0;
  private vineWireFull = 0;
  private vineTrunkFull = 0;

  private fencePostMesh?: THREE.InstancedMesh;
  private fenceRailMesh?: THREE.InstancedMesh;
  private fencePostFull = 0;
  private fenceRailFull = 0;

  private builtBarnIds: string[] = [];
  private uniqueBarnStyleCount = 0;
  private vineyardRowCount = 0;
  private farmhouseCount = 0;

  // Shared materials cached for countryside structures
  private stoneMat: THREE.MeshStandardMaterial;
  private roofShingleMat: THREE.MeshStandardMaterial;
  private roofMetalMat: THREE.MeshStandardMaterial;
  private whiteTrimMat: THREE.MeshStandardMaterial;
  private darkTimberMat: THREE.MeshStandardMaterial;
  private warmGlassMat: THREE.MeshStandardMaterial;
  private siloConcreteMat: THREE.MeshStandardMaterial;
  private hayStrawMat: THREE.MeshStandardMaterial;
  private countryAsphaltTex: THREE.CanvasTexture;

  constructor(
    scene: THREE.Scene,
    physics: PhysicsWorld,
    textures: TextureLibrary,
    treeLibrary?: TreeLibrary
  ) {
    this.scene = scene;
    this.physics = physics;
    this.textures = textures;
    this.treeLibrary = treeLibrary;
    this.worldMask = makeCollisionGroups(COLLISION_GROUPS.WORLD, 0xffff);

    this.stoneMat = new THREE.MeshStandardMaterial({
      map: this.createFieldstoneTexture(),
      roughness: 0.94,
      metalness: 0.04,
    });
    this.roofShingleMat = new THREE.MeshStandardMaterial({
      map: this.createRoofShingleTexture(),
      color: 0x5c534c,
      roughness: 0.9,
      metalness: 0.05,
    });
    this.roofMetalMat = new THREE.MeshStandardMaterial({
      map: textures.corrugatedMetal.map,
      bumpMap: textures.corrugatedMetal.bumpMap,
      bumpScale: 0.14,
      roughnessMap: textures.corrugatedMetal.roughnessMap,
      color: 0xc2c8ce,
      roughness: 0.56,
      metalness: 0.62,
    });
    this.whiteTrimMat = new THREE.MeshStandardMaterial({
      color: 0xf4f0e8,
      roughness: 0.78,
    });
    this.darkTimberMat = new THREE.MeshStandardMaterial({
      map: textures.barnWoodMaps[5],
      color: 0x8e7968,
      roughness: 0.92,
    });
    this.warmGlassMat = new THREE.MeshStandardMaterial({
      color: 0x26323d,
      emissive: new THREE.Color(0xffc978),
      emissiveIntensity: 0.35,
      roughness: 0.22,
      metalness: 0.4,
    });
    this.siloConcreteMat = new THREE.MeshStandardMaterial({
      map: textures.concreteMap,
      bumpMap: textures.concreteBump,
      bumpScale: 0.1,
      roughnessMap: textures.concreteRoughness,
      color: 0xc9c6be,
      roughness: 0.88,
    });
    this.hayStrawMat = new THREE.MeshStandardMaterial({
      map: this.createStrawTexture(),
      roughness: 0.96,
    });
    this.countryAsphaltTex = this.createCountryAsphaltTexture();

    this.registerOccupiedFootprints();
    this.buildTerrain();
    this.buildCountryRoadsAndSignage();
    this.buildVineyardsAndOrchards();
    this.buildAllBarns();
    this.buildFarmhouses();
    this.buildFencesAndHayProps();
    this.buildDinerPadAndSign();
  }

  private registerOccupiedFootprints(): void {
    for (const b of BARN_SPECS) {
      this.occupiedFootprints.push({ x: b.x, z: b.z, r: b.footprintRadius + 6 });
    }
    for (const f of FARMHOUSE_SPECS) {
      this.occupiedFootprints.push({ x: f.x, z: f.z, r: 18 });
    }
    for (const p of VINEYARD_PLOTS) {
      this.occupiedFootprints.push({
        x: p.cx,
        z: p.cz,
        r: Math.hypot(p.width, p.depth) * 0.5 + 4,
      });
    }
    for (const pad of COUNTRYSIDE_PADS) {
      this.occupiedFootprints.push({
        x: pad.x,
        z: pad.z,
        r: pad.radius + (pad.id === 'hwy101_diner' ? 10 : 6),
      });
    }
  }

  private createCountryAsphaltTexture(): THREE.CanvasTexture {
    const rng = makeRng(10145);
    return makeCanvasTexture(256, 256, (ctx, w, h) => {
      ctx.fillStyle = '#33363b';
      ctx.fillRect(0, 0, w, h);
      const img = ctx.getImageData(0, 0, w, h);
      for (let i = 0; i < w * h; i++) {
        const g = (rng() - 0.5) * 26;
        const idx = i * 4;
        img.data[idx] = Math.min(255, Math.max(0, 52 + g));
        img.data[idx + 1] = Math.min(255, Math.max(0, 54 + g));
        img.data[idx + 2] = Math.min(255, Math.max(0, 58 + g));
        img.data[idx + 3] = 255;
      }
      ctx.putImageData(img, 0, 0);
      // Warm dusty gravel shoulder edges
      ctx.fillStyle = 'rgba(138, 122, 92, 0.35)';
      ctx.fillRect(0, 0, 12, h);
      ctx.fillRect(w - 12, 0, 12, h);
      // White shoulder fog lines
      ctx.fillStyle = 'rgba(232, 234, 236, 0.85)';
      ctx.fillRect(14, 0, 4, h);
      ctx.fillRect(w - 18, 0, 4, h);
      // Classic double yellow rural highway centerline
      ctx.fillStyle = '#e5b334';
      ctx.fillRect(w * 0.476, 0, 4, h);
      ctx.fillRect(w * 0.508, 0, 4, h);
    });
  }

  private createFieldstoneTexture(): THREE.CanvasTexture {
    const rng = makeRng(4589);
    return makeCanvasTexture(
      256,
      256,
      (ctx, w, h) => {
        ctx.fillStyle = '#736c62';
        ctx.fillRect(0, 0, w, h);
        const stones = ['#9e9484', '#867e72', '#a89b88', '#6f6a61', '#b4a894', '#7b7266'];
        for (let row = 0; row < 10; row++) {
          const y = row * (h / 10);
          const sh = h / 10 - 3;
          let x = (row % 2) * -18;
          while (x < w) {
            const sw = 28 + rng() * 26;
            ctx.fillStyle = stones[Math.floor(rng() * stones.length)];
            ctx.beginPath();
            ctx.roundRect(x + 2, y + 2, sw - 4, sh, 4);
            ctx.fill();
            x += sw;
          }
        }
      },
      { repeatX: 2, repeatY: 2 }
    );
  }

  private createRoofShingleTexture(): THREE.CanvasTexture {
    const rng = makeRng(7712);
    return makeCanvasTexture(
      256,
      256,
      (ctx, w, h) => {
        ctx.fillStyle = '#4e4842';
        ctx.fillRect(0, 0, w, h);
        for (let row = 0; row < 16; row++) {
          const y = row * 16;
          const off = (row % 2) * 16;
          for (let x = -16; x < w; x += 32) {
            const shade = 78 + (rng() - 0.5) * 28;
            ctx.fillStyle = `rgb(${Math.round(shade + 6)},${Math.round(shade)},${Math.round(shade - 6)})`;
            ctx.fillRect(x + off + 1, y + 1, 30, 14);
          }
        }
      },
      { repeatX: 3, repeatY: 2 }
    );
  }

  private createStrawTexture(): THREE.CanvasTexture {
    const rng = makeRng(9931);
    return makeCanvasTexture(
      128,
      128,
      (ctx, w, h) => {
        ctx.fillStyle = '#cbb05c';
        ctx.fillRect(0, 0, w, h);
        for (let i = 0; i < 240; i++) {
          const y = rng() * h;
          const x = rng() * w;
          const len = 10 + rng() * 28;
          ctx.strokeStyle = rng() < 0.5 ? '#dfca75' : '#9c8139';
          ctx.lineWidth = 1 + rng() * 1.4;
          ctx.beginPath();
          ctx.moveTo(x, y);
          ctx.lineTo(x + Math.cos(rng() * 0.4 - 0.2) * len, y + Math.sin(rng() * 0.4 - 0.2) * len);
          ctx.stroke();
        }
      },
      { repeatX: 2, repeatY: 2 }
    );
  }

  private createHighwaySignTexture(lines: string[], bgHex = '#15613b'): THREE.CanvasTexture {
    return makeCanvasTexture(
      512,
      256,
      (ctx, w, h) => {
        ctx.fillStyle = bgHex;
        ctx.fillRect(0, 0, w, h);
        ctx.strokeStyle = '#f8fafc';
        ctx.lineWidth = 10;
        ctx.strokeRect(14, 14, w - 28, h - 28);
        ctx.fillStyle = '#f8fafc';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        const step = h / (lines.length + 1);
        for (let i = 0; i < lines.length; i++) {
          ctx.font = i === 0 ? 'bold 54px sans-serif' : 'bold 38px sans-serif';
          ctx.fillText(lines[i], w * 0.5, step * (i + 1));
        }
      },
      { clamp: true }
    );
  }

  private isInsideVineyardPlot(x: number, z: number): boolean {
    for (const p of VINEYARD_PLOTS) {
      const dx = x - p.cx;
      const dz = z - p.cz;
      const c = Math.cos(-p.rotY);
      const s = Math.sin(-p.rotY);
      const lx = dx * c - dz * s;
      const lz = dx * s + dz * c;
      if (Math.abs(lx) < p.width * 0.5 && Math.abs(lz) < p.depth * 0.5) return true;
    }
    return false;
  }

  private buildTerrainPatch(
    minX: number,
    maxX: number,
    minZ: number,
    maxZ: number,
    segX: number,
    segZ: number,
    colliderId: string
  ): void {
    const w = maxX - minX;
    const d = maxZ - minZ;
    const cx = (minX + maxX) * 0.5;
    const cz = (minZ + maxZ) * 0.5;

    const geo = new THREE.PlaneGeometry(w, d, segX, segZ);
    geo.rotateX(-Math.PI / 2);

    const pos = geo.attributes.position as THREE.BufferAttribute;
    const uv = geo.attributes.uv as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const wx = cx + pos.getX(i);
      const wz = cz + pos.getZ(i);
      const h = getTerrainHeight(wx, wz);
      pos.setY(i, h);
      // Consistent world-space tiling across main countryside and Marin flanking strips
      uv.setXY(i, (wx + 2400) / 1400, (wz + 4400) / 1400);
    }
    geo.computeVertexNormals();

    const norm = geo.attributes.normal as THREE.BufferAttribute;
    const colors = new Float32Array(pos.count * 3);
    const cTmp = new THREE.Color();
    const cValleyGreen = new THREE.Color(0x88a25e);
    const cGoldenGrass = new THREE.Color(0xebd084);
    const cOliveRidge = new THREE.Color(0xa6b372);
    const cRock = new THREE.Color(0xa29584);
    const cSoil = new THREE.Color(0x6b533d);
    const cShoulder = new THREE.Color(0xcab48c);

    for (let i = 0; i < pos.count; i++) {
      const wx = cx + pos.getX(i);
      const wy = pos.getY(i);
      const wz = cz + pos.getZ(i);
      const ny = norm.getY(i);

      // Blend golden California oat grass on sunlit hills with olive/valley green in lower swales
      const altT = THREE.MathUtils.clamp((wy - 28) / 48, 0, 1);
      const patch = Math.sin(wx * 0.0045) * Math.cos(wz * 0.0042) * 0.5 + 0.5;
      cTmp.copy(cValleyGreen).lerp(cGoldenGrass, THREE.MathUtils.clamp(altT * 0.55 + patch * 0.55, 0, 1));
      if (wy > 62) {
        cTmp.lerp(cOliveRidge, THREE.MathUtils.clamp((wy - 62) / 36, 0, 0.55));
      }

      // Rocky Marin chert / coastal cliff faces on steep slopes or near waterline
      const steep = THREE.MathUtils.clamp((0.91 - ny) / 0.22, 0, 1);
      const coast = THREE.MathUtils.clamp((18 - wy) / 18, 0, 1);
      cTmp.lerp(cRock, Math.max(steep * 0.9, coast * 0.85));

      // Rich tilled loam beneath vineyard plots
      if (this.isInsideVineyardPlot(wx, wz)) {
        cTmp.lerp(cSoil, 0.65);
      }

      // Warm gravel shoulder blend flanking country roads & trails
      const { dist, road } = distanceToRoadPolylines(wx, wz);
      if (road && COUNTRY_ROAD_IDS.has(road.id) && dist < road.width * 0.5 + 12) {
        const st = 1 - THREE.MathUtils.clamp((dist - road.width * 0.5) / 12, 0, 1);
        cTmp.lerp(cShoulder, st * 0.68);
      }

      colors[i * 3] = cTmp.r;
      colors[i * 3 + 1] = cTmp.g;
      colors[i * 3 + 2] = cTmp.b;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

    const mat = new THREE.MeshStandardMaterial({
      map: this.textures.goldenGrass.map,
      bumpMap: this.textures.goldenGrass.bumpMap,
      bumpScale: 0.22,
      roughnessMap: this.textures.goldenGrass.roughnessMap,
      vertexColors: true,
      roughness: 0.95,
      metalness: 0.01,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.name = colliderId;
    mesh.position.set(cx, 0, cz);
    mesh.receiveShadow = true;
    this.scene.add(mesh);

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
    this.physics.registerCollider(col, { kind: 'ground', id: colliderId, material: 'sand' });
  }

  private buildTerrain(): void {
    // Main Wine Country / Marin terrain (seamless edge at Z = -2640)
    this.buildTerrainPatch(
      WORLD.COUNTRYSIDE_MIN_X,
      WORLD.COUNTRYSIDE_MAX_X,
      WORLD.COUNTRYSIDE_MIN_Z,
      -2640,
      128,
      64,
      'countryside_main_terrain'
    );
    // Flanking west Marin valley strip (outside Fort Solis) carrying Hwy 101 north exit
    this.buildTerrainPatch(
      WORLD.COUNTRYSIDE_MIN_X,
      WORLD.MILITARY_MIN_X - 30,
      -2640,
      WORLD.MILITARY_MAX_Z,
      56,
      28,
      'countryside_marin_west_terrain'
    );
    // Flanking east Marin valley strip (outside Fort Solis)
    this.buildTerrainPatch(
      WORLD.MILITARY_MAX_X + 30,
      WORLD.COUNTRYSIDE_MAX_X,
      -2640,
      WORLD.MILITARY_MAX_Z,
      48,
      28,
      'countryside_marin_east_terrain'
    );
  }

  private buildCountryRoadRibbon(road: PolylineRoad): {
    railMatrices: THREE.Matrix4[];
    postMatrices: THREE.Matrix4[];
  } {
    const pts = road.points;
    const halfW = road.width * 0.5;
    const isDirt = road.surface === 'dirt';

    const positions: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];

    // Also build a clean top-surface-only Rapier3D trimesh roadbed
    const colVerts: number[] = [];
    const colIdx: number[] = [];

    const railMatrices: THREE.Matrix4[] = [];
    const postMatrices: THREE.Matrix4[] = [];
    const qTmp = new THREE.Quaternion();
    const sOne = new THREE.Vector3(1, 1, 1);

    let arcLen = 0;
    const yLift = isDirt ? 0.14 : 0.2;
    const skirtDrop = 0.55;

    for (let i = 0; i < pts.length; i++) {
      const [px, pz] = pts[i];
      if (i > 0) {
        arcLen += Math.hypot(px - pts[i - 1][0], pz - pts[i - 1][1]);
      }
      const prev = pts[Math.max(0, i - 1)];
      const next = pts[Math.min(pts.length - 1, i + 1)];
      let tx = next[0] - prev[0];
      let tz = next[1] - prev[1];
      const tLen = Math.hypot(tx, tz) || 1;
      tx /= tLen;
      tz /= tLen;
      const rx = -tz;
      const rz = tx;

      const lx = px - rx * halfW;
      const lz = pz - rz * halfW;
      const rEx = px + rx * halfW;
      const rEz = pz + rz * halfW;

      const yL = getTerrainHeight(lx, lz);
      const yC = getTerrainHeight(px, pz);
      const yR = getTerrainHeight(rEx, rEz);
      const roadY = Math.max(yC, (yL + yR) * 0.5) + yLift;
      const v = arcLen / (isDirt ? 18 : 16);

      // 5 vertices per cross-section: L-skirt, L-edge, center crown, R-edge, R-skirt
      positions.push(
        lx - rx * 0.65,
        yL - skirtDrop,
        lz - rz * 0.65,
        lx,
        roadY,
        lz,
        px,
        roadY + (isDirt ? 0.02 : 0.05),
        pz,
        rEx,
        roadY,
        rEz,
        rEx + rx * 0.65,
        yR - skirtDrop,
        rEz + rz * 0.65
      );
      uvs.push(0, v, 0.06, v, 0.5, v, 0.94, v, 1, v);

      colVerts.push(lx, roadY, lz, rEx, roadY, rEz);

      if (i > 0) {
        const prevRow = (i - 1) * 5;
        const curRow = i * 5;
        for (let k = 0; k < 4; k++) {
          const a = prevRow + k;
          const b = prevRow + k + 1;
          const c = curRow + k;
          const d = curRow + k + 1;
          indices.push(a, b, c, b, d, c);
        }
        const cp = (i - 1) * 2;
        const cc = i * 2;
        colIdx.push(cp, cp + 1, cc, cp + 1, cc + 1, cc);
      }

      // Place wooden guardrails along steeper embankments on paved country highways
      if (!isDirt && i > 1 && i < pts.length - 1 && i % 2 === 0 && pts[i][1] < -1940) {
        const nextP = pts[i + 1];
        const segLen = Math.hypot(nextP[0] - px, nextP[1] - pz);
        const segYaw = Math.atan2(nextP[0] - px, nextP[1] - pz);
        const outL = getTerrainHeight(px - rx * (halfW + 6), pz - rz * (halfW + 6));
        const outR = getTerrainHeight(px + rx * (halfW + 6), pz + rz * (halfW + 6));

        for (const side of [-1, 1] as const) {
          const drop = side < 0 ? roadY - outL : roadY - outR;
          if (drop < 1.35) continue;
          const gx = px + rx * side * (halfW + 0.95);
          const gz = pz + rz * side * (halfW + 0.95);
          const gy = roadY;
          qTmp.setFromAxisAngle(new THREE.Vector3(0, 1, 0), segYaw);
          const postM = new THREE.Matrix4().compose(new THREE.Vector3(gx, gy + 0.45, gz), qTmp, sOne);
          postMatrices.push(postM);

          const midX = (px + nextP[0]) * 0.5 + rx * side * (halfW + 0.95);
          const midZ = (pz + nextP[1]) * 0.5 + rz * side * (halfW + 0.95);
          const midY = (gy + getTerrainHeight(nextP[0], nextP[1]) + yLift) * 0.5 + 0.68;
          const railM = new THREE.Matrix4().compose(
            new THREE.Vector3(midX, midY, midZ),
            qTmp,
            new THREE.Vector3(1, 1, Math.max(2, segLen * 1.04))
          );
          railMatrices.push(railM);
        }
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();

    const mat = isDirt
      ? new THREE.MeshStandardMaterial({
          map: this.textures.dirtTrail.map,
          bumpMap: this.textures.dirtTrail.bumpMap,
          bumpScale: 0.14,
          roughnessMap: this.textures.dirtTrail.roughnessMap,
          roughness: 0.96,
        })
      : new THREE.MeshStandardMaterial({
          map: this.countryAsphaltTex,
          roughness: 0.88,
          metalness: 0.04,
          polygonOffset: true,
          polygonOffsetFactor: -1,
          polygonOffsetUnits: -1,
        });

    const mesh = new THREE.Mesh(geo, mat);
    mesh.name = `road_${road.id}`;
    mesh.receiveShadow = true;
    this.scene.add(mesh);

    const col = this.physics.world.createCollider(
      RAPIER.ColliderDesc.trimesh(new Float32Array(colVerts), new Uint32Array(colIdx))
        .setFriction(isDirt ? 0.92 : 1.15)
        .setCollisionGroups(this.worldMask)
    );
    this.physics.registerCollider(col, {
      kind: 'ground',
      id: `roadbed_${road.id}`,
      material: isDirt ? 'sand' : 'asphalt',
    });

    return { railMatrices, postMatrices };
  }

  private buildCountryRoadsAndSignage(): void {
    const allPosts: THREE.Matrix4[] = [];
    const allRails: THREE.Matrix4[] = [];

    for (const road of CURVED_ROADS) {
      if (!COUNTRY_ROAD_IDS.has(road.id)) continue;
      const { railMatrices, postMatrices } = this.buildCountryRoadRibbon(road);
      allPosts.push(...postMatrices);
      allRails.push(...railMatrices);
    }

    if (allPosts.length > 0) {
      const postGeo = new THREE.BoxGeometry(0.24, 1.05, 0.24);
      const postMesh = new THREE.InstancedMesh(postGeo, this.darkTimberMat, allPosts.length);
      for (let i = 0; i < allPosts.length; i++) postMesh.setMatrixAt(i, allPosts[i]);
      postMesh.instanceMatrix.needsUpdate = true;
      postMesh.receiveShadow = true;
      this.scene.add(postMesh);
    }
    if (allRails.length > 0) {
      const railGeo = new THREE.BoxGeometry(0.18, 0.22, 1.0);
      const railMat = new THREE.MeshStandardMaterial({ color: 0xb7a082, roughness: 0.9 });
      const railMesh = new THREE.InstancedMesh(railGeo, railMat, allRails.length);
      for (let i = 0; i < allRails.length; i++) railMesh.setMatrixAt(i, allRails[i]);
      railMesh.instanceMatrix.needsUpdate = true;
      railMesh.receiveShadow = true;
      this.scene.add(railMesh);
    }

    // Green Highway 101 / Sonoma Valley / Napa Ridge directional signs
    const signs: { x: number; z: number; yaw: number; lines: string[] }[] = [
      { x: -380, z: -2788, yaw: 0.3, lines: ['HWY 101 NORTH', 'SONOMA VALLEY →', 'NAPA RIDGE ←'] },
      { x: -802, z: -3138, yaw: 1.05, lines: ['SONOMA VALLEY RD', 'WINE COUNTRY →', 'OLIVE GROVES'] },
      { x: 1465, z: -3102, yaw: -1.1, lines: ['NAPA RIDGE HWY', 'STABLES & CELLARS', 'EAST LOOP →'] },
      { x: 162, z: -3936, yaw: 0.08, lines: ['SONOMA 101 DINER', 'NEXT RIGHT · OPEN', 'FRESH PIE & COFFEE'] },
    ];
    const steelMat = new THREE.MeshStandardMaterial({ color: 0x6b7280, metalness: 0.65, roughness: 0.4 });
    const postGeo = new THREE.BoxGeometry(0.22, 5.2, 0.22);
    const boardGeo = new THREE.BoxGeometry(6.8, 3.2, 0.16);
    for (const s of signs) {
      const g = new THREE.Group();
      const gy = getTerrainHeight(s.x, s.z);
      g.position.set(s.x, gy, s.z);
      g.rotation.y = s.yaw;
      const pL = new THREE.Mesh(postGeo, steelMat);
      pL.position.set(-2.2, 2.5, 0);
      const pR = new THREE.Mesh(postGeo, steelMat);
      pR.position.set(2.2, 2.5, 0);
      const tex = this.createHighwaySignTexture(s.lines);
      const board = new THREE.Mesh(boardGeo, [
        steelMat,
        steelMat,
        steelMat,
        steelMat,
        new THREE.MeshStandardMaterial({ map: tex, roughness: 0.45 }),
        new THREE.MeshStandardMaterial({ map: tex, roughness: 0.45 }),
      ]);
      board.position.set(0, 4.4, 0.08);
      g.add(pL, pR, board);
      this.scene.add(g);
      this.shadowMeshes.push(board);
    }

    // Roadside wooden mailboxes along driveway entrances
    const mailboxCoords: [number, number, number][] = [
      [-335, -2938, 0.4],
      [-1098, -2974, -0.3],
      [-1496, -3640, 0.7],
      [1156, -3030, -0.5],
      [420, -3278, 0.15],
      [614, -3700, 0.45],
    ];
    const mbPostGeo = new THREE.BoxGeometry(0.14, 1.25, 0.14);
    const mbBoxGeo = new THREE.BoxGeometry(0.28, 0.24, 0.56);
    const mbFlagGeo = new THREE.BoxGeometry(0.04, 0.22, 0.08);
    const mbBodyMat = new THREE.MeshStandardMaterial({ color: 0x9ca3af, metalness: 0.72, roughness: 0.35 });
    const mbFlagMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.5 });

    const mbPosts = new THREE.InstancedMesh(mbPostGeo, this.darkTimberMat, mailboxCoords.length);
    const mbBoxes = new THREE.InstancedMesh(mbBoxGeo, mbBodyMat, mailboxCoords.length);
    const mbFlags = new THREE.InstancedMesh(mbFlagGeo, mbFlagMat, mailboxCoords.length);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < mailboxCoords.length; i++) {
      const [mx, mz, yaw] = mailboxCoords[i];
      const my = getTerrainHeight(mx, mz);
      dummy.position.set(mx, my + 0.62, mz);
      dummy.rotation.set(0, yaw, 0);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      mbPosts.setMatrixAt(i, dummy.matrix);

      dummy.position.set(mx, my + 1.32, mz);
      dummy.updateMatrix();
      mbBoxes.setMatrixAt(i, dummy.matrix);

      dummy.position.set(mx + Math.cos(yaw) * 0.16, my + 1.46, mz - Math.sin(yaw) * 0.16);
      dummy.updateMatrix();
      mbFlags.setMatrixAt(i, dummy.matrix);
    }
    mbPosts.instanceMatrix.needsUpdate = true;
    mbBoxes.instanceMatrix.needsUpdate = true;
    mbFlags.instanceMatrix.needsUpdate = true;
    this.scene.add(mbPosts, mbBoxes, mbFlags);
  }

  private buildVineyardsAndOrchards(): void {
    const postMatrices: THREE.Matrix4[] = [];
    const wireMatrices: THREE.Matrix4[] = [];
    const trunkMatrices: THREE.Matrix4[] = [];
    const canopyMatrices: THREE.Matrix4[] = [];
    const canopyColors: THREE.Color[] = [];

    const rng = makeRng(202612);
    const dummy = new THREE.Object3D();
    const soilMat = new THREE.MeshStandardMaterial({
      map: this.textures.vineyardSoil.map,
      bumpMap: this.textures.vineyardSoil.bumpMap,
      bumpScale: 0.2,
      roughnessMap: this.textures.vineyardSoil.roughnessMap,
      roughness: 0.96,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    });

    for (const plot of VINEYARD_PLOTS) {
      // Conforming tilled vineyard soil pad mesh
      const soilGeo = new THREE.PlaneGeometry(plot.width, plot.depth, 16, 12);
      soilGeo.rotateX(-Math.PI / 2);
      soilGeo.rotateY(plot.rotY);
      const sp = soilGeo.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < sp.count; i++) {
        const wx = plot.cx + sp.getX(i);
        const wz = plot.cz + sp.getZ(i);
        sp.setY(i, getTerrainHeight(wx, wz) + 0.09);
      }
      soilGeo.computeVertexNormals();
      const soilMesh = new THREE.Mesh(soilGeo, soilMat);
      soilMesh.position.set(plot.cx, 0, plot.cz);
      soilMesh.receiveShadow = true;
      this.scene.add(soilMesh);

      const cosR = Math.cos(plot.rotY);
      const sinR = Math.sin(plot.rotY);
      const halfW = plot.width * 0.5 - 6;
      const halfD = plot.depth * 0.5 - 6;
      const rows = Math.floor((halfD * 2) / plot.rowSpacing);
      const segLen = 9.0;

      for (let r = 0; r <= rows; r++) {
        const lz = -halfD + r * plot.rowSpacing;
        let rowHasAny = false;
        for (let lx = -halfW; lx <= halfW; lx += segLen) {
          const wx = plot.cx + lx * cosR + lz * sinR;
          const wz = plot.cz - lx * sinR + lz * cosR;
          if (isOnAnyRoad(wx, wz, 5.5)) continue;
          const wy = getTerrainHeight(wx, wz);

          // Wooden trellis post
          dummy.position.set(wx, wy + 0.85, wz);
          dummy.rotation.set(0, plot.rotY, 0);
          dummy.scale.setScalar(1);
          dummy.updateMatrix();
          postMatrices.push(dummy.matrix.clone());

          if (lx + segLen <= halfW) {
            const nx = plot.cx + (lx + segLen) * cosR + lz * sinR;
            const nz = plot.cz - (lx + segLen) * sinR + lz * cosR;
            if (!isOnAnyRoad(nx, nz, 5.5)) {
              const ny = getTerrainHeight(nx, nz);
              const mx = (wx + nx) * 0.5;
              const mz = (wz + nz) * 0.5;
              const my = (wy + ny) * 0.5;
              const slope = Math.atan2(ny - wy, segLen);

              // Trellis horizontal wire bar
              dummy.position.set(mx, my + 1.38, mz);
              dummy.rotation.set(0, plot.rotY, slope);
              dummy.scale.set(segLen, 1, 1);
              dummy.updateMatrix();
              wireMatrices.push(dummy.matrix.clone());

              // Woody grapevine stem trunks (2 per bay)
              for (const frac of [-0.25, 0.25]) {
                const vx = mx + frac * segLen * cosR;
                const vz = mz - frac * segLen * sinR;
                const vy = getTerrainHeight(vx, vz);
                dummy.position.set(vx, vy + 0.55, vz);
                dummy.rotation.set(0, rng() * Math.PI, (rng() - 0.5) * 0.14);
                dummy.scale.setScalar(1);
                dummy.updateMatrix();
                trunkMatrices.push(dummy.matrix.clone());
              }

              // Lush grapevine leaf canopy hedge block along wire
              dummy.position.set(mx, my + 1.45, mz);
              dummy.rotation.set(0, plot.rotY, slope);
              dummy.scale.set(segLen * 0.98, 0.9 + rng() * 0.24, 0.92 + rng() * 0.22);
              dummy.updateMatrix();
              canopyMatrices.push(dummy.matrix.clone());
              const tone = rng();
              canopyColors.push(
                new THREE.Color().setRGB(
                  0.78 + tone * 0.24,
                  0.88 + tone * 0.18,
                  0.68 + tone * 0.12
                )
              );
              rowHasAny = true;
            }
          }
        }
        if (rowHasAny) this.vineyardRowCount++;
      }
    }

    if (postMatrices.length > 0) {
      this.vinePostFull = postMatrices.length;
      this.vinePostMesh = new THREE.InstancedMesh(
        new THREE.BoxGeometry(0.18, 1.9, 0.18),
        this.darkTimberMat,
        postMatrices.length
      );
      for (let i = 0; i < postMatrices.length; i++) this.vinePostMesh.setMatrixAt(i, postMatrices[i]);
      this.vinePostMesh.instanceMatrix.needsUpdate = true;
      this.scene.add(this.vinePostMesh);
    }

    if (wireMatrices.length > 0) {
      this.vineWireFull = wireMatrices.length;
      const wireMat = new THREE.MeshStandardMaterial({ color: 0x6b7075, metalness: 0.7, roughness: 0.5 });
      this.vineWireMesh = new THREE.InstancedMesh(
        new THREE.BoxGeometry(1.0, 0.05, 0.05),
        wireMat,
        wireMatrices.length
      );
      for (let i = 0; i < wireMatrices.length; i++) this.vineWireMesh.setMatrixAt(i, wireMatrices[i]);
      this.vineWireMesh.instanceMatrix.needsUpdate = true;
      this.scene.add(this.vineWireMesh);
    }

    if (trunkMatrices.length > 0) {
      this.vineTrunkFull = trunkMatrices.length;
      this.vineTrunkMesh = new THREE.InstancedMesh(
        new THREE.BoxGeometry(0.14, 1.1, 0.14),
        this.darkTimberMat,
        trunkMatrices.length
      );
      for (let i = 0; i < trunkMatrices.length; i++) this.vineTrunkMesh.setMatrixAt(i, trunkMatrices[i]);
      this.vineTrunkMesh.instanceMatrix.needsUpdate = true;
      this.scene.add(this.vineTrunkMesh);
    }

    if (canopyMatrices.length > 0) {
      this.vineCanopyFull = canopyMatrices.length;
      const vineLeafMat = new THREE.MeshStandardMaterial({
        map: this.textures.leafClusterMaps[0],
        color: 0x7fb554,
        alphaTest: 0.36,
        side: THREE.DoubleSide,
        roughness: 0.84,
      });
      this.vineCanopyMesh = new THREE.InstancedMesh(
        this.createVineHedgeGeo(),
        vineLeafMat,
        canopyMatrices.length
      );
      for (let i = 0; i < canopyMatrices.length; i++) {
        this.vineCanopyMesh.setMatrixAt(i, canopyMatrices[i]);
        this.vineCanopyMesh.setColorAt(i, canopyColors[i]);
      }
      this.vineCanopyMesh.instanceMatrix.needsUpdate = true;
      if (this.vineCanopyMesh.instanceColor) this.vineCanopyMesh.instanceColor.needsUpdate = true;
      this.vineCanopyMesh.receiveShadow = true;
      this.scene.add(this.vineCanopyMesh);
    }

    // Register Sonoma/Napa orchard trees via TreeLibrary
    if (this.treeLibrary) {
      const addOrchardTree = (sp: TreeSpeciesId, x: number, z: number, scale: number) => {
        if (isOnAnyRoad(x, z, 4.5)) return;
        const y = getTerrainHeight(x, z);
        if (y < WORLD.OCEAN_LEVEL + 1) return;
        this.treeLibrary!.addTree(sp, x, y - 0.14, z, scale, rng() * Math.PI * 2, (rng() - 0.5) * 0.08);
      };

      // Mediterranean Olive Grove (Sonoma west)
      for (let ox = -1180; ox <= -1060; ox += 19) {
        for (let oz = -3340; oz <= -3210; oz += 19) {
          addOrchardTree('olive_tree', ox + (rng() - 0.5) * 3, oz + (rng() - 0.5) * 3, 0.9 + rng() * 0.28);
        }
      }
      // Heritage Olive & Buckeye Orchard (Napa east)
      for (let ox = 1100; ox <= 1220; ox += 22) {
        for (let oz = -3530; oz <= -3390; oz += 22) {
          const sp: TreeSpeciesId = (ox + oz) % 44 === 0 ? 'california_buckeye' : 'olive_tree';
          addOrchardTree(sp, ox + (rng() - 0.5) * 3, oz + (rng() - 0.5) * 3, 0.92 + rng() * 0.3);
        }
      }
      // Lombardy Poplar vineyard windbreak edging Plots A & C
      for (let i = -70; i <= 70; i += 16) {
        addOrchardTree('lombardy_poplar', -150 + i, -3708, 0.95 + rng() * 0.24);
        addOrchardTree('italian_cypress', 760 + i, -2958, 0.95 + rng() * 0.22);
      }
    }
  }

  /**
   * Crossed alpha-cutout vine foliage hedge segment (no boxy solid leaf blocks).
   */
  private createVineHedgeGeo(): THREE.BufferGeometry {
    const positions: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];
    const quads = [
      // Angled front/back crossed sheets along row X
      [[-0.5, -0.45, -0.35], [0.5, -0.45, -0.35], [0.5, 0.52, 0.25], [-0.5, 0.52, 0.25]],
      [[-0.5, -0.45, 0.35], [0.5, -0.45, 0.35], [0.5, 0.52, -0.25], [-0.5, 0.52, -0.25]],
      // Crown top strip
      [[-0.5, 0.42, -0.45], [0.5, 0.42, -0.45], [0.5, 0.48, 0.45], [-0.5, 0.48, 0.45]],
    ];
    let base = 0;
    for (const q of quads) {
      for (const p of q) positions.push(p[0], p[1], p[2]);
      uvs.push(0, 0, 1, 0, 1, 1, 0, 1);
      indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
      base += 4;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    return geo;
  }

  private addBarnBoxCollider(
    group: THREE.Group,
    lx: number,
    ly: number,
    lz: number,
    hx: number,
    hy: number,
    hz: number,
    id: string
  ): void {
    const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), group.rotation.y);
    const local = new THREE.Vector3(lx, ly, lz).applyQuaternion(q);
    this.physics.addStaticBox(
      group.position.x + local.x,
      group.position.y + local.y,
      group.position.z + local.z,
      hx,
      hy,
      hz,
      { kind: 'building', id, material: 'wood' },
      0.9,
      this.worldMask,
      q
    );
  }

  private buildCrossBracedDoor(w: number, h: number, panelMat: THREE.Material): THREE.Group {
    const g = new THREE.Group();
    const panel = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.16), panelMat);
    g.add(panel);
    const trim = this.whiteTrimMat;
    const frameThick = 0.22;
    const top = new THREE.Mesh(new THREE.BoxGeometry(w + 0.12, frameThick, 0.24), trim);
    top.position.y = h * 0.5 - frameThick * 0.5;
    const bot = top.clone();
    bot.position.y = -h * 0.5 + frameThick * 0.5;
    const left = new THREE.Mesh(new THREE.BoxGeometry(frameThick, h, 0.24), trim);
    left.position.x = -w * 0.5 + frameThick * 0.5;
    const right = left.clone();
    right.position.x = w * 0.5 - frameThick * 0.5;
    const diagLen = Math.hypot(w - 0.3, h - 0.3);
    const diagAng = Math.atan2(h - 0.3, w - 0.3);
    const x1 = new THREE.Mesh(new THREE.BoxGeometry(diagLen, 0.18, 0.23), trim);
    x1.rotation.z = diagAng;
    const x2 = x1.clone();
    x2.rotation.z = -diagAng;
    g.add(top, bot, left, right, x1, x2);
    return g;
  }

  private buildExtrudedProfile(shape: THREE.Shape, depth: number, mat: THREE.Material): THREE.Mesh {
    const geo = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false });
    geo.translate(0, 0, -depth * 0.5);
    const m = new THREE.Mesh(geo, mat);
    m.receiveShadow = true;
    this.shadowMeshes.push(m);
    return m;
  }

  private buildAllBarns(): void {
    const signatures = new Set<string>();
    for (const spec of BARN_SPECS) {
      if (signatures.has(spec.styleSignature)) {
        throw new Error(`Duplicate barn styleSignature detected: ${spec.styleSignature}`);
      }
      signatures.add(spec.styleSignature);

      const y = getTerrainHeight(spec.x, spec.z);
      const group = new THREE.Group();
      group.name = spec.id;
      group.position.set(spec.x, y, spec.z);
      group.rotation.y = spec.rotY;

      switch (spec.id) {
        case 'barn_classic_gambrel':
          this.assembleClassicGambrelBarn(group, spec.id);
          break;
        case 'barn_monitor_raised':
          this.assembleMonitorRaisedBarn(group, spec.id);
          break;
        case 'barn_gothic_arch':
          this.assembleGothicArchBarn(group, spec.id);
          break;
        case 'barn_octagonal_round':
          this.assembleOctagonalBarn(group, spec.id);
          break;
        case 'barn_saltbox_bank':
          this.assembleSaltboxBankBarn(group, spec.id);
          break;
        case 'barn_l_shaped_stable':
          this.assembleLShapedStable(group, spec.id);
          break;
        case 'barn_stone_winery':
          this.assembleStoneWineryBarn(group, spec.id);
          break;
        case 'barn_twin_gable_dutch':
          this.assembleTwinGableDutchBarn(group, spec.id);
          break;
      }

      this.scene.add(group);
      this.builtBarnIds.push(spec.id);
    }
    this.uniqueBarnStyleCount = signatures.size;
  }

  /** 1. Classic red gambrel dairy barn + concrete silo + dome + cross-braced doors + hayloft pulley hood */
  private assembleClassicGambrelBarn(g: THREE.Group, id: string): void {
    const wallMat = new THREE.MeshStandardMaterial({ map: this.textures.barnWoodMaps[0], roughness: 0.9 });
    // Deep grounded stone plinth
    const base = new THREE.Mesh(new THREE.BoxGeometry(16.6, 4.0, 12.6), this.stoneMat);
    base.position.y = -1.6;
    g.add(base);

    const s = new THREE.Shape();
    s.moveTo(-8, 0);
    s.lineTo(8, 0);
    s.lineTo(8, 5.2);
    s.lineTo(5.6, 8.6);
    s.lineTo(0, 11.0);
    s.lineTo(-5.6, 8.6);
    s.lineTo(-8, 5.2);
    s.closePath();
    g.add(this.buildExtrudedProfile(s, 12.0, wallMat));

    // Gambrel roof eaves/trim plates
    const roofPairs: [number, number, number, number][] = [
      [-8.6, 4.7, -5.6, 8.85],
      [-5.6, 8.85, 0, 11.35],
      [0, 11.35, 5.6, 8.85],
      [5.6, 8.85, 8.6, 4.7],
    ];
    for (const [x0, y0, x1, y1] of roofPairs) {
      const len = Math.hypot(x1 - x0, y1 - y0);
      const ang = Math.atan2(y1 - y0, x1 - x0);
      const slab = new THREE.Mesh(new THREE.BoxGeometry(len, 0.34, 13.0), this.roofMetalMat);
      slab.position.set((x0 + x1) * 0.5, (y0 + y1) * 0.5, 0);
      slab.rotation.z = ang;
      g.add(slab);
      this.shadowMeshes.push(slab);
    }

    // White cross-braced double doors & hayloft door + projecting pulley hood
    const door = this.buildCrossBracedDoor(4.8, 4.2, wallMat);
    door.position.set(0, 2.3, 6.08);
    const loftDoor = this.buildCrossBracedDoor(2.8, 2.6, wallMat);
    loftDoor.position.set(0, 6.9, 6.08);
    const hood = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.32, 2.2), this.roofMetalMat);
    hood.position.set(0, 10.6, 6.8);
    hood.rotation.x = 0.25;
    const beam = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.3, 2.8), this.darkTimberMat);
    beam.position.set(0, 10.1, 7.0);
    g.add(door, loftDoor, hood, beam);

    // Tall cylindrical concrete silo with dome cap & feed chute
    const silo = new THREE.Mesh(new THREE.CylinderGeometry(2.55, 2.65, 16.0, 16), this.siloConcreteMat);
    silo.position.set(10.8, 6.8, -1.6);
    const dome = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 2.65, 2.4, 16), this.roofMetalMat);
    dome.position.set(10.8, 16.0, -1.6);
    const chute = new THREE.Mesh(new THREE.BoxGeometry(1.4, 12.2, 1.4), this.siloConcreteMat);
    chute.position.set(8.6, 5.2, -1.6);
    g.add(silo, dome, chute);
    this.shadowMeshes.push(silo, dome);

    // Louvered ridge cupola
    const cupola = new THREE.Mesh(new THREE.BoxGeometry(2.1, 1.8, 2.1), this.whiteTrimMat);
    cupola.position.set(0, 12.1, 0);
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 1.75, 1.35, 4), this.roofMetalMat);
    cap.rotation.y = Math.PI * 0.25;
    cap.position.set(0, 13.65, 0);
    g.add(cupola, cap);

    this.addBarnBoxCollider(g, 0, 4.5, 0, 8.1, 4.8, 6.1, `${id}_body`);
    this.addBarnBoxCollider(g, 10.8, 6.8, -1.6, 2.6, 8.0, 2.6, `${id}_silo`);
  }

  /** 2. Raised-center monitor/clerestory timber barn + attached tractor lean-to shed */
  private assembleMonitorRaisedBarn(g: THREE.Group, id: string): void {
    const wallMat = new THREE.MeshStandardMaterial({ map: this.textures.barnWoodMaps[1], roughness: 0.92 });
    const base = new THREE.Mesh(new THREE.BoxGeometry(18.6, 3.8, 13.6), this.stoneMat);
    base.position.y = -1.6;
    g.add(base);

    // Lower wide barn wings
    const main = new THREE.Mesh(new THREE.BoxGeometry(18.0, 5.4, 13.0), wallMat);
    main.position.y = 2.7;
    g.add(main);
    this.shadowMeshes.push(main);

    // Sloped wing roofs
    for (const sx of [-1, 1]) {
      const wingRoof = new THREE.Mesh(new THREE.BoxGeometry(6.2, 0.3, 13.8), this.roofShingleMat);
      wingRoof.position.set(sx * 6.4, 6.15, 0);
      wingRoof.rotation.z = -sx * 0.24;
      g.add(wingRoof);
      this.shadowMeshes.push(wingRoof);
    }

    // Raised monitor/clerestory upper level with warm window strip
    const monitor = new THREE.Mesh(new THREE.BoxGeometry(7.6, 3.6, 13.2), wallMat);
    monitor.position.y = 8.4;
    g.add(monitor);
    this.shadowMeshes.push(monitor);
    for (const sx of [-1, 1]) {
      const winStrip = new THREE.Mesh(new THREE.BoxGeometry(0.18, 1.35, 11.4), this.warmGlassMat);
      winStrip.position.set(sx * 3.84, 8.6, 0);
      g.add(winStrip);
      const monRoof = new THREE.Mesh(new THREE.BoxGeometry(4.5, 0.28, 14.0), this.roofMetalMat);
      monRoof.position.set(sx * 2.1, 10.65, 0);
      monRoof.rotation.z = -sx * 0.3;
      g.add(monRoof);
    }

    // Attached open tractor lean-to shed on -X flank
    const shedRoof = new THREE.Mesh(new THREE.BoxGeometry(6.8, 0.24, 11.8), this.roofMetalMat);
    shedRoof.position.set(-12.2, 4.15, -0.4);
    shedRoof.rotation.z = 0.2;
    g.add(shedRoof);
    for (const lz of [-5.5, -1.8, 1.8, 5.0]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.32, 4.4, 0.32), this.darkTimberMat);
      post.position.set(-15.0, 1.5, lz);
      g.add(post);
    }

    const door = this.buildCrossBracedDoor(5.2, 4.1, wallMat);
    door.position.set(0, 2.25, 6.58);
    g.add(door);

    this.addBarnBoxCollider(g, 0, 4.6, 0, 9.1, 4.9, 6.6, `${id}_body`);
  }

  /** 3. Curved Gothic-arch ribbed-roof barn + stone foundation + twin metal ventilators */
  private assembleGothicArchBarn(g: THREE.Group, id: string): void {
    const wallMat = new THREE.MeshStandardMaterial({ map: this.textures.barnWoodMaps[2], roughness: 0.92 });
    const stoneBase = new THREE.Mesh(new THREE.BoxGeometry(15.2, 5.2, 20.4), this.stoneMat);
    stoneBase.position.y = -0.6;
    g.add(stoneBase);
    this.shadowMeshes.push(stoneBase);

    const s = new THREE.Shape();
    s.moveTo(-7.2, 0);
    s.lineTo(7.2, 0);
    s.bezierCurveTo(7.6, 4.8, 4.4, 9.8, 0, 12.2);
    s.bezierCurveTo(-4.4, 9.8, -7.6, 4.8, -7.2, 0);
    const body = this.buildExtrudedProfile(s, 19.8, wallMat);
    body.position.y = 2.0;
    g.add(body);

    // Outer ribbed Gothic roof shell
    const roofS = new THREE.Shape();
    roofS.moveTo(-7.8, 0);
    roofS.bezierCurveTo(-8.1, 5.0, -4.6, 10.2, 0, 12.75);
    roofS.bezierCurveTo(4.6, 10.2, 8.1, 5.0, 7.8, 0);
    roofS.lineTo(7.2, 0);
    roofS.bezierCurveTo(7.5, 4.7, 4.2, 9.6, 0, 12.1);
    roofS.bezierCurveTo(-4.2, 9.6, -7.5, 4.7, -7.2, 0);
    roofS.closePath();
    const shell = this.buildExtrudedProfile(roofS, 20.8, this.roofMetalMat);
    shell.position.y = 2.0;
    g.add(shell);

    // Stone corner buttresses
    for (const sx of [-1, 1]) {
      for (const sz of [-8.8, 0, 8.8]) {
        const b = new THREE.Mesh(new THREE.BoxGeometry(1.1, 3.6, 1.1), this.stoneMat);
        b.position.set(sx * 7.6, 0.8, sz);
        g.add(b);
      }
    }

    // Twin cylindrical metal roof ventilators
    for (const vz of [-4.6, 4.6]) {
      const vent = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 0.85, 2.2, 10), this.roofMetalMat);
      vent.position.set(0, 15.1, vz);
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 1.32, 0.85, 10), this.roofMetalMat);
      cap.position.set(0, 16.4, vz);
      g.add(vent, cap);
    }

    const door = this.buildCrossBracedDoor(4.4, 4.6, this.darkTimberMat);
    door.position.set(0, 4.1, 10.05);
    g.add(door);

    this.addBarnBoxCollider(g, 0, 5.2, 0, 7.6, 6.2, 10.1, `${id}_body`);
  }

  /** 4. Sonoma octagonal timber wine-press barn + two-tier roof + lantern cupola + wrap porch */
  private assembleOctagonalBarn(g: THREE.Group, id: string): void {
    const wallMat = new THREE.MeshStandardMaterial({ map: this.textures.barnWoodMaps[3], roughness: 0.9 });
    const base = new THREE.Mesh(new THREE.CylinderGeometry(11.6, 12.2, 3.6, 8), this.stoneMat);
    base.position.y = -1.6;
    g.add(base);

    const body = new THREE.Mesh(new THREE.CylinderGeometry(8.6, 8.8, 7.6, 8), wallMat);
    body.position.y = 3.8;
    g.add(body);
    this.shadowMeshes.push(body);

    // Lower octagonal porch canopy & 8 timber posts
    const porchRoof = new THREE.Mesh(new THREE.CylinderGeometry(8.8, 12.4, 1.5, 8), this.roofShingleMat);
    porchRoof.position.y = 4.25;
    g.add(porchRoof);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.36, 4.1, 0.36), this.whiteTrimMat);
      post.position.set(Math.cos(a) * 11.1, 2.0, Math.sin(a) * 11.1);
      g.add(post);
    }

    // Two-tier stepped octagonal roof + windowed cupola lantern
    const roof1 = new THREE.Mesh(new THREE.CylinderGeometry(4.4, 9.6, 3.4, 8), this.roofShingleMat);
    roof1.position.y = 9.2;
    const clerestory = new THREE.Mesh(new THREE.CylinderGeometry(4.1, 4.2, 1.9, 8), this.warmGlassMat);
    clerestory.position.y = 11.65;
    const roof2 = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 5.2, 2.6, 8), this.roofMetalMat);
    roof2.position.y = 13.85;
    const lantern = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 1.15, 1.6, 8), this.whiteTrimMat);
    lantern.position.y = 15.6;
    const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 1.55, 1.4, 8), this.roofMetalMat);
    spire.position.y = 17.05;
    g.add(roof1, clerestory, roof2, lantern, spire);
    this.shadowMeshes.push(roof1, roof2);

    const door = this.buildCrossBracedDoor(4.0, 3.8, this.darkTimberMat);
    door.position.set(0, 2.0, 8.2);
    g.add(door);

    this.addBarnBoxCollider(g, 0, 4.5, 0, 8.4, 5.0, 8.4, `${id}_body`);
  }

  /** 5. Asymmetric saltbox bank barn + stone cellar + timber wagon ramp */
  private assembleSaltboxBankBarn(g: THREE.Group, id: string): void {
    const wallMat = new THREE.MeshStandardMaterial({ map: this.textures.barnWoodMaps[4], roughness: 0.9 });
    // Deep masonry cellar lower level
    const cellar = new THREE.Mesh(new THREE.BoxGeometry(17.4, 7.2, 12.6), this.stoneMat);
    cellar.position.y = 0.2;
    g.add(cellar);
    this.shadowMeshes.push(cellar);

    // Asymmetric saltbox upper profile
    const s = new THREE.Shape();
    s.moveTo(-8.5, 3.8);
    s.lineTo(8.5, 3.8);
    s.lineTo(8.5, 5.6); // long low sweeping rear slope eaves
    s.lineTo(-2.4, 11.4); // off-center ridge peak
    s.lineTo(-8.5, 7.6); // tall front eaves
    s.closePath();
    g.add(this.buildExtrudedProfile(s, 12.0, wallMat));

    // Roof slabs matching asymmetric slopes
    const fLen = Math.hypot(-2.4 - -8.9, 11.65 - 7.45);
    const fRoof = new THREE.Mesh(new THREE.BoxGeometry(fLen, 0.34, 13.0), this.roofShingleMat);
    fRoof.position.set(-5.65, 9.55, 0);
    fRoof.rotation.z = Math.atan2(11.65 - 7.45, -2.4 - -8.9);
    const rLen = Math.hypot(9.2 - -2.4, 5.3 - 11.65);
    const rRoof = new THREE.Mesh(new THREE.BoxGeometry(rLen, 0.34, 13.0), this.roofShingleMat);
    rRoof.position.set(3.4, 8.48, 0);
    rRoof.rotation.z = Math.atan2(5.3 - 11.65, 9.2 - -2.4);
    g.add(fRoof, rRoof);
    this.shadowMeshes.push(fRoof, rRoof);

    // Heavy timber wagon ramp leading up to upper hayloft door on -X side
    const ramp = new THREE.Mesh(new THREE.BoxGeometry(10.5, 0.5, 4.6), this.darkTimberMat);
    ramp.position.set(-13.4, 2.0, 0);
    ramp.rotation.z = 0.36;
    g.add(ramp);
    for (const sz of [-2.15, 2.15]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(10.6, 0.25, 0.22), this.darkTimberMat);
      rail.position.set(-13.4, 2.95, sz);
      rail.rotation.z = 0.36;
      g.add(rail);
    }
    const upperDoor = this.buildCrossBracedDoor(3.8, 3.3, wallMat);
    upperDoor.rotation.y = -Math.PI * 0.5;
    upperDoor.position.set(-8.58, 5.55, 0);
    g.add(upperDoor);

    // Cellar front doors
    const cDoor = this.buildCrossBracedDoor(3.4, 2.8, this.darkTimberMat);
    cDoor.position.set(-2.5, 1.5, 6.38);
    g.add(cDoor);

    this.addBarnBoxCollider(g, 0, 4.5, 0, 8.7, 5.2, 6.3, `${id}_body`);
  }

  /** 6. L-shaped whitewashed equestrian stable + Dutch split stall doors + paddock corral */
  private assembleLShapedStable(g: THREE.Group, id: string): void {
    const whiteWashMat = new THREE.MeshStandardMaterial({
      color: 0xe9e4da,
      bumpMap: this.textures.barnWoodMaps[5],
      bumpScale: 0.08,
      roughness: 0.85,
    });
    const darkWalnutMat = new THREE.MeshStandardMaterial({
      map: this.textures.barnWoodMaps[5],
      color: 0x6b4f3a,
      roughness: 0.9,
    });

    // Main wing (X-aligned)
    const base1 = new THREE.Mesh(new THREE.BoxGeometry(20.6, 3.6, 8.8), this.stoneMat);
    base1.position.set(0, -1.6, -5.0);
    const wing1 = new THREE.Mesh(new THREE.BoxGeometry(20.0, 4.2, 8.2), whiteWashMat);
    wing1.position.set(0, 2.1, -5.0);
    const roof1L = new THREE.Mesh(new THREE.BoxGeometry(21.2, 0.28, 5.4), this.roofMetalMat);
    roof1L.position.set(0, 5.2, -7.2);
    roof1L.rotation.x = -0.42;
    const roof1R = roof1L.clone();
    roof1R.position.set(0, 5.2, -2.8);
    roof1R.rotation.x = 0.42;
    g.add(base1, wing1, roof1L, roof1R);
    this.shadowMeshes.push(wing1, roof1L, roof1R);

    // Perpendicular L-wing (Z-aligned)
    const base2 = new THREE.Mesh(new THREE.BoxGeometry(8.6, 3.6, 14.4), this.stoneMat);
    base2.position.set(-6.0, -1.6, 5.8);
    const wing2 = new THREE.Mesh(new THREE.BoxGeometry(8.0, 4.2, 13.8), whiteWashMat);
    wing2.position.set(-6.0, 2.1, 5.8);
    const roof2L = new THREE.Mesh(new THREE.BoxGeometry(5.2, 0.28, 14.8), this.roofMetalMat);
    roof2L.position.set(-8.1, 5.2, 5.8);
    roof2L.rotation.z = 0.42;
    const roof2R = roof2L.clone();
    roof2R.position.set(-3.9, 5.2, 5.8);
    roof2R.rotation.z = -0.42;
    g.add(base2, wing2, roof2L, roof2R);
    this.shadowMeshes.push(wing2, roof2L, roof2R);

    // Dutch split horse-stall doors along courtyard faces
    for (const dx of [-0.5, 3.2, 6.9]) {
      const lower = new THREE.Mesh(new THREE.BoxGeometry(1.75, 1.35, 0.18), darkWalnutMat);
      lower.position.set(dx, 0.9, -0.82);
      const upper = new THREE.Mesh(new THREE.BoxGeometry(1.75, 1.15, 0.16), darkWalnutMat);
      upper.position.set(dx, 2.22, -0.82);
      upper.rotation.y = 0.35; // ajar top stall door
      g.add(lower, upper);
    }

    // Timber paddock corral fencing inside courtyard
    for (let x = -1.5; x <= 9.5; x += 2.75) {
      const p = new THREE.Mesh(new THREE.BoxGeometry(0.24, 1.45, 0.24), darkWalnutMat);
      p.position.set(x, 0.72, 11.2);
      g.add(p);
    }
    for (let z = -0.5; z <= 11.2; z += 2.9) {
      const p = new THREE.Mesh(new THREE.BoxGeometry(0.24, 1.45, 0.24), darkWalnutMat);
      p.position.set(9.5, 0.72, z);
      g.add(p);
    }
    const rA = new THREE.Mesh(new THREE.BoxGeometry(11.4, 0.14, 0.14), darkWalnutMat);
    rA.position.set(4.0, 1.18, 11.2);
    const rB = rA.clone();
    rB.position.y = 0.65;
    const rC = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.14, 11.8), darkWalnutMat);
    rC.position.set(9.5, 1.18, 5.4);
    const rD = rC.clone();
    rD.position.y = 0.65;
    g.add(rA, rB, rC, rD);

    this.addBarnBoxCollider(g, 0, 2.2, -5.0, 10.1, 2.6, 4.2, `${id}_wing1`);
    this.addBarnBoxCollider(g, -6.0, 2.2, 5.8, 4.1, 2.6, 7.0, `${id}_wing2`);
  }

  /** 7. Napa fieldstone-and-heavy-timber barrel aging barn + arched portal + pergola + barrels */
  private assembleStoneWineryBarn(g: THREE.Group, id: string): void {
    const base = new THREE.Mesh(new THREE.BoxGeometry(18.6, 4.0, 12.6), this.stoneMat);
    base.position.y = -1.7;
    const walls = new THREE.Mesh(new THREE.BoxGeometry(18.0, 6.2, 12.0), this.stoneMat);
    walls.position.y = 3.1;
    g.add(base, walls);
    this.shadowMeshes.push(walls);

    // Gable ends & corrugated metal standing-seam roof
    const gable = new THREE.Shape();
    gable.moveTo(-6.0, 0);
    gable.lineTo(6.0, 0);
    gable.lineTo(0, 3.8);
    gable.closePath();
    const gMesh = this.buildExtrudedProfile(gable, 18.0, this.stoneMat);
    gMesh.rotation.y = Math.PI * 0.5;
    gMesh.position.y = 6.2;
    g.add(gMesh);

    for (const sz of [-1, 1]) {
      const rSlab = new THREE.Mesh(new THREE.BoxGeometry(19.6, 0.34, 7.9), this.roofMetalMat);
      rSlab.position.set(0, 8.0, sz * 3.5);
      rSlab.rotation.x = sz * 0.56;
      g.add(rSlab);
      this.shadowMeshes.push(rSlab);
    }

    // Semicircular arched stone cellar portal + recessed timber barrel door
    const archTrim = new THREE.Mesh(new THREE.CylinderGeometry(2.65, 2.65, 0.65, 14, 1, false, 0, Math.PI), this.darkTimberMat);
    archTrim.rotation.z = Math.PI * 0.5;
    archTrim.rotation.y = Math.PI * 0.5;
    archTrim.position.set(0, 2.8, 6.08);
    const doorRect = new THREE.Mesh(new THREE.BoxGeometry(4.4, 2.9, 0.35), this.darkTimberMat);
    doorRect.position.set(0, 1.45, 6.05);
    g.add(archTrim, doorRect);

    // Front heavy timber wine-tasting pergola + oak wine barrels
    for (const px of [-6.8, -3.4, 3.4, 6.8]) {
      const col = new THREE.Mesh(new THREE.BoxGeometry(0.38, 3.8, 0.38), this.darkTimberMat);
      col.position.set(px, 1.9, 10.6);
      g.add(col);
    }
    const header = new THREE.Mesh(new THREE.BoxGeometry(14.8, 0.38, 0.38), this.darkTimberMat);
    header.position.set(0, 3.88, 10.6);
    g.add(header);
    for (let x = -6.8; x <= 6.8; x += 1.35) {
      const rafter = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.22, 5.2), this.darkTimberMat);
      rafter.position.set(x, 4.18, 8.4);
      g.add(rafter);
    }
    const barrelGeo = new THREE.CylinderGeometry(0.46, 0.5, 1.05, 10);
    const barrelMat = new THREE.MeshStandardMaterial({ map: this.textures.barnWoodMaps[1], roughness: 0.85 });
    for (const [bx, bz] of [[-5.2, 8.4], [-4.1, 8.6], [4.5, 8.4], [5.5, 8.5]]) {
      const brl = new THREE.Mesh(barrelGeo, barrelMat);
      brl.position.set(bx, 0.52, bz);
      g.add(brl);
    }

    this.addBarnBoxCollider(g, 0, 3.4, 0, 9.1, 3.8, 6.1, `${id}_body`);
  }

  /** 8. Wide twin-gable Dutch hay barn with drive-through center wagon breezeway + timber windmill */
  private assembleTwinGableDutchBarn(g: THREE.Group, id: string): void {
    const wallMat = new THREE.MeshStandardMaterial({
      map: this.textures.barnWoodMaps[0],
      color: 0xb0846c,
      roughness: 0.92,
    });
    const gableMat = new THREE.MeshStandardMaterial({ map: this.textures.barnWoodMaps[1], roughness: 0.9 });

    // Two parallel gabled wings flanking a drive-through 6.6m center wagon breezeway
    for (const sx of [-1, 1]) {
      const wx = sx * 7.8;
      const base = new THREE.Mesh(new THREE.BoxGeometry(9.4, 3.6, 15.6), this.stoneMat);
      base.position.set(wx, -1.6, 0);
      const s = new THREE.Shape();
      s.moveTo(-4.5, 0);
      s.lineTo(4.5, 0);
      s.lineTo(4.5, 6.0);
      s.lineTo(0, 9.6);
      s.lineTo(-4.5, 6.0);
      s.closePath();
      const wing = this.buildExtrudedProfile(s, 15.0, wallMat);
      wing.position.set(wx, 0, 0);

      for (const rx of [-1, 1]) {
        const slope = new THREE.Mesh(new THREE.BoxGeometry(6.4, 0.3, 16.2), this.roofMetalMat);
        slope.position.set(wx + rx * 2.55, 7.9, 0);
        slope.rotation.z = -rx * 0.67;
        g.add(slope);
        this.shadowMeshes.push(slope);
      }
      g.add(base, wing);
      this.addBarnBoxCollider(g, wx, 3.2, 0, 4.6, 3.8, 7.6, `${id}_wing_${sx < 0 ? 'w' : 'e'}`);
    }

    // Overhead loft bridge connecting twin wings above drive-through bay (clearance Y = 5.4m)
    const bridge = new THREE.Mesh(new THREE.BoxGeometry(6.8, 3.2, 10.6), gableMat);
    bridge.position.set(0, 7.0, 0);
    const bridgeRoof = new THREE.Mesh(new THREE.BoxGeometry(7.2, 0.32, 11.4), this.roofShingleMat);
    bridgeRoof.position.set(0, 8.75, 0);
    g.add(bridge, bridgeRoof);
    this.shadowMeshes.push(bridge, bridgeRoof);
    this.addBarnBoxCollider(g, 0, 7.0, 0, 3.5, 1.8, 5.4, `${id}_loft_bridge`);

    // Timber windmill derrick & spinning galvanized fan beside barn
    const wm = this.buildWindmillTower();
    wm.position.set(16.4, 0, -2.5);
    g.add(wm);
    this.addBarnBoxCollider(g, 16.4, 6.0, -2.5, 1.8, 6.0, 1.8, `${id}_windmill`);
  }

  private buildWindmillTower(): THREE.Group {
    const g = new THREE.Group();
    const legGeo = new THREE.BoxGeometry(0.28, 15.6, 0.28);
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const leg = new THREE.Mesh(legGeo, this.darkTimberMat);
        leg.position.set(sx * 1.15, 7.3, sz * 1.15);
        leg.rotation.z = sx * 0.095;
        leg.rotation.x = -sz * 0.095;
        g.add(leg);
      }
    }
    for (const h of [4.2, 8.4, 12.2]) {
      const w = 3.4 - h * 0.16;
      const brace = new THREE.Mesh(new THREE.BoxGeometry(w, 0.22, w), this.darkTimberMat);
      brace.position.y = h;
      g.add(brace);
    }
    const rotorHub = new THREE.Group();
    rotorHub.position.set(0, 15.0, 1.25);
    const bladeGeo = new THREE.BoxGeometry(0.58, 3.2, 0.08);
    const bladeMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, metalness: 0.72, roughness: 0.32 });
    for (let i = 0; i < 12; i++) {
      const b = new THREE.Mesh(bladeGeo, bladeMat);
      const a = (i / 12) * Math.PI * 2;
      b.position.set(Math.sin(a) * 1.9, Math.cos(a) * 1.9, 0);
      b.rotation.z = -a;
      b.rotation.y = 0.28;
      rotorHub.add(b);
    }
    const tailVane = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.4, 3.2), bladeMat);
    tailVane.position.set(0, 15.0, -2.1);
    g.add(rotorHub, tailVane);
    this.windmillRotors.push(rotorHub);
    return g;
  }

  private buildFarmhouses(): void {
    for (const spec of FARMHOUSE_SPECS) {
      const g = new THREE.Group();
      const y = getTerrainHeight(spec.x, spec.z);
      g.name = spec.id;
      g.position.set(spec.x, y, spec.z);
      g.rotation.y = spec.rotY;

      const wallMat =
        spec.style === 'stone-cottage'
          ? this.stoneMat
          : new THREE.MeshStandardMaterial({ color: spec.wallColor, roughness: 0.86 });
      const roofMat = new THREE.MeshStandardMaterial({ color: spec.roofColor, roughness: 0.9 });
      const trimMat = new THREE.MeshStandardMaterial({ color: spec.trimColor, roughness: 0.72 });

      const w = spec.style === 'two-story' ? 14 : spec.style === 'l-ranch' ? 16 : 12.5;
      const d = spec.style === 'stone-cottage' ? 9.5 : 10.5;
      const h = spec.style === 'two-story' ? 7.6 : 4.8;

      const foundation = new THREE.Mesh(new THREE.BoxGeometry(w + 0.8, 3.6, d + 0.8), this.stoneMat);
      foundation.position.y = -1.6;
      const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), wallMat);
      body.position.y = h * 0.5;
      g.add(foundation, body);
      this.shadowMeshes.push(body);

      // Pitched gable roof
      const s = new THREE.Shape();
      s.moveTo(-d * 0.54, 0);
      s.lineTo(d * 0.54, 0);
      s.lineTo(0, spec.style === 'two-story' ? 3.8 : 3.2);
      s.closePath();
      const gable = this.buildExtrudedProfile(s, w + 0.8, roofMat);
      gable.rotation.y = Math.PI * 0.5;
      gable.position.y = h;
      g.add(gable);

      // Porch overhang & columns
      const porchRoof = new THREE.Mesh(new THREE.BoxGeometry(w + 0.6, 0.24, 3.4), roofMat);
      porchRoof.position.set(0, 3.3, d * 0.5 + 1.4);
      porchRoof.rotation.x = 0.14;
      const deck = new THREE.Mesh(new THREE.BoxGeometry(w + 0.4, 0.65, 3.3), this.darkTimberMat);
      deck.position.set(0, 0.28, d * 0.5 + 1.4);
      g.add(porchRoof, deck);
      for (const px of [-w * 0.44, -w * 0.14, w * 0.14, w * 0.44]) {
        const col = new THREE.Mesh(new THREE.BoxGeometry(0.24, 2.9, 0.24), trimMat);
        col.position.set(px, 1.8, d * 0.5 + 2.8);
        g.add(col);
      }

      // L-wing extension for ranch style
      if (spec.style === 'l-ranch') {
        const ext = new THREE.Mesh(new THREE.BoxGeometry(7.2, 4.2, 6.8), wallMat);
        ext.position.set(w * 0.5 + 2.8, 2.1, -1.6);
        const extRoof = new THREE.Mesh(new THREE.BoxGeometry(7.8, 0.3, 7.6), roofMat);
        extRoof.position.set(w * 0.5 + 2.8, 4.35, -1.6);
        g.add(ext, extRoof);
      }

      // Stone chimney
      const chimney = new THREE.Mesh(new THREE.BoxGeometry(1.3, h + 4.4, 1.3), this.stoneMat);
      chimney.position.set(-w * 0.34, (h + 4.4) * 0.5, -d * 0.34);
      g.add(chimney);

      // Warm glowing windows
      const winGeo = new THREE.BoxGeometry(1.35, 1.55, 0.14);
      for (const wx of [-w * 0.32, 0, w * 0.32]) {
        const winF = new THREE.Mesh(winGeo, this.warmGlassMat);
        winF.position.set(wx, 2.2, d * 0.5 + 0.05);
        g.add(winF);
        if (spec.style === 'two-story') {
          const winU = winF.clone();
          winU.position.y = 5.6;
          g.add(winU);
        }
      }

      this.addBarnBoxCollider(g, 0, h * 0.5, 0, w * 0.5, h * 0.5, d * 0.5, spec.id);
      this.scene.add(g);
      this.farmhouseCount++;
    }
  }

  private buildFencesAndHayProps(): void {
    const postMatrices: THREE.Matrix4[] = [];
    const railMatrices: THREE.Matrix4[] = [];
    const dummy = new THREE.Object3D();

    const addFenceSegment = (x0: number, z0: number, x1: number, z1: number) => {
      const len = Math.hypot(x1 - x0, z1 - z0);
      const steps = Math.max(1, Math.round(len / 4.2));
      const yaw = Math.atan2(x1 - x0, z1 - z0);
      for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        const x = x0 + (x1 - x0) * t;
        const z = z0 + (z1 - z0) * t;
        if (isOnAnyRoad(x, z, 4.5)) continue;
        const y = getTerrainHeight(x, z);
        dummy.position.set(x, y + 0.65, z);
        dummy.rotation.set(0, yaw, 0);
        dummy.scale.setScalar(1);
        dummy.updateMatrix();
        postMatrices.push(dummy.matrix.clone());

        if (i < steps) {
          const nx = x0 + (x1 - x0) * ((i + 1) / steps);
          const nz = z0 + (z1 - z0) * ((i + 1) / steps);
          if (isOnAnyRoad(nx, nz, 4.5)) continue;
          const ny = getTerrainHeight(nx, nz);
          const seg = Math.hypot(nx - x, nz - z);
          const pitch = Math.atan2(y - ny, seg);
          for (const hOff of [0.45, 0.92]) {
            dummy.position.set((x + nx) * 0.5, (y + ny) * 0.5 + hOff, (z + nz) * 0.5);
            dummy.rotation.set(pitch, yaw, 0);
            dummy.scale.set(1, 1, seg);
            dummy.updateMatrix();
            railMatrices.push(dummy.matrix.clone());
          }
        }
      }
    };

    // Split-rail perimeter fencing along scenic pastures & vineyard flanks
    addFenceSegment(-290, -3040, -180, -3040);
    addFenceSegment(-270, -2910, -180, -2910);
    addFenceSegment(-1240, -2960, -1040, -3010);
    addFenceSegment(-1420, -3600, -1260, -3560);
    addFenceSegment(600, -3660, 740, -3610);
    addFenceSegment(1060, -2930, 1260, -2910);
    addFenceSegment(390, -3260, 560, -3250);
    addFenceSegment(660, -3090, 860, -3080);

    if (postMatrices.length > 0) {
      this.fencePostFull = postMatrices.length;
      this.fencePostMesh = new THREE.InstancedMesh(
        new THREE.BoxGeometry(0.18, 1.45, 0.18),
        this.darkTimberMat,
        postMatrices.length
      );
      for (let i = 0; i < postMatrices.length; i++) this.fencePostMesh.setMatrixAt(i, postMatrices[i]);
      this.fencePostMesh.instanceMatrix.needsUpdate = true;
      this.scene.add(this.fencePostMesh);
    }
    if (railMatrices.length > 0) {
      this.fenceRailFull = railMatrices.length;
      this.fenceRailMesh = new THREE.InstancedMesh(
        new THREE.BoxGeometry(0.1, 0.14, 1.0),
        this.darkTimberMat,
        railMatrices.length
      );
      for (let i = 0; i < railMatrices.length; i++) this.fenceRailMesh.setMatrixAt(i, railMatrices[i]);
      this.fenceRailMesh.instanceMatrix.needsUpdate = true;
      this.scene.add(this.fenceRailMesh);
    }

    // Rolled cylindrical hay bales & stacked rectangular bales clustered near barns
    const baleRoundGeo = new THREE.CylinderGeometry(0.88, 0.88, 1.55, 12);
    baleRoundGeo.rotateZ(Math.PI * 0.5);
    const baleRectGeo = new THREE.BoxGeometry(1.15, 0.65, 2.05);
    const roundPos: [number, number, number][] = [
      [-286, -2968, 0.4], [-284, -2971, 0.3], [-282, -2968, 0.5],
      [-1158, -2896, -0.3], [-1161, -2899, -0.2],
      [614, -3708, 0.2], [617, -3710, 0.4], [611, -3709, 0.1],
      [-342, -3772, 0.8], [-344, -3775, 0.7],
    ];
    const roundMesh = new THREE.InstancedMesh(baleRoundGeo, this.hayStrawMat, roundPos.length);
    for (let i = 0; i < roundPos.length; i++) {
      const [bx, bz, yaw] = roundPos[i];
      dummy.position.set(bx, getTerrainHeight(bx, bz) + 0.88, bz);
      dummy.rotation.set(0, yaw, 0);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      roundMesh.setMatrixAt(i, dummy.matrix);
    }
    roundMesh.instanceMatrix.needsUpdate = true;
    this.scene.add(roundMesh);

    const rectStacks: [number, number, number, number][] = [
      [-334, -2948, 0.35, 0.32], [-334, -2948, 0.35, 0.97], [-332, -2947, 0.35, 0.32],
      [1120, -2968, -0.5, 0.32], [1120, -2968, -0.5, 0.97],
      [1594, -3408, -1.1, 0.32], [1594, -3408, -1.1, 0.97],
    ];
    const rectMesh = new THREE.InstancedMesh(baleRectGeo, this.hayStrawMat, rectStacks.length);
    for (let i = 0; i < rectStacks.length; i++) {
      const [bx, bz, yaw, hy] = rectStacks[i];
      dummy.position.set(bx, getTerrainHeight(bx, bz) + hy, bz);
      dummy.rotation.set(0, yaw, 0);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      rectMesh.setMatrixAt(i, dummy.matrix);
    }
    rectMesh.instanceMatrix.needsUpdate = true;
    this.scene.add(rectMesh);

    // Elevated redwood stave water tank beside the Napa winery barn
    const wt = new THREE.Group();
    const wtx = 532;
    const wtz = -3278;
    wt.position.set(wtx, getTerrainHeight(wtx, wtz), wtz);
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(0.32, 6.2, 0.32), this.darkTimberMat);
        leg.position.set(sx * 1.45, 2.8, sz * 1.45);
        wt.add(leg);
      }
    }
    const tank = new THREE.Mesh(
      new THREE.CylinderGeometry(2.2, 2.25, 3.8, 14),
      new THREE.MeshStandardMaterial({ map: this.textures.barnWoodMaps[1], roughness: 0.9 })
    );
    tank.position.y = 7.7;
    const tankRoof = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 2.55, 1.35, 14), this.roofMetalMat);
    tankRoof.position.y = 10.25;
    wt.add(tank, tankRoof);
    this.scene.add(wt);
  }

  /**
   * Prepares the Hwy 101 roadside diner pad at (180, -3862) with a clean parking apron & retro neon sign.
   * The inner 30m radius stays completely unobstructed so walkInStores.ts can place the enterable diner directly on it.
   */
  private buildDinerPadAndSign(): void {
    const pad = COUNTRYSIDE_PADS.find((p) => p.id === 'hwy101_diner');
    if (!pad) return;

    const lotMat = new THREE.MeshStandardMaterial({
      map: this.textures.patchedAsphalt.map,
      roughness: 0.9,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    });
    // Parking apron sitting north of the diner pad connecting cleanly toward Hwy 101 (Z = -3920)
    const lot = new THREE.Mesh(new THREE.BoxGeometry(46, 0.36, 26), lotMat);
    lot.position.set(pad.x, pad.y - 0.04, pad.z - 39);
    lot.receiveShadow = true;
    this.scene.add(lot);
    this.physics.addStaticBox(
      pad.x,
      pad.y - 0.14,
      pad.z - 39,
      23,
      0.24,
      13,
      { kind: 'ground', id: 'diner_parking_apron', material: 'asphalt' },
      1.05,
      this.worldMask
    );

    // Painted parking stall stripes (outside inner 30m circle)
    const stripeGeo = new THREE.BoxGeometry(0.24, 0.04, 5.2);
    const stripeMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.6 });
    for (let sx = -18; sx <= 18; sx += 4.5) {
      const s = new THREE.Mesh(stripeGeo, stripeMat);
      s.position.set(pad.x + sx, pad.y + 0.17, pad.z - 42);
      this.scene.add(s);
    }

    // Retro neon roadside diner pole sign outside the inner pad
    const signX = pad.x - 26;
    const signZ = pad.z - 40;
    const signY = getTerrainHeight(signX, signZ);
    const poleMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, metalness: 0.78, roughness: 0.25 });
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.42, 11.5, 10), poleMat);
    pole.position.set(signX, signY + 5.75, signZ);
    this.scene.add(pole);

    const signTex = makeCanvasTexture(
      512,
      256,
      (ctx, w, h) => {
        ctx.fillStyle = '#0f2136';
        ctx.fillRect(0, 0, w, h);
        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = 10;
        ctx.strokeRect(14, 14, w - 28, h - 28);
        ctx.fillStyle = '#fb7185';
        ctx.font = 'bold 64px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('SONOMA 101', w * 0.5, 92);
        ctx.fillStyle = '#fde047';
        ctx.font = 'bold 54px sans-serif';
        ctx.fillText('DINER · OPEN', w * 0.5, 178);
      },
      { clamp: true }
    );
    const signBoard = new THREE.Mesh(
      new THREE.BoxGeometry(7.2, 3.6, 0.45),
      new THREE.MeshStandardMaterial({
        map: signTex,
        emissiveMap: signTex,
        emissive: new THREE.Color(0xffffff),
        emissiveIntensity: 0.85,
        roughness: 0.3,
      })
    );
    signBoard.position.set(signX, signY + 11.2, signZ);
    signBoard.rotation.y = 0.2;
    this.scene.add(signBoard);
    this.physics.addStaticBox(
      signX,
      signY + 5.5,
      signZ,
      0.45,
      5.5,
      0.45,
      { kind: 'building', id: 'diner_neon_pole', material: 'metal' },
      0.8,
      this.worldMask
    );
  }

  public setGraphicsPreset(preset: GraphicsPreset): void {
    const ratio = preset === 'low' ? 0.52 : preset === 'medium' ? 0.78 : preset === 'high' ? 0.94 : 1.0;
    const cast = preset === 'high' || preset === 'ultra';

    if (this.vineCanopyMesh) this.vineCanopyMesh.count = Math.max(1, Math.floor(this.vineCanopyFull * ratio));
    if (this.vinePostMesh) this.vinePostMesh.count = Math.max(1, Math.floor(this.vinePostFull * ratio));
    if (this.vineWireMesh) this.vineWireMesh.count = Math.max(1, Math.floor(this.vineWireFull * ratio));
    if (this.vineTrunkMesh) this.vineTrunkMesh.count = Math.max(1, Math.floor(this.vineTrunkFull * ratio));
    if (this.fencePostMesh) this.fencePostMesh.count = Math.max(1, Math.floor(this.fencePostFull * ratio));
    if (this.fenceRailMesh) this.fenceRailMesh.count = Math.max(1, Math.floor(this.fenceRailFull * ratio));

    for (const m of this.shadowMeshes) {
      m.castShadow = cast;
    }
  }

  public update(dt: number): void {
    for (let i = 0; i < this.windmillRotors.length; i++) {
      this.windmillRotors[i].rotation.z -= dt * 0.65;
    }
  }

  public getStats(): {
    barnCount: number;
    uniqueBarnStyles: number;
    barnIds: string[];
    vineyardRows: number;
    farmhouseCount: number;
  } {
    return {
      barnCount: this.builtBarnIds.length,
      uniqueBarnStyles: this.uniqueBarnStyleCount,
      barnIds: [...this.builtBarnIds],
      vineyardRows: this.vineyardRowCount,
      farmhouseCount: this.farmhouseCount,
    };
  }
}
