import * as THREE from 'three';
import { COLLISION_GROUPS, WORLD, makeCollisionGroups } from '../core/config';
import { PhysicsWorld, RAPIER } from '../core/physics';
import type { TextureLibrary } from '../core/textures';
import type { GraphicsPreset } from '../core/types';
import {
  BUILDING_FOOTPRINTS,
  CITY_BLOCKS,
  COUNTRYSIDE_PADS,
  getTerrainHeight,
  isOnAnyRoad,
} from './cityLayout';

export type TreeSpeciesId =
  | 'coast_live_oak'
  | 'valley_oak'
  | 'coast_redwood'
  | 'monterey_cypress'
  | 'monterey_pine'
  | 'blue_gum_eucalyptus'
  | 'canary_palm'
  | 'mexican_fan_palm'
  | 'queen_palm'
  | 'jacaranda'
  | 'southern_magnolia'
  | 'ginkgo_biloba'
  | 'london_plane'
  | 'japanese_maple'
  | 'weeping_willow'
  | 'olive_tree'
  | 'italian_cypress'
  | 'california_buckeye'
  | 'brisbane_box'
  | 'cherry_sapling'
  | 'bay_laurel'
  | 'lombardy_poplar';

export interface TreeSpeciesDef {
  id: TreeSpeciesId;
  name: string;
  biome: 'park' | 'street' | 'coastal' | 'palm' | 'countryside' | 'ornamental';
  barkIdx: 0 | 1 | 2 | 3 | 4;
  leafIdx: 0 | 1 | 2 | 3 | 4 | 5;
  trunkColor: number;
  canopyColor: number;
  baseHeight: number;
  trunkRadius: number;
  colliderHeight: number;
  isPalm?: boolean;
  /** Subtle per-instance hue/warmth spread (0..0.15) */
  colorJitter: number;
}

export const TREE_SPECIES: readonly TreeSpeciesDef[] = [
  {
    id: 'coast_live_oak',
    name: 'Coast Live Oak',
    biome: 'countryside',
    barkIdx: 0,
    leafIdx: 0,
    trunkColor: 0xa29587,
    canopyColor: 0x8ea062,
    baseHeight: 10.5,
    trunkRadius: 0.62,
    colliderHeight: 4.0,
    colorJitter: 0.09,
  },
  {
    id: 'valley_oak',
    name: 'California Valley Oak',
    biome: 'countryside',
    barkIdx: 0,
    leafIdx: 0,
    trunkColor: 0xb5a898,
    canopyColor: 0xb7bc6a,
    baseHeight: 14.5,
    trunkRadius: 0.72,
    colliderHeight: 5.0,
    colorJitter: 0.1,
  },
  {
    id: 'coast_redwood',
    name: 'Coast Redwood',
    biome: 'park',
    barkIdx: 1,
    leafIdx: 3,
    trunkColor: 0xb9785f,
    canopyColor: 0x7da87a,
    baseHeight: 24.0,
    trunkRadius: 0.92,
    colliderHeight: 10.0,
    colorJitter: 0.08,
  },
  {
    id: 'monterey_cypress',
    name: 'Monterey Cypress',
    biome: 'coastal',
    barkIdx: 4,
    leafIdx: 3,
    trunkColor: 0x9b9288,
    canopyColor: 0x7f9f72,
    baseHeight: 11.8,
    trunkRadius: 0.64,
    colliderHeight: 4.6,
    colorJitter: 0.08,
  },
  {
    id: 'monterey_pine',
    name: 'Monterey Pine',
    biome: 'coastal',
    barkIdx: 4,
    leafIdx: 3,
    trunkColor: 0x7d6e62,
    canopyColor: 0x83ab6d,
    baseHeight: 15.8,
    trunkRadius: 0.56,
    colliderHeight: 6.5,
    colorJitter: 0.09,
  },
  {
    id: 'blue_gum_eucalyptus',
    name: 'Blue Gum Eucalyptus',
    biome: 'countryside',
    barkIdx: 2,
    leafIdx: 1,
    trunkColor: 0xd6d1c3,
    canopyColor: 0x89b5a6,
    baseHeight: 18.8,
    trunkRadius: 0.58,
    colliderHeight: 7.5,
    colorJitter: 0.08,
  },
  {
    id: 'canary_palm',
    name: 'Canary Island Date Palm',
    biome: 'palm',
    barkIdx: 3,
    leafIdx: 2,
    trunkColor: 0xb49675,
    canopyColor: 0x9ac178,
    baseHeight: 11.0,
    trunkRadius: 0.58,
    colliderHeight: 7.5,
    isPalm: true,
    colorJitter: 0.07,
  },
  {
    id: 'mexican_fan_palm',
    name: 'Mexican Fan Palm',
    biome: 'palm',
    barkIdx: 3,
    leafIdx: 2,
    trunkColor: 0xb8a38c,
    canopyColor: 0xa2c67c,
    baseHeight: 18.5,
    trunkRadius: 0.34,
    colliderHeight: 9.0,
    isPalm: true,
    colorJitter: 0.08,
  },
  {
    id: 'queen_palm',
    name: 'Queen Palm',
    biome: 'palm',
    barkIdx: 3,
    leafIdx: 2,
    trunkColor: 0xc2bcb4,
    canopyColor: 0x91bc6f,
    baseHeight: 12.2,
    trunkRadius: 0.32,
    colliderHeight: 7.0,
    isPalm: true,
    colorJitter: 0.07,
  },
  {
    id: 'jacaranda',
    name: 'Jacaranda',
    biome: 'street',
    barkIdx: 0,
    leafIdx: 4,
    trunkColor: 0xa4968c,
    canopyColor: 0xb896ff,
    baseHeight: 9.2,
    trunkRadius: 0.38,
    colliderHeight: 3.4,
    colorJitter: 0.08,
  },
  {
    id: 'southern_magnolia',
    name: 'Southern Magnolia',
    biome: 'ornamental',
    barkIdx: 4,
    leafIdx: 4,
    trunkColor: 0x8e8379,
    canopyColor: 0xe6f0dc,
    baseHeight: 9.6,
    trunkRadius: 0.44,
    colliderHeight: 3.6,
    colorJitter: 0.06,
  },
  {
    id: 'ginkgo_biloba',
    name: 'Ginkgo Biloba',
    biome: 'street',
    barkIdx: 0,
    leafIdx: 5,
    trunkColor: 0x9e9284,
    canopyColor: 0xffd042,
    baseHeight: 10.6,
    trunkRadius: 0.36,
    colliderHeight: 4.0,
    colorJitter: 0.08,
  },
  {
    id: 'london_plane',
    name: 'London Plane',
    biome: 'street',
    barkIdx: 2,
    leafIdx: 0,
    trunkColor: 0xcfc9bc,
    canopyColor: 0x9bc46c,
    baseHeight: 12.8,
    trunkRadius: 0.48,
    colliderHeight: 4.6,
    colorJitter: 0.08,
  },
  {
    id: 'japanese_maple',
    name: 'Japanese Maple',
    biome: 'ornamental',
    barkIdx: 0,
    leafIdx: 0,
    trunkColor: 0x8c7268,
    canopyColor: 0xdc4438,
    baseHeight: 5.8,
    trunkRadius: 0.24,
    colliderHeight: 2.2,
    colorJitter: 0.09,
  },
  {
    id: 'weeping_willow',
    name: 'Weeping Willow',
    biome: 'park',
    barkIdx: 0,
    leafIdx: 1,
    trunkColor: 0x928574,
    canopyColor: 0xa2c67e,
    baseHeight: 11.4,
    trunkRadius: 0.56,
    colliderHeight: 3.8,
    colorJitter: 0.08,
  },
  {
    id: 'olive_tree',
    name: 'Mediterranean Olive',
    biome: 'countryside',
    barkIdx: 2,
    leafIdx: 1,
    trunkColor: 0xbcb7ad,
    canopyColor: 0xb4c7a9,
    baseHeight: 6.4,
    trunkRadius: 0.34,
    colliderHeight: 2.4,
    colorJitter: 0.07,
  },
  {
    id: 'italian_cypress',
    name: 'Italian Cypress',
    biome: 'countryside',
    barkIdx: 4,
    leafIdx: 3,
    trunkColor: 0x7e7266,
    canopyColor: 0x6b9368,
    baseHeight: 13.8,
    trunkRadius: 0.26,
    colliderHeight: 5.5,
    colorJitter: 0.07,
  },
  {
    id: 'california_buckeye',
    name: 'California Buckeye',
    biome: 'countryside',
    barkIdx: 2,
    leafIdx: 5,
    trunkColor: 0xc8c3ba,
    canopyColor: 0xa7c976,
    baseHeight: 7.4,
    trunkRadius: 0.38,
    colliderHeight: 2.6,
    colorJitter: 0.08,
  },
  {
    id: 'brisbane_box',
    name: 'Brisbane Box',
    biome: 'street',
    barkIdx: 1,
    leafIdx: 5,
    trunkColor: 0xc29372,
    canopyColor: 0x8cb86f,
    baseHeight: 9.8,
    trunkRadius: 0.34,
    colliderHeight: 3.6,
    colorJitter: 0.08,
  },
  {
    id: 'cherry_sapling',
    name: 'Flowering Cherry',
    biome: 'street',
    barkIdx: 1,
    leafIdx: 4,
    trunkColor: 0x8f6b64,
    canopyColor: 0xffd6e6,
    baseHeight: 6.2,
    trunkRadius: 0.22,
    colliderHeight: 2.6,
    colorJitter: 0.07,
  },
  {
    id: 'bay_laurel',
    name: 'California Bay Laurel',
    biome: 'coastal',
    barkIdx: 4,
    leafIdx: 1,
    trunkColor: 0x847a6c,
    canopyColor: 0x769f69,
    baseHeight: 10.2,
    trunkRadius: 0.44,
    colliderHeight: 3.8,
    colorJitter: 0.08,
  },
  {
    id: 'lombardy_poplar',
    name: 'Lombardy Poplar',
    biome: 'countryside',
    barkIdx: 0,
    leafIdx: 5,
    trunkColor: 0xa49e93,
    canopyColor: 0xc6c95b,
    baseHeight: 16.5,
    trunkRadius: 0.36,
    colliderHeight: 6.0,
    colorJitter: 0.09,
  },
] as const;

const SPECIES_MAP = new Map<TreeSpeciesId, TreeSpeciesDef>(TREE_SPECIES.map((s) => [s.id, s]));

interface TreeInstanceRecord {
  x: number;
  y: number;
  z: number;
  scale: number;
  rotY: number;
  lean: number;
}

interface BuiltSpeciesMeshes {
  def: TreeSpeciesDef;
  trunkMesh: THREE.InstancedMesh;
  canopyMesh: THREE.InstancedMesh;
  fullCount: number;
}

function makeRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function hashSpecies(id: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < id.length; i++) {
    h ^= id.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/**
 * Merges multiple BufferGeometries into a single non-indexed geometry preserving
 * position, normal, uv, and vertex color attributes (defaulting color to white).
 */
function mergeGeometries(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  let totalVerts = 0;
  const nonIndexed: THREE.BufferGeometry[] = [];
  const tempConverted: THREE.BufferGeometry[] = [];
  for (const raw of parts) {
    const g = raw.index ? raw.toNonIndexed() : raw;
    if (g !== raw) tempConverted.push(g);
    if (!g.getAttribute('normal')) g.computeVertexNormals();
    nonIndexed.push(g);
    totalVerts += g.getAttribute('position').count;
  }

  const pos = new Float32Array(totalVerts * 3);
  const norm = new Float32Array(totalVerts * 3);
  const uv = new Float32Array(totalVerts * 2);
  const col = new Float32Array(totalVerts * 3);

  let vOffset = 0;
  for (const g of nonIndexed) {
    const p = g.getAttribute('position') as THREE.BufferAttribute;
    const n = g.getAttribute('normal') as THREE.BufferAttribute;
    const t = g.getAttribute('uv') as THREE.BufferAttribute | undefined;
    const c = g.getAttribute('color') as THREE.BufferAttribute | undefined;
    const count = p.count;

    for (let i = 0; i < count; i++) {
      const o3 = (vOffset + i) * 3;
      const o2 = (vOffset + i) * 2;
      pos[o3] = p.getX(i);
      pos[o3 + 1] = p.getY(i);
      pos[o3 + 2] = p.getZ(i);

      norm[o3] = n.getX(i);
      norm[o3 + 1] = n.getY(i);
      norm[o3 + 2] = n.getZ(i);

      if (t) {
        uv[o2] = t.getX(i);
        uv[o2 + 1] = t.getY(i);
      } else {
        uv[o2] = 0.5;
        uv[o2 + 1] = 0.5;
      }

      if (c) {
        col[o3] = c.getX(i);
        col[o3 + 1] = c.getY(i);
        col[o3 + 2] = c.getZ(i);
      } else {
        col[o3] = 1;
        col[o3 + 1] = 1;
        col[o3 + 2] = 1;
      }
    }
    vOffset += count;
  }
  for (const tmp of tempConverted) tmp.dispose();
  for (const orig of parts) orig.dispose();

  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(norm, 3));
  merged.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  merged.setAttribute('color', new THREE.BufferAttribute(col, 3));
  merged.computeBoundingSphere();
  merged.computeBoundingBox();
  return merged;
}

/**
 * Builds a curved multi-ring tubular trunk or branch segment following a sequence of centerline points.
 * Supports root-flare buttressing and vertex-color ambient occlusion without using any primitive cones.
 */
function buildBranchTube(
  points: THREE.Vector3[],
  radii: number[],
  radialSegs: number,
  colorBottom: THREE.Color,
  colorTop: THREE.Color,
  opts?: { vRepeat?: number; rootFlare?: number; fluteAmp?: number; capEnd?: boolean }
): THREE.BufferGeometry {
  const nRings = points.length;
  const vRepeat = opts?.vRepeat ?? 1.0;
  const rootFlare = opts?.rootFlare ?? 0;
  const fluteAmp = opts?.fluteAmp ?? 0;
  const capEnd = opts?.capEnd ?? false;

  const vertsPerRing = radialSegs + 1;
  const positions: number[] = [];
  const uvs: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];

  const tangent = new THREE.Vector3();
  const prevTangent = new THREE.Vector3(0, 1, 0);
  const frameN = new THREE.Vector3(1, 0, 0);
  const frameB = new THREE.Vector3(0, 0, 1);
  const rotQ = new THREE.Quaternion();
  const cTmp = new THREE.Color();

  let arcLen = 0;

  for (let i = 0; i < nRings; i++) {
    const p = points[i];
    if (i > 0) arcLen += p.distanceTo(points[i - 1]);
    if (i === 0) {
      tangent.subVectors(points[1], points[0]).normalize();
    } else if (i === nRings - 1) {
      tangent.subVectors(points[i], points[i - 1]).normalize();
    } else {
      tangent.subVectors(points[i + 1], points[i - 1]).normalize();
    }
    if (tangent.lengthSq() < 1e-6) tangent.set(0, 1, 0);

    if (i === 0) {
      const ref = Math.abs(tangent.y) < 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0);
      frameN.crossVectors(tangent, ref).normalize();
      frameB.crossVectors(tangent, frameN).normalize();
    } else {
      rotQ.setFromUnitVectors(prevTangent, tangent);
      frameN.applyQuaternion(rotQ).normalize();
      frameB.crossVectors(tangent, frameN).normalize();
    }
    prevTangent.copy(tangent);

    const t = i / Math.max(1, nRings - 1);
    cTmp.lerpColors(colorBottom, colorTop, t);
    const flare = i === 0 ? 1 + rootFlare : i === 1 ? 1 + rootFlare * 0.28 : 1;
    const baseR = radii[i] * flare;

    for (let s = 0; s <= radialSegs; s++) {
      const u = s / radialSegs;
      const ang = u * Math.PI * 2;
      const flute = fluteAmp > 0 ? 1 + Math.sin(ang * 5) * fluteAmp * (1 - t * 0.75) : 1;
      const r = baseR * flute;
      const ca = Math.cos(ang);
      const sa = Math.sin(ang);
      const vx = p.x + (frameN.x * ca + frameB.x * sa) * r;
      const vy = p.y + (frameN.y * ca + frameB.y * sa) * r;
      const vz = p.z + (frameN.z * ca + frameB.z * sa) * r;
      positions.push(vx, vy, vz);
      uvs.push(u, arcLen * 0.35 * vRepeat);
      colors.push(cTmp.r, cTmp.g, cTmp.b);
    }
  }

  for (let i = 0; i < nRings - 1; i++) {
    const row0 = i * vertsPerRing;
    const row1 = (i + 1) * vertsPerRing;
    for (let s = 0; s < radialSegs; s++) {
      const a = row0 + s;
      const b = row0 + s + 1;
      const c = row1 + s;
      const d = row1 + s + 1;
      indices.push(a, b, d, a, d, c);
    }
  }

  if (capEnd && radii[nRings - 1] > 0.03) {
    const centerIdx = positions.length / 3;
    const tip = points[nRings - 1];
    positions.push(tip.x, tip.y, tip.z);
    uvs.push(0.5, 0.5);
    colors.push(colorTop.r, colorTop.g, colorTop.b);
    const lastRow = (nRings - 1) * vertsPerRing;
    for (let s = 0; s < radialSegs; s++) {
      indices.push(lastRow + s, lastRow + s + 1, centerIdx);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function sampleQuadBezier(
  p0: THREE.Vector3,
  p1: THREE.Vector3,
  p2: THREE.Vector3,
  steps: number
): THREE.Vector3[] {
  const pts: THREE.Vector3[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const mt = 1 - t;
    pts.push(
      new THREE.Vector3(
        mt * mt * p0.x + 2 * mt * t * p1.x + t * t * p2.x,
        mt * mt * p0.y + 2 * mt * t * p1.y + t * t * p2.y,
        mt * mt * p0.z + 2 * mt * t * p1.z + t * t * p2.z
      )
    );
  }
  return pts;
}

function taperRadii(r0: number, r1: number, count: number): number[] {
  const out: number[] = [];
  for (let i = 0; i < count; i++) {
    const t = i / Math.max(1, count - 1);
    out.push(r0 + (r1 - r0) * Math.pow(t, 0.85));
  }
  return out;
}

/**
 * Single gently curved 2x2 botanical foliage sprig card (stem base at v=0, leaf tips at v=1).
 * Curves along both axes so cards catch dappled light from any viewing angle.
 */
function buildCurvedLeafCard(
  width: number,
  height: number,
  bendZ: number,
  cupZ: number,
  mat: THREE.Matrix4,
  cBase: THREE.Color,
  cTip: THREE.Color,
  centerStem = false
): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];
  const vTmp = new THREE.Vector3();
  const cTmp = new THREE.Color();

  const yOffset = centerStem ? -height * 0.48 : -height * 0.08;
  for (let iy = 0; iy <= 2; iy++) {
    const v = iy / 2;
    const ly = yOffset + v * height;
    const arch = Math.sin(v * Math.PI) * bendZ - v * v * bendZ * 0.35;
    cTmp.lerpColors(cBase, cTip, v);
    for (let ix = 0; ix <= 2; ix++) {
      const u = ix / 2;
      const lx = (u - 0.5) * width;
      const cup = (1 - Math.abs(u - 0.5) * 2) * cupZ * Math.sin(v * Math.PI);
      vTmp.set(lx, ly, arch + cup).applyMatrix4(mat);
      positions.push(vTmp.x, vTmp.y, vTmp.z);
      uvs.push(u, v);
      colors.push(cTmp.r, cTmp.g, cTmp.b);
    }
  }
  for (let iy = 0; iy < 2; iy++) {
    for (let ix = 0; ix < 2; ix++) {
      const a = iy * 3 + ix;
      const b = a + 1;
      const c = a + 3;
      const d = a + 4;
      indices.push(a, b, d, a, d, c);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Adds a volumetric 3-plane crossed foliage cluster (zero spheres or cones) oriented around `center`.
 */
function pushFoliageCluster(
  out: THREE.BufferGeometry[],
  center: THREE.Vector3,
  width: number,
  height: number,
  yaw: number,
  tilt: number,
  cBase: THREE.Color,
  cTip: THREE.Color,
  flatLayer = false
): void {
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const euler = new THREE.Euler();
  const s = new THREE.Vector3(1, 1, 1);

  if (flatLayer) {
    // Horizontal layered bough fan + two angled cross cards (redwood / cypress / cedar)
    euler.set(-Math.PI * 0.44 + tilt * 0.25, yaw, 0, 'YXZ');
    q.setFromEuler(euler);
    m.compose(center, q, s);
    out.push(buildCurvedLeafCard(width * 1.05, height * 1.05, -0.35, 0.22, m, cBase, cTip, true));

    euler.set(-Math.PI * 0.34, yaw + 1.05, tilt * 0.4, 'YXZ');
    q.setFromEuler(euler);
    m.compose(center.clone().add(new THREE.Vector3(0, height * 0.08, 0)), q, s);
    out.push(buildCurvedLeafCard(width * 0.92, height * 0.88, 0.32, 0.18, m, cBase, cTip, true));

    euler.set(-Math.PI * 0.26, yaw + 2.15, -tilt * 0.3, 'YXZ');
    q.setFromEuler(euler);
    m.compose(center.clone().add(new THREE.Vector3(0, -height * 0.05, 0)), q, s);
    out.push(buildCurvedLeafCard(width * 0.88, height * 0.84, 0.28, -0.18, m, cBase, cTip, true));
    return;
  }

  // Broadleaf / blossom volumetric 3-card rosette
  euler.set(tilt, yaw, 0, 'YXZ');
  q.setFromEuler(euler);
  m.compose(center, q, s);
  out.push(buildCurvedLeafCard(width, height, 0.35, 0.22, m, cBase, cTip, true));

  euler.set(-tilt * 0.7, yaw + 1.18, 0.16, 'YXZ');
  q.setFromEuler(euler);
  m.compose(center, q, s);
  out.push(buildCurvedLeafCard(width * 0.95, height * 0.96, -0.32, 0.2, m, cBase, cTip, true));

  // Slightly pitched canopy crown cap so aerial/helicopter views never look thin
  euler.set(-1.12 + tilt * 0.35, yaw + 2.25, -0.14, 'YXZ');
  q.setFromEuler(euler);
  m.compose(center.clone().add(new THREE.Vector3(0, height * 0.12, 0)), q, s);
  out.push(buildCurvedLeafCard(width * 0.98, height * 0.92, 0.26, 0.25, m, cBase, cTip, true));
}

/**
 * Curved V-folded multi-segment palm frond blade radiating from the crown heart.
 */
function buildPalmFrond(
  origin: THREE.Vector3,
  yaw: number,
  length: number,
  width: number,
  riseAngle: number,
  droopAmount: number,
  twist: number,
  cBase: THREE.Color,
  cTip: THREE.Color,
  segs = 6
): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];

  const dirX = Math.sin(yaw);
  const dirZ = Math.cos(yaw);
  const sideX = Math.cos(yaw);
  const sideZ = -Math.sin(yaw);
  const cTmp = new THREE.Color();

  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    const horiz = Math.cos(riseAngle) * length * t + Math.sin(t * Math.PI * 0.5) * length * 0.16;
    const vert = Math.sin(riseAngle) * length * t - t * t * droopAmount * length;
    const envWidth = width * (0.42 + 0.58 * Math.sin(Math.pow(t, 0.65) * Math.PI * 0.92));
    const vCreaseDrop = envWidth * 0.16;
    const tw = Math.sin(t * Math.PI) * twist;
    const cosTw = Math.cos(tw);
    const sinTw = Math.sin(tw);

    cTmp.lerpColors(cBase, cTip, t);
    const cx = origin.x + dirX * horiz;
    const cy = origin.y + vert;
    const cz = origin.z + dirZ * horiz;

    // Left edge, midrib spine, right edge
    const offL = -envWidth * 0.5;
    const offR = envWidth * 0.5;

    positions.push(
      cx + sideX * offL * cosTw,
      cy - vCreaseDrop + offL * sinTw,
      cz + sideZ * offL * cosTw
    );
    uvs.push(0, t);
    colors.push(cTmp.r * 0.92, cTmp.g * 0.94, cTmp.b * 0.92);

    positions.push(cx, cy + vCreaseDrop * 0.28, cz);
    uvs.push(0.5, t);
    colors.push(cTmp.r * 1.04, cTmp.g * 1.04, cTmp.b * 1.02);

    positions.push(
      cx + sideX * offR * cosTw,
      cy - vCreaseDrop + offR * sinTw,
      cz + sideZ * offR * cosTw
    );
    uvs.push(1, t);
    colors.push(cTmp.r * 0.92, cTmp.g * 0.94, cTmp.b * 0.92);
  }

  for (let i = 0; i < segs; i++) {
    const row = i * 3;
    const nxt = (i + 1) * 3;
    indices.push(row, row + 1, nxt + 1, row, nxt + 1, nxt);
    indices.push(row + 1, row + 2, nxt + 2, row + 1, nxt + 2, nxt + 1);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Generates bespoke multi-layered organic trunk + canopy BufferGeometries for each of the 22 SF/Marin species.
 * Strictly zero cone or sphere primitives.
 */
function buildSpeciesGeometries(def: TreeSpeciesDef): {
  trunkGeo: THREE.BufferGeometry;
  canopyGeo: THREE.BufferGeometry;
} {
  const rng = makeRng(hashSpecies(def.id) ^ 0x45a31c);
  const trunks: THREE.BufferGeometry[] = [];
  const canopies: THREE.BufferGeometry[] = [];

  const barkDark = new THREE.Color(0x6c655c);
  const barkMid = new THREE.Color(0x9a9288);
  const barkLight = new THREE.Color(0xb8b2a6);

  const leafDark = new THREE.Color(0x6c7566);
  const leafMid = new THREE.Color(0x8a9282);
  const leafBright = new THREE.Color(0xffffff);

  const addLimb = (
    p0: THREE.Vector3,
    ctrl: THREE.Vector3,
    p2: THREE.Vector3,
    r0: number,
    r1: number,
    radial = 5,
    steps = 4,
    flare = 0
  ) => {
    const pts = sampleQuadBezier(p0, ctrl, p2, steps);
    trunks.push(
      buildBranchTube(pts, taperRadii(r0, r1, pts.length), radial, barkDark, barkLight, {
        rootFlare: flare,
        capEnd: true,
      })
    );
  };

  switch (def.id) {
    case 'coast_live_oak': {
      addLimb(
        new THREE.Vector3(0, -0.3, 0),
        new THREE.Vector3(0.45, 2.0, -0.25),
        new THREE.Vector3(0.15, 4.1, 0.2),
        0.66,
        0.38,
        7,
        5,
        0.42
      );
      const branchAngles = [0.1, 1.32, 2.55, 3.82, 5.08];
      for (let i = 0; i < branchAngles.length; i++) {
        const a = branchAngles[i] + (rng() - 0.5) * 0.2;
        const reach = 3.6 + rng() * 1.6;
        const h0 = 2.6 + (i % 2) * 0.9;
        const start = new THREE.Vector3(0.1, h0, 0.1);
        const mid = new THREE.Vector3(Math.cos(a) * reach * 0.58, h0 + 2.2, Math.sin(a) * reach * 0.58);
        const tip = new THREE.Vector3(Math.cos(a) * reach, h0 + 3.0 + rng() * 1.1, Math.sin(a) * reach);
        addLimb(start, mid, tip, 0.28, 0.08, 5, 4);
        pushFoliageCluster(canopies, tip, 4.6, 3.8, rng() * Math.PI, 0.24, leafDark, leafBright);
        pushFoliageCluster(canopies, mid.clone().add(new THREE.Vector3(0, 1.1, 0)), 4.2, 3.3, rng() * Math.PI, 0.18, leafDark, leafMid);
      }
      pushFoliageCluster(canopies, new THREE.Vector3(0.1, 8.2, 0.1), 5.2, 4.0, 0.6, 0.14, leafMid, leafBright);
      break;
    }

    case 'valley_oak': {
      addLimb(
        new THREE.Vector3(0, -0.35, 0),
        new THREE.Vector3(-0.3, 3.2, 0.25),
        new THREE.Vector3(0.1, 6.2, -0.15),
        0.74,
        0.44,
        7,
        5,
        0.48
      );
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2 + rng() * 0.3;
        const reach = 4.6 + rng() * 1.8;
        const start = new THREE.Vector3(0.05, 4.2 + (i % 2) * 1.1, 0);
        const mid = new THREE.Vector3(Math.cos(a) * reach * 0.45, 7.6 + rng() * 1.2, Math.sin(a) * reach * 0.45);
        const tip = new THREE.Vector3(Math.cos(a) * reach, 9.8 + rng() * 1.8, Math.sin(a) * reach);
        addLimb(start, mid, tip, 0.28, 0.07, 5, 4);
        pushFoliageCluster(canopies, tip, 5.2, 4.2, a, 0.22, leafDark, leafBright);
        pushFoliageCluster(canopies, mid.clone().add(new THREE.Vector3(0, 1.5, 0)), 4.6, 3.6, a + 1.1, 0.15, leafMid, leafBright);
      }
      pushFoliageCluster(canopies, new THREE.Vector3(0, 12.2, 0), 5.8, 4.4, 1.2, 0.12, leafMid, leafBright);
      break;
    }

    case 'coast_redwood': {
      const h = 24.0;
      const pts: THREE.Vector3[] = [];
      const rads: number[] = [];
      for (let i = 0; i <= 7; i++) {
        const t = i / 7;
        pts.push(new THREE.Vector3(Math.sin(t * 2.2) * 0.18, -0.4 + t * (h + 0.4), Math.cos(t * 1.8) * 0.12));
        rads.push(0.95 * (1 - t * 0.88));
      }
      trunks.push(
        buildBranchTube(pts, rads, 7, barkDark, barkLight, {
          rootFlare: 0.42,
          fluteAmp: 0.11,
          vRepeat: 2.2,
          capEnd: true,
        })
      );
      // Tiered irregular horizontal layered needle boughs (no cones!)
      const tiers = 10;
      for (let ti = 0; ti < tiers; ti++) {
        const f = ti / (tiers - 1);
        const ty = 6.2 + f * 16.4;
        const spread = (1 - f * 0.72) * 4.4 + 0.9;
        const boughs = ti > 7 ? 3 : 4;
        const baseYaw = ti * 1.18;
        for (let b = 0; b < boughs; b++) {
          const a = baseYaw + (b / boughs) * Math.PI * 2 + (rng() - 0.5) * 0.35;
          const bLen = spread * (0.82 + rng() * 0.32);
          const p0 = new THREE.Vector3(0, ty, 0);
          const ctrl = new THREE.Vector3(Math.cos(a) * bLen * 0.55, ty - 0.38, Math.sin(a) * bLen * 0.55);
          const p2 = new THREE.Vector3(Math.cos(a) * bLen, ty - 0.18 + f * 0.5, Math.sin(a) * bLen);
          addLimb(p0, ctrl, p2, 0.16 * (1 - f * 0.5), 0.04, 4, 2);
          pushFoliageCluster(
            canopies,
            p2.clone().multiplyScalar(0.68).setY(ty + 0.12),
            bLen * 1.05,
            bLen * 0.88,
            a,
            0.12,
            leafDark,
            f > 0.65 ? leafBright : leafMid,
            true
          );
        }
      }
      pushFoliageCluster(canopies, new THREE.Vector3(0, 23.6, 0), 2.3, 2.2, 0.4, 0.08, leafMid, leafBright, true);
      break;
    }

    case 'monterey_cypress': {
      // Sculptural wind-swept leaning coastal silhouette with flat layered canopy clouds
      addLimb(
        new THREE.Vector3(0, -0.35, 0),
        new THREE.Vector3(1.1, 3.0, 0.4),
        new THREE.Vector3(1.9, 6.4, 0.25),
        0.65,
        0.34,
        7,
        5,
        0.46
      );
      const pads: [number, number, number, number, number][] = [
        [4.8, 7.6, 0.8, 4.9, 2.4],
        [2.6, 9.6, -2.5, 4.4, 2.2],
        [-1.8, 8.2, 1.4, 4.6, 2.3],
        [1.2, 10.6, 2.2, 4.0, 2.1],
        [2.2, 11.4, -0.2, 4.8, 2.2],
      ];
      for (const [px, py, pz, w, h] of pads) {
        const start = new THREE.Vector3(1.1, Math.min(py - 2.0, 5.2), 0.25);
        const tip = new THREE.Vector3(px, py - 0.35, pz);
        const ctrl = new THREE.Vector3((start.x + tip.x) * 0.55, py - 0.9, (start.z + tip.z) * 0.45);
        addLimb(start, ctrl, tip, 0.22, 0.06, 5, 4);
        pushFoliageCluster(canopies, new THREE.Vector3(px, py, pz), w, h * 1.45, rng() * Math.PI, 0.08, leafDark, leafBright, true);
      }
      break;
    }

    case 'monterey_pine': {
      addLimb(
        new THREE.Vector3(0, -0.35, 0),
        new THREE.Vector3(-0.35, 6.0, 0.28),
        new THREE.Vector3(0.42, 12.6, -0.15),
        0.58,
        0.24,
        6,
        6,
        0.34
      );
      const clusters: [number, number, number, number][] = [
        [2.9, 9.8, 1.1, 3.8],
        [-2.8, 10.8, -1.3, 4.0],
        [0.4, 12.4, -2.6, 3.8],
        [2.2, 13.6, -0.6, 3.6],
        [-1.8, 14.0, 1.9, 3.9],
        [0.3, 15.2, 0.1, 4.5],
      ];
      for (const [cx, cy, cz, w] of clusters) {
        const sY = Math.max(7.2, cy - 2.2);
        addLimb(
          new THREE.Vector3(0.15, sY, 0),
          new THREE.Vector3(cx * 0.52, cy - 0.6, cz * 0.52),
          new THREE.Vector3(cx, cy - 0.15, cz),
          0.18,
          0.05,
          4,
          3
        );
        pushFoliageCluster(canopies, new THREE.Vector3(cx, cy, cz), w, w * 0.8, rng() * Math.PI, 0.15, leafDark, leafBright, true);
      }
      break;
    }

    case 'blue_gum_eucalyptus': {
      addLimb(
        new THREE.Vector3(0, -0.35, 0),
        new THREE.Vector3(0.6, 7.0, -0.35),
        new THREE.Vector3(-0.25, 14.0, 0.2),
        0.58,
        0.24,
        7,
        6,
        0.32
      );
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2 + 0.35;
        const reach = 2.8 + rng() * 1.4;
        const sY = 9.4 + (i % 3) * 1.4;
        const tip = new THREE.Vector3(Math.cos(a) * reach, sY + 4.4 + rng() * 1.2, Math.sin(a) * reach);
        const mid = new THREE.Vector3(Math.cos(a) * reach * 0.6, sY + 2.8, Math.sin(a) * reach * 0.6);
        addLimb(new THREE.Vector3(0, sY, 0), mid, tip, 0.2, 0.05, 4, 3);
        pushFoliageCluster(canopies, tip, 3.6, 4.4, a, 0.28, leafDark, leafBright);
        // Hanging blue-gum leaf cluster below branch tip
        pushFoliageCluster(
          canopies,
          tip.clone().add(new THREE.Vector3(0, -1.6, 0)),
          3.1,
          3.8,
          a + 1.2,
          Math.PI - 0.15,
          leafDark,
          leafMid
        );
      }
      pushFoliageCluster(canopies, new THREE.Vector3(-0.1, 17.8, 0.1), 4.0, 4.6, 0.8, 0.18, leafMid, leafBright);
      break;
    }

    case 'canary_palm': {
      // Thick diamond-patterned curved trunk + 18 arched pinnate fronds
      const top = new THREE.Vector3(0.45, 9.6, 0.2);
      const pts = sampleQuadBezier(new THREE.Vector3(0, -0.35, 0), new THREE.Vector3(0.15, 4.5, 0.4), top, 6);
      trunks.push(
        buildBranchTube(pts, [0.76, 0.62, 0.56, 0.54, 0.56, 0.64, 0.72], 8, barkDark, barkLight, {
          rootFlare: 0.22,
          vRepeat: 1.8,
          capEnd: true,
        })
      );
      const frondOrigin = top.clone().add(new THREE.Vector3(0, 0.15, 0));
      const rings: { count: number; len: number; wid: number; rise: number; droop: number }[] = [
        { count: 6, len: 4.5, wid: 1.65, rise: 0.92, droop: 0.52 },
        { count: 6, len: 5.2, wid: 1.85, rise: 0.48, droop: 0.62 },
        { count: 6, len: 4.9, wid: 1.72, rise: 0.08, droop: 0.68 },
      ];
      let ri = 0;
      for (const ring of rings) {
        for (let i = 0; i < ring.count; i++) {
          const yaw = (i / ring.count) * Math.PI * 2 + ri * 0.52 + (rng() - 0.5) * 0.16;
          canopies.push(
            buildPalmFrond(
              frondOrigin,
              yaw,
              ring.len * (0.92 + rng() * 0.16),
              ring.wid,
              ring.rise + (rng() - 0.5) * 0.1,
              ring.droop,
              (rng() - 0.5) * 0.26,
              leafDark,
              leafBright,
              6
            )
          );
        }
        ri++;
      }
      break;
    }

    case 'mexican_fan_palm': {
      const top = new THREE.Vector3(1.15, 17.6, 0.45);
      const pts = sampleQuadBezier(new THREE.Vector3(0, -0.35, 0), new THREE.Vector3(-0.35, 8.2, 0.8), top, 8);
      trunks.push(
        buildBranchTube(pts, [0.46, 0.36, 0.32, 0.3, 0.28, 0.27, 0.27, 0.29, 0.34], 7, barkDark, barkLight, {
          rootFlare: 0.24,
          vRepeat: 2.8,
          capEnd: true,
        })
      );
      const frondOrigin = top.clone().add(new THREE.Vector3(0, 0.1, 0));
      for (let i = 0; i < 16; i++) {
        const ring = i < 5 ? 0 : i < 11 ? 1 : 2;
        const idx = ring === 0 ? i : ring === 1 ? i - 5 : i - 11;
        const cnt = ring === 0 ? 5 : ring === 1 ? 6 : 5;
        const yaw = (idx / cnt) * Math.PI * 2 + ring * 0.61 + (rng() - 0.5) * 0.2;
        const rise = ring === 0 ? 0.96 : ring === 1 ? 0.42 : -0.05;
        const droop = ring === 0 ? 0.46 : ring === 1 ? 0.58 : 0.72;
        canopies.push(
          buildPalmFrond(frondOrigin, yaw, 3.0 + ring * 0.25, 1.38, rise, droop, (rng() - 0.5) * 0.25, leafDark, leafBright, 5)
        );
      }
      break;
    }

    case 'queen_palm': {
      const top = new THREE.Vector3(-0.55, 11.4, 0.35);
      const pts = sampleQuadBezier(new THREE.Vector3(0, -0.35, 0), new THREE.Vector3(0.25, 5.2, -0.1), top, 7);
      trunks.push(
        buildBranchTube(pts, [0.42, 0.34, 0.31, 0.29, 0.28, 0.28, 0.29, 0.33], 7, barkDark, barkLight, {
          rootFlare: 0.2,
          vRepeat: 2.0,
          capEnd: true,
        })
      );
      for (let i = 0; i < 15; i++) {
        const ring = i < 5 ? 0 : i < 10 ? 1 : 2;
        const yaw = ((i % 5) / 5) * Math.PI * 2 + ring * 0.63 + (rng() - 0.5) * 0.14;
        canopies.push(
          buildPalmFrond(
            top,
            yaw,
            4.2 + (ring === 1 ? 0.4 : 0),
            1.6,
            ring === 0 ? 0.85 : ring === 1 ? 0.38 : -0.08,
            ring === 0 ? 0.66 : 0.78,
            (rng() - 0.5) * 0.24,
            leafDark,
            leafBright,
            6
          )
        );
      }
      break;
    }

    case 'jacaranda': {
      addLimb(
        new THREE.Vector3(0, -0.3, 0),
        new THREE.Vector3(0.18, 2.0, 0.12),
        new THREE.Vector3(-0.1, 3.8, -0.1),
        0.38,
        0.24,
        6,
        4,
        0.28
      );
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2 + 0.2;
        const reach = 2.9 + rng() * 1.1;
        const mid = new THREE.Vector3(Math.cos(a) * reach * 0.55, 5.4, Math.sin(a) * reach * 0.55);
        const tip = new THREE.Vector3(Math.cos(a) * reach, 6.8 + rng() * 1.3, Math.sin(a) * reach);
        addLimb(new THREE.Vector3(-0.05, 3.4, -0.05), mid, tip, 0.18, 0.05, 4, 3);
        pushFoliageCluster(canopies, tip, 3.8, 3.0, a, 0.2, leafMid, leafBright);
        pushFoliageCluster(canopies, mid.clone().add(new THREE.Vector3(0, 1.0, 0)), 3.2, 2.6, a + 0.9, 0.14, leafDark, leafMid);
      }
      pushFoliageCluster(canopies, new THREE.Vector3(0, 8.1, 0), 4.2, 3.2, 0.4, 0.1, leafMid, leafBright);
      break;
    }

    case 'southern_magnolia': {
      addLimb(
        new THREE.Vector3(0, -0.3, 0),
        new THREE.Vector3(0.12, 2.4, -0.08),
        new THREE.Vector3(0, 4.8, 0.05),
        0.46,
        0.26,
        6,
        4,
        0.3
      );
      const deepGreen = new THREE.Color(0x52734d);
      const creamBlossom = new THREE.Color(0xfffbe8);
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2 + 0.15;
        const tier = i % 2;
        const reach = tier === 0 ? 3.1 : 2.3;
        const ty = tier === 0 ? 5.6 : 7.6;
        const tip = new THREE.Vector3(Math.cos(a) * reach, ty, Math.sin(a) * reach);
        addLimb(new THREE.Vector3(0, ty - 1.8, 0), new THREE.Vector3(tip.x * 0.5, ty - 0.8, tip.z * 0.5), tip, 0.18, 0.05, 4, 3);
        pushFoliageCluster(canopies, tip, 3.8, 3.3, a, 0.22, deepGreen, creamBlossom);
      }
      pushFoliageCluster(canopies, new THREE.Vector3(0, 8.8, 0), 3.6, 3.2, 0.8, 0.12, deepGreen, creamBlossom);
      break;
    }

    case 'ginkgo_biloba': {
      addLimb(
        new THREE.Vector3(0, -0.3, 0),
        new THREE.Vector3(0.08, 3.5, 0),
        new THREE.Vector3(-0.08, 7.6, 0.08),
        0.36,
        0.16,
        6,
        5,
        0.24
      );
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2 + 0.4;
        const sY = 3.8 + i * 0.72;
        const r = (1 - i * 0.08) * 2.5;
        const tip = new THREE.Vector3(Math.cos(a) * r, sY + 2.5, Math.sin(a) * r);
        addLimb(new THREE.Vector3(0, sY, 0), new THREE.Vector3(tip.x * 0.55, sY + 1.4, tip.z * 0.55), tip, 0.14, 0.04, 4, 3);
        pushFoliageCluster(canopies, tip, 3.1, 3.0, a, 0.26, leafMid, leafBright);
      }
      pushFoliageCluster(canopies, new THREE.Vector3(0, 9.6, 0), 3.2, 3.3, 0.7, 0.12, leafMid, leafBright);
      break;
    }

    case 'london_plane': {
      addLimb(
        new THREE.Vector3(0, -0.3, 0),
        new THREE.Vector3(-0.15, 2.8, 0.1),
        new THREE.Vector3(0.1, 5.4, -0.1),
        0.5,
        0.32,
        6,
        4,
        0.32
      );
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2 + 0.1;
        const reach = 3.6 + rng() * 1.1;
        const tip = new THREE.Vector3(Math.cos(a) * reach, 8.8 + (i % 2) * 1.4, Math.sin(a) * reach);
        const mid = new THREE.Vector3(tip.x * 0.55, 7.0, tip.z * 0.55);
        addLimb(new THREE.Vector3(0, 4.6, 0), mid, tip, 0.22, 0.06, 4, 3);
        pushFoliageCluster(canopies, tip, 4.4, 3.8, a, 0.2, leafDark, leafBright);
      }
      pushFoliageCluster(canopies, new THREE.Vector3(0, 11.4, 0), 4.8, 4.0, 0.9, 0.12, leafMid, leafBright);
      break;
    }

    case 'japanese_maple': {
      // Delicate multi-stem twisting branches + tiered crimson foliage cards
      const stems = 3;
      for (let s = 0; s < stems; s++) {
        const a = (s / stems) * Math.PI * 2 + 0.2;
        const lean = 1.6 + s * 0.25;
        const tip = new THREE.Vector3(Math.cos(a) * lean, 3.8 + s * 0.55, Math.sin(a) * lean);
        const ctrl = new THREE.Vector3(Math.cos(a + 0.45) * 0.85, 2.1, Math.sin(a + 0.45) * 0.85);
        addLimb(new THREE.Vector3(0, -0.25, 0), ctrl, tip, 0.18, 0.05, 5, 4, 0.2);
        pushFoliageCluster(canopies, tip, 2.9, 2.2, a, 0.12, leafDark, leafBright, true);
        const subTip = tip.clone().add(new THREE.Vector3(Math.cos(a - 0.8) * 1.35, 0.95, Math.sin(a - 0.8) * 1.35));
        addLimb(tip.clone().multiplyScalar(0.75).setY(tip.y - 0.7), tip, subTip, 0.09, 0.03, 4, 2);
        pushFoliageCluster(canopies, subTip, 2.6, 1.9, a + 1.0, 0.08, leafMid, leafBright, true);
      }
      break;
    }

    case 'weeping_willow': {
      addLimb(
        new THREE.Vector3(0, -0.35, 0),
        new THREE.Vector3(0.3, 2.6, -0.2),
        new THREE.Vector3(0, 5.2, 0),
        0.62,
        0.38,
        7,
        5,
        0.44
      );
      for (let i = 0; i < 7; i++) {
        const a = (i / 7) * Math.PI * 2 + 0.25;
        const reach = 3.8 + rng() * 0.8;
        const mid = new THREE.Vector3(Math.cos(a) * reach * 0.58, 7.6, Math.sin(a) * reach * 0.58);
        const tip = new THREE.Vector3(Math.cos(a) * reach, 6.2, Math.sin(a) * reach);
        addLimb(new THREE.Vector3(0, 4.4, 0), mid, tip, 0.22, 0.06, 4, 4);
        pushFoliageCluster(canopies, mid.clone().add(new THREE.Vector3(0, 0.8, 0)), 4.0, 3.2, a, 0.2, leafMid, leafBright);
        // Hanging willow curtain strip (inverted card drooping downward)
        const m = new THREE.Matrix4();
        const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI - 0.08, a, 0, 'YXZ'));
        m.compose(new THREE.Vector3(tip.x, tip.y - 2.1, tip.z), q, new THREE.Vector3(1, 1, 1));
        canopies.push(buildCurvedLeafCard(2.8, 4.8, 0.35, 0.25, m, leafBright, leafDark, true));
        const q2 = new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI + 0.08, a + 1.15, 0, 'YXZ'));
        m.compose(new THREE.Vector3(tip.x * 0.82, tip.y - 2.4, tip.z * 0.82), q2, new THREE.Vector3(1, 1, 1));
        canopies.push(buildCurvedLeafCard(2.6, 5.1, -0.3, 0.2, m, leafBright, leafDark, true));
      }
      pushFoliageCluster(canopies, new THREE.Vector3(0, 9.2, 0), 4.6, 3.4, 0.4, 0.1, leafMid, leafBright);
      break;
    }

    case 'olive_tree': {
      // Twisted multi-stem silvery trunks + airy silver-green clusters
      for (let s = 0; s < 3; s++) {
        const a = (s / 3) * Math.PI * 2 + 0.5;
        const tip = new THREE.Vector3(Math.cos(a) * 1.45, 3.2 + (s % 2) * 0.6, Math.sin(a) * 1.45);
        const ctrl = new THREE.Vector3(Math.cos(a - 0.55) * 0.72, 1.5, Math.sin(a - 0.55) * 0.72);
        addLimb(new THREE.Vector3(0, -0.25, 0), ctrl, tip, 0.26, 0.09, 5, 4, 0.28);
        pushFoliageCluster(canopies, tip.clone().add(new THREE.Vector3(Math.cos(a) * 0.9, 1.0, Math.sin(a) * 0.9)), 3.3, 2.7, a, 0.24, leafDark, leafBright);
        pushFoliageCluster(canopies, tip.clone().add(new THREE.Vector3(0, 1.7, 0)), 2.9, 2.4, a + 1.4, 0.15, leafMid, leafBright);
      }
      pushFoliageCluster(canopies, new THREE.Vector3(0, 5.4, 0), 3.4, 2.5, 0.2, 0.1, leafMid, leafBright);
      break;
    }

    case 'italian_cypress': {
      // Tall narrow columnar stacked irregular alpha-foliage tufts along slender trunk (no cones!)
      addLimb(
        new THREE.Vector3(0, -0.3, 0),
        new THREE.Vector3(0.05, 6.2, 0),
        new THREE.Vector3(0, 12.6, 0),
        0.26,
        0.06,
        5,
        5,
        0.16
      );
      const layers = 11;
      for (let i = 0; i < layers; i++) {
        const t = i / (layers - 1);
        const ly = 2.0 + t * 10.6;
        // Narrow columnar spindle envelope tapering cleanly to a soft irregular spire
        const env = Math.sin(Math.pow(t, 0.65) * Math.PI * 0.92 + 0.18);
        const w = 1.0 + env * 1.45;
        const h = 2.5 + (1 - t * 0.35) * 0.9;
        const yaw = i * 1.37 + rng() * 0.25;
        const m = new THREE.Matrix4();
        const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.14, yaw, 0, 'YXZ'));
        m.compose(new THREE.Vector3((rng() - 0.5) * 0.15, ly, (rng() - 0.5) * 0.15), q, new THREE.Vector3(1, 1, 1));
        canopies.push(buildCurvedLeafCard(w, h, 0.28, 0.2, m, leafDark, t > 0.7 ? leafBright : leafMid, true));

        q.setFromEuler(new THREE.Euler(-0.12, yaw + 1.57, 0, 'YXZ'));
        m.compose(new THREE.Vector3((rng() - 0.5) * 0.15, ly + 0.15, (rng() - 0.5) * 0.15), q, new THREE.Vector3(1, 1, 1));
        canopies.push(buildCurvedLeafCard(w * 0.96, h, -0.26, 0.2, m, leafDark, t > 0.7 ? leafBright : leafMid, true));
      }
      break;
    }

    case 'california_buckeye': {
      addLimb(
        new THREE.Vector3(0, -0.25, 0),
        new THREE.Vector3(-0.22, 1.3, 0.12),
        new THREE.Vector3(0.08, 2.5, 0),
        0.4,
        0.26,
        6,
        4,
        0.34
      );
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2 + 0.3;
        const r = 2.8 + rng() * 0.7;
        const tip = new THREE.Vector3(Math.cos(a) * r, 4.9 + (i % 2) * 0.8, Math.sin(a) * r);
        addLimb(new THREE.Vector3(0, 2.1, 0), new THREE.Vector3(tip.x * 0.55, 3.6, tip.z * 0.55), tip, 0.17, 0.05, 4, 3);
        pushFoliageCluster(canopies, tip, 3.4, 2.8, a, 0.2, leafDark, leafBright);
      }
      pushFoliageCluster(canopies, new THREE.Vector3(0, 6.4, 0), 3.6, 2.9, 1.0, 0.12, leafMid, leafBright);
      break;
    }

    case 'brisbane_box': {
      addLimb(
        new THREE.Vector3(0, -0.3, 0),
        new THREE.Vector3(0.1, 2.6, -0.05),
        new THREE.Vector3(-0.05, 5.1, 0.08),
        0.36,
        0.22,
        6,
        4,
        0.25
      );
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2 + 0.22;
        const tip = new THREE.Vector3(Math.cos(a) * 2.7, 7.2 + (i % 2) * 0.9, Math.sin(a) * 2.7);
        addLimb(new THREE.Vector3(0, 4.3, 0), new THREE.Vector3(tip.x * 0.5, 6.0, tip.z * 0.5), tip, 0.15, 0.04, 4, 3);
        pushFoliageCluster(canopies, tip, 3.3, 3.0, a, 0.2, leafDark, leafBright);
      }
      pushFoliageCluster(canopies, new THREE.Vector3(0, 8.8, 0), 3.5, 3.1, 0.5, 0.12, leafMid, leafBright);
      break;
    }

    case 'cherry_sapling': {
      addLimb(
        new THREE.Vector3(0, -0.25, 0),
        new THREE.Vector3(0.12, 1.6, 0.06),
        new THREE.Vector3(-0.06, 3.0, -0.04),
        0.22,
        0.12,
        5,
        4,
        0.2
      );
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * Math.PI * 2 + 0.45;
        const tip = new THREE.Vector3(Math.cos(a) * 2.0, 4.7 + (i % 2) * 0.55, Math.sin(a) * 2.0);
        addLimb(new THREE.Vector3(0, 2.7, 0), new THREE.Vector3(tip.x * 0.55, 3.8, tip.z * 0.55), tip, 0.09, 0.03, 4, 2);
        pushFoliageCluster(canopies, tip, 2.7, 2.3, a, 0.22, leafMid, leafBright);
      }
      pushFoliageCluster(canopies, new THREE.Vector3(0, 5.5, 0), 2.8, 2.3, 0.3, 0.12, leafMid, leafBright);
      break;
    }

    case 'bay_laurel': {
      // Wind-leaning Marin hillside multi-forked laurel
      addLimb(
        new THREE.Vector3(0, -0.3, 0),
        new THREE.Vector3(0.55, 2.2, 0.2),
        new THREE.Vector3(0.95, 4.6, 0.35),
        0.44,
        0.26,
        6,
        4,
        0.34
      );
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2 + 0.3;
        const tip = new THREE.Vector3(0.85 + Math.cos(a) * 2.9, 6.8 + (i % 2) * 1.3, 0.3 + Math.sin(a) * 2.6);
        addLimb(new THREE.Vector3(0.65, 3.9, 0.22), new THREE.Vector3(tip.x * 0.65, 5.6, tip.z * 0.65), tip, 0.18, 0.05, 4, 3);
        pushFoliageCluster(canopies, tip, 3.6, 3.1, a, 0.2, leafDark, leafBright);
      }
      pushFoliageCluster(canopies, new THREE.Vector3(0.9, 9.1, 0.3), 3.8, 3.2, 0.8, 0.14, leafMid, leafBright);
      break;
    }

    case 'lombardy_poplar': {
      // Tall slender vineyard windbreak with steep upward branches & shimmering golden-green leaf cards
      addLimb(
        new THREE.Vector3(0, -0.3, 0),
        new THREE.Vector3(0.06, 7.2, 0),
        new THREE.Vector3(0, 15.2, 0),
        0.38,
        0.08,
        6,
        5,
        0.22
      );
      const tiers = 8;
      for (let i = 0; i < tiers; i++) {
        const f = i / (tiers - 1);
        const sy = 2.6 + f * 10.6;
        const spread = (1 - Math.abs(f - 0.38) * 1.05) * 1.9 + 0.65;
        const cnt = f > 0.78 ? 2 : 3;
        for (let b = 0; b < cnt; b++) {
          const a = i * 1.2 + (b / cnt) * Math.PI * 2;
          const tip = new THREE.Vector3(Math.cos(a) * spread, sy + 2.5, Math.sin(a) * spread);
          addLimb(new THREE.Vector3(0, sy, 0), new THREE.Vector3(tip.x * 0.45, sy + 1.2, tip.z * 0.45), tip, 0.1, 0.03, 4, 2);
          pushFoliageCluster(canopies, tip, 2.5, 3.2, a, 0.18, leafDark, leafBright);
        }
      }
      pushFoliageCluster(canopies, new THREE.Vector3(0, 16.0, 0), 2.3, 2.8, 0.4, 0.1, leafMid, leafBright);
      break;
    }
  }

  return {
    trunkGeo: mergeGeometries(trunks),
    canopyGeo: mergeGeometries(canopies),
  };
}

export class TreeLibrary {
  private scene: THREE.Scene;
  private physics: PhysicsWorld;
  private textures: TextureLibrary;
  private worldMask: number;

  private pending = new Map<TreeSpeciesId, TreeInstanceRecord[]>();
  private built: BuiltSpeciesMeshes[] = [];
  private trunkColliders: RAPIER.Collider[] = [];
  private finalized = false;

  private windUniforms = {
    uWindTime: { value: 0 },
    uWindStrength: { value: 0.28 },
  };
  private currentPreset: GraphicsPreset = 'medium';

  constructor(scene: THREE.Scene, physics: PhysicsWorld, textures: TextureLibrary) {
    this.scene = scene;
    this.physics = physics;
    this.textures = textures;
    this.worldMask = makeCollisionGroups(COLLISION_GROUPS.WORLD, 0xffff);
    for (const s of TREE_SPECIES) {
      this.pending.set(s.id, []);
    }
  }

  public addTree(
    speciesId: TreeSpeciesId,
    x: number,
    y: number,
    z: number,
    scale = 1.0,
    rotY = 0,
    lean = 0
  ): void {
    const list = this.pending.get(speciesId);
    if (!list) return;
    list.push({ x, y, z, scale, rotY, lean });
  }

  private isInsideRestrictedArea(
    x: number,
    z: number,
    y: number,
    extraBlock?: (x: number, z: number, radius: number) => boolean
  ): boolean {
    if (y < WORLD.OCEAN_LEVEL + 0.6) return true;
    // Fort Solis Air Base plateau & apron clearance
    if (
      x >= WORLD.MILITARY_MIN_X - 28 &&
      x <= WORLD.MILITARY_MAX_X + 28 &&
      z >= WORLD.MILITARY_MIN_Z - 28 &&
      z <= WORLD.MILITARY_MAX_Z + 28
    ) {
      return true;
    }
    // SFO Airport & SE Container Port aprons
    if (x < -820 && z > 940) return true;
    if (x > 420 && z > 820) return true;
    // Keep Wine Country building pads clear (diner pad especially must stay open)
    for (const pad of COUNTRYSIDE_PADS) {
      const dx = x - pad.x;
      const dz = z - pad.z;
      const r = pad.radius + (pad.id === 'hwy101_diner' ? 8 : 6);
      if (dx * dx + dz * dz < r * r) return true;
    }
    // Road clearance check
    if (isOnAnyRoad(x, z, 3.5)) return true;
    // Building footprint safety check
    for (let i = 0; i < BUILDING_FOOTPRINTS.length; i++) {
      const b = BUILDING_FOOTPRINTS[i];
      if (Math.abs(x - b.x) < b.w * 0.5 + 3.2 && Math.abs(z - b.z) < b.d * 0.5 + 3.2) {
        return true;
      }
    }
    if (extraBlock && extraBlock(x, z, 3.2)) return true;
    return false;
  }

  /**
   * Populates Golden Gate Park, Marin Headlands, Victorian hill parks, Embarcadero/Market palm boulevards,
   * Chinatown/Mission/Financial street trees, and Marin & Wine Country groves across all 22 distinct species.
   */
  public populateWorld(isBlocked?: (x: number, z: number, radius: number) => boolean): void {
    const rng = makeRng(4502026);
    const tryPlace = (speciesId: TreeSpeciesId, x: number, z: number, minScale = 0.78, maxScale = 1.28, leanMax = 0.06): boolean => {
      const y = getTerrainHeight(x, z);
      if (this.isInsideRestrictedArea(x, z, y, isBlocked)) return false;
      const scale = minScale + rng() * (maxScale - minScale);
      this.addTree(speciesId, x, y - 0.14, z, scale, rng() * Math.PI * 2, (rng() - 0.5) * leanMax * 2);
      return true;
    };

    const parkSpecies: TreeSpeciesId[] = [
      'coast_redwood',
      'monterey_cypress',
      'monterey_pine',
      'coast_live_oak',
      'japanese_maple',
      'weeping_willow',
      'southern_magnolia',
      'blue_gum_eucalyptus',
      'california_buckeye',
    ];
    const victorianSpecies: TreeSpeciesId[] = [
      'jacaranda',
      'cherry_sapling',
      'ginkgo_biloba',
      'southern_magnolia',
      'japanese_maple',
      'brisbane_box',
      'london_plane',
      'italian_cypress',
    ];
    const streetSpecies: TreeSpeciesId[] = [
      'ginkgo_biloba',
      'jacaranda',
      'cherry_sapling',
      'london_plane',
      'brisbane_box',
      'southern_magnolia',
    ];
    const marinSpecies: TreeSpeciesId[] = [
      'monterey_cypress',
      'monterey_pine',
      'bay_laurel',
      'coast_live_oak',
      'blue_gum_eucalyptus',
    ];
    const countrysideSpecies: TreeSpeciesId[] = [
      'coast_live_oak',
      'valley_oak',
      'coast_redwood',
      'lombardy_poplar',
      'olive_tree',
      'italian_cypress',
      'bay_laurel',
      'blue_gum_eucalyptus',
      'california_buckeye',
    ];

    // 1. Urban blocks: park groves, hill parks, boulevard palms & cultural street trees
    for (const block of CITY_BLOCKS) {
      if (block.district === 'park') {
        // Golden Gate Park lush multi-species groves
        let placed = 0;
        for (let attempt = 0; attempt < 95 && placed < 44; attempt++) {
          const tx = block.cx + (rng() - 0.5) * (block.lotSizeX - 4);
          const tz = block.cz + (rng() - 0.5) * (block.lotSizeZ - 4);
          const sp = parkSpecies[Math.floor(rng() * parkSpecies.length)];
          if (tryPlace(sp, tx, tz, 0.84, 1.32, 0.05)) placed++;
        }
      } else if (block.district === 'plaza') {
        // Civic plazas framed with specimen magnolias, jacarandas, ginkgos & Japanese maples
        const corners: [number, number][] = [
          [-1, -1],
          [1, -1],
          [-1, 1],
          [1, 1],
        ];
        for (let ci = 0; ci < corners.length; ci++) {
          const [sx, sz] = corners[ci];
          const tx = block.cx + sx * (block.sizeX * 0.5 - 5.2);
          const tz = block.cz + sz * (block.sizeZ * 0.5 - 5.2);
          const sp = victorianSpecies[(ci + block.gx) % victorianSpecies.length];
          tryPlace(sp, tx, tz, 0.86, 1.18, 0.04);
        }
      } else if (block.district === 'wharf' || block.district === 'beachfront') {
        // Coastal Embarcadero / Fisherman's Wharf & Ocean Beach palm promenade
        const palmOpts: TreeSpeciesId[] = ['canary_palm', 'mexican_fan_palm', 'queen_palm'];
        const xEdge = block.district === 'wharf' ? block.cx + block.sizeX * 0.5 - 4.2 : block.cx - block.sizeX * 0.5 + 4.2;
        for (let k = -2; k <= 2; k++) {
          const tz = block.cz + k * 19;
          const sp = palmOpts[(k + 5 + block.gz) % palmOpts.length];
          tryPlace(sp, xEdge, tz, 0.84, 1.24, 0.09);
        }
      } else {
        // Regular city block sidewalk trees (well clear of roadbed margin)
        const picks = block.district === 'victorian' || block.district === 'lombard' ? victorianSpecies : streetSpecies;
        const insetX = block.sizeX * 0.5 - 4.1;
        const insetZ = block.sizeZ * 0.5 - 4.1;
        if (insetX > 8 && insetZ > 8) {
          const positions: [number, number][] = [
            [block.cx - insetX, block.cz - insetZ * 0.52],
            [block.cx + insetX, block.cz + insetZ * 0.52],
            [block.cx - insetX * 0.48, block.cz + insetZ],
            [block.cx + insetX * 0.48, block.cz - insetZ],
          ];
          for (let i = 0; i < positions.length; i++) {
            const [tx, tz] = positions[i];
            if (rng() > 0.72) continue;
            const sp = picks[(block.gx * 3 + block.gz * 5 + i) % picks.length];
            tryPlace(sp, tx, tz, 0.78, 1.15, 0.04);
          }
        }
      }
    }

    // 2. Market St & Van Ness iconic palm & boulevard rows
    for (let x = -720; x <= 720; x += 64) {
      if (Math.abs(x) < 36) continue;
      const spN: TreeSpeciesId = x % 128 === 0 ? 'canary_palm' : 'mexican_fan_palm';
      tryPlace(spN, x, -19.5, 0.88, 1.22, 0.08);
      tryPlace(x % 128 === 0 ? 'queen_palm' : 'brisbane_box', x + 22, 19.5, 0.84, 1.18, 0.06);
    }

    // 3. Ocean Beach Boardwalk palm line
    for (let z = -700; z <= 700; z += 44) {
      const sp: TreeSpeciesId = (Math.abs(z) / 44) % 3 === 0 ? 'canary_palm' : 'mexican_fan_palm';
      tryPlace(sp, WORLD.BEACH_BOARDWALK_X - 8, z, 0.86, 1.26, 0.12);
    }

    // 4. Marin Headlands coastal ridge clusters (west & east of Fort Solis)
    for (let i = 0; i < 360; i++) {
      const westSide = rng() < 0.56;
      const tx = westSide ? -1450 + rng() * 1070 : 720 + rng() * 980;
      const tz = -2660 + rng() * 750;
      const y = getTerrainHeight(tx, tz);
      if (y < 10) continue;
      const sp = marinSpecies[Math.floor(rng() * marinSpecies.length)];
      tryPlace(sp, tx, tz, 0.85, 1.32, 0.08);
    }

    // 5. Marin & Wine Country sprawling countryside groves, oak savannah & redwood canyons
    for (let i = 0; i < 1100; i++) {
      const tx = WORLD.COUNTRYSIDE_MIN_X + 100 + rng() * (WORLD.COUNTRYSIDE_MAX_X - WORLD.COUNTRYSIDE_MIN_X - 200);
      const tz = WORLD.COUNTRYSIDE_MIN_Z + 110 + rng() * (WORLD.COUNTRYSIDE_MAX_Z - WORLD.COUNTRYSIDE_MIN_Z - 120);
      const y = getTerrainHeight(tx, tz);
      if (y < 8) continue;

      // Bias redwoods to cooler northern ridges & oaks to sunlit golden rolling valleys
      let sp: TreeSpeciesId;
      const roll = rng();
      if (tz < -3960 && roll < 0.36) {
        sp = 'coast_redwood';
      } else if (y > 68 && roll < 0.45) {
        sp = rng() < 0.5 ? 'monterey_pine' : 'bay_laurel';
      } else if (y < 42 && roll < 0.16) {
        sp = 'weeping_willow';
      } else {
        sp = countrysideSpecies[Math.floor(rng() * countrysideSpecies.length)];
      }
      tryPlace(sp, tx, tz, 0.82, 1.36, 0.07);
    }

    // 6. Signature Lombardy poplar & Italian cypress avenue windbreaks in Wine Country
    for (let z = -3760; z <= -3240; z += 26) {
      tryPlace('lombardy_poplar', -920, z, 0.88, 1.22, 0.04);
      tryPlace('lombardy_poplar', -958, z, 0.85, 1.18, 0.04);
    }
    for (let z = -3620; z <= -3160; z += 24) {
      tryPlace('italian_cypress', 1240, z, 0.86, 1.22, 0.03);
      tryPlace('italian_cypress', 1274, z, 0.86, 1.22, 0.03);
    }

    // Guarantee every single species has at least a few showcase instances
    for (let i = 0; i < TREE_SPECIES.length; i++) {
      const def = TREE_SPECIES[i];
      const list = this.pending.get(def.id)!;
      if (list.length < 4) {
        for (let k = list.length; k < 6; k++) {
          const sx = -580 + ((i * 37 + k * 23) % 140);
          const sz = -40 + ((i * 19 + k * 31) % 80);
          tryPlace(def.id, sx, sz, 0.9, 1.15, 0.04);
        }
      }
    }
  }

  private createCanopyMaterial(def: TreeSpeciesDef): THREE.MeshStandardMaterial {
    const mat = new THREE.MeshStandardMaterial({
      map: this.textures.leafClusterMaps[def.leafIdx],
      color: new THREE.Color(def.canopyColor),
      alphaTest: 0.42,
      side: THREE.DoubleSide,
      roughness: 0.82,
      metalness: 0.02,
      vertexColors: true,
      transparent: false,
    });

    const windUniforms = this.windUniforms;
    mat.customProgramCacheKey = () => 'tree-wind-canopy-v1';
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uWindTime = windUniforms.uWindTime;
      shader.uniforms.uWindStrength = windUniforms.uWindStrength;
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
uniform float uWindTime;
uniform float uWindStrength;`
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
float wPhase = 0.0;
#ifdef USE_INSTANCING
  wPhase = instanceMatrix[3].x * 0.13 + instanceMatrix[3].z * 0.17;
#endif
float wHeight = clamp(position.y * 0.14, 0.0, 1.0);
float wSpread = clamp(length(position.xz) * 0.32, 0.0, 1.0);
float wMask = wHeight * (0.28 + 0.72 * wSpread);
float wGust = sin(uWindTime * 1.45 + wPhase + position.y * 0.35) * 0.65
            + sin(uWindTime * 2.9 + wPhase * 1.7 + position.x * 0.7 + position.z * 0.5) * 0.35;
transformed.x += wGust * uWindStrength * wMask;
transformed.z += cos(uWindTime * 1.15 + wPhase * 1.3 + position.z * 0.45) * uWindStrength * wMask * 0.55;`
        );
    };
    return mat;
  }

  public finalize(): void {
    if (this.finalized) return;
    this.finalized = true;

    const dummy = new THREE.Object3D();
    const color = new THREE.Color();
    const hsl = { h: 0, s: 0, l: 0 };

    for (const def of TREE_SPECIES) {
      const list = this.pending.get(def.id);
      if (!list || list.length === 0) continue;

      // Deterministically shuffle so low-preset count culling stays evenly distributed across the whole map
      const rng = makeRng(hashSpecies(def.id) ^ 0x9e3779b9);
      for (let i = list.length - 1; i > 0; i--) {
        const j = Math.floor(rng() * (i + 1));
        const tmp = list[i];
        list[i] = list[j];
        list[j] = tmp;
      }

      const { trunkGeo, canopyGeo } = buildSpeciesGeometries(def);

      const trunkMat = new THREE.MeshStandardMaterial({
        map: this.textures.barkMaps[def.barkIdx],
        color: new THREE.Color(def.trunkColor),
        roughness: 0.94,
        metalness: 0.02,
        vertexColors: true,
      });
      const canopyMat = this.createCanopyMaterial(def);

      const count = list.length;
      const trunkMesh = new THREE.InstancedMesh(trunkGeo, trunkMat, count);
      const canopyMesh = new THREE.InstancedMesh(canopyGeo, canopyMat, count);
      trunkMesh.name = `tree_trunk_${def.id}`;
      canopyMesh.name = `tree_canopy_${def.id}`;
      trunkMesh.receiveShadow = true;
      canopyMesh.receiveShadow = true;

      // Add colliders only on trunks within the always-visible 45% subset near playable urban/road areas
      const colliderCutoff = Math.ceil(count * 0.45);
      const baseTrunkCol = new THREE.Color(0xffffff);
      const baseCanopyCol = new THREE.Color(0xffffff);

      for (let i = 0; i < count; i++) {
        const inst = list[i];
        dummy.position.set(inst.x, inst.y, inst.z);
        dummy.rotation.set(inst.lean * 0.7, inst.rotY, inst.lean);
        dummy.scale.setScalar(inst.scale);
        dummy.updateMatrix();
        trunkMesh.setMatrixAt(i, dummy.matrix);
        canopyMesh.setMatrixAt(i, dummy.matrix);

        // Subtle per-tree hue/warmth variation
        const jit = (rng() - 0.5) * 2 * def.colorJitter;
        color.copy(baseCanopyCol);
        color.getHSL(hsl);
        color.setHSL((hsl.h + jit * 0.14 + 1) % 1, Math.min(1, Math.max(0, hsl.s)), THREE.MathUtils.clamp(0.86 + jit * 0.95, 0.72, 1.08));
        // Slight sunlit golden warmth / cool shade variation across instances
        color.r *= THREE.MathUtils.clamp(1 + jit * 0.55, 0.85, 1.15);
        color.g *= THREE.MathUtils.clamp(1 + jit * 0.35, 0.88, 1.12);
        color.b *= THREE.MathUtils.clamp(1 - jit * 0.45, 0.82, 1.12);
        canopyMesh.setColorAt(i, color);

        const barkShade = 0.86 + rng() * 0.24;
        color.copy(baseTrunkCol).multiplyScalar(barkShade);
        trunkMesh.setColorAt(i, color);

        const rScaled = def.trunkRadius * inst.scale;
        const nearPlayable =
          (Math.abs(inst.x) < 920 && Math.abs(inst.z) < 920) ||
          (inst.z < -1880 && inst.z > -4150 && Math.abs(inst.x) < 1750);
        if (i < colliderCutoff && nearPlayable && rScaled >= 0.24) {
          const hh = def.colliderHeight * inst.scale * 0.5;
          const desc = RAPIER.ColliderDesc.cylinder(hh, rScaled * 0.88)
            .setTranslation(inst.x, inst.y + hh, inst.z)
            .setFriction(0.8)
            .setRestitution(0.1)
            .setCollisionGroups(this.worldMask);
          const col = this.physics.world.createCollider(desc);
          this.physics.registerCollider(col, {
            kind: 'building',
            id: `tree_${def.id}_${i}`,
            material: 'wood',
          });
          this.trunkColliders.push(col);
        }
      }

      trunkMesh.instanceMatrix.needsUpdate = true;
      canopyMesh.instanceMatrix.needsUpdate = true;
      if (trunkMesh.instanceColor) trunkMesh.instanceColor.needsUpdate = true;
      if (canopyMesh.instanceColor) canopyMesh.instanceColor.needsUpdate = true;
      trunkMesh.computeBoundingSphere();
      canopyMesh.computeBoundingSphere();

      this.scene.add(trunkMesh);
      this.scene.add(canopyMesh);
      this.built.push({ def, trunkMesh, canopyMesh, fullCount: count });
    }

    this.pending.clear();
    this.setGraphicsPreset(this.currentPreset);
  }

  public setGraphicsPreset(preset: GraphicsPreset): void {
    this.currentPreset = preset;
    let ratio = 0.72;
    let castShadow = false;
    let receiveShadow = true;
    let windStrength = 0.24;

    if (preset === 'low') {
      ratio = 0.45;
      castShadow = false;
      receiveShadow = false;
      windStrength = 0.14;
    } else if (preset === 'medium') {
      ratio = 0.72;
      castShadow = false;
      receiveShadow = true;
      windStrength = 0.24;
    } else if (preset === 'high') {
      ratio = 0.9;
      castShadow = true;
      receiveShadow = true;
      windStrength = 0.31;
    } else {
      ratio = 1.0;
      castShadow = true;
      receiveShadow = true;
      windStrength = 0.36;
    }

    this.windUniforms.uWindStrength.value = windStrength;

    for (const entry of this.built) {
      const visible = Math.min(entry.fullCount, Math.max(1, Math.floor(entry.fullCount * ratio)));
      entry.trunkMesh.count = visible;
      entry.canopyMesh.count = visible;
      entry.trunkMesh.castShadow = castShadow;
      entry.canopyMesh.castShadow = castShadow;
      entry.trunkMesh.receiveShadow = receiveShadow;
      entry.canopyMesh.receiveShadow = receiveShadow;
    }
  }

  public update(dt: number): void {
    this.windUniforms.uWindTime.value += dt;
  }

  public getStats(): {
    speciesCount: number;
    totalInstances: number;
    drawCalls: number;
    speciesList: string[];
  } {
    const totalInstances = this.finalized
      ? this.built.reduce((acc, b) => acc + b.trunkMesh.count, 0)
      : Array.from(this.pending.values()).reduce((acc, list) => acc + list.length, 0);
    return {
      speciesCount: TREE_SPECIES.length,
      totalInstances,
      drawCalls: this.built.length * 2,
      speciesList: TREE_SPECIES.map((s) => s.id),
    };
  }

  public getSpeciesDef(speciesId: TreeSpeciesId): TreeSpeciesDef | undefined {
    return SPECIES_MAP.get(speciesId);
  }
}
