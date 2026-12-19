import * as THREE from 'three';

/**
 * Cached procedural automotive geometry builders for SAN SOLIS ground vehicles.
 *
 * Coordinate convention:
 *   Forward = -Z, Rear = +Z, Left = -X, Right = +X, Up = +Y.
 * All geometries are cached in a module-level Map keyed by deterministic specs and
 * MUST NEVER be mutated by callers.
 */

const geoCache = new Map<string, THREE.BufferGeometry>();

export function getCachedGeo<T extends THREE.BufferGeometry>(key: string, factory: () => T): T {
  const existing = geoCache.get(key);
  if (existing) return existing as T;
  const created = factory();
  geoCache.set(key, created);
  return created;
}

export function disposeVehicleGeometryCache(): void {
  for (const geo of geoCache.values()) {
    geo.dispose();
  }
  geoCache.clear();
}

export function getVehicleGeometryCacheSize(): number {
  return geoCache.size;
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/**
 * Merges multiple BufferGeometries (indexed or non-indexed) into a single non-indexed
 * BufferGeometry containing position and normal attributes. Cuts draw calls sharply
 * for repeated detail elements (spokes, grille slats, tread lugs, livery stripes).
 */
export function mergeSimpleGeometries(
  geos: readonly THREE.BufferGeometry[],
  disposeInputs = false
): THREE.BufferGeometry {
  const prepared: THREE.BufferGeometry[] = [];
  let totalVerts = 0;

  for (let i = 0; i < geos.length; i++) {
    const src = geos[i];
    const g = src.index ? src.toNonIndexed() : src;
    const pos = g.getAttribute('position');
    if (!pos || pos.count === 0) {
      if (g !== src) g.dispose();
      continue;
    }
    if (!g.getAttribute('normal')) {
      g.computeVertexNormals();
    }
    prepared.push(g);
    totalVerts += pos.count;
  }

  const out = new THREE.BufferGeometry();
  const positions = new Float32Array(totalVerts * 3);
  const normals = new Float32Array(totalVerts * 3);

  let offset = 0;
  for (let i = 0; i < prepared.length; i++) {
    const g = prepared[i];
    const pos = g.getAttribute('position');
    const norm = g.getAttribute('normal');
    const count = pos.count;
    for (let v = 0; v < count; v++) {
      const idx = (offset + v) * 3;
      positions[idx] = pos.getX(v);
      positions[idx + 1] = pos.getY(v);
      positions[idx + 2] = pos.getZ(v);
      normals[idx] = norm ? norm.getX(v) : 0;
      normals[idx + 1] = norm ? norm.getY(v) : 1;
      normals[idx + 2] = norm ? norm.getZ(v) : 0;
    }
    offset += count;
    if (g !== geos[i]) {
      g.dispose();
    }
  }

  if (disposeInputs) {
    for (let i = 0; i < geos.length; i++) {
      geos[i].dispose();
    }
  }

  out.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  out.computeBoundingSphere();
  out.computeBoundingBox();
  return out;
}

/**
 * Helper to create a non-indexed box with an optional local translation/rotation/scale
 * for merging into composite cached geometries.
 */
export function makeBakedBox(
  w: number,
  h: number,
  d: number,
  x = 0,
  y = 0,
  z = 0,
  rx = 0,
  ry = 0,
  rz = 0
): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(w, h, d);
  if (rx !== 0 || ry !== 0 || rz !== 0) {
    const m = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz));
    g.applyMatrix4(m);
  }
  if (x !== 0 || y !== 0 || z !== 0) {
    g.translate(x, y, z);
  }
  return g;
}

export function makeBakedCyl(
  rTop: number,
  rBot: number,
  h: number,
  segs: number,
  x = 0,
  y = 0,
  z = 0,
  rx = 0,
  ry = 0,
  rz = 0
): THREE.BufferGeometry {
  const g = new THREE.CylinderGeometry(rTop, rBot, h, segs);
  if (rx !== 0 || ry !== 0 || rz !== 0) {
    const m = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz));
    g.applyMatrix4(m);
  }
  if (x !== 0 || y !== 0 || z !== 0) {
    g.translate(x, y, z);
  }
  return g;
}

// ---------------------------------------------------------------------------
// 1. Profile Extrusion (YZ side contour -> extruded along X with bevels)
// ---------------------------------------------------------------------------

export type ProfilePointYZ =
  | readonly [number, number]
  | {
      readonly z: number;
      readonly y: number;
      /** Optional quadratic control point leading into (z, y). */
      readonly cz?: number;
      readonly cy?: number;
      /** Optional second cubic control point (requires cz/cy). */
      readonly cz2?: number;
      readonly cy2?: number;
      /** When true, marks a smooth spline vertex (only when all points use [z,y] + spline option). */
      readonly smooth?: boolean;
    };

function getProfileZY(pt: ProfilePointYZ): [number, number] {
  return 'z' in pt ? [pt.z, pt.y] : [pt[0], pt[1]];
}

function buildShapeFromYZ(profileYZ: readonly ProfilePointYZ[], useSpline = false): THREE.Shape {
  const shape = new THREE.Shape();
  if (profileYZ.length < 3) return shape;

  const [z0, y0] = getProfileZY(profileYZ[0]);
  shape.moveTo(z0, y0);

  if (useSpline) {
    const pts: THREE.Vector2[] = [];
    for (let i = 1; i < profileYZ.length; i++) {
      const [z, y] = getProfileZY(profileYZ[i]);
      pts.push(new THREE.Vector2(z, y));
    }
    pts.push(new THREE.Vector2(z0, y0));
    shape.splineThru(pts);
    shape.closePath();
    return shape;
  }

  for (let i = 1; i < profileYZ.length; i++) {
    const pt = profileYZ[i];
    if ('z' in pt) {
      if (pt.cz !== undefined && pt.cy !== undefined) {
        if (pt.cz2 !== undefined && pt.cy2 !== undefined) {
          shape.bezierCurveTo(pt.cz, pt.cy, pt.cz2, pt.cy2, pt.z, pt.y);
        } else {
          shape.quadraticCurveTo(pt.cz, pt.cy, pt.z, pt.y);
        }
      } else {
        shape.lineTo(pt.z, pt.y);
      }
    } else {
      shape.lineTo(pt[0], pt[1]);
    }
  }

  shape.closePath();
  return shape;
}

/**
 * Takes a 2D side-profile contour in (z, y), extrudes it across X with rounded bevels,
 * and orients it cleanly so Z is length (-Z forward), Y is height, X is width (±width/2).
 */
export function createProfileExtrude(
  key: string,
  profileYZ: readonly ProfilePointYZ[],
  width: number,
  bevelSize = 0.035,
  bevelThickness = 0.035,
  bevelSegs = 2,
  curveSegs = 10,
  useSpline = false
): THREE.BufferGeometry {
  return getCachedGeo(key, () => {
    const shape = buildShapeFromYZ(profileYZ, useSpline);
    const safeBevelT = Math.min(bevelThickness, Math.max(0, width * 0.42));
    const coreDepth = Math.max(0.008, width - safeBevelT * 2);
    const geo = new THREE.ExtrudeGeometry(shape, {
      depth: coreDepth,
      bevelEnabled: bevelSize > 0 && safeBevelT > 0 && bevelSegs > 0,
      bevelSize,
      bevelThickness: safeBevelT,
      bevelSegments: bevelSegs,
      curveSegments: curveSegs,
    });
    // Center extrusion along local Z, then rotate -90 deg around Y so local +X -> +Z, +Z -> -X.
    geo.translate(0, 0, -coreDepth * 0.5);
    geo.rotateY(-Math.PI * 0.5);
    geo.computeVertexNormals();
    geo.computeBoundingSphere();
    return geo;
  });
}

// ---------------------------------------------------------------------------
// 2. Multi-Station Tapered Automotive Body Shell (smooth-shaded loft)
// ---------------------------------------------------------------------------

export interface BodyStation {
  z: number;
  yBottom: number;
  yBelt: number;
  yRoof: number;
  halfWBottom: number;
  halfWBelt: number;
  halfWRoof: number;
  tumblehome?: number;
  crown?: number;
  /** Optional outward mid-side swell (meters). Default 0.035. */
  sideBulge?: number;
}

const RING_VERTS = 14;

function sampleStationRing(st: BodyStation): Array<[number, number, number]> {
  const th = st.tumblehome ?? 0.25;
  const crown = st.crown ?? 0.04;
  const bulge = st.sideBulge ?? 0.035;
  const z = st.z;
  const yB = st.yBottom;
  const yM = st.yBelt;
  const yR = st.yRoof;
  const hLower = Math.max(0.004, yM - yB);
  const hUpper = yR - yM;
  const wb = Math.max(0.005, st.halfWBottom);
  const wm = Math.max(0.005, st.halfWBelt);
  const wr = Math.max(0.005, st.halfWRoof);

  // Right-side profile from bottom-center (0) to top-center (7)
  const p0: [number, number] = [0, yB];
  const p1: [number, number] = [wb * 0.86, yB + Math.min(0.025, hLower * 0.08)];
  const p2: [number, number] = [wb + bulge * 0.22, yB + hLower * 0.28];
  const p3: [number, number] = [lerp(wb, wm, 0.72) + bulge, yB + hLower * 0.68];
  const p4: [number, number] = [wm, yM];

  let p5: [number, number];
  let p6: [number, number];
  if (hUpper > 0.012) {
    const midUpperW = lerp(wm, wr, 0.5) + th * (wm - wr) * 0.34;
    p5 = [midUpperW, yM + hUpper * 0.52 + crown * 0.12];
    p6 = [wr * 0.88, yR + crown * 0.42];
  } else {
    // Low crown hood / deck / roof-cap without greenhouse
    const topY = Math.max(yM, yR);
    p5 = [lerp(wm, wr, 0.45), topY + crown * 0.28];
    p6 = [wr * 0.72, topY + crown * 0.72];
  }
  const p7: [number, number] = [0, Math.max(yM, yR) + crown];

  const half = [p0, p1, p2, p3, p4, p5, p6, p7];
  const ring: Array<[number, number, number]> = [];
  for (let i = 0; i < half.length; i++) {
    ring.push([half[i][0], half[i][1], z]);
  }
  for (let i = half.length - 2; i >= 1; i--) {
    ring.push([-half[i][0], half[i][1], z]);
  }
  return ring; // 14 vertices
}

/**
 * Multi-station lofted smooth-shaded BufferGeometry for tapered automotive hulls,
 * sloped hoods, sculpted noses, fastback tails, and arched roof caps.
 * End caps use duplicated vertices so flat front/rear faces do not smear side normals.
 */
export function createTaperedBodyShell(
  key: string,
  stations: readonly BodyStation[]
): THREE.BufferGeometry {
  return getCachedGeo(key, () => {
    const sorted = [...stations].sort((a, b) => a.z - b.z);
    if (sorted.length < 2) {
      return new THREE.BoxGeometry(0.1, 0.1, 0.1);
    }

    const rings = sorted.map(sampleStationRing);
    const numStations = rings.length;

    const positions: number[] = [];
    const indices: number[] = [];

    // Side tube vertices
    for (let s = 0; s < numStations; s++) {
      const ring = rings[s];
      for (let i = 0; i < RING_VERTS; i++) {
        positions.push(ring[i][0], ring[i][1], ring[i][2]);
      }
    }

    // Verified CCW outward winding for stations ordered front (-Z) -> rear (+Z)
    // and ring ordered bottom -> +X -> top -> -X.
    for (let s = 0; s < numStations - 1; s++) {
      const base0 = s * RING_VERTS;
      const base1 = (s + 1) * RING_VERTS;
      for (let i = 0; i < RING_VERTS; i++) {
        const next = (i + 1) % RING_VERTS;
        const a = base0 + i;
        const b = base0 + next;
        const c = base1 + i;
        const d = base1 + next;
        indices.push(a, b, c);
        indices.push(b, d, c);
      }
    }

    // Helper for separate-vertex crisp end cap
    const addCap = (ring: Array<[number, number, number]>, flipForFront: boolean) => {
      let cy = 0;
      const cz = ring[0][2];
      for (let i = 0; i < RING_VERTS; i++) cy += ring[i][1];
      cy /= RING_VERTS;

      const centerIdx = positions.length / 3;
      positions.push(0, cy, cz);
      const ringStart = positions.length / 3;
      for (let i = 0; i < RING_VERTS; i++) {
        positions.push(ring[i][0], ring[i][1], ring[i][2]);
      }
      for (let i = 0; i < RING_VERTS; i++) {
        const next = (i + 1) % RING_VERTS;
        if (flipForFront) {
          indices.push(centerIdx, ringStart + next, ringStart + i);
        } else {
          indices.push(centerIdx, ringStart + i, ringStart + next);
        }
      }
    };

    addCap(rings[0], true);
    addCap(rings[numStations - 1], false);

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    geo.computeBoundingSphere();
    return geo;
  });
}

// ---------------------------------------------------------------------------
// 3. Sculpted Side Fender Flank with True Circular Wheel-Arch Cutout
// ---------------------------------------------------------------------------

export interface FenderFlankSpec {
  zFront: number;
  zRear: number;
  yBotFront: number;
  yBot: number;
  yBotRear: number;
  /** Top beltline curve points [z, y] ordered from zFront to zRear (at least 2). */
  topProfile: readonly (readonly [number, number])[];
  wheelZ: number;
  wheelY: number;
  archR: number;
  thickness: number;
  /** Outward side (+1 = right, -1 = left). */
  side: -1 | 1;
  /** Base outer X position along the mid-flank. */
  outerX: number;
  /** Optional inward X taper at zFront (positive pulls inward toward centerline). */
  taperFront?: number;
  /** Optional inward X taper at zRear (positive pulls inward toward centerline). */
  taperRear?: number;
  /** Optional mid-height outward flare/bulge (meters). */
  bulge?: number;
  /** Optional extra flare near bottom/top (positive pulls bottom inward for sculpted rocker). */
  rockerTuck?: number;
  bevel?: number;
}

/**
 * Builds a doubly-curved 3D side fender panel with a genuine smooth circular wheel-arch
 * cutout so tires spin and steer inside an open dark wheel well with zero clipping.
 */
export function createFenderFlank(key: string, spec: FenderFlankSpec): THREE.BufferGeometry {
  return getCachedGeo(key, () => {
    const {
      zFront,
      zRear,
      yBotFront,
      yBot,
      yBotRear,
      topProfile,
      wheelZ,
      wheelY,
      archR,
      thickness,
      side,
      outerX,
      taperFront = 0,
      taperRear = 0,
      bulge = 0.035,
      rockerTuck = 0.03,
      bevel = 0.022,
    } = spec;

    const span = Math.max(0.1, zRear - zFront);
    const maxTopY = topProfile.reduce((m, p) => Math.max(m, p[1]), yBot + 0.2);
    // Interpolate top beltline height directly above wheelZ so low nose/tail tips do not shrink the arch
    let topYAtWheel = maxTopY;
    for (let i = 0; i < topProfile.length - 1; i++) {
      const [za, ya] = topProfile[i];
      const [zb, yb] = topProfile[i + 1];
      if ((wheelZ >= za && wheelZ <= zb) || (wheelZ <= za && wheelZ >= zb)) {
        const dt = Math.abs(zb - za) > 1e-4 ? (wheelZ - za) / (zb - za) : 0.5;
        topYAtWheel = lerp(ya, yb, clamp(dt, 0, 1));
        break;
      }
    }
    const safeArchR = Math.min(
      archR,
      Math.max(0.08, wheelZ - zFront - 0.03),
      Math.max(0.08, zRear - wheelZ - 0.03),
      Math.max(0.08, topYAtWheel - wheelY - 0.025)
    );

    const sinA = clamp((yBot - wheelY) / Math.max(0.05, safeArchR), -0.88, 0.35);
    const aEnd = Math.asin(sinA);
    const aStart = Math.PI - aEnd;
    const rawFrontZ = wheelZ + Math.cos(aStart) * safeArchR;
    const rawRearZ = wheelZ + Math.cos(aEnd) * safeArchR;
    const archFrontZ = clamp(rawFrontZ, zFront + 0.02, wheelZ - 0.02);
    const archRearZ = clamp(rawRearZ, wheelZ + 0.02, zRear - 0.02);

    const shape = new THREE.Shape();
    shape.moveTo(zFront, yBotFront);
    if (archFrontZ > zFront + 0.008) {
      shape.lineTo(archFrontZ, yBot);
    }
    shape.absarc(wheelZ, wheelY, safeArchR, aStart, aEnd, true);
    if (Math.abs(archRearZ - rawRearZ) > 0.005) {
      shape.lineTo(archRearZ, yBot);
    }
    if (zRear > archRearZ + 0.008 || Math.abs(yBotRear - yBot) > 0.005) {
      shape.lineTo(zRear, yBotRear);
    }

    // Trace top beltline smoothly rearward -> forward
    for (let i = topProfile.length - 1; i >= 0; i--) {
      shape.lineTo(topProfile[i][0], topProfile[i][1]);
    }
    shape.closePath();

    const safeBevel = Math.min(bevel, thickness * 0.35);
    const coreDepth = Math.max(0.01, thickness - safeBevel * 2);
    const geo = new THREE.ExtrudeGeometry(shape, {
      depth: coreDepth,
      bevelEnabled: safeBevel > 0,
      bevelSize: safeBevel * 0.65,
      bevelThickness: safeBevel,
      bevelSegments: 2,
      curveSegments: 14,
    });
    geo.translate(0, 0, -coreDepth * 0.5);
    geo.rotateY(-Math.PI * 0.5);

    // Apply smooth 3D automotive contour (taper toward ends + vertical belly bulge + rocker tuck)
    const pos = geo.getAttribute('position');
    const halfT = thickness * 0.5;
    for (let i = 0; i < pos.count; i++) {
      const lx = pos.getX(i);
      const y = pos.getY(i);
      const z = pos.getZ(i);
      const tz = clamp((z - zFront) / span, 0, 1);
      const ty = clamp((y - yBot) / Math.max(0.05, maxTopY - yBot), 0, 1);

      const frontT = Math.pow(1 - tz, 2.2);
      const rearT = Math.pow(tz, 2.2);
      const endTaper = taperFront * frontT + taperRear * rearT;
      const vBulge = Math.sin(ty * Math.PI) * bulge;
      const tuck = (1 - ty) * (1 - ty) * rockerTuck;
      const shift = outerX - halfT - endTaper + vBulge - tuck;
      pos.setX(i, lx + side * shift);
    }

    pos.needsUpdate = true;
    geo.computeVertexNormals();
    geo.computeBoundingSphere();
    return geo;
  });
}

// ---------------------------------------------------------------------------
// 4. Sculpted Curved Door Panel (extends +Z from hinge at z = 0)
// ---------------------------------------------------------------------------

export interface DoorPanelSpec {
  length: number;
  yBot: number;
  yTopFront: number;
  yTopRear: number;
  thickness: number;
  bulge?: number;
  rockerTuck?: number;
  taperRear?: number;
  side: -1 | 1;
}

/**
 * Closed sculpted automotive door skin starting at the front hinge (z = 0) and
 * extending rearward to z = length, with outer skin at x ≈ 0 at the hinge edge.
 */
export function createSculptedDoorPanel(key: string, spec: DoorPanelSpec): THREE.BufferGeometry {
  return getCachedGeo(key, () => {
    const {
      length,
      yBot,
      yTopFront,
      yTopRear,
      thickness,
      bulge = 0.035,
      rockerTuck = 0.03,
      taperRear = 0,
      side,
    } = spec;

    const uSegs = 6;
    const vSegs = 6;
    const topMax = Math.max(yTopFront, yTopRear);

    const evalOuter = (u: number, v: number): [number, number, number] => {
      const z = u * length;
      const yTop = lerp(yTopFront, yTopRear, u);
      const y = lerp(yBot, yTop, v);
      const vBulge = Math.sin(v * Math.PI) * bulge;
      const tuck = (1 - v) * (1 - v) * rockerTuck;
      const edgeSoft = Math.sin(u * Math.PI) * 0.008;
      const rearShift = -taperRear * u;
      const x = side * (vBulge - tuck + edgeSoft + rearShift);
      return [x, y, z];
    };

    const evalInner = (u: number, v: number): [number, number, number] => {
      const [ox, oy, oz] = evalOuter(u, v);
      const inset = thickness * (0.72 + 0.28 * Math.sin(clamp((oy - yBot) / Math.max(0.05, topMax - yBot), 0, 1) * Math.PI));
      return [ox - side * inset, oy, oz];
    };

    return buildClosedThinSheet(uSegs, vSegs, evalOuter, evalInner, side > 0);
  });
}

/**
 * Shared watertight closed thin-sheet builder (outer sheet + inner sheet + 4 stitched edges)
 * with duplicated edge vertices for crisp normals and FrontSide visibility from both sides.
 */
function buildClosedThinSheet(
  uSegs: number,
  vSegs: number,
  evalOuter: (u: number, v: number) => [number, number, number],
  evalInner: (u: number, v: number) => [number, number, number],
  outerIsCrossVxU: boolean
): THREE.BufferGeometry {
  const cols = uSegs + 1;
  const rows = vSegs + 1;
  const positions: number[] = [];
  const indices: number[] = [];

  const outerBase = 0;
  for (let j = 0; j < rows; j++) {
    const v = j / vSegs;
    for (let i = 0; i < cols; i++) {
      const u = i / uSegs;
      const p = evalOuter(u, v);
      positions.push(p[0], p[1], p[2]);
    }
  }

  const innerBase = positions.length / 3;
  for (let j = 0; j < rows; j++) {
    const v = j / vSegs;
    for (let i = 0; i < cols; i++) {
      const u = i / uSegs;
      const p = evalInner(u, v);
      positions.push(p[0], p[1], p[2]);
    }
  }

  const pushQuad = (a: number, b: number, c: number, d: number, crossVxU: boolean) => {
    if (crossVxU) {
      indices.push(a, c, b);
      indices.push(b, c, d);
    } else {
      indices.push(a, b, c);
      indices.push(b, d, c);
    }
  };

  for (let j = 0; j < vSegs; j++) {
    for (let i = 0; i < uSegs; i++) {
      const a = j * cols + i;
      const b = a + 1;
      const c = a + cols;
      const d = c + 1;
      pushQuad(outerBase + a, outerBase + b, outerBase + c, outerBase + d, outerIsCrossVxU);
      pushQuad(innerBase + a, innerBase + b, innerBase + c, innerBase + d, !outerIsCrossVxU);
    }
  }

  // Stitch 4 perimeter strips
  const stitchStrip = (
    count: number,
    getOuterIdx: (k: number) => number,
    getInnerIdx: (k: number) => number,
    flip: boolean
  ) => {
    const start = positions.length / 3;
    for (let k = 0; k < count; k++) {
      const oi = getOuterIdx(k) * 3;
      const ii = getInnerIdx(k) * 3;
      positions.push(positions[oi], positions[oi + 1], positions[oi + 2]);
      positions.push(positions[ii], positions[ii + 1], positions[ii + 2]);
    }
    for (let k = 0; k < count - 1; k++) {
      const o0 = start + k * 2;
      const i0 = o0 + 1;
      const o1 = o0 + 2;
      const i1 = o0 + 3;
      if (flip) {
        indices.push(o0, i0, o1);
        indices.push(o1, i0, i1);
      } else {
        indices.push(o0, o1, i0);
        indices.push(o1, i1, i0);
      }
    }
  };

  // Bottom (j=0), Top (j=vSegs), Left (i=0), Right (i=uSegs)
  stitchStrip(cols, (k) => outerBase + k, (k) => innerBase + k, !outerIsCrossVxU);
  stitchStrip(cols, (k) => outerBase + vSegs * cols + k, (k) => innerBase + vSegs * cols + k, outerIsCrossVxU);
  stitchStrip(rows, (k) => outerBase + k * cols, (k) => innerBase + k * cols, outerIsCrossVxU);
  stitchStrip(rows, (k) => outerBase + k * cols + uSegs, (k) => innerBase + k * cols + uSegs, !outerIsCrossVxU);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

// ---------------------------------------------------------------------------
// 5. Wheel Arch Fender Eyebrow & Recessed Inner Arch Liner
// ---------------------------------------------------------------------------

/**
 * Sculpted flared curved wheel arch eyebrow framing a wheel well.
 * Centered at the wheel axle (0, 0, 0) with the flared face oriented toward +X (right side).
 * For left-side (-X) wheels, mirror with rotation.y = Math.PI.
 * Angle 0 is forward (-Z), PI/2 is top (+Y), PI is rear (+Z).
 */
export function createWheelArchFender(
  key: string,
  outerR: number,
  innerR: number,
  width: number,
  startAng = -0.1,
  endAng = Math.PI + 0.1,
  segs = 14
): THREE.BufferGeometry {
  return getCachedGeo(key, () => {
    const hw = width * 0.5;
    const lipThick = Math.max(0.015, outerR - innerR);
    const flare = Math.min(0.06, lipThick * 0.45 + width * 0.12);
    const profCount = 5;

    const positions: number[] = [];
    const indices: number[] = [];

    for (let s = 0; s <= segs; s++) {
      const t = s / segs;
      const a = lerp(startAng, endAng, t);
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      const taper = 0.65 + 0.35 * Math.sin(t * Math.PI);
      const f = flare * taper;
      const rMid = innerR + lipThick * 0.42;

      // Cross-section in (x, r) plane (CCW for outward normals when sweeping +a -> +Z at top)
      const prof: Array<[number, number]> = [
        [-hw, innerR],
        [hw * taper, innerR],
        [hw * taper + f, rMid],
        [hw * 0.35 * taper, outerR],
        [-hw, outerR - 0.004],
      ];

      for (let i = 0; i < profCount; i++) {
        const px = prof[i][0];
        const r = prof[i][1];
        const py = sa * r;
        const pz = -ca * r;
        positions.push(px, py, pz);
      }
    }

    for (let s = 0; s < segs; s++) {
      const b0 = s * profCount;
      const b1 = (s + 1) * profCount;
      for (let i = 0; i < profCount; i++) {
        const next = (i + 1) % profCount;
        indices.push(b0 + i, b0 + next, b1 + i);
        indices.push(b0 + next, b1 + next, b1 + i);
      }
    }

    // Start and end caps (separate vertices)
    const addEndCap = (ringS: number, isStart: boolean) => {
      const srcBase = ringS * profCount;
      let cx = 0;
      let cy = 0;
      let cz = 0;
      for (let i = 0; i < profCount; i++) {
        cx += positions[(srcBase + i) * 3];
        cy += positions[(srcBase + i) * 3 + 1];
        cz += positions[(srcBase + i) * 3 + 2];
      }
      cx /= profCount;
      cy /= profCount;
      cz /= profCount;

      const cIdx = positions.length / 3;
      positions.push(cx, cy, cz);
      const rIdx = positions.length / 3;
      for (let i = 0; i < profCount; i++) {
        positions.push(
          positions[(srcBase + i) * 3],
          positions[(srcBase + i) * 3 + 1],
          positions[(srcBase + i) * 3 + 2]
        );
      }
      for (let i = 0; i < profCount; i++) {
        const next = (i + 1) % profCount;
        if (isStart) {
          indices.push(cIdx, rIdx + next, rIdx + i);
        } else {
          indices.push(cIdx, rIdx + i, rIdx + next);
        }
      }
    };

    addEndCap(0, true);
    addEndCap(segs, false);

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    geo.computeBoundingSphere();
    return geo;
  });
}

/**
 * Dark recessed inner wheel-well arch tub + closed inner bulkhead.
 * Centered at wheel axle (0, 0, 0) for right side (+X opening outward). Mirror with rotation.y = Math.PI for left.
 */
export function createWheelArchLiner(
  key: string,
  radius: number,
  depth: number,
  segs = 14
): THREE.BufferGeometry {
  return getCachedGeo(key, () => {
    const startAng = -0.22;
    const endAng = Math.PI + 0.22;
    const outer = radius + 0.025;
    const archShell = createWheelArchFender(`${key}__shell`, outer, radius, depth, startAng, endAng, segs);
    const backWall = makeBakedCyl(radius + 0.01, radius + 0.01, 0.025, segs, -depth * 0.5 + 0.01, 0.02, 0, 0, 0, Math.PI * 0.5);
    const merged = mergeSimpleGeometries([archShell, backWall], false);
    backWall.dispose();
    return merged;
  });
}

// ---------------------------------------------------------------------------
// 6. LatheGeometry Tires, Dished Alloy Rims, Spoke Variants & Brakes
// ---------------------------------------------------------------------------

export type WheelRimStyle =
  | '5spoke'
  | 'multispoke'
  | 'mesh'
  | 'deepdish'
  | 'steelie'
  | 'aero'
  | 'offroad'
  | 'rail';

export interface LatheWheelGeometries {
  tire: THREE.BufferGeometry;
  rimBarrel: THREE.BufferGeometry;
  rimLip: THREE.BufferGeometry;
  spokes: THREE.BufferGeometry;
  hub: THREE.BufferGeometry;
  brakeDisc: THREE.BufferGeometry;
  caliper: THREE.BufferGeometry;
}

/**
 * Smooth rounded-shoulder LatheGeometry tire profile + dished alloy rim + merged spoke
 * variant + visible brake disc & caliper. Oriented with axle along X and outer face at +X
 * (wrap and rotateY(Math.PI) inside left-side wheel groups).
 */
export function createLatheWheel(
  key: string,
  radius: number,
  width: number,
  tireSegs = 20,
  rimStyle: WheelRimStyle = '5spoke',
  rimRatio = 0.64,
  crownedMoto = false
): LatheWheelGeometries {
  const hw = width * 0.5;
  const rimR = radius * rimRatio;
  const isRail = rimStyle === 'rail';
  const isOffroad = rimStyle === 'offroad';
  const isDeep = rimStyle === 'deepdish';

  const tire = getCachedGeo(`${key}__tire`, () => {
    const pts: THREE.Vector2[] = [];
    if (isRail) {
      // Flanged steel cable-car rail wheel (flange on inner -X side)
      pts.push(new THREE.Vector2(rimR, -hw));
      pts.push(new THREE.Vector2(radius * 1.13, -hw));
      pts.push(new THREE.Vector2(radius * 1.13, -hw + 0.026));
      pts.push(new THREE.Vector2(radius, -hw + 0.04));
      pts.push(new THREE.Vector2(radius * 0.99, hw));
      pts.push(new THREE.Vector2(rimR, hw));
      pts.push(new THREE.Vector2(rimR, -hw));
    } else if (crownedMoto) {
      // Rounded-crown sportbike slick tire
      pts.push(new THREE.Vector2(rimR - 0.008, -hw * 0.88));
      pts.push(new THREE.Vector2(lerp(rimR, radius, 0.45), -hw * 1.0));
      pts.push(new THREE.Vector2(radius - (radius - rimR) * 0.24, -hw * 0.92));
      pts.push(new THREE.Vector2(radius - (radius - rimR) * 0.06, -hw * 0.52));
      pts.push(new THREE.Vector2(radius, 0));
      pts.push(new THREE.Vector2(radius - (radius - rimR) * 0.06, hw * 0.52));
      pts.push(new THREE.Vector2(radius - (radius - rimR) * 0.24, hw * 0.92));
      pts.push(new THREE.Vector2(lerp(rimR, radius, 0.45), hw * 1.0));
      pts.push(new THREE.Vector2(rimR - 0.008, hw * 0.88));
      pts.push(new THREE.Vector2(rimR - 0.012, -hw * 0.88));
    } else {
      // Automotive rounded-shoulder tire with slight sidewall bulge & center tread grooves
      const swH = radius - rimR;
      const shoulder = swH * (isOffroad ? 0.16 : 0.22);
      const bulge = hw * (isOffroad ? 1.05 : 1.03);
      const treadHW = hw * (isOffroad ? 0.86 : 0.78);
      const groove = isOffroad ? 0.009 : 0.005;

      pts.push(new THREE.Vector2(rimR - 0.006, -hw * 0.92));
      pts.push(new THREE.Vector2(rimR + swH * 0.35, -bulge));
      pts.push(new THREE.Vector2(radius - shoulder * 1.1, -hw * 0.98));
      pts.push(new THREE.Vector2(radius - shoulder * 0.25, -treadHW * 1.08));
      pts.push(new THREE.Vector2(radius, -treadHW));
      pts.push(new THREE.Vector2(radius, -treadHW * 0.36));
      pts.push(new THREE.Vector2(radius - groove, -treadHW * 0.3));
      pts.push(new THREE.Vector2(radius, -treadHW * 0.22));
      pts.push(new THREE.Vector2(radius, treadHW * 0.22));
      pts.push(new THREE.Vector2(radius - groove, treadHW * 0.3));
      pts.push(new THREE.Vector2(radius, treadHW * 0.36));
      pts.push(new THREE.Vector2(radius, treadHW));
      pts.push(new THREE.Vector2(radius - shoulder * 0.25, treadHW * 1.08));
      pts.push(new THREE.Vector2(radius - shoulder * 1.1, hw * 0.98));
      pts.push(new THREE.Vector2(rimR + swH * 0.35, bulge));
      pts.push(new THREE.Vector2(rimR - 0.006, hw * 0.92));
      pts.push(new THREE.Vector2(rimR - 0.012, -hw * 0.92));
    }

    const base = new THREE.LatheGeometry(pts, tireSegs);
    base.rotateZ(-Math.PI * 0.5);

    if (isOffroad) {
      // Merge 14 chunky off-road shoulder lugs for rugged silhouette
      const parts: THREE.BufferGeometry[] = [base];
      const lugCount = 14;
      const lugH = Math.min(0.036, (radius - rimR) * 0.2);
      const lugZ = (Math.PI * 2 * radius) / (lugCount * 2.15);
      for (let i = 0; i < lugCount; i++) {
        const a = (i / lugCount) * Math.PI * 2;
        const ly = Math.cos(a) * (radius - lugH * 0.15);
        const lz = Math.sin(a) * (radius - lugH * 0.15);
        parts.push(makeBakedBox(width * 0.88, lugH, lugZ, 0, ly, lz, a, 0, 0));
      }
      return mergeSimpleGeometries(parts, true);
    }

    base.computeBoundingSphere();
    return base;
  });

  const rimBarrel = getCachedGeo(`${key}__barrel`, () => {
    const dishX = isDeep ? hw * 0.05 : isOffroad ? hw * 0.22 : hw * 0.42;
    const pts: THREE.Vector2[] = [
      new THREE.Vector2(rimR * 0.15, -hw * 0.84),
      new THREE.Vector2(rimR * 0.92, -hw * 0.84),
      new THREE.Vector2(rimR * 0.88, dishX),
      new THREE.Vector2(rimR * 0.9, hw * 0.84),
      new THREE.Vector2(rimR * 0.82, hw * 0.84),
      new THREE.Vector2(rimR * 0.8, dishX - 0.02),
      new THREE.Vector2(rimR * 0.2, -hw * 0.48),
      new THREE.Vector2(rimR * 0.15, -hw * 0.84),
    ];
    const g = new THREE.LatheGeometry(pts, Math.max(14, tireSegs - 2));
    g.rotateZ(-Math.PI * 0.5);
    g.computeBoundingSphere();
    return g;
  });

  const rimLip = getCachedGeo(`${key}__lip`, () => {
    const lipStart = isDeep ? hw * 0.16 : hw * 0.62;
    // Closed outward-wound ring: back (-Y) -> outer (+r) -> front face (+Y) -> concave dish (-r)
    const pts: THREE.Vector2[] = [
      new THREE.Vector2(rimR * 0.88, lipStart),
      new THREE.Vector2(rimR * 0.99, lipStart),
      new THREE.Vector2(rimR * 1.02, hw * 0.84),
      new THREE.Vector2(rimR * 1.02, hw * 0.96),
      new THREE.Vector2(rimR * 0.91, hw * 0.96),
      new THREE.Vector2(rimR * 0.88, lipStart),
    ];
    const g = new THREE.LatheGeometry(pts, Math.max(14, tireSegs - 2));
    g.rotateZ(-Math.PI * 0.5);
    g.computeBoundingSphere();
    return g;
  });

  const spokes = getCachedGeo(`${key}__spokes`, () => {
    const faceX = isDeep ? hw * 0.2 : rimStyle === 'steelie' ? hw * 0.68 : hw * 0.66;
    const parts: THREE.BufferGeometry[] = [];
    const innerR = rimR * 0.24;
    const outerR = rimR * 0.89;
    const len = outerR - innerR;
    const midR = (innerR + outerR) * 0.5;

    if (rimStyle === 'steelie' || isRail) {
      parts.push(makeBakedCyl(rimR * 0.88, rimR * 0.82, 0.035, 14, faceX, 0, 0, 0, 0, Math.PI * 0.5));
      if (!isRail) {
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * Math.PI * 2;
          parts.push(
            makeBakedCyl(
              rimR * 0.09,
              rimR * 0.09,
              0.042,
              6,
              faceX + 0.008,
              Math.cos(a) * rimR * 0.62,
              Math.sin(a) * rimR * 0.62,
              0,
              0,
              Math.PI * 0.5
            )
          );
        }
      }
    } else if (rimStyle === '5spoke' || rimStyle === 'deepdish' || rimStyle === 'offroad') {
      const count = rimStyle === 'offroad' ? 6 : 5;
      const thick = rimR * (rimStyle === 'offroad' ? 0.24 : 0.21);
      for (let i = 0; i < count; i++) {
        const a = (i / count) * Math.PI * 2;
        parts.push(
          makeBakedBox(0.034, len, thick, faceX, Math.cos(a) * midR, Math.sin(a) * midR, a, 0, 0)
        );
      }
    } else if (rimStyle === 'multispoke') {
      const count = 10;
      const thick = rimR * 0.1;
      for (let i = 0; i < count; i++) {
        const a = (i / count) * Math.PI * 2;
        parts.push(
          makeBakedBox(0.028, len, thick, faceX, Math.cos(a) * midR, Math.sin(a) * midR, a, 0, 0)
        );
      }
    } else if (rimStyle === 'mesh') {
      // Y-spoke split 5 (10 angled spokes forming classic BBS/tuner mesh)
      const pairs = 5;
      const thick = rimR * 0.09;
      for (let i = 0; i < pairs; i++) {
        const baseA = (i / pairs) * Math.PI * 2;
        for (const s of [-1, 1]) {
          const a = baseA + s * 0.22;
          parts.push(
            makeBakedBox(
              0.026,
              len,
              thick,
              faceX,
              Math.cos(a) * midR,
              Math.sin(a) * midR,
              baseA + s * 0.34,
              0,
              0
            )
          );
        }
      }
    } else {
      // 'aero' turbine directional blades
      const count = 7;
      const thick = rimR * 0.22;
      for (let i = 0; i < count; i++) {
        const a = (i / count) * Math.PI * 2;
        parts.push(
          makeBakedBox(0.026, len, thick, faceX, Math.cos(a) * midR, Math.sin(a) * midR, a + 0.28, 0.22, 0)
        );
      }
    }

    return mergeSimpleGeometries(parts, true);
  });

  const hub = getCachedGeo(`${key}__hub`, () => {
    const faceX = isDeep ? hw * 0.28 : hw * 0.72;
    const cap = makeBakedCyl(rimR * 0.24, rimR * 0.28, 0.055, 10, faceX, 0, 0, 0, 0, Math.PI * 0.5);
    return cap;
  });

  const brakeDisc = getCachedGeo(`${key}__disc`, () => {
    const discX = isDeep ? -hw * 0.06 : hw * 0.28;
    const discR = rimR * 0.74;
    return makeBakedCyl(discR, discR, 0.024, 14, discX, 0, 0, 0, 0, Math.PI * 0.5);
  });

  const caliper = getCachedGeo(`${key}__caliper`, () => {
    const calX = isDeep ? hw * 0.02 : hw * 0.36;
    const calR = rimR * 0.62;
    const body = makeBakedBox(0.068, rimR * 0.42, rimR * 0.22, calX, calR * 0.32, calR * 0.76, -0.35, 0, 0);
    return body;
  });

  return { tire, rimBarrel, rimLip, spokes, hub, brakeDisc, caliper };
}

// ---------------------------------------------------------------------------
// 7. Curved Solid Panoramic Windshield & Trapezoidal Side Window Panes
// ---------------------------------------------------------------------------

/**
 * Closed thin curved panoramic windshield/rear glass (NOT a flat vertical box!).
 * Centered near origin; tiltAngle > 0 leans top rearward (+Z), curveDepth > 0 bows
 * center forward (-Z) with edges sweeping rearward (+Z).
 * Because it is a closed solid thin shell, FrontSide glass materials stay crisp from
 * both outside and inside (cockpit view) without mutating shared cache materials.
 */
export function createCurvedWindshield(
  key: string,
  widthBottom: number,
  widthTop: number,
  height: number,
  curveDepth: number,
  tiltAngle: number,
  thickness = 0.016
): THREE.BufferGeometry {
  return getCachedGeo(key, () => {
    const uSegs = 10;
    const vSegs = 4;
    const cosT = Math.cos(tiltAngle);
    const sinT = Math.sin(tiltAngle);
    const halfT = thickness * 0.5;

    const evalCenter = (u: number, v: number): [number, number, number] => {
      const su = u * 2 - 1; // -1..1
      const sv = v * 2 - 1; // -1..1
      const halfW = lerp(widthBottom, widthTop, v) * 0.5;
      const x = su * halfW;
      const y0 = sv * height * 0.5;
      const z0 = curveDepth * (su * su - 0.5) + curveDepth * 0.14 * (sv * sv - 0.5);
      const y = y0 * cosT - z0 * sinT;
      const z = y0 * sinT + z0 * cosT;
      return [x, y, z];
    };

    const evalNormal = (u: number, v: number): [number, number, number] => {
      const eps = 0.01;
      const pu0 = evalCenter(Math.max(0, u - eps), v);
      const pu1 = evalCenter(Math.min(1, u + eps), v);
      const pv0 = evalCenter(u, Math.max(0, v - eps));
      const pv1 = evalCenter(u, Math.min(1, v + eps));
      const ux = pu1[0] - pu0[0];
      const uy = pu1[1] - pu0[1];
      const uz = pu1[2] - pu0[2];
      const vx = pv1[0] - pv0[0];
      const vy = pv1[1] - pv0[1];
      const vz = pv1[2] - pv0[2];
      // dv x du points outward (-Z / +Y) when u runs -X -> +X and v runs bottom -> top
      const nx = vy * uz - vz * uy;
      const ny = vz * ux - vx * uz;
      const nz = vx * uy - vy * ux;
      const len = Math.hypot(nx, ny, nz) || 1;
      return [nx / len, ny / len, nz / len];
    };

    return buildClosedThinSheet(
      uSegs,
      vSegs,
      (u, v) => {
        const c = evalCenter(u, v);
        const n = evalNormal(u, v);
        return [c[0] + n[0] * halfT, c[1] + n[1] * halfT, c[2] + n[2] * halfT];
      },
      (u, v) => {
        const c = evalCenter(u, v);
        const n = evalNormal(u, v);
        return [c[0] - n[0] * halfT, c[1] - n[1] * halfT, c[2] - n[2] * halfT];
      },
      true
    );
  });
}

export interface WindowQuadCorners {
  /** Front-bottom corner [x, y, z]. */
  fb: readonly [number, number, number];
  /** Rear-bottom corner [x, y, z]. */
  rb: readonly [number, number, number];
  /** Front-top corner [x, y, z]. */
  ft: readonly [number, number, number];
  /** Rear-top corner [x, y, z]. */
  rt: readonly [number, number, number];
}

/**
 * Closed thin curved trapezoidal side window fitting exact A/B/C-pillar and beltline
 * coordinates. Can be authored directly in a hinged Door_FL/FR group's local space.
 */
export function createCurvedSideWindow(
  key: string,
  corners: WindowQuadCorners,
  side: -1 | 1,
  bulge = 0.016,
  thickness = 0.014
): THREE.BufferGeometry {
  return getCachedGeo(key, () => {
    const { fb, rb, ft, rt } = corners;
    const halfT = thickness * 0.5;
    const uSegs = 4;
    const vSegs = 3;

    const evalPos = (u: number, v: number, offset: number): [number, number, number] => {
      const bx = lerp(fb[0], rb[0], u);
      const by = lerp(fb[1], rb[1], u);
      const bz = lerp(fb[2], rb[2], u);
      const tx = lerp(ft[0], rt[0], u);
      const ty = lerp(ft[1], rt[1], u);
      const tz = lerp(ft[2], rt[2], u);
      const b = Math.sin(v * Math.PI) * bulge * (0.55 + 0.45 * Math.sin(u * Math.PI));
      return [lerp(bx, tx, v) + side * (b + offset), lerp(by, ty, v), lerp(bz, tz, v)];
    };

    return buildClosedThinSheet(
      uSegs,
      vSegs,
      (u, v) => evalPos(u, v, halfT),
      (u, v) => evalPos(u, v, -halfT),
      side > 0
    );
  });
}

// ---------------------------------------------------------------------------
// 8. Sculpted Exterior & Interior Detail Builders
// ---------------------------------------------------------------------------

export interface SculptedMirrorGeos {
  stalk: THREE.BufferGeometry;
  cap: THREE.BufferGeometry;
  lens: THREE.BufferGeometry;
}

/**
 * Aerodynamic stalk + teardrop side-mirror cap + recessed reflective lens.
 * Origin sits at the door-skin mount point and extends outward toward side * X.
 */
export function createSculptedMirror(
  key: string,
  side: -1 | 1,
  scale = 1.0
): SculptedMirrorGeos {
  const stalk = getCachedGeo(`${key}__stalk`, () =>
    makeBakedBox(0.11 * scale, 0.028 * scale, 0.055 * scale, side * 0.052 * scale, 0.02 * scale, 0.008 * scale, 0, -side * 0.14, side * 0.34)
  );
  const cap = getCachedGeo(`${key}__cap`, () => {
    const g = new THREE.SphereGeometry(0.075 * scale, 10, 8);
    g.scale(1.22, 0.68, 1.05);
    g.translate(side * 0.145 * scale, 0.048 * scale, 0.028 * scale);
    g.computeBoundingSphere();
    return g;
  });
  const lens = getCachedGeo(`${key}__lens`, () =>
    makeBakedBox(0.135 * scale, 0.074 * scale, 0.012 * scale, side * 0.145 * scale, 0.048 * scale, 0.098 * scale, 0, -side * 0.08, 0)
  );
  return { stalk, cap, lens };
}

export interface SculptedSpoilerGeos {
  blade: THREE.BufferGeometry;
  endplate: THREE.BufferGeometry;
}

/**
 * Cambered arched airfoil rear wing blade + optional swept endplate geometry.
 * Centered at origin; blade extends across ±width/2 along X, chord along Z.
 */
export function createSculptedSpoiler(
  key: string,
  width: number,
  chord: number,
  curve = 0.04,
  endplates = true
): SculptedSpoilerGeos {
  const blade = getCachedGeo(`${key}__blade`, () => {
    const hc = chord * 0.5;
    const thick = Math.max(0.018, chord * 0.13);
    const shape = new THREE.Shape();
    // Inverted downforce airfoil (flat/slightly convex top, cambered suction bottom)
    shape.moveTo(-hc, 0);
    shape.quadraticCurveTo(-hc * 0.6, thick * 0.55, 0, thick * 0.32);
    shape.quadraticCurveTo(hc * 0.6, thick * 0.18, hc, thick * 0.25);
    shape.lineTo(hc, -thick * 0.08);
    shape.quadraticCurveTo(hc * 0.2, -thick * 0.95, -hc * 0.55, -thick * 0.65);
    shape.quadraticCurveTo(-hc * 0.95, -thick * 0.35, -hc, 0);
    shape.closePath();

    const geo = new THREE.ExtrudeGeometry(shape, {
      depth: width,
      steps: 10,
      bevelEnabled: false,
      curveSegments: 8,
    });
    geo.translate(0, 0, -width * 0.5);
    geo.rotateY(-Math.PI * 0.5);

    if (Math.abs(curve) > 0.001) {
      const pos = geo.getAttribute('position');
      const hw = Math.max(0.05, width * 0.5);
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i);
        const u = x / hw;
        const dip = -curve * (1 - u * u);
        pos.setY(i, pos.getY(i) + dip);
        pos.setZ(i, pos.getZ(i) + Math.abs(curve) * 0.7 * (u * u));
      }
      pos.needsUpdate = true;
    }
    geo.computeVertexNormals();
    geo.computeBoundingSphere();
    return geo;
  });

  const endplate = getCachedGeo(`${key}__ep`, () => {
    if (!endplates) return new THREE.BoxGeometry(0.001, 0.001, 0.001);
    const hc = chord * 0.56;
    const h = Math.max(0.1, chord * 0.62);
    return createProfileExtrude(
      `${key}__ep_raw`,
      [
        [-hc, -h * 0.35],
        { z: hc * 0.95, y: -h * 0.48, cz: 0, cy: -h * 0.52 },
        [hc * 1.05, h * 0.46],
        { z: -hc * 0.85, y: h * 0.36, cz: hc * 0.2, cy: h * 0.52 },
      ],
      0.022,
      0.004,
      0.004,
      1,
      6
    );
  });

  return { blade, endplate };
}

export interface RecessedGrilleGeos {
  surround: THREE.BufferGeometry;
  backing: THREE.BufferGeometry;
  slats: THREE.BufferGeometry;
}

/**
 * Recessed automotive grille with hollow beveled perimeter surround, dark recessed
 * backing, and merged horizontal (or vertical when slats < 0) slats.
 * Centered at origin facing -Z (front of vehicle).
 */
export function createRecessedGrille(
  key: string,
  width: number,
  height: number,
  depth: number,
  slats: number
): RecessedGrilleGeos {
  const hw = width * 0.5;
  const hh = height * 0.5;
  const rim = Math.min(0.036, Math.min(width, height) * 0.14);
  const r = Math.min(0.06, Math.min(width, height) * 0.22);

  const addRoundedRect = (path: THREE.Shape | THREE.Path, w: number, h: number, rad: number) => {
    const rw = w * 0.5;
    const rh = h * 0.5;
    const cr = Math.min(rad, rw * 0.8, rh * 0.8);
    path.moveTo(-rw + cr, -rh);
    path.lineTo(rw - cr, -rh);
    path.quadraticCurveTo(rw, -rh, rw, -rh + cr);
    path.lineTo(rw, rh - cr);
    path.quadraticCurveTo(rw, rh, rw - cr, rh);
    path.lineTo(-rw + cr, rh);
    path.quadraticCurveTo(-rw, rh, -rw, rh - cr);
    path.lineTo(-rw, -rh + cr);
    path.quadraticCurveTo(-rw, -rh, -rw + cr, -rh);
  };

  const surround = getCachedGeo(`${key}__surr`, () => {
    const outer = new THREE.Shape();
    addRoundedRect(outer, width, height, r);
    const hole = new THREE.Path();
    addRoundedRect(hole, Math.max(0.04, width - rim * 2), Math.max(0.04, height - rim * 2), Math.max(0.01, r - rim * 0.5));
    outer.holes.push(hole);

    const g = new THREE.ExtrudeGeometry(outer, {
      depth: Math.max(0.01, depth),
      bevelEnabled: true,
      bevelSize: 0.008,
      bevelThickness: 0.01,
      bevelSegments: 1,
      curveSegments: 6,
    });
    g.translate(0, 0, -depth * 0.5);
    g.computeBoundingSphere();
    return g;
  });

  const backing = getCachedGeo(`${key}__back`, () =>
    makeBakedBox(Math.max(0.04, width - rim * 1.4), Math.max(0.04, height - rim * 1.4), 0.02, 0, 0, depth * 0.36)
  );

  const slatGeo = getCachedGeo(`${key}__slats`, () => {
    const parts: THREE.BufferGeometry[] = [];
    const vertical = slats < 0;
    const count = Math.abs(Math.round(slats));
    if (count === 0) {
      parts.push(makeBakedBox(0.002, 0.002, 0.002));
    } else if (vertical) {
      const innerW = width - rim * 2.2;
      const innerH = height - rim * 1.8;
      for (let i = 0; i < count; i++) {
        const t = (i + 1) / (count + 1);
        const x = lerp(-innerW * 0.5, innerW * 0.5, t);
        parts.push(makeBakedBox(0.016, innerH, depth * 0.65, x, 0, 0.005));
      }
    } else {
      const innerW = width - rim * 1.8;
      const innerH = height - rim * 2.2;
      for (let i = 0; i < count; i++) {
        const t = (i + 1) / (count + 1);
        const y = lerp(-innerH * 0.5, innerH * 0.5, t);
        parts.push(makeBakedBox(innerW, 0.018, depth * 0.65, 0, y, 0.005, 0.14, 0, 0));
      }
      // Subtle center divider for wide grilles
      if (hw > 0.42 && hh > 0.1) {
        parts.push(makeBakedBox(0.02, innerH, depth * 0.45, 0, 0, 0.012));
      }
    }
    return mergeSimpleGeometries(parts, true);
  });

  return { surround, backing, slats: slatGeo };
}

export interface BucketSeatGeos {
  shell: THREE.BufferGeometry;
  bolsters: THREE.BufferGeometry;
  center: THREE.BufferGeometry;
}

/**
 * Sculpted automotive racing/sport bucket seat (origin at seat bottom-center,
 * facing forward -Z). Split into shell, side bolsters, and center cushion for 2-tone trim.
 */
export function createBucketSeat(key: string, scale = 1.0): BucketSeatGeos {
  const s = scale;
  const shell = getCachedGeo(`${key}__shell`, () => {
    const back = createProfileExtrude(
      `${key}__back_raw`,
      [
        [-0.22 * s, 0.02 * s],
        [0.16 * s, 0.0],
        { z: 0.28 * s, y: 0.54 * s, cz: 0.23 * s, cy: 0.26 * s },
        { z: 0.24 * s, y: 0.72 * s, cz: 0.29 * s, cy: 0.65 * s },
        [0.19 * s, 0.72 * s],
        [0.18 * s, 0.52 * s],
        [0.1 * s, 0.09 * s],
        [-0.2 * s, 0.09 * s],
      ],
      0.4 * s,
      0.016 * s,
      0.016 * s,
      1,
      6
    );
    return back;
  });

  const bolsters = getCachedGeo(`${key}__bolst`, () => {
    const parts: THREE.BufferGeometry[] = [];
    for (const side of [-1, 1]) {
      // Thigh bolster (angled slightly up toward front -Z)
      parts.push(
        makeBakedBox(0.08 * s, 0.1 * s, 0.42 * s, side * 0.19 * s, 0.1 * s, -0.02 * s, 0.08, 0, side * -0.18)
      );
      // Rib/shoulder bolster (reclined rearward toward +Z to match seat shell)
      parts.push(
        makeBakedBox(0.085 * s, 0.44 * s, 0.14 * s, side * 0.185 * s, 0.34 * s, 0.17 * s, 0.22, -side * 0.18, side * -0.12)
      );
    }
    return mergeSimpleGeometries(parts, true);
  });

  const center = getCachedGeo(`${key}__center`, () => {
    const parts: THREE.BufferGeometry[] = [
      // Angled thigh cushion (front -Z raised slightly)
      makeBakedBox(0.32 * s, 0.085 * s, 0.4 * s, 0, 0.09 * s, -0.02 * s, 0.08, 0, 0),
      // Reclined center backrest pad (top +Y leans rearward toward +Z)
      makeBakedBox(0.3 * s, 0.42 * s, 0.08 * s, 0, 0.33 * s, 0.17 * s, 0.22, 0, 0),
      // Integrated contoured headrest (tilts slightly forward toward -Z)
      makeBakedBox(0.22 * s, 0.18 * s, 0.085 * s, 0, 0.64 * s, 0.21 * s, -0.08, 0, 0),
    ];
    return mergeSimpleGeometries(parts, true);
  });

  return { shell, bolsters, center };
}

/**
 * Contoured multi-passenger bench seat (origin at bottom-center, facing forward -Z).
 */
export function createBenchSeat(key: string, width: number, depth = 0.46, height = 0.56): THREE.BufferGeometry {
  const hd = depth * 0.5;
  return createProfileExtrude(
    key,
    [
      [-hd, 0],
      [hd, 0],
      { z: hd + 0.06, y: height * 0.92, cz: hd + 0.07, cy: height * 0.45 },
      { z: hd - 0.05, y: height, cz: hd + 0.02, cy: height * 1.02 },
      [hd - 0.09, height * 0.32],
      { z: -hd + 0.04, y: 0.14, cz: 0, cy: 0.12 },
      { z: -hd, y: 0.05, cz: -hd - 0.01, cy: 0.12 },
    ],
    width,
    0.025,
    0.025,
    1,
    6
  );
}

/**
 * Hollow rolled-edge exhaust tip oriented along +Z (origin at attachment end).
 */
export function createExhaustTip(key: string, radius: number, length: number): THREE.BufferGeometry {
  return getCachedGeo(key, () => {
    const innerR = Math.max(0.006, radius * 0.8);
    const pts: THREE.Vector2[] = [
      new THREE.Vector2(0.002, 0),
      new THREE.Vector2(radius * 0.96, 0),
      new THREE.Vector2(radius, length * 0.88),
      new THREE.Vector2(radius * 0.98, length),
      new THREE.Vector2(innerR, length),
      new THREE.Vector2(innerR, length * 0.12),
      new THREE.Vector2(0.002, length * 0.12),
    ];
    const g = new THREE.LatheGeometry(pts, 12);
    // Lathe revolves around +Y; rotateX(+PI/2) maps +Y -> +Z.
    g.rotateX(Math.PI * 0.5);
    g.computeBoundingSphere();
    return g;
  });
}

/**
 * Smooth circular or flat-bottom steering wheel rim lying in the local XY plane.
 */
export function createSteeringWheelRim(
  key: string,
  radius: number,
  flatBottom = false,
  tubeR = 0.016
): THREE.BufferGeometry {
  return getCachedGeo(key, () => {
    const pts: THREE.Vector3[] = [];
    const segs = 18;
    for (let i = 0; i < segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      let x = Math.cos(a) * radius;
      let y = Math.sin(a) * radius;
      if (flatBottom && y < -radius * 0.68) {
        y = -radius * 0.72;
        x *= 0.94;
      }
      pts.push(new THREE.Vector3(x, y, 0));
    }
    const curve = new THREE.CatmullRomCurve3(pts, true, 'centripetal');
    const g = new THREE.TubeGeometry(curve, 20, tubeR, 7, true);
    g.computeBoundingSphere();
    return g;
  });
}

/**
 * Smooth arched/swept bumper beam wrapping around the front (-Z) or rear (+Z) corners.
 * Origin at center of bumper; curveDepth > 0 wraps the ends toward +Z (for front bumper;
 * rotateY(Math.PI) for rear bumper).
 */
export function createCurvedBumper(
  key: string,
  width: number,
  height: number,
  depth: number,
  curveDepth: number
): THREE.BufferGeometry {
  return getCachedGeo(key, () => {
    const hd = depth * 0.5;
    const hh = height * 0.5;
    const shape = new THREE.Shape();
    shape.moveTo(-hd, -hh);
    shape.lineTo(hd, -hh);
    shape.lineTo(hd, hh);
    shape.quadraticCurveTo(-hd * 0.2, hh * 1.04, -hd * 0.85, hh * 0.72);
    shape.quadraticCurveTo(-hd * 1.12, 0, -hd * 0.82, -hh * 0.78);
    shape.closePath();

    const g = new THREE.ExtrudeGeometry(shape, {
      depth: width,
      steps: 10,
      bevelEnabled: true,
      bevelSize: 0.012,
      bevelThickness: 0.016,
      bevelSegments: 1,
      curveSegments: 6,
    });
    g.translate(0, 0, -width * 0.5);
    g.rotateY(-Math.PI * 0.5);

    const pos = g.getAttribute('position');
    const hw = Math.max(0.05, width * 0.5);
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const u = x / hw;
      pos.setZ(i, pos.getZ(i) + curveDepth * Math.pow(Math.abs(u), 2.4));
    }
    pos.needsUpdate = true;
    g.computeVertexNormals();
    g.computeBoundingSphere();
    return g;
  });
}

/**
 * Generates a rounded-corner extruded rectangle centered at origin, useful for
 * sculpted cab-over fronts, modular ambulance boxes, box truck roofs, and aero fairings.
 */
export function createRoundedBox(
  key: string,
  width: number,
  height: number,
  length: number,
  radius: number,
  bevelSegs = 2
): THREE.BufferGeometry {
  return getCachedGeo(key, () => {
    const r = Math.min(radius, width * 0.35, height * 0.35, length * 0.35);
    const hl = length * 0.5 - r;
    const hh = height * 0.5 - r;
    const shape = new THREE.Shape();
    shape.moveTo(-hl, -hh);
    shape.lineTo(hl, -hh);
    shape.lineTo(hl, hh);
    shape.lineTo(-hl, hh);
    shape.closePath();

    const coreW = Math.max(0.01, width - r * 2);
    const g = new THREE.ExtrudeGeometry(shape, {
      depth: coreW,
      bevelEnabled: r > 0.002,
      bevelSize: r,
      bevelThickness: r,
      bevelSegments: bevelSegs,
      curveSegments: 4,
    });
    g.translate(0, 0, -coreW * 0.5);
    g.rotateY(-Math.PI * 0.5);
    g.computeVertexNormals();
    g.computeBoundingSphere();
    return g;
  });
}

// ---------------------------------------------------------------------------
// 9. Sculpted Hood, Roof Cap, Swept Light Housing, Curved Tubes & Detail Tier
// ---------------------------------------------------------------------------

export type VehicleDetailTier = 'base' | 'balanced' | 'high';

let currentDetailTier: VehicleDetailTier = 'balanced';

/**
 * Optional quality knob for segment counts (default 'balanced' tuned for smooth
 * silhouettes even on 2017 Intel HD 6000 while keeping Pro/Max/Ultra crisp).
 */
export function setVehicleDetailTier(tier: VehicleDetailTier): void {
  currentDetailTier = tier;
}

export function getVehicleDetailSegments(): {
  tireSegs: number;
  archSegs: number;
  curveSegs: number;
  tubeSegs: number;
} {
  if (currentDetailTier === 'base') {
    return { tireSegs: 14, archSegs: 10, curveSegs: 6, tubeSegs: 12 };
  }
  if (currentDetailTier === 'high') {
    return { tireSegs: 24, archSegs: 18, curveSegs: 12, tubeSegs: 22 };
  }
  return { tireSegs: 18, archSegs: 14, curveSegs: 9, tubeSegs: 16 };
}

export interface SculptedHoodSpec {
  widthFront: number;
  widthRear: number;
  length: number;
  /** Y offset of front edge (-Z) relative to rear edge (+Z). Usually negative for sloped hood. */
  frontDrop?: number;
  /** Transverse upward arch across hood width. */
  crown?: number;
  /** Optional raised center power-dome height. */
  domeHeight?: number;
  /** Half-width fraction of center dome (0..0.7). */
  domeWidthFrac?: number;
  /** Longitudinal curve bow upward at mid-length. */
  longBow?: number;
  thickness?: number;
}

/**
 * Closed doubly-curved automotive hood panel centered along X and Z, origin at rear-edge height (y=0).
 * Forward edge is at z = -length/2, rear cowl edge at z = +length/2.
 */
export function createSculptedHood(key: string, spec: SculptedHoodSpec): THREE.BufferGeometry {
  return getCachedGeo(key, () => {
    const {
      widthFront,
      widthRear,
      length,
      frontDrop = -0.14,
      crown = 0.04,
      domeHeight = 0,
      domeWidthFrac = 0.42,
      longBow = 0.03,
      thickness = 0.032,
    } = spec;

    const uSegs = 8;
    const vSegs = 6;
    const evalTop = (u: number, v: number): [number, number, number] => {
      const su = u * 2 - 1; // -1..1
      const z = lerp(-length * 0.5, length * 0.5, v);
      const hw = lerp(widthFront, widthRear, v) * 0.5;
      const x = su * hw;
      const slopeY = lerp(frontDrop, 0, v);
      const archY = Math.sin(v * Math.PI) * longBow;
      const crossY = (1 - su * su) * crown;
      let domeY = 0;
      if (domeHeight > 0.001) {
        const edge = clamp(1 - Math.abs(su) / Math.max(0.08, domeWidthFrac), 0, 1);
        const fade = Math.sin(clamp(v * 1.1 - 0.05, 0, 1) * Math.PI);
        domeY = domeHeight * Math.pow(edge, 0.75) * fade;
      }
      return [x, slopeY + archY + crossY + domeY, z];
    };

    return buildClosedThinSheet(
      uSegs,
      vSegs,
      (u, v) => evalTop(u, v),
      (u, v) => {
        const [x, y, z] = evalTop(u, v);
        return [x, y - thickness, z];
      },
      true
    );
  });
}

export interface SculptedRoofSpec {
  widthFront: number;
  widthRear: number;
  length: number;
  crossCrown?: number;
  longCrown?: number;
  /** Y offset of rear edge relative to front edge. Negative slopes rearward (fastback). */
  rearDrop?: number;
  thickness?: number;
}

/**
 * Closed arched automotive roof cap centered at origin.
 */
export function createSculptedRoofCap(key: string, spec: SculptedRoofSpec): THREE.BufferGeometry {
  return getCachedGeo(key, () => {
    const {
      widthFront,
      widthRear,
      length,
      crossCrown = 0.055,
      longCrown = 0.035,
      rearDrop = 0,
      thickness = 0.048,
    } = spec;
    const uSegs = 8;
    const vSegs = 6;
    const evalTop = (u: number, v: number): [number, number, number] => {
      const su = u * 2 - 1;
      const z = lerp(-length * 0.5, length * 0.5, v);
      const hw = lerp(widthFront, widthRear, v) * 0.5;
      const x = su * hw;
      const yCross = (1 - su * su) * crossCrown;
      const yLong = Math.sin(v * Math.PI) * longCrown;
      const ySlope = lerp(0, rearDrop, v);
      return [x, yCross + yLong + ySlope, z];
    };

    return buildClosedThinSheet(
      uSegs,
      vSegs,
      (u, v) => evalTop(u, v),
      (u, v) => {
        const [x, y, z] = evalTop(u, v);
        return [x, y - thickness, z];
      },
      true
    );
  });
}

/**
 * Swept wrap-around headlight/taillight lens housing (positive curveDepth sweeps
 * outer corners rearward for front lights; mirror with rotation.y = Math.PI for rear).
 */
export function createSweptLens(
  key: string,
  width: number,
  height: number,
  depth: number,
  sweepBack = 0.08,
  side: -1 | 1 = 1
): THREE.BufferGeometry {
  return getCachedGeo(key, () => {
    const hw = width * 0.5;
    const hh = height * 0.5;
    const shape = new THREE.Shape();
    const r = Math.min(hw, hh) * 0.45;
    shape.moveTo(-hw + r, -hh);
    shape.lineTo(hw - r, -hh * 0.72);
    shape.quadraticCurveTo(hw, -hh * 0.45, hw, hh * 0.25);
    shape.quadraticCurveTo(hw * 0.92, hh, hw * 0.55, hh);
    shape.lineTo(-hw + r, hh * 0.85);
    shape.quadraticCurveTo(-hw, hh * 0.72, -hw, -hh * 0.15);
    shape.quadraticCurveTo(-hw, -hh, -hw + r, -hh);
    shape.closePath();

    const g = new THREE.ExtrudeGeometry(shape, {
      depth: Math.max(0.015, depth),
      bevelEnabled: true,
      bevelSize: Math.min(0.01, hh * 0.18),
      bevelThickness: Math.min(0.014, depth * 0.35),
      bevelSegments: 1,
      curveSegments: 6,
    });
    g.translate(0, 0, -depth * 0.5);

    const pos = g.getAttribute('position');
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      // Tapered outer edge sits at x = +hw before mirroring, so sweep both sides identically then flip X for side = -1.
      const u = clamp((x + hw) / Math.max(0.02, width), 0, 1);
      pos.setZ(i, pos.getZ(i) + sweepBack * u * u);
    }
    if (side < 0) {
      // Mirror shape X smoothly while keeping outward winding by scaling? No, shift directly + flip triangles.
      for (let i = 0; i < pos.count; i++) {
        pos.setX(i, -pos.getX(i));
      }
      const idx = g.getIndex();
      if (idx) {
        for (let i = 0; i < idx.count; i += 3) {
          const tmp = idx.getX(i + 1);
          idx.setX(i + 1, idx.getX(i + 2));
          idx.setX(i + 2, tmp);
        }
        idx.needsUpdate = true;
      } else {
        for (let i = 0; i < pos.count; i += 3) {
          const x1 = pos.getX(i + 1), y1 = pos.getY(i + 1), z1 = pos.getZ(i + 1);
          pos.setXYZ(i + 1, pos.getX(i + 2), pos.getY(i + 2), pos.getZ(i + 2));
          pos.setXYZ(i + 2, x1, y1, z1);
        }
      }
    }
    pos.needsUpdate = true;
    g.computeVertexNormals();
    g.computeBoundingSphere();
    return g;
  });
}

/**
 * Smooth Catmull-Rom tubular member (roll cages, bull bars, exhaust stacks, grab rails, handlebars).
 */
export function createCurvedTube(
  key: string,
  points: readonly (readonly [number, number, number])[],
  radius: number,
  tubularSegs = 16,
  radialSegs = 7,
  closed = false
): THREE.BufferGeometry {
  return getCachedGeo(key, () => {
    const vecs = points.map(([x, y, z]) => new THREE.Vector3(x, y, z));
    const curve = new THREE.CatmullRomCurve3(vecs, closed, 'centripetal');
    const g = new THREE.TubeGeometry(curve, tubularSegs, radius, radialSegs, closed);
    g.computeBoundingSphere();
    return g;
  });
}
