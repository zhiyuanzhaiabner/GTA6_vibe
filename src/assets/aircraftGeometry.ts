import * as THREE from 'three';
import type { SharedAssetCache } from './materialCache';

/**
 * Shared cached geometry and cockpit builders for sculpted procedural aircraft,
 * military vehicles, and watercraft.
 *
 * Coordinate convention (raw model space, prior to VehicleManager PI Y-flip):
 *   Forward = +Z, Port/Left = +X, Starboard/Right = -X, Up = +Y.
 */

const geoCache = new Map<string, THREE.BufferGeometry>();
const customMatCache = new Map<string, THREE.Material>();

export function getCachedGeometry(
  key: string,
  factory: () => THREE.BufferGeometry
): THREE.BufferGeometry {
  let geo = geoCache.get(key);
  if (!geo) {
    geo = factory();
    geoCache.set(key, geo);
  }
  return geo;
}

export function getCachedMaterial<T extends THREE.Material>(key: string, factory: () => T): T {
  let mat = customMatCache.get(key) as T | undefined;
  if (!mat) {
    mat = factory();
    customMatCache.set(key, mat);
  }
  return mat;
}

/** Smooth cubic Hermite interpolation in [0, 1]. */
function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0 || 1e-6)));
  return t * t * (3 - 2 * t);
}

/** Convenience mesh placement helper shared by aircraft and military/boat builders. */
export function addPart(
  parent: THREE.Object3D,
  geo: THREE.BufferGeometry,
  mat: THREE.Material,
  pos: [number, number, number] = [0, 0, 0],
  rot?: [number, number, number],
  scale?: [number, number, number],
  castShadow = true,
  receiveShadow = true
): THREE.Mesh {
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(pos[0], pos[1], pos[2]);
  if (rot) mesh.rotation.set(rot[0], rot[1], rot[2]);
  if (scale) mesh.scale.set(scale[0], scale[1], scale[2]);
  mesh.castShadow = castShadow;
  mesh.receiveShadow = receiveShadow;
  parent.add(mesh);
  return mesh;
}

/** Marks an Object3D as a shatterable glass window mesh. */
export function tagWindow<T extends THREE.Mesh>(mesh: T, name: string): T {
  mesh.name = name;
  mesh.userData.shatterableGlass = true;
  mesh.castShadow = false;
  return mesh;
}

/** Marks an Object3D as detachable explosion debris. */
export function tagDetachable<T extends THREE.Object3D>(obj: T): T {
  obj.userData.detachablePart = true;
  return obj;
}

// ---------------------------------------------------------------------------
// 1. Lofted Multi-Station Fuselage
// ---------------------------------------------------------------------------

export interface FuselageStation {
  z: number;
  yCenter: number;
  rx: number;
  ryTop: number;
  ryBot: number;
  /** 0 = smooth oval/superellipse, 1 = sharp horizontal stealth chine edge. */
  chineSharpness?: number;
  /** 0 = curved belly, 1 = flattened bottom deck. */
  flatBottom?: number;
  /** 0 = elliptical, 1 = squared/rounded-box cross-section. */
  squareness?: number;
  /** Optional vertical shift applied only to the side chine equator. */
  chineYOffset?: number;
  /** Optional extra top flattening (0..1) for stepped decks / dorsal spines. */
  flatTop?: number;
}

function evalStationPoint(
  st: FuselageStation,
  theta: number,
  out: [number, number]
): void {
  const ct = Math.cos(theta);
  const sn = Math.sin(theta);
  const act = Math.abs(ct);
  const asn = Math.abs(sn);
  const sgnX = ct < 0 ? -1 : 1;
  const sgnY = sn < 0 ? -1 : 1;

  const sq = Math.max(0, Math.min(1, st.squareness ?? 0));
  const fb = Math.max(0, Math.min(1, st.flatBottom ?? 0));
  const ft = Math.max(0, Math.min(1, st.flatTop ?? 0));
  const ch = Math.max(0, Math.min(1, st.chineSharpness ?? 0));

  const pX = 1.0 - sq * 0.6;
  const pYBase = 1.0 - sq * 0.58;
  const pY = sn < 0 ? pYBase * (1.0 - fb * 0.62) : pYBase * (1.0 - ft * 0.55);

  const seX = sgnX * Math.pow(act, pX);
  const seY = sgnY * Math.pow(asn, pY);

  let nx = seX;
  let ny = seY;

  if (ch > 0.001) {
    // Lenticular chine: crisp angled crease at sn = 0, domed spine at |sn| = 1.
    const chX = sgnX * (1.0 - 0.82 * asn - 0.18 * asn * asn);
    const chY = sgnY * Math.sin(asn * Math.PI * 0.5);
    nx = seX + (chX - seX) * ch;
    ny = seY + (chY - seY) * ch;
  }

  const ry = sn >= 0 ? st.ryTop : st.ryBot;
  const chineShift = (st.chineYOffset ?? 0) * Math.pow(1.0 - asn, 1.4);

  out[0] = nx * Math.max(0.002, st.rx);
  out[1] = st.yCenter + ny * Math.max(0.002, ry) + chineShift;
}

/**
 * Creates a cached, watertight multi-station lofted fuselage along Z.
 * Stations may be passed in any Z order; they are sorted ascending (aft -> nose).
 * Winding is CCW when viewed from outside (outward normals).
 */
export function createLoftedFuselage(
  key: string,
  stations: readonly FuselageStation[],
  radialSegs = 20
): THREE.BufferGeometry {
  return getCachedGeometry(key, () => {
    const sorted = [...stations].sort((a, b) => a.z - b.z);
    const n = sorted.length;
    const segs = Math.max(6, radialSegs);
    const stride = segs + 1;

    const positions: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];

    const zMin = sorted[0].z;
    const zSpan = Math.max(1e-4, sorted[n - 1].z - zMin);
    const pt: [number, number] = [0, 0];

    for (let i = 0; i < n; i++) {
      const st = sorted[i];
      const v = (st.z - zMin) / zSpan;
      for (let j = 0; j <= segs; j++) {
        const u = j / segs;
        const theta = u * Math.PI * 2;
        evalStationPoint(st, theta, pt);
        positions.push(pt[0], pt[1], st.z);
        uvs.push(u, v);
      }
    }

    for (let i = 0; i < n - 1; i++) {
      const r0 = i * stride;
      const r1 = (i + 1) * stride;
      for (let j = 0; j < segs; j++) {
        const a = r0 + j;
        const b = r0 + j + 1;
        const c = r1 + j + 1;
        const d = r1 + j;
        indices.push(a, b, c, a, c, d);
      }
    }

    // Separate-vertex flat end caps so end faces never distort side wall normals.
    const aft = sorted[0];
    if (aft.rx > 0.015 || Math.max(aft.ryTop, aft.ryBot) > 0.015) {
      const centerIdx = positions.length / 3;
      positions.push(0, aft.yCenter + (aft.ryTop - aft.ryBot) * 0.15, aft.z);
      uvs.push(0.5, 0.5);
      const ringStart = positions.length / 3;
      for (let j = 0; j < segs; j++) {
        evalStationPoint(aft, (j / segs) * Math.PI * 2, pt);
        positions.push(pt[0], pt[1], aft.z);
        uvs.push(0.5, 0.5);
      }
      for (let j = 0; j < segs; j++) {
        const jNext = (j + 1) % segs;
        indices.push(centerIdx, ringStart + jNext, ringStart + j);
      }
    }

    const nose = sorted[n - 1];
    if (nose.rx > 0.015 || Math.max(nose.ryTop, nose.ryBot) > 0.015) {
      const centerIdx = positions.length / 3;
      positions.push(0, nose.yCenter + (nose.ryTop - nose.ryBot) * 0.15, nose.z);
      uvs.push(0.5, 0.5);
      const ringStart = positions.length / 3;
      for (let j = 0; j < segs; j++) {
        evalStationPoint(nose, (j / segs) * Math.PI * 2, pt);
        positions.push(pt[0], pt[1], nose.z);
        uvs.push(0.5, 0.5);
      }
      for (let j = 0; j < segs; j++) {
        const jNext = (j + 1) % segs;
        indices.push(centerIdx, ringStart + j, ringStart + jNext);
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();

    // Average seam normals between j = 0 and j = segs (unless chine is sharp).
    const normAttr = geo.getAttribute('normal') as THREE.BufferAttribute;
    for (let i = 0; i < n; i++) {
      if ((sorted[i].chineSharpness ?? 0) > 0.35) continue;
      const a = i * stride;
      const b = i * stride + segs;
      const nx = normAttr.getX(a) + normAttr.getX(b);
      const ny = normAttr.getY(a) + normAttr.getY(b);
      const nz = normAttr.getZ(a) + normAttr.getZ(b);
      const len = Math.hypot(nx, ny, nz) || 1;
      normAttr.setXYZ(a, nx / len, ny / len, nz / len);
      normAttr.setXYZ(b, nx / len, ny / len, nz / len);
    }
    normAttr.needsUpdate = true;

    return geo;
  });
}

// ---------------------------------------------------------------------------
// 2. Lofted Deep-V Watercraft Hull (with optional recessed cockpit / deck)
// ---------------------------------------------------------------------------

export interface HullStation {
  z: number;
  yKeel: number;
  yChine: number;
  yDeck: number;
  halfBeamChine: number;
  halfBeamDeck: number;
  /** Subtle upward deck camber at centerline (used when recessDepth is 0). */
  deckCamber?: number;
  /** Optional recessed open cockpit depth below yDeck. */
  recessDepth?: number;
  /** Half-width of the recessed cockpit opening. */
  recessHalfBeam?: number;
}

/**
 * Builds a cached watertight deep-V flared boat hull along Z (aft -> bow).
 * Supports continuous recessed cockpit gunwales without Z-fighting.
 */
export function createLoftedHull(
  key: string,
  stations: readonly HullStation[]
): THREE.BufferGeometry {
  return getCachedGeometry(key, () => {
    const sorted = [...stations].sort((a, b) => a.z - b.z);
    const n = sorted.length;
    // Fixed 10-point CCW cross-section (viewed from +Z looking aft):
    // 0: port deck, 1: port gunwale inner, 2: port floor, 3: stbd floor,
    // 4: stbd gunwale inner, 5: stbd deck, 6: stbd mid-side, 7: stbd chine,
    // 8: keel, 9: port chine, 10: port mid-side
    const ringCount = 11;
    const positions: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];

    const zMin = sorted[0].z;
    const zSpan = Math.max(1e-4, sorted[n - 1].z - zMin);

    const buildRing = (s: HullStation): Array<[number, number]> => {
      const bD = Math.max(0.01, s.halfBeamDeck);
      const bC = Math.max(0.008, s.halfBeamChine);
      const recD = s.recessDepth ?? 0;
      const recB = recD > 0.001 ? Math.min(bD - 0.04, Math.max(0.01, s.recessHalfBeam ?? bD * 0.78)) : bD * 0.52;
      const camb = recD > 0.001 ? 0 : (s.deckCamber ?? 0.04);
      const yMid = (s.yDeck + s.yChine) * 0.5;
      const bMid = (bD + bC) * 0.5 + (bD - bC) * 0.06; // subtle graceful hull flare
      return [
        [bD, s.yDeck],
        [recB, s.yDeck + camb * 0.72],
        [recB * 0.94, s.yDeck + camb - recD],
        [-recB * 0.94, s.yDeck + camb - recD],
        [-recB, s.yDeck + camb * 0.72],
        [-bD, s.yDeck],
        [-bMid, yMid],
        [-bC, s.yChine],
        [0, s.yKeel],
        [bC, s.yChine],
        [bMid, yMid],
      ];
    };

    const rings = sorted.map(buildRing);

    // Emit crisp crease-split longitudinal strips so the flared hull sides stay smooth
    // while chines, keel, gunwales, and recessed cockpit decks catch razor-sharp highlights.
    const smoothChains: ReadonlyArray<readonly number[]> = [
      [0, 1], // port gunwale deck
      [1, 2], // inner port cockpit wall
      [2, 3], // cockpit floor
      [3, 4], // inner starboard cockpit wall
      [4, 5], // starboard gunwale deck
      [5, 6, 7], // starboard flared hull side
      [7, 8], // starboard deep-V bottom
      [8, 9], // port deep-V bottom
      [9, 10, 0], // port flared hull side
    ];

    for (const chain of smoothChains) {
      const cLen = chain.length;
      const baseVert = positions.length / 3;
      for (let i = 0; i < n; i++) {
        const z = sorted[i].z;
        const v = (z - zMin) / zSpan;
        const ring = rings[i];
        for (let k = 0; k < cLen; k++) {
          const idx = chain[k];
          positions.push(ring[idx][0], ring[idx][1], z);
          uvs.push(idx / ringCount, v);
        }
      }
      for (let i = 0; i < n - 1; i++) {
        const r0 = baseVert + i * cLen;
        const r1 = baseVert + (i + 1) * cLen;
        for (let k = 0; k < cLen - 1; k++) {
          const a = r0 + k;
          const b = r0 + k + 1;
          const c = r1 + k + 1;
          const d = r1 + k;
          indices.push(a, b, c, a, c, d);
        }
      }
    }

    // Transom (aft) cap facing -Z
    const aftS = sorted[0];
    const aftRing = rings[0];
    const aftCy = (aftS.yDeck + aftS.yKeel) * 0.5;
    const aftC = positions.length / 3;
    positions.push(0, aftCy, aftS.z);
    uvs.push(0.5, 0.5);
    const aftStart = positions.length / 3;
    for (let j = 0; j < ringCount; j++) {
      positions.push(aftRing[j][0], aftRing[j][1], aftS.z);
      uvs.push(0.5, 0.5);
    }
    for (let j = 0; j < ringCount; j++) {
      const jNext = (j + 1) % ringCount;
      indices.push(aftC, aftStart + jNext, aftStart + j);
    }

    // Bow cap facing +Z (if bow is slightly blunt)
    const bowS = sorted[n - 1];
    if (bowS.halfBeamDeck > 0.025) {
      const bowRing = rings[n - 1];
      const bowCy = (bowS.yDeck + bowS.yKeel) * 0.5;
      const bowC = positions.length / 3;
      positions.push(0, bowCy, bowS.z);
      uvs.push(0.5, 0.5);
      const bowStart = positions.length / 3;
      for (let j = 0; j < ringCount; j++) {
        positions.push(bowRing[j][0], bowRing[j][1], bowS.z);
        uvs.push(0.5, 0.5);
      }
      for (let j = 0; j < ringCount; j++) {
        const jNext = (j + 1) % ringCount;
        indices.push(bowC, bowStart + j, bowStart + jNext);
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    return geo;
  });
}

// ---------------------------------------------------------------------------
// 3. Swept Multi-Station NACA Airfoil Wing / Tail / Winglet / LEX
// ---------------------------------------------------------------------------

export interface WingSection {
  /** Spanwise / vertical leading-edge position. */
  x: number;
  y: number;
  /** Leading-edge Z coordinate (trailing edge extends to z - chord). */
  z: number;
  /** Chord length in meters. */
  chord: number;
  /** Maximum airfoil thickness in meters. */
  thickness: number;
  /** Maximum camber in meters (0 = symmetric, positive = arched upward along normal). */
  camber?: number;
  /** Optional incidence/twist angle in radians (positive = nose-up). */
  twist?: number;
}

/**
 * Mirrors port-side wing sections across X and reverses order so span tangent
 * keeps flowing toward +X and positive camber remains oriented upward (+Y).
 */
export function mirrorWingSections(sections: readonly WingSection[]): WingSection[] {
  const out: WingSection[] = [];
  for (let i = sections.length - 1; i >= 0; i--) {
    const s = sections[i];
    out.push({
      x: -s.x,
      y: s.y,
      z: s.z,
      chord: s.chord,
      thickness: s.thickness,
      camber: s.camber,
      twist: s.twist,
    });
  }
  return out;
}

/**
 * Creates a cached multi-station swept/tapered/dihedral NACA 4-digit airfoil loft.
 * Supports cranked deltas, curved blended winglets, sharklets, LEX strakes,
 * vertical stabilizers, canted twin tails, and T-tail horizontal stabs.
 */
export function createSweptAirfoilWing(
  key: string,
  sections: readonly WingSection[],
  airfoilSegs = 10
): THREE.BufferGeometry {
  return getCachedGeometry(key, () => {
    const n = sections.length;
    const segs = Math.max(4, airfoilSegs);
    const contourCount = segs * 2; // 0 = LE, 1..segs-1 = upper, segs = TE, segs+1..2*segs-1 = lower

    // Precompute normalized NACA 4-digit cosine-spaced profile (xi in [0, 1], yt/t, yc/m)
    const xiArr: number[] = [];
    const ytArr: number[] = [];
    const ycArr: number[] = [];

    for (let k = 0; k <= segs; k++) {
      const xi = 0.5 * (1 - Math.cos((Math.PI * k) / segs));
      const yt =
        5 *
        (0.2969 * Math.sqrt(xi) -
          0.126 * xi -
          0.3516 * xi * xi +
          0.2843 * xi * xi * xi -
          0.1036 * xi * xi * xi * xi);
      const yc = 4 * xi * (1 - xi);
      xiArr.push(xi);
      ytArr.push(yt);
      ycArr.push(yc);
    }
    for (let k = 1; k < segs; k++) {
      const idx = segs - k;
      xiArr.push(xiArr[idx]);
      ytArr.push(-ytArr[idx]);
      ycArr.push(ycArr[idx]);
    }

    // Compute smooth span-perpendicular "up" normal in the XY plane for each station
    const upX: number[] = [];
    const upY: number[] = [];
    for (let i = 0; i < n; i++) {
      const prev = sections[Math.max(0, i - 1)];
      const next = sections[Math.min(n - 1, i + 1)];
      let tx = next.x - prev.x;
      let ty = next.y - prev.y;
      const len = Math.hypot(tx, ty);
      if (len < 1e-5) {
        tx = 1;
        ty = 0;
      } else {
        tx /= len;
        ty /= len;
      }
      upX.push(-ty);
      upY.push(tx);
    }

    const positions: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];

    for (let i = 0; i < n; i++) {
      const s = sections[i];
      const chord = Math.max(0.02, s.chord);
      const thick = Math.max(0.012, s.thickness);
      const camber = s.camber ?? 0;
      const twist = s.twist ?? 0;
      const ct = Math.cos(twist);
      const st = Math.sin(twist);
      const ux = upX[i];
      const uy = upY[i];
      const uSpan = i / Math.max(1, n - 1);

      for (let j = 0; j < contourCount; j++) {
        const localZ = -xiArr[j] * chord;
        const localN = camber * ycArr[j] + thick * ytArr[j];
        // Apply twist around quarter-chord
        const dzPivot = localZ + chord * 0.25;
        const rotZ = dzPivot * ct - localN * st - chord * 0.25;
        const rotN = dzPivot * st + localN * ct;

        positions.push(s.x + ux * rotN, s.y + uy * rotN, s.z + rotZ);
        uvs.push(xiArr[j], uSpan);
      }
    }

    // Verified outward winding for span flowing along +T and upper loop LE -> upper -> TE -> lower
    for (let i = 0; i < n - 1; i++) {
      const r0 = i * contourCount;
      const r1 = (i + 1) * contourCount;
      for (let j = 0; j < contourCount; j++) {
        const jNext = (j + 1) % contourCount;
        const a = r0 + j;
        const b = r0 + jNext;
        const c = r1 + jNext;
        const d = r1 + j;
        indices.push(a, c, b, a, d, c);
      }
    }

    // Flat root cap (i = 0, facing -T)
    const s0 = sections[0];
    const c0Idx = positions.length / 3;
    positions.push(s0.x, s0.y, s0.z - s0.chord * 0.45);
    uvs.push(0.5, 0.5);
    const rootRing = positions.length / 3;
    for (let j = 0; j < contourCount; j++) {
      positions.push(positions[j * 3], positions[j * 3 + 1], positions[j * 3 + 2]);
      uvs.push(0.5, 0.5);
    }
    for (let j = 0; j < contourCount; j++) {
      const jNext = (j + 1) % contourCount;
      indices.push(c0Idx, rootRing + j, rootRing + jNext);
    }

    // Flat tip cap (i = n - 1, facing +T)
    const sN = sections[n - 1];
    const lastBase = (n - 1) * contourCount;
    const cNIdx = positions.length / 3;
    positions.push(sN.x, sN.y, sN.z - sN.chord * 0.45);
    uvs.push(0.5, 0.5);
    const tipRing = positions.length / 3;
    for (let j = 0; j < contourCount; j++) {
      const src = (lastBase + j) * 3;
      positions.push(positions[src], positions[src + 1], positions[src + 2]);
      uvs.push(0.5, 0.5);
    }
    for (let j = 0; j < contourCount; j++) {
      const jNext = (j + 1) % contourCount;
      indices.push(cNIdx, tipRing + jNext, tipRing + j);
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    return geo;
  });
}

// ---------------------------------------------------------------------------
// 4. Hollow-Lip Turbofan Nacelle & Engine Assembly
// ---------------------------------------------------------------------------

function applyHamsterFlatten(geo: THREE.BufferGeometry, length: number, rInlet: number): void {
  const pos = geo.getAttribute('position') as THREE.BufferAttribute;
  const halfL = length * 0.5;
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    const z = pos.getZ(i);
    const tZ = smoothstep(-halfL * 0.65, halfL * 0.25, z);
    if (y < -rInlet * 0.18 && tZ > 0.001) {
      const depth = (-y - rInlet * 0.18) / Math.max(0.05, rInlet * 0.9);
      const flat = Math.min(1, depth) * tZ;
      y = y + flat * rInlet * 0.22;
      x = x * (1 + flat * 0.085);
      pos.setXYZ(i, x, y, z);
    }
  }
  pos.needsUpdate = true;
}

/**
 * Creates a cached hollow-lip turbofan nacelle cowling aligned along Z
 * (inlet at +length/2, exhaust at -length/2).
 */
export function createTurbofanNacelle(
  key: string,
  length: number,
  rInlet: number,
  rMax: number,
  rExhaust: number,
  flattenBottom = false,
  segs = 20
): THREE.BufferGeometry {
  return getCachedGeometry(key, () => {
    const h = length * 0.5;
    // Ordered so outer wall ascends (-h -> +h, outward normals) and inner duct descends (inward normals).
    const pts: THREE.Vector2[] = [
      new THREE.Vector2(rExhaust * 0.86, -h),
      new THREE.Vector2(rExhaust, -h),
      new THREE.Vector2(rExhaust * 0.55 + rMax * 0.45, -h * 0.58),
      new THREE.Vector2(rMax, -h * 0.05),
      new THREE.Vector2(rMax * 0.995, h * 0.46),
      new THREE.Vector2(rInlet * 1.025, h * 0.84),
      new THREE.Vector2(rInlet * 0.99, h * 0.96),
      new THREE.Vector2(rInlet * 0.94, h),
      new THREE.Vector2(rInlet * 0.87, h * 0.96),
      new THREE.Vector2(rInlet * 0.83, h * 0.78),
      new THREE.Vector2(rInlet * 0.81, h * 0.15),
      new THREE.Vector2(rExhaust * 0.78, -h * 0.88),
      new THREE.Vector2(rExhaust * 0.86, -h),
    ];
    const geo = new THREE.LatheGeometry(pts, segs);
    geo.rotateX(Math.PI / 2);
    if (flattenBottom) {
      applyHamsterFlatten(geo, length, rInlet);
    }
    geo.computeVertexNormals();
    return geo;
  });
}

/**
 * Creates a cached gleaming metallic leading-edge inlet lip ring for a turbofan nacelle.
 */
export function createNacelleInletLip(
  key: string,
  length: number,
  rInlet: number,
  flattenBottom = false,
  segs = 20
): THREE.BufferGeometry {
  return getCachedGeometry(key, () => {
    const h = length * 0.5;
    const pts: THREE.Vector2[] = [
      new THREE.Vector2(rInlet * 1.032, h * 0.82),
      new THREE.Vector2(rInlet * 0.998, h * 0.96),
      new THREE.Vector2(rInlet * 0.94, h * 1.005),
      new THREE.Vector2(rInlet * 0.865, h * 0.96),
      new THREE.Vector2(rInlet * 0.822, h * 0.79),
    ];
    const geo = new THREE.LatheGeometry(pts, segs);
    geo.rotateX(Math.PI / 2);
    if (flattenBottom) {
      applyHamsterFlatten(geo, length, rInlet);
    }
    geo.computeVertexNormals();
    return geo;
  });
}

export interface TurbofanBuildOpts {
  keyPrefix: string;
  pos: [number, number, number];
  length: number;
  rInlet: number;
  rMax: number;
  rExhaust: number;
  flattenBottom?: boolean;
  chevrons?: boolean;
  cowlMat: THREE.Material;
  fanPivotName?: string;
  bladeCount?: number;
  segs?: number;
}

/**
 * Builds a complete high-bypass turbofan pod (hollow cowling, polished inlet lip,
 * dark acoustic barrel, core exhaust nozzle + plug cone, optional chevrons, and
 * spinning dark-titanium fan spinner + blades).
 */
export function buildTurbofanPod(
  parent: THREE.Object3D,
  cache: SharedAssetCache,
  opts: TurbofanBuildOpts
): { group: THREE.Group; fanPivot: THREE.Group } {
  const {
    keyPrefix,
    pos,
    length,
    rInlet,
    rMax,
    rExhaust,
    flattenBottom = false,
    chevrons = false,
    cowlMat,
    fanPivotName = 'Propeller_Fan',
    bladeCount = 12,
    segs = 20,
  } = opts;

  const group = new THREE.Group();
  group.position.set(pos[0], pos[1], pos[2]);

  const lipMat = cache.getMetal(0xc8d0d8, 0.16, 0.94);
  const darkInnerMat = cache.getMetal(0x16191e, 0.72, 0.35);
  const coreMat = cache.getMetal(0x3a3f46, 0.36, 0.84);
  const plugMat = cache.getMetal(0x4f5256, 0.32, 0.88);
  const bladeMat = cache.getMetal(0x2a3038, 0.28, 0.86);
  const spinnerMat = cache.getMetal(0x181b20, 0.34, 0.55);
  const swirlMat = cache.getEmissive(0xeef2f6, 0.95);

  const cowlGeo = createTurbofanNacelle(
    `${keyPrefix}_cowl`,
    length,
    rInlet,
    rMax,
    rExhaust,
    flattenBottom,
    segs
  );
  addPart(group, cowlGeo, cowlMat);

  const lipGeo = createNacelleInletLip(`${keyPrefix}_lip`, length, rInlet, flattenBottom, segs);
  addPart(group, lipGeo, lipMat, [0, 0, 0], undefined, undefined, false);

  // Dark acoustic bulkhead behind fan face so daylight cannot leak through nacelle
  addPart(
    group,
    cache.getCylinderGeo(rInlet * 0.8, rExhaust * 0.76, length * 0.55, 12),
    darkInnerMat,
    [0, 0, -length * 0.08],
    [Math.PI / 2, 0, 0],
    undefined,
    false
  );

  // Core exhaust nozzle & central plug cone
  const coreLen = length * 0.34;
  addPart(
    group,
    cache.getCylinderGeo(rExhaust * 0.64, rExhaust * 0.44, coreLen, 14),
    coreMat,
    [0, 0, -length * 0.5 - coreLen * 0.42],
    [Math.PI / 2, 0, 0]
  );
  addPart(
    group,
    cache.getCylinderGeo(rExhaust * 0.32, 0.02, coreLen * 0.78, 12),
    plugMat,
    [0, 0, -length * 0.5 - coreLen * 0.92],
    [Math.PI / 2, 0, 0]
  );

  if (chevrons) {
    const teeth = 10;
    const toothGeo = cache.getCylinderGeo(0.01, rExhaust * 0.14, rExhaust * 0.28, 3);
    for (let i = 0; i < teeth; i++) {
      const a = (i / teeth) * Math.PI * 2;
      addPart(
        group,
        toothGeo,
        cowlMat,
        [Math.cos(a) * rExhaust * 0.92, Math.sin(a) * rExhaust * 0.92, -length * 0.5 - rExhaust * 0.08],
        [-Math.PI / 2, 0, a - Math.PI / 2],
        undefined,
        false
      );
    }
  }

  // Spinning fan assembly (rotates around local Z)
  const fanPivot = new THREE.Group();
  fanPivot.name = fanPivotName;
  fanPivot.position.set(0, flattenBottom ? rInlet * 0.06 : 0, length * 0.26);

  const fanR = rInlet * (flattenBottom ? 0.72 : 0.78);
  addPart(
    fanPivot,
    cache.getCylinderGeo(0.015, fanR * 0.26, fanR * 0.58, 10),
    spinnerMat,
    [0, 0, fanR * 0.22],
    [Math.PI / 2, 0, 0],
    undefined,
    false
  );
  // Iconic white safety spiral stripe dot on spinner
  addPart(
    fanPivot,
    cache.getBoxGeo(fanR * 0.06, fanR * 0.22, fanR * 0.04),
    swirlMat,
    [fanR * 0.1, 0, fanR * 0.28],
    [0.25, 0.2, 0.6],
    undefined,
    false
  );

  const bladeGeo = cache.getBoxGeo(fanR * 0.18, fanR * 0.78, Math.max(0.018, fanR * 0.04));
  for (let i = 0; i < bladeCount; i++) {
    const holder = new THREE.Group();
    holder.rotation.z = (i / bladeCount) * Math.PI * 2;
    const blade = new THREE.Mesh(bladeGeo, bladeMat);
    blade.position.set(0, fanR * 0.52, 0);
    blade.rotation.y = 0.52;
    blade.castShadow = false;
    holder.add(blade);
    fanPivot.add(holder);
  }
  group.add(fanPivot);

  parent.add(group);
  return { group, fanPivot };
}

// ---------------------------------------------------------------------------
// 5. Sculpted Teardrop Bubble Canopy
// ---------------------------------------------------------------------------

export interface CanopyStation {
  z: number;
  yBase: number;
  rx: number;
  ry: number;
  squareness?: number;
}

/**
 * Creates a cached smooth teardrop dome canopy shell (upper hemisphere only,
 * open bottom so cockpit view stays unobstructed).
 */
export function createBubbleCanopy(
  key: string,
  stations: readonly CanopyStation[],
  radialSegs = 14
): THREE.BufferGeometry {
  return getCachedGeometry(key, () => {
    const sorted = [...stations].sort((a, b) => a.z - b.z);
    const n = sorted.length;
    const segs = Math.max(4, radialSegs);
    const stride = segs + 1;

    const positions: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];

    const zMin = sorted[0].z;
    const zSpan = Math.max(1e-4, sorted[n - 1].z - zMin);

    for (let i = 0; i < n; i++) {
      const s = sorted[i];
      const v = (s.z - zMin) / zSpan;
      const sq = Math.max(0, Math.min(1, s.squareness ?? 0));
      const p = 1.0 - sq * 0.58;
      for (let j = 0; j <= segs; j++) {
        const u = j / segs;
        const theta = u * Math.PI; // 0 (+X) -> PI/2 (+Y crown) -> PI (-X)
        const ct = Math.cos(theta);
        const sn = Math.sin(theta);
        const x = Math.sign(ct) * Math.pow(Math.abs(ct), p) * Math.max(0.002, s.rx);
        const y = s.yBase + Math.pow(Math.max(0, sn), p) * Math.max(0.002, s.ry);
        positions.push(x, y, s.z);
        uvs.push(u, v);
      }
    }

    for (let i = 0; i < n - 1; i++) {
      const r0 = i * stride;
      const r1 = (i + 1) * stride;
      for (let j = 0; j < segs; j++) {
        const a = r0 + j;
        const b = r0 + j + 1;
        const c = r1 + j + 1;
        const d = r1 + j;
        indices.push(a, b, c, a, c, d);
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    return geo;
  });
}

// ---------------------------------------------------------------------------
// 6. Beveled Extruded 2D Profile Helper
// ---------------------------------------------------------------------------

/**
 * Extrudes a closed 2D polygon centered along its Z extrusion axis.
 */
export function createExtrudedProfile(
  key: string,
  points: ReadonlyArray<readonly [number, number]>,
  depth: number,
  bevelSize = 0.025,
  bevelThickness = 0.025,
  bevelSegments = 2
): THREE.BufferGeometry {
  return getCachedGeometry(key, () => {
    const shape = new THREE.Shape();
    shape.moveTo(points[0][0], points[0][1]);
    for (let i = 1; i < points.length; i++) {
      shape.lineTo(points[i][0], points[i][1]);
    }
    shape.closePath();

    const geo = new THREE.ExtrudeGeometry(shape, {
      depth,
      bevelEnabled: bevelSize > 0.001 && bevelThickness > 0.001,
      bevelSize,
      bevelThickness,
      bevelSegments,
    });
    geo.translate(0, 0, -depth * 0.5);
    geo.computeVertexNormals();
    return geo;
  });
}

// ---------------------------------------------------------------------------
// 7. Procedural Cabin Passenger Window Strip Material (Airliner / 737 BBJ)
// ---------------------------------------------------------------------------

export function getCabinWindowMaterial(
  key: string,
  windowCount: number,
  accentHex?: string,
  goldHex?: string
): THREE.MeshStandardMaterial {
  return getCachedMaterial(key, () => {
    if (typeof document === 'undefined') {
      return new THREE.MeshStandardMaterial({
        color: 0x0e1a28,
        roughness: 0.14,
        metalness: 0.35,
      });
    }
    const w = 1024;
    const h = 128;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.clearRect(0, 0, w, h);

      // Optional cheatline stripes beneath window belt
      if (accentHex) {
        ctx.fillStyle = accentHex;
        ctx.fillRect(0, 78, w, 24);
      }
      if (goldHex) {
        ctx.fillStyle = goldHex;
        ctx.fillRect(0, 104, w, 10);
      }

      const padX = 28;
      const step = (w - padX * 2) / Math.max(1, windowCount);
      const winW = Math.max(8, step * 0.54);
      const winH = 38;
      const winY = 26;

      for (let i = 0; i < windowCount; i++) {
        // Leave narrow gap for overwing exit/bulkhead
        if (windowCount >= 24 && (i === Math.floor(windowCount * 0.48) || i === Math.floor(windowCount * 0.5))) {
          continue;
        }
        const cx = padX + i * step + step * 0.5;
        const x0 = cx - winW * 0.5;
        const r = Math.min(winW * 0.42, 7);

        ctx.beginPath();
        ctx.moveTo(x0 + r, winY);
        ctx.lineTo(x0 + winW - r, winY);
        ctx.quadraticCurveTo(x0 + winW, winY, x0 + winW, winY + r);
        ctx.lineTo(x0 + winW, winY + winH - r);
        ctx.quadraticCurveTo(x0 + winW, winY + winH, x0 + winW - r, winY + winH);
        ctx.lineTo(x0 + r, winY + winH);
        ctx.quadraticCurveTo(x0, winY + winH, x0, winY + winH - r);
        ctx.lineTo(x0, winY + r);
        ctx.quadraticCurveTo(x0, winY, x0 + r, winY);
        ctx.closePath();

        // Dark tinted cabin glass with subtle warm interior reflection on alternating seats
        const lit = (i * 7 + 3) % 5 === 0 || (i * 11) % 7 === 0;
        const grad = ctx.createLinearGradient(0, winY, 0, winY + winH);
        if (lit) {
          grad.addColorStop(0, '#182b3e');
          grad.addColorStop(0.55, '#465e70');
          grad.addColorStop(1, '#d8b77a');
        } else {
          grad.addColorStop(0, '#0a1522');
          grad.addColorStop(0.5, '#132436');
          grad.addColorStop(1, '#1e3246');
        }
        ctx.fillStyle = grad;
        ctx.fill();

        ctx.strokeStyle = 'rgba(205, 218, 232, 0.55)';
        ctx.lineWidth = 1.6;
        ctx.stroke();
      }
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    tex.needsUpdate = true;

    return new THREE.MeshStandardMaterial({
      map: tex,
      transparent: true,
      alphaTest: 0.08,
      roughness: 0.22,
      metalness: 0.25,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    });
  });
}

// ---------------------------------------------------------------------------
// 8. Illuminated MFD Flight Deck Builder
// ---------------------------------------------------------------------------

export interface MfdFlightDeckOpts {
  /** Cockpit floor/seat center in raw model space (facing +Z). */
  center: [number, number, number];
  /** Uniform interior scale factor (default 1.0). */
  scale?: number;
  layout: 'single' | 'dual' | 'tandem';
  hasHud?: boolean;
  controlType?: 'stick' | 'yoke' | 'sidestick';
  mfdCount?: number;
  mfdPalette?: 'military' | 'airliner' | 'g1000';
  /** Lateral distance between dual seats (default 0.68). */
  seatSpacing?: number;
  /** Longitudinal distance between front/rear tandem seats (default 1.55). */
  tandemSpacing?: number;
  /** Vertical rise of rear tandem seat over front seat (default 0.36). */
  tandemStepY?: number;
  /** Whether to add yellow/black ejection seat handles (default true for military). */
  ejectionSeats?: boolean;
}

function buildSeat(
  parent: THREE.Object3D,
  cache: SharedAssetCache,
  pos: [number, number, number],
  ejection: boolean
): void {
  const frameMat = cache.getMetal(0x1b1f24, 0.58, 0.48);
  const cushionMat = cache.getFabric(ejection ? 0x262b28 : 0x2c3440, 0.88);
  const harnessMat = cache.getMetal(0x5a6068, 0.5, 0.6);

  const seat = new THREE.Group();
  seat.position.set(pos[0], pos[1], pos[2]);

  // Seat pan & side bolsters
  addPart(seat, cache.getBoxGeo(0.46, 0.1, 0.48), cushionMat, [0, 0.08, 0], undefined, undefined, false, false);
  // Contoured backrest (reclined toward -Z)
  addPart(seat, cache.getBoxGeo(0.44, 0.62, 0.1), cushionMat, [0, 0.4, -0.22], [-0.22, 0, 0], undefined, false, false);
  // Side seat frame rails
  for (const s of [1, -1]) {
    addPart(seat, cache.getBoxGeo(0.05, 0.58, 0.12), frameMat, [s * 0.23, 0.38, -0.2], [-0.22, 0, 0], undefined, false, false);
  }
  // Headrest box
  addPart(
    seat,
    cache.getBoxGeo(ejection ? 0.3 : 0.28, ejection ? 0.24 : 0.18, 0.12),
    ejection ? frameMat : cushionMat,
    [0, 0.78, -0.3],
    [-0.14, 0, 0],
    undefined,
    false,
    false
  );
  // Shoulder harness straps
  for (const s of [1, -1]) {
    addPart(seat, cache.getBoxGeo(0.05, 0.46, 0.025), harnessMat, [s * 0.1, 0.44, -0.16], [-0.22, 0, 0], undefined, false, false);
  }
  // Yellow ejection pull handle
  if (ejection) {
    const yellowMat = cache.getEmissive(0xf2c21a, 0.9);
    addPart(seat, cache.getBoxGeo(0.11, 0.04, 0.05), yellowMat, [0, 0.14, 0.24], undefined, undefined, false, false);
    addPart(seat, cache.getBoxGeo(0.24, 0.03, 0.03), yellowMat, [0, 0.9, -0.27], undefined, undefined, false, false);
  }

  parent.add(seat);
}

function buildMfdConsole(
  parent: THREE.Object3D,
  cache: SharedAssetCache,
  pos: [number, number, number],
  width: number,
  mfdCount: number,
  palette: 'military' | 'airliner' | 'g1000',
  hasHud: boolean,
  controlType: 'stick' | 'yoke' | 'sidestick'
): void {
  const dashMat = cache.getMetal(0x161a20, 0.68, 0.32);
  const bezelMat = cache.getMetal(0x0d1014, 0.45, 0.6);
  const leverMat = cache.getMetal(0xb8c0ca, 0.28, 0.85);
  const amberMat = cache.getEmissive(0xffa629, 1.05);
  const greenMat = cache.getEmissive(0x28ff78, 1.05);
  const cyanMat = cache.getEmissive(0x35d6ff, 1.0);
  const skyMat = cache.getEmissive(0x2884d8, 0.92);
  const groundMat = cache.getEmissive(0x7c4e24, 0.88);
  const screenBgMat = cache.getEmissive(
    palette === 'military' ? 0x093a1e : palette === 'g1000' ? 0x0a2e4a : 0x082838,
    0.95
  );

  const consoleGrp = new THREE.Group();
  consoleGrp.position.set(pos[0], pos[1], pos[2]);

  // Angled instrument panel face (facing -Z toward pilot)
  const panelH = 0.36;
  addPart(consoleGrp, cache.getBoxGeo(width, panelH, 0.14), dashMat, [0, 0.22, 0], [-0.26, 0, 0], undefined, false, false);
  // Glare shield lip arching over panel
  addPart(consoleGrp, cache.getBoxGeo(width + 0.08, 0.055, 0.26), dashMat, [0, 0.41, 0.02], [0.06, 0, 0], undefined, false, false);

  // MFD screens arranged across panel width (facing -Z)
  const count = Math.max(1, mfdCount);
  const gap = 0.04;
  const screenW = Math.min(0.24, (width - 0.12 - gap * (count - 1)) / count);
  const screenH = Math.min(0.2, screenW * 0.88);
  const totalW = count * screenW + (count - 1) * gap;

  for (let i = 0; i < count; i++) {
    const sx = -totalW * 0.5 + screenW * 0.5 + i * (screenW + gap);
    const screenGrp = new THREE.Group();
    screenGrp.position.set(sx, 0.23, -0.072);
    screenGrp.rotation.x = -0.26;

    // Dark bezel + screen background
    addPart(screenGrp, cache.getBoxGeo(screenW + 0.025, screenH + 0.025, 0.015), bezelMat, [0, 0, 0], undefined, undefined, false, false);
    addPart(screenGrp, cache.getBoxGeo(screenW, screenH, 0.012), screenBgMat, [0, 0, -0.008], undefined, undefined, false, false);

    if (palette === 'military') {
      const accent = i === 1 && count >= 3 ? amberMat : i % 2 === 0 ? greenMat : cyanMat;
      // Glowing tactical radar sweep / artificial horizon bars
      addPart(screenGrp, cache.getBoxGeo(screenW * 0.72, 0.01, 0.008), accent, [0, 0.01, -0.014], undefined, undefined, false, false);
      addPart(screenGrp, cache.getBoxGeo(screenW * 0.42, 0.01, 0.008), greenMat, [0, 0.045, -0.014], undefined, undefined, false, false);
      addPart(screenGrp, cache.getBoxGeo(screenW * 0.36, 0.01, 0.008), amberMat, [0, -0.038, -0.014], undefined, undefined, false, false);
      addPart(screenGrp, cache.getBoxGeo(0.012, screenH * 0.58, 0.008), cyanMat, [screenW * 0.26, 0, -0.014], undefined, undefined, false, false);
    } else {
      // PFD artificial horizon on outer screens, ND/EICAS on inner screens
      if (i === 0 || i === count - 1) {
        addPart(screenGrp, cache.getBoxGeo(screenW * 0.88, screenH * 0.42, 0.008), skyMat, [0, screenH * 0.21, -0.013], undefined, undefined, false, false);
        addPart(screenGrp, cache.getBoxGeo(screenW * 0.88, screenH * 0.38, 0.008), groundMat, [0, -screenH * 0.19, -0.013], undefined, undefined, false, false);
        addPart(screenGrp, cache.getBoxGeo(screenW * 0.82, 0.01, 0.008), greenMat, [0, 0, -0.016], undefined, undefined, false, false);
      } else {
        addPart(screenGrp, cache.getBoxGeo(screenW * 0.7, 0.012, 0.008), cyanMat, [0, 0.03, -0.014], undefined, undefined, false, false);
        addPart(screenGrp, cache.getBoxGeo(screenW * 0.5, 0.012, 0.008), greenMat, [0, -0.02, -0.014], undefined, undefined, false, false);
        addPart(screenGrp, cache.getBoxGeo(screenW * 0.35, 0.012, 0.008), amberMat, [0, -0.055, -0.014], undefined, undefined, false, false);
      }
    }
    consoleGrp.add(screenGrp);
  }

  // Up-front controller / glowing annunciator pips
  addPart(consoleGrp, cache.getBoxGeo(width * 0.24, 0.022, 0.018), greenMat, [width * 0.22, 0.38, -0.09], [-0.2, 0, 0], undefined, false, false);
  addPart(consoleGrp, cache.getBoxGeo(width * 0.16, 0.022, 0.018), amberMat, [-width * 0.24, 0.38, -0.09], [-0.2, 0, 0], undefined, false, false);

  // HUD glass combiner
  if (hasHud) {
    const hudGlassMat = cache.getGlass(0x28ff99, 0.34);
    addPart(consoleGrp, cache.getBoxGeo(0.22, 0.04, 0.12), bezelMat, [0, 0.45, -0.01], undefined, undefined, false, false);
    addPart(consoleGrp, cache.getBoxGeo(0.2, 0.19, 0.012), hudGlassMat, [0, 0.55, -0.02], [-0.46, 0, 0], undefined, false, false);
    addPart(consoleGrp, cache.getBoxGeo(0.09, 0.01, 0.006), greenMat, [0, 0.56, -0.028], [-0.46, 0, 0], undefined, false, false);
    addPart(consoleGrp, cache.getBoxGeo(0.01, 0.07, 0.006), greenMat, [0, 0.56, -0.028], [-0.46, 0, 0], undefined, false, false);
  }

  // Controls
  if (controlType === 'stick') {
    addPart(consoleGrp, cache.getCylinderGeo(0.018, 0.022, 0.32, 6), bezelMat, [0, -0.04, -0.34], [0.16, 0, 0], undefined, false, false);
  } else if (controlType === 'sidestick') {
    const sx = width > 1.0 ? width * 0.36 : -width * 0.36;
    addPart(consoleGrp, cache.getCylinderGeo(0.016, 0.02, 0.22, 6), bezelMat, [sx, 0.0, -0.38], [0.14, 0, 0], undefined, false, false);
  } else if (controlType === 'yoke') {
    const xs = width > 0.85 ? [width * 0.28, -width * 0.28] : [0];
    for (const yx of xs) {
      addPart(consoleGrp, cache.getCylinderGeo(0.016, 0.016, 0.24, 6), leverMat, [yx, 0.1, -0.18], [Math.PI / 2, 0, 0], undefined, false, false);
      addPart(consoleGrp, cache.getBoxGeo(0.26, 0.028, 0.028), bezelMat, [yx, 0.08, -0.3], undefined, undefined, false, false);
      for (const s of [1, -1]) {
        addPart(consoleGrp, cache.getBoxGeo(0.028, 0.14, 0.028), bezelMat, [yx + s * 0.12, 0.14, -0.3], undefined, undefined, false, false);
      }
    }
  }

  // Side consoles & twin throttle quadrant
  for (const s of [1, -1]) {
    addPart(consoleGrp, cache.getBoxGeo(0.16, 0.16, 0.72), dashMat, [s * (width * 0.5 - 0.04), -0.02, -0.36], undefined, undefined, false, false);
    addPart(consoleGrp, cache.getBoxGeo(0.08, 0.014, 0.24), s > 0 ? greenMat : amberMat, [s * (width * 0.5 - 0.04), 0.068, -0.34], undefined, undefined, false, false);
  }
  // Center pedestal (or left throttle on single-seat)
  const tx = width > 0.9 ? 0 : width * 0.36;
  addPart(consoleGrp, cache.getBoxGeo(0.18, 0.2, 0.56), dashMat, [tx, -0.04, -0.28], undefined, undefined, false, false);
  for (const dx of [-0.035, 0.035]) {
    addPart(consoleGrp, cache.getCylinderGeo(0.01, 0.01, 0.14, 6), leverMat, [tx + dx, 0.12, -0.24], [0.35, 0, 0], undefined, false, false);
    addPart(consoleGrp, cache.getBoxGeo(0.045, 0.026, 0.035), bezelMat, [tx + dx, 0.19, -0.21], undefined, undefined, false, false);
  }

  parent.add(consoleGrp);
}

/**
 * Populates a detailed, illuminated MFD flight deck visible through translucent
 * `Window_*` glass from both exterior chase/orbit and interior cockpit views.
 */
export function createMfdFlightDeck(
  parent: THREE.Object3D,
  cache: SharedAssetCache,
  opts: MfdFlightDeckOpts
): THREE.Group {
  const {
    center,
    scale = 1.0,
    layout,
    hasHud = false,
    controlType = layout === 'dual' ? 'yoke' : 'stick',
    mfdCount = layout === 'dual' ? 4 : 3,
    mfdPalette = layout === 'dual' ? 'airliner' : 'military',
    seatSpacing = 0.72,
    tandemSpacing = 1.48,
    tandemStepY = 0.34,
    ejectionSeats = mfdPalette === 'military' && layout !== 'dual',
  } = opts;

  const deck = new THREE.Group();
  deck.position.set(center[0], center[1], center[2]);
  if (scale !== 1.0) deck.scale.setScalar(scale);

  const floorMat = cache.getMetal(0x14171c, 0.82, 0.22);

  if (layout === 'single') {
    addPart(deck, cache.getBoxGeo(0.92, 0.06, 1.45), floorMat, [0, -0.02, 0.12], undefined, undefined, false, false);
    buildSeat(deck, cache, [0, 0, -0.15], ejectionSeats);
    buildMfdConsole(deck, cache, [0, 0.18, 0.62], 0.84, mfdCount, mfdPalette, hasHud, controlType);
  } else if (layout === 'dual') {
    const w = seatSpacing + 0.78;
    addPart(deck, cache.getBoxGeo(w, 0.06, 1.38), floorMat, [0, -0.02, 0.12], undefined, undefined, false, false);
    buildSeat(deck, cache, [seatSpacing * 0.5, 0, -0.15], false);
    buildSeat(deck, cache, [-seatSpacing * 0.5, 0, -0.15], false);
    buildMfdConsole(deck, cache, [0, 0.18, 0.58], w - 0.08, mfdCount, mfdPalette, hasHud, controlType);
  } else {
    // Stepped tandem (front gunner/WSO + raised rear pilot)
    const halfT = tandemSpacing * 0.5;
    addPart(deck, cache.getBoxGeo(0.9, 0.06, tandemSpacing + 1.25), floorMat, [0, -0.02, 0.05], undefined, undefined, false, false);
    buildSeat(deck, cache, [0, 0, halfT - 0.18], ejectionSeats);
    buildMfdConsole(deck, cache, [0, 0.16, halfT + 0.56], 0.78, Math.min(mfdCount, 3), mfdPalette, hasHud, controlType);

    addPart(deck, cache.getBoxGeo(0.92, tandemStepY, 1.15), floorMat, [0, tandemStepY * 0.5 - 0.02, -halfT - 0.05], undefined, undefined, false, false);
    buildSeat(deck, cache, [0, tandemStepY, -halfT - 0.18], ejectionSeats);
    buildMfdConsole(deck, cache, [0, tandemStepY + 0.18, -halfT + 0.56], 0.84, mfdCount, mfdPalette, hasHud, controlType);
  }

  parent.add(deck);
  return deck;
}

// ---------------------------------------------------------------------------
// 9. Knobby Beadlock Off-Road Tire Lathe Geometry (for Humvee)
// ---------------------------------------------------------------------------

/**
 * Creates a cached profiled off-road tire (aligned along X axis for rolling).
 */
export function createProfiledTire(
  key: string,
  radius: number,
  width: number,
  segs = 20
): THREE.BufferGeometry {
  return getCachedGeometry(key, () => {
    const hw = width * 0.5;
    const rRim = radius * 0.56;
    const rWall = radius * 0.88;
    const pts: THREE.Vector2[] = [
      new THREE.Vector2(rRim, -hw * 0.84),
      new THREE.Vector2(rWall, -hw),
      new THREE.Vector2(radius * 0.985, -hw * 0.9),
      new THREE.Vector2(radius, -hw * 0.62),
      new THREE.Vector2(radius * 0.985, -hw * 0.35),
      new THREE.Vector2(radius, 0),
      new THREE.Vector2(radius * 0.985, hw * 0.35),
      new THREE.Vector2(radius, hw * 0.62),
      new THREE.Vector2(radius * 0.985, hw * 0.9),
      new THREE.Vector2(rWall, hw),
      new THREE.Vector2(rRim, hw * 0.84),
    ];
    const geo = new THREE.LatheGeometry(pts, segs);
    geo.rotateZ(Math.PI / 2);
    geo.computeVertexNormals();
    return geo;
  });
}

/**
 * Creates a cached stepped `LatheGeometry` tube oriented along +Z
 * from an array of `[radius, z]` control points.
 */
export function createLatheTubeZ(
  key: string,
  profileRZ: ReadonlyArray<readonly [number, number]>,
  segs = 14
): THREE.BufferGeometry {
  return getCachedGeometry(key, () => {
    const pts = profileRZ.map(([r, z]) => new THREE.Vector2(Math.max(0.002, r), z));
    const geo = new THREE.LatheGeometry(pts, segs);
    geo.rotateX(Math.PI / 2);
    geo.computeVertexNormals();
    return geo;
  });
}
