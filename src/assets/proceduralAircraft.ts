import * as THREE from 'three';
import {
  addPart,
  buildTurbofanPod,
  createBubbleCanopy,
  createExtrudedProfile,
  createLatheTubeZ,
  createLoftedFuselage,
  createMfdFlightDeck,
  createSweptAirfoilWing,
  getCachedGeometry,
  getCabinWindowMaterial,
  mirrorWingSections,
  tagDetachable,
  tagWindow,
  type CanopyStation,
  type FuselageStation,
  type WingSection,
} from './aircraftGeometry';
import type { SharedAssetCache } from './materialCache';
import {
  createEmptyPivots,
  type AircraftId,
  type AssetPivots,
  type LoadedVehicleAsset,
} from './types';

export const AIRCRAFT_IDS: readonly AircraftId[] = [
  'stealth_fighter',
  'vtol_jumpjet',
  'carrier_fighter',
  'airliner',
  'business_jet',
  'stunt_plane',
  'cargo_turboprop',
  'attack_heli',
];

// ---------------------------------------------------------------------------
// Shared Aircraft Helpers (all raw coordinates: Forward +Z, Port +X, Up +Y)
// ---------------------------------------------------------------------------

/** Adds a symmetric pair of mirrored airfoil surfaces and tags both detachable. */
function addMirroredAirfoil(
  parent: THREE.Object3D,
  keyBase: string,
  portSections: readonly WingSection[],
  mat: THREE.Material,
  airfoilSegs = 10,
  detachable = true
): [THREE.Mesh, THREE.Mesh] {
  const portGeo = createSweptAirfoilWing(`${keyBase}_L`, portSections, airfoilSegs);
  const stbdGeo = createSweptAirfoilWing(`${keyBase}_R`, mirrorWingSections(portSections), airfoilSegs);
  const portMesh = addPart(parent, portGeo, mat);
  const stbdMesh = addPart(parent, stbdGeo, mat);
  if (detachable) {
    tagDetachable(portMesh);
    tagDetachable(stbdMesh);
  }
  return [portMesh, stbdMesh];
}

/** Creates a curved fuselage-hugging strip for airliner passenger windows & cheatlines. */
function createCurvedSideStrip(
  key: string,
  side: 1 | -1,
  zAft: number,
  zFwd: number,
  yCenter: number,
  rx: number,
  ry: number,
  angleBot: number,
  angleTop: number,
  arcSegs = 4
): THREE.BufferGeometry {
  return getCachedGeometry(key, () => {
    const positions: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];
    const zSegs = 2;
    const stride = arcSegs + 1;

    for (let iz = 0; iz <= zSegs; iz++) {
      const u = iz / zSegs;
      const z = zAft + (zFwd - zAft) * u;
      for (let ia = 0; ia <= arcSegs; ia++) {
        const v = ia / arcSegs;
        const a = angleBot + (angleTop - angleBot) * v;
        const x = side * Math.cos(a) * rx;
        const y = yCenter + Math.sin(a) * ry;
        positions.push(x, y, z);
        // Flip U on starboard so windows stay ordered consistently
        uvs.push(side > 0 ? u : 1 - u, v);
      }
    }

    for (let iz = 0; iz < zSegs; iz++) {
      const r0 = iz * stride;
      const r1 = (iz + 1) * stride;
      for (let ia = 0; ia < arcSegs; ia++) {
        const a = r0 + ia;
        const b = r0 + ia + 1;
        const c = r1 + ia + 1;
        const d = r1 + ia;
        if (side > 0) {
          indices.push(a, b, c, a, c, d);
        } else {
          indices.push(a, c, b, a, d, c);
        }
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

/** Builds a curved tubular arch/bow for canopy frames using TubeGeometry. */
function createCanopyBow(
  key: string,
  zBottom: number,
  zTop: number,
  yBase: number,
  rx: number,
  ry: number,
  tubeR: number,
  segs = 10
): THREE.BufferGeometry {
  return getCachedGeometry(key, () => {
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i <= segs; i++) {
      const t = i / segs;
      const a = t * Math.PI;
      const sn = Math.sin(a);
      pts.push(
        new THREE.Vector3(Math.cos(a) * rx, yBase + sn * ry, zBottom + (zTop - zBottom) * sn)
      );
    }
    const curve = new THREE.CatmullRomCurve3(pts);
    return new THREE.TubeGeometry(curve, segs, tubeR, 6, false);
  });
}

/** Adds port (+X, red) and starboard (-X, green) wingtip nav lights + optional tail strobe. */
function addWingtipNavLights(
  parent: THREE.Object3D,
  cache: SharedAssetCache,
  xOffset: number,
  y: number,
  z: number,
  radius = 0.11,
  tailStrobePos?: [number, number, number]
): void {
  const geo = cache.getSphereGeo(radius, 8, 6);
  const redMat = cache.getEmissive(0xff2222, 2.2);
  const greenMat = cache.getEmissive(0x22ff44, 2.2);

  const port = addPart(parent, geo, redMat, [xOffset, y, z], undefined, undefined, false, false);
  port.name = 'NavLight_L';

  const stbd = addPart(parent, geo, greenMat, [-xOffset, y, z], undefined, undefined, false, false);
  stbd.name = 'NavLight_R';

  if (tailStrobePos) {
    const strobe = addPart(
      parent,
      cache.getSphereGeo(radius * 0.85, 8, 6),
      cache.getEmissive(0xffffff, 2.0),
      tailStrobePos,
      undefined,
      undefined,
      false,
      false
    );
    strobe.name = 'NavLight_Tail';
  }
}

interface GearOpts {
  name: string;
  x: number;
  z: number;
  topY: number;
  wheelRadius: number;
  wheelWidth: number;
  config?: 'single' | 'dual' | 'bogie4';
  wheelPantMat?: THREE.Material;
  strutColor?: number;
  /** Optional lateral cant for slanted Cessna main gear leg (top offset toward centerline). */
  topOffsetX?: number;
  addLandingLight?: boolean;
  pivots?: AssetPivots;
  lightName?: string;
}

/**
 * Builds a retractable/named landing gear assembly anchored at (x + topOffsetX, topY, z)
 * so its tire bottom rests strictly at y = 0 in raw model space.
 * Child meshes intentionally omit gear/strut/skid/wheel from their names so
 * VehicleManager.collectLandingGear retracts only the single parent pivot cleanly.
 */
function addLandingGear(
  parent: THREE.Object3D,
  cache: SharedAssetCache,
  opts: GearOpts
): THREE.Group {
  const {
    name,
    x,
    z,
    topY,
    wheelRadius,
    wheelWidth,
    config = 'single',
    wheelPantMat,
    strutColor = 0xc8ced6,
    topOffsetX = 0,
  } = opts;

  const pivot = new THREE.Group();
  pivot.name = name;
  pivot.position.set(x + topOffsetX, topY, z);

  const strutMat = cache.getMetal(strutColor, 0.3, 0.78);
  const chromeMat = cache.getMetal(0xe2e7ec, 0.12, 0.96);
  const rubberMat = cache.getRubber();
  const rimMat = cache.getMetal(0xd4dae2, 0.25, 0.82);

  const localWheelX = -topOffsetX;
  const localAxleY = -(topY - wheelRadius);
  const legH = Math.max(0.18, topY - wheelRadius);

  if (Math.abs(topOffsetX) > 0.04) {
    // Cantilevered spring-steel angled leg (e.g., Cessna 172)
    const diagLen = Math.hypot(localWheelX, legH);
    const angle = Math.atan2(localWheelX, legH);
    addPart(
      pivot,
      cache.getBoxGeo(Math.max(0.05, wheelWidth * 0.34), diagLen, Math.max(0.08, wheelWidth * 0.62)),
      strutMat,
      [localWheelX * 0.5, -legH * 0.5, 0],
      [0, 0, angle]
    );
  } else {
    // Upper oleo barrel + chrome shock piston + angled drag brace
    const rBarrel = Math.max(0.04, wheelWidth * (config === 'bogie4' ? 0.36 : 0.28));
    const upperH = legH * 0.66;
    const lowerH = legH * 0.42;
    addPart(pivot, cache.getCylinderGeo(rBarrel, rBarrel * 0.92, upperH, 10), strutMat, [0, -upperH * 0.5, 0]);
    addPart(pivot, cache.getCylinderGeo(rBarrel * 0.68, rBarrel * 0.68, lowerH, 10), chromeMat, [0, -legH + lowerH * 0.45, 0]);
    // Diagonal drag brace strut
    const braceLen = Math.min(legH * 0.82, wheelRadius * 2.1);
    addPart(
      pivot,
      cache.getCylinderGeo(rBarrel * 0.34, rBarrel * 0.34, braceLen, 6),
      strutMat,
      [0, -legH * 0.36, -braceLen * 0.34],
      [-0.68, 0, 0],
      undefined,
      false
    );
    // Torque-link scissor
    addPart(
      pivot,
      cache.getBoxGeo(rBarrel * 0.45, rBarrel * 1.4, rBarrel * 0.9),
      strutMat,
      [0, -legH * 0.68, -rBarrel * 1.05],
      [0.32, 0, 0],
      undefined,
      false
    );
  }

  const tireGeo = cache.getCylinderGeo(wheelRadius, wheelRadius, wheelWidth, 14);
  const rimGeo = cache.getCylinderGeo(wheelRadius * 0.52, wheelRadius * 0.52, wheelWidth * 1.05, 10);

  const placeTire = (dx: number, dz: number): void => {
    addPart(pivot, tireGeo, rubberMat, [localWheelX + dx, localAxleY, dz], [0, 0, Math.PI / 2]);
    addPart(pivot, rimGeo, rimMat, [localWheelX + dx, localAxleY, dz], [0, 0, Math.PI / 2], undefined, false);
  };

  if (config === 'bogie4') {
    const spreadX = wheelWidth * 0.82;
    const spreadZ = wheelRadius * 1.18;
    // Longitudinal bogie truck beam + twin axles
    addPart(pivot, cache.getBoxGeo(wheelWidth * 0.55, wheelRadius * 0.34, spreadZ * 2.15), strutMat, [localWheelX, localAxleY, 0]);
    for (const dz of [-spreadZ, spreadZ]) {
      addPart(pivot, cache.getCylinderGeo(wheelRadius * 0.2, wheelRadius * 0.2, spreadX * 2.1, 8), strutMat, [localWheelX, localAxleY, dz], [0, 0, Math.PI / 2], undefined, false);
      placeTire(-spreadX, dz);
      placeTire(spreadX, dz);
    }
  } else if (config === 'dual') {
    const spreadX = wheelWidth * 0.74;
    addPart(pivot, cache.getCylinderGeo(wheelRadius * 0.22, wheelRadius * 0.22, spreadX * 2.0, 8), strutMat, [localWheelX, localAxleY, 0], [0, 0, Math.PI / 2], undefined, false);
    placeTire(-spreadX, 0);
    placeTire(spreadX, 0);
  } else {
    placeTire(0, 0);
  }

  if (wheelPantMat && config === 'single') {
    // Streamlined teardrop wheel fairing leaving bottom of tire exposed at y = 0
    addPart(
      pivot,
      cache.getSphereGeo(wheelRadius * 1.04, 12, 10),
      wheelPantMat,
      [localWheelX, localAxleY + wheelRadius * 0.28, -wheelRadius * 0.14],
      undefined,
      [0.62, 0.74, 2.25]
    );
  }

  if (opts.addLandingLight && opts.pivots) {
    const lamp = addPart(
      pivot,
      cache.getSphereGeo(Math.max(0.08, wheelRadius * 0.34), 8, 6),
      cache.getEmissive(0xfff6dc, 2.2),
      [0, -legH * 0.45, Math.max(0.14, wheelWidth * 0.65)],
      undefined,
      undefined,
      false,
      false
    );
    lamp.name = opts.lightName ?? 'Headlight_L';
    opts.pivots.headlights.push(lamp);
  }

  parent.add(pivot);
  return pivot;
}

/**
 * Builds a jet afterburner pivot conforming strictly to aircraftPhysics.ts:
 *   children[0] = metallic NozzleShroud group (kept visible & unscaled)
 *   children[1] = outer flame mesh (MeshBasicMaterial)
 *   children[2] = inner plasma core mesh (MeshBasicMaterial)
 * Circular flames are rotated PI/2 around X so aircraftPhysics scales (w, len, w).
 * Rectangular flames keep rotation.x = 0 so aircraftPhysics scales (w, w, len).
 */
function addAfterburner(
  parent: THREE.Object3D,
  cache: SharedAssetCache,
  pivots: AssetPivots,
  name: string,
  pos: [number, number, number],
  radius: number,
  length: number,
  rectangular = false,
  serrated = false,
  coolLiftColor = false
): THREE.Group {
  const group = new THREE.Group();
  group.name = name;
  group.position.set(pos[0], pos[1], pos[2]);

  const nozzleMat = cache.getMetal(0x2a2f36, 0.32, 0.88);
  const darkThroatMat = cache.getMetal(0x101317, 0.78, 0.4);
  const petalMat = cache.getMetal(0x3f454e, 0.28, 0.9);
  const flameOuterMat = cache.getEmissive(coolLiftColor ? 0x3da8ff : 0xff6b1a, coolLiftColor ? 1.55 : 2.1);
  const flameCoreMat = cache.getEmissive(coolLiftColor ? 0xb5e6ff : 0x86d4ff, coolLiftColor ? 1.85 : 2.5);

  // children[0]: unscaled metallic nozzle shroud
  const shroud = new THREE.Group();
  shroud.name = 'NozzleShroud';

  if (rectangular) {
    // F-22 2D thrust-vectoring serrated box nozzle with upper/lower paddles & wedge cheeks
    const w = radius * 2.15;
    const h = radius * 1.18;
    const d = length * 0.56;
    addPart(shroud, cache.getBoxGeo(w, h, d * 0.72), nozzleMat, [0, 0, d * 0.14]);
    addPart(shroud, cache.getBoxGeo(w * 0.82, h * 0.64, d * 0.18), darkThroatMat, [0, 0, -d * 0.22], undefined, undefined, false);
    // Upper & lower angled vectoring flaps
    addPart(shroud, cache.getBoxGeo(w * 0.9, h * 0.16, d * 0.58), petalMat, [0, h * 0.38, -d * 0.24], [0.16, 0, 0]);
    addPart(shroud, cache.getBoxGeo(w * 0.9, h * 0.16, d * 0.58), petalMat, [0, -h * 0.38, -d * 0.24], [-0.16, 0, 0]);
    // Tapered stealth side boom fairings
    for (const s of [1, -1]) {
      addPart(shroud, cache.getBoxGeo(w * 0.14, h * 0.76, d * 0.62), nozzleMat, [s * w * 0.48, 0, -d * 0.2], [0, s * -0.14, 0]);
    }
    group.add(shroud);

    // Tapered rectangular diamond plume (rotation.x = 0 -> scales along Z)
    const outerGeo = createLoftedFuselage(
      `ab_rect_out_${radius.toFixed(2)}_${length.toFixed(2)}`,
      [
        { z: -length * 0.48, yCenter: 0, rx: radius * 0.12, ryTop: radius * 0.06, ryBot: radius * 0.06, squareness: 0.5 },
        { z: 0, yCenter: 0, rx: radius * 0.58, ryTop: radius * 0.28, ryBot: radius * 0.28, squareness: 0.75 },
        { z: length * 0.42, yCenter: 0, rx: radius * 0.78, ryTop: radius * 0.34, ryBot: radius * 0.34, squareness: 0.85 },
      ],
      10
    );
    const coreGeo = createLoftedFuselage(
      `ab_rect_core_${radius.toFixed(2)}_${length.toFixed(2)}`,
      [
        { z: -length * 0.32, yCenter: 0, rx: radius * 0.08, ryTop: radius * 0.04, ryBot: radius * 0.04, squareness: 0.5 },
        { z: length * 0.26, yCenter: 0, rx: radius * 0.44, ryTop: radius * 0.2, ryBot: radius * 0.2, squareness: 0.8 },
      ],
      8
    );
    addPart(group, outerGeo, flameOuterMat, [0, 0, -length * 0.56], undefined, undefined, false, false);
    addPart(group, coreGeo, flameCoreMat, [0, 0, -length * 0.42], undefined, undefined, false, false);
  } else {
    // Convergent-divergent circular turkey-feather / serrated nozzle
    const d = length * 0.52;
    const nozzleGeo = createLatheTubeZ(
      `ab_noz_${radius.toFixed(2)}_${d.toFixed(2)}`,
      [
        [radius * 0.74, -d * 0.5],
        [radius * 0.86, -d * 0.48],
        [radius * 1.02, 0],
        [radius * 0.98, d * 0.5],
        [radius * 0.72, d * 0.46],
        [radius * 0.7, -d * 0.42],
      ],
      16
    );
    addPart(shroud, nozzleGeo, nozzleMat);
    addPart(shroud, cache.getCylinderGeo(radius * 0.68, radius * 0.68, 0.08, 12), darkThroatMat, [0, 0, -d * 0.12], [Math.PI / 2, 0, 0], undefined, false);

    if (serrated) {
      const petals = 10;
      const pGeo = cache.getCylinderGeo(0.015, radius * 0.18, d * 0.42, 3);
      for (let i = 0; i < petals; i++) {
        const a = (i / petals) * Math.PI * 2;
        addPart(
          shroud,
          pGeo,
          petalMat,
          [Math.cos(a) * radius * 0.84, Math.sin(a) * radius * 0.84, -d * 0.56],
          [-Math.PI / 2, 0, a - Math.PI / 2],
          undefined,
          false
        );
      }
    }
    group.add(shroud);

    // Tapered flames rotated PI/2 around X (rTop at +Z nozzle exit, rBot at -Z aft tip)
    addPart(
      group,
      cache.getCylinderGeo(radius * 0.66, radius * 0.09, length * 0.92, 12),
      flameOuterMat,
      [0, 0, -length * 0.58],
      [Math.PI / 2, 0, 0],
      undefined,
      false,
      false
    );
    addPart(
      group,
      cache.getCylinderGeo(radius * 0.4, radius * 0.05, length * 0.6, 10),
      flameCoreMat,
      [0, 0, -length * 0.42],
      [Math.PI / 2, 0, 0],
      undefined,
      false,
      false
    );
  }

  parent.add(group);
  pivots.afterburners.push(group);
  return group;
}

/** Builds a realistic multi-blade propeller with spinner cone spinning around local Z. */
function addPropellerPivot(
  parent: THREE.Object3D,
  cache: SharedAssetCache,
  pivots: AssetPivots,
  name: string,
  pos: [number, number, number],
  bladeRadius: number,
  bladeCount: number,
  spinnerMat: THREE.Material
): THREE.Group {
  const pivot = new THREE.Group();
  pivot.name = name;
  pivot.position.set(pos[0], pos[1], pos[2]);

  const bladeMat = cache.getMetal(0x262b32, 0.28, 0.86);
  const tipMat = cache.getEmissive(0xf4c430, 1.0);
  const stripeMat = cache.getEmissive(0xe63946, 0.95);

  const spinnerGeo = createLatheTubeZ(
    `prop_spin_${bladeRadius.toFixed(2)}`,
    [
      [bladeRadius * 0.16, -bladeRadius * 0.04],
      [bladeRadius * 0.155, bladeRadius * 0.08],
      [bladeRadius * 0.11, bladeRadius * 0.22],
      [bladeRadius * 0.045, bladeRadius * 0.34],
      [0.006, bladeRadius * 0.4],
    ],
    14
  );
  addPart(pivot, spinnerGeo, spinnerMat);

  const bladeGeo = cache.getBoxGeo(bladeRadius * 0.115, bladeRadius * 0.9, 0.024);
  const tipGeo = cache.getBoxGeo(bladeRadius * 0.118, bladeRadius * 0.1, 0.028);
  const stripeGeo = cache.getBoxGeo(bladeRadius * 0.118, bladeRadius * 0.04, 0.028);

  for (let i = 0; i < bladeCount; i++) {
    const holder = new THREE.Group();
    holder.rotation.z = (i / bladeCount) * Math.PI * 2;
    addPart(holder, bladeGeo, bladeMat, [0, bladeRadius * 0.5, 0], [0, 0.24, 0]);
    addPart(holder, stripeGeo, stripeMat, [0, bladeRadius * 0.84, 0], [0, 0.24, 0], undefined, false);
    addPart(holder, tipGeo, tipMat, [0, bladeRadius * 0.92, 0], [0, 0.24, 0], undefined, false);
    pivot.add(holder);
  }

  parent.add(pivot);
  pivots.propellers.push(pivot);
  return pivot;
}

/** Builds an underwing/wingtip AIM-9 / AIM-120 style missile. */
function addMissile(
  parent: THREE.Object3D,
  cache: SharedAssetCache,
  pos: [number, number, number],
  length: number,
  radius: number,
  bodyMat: THREE.Material,
  darkMat: THREE.Material,
  bandColor = 0x3b82f6
): void {
  const m = new THREE.Group();
  m.position.set(pos[0], pos[1], pos[2]);
  addPart(m, cache.getCylinderGeo(radius, radius, length * 0.84, 8), bodyMat, [0, 0, 0], [Math.PI / 2, 0, 0]);
  addPart(m, cache.getCylinderGeo(0.01, radius, length * 0.2, 8), darkMat, [0, 0, length * 0.5], [Math.PI / 2, 0, 0]);
  addPart(m, cache.getCylinderGeo(radius * 1.04, radius * 1.04, length * 0.05, 8), cache.getPaint(bandColor, 0.4, 0.2), [0, 0, length * 0.22], [Math.PI / 2, 0, 0], undefined, false);
  // Cruciform tail & forward canard fins
  for (let i = 0; i < 2; i++) {
    const rotZ = (i * Math.PI) / 2 + Math.PI / 4;
    addPart(m, cache.getBoxGeo(radius * 4.4, 0.016, length * 0.14), darkMat, [0, 0, -length * 0.34], [0, 0, rotZ], undefined, false);
    addPart(m, cache.getBoxGeo(radius * 3.0, 0.014, length * 0.1), darkMat, [0, 0, length * 0.28], [0, 0, rotZ], undefined, false);
  }
  parent.add(m);
}

// ---------------------------------------------------------------------------
// 1. Stealth Fighter -> F-22 Raptor
// ---------------------------------------------------------------------------

function buildStealthFighter(
  root: THREE.Group,
  cache: SharedAssetCache,
  pivots: AssetPivots,
  paintHex: number
): void {
  const baseMat = cache.getPaint(paintHex, 0.38, 0.32); // Metallic Raptor sheen
  const patchMat = cache.getPaint(0x697482, 0.34, 0.38); // Lighter two-tone stealth camouflage
  const edgeMat = cache.getPaint(0x88929e, 0.42, 0.22); // Pale RAM edge tape
  const darkMat = cache.getMetal(0x1f242b, 0.52, 0.72);
  const goldGlass = cache.getGlass(0x8c7022, 0.38); // Translucent gold-tinted ITO canopy

  const y = 1.65;

  // Sculpted chined stealth fuselage (depressed flat cockpit deck z = 1.2..4.5)
  const fuseStations: FuselageStation[] = [
    { z: -5.3, yCenter: y - 0.04, rx: 1.48, ryTop: 0.44, ryBot: 0.36, chineSharpness: 0.55, flatBottom: 0.85, squareness: 0.35 },
    { z: -3.2, yCenter: y - 0.02, rx: 1.62, ryTop: 0.62, ryBot: 0.42, chineSharpness: 0.65, flatBottom: 0.9, squareness: 0.28 },
    { z: -0.4, yCenter: y, rx: 1.56, ryTop: 0.7, ryBot: 0.46, chineSharpness: 0.72, flatBottom: 0.92, squareness: 0.22 },
    { z: 0.95, yCenter: y + 0.02, rx: 1.38, ryTop: 0.62, ryBot: 0.45, chineSharpness: 0.75, flatBottom: 0.9 },
    { z: 1.35, yCenter: y - 0.02, rx: 1.24, ryTop: 0.38, ryBot: 0.44, chineSharpness: 0.78, flatBottom: 0.88, flatTop: 0.92 },
    { z: 3.1, yCenter: y - 0.04, rx: 1.06, ryTop: 0.35, ryBot: 0.42, chineSharpness: 0.82, flatBottom: 0.82, flatTop: 0.92 },
    { z: 4.65, yCenter: y - 0.05, rx: 0.84, ryTop: 0.38, ryBot: 0.38, chineSharpness: 0.85, flatBottom: 0.72, flatTop: 0.5 },
    { z: 6.4, yCenter: y - 0.08, rx: 0.56, ryTop: 0.3, ryBot: 0.28, chineSharpness: 0.88, flatBottom: 0.55 },
    { z: 8.1, yCenter: y - 0.11, rx: 0.24, ryTop: 0.14, ryBot: 0.13, chineSharpness: 0.9 },
    { z: 9.05, yCenter: y - 0.13, rx: 0.02, ryTop: 0.015, ryBot: 0.015, chineSharpness: 0.5 },
  ];
  addPart(root, createLoftedFuselage('f22_fuse', fuseStations, 22), baseMat);

  // Two-tone stealth spine blending aft of canopy
  const spineStations: FuselageStation[] = [
    { z: -4.9, yCenter: y + 0.4, rx: 0.92, ryTop: 0.2, ryBot: 0.08, squareness: 0.45 },
    { z: -1.8, yCenter: y + 0.52, rx: 0.88, ryTop: 0.3, ryBot: 0.1, squareness: 0.38 },
    { z: 0.75, yCenter: y + 0.52, rx: 0.66, ryTop: 0.34, ryBot: 0.1, squareness: 0.25 },
    { z: 1.38, yCenter: y + 0.34, rx: 0.56, ryTop: 0.14, ryBot: 0.06 },
  ];
  addPart(root, createLoftedFuselage('f22_spine', spineStations, 16), patchMat);

  // Twin DSI caret/parallelogram stealth side intakes
  const intakeGeo = createLoftedFuselage(
    'f22_intake',
    [
      { z: -1.2, yCenter: 0, rx: 0.54, ryTop: 0.36, ryBot: 0.3, squareness: 0.65, flatBottom: 0.9 },
      { z: 1.6, yCenter: 0, rx: 0.48, ryTop: 0.34, ryBot: 0.28, squareness: 0.72, flatBottom: 0.9 },
      { z: 3.35, yCenter: 0.02, rx: 0.38, ryTop: 0.3, ryBot: 0.22, squareness: 0.82 },
    ],
    14
  );
  for (const s of [1, -1]) {
    const grp = new THREE.Group();
    grp.position.set(s * 1.24, y - 0.08, 0);
    grp.rotation.z = s * -0.24; // Iconic canted parallelogram caret edge
    addPart(grp, intakeGeo, baseMat);
    // Dark intake throat + diverterless compression bump
    addPart(grp, cache.getBoxGeo(0.56, 0.42, 0.12), darkMat, [0, 0.02, 3.36], [0.22, s * -0.28, 0], undefined, false);
    addPart(grp, cache.getBoxGeo(0.68, 0.06, 0.48), edgeMat, [0, 0.32, 3.44], [0.18, s * -0.26, 0], undefined, false);
    root.add(grp);
  }

  // Diamond-clipped trapezoidal delta main wings (NACA thin supersonic airfoil)
  const wingPort: WingSection[] = [
    { x: 1.25, y: y - 0.02, z: 1.55, chord: 4.95, thickness: 0.24, camber: 0.02 },
    { x: 3.25, y: y - 0.05, z: -0.08, chord: 3.72, thickness: 0.17, camber: 0.015 },
    { x: 5.55, y: y - 0.1, z: -1.92, chord: 2.08, thickness: 0.1, camber: 0.01 },
    { x: 6.32, y: y - 0.12, z: -2.58, chord: 1.05, thickness: 0.06, camber: 0.0 },
  ];
  addMirroredAirfoil(root, 'f22_wing', wingPort, baseMat, 10, true);

  // Subtle two-tone Raptor camouflage diamond patches (slightly proud of wing airfoil)
  const patchPort: WingSection[] = [
    { x: 2.05, y: y - 0.03, z: 0.35, chord: 2.35, thickness: 0.23 },
    { x: 4.35, y: y - 0.075, z: -1.35, chord: 1.55, thickness: 0.16 },
  ];
  addMirroredAirfoil(root, 'f22_wpatch', patchPort, patchMat, 6, false);

  // All-moving trapezoidal horizontal stabilators (with iconic rear notch)
  const stabPort: WingSection[] = [
    { x: 1.18, y: y - 0.05, z: -3.55, chord: 2.45, thickness: 0.13 },
    { x: 2.85, y: y - 0.07, z: -4.95, chord: 1.48, thickness: 0.08 },
    { x: 3.75, y: y - 0.08, z: -5.68, chord: 0.72, thickness: 0.05 },
  ];
  addMirroredAirfoil(root, 'f22_stab', stabPort, patchMat, 8, true);

  // Twin outward-canted vertical tails (~28 deg cant)
  const tailPort: WingSection[] = [
    { x: 1.12, y: y + 0.32, z: -2.55, chord: 2.95, thickness: 0.15 },
    { x: 1.82, y: y + 1.58, z: -3.82, chord: 1.92, thickness: 0.1 },
    { x: 2.32, y: y + 2.46, z: -4.68, chord: 1.05, thickness: 0.06 },
  ];
  addMirroredAirfoil(root, 'f22_vtail', tailPort, baseMat, 8, true);

  // Illuminated MFD flight deck + HUD + ACES II ejection seat
  createMfdFlightDeck(root, cache, {
    center: [0, y + 0.28, 2.75],
    scale: 0.88,
    layout: 'single',
    hasHud: true,
    controlType: 'sidestick',
    mfdCount: 3,
    mfdPalette: 'military',
    ejectionSeats: true,
  });

  // Flush gold-tinted frameless teardrop bubble canopy
  const canopyStations: CanopyStation[] = [
    { z: 1.05, yBase: y + 0.42, rx: 0.04, ry: 0.02 },
    { z: 1.55, yBase: y + 0.34, rx: 0.48, ry: 0.46 },
    { z: 2.45, yBase: y + 0.3, rx: 0.62, ry: 0.78 },
    { z: 3.35, yBase: y + 0.3, rx: 0.6, ry: 0.72 },
    { z: 4.15, yBase: y + 0.3, rx: 0.42, ry: 0.42 },
    { z: 4.78, yBase: y + 0.32, rx: 0.03, ry: 0.02 },
  ];
  const canopy = addPart(root, createBubbleCanopy('f22_canopy', canopyStations, 16), goldGlass);
  tagWindow(canopy, 'Window_Canopy');
  // Sleek dark canopy sill rails
  for (const s of [1, -1]) {
    addPart(root, cache.getBoxGeo(0.06, 0.06, 3.2), darkMat, [s * 0.56, y + 0.33, 2.9], [0, s * -0.04, 0], undefined, false);
  }

  // Twin rectangular 2D thrust-vectoring serrated afterburners
  addAfterburner(root, cache, pivots, 'Afterburner_L', [0.7, y - 0.04, -5.45], 0.42, 1.55, true, true);
  addAfterburner(root, cache, pivots, 'Afterburner_R', [-0.7, y - 0.04, -5.45], 0.42, 1.55, true, true);

  // Tricycle landing gear resting strictly at y = 0 (within AIRCRAFT_GEAR_BOUNDS)
  addLandingGear(root, cache, { name: 'LandingGear_Nose', x: 0, z: 4.45, topY: 1.24, wheelRadius: 0.34, wheelWidth: 0.24, addLandingLight: true, pivots, lightName: 'Headlight_L' });
  addLandingGear(root, cache, { name: 'LandingGear_L', x: 1.75, z: -1.45, topY: 1.26, wheelRadius: 0.42, wheelWidth: 0.3 });
  addLandingGear(root, cache, { name: 'LandingGear_R', x: -1.75, z: -1.45, topY: 1.26, wheelRadius: 0.42, wheelWidth: 0.3 });

  addWingtipNavLights(root, cache, 6.32, y - 0.12, -2.75, 0.11, [0, y + 0.5, -5.2]);
}

// ---------------------------------------------------------------------------
// 2. VTOL Jump Jet -> F-35B Lightning II
// ---------------------------------------------------------------------------

function buildVtolJumpjet(
  root: THREE.Group,
  cache: SharedAssetCache,
  pivots: AssetPivots,
  paintHex: number
): void {
  const bodyMat = cache.getPaint(paintHex, 0.36, 0.34); // Have Glass V dark gunship sheen
  const ramMat = cache.getPaint(0x6c757f, 0.42, 0.22); // Lighter stealth panel zig-zags
  const darkMat = cache.getMetal(0x1d2228, 0.5, 0.78);
  const louverMat = cache.getMetal(0x4c545e, 0.35, 0.85);
  const glassMat = cache.getGlass(0x283e54, 0.36);

  const y = 1.6;

  // Muscular chined F-35B fuselage ("Panther" hunch + depressed cockpit deck)
  const fuseStations: FuselageStation[] = [
    { z: -4.5, yCenter: y - 0.04, rx: 0.82, ryTop: 0.48, ryBot: 0.42, chineSharpness: 0.45, flatBottom: 0.7 },
    { z: -2.4, yCenter: y, rx: 1.38, ryTop: 0.72, ryBot: 0.48, chineSharpness: 0.7, flatBottom: 0.88 },
    { z: 0.15, yCenter: y + 0.04, rx: 1.34, ryTop: 0.74, ryBot: 0.5, chineSharpness: 0.75, flatBottom: 0.9, flatTop: 0.6 },
    { z: 1.1, yCenter: y + 0.02, rx: 1.16, ryTop: 0.64, ryBot: 0.48, chineSharpness: 0.78, flatBottom: 0.88 },
    { z: 1.38, yCenter: y, rx: 1.08, ryTop: 0.38, ryBot: 0.46, chineSharpness: 0.8, flatBottom: 0.85, flatTop: 0.92 },
    { z: 2.85, yCenter: y - 0.02, rx: 0.94, ryTop: 0.34, ryBot: 0.44, chineSharpness: 0.84, flatBottom: 0.78, flatTop: 0.92 },
    { z: 4.15, yCenter: y - 0.04, rx: 0.76, ryTop: 0.36, ryBot: 0.38, chineSharpness: 0.86, flatBottom: 0.68 },
    { z: 5.9, yCenter: y - 0.07, rx: 0.48, ryTop: 0.28, ryBot: 0.26, chineSharpness: 0.88 },
    { z: 7.3, yCenter: y - 0.1, rx: 0.2, ryTop: 0.12, ryBot: 0.12, chineSharpness: 0.9 },
    { z: 8.05, yCenter: y - 0.11, rx: 0.02, ryTop: 0.015, ryBot: 0.015, chineSharpness: 0.5 },
  ];
  addPart(root, createLoftedFuselage('f35_fuse', fuseStations, 22), bodyMat);

  // Under-chin EOTS sapphire targeting prism (iconic F-35 feature)
  addPart(root, cache.getCylinderGeo(0.1, 0.16, 0.26, 6), cache.getGlass(0x7c5a18, 0.48), [0, y - 0.36, 4.95], [Math.PI / 2 + 0.22, 0, 0], undefined, false);

  // Dorsal Rolls-Royce LiftSystem fan bay, louvers & angled forward-hinged intake door
  addPart(root, cache.getCylinderGeo(0.62, 0.62, 0.14, 16), darkMat, [0, y + 0.74, 0.25]);
  for (let i = -2; i <= 2; i++) {
    addPart(root, cache.getBoxGeo(1.06, 0.05, 0.13), louverMat, [0, y + 0.82, 0.25 + i * 0.2], [0.22, 0, 0], undefined, false);
  }
  // Open dorsal lift-fan scoop door angled aft-up from behind cockpit
  const liftDoor = addPart(root, cache.getBoxGeo(1.18, 0.07, 1.08), ramMat, [0, y + 1.06, 0.72], [0.46, 0, 0]);
  tagDetachable(liftDoor);

  // Twin side DSI bump-inlet intakes
  const intakeGeo = createLoftedFuselage(
    'f35_intake',
    [
      { z: -1.4, yCenter: 0, rx: 0.48, ryTop: 0.36, ryBot: 0.32, squareness: 0.6 },
      { z: 1.5, yCenter: 0, rx: 0.44, ryTop: 0.36, ryBot: 0.3, squareness: 0.7 },
      { z: 2.95, yCenter: 0, rx: 0.34, ryTop: 0.32, ryBot: 0.26, squareness: 0.78 },
    ],
    14
  );
  for (const s of [1, -1]) {
    addPart(root, intakeGeo, bodyMat, [s * 1.1, y - 0.02, 0], [0, 0, s * 0.16]);
    addPart(root, cache.getBoxGeo(0.48, 0.48, 0.12), darkMat, [s * 1.12, y - 0.02, 2.96], [0, s * -0.22, s * 0.16], undefined, false);
    // DSI compression bump fairing on inner intake wall
    addPart(root, cache.getSphereGeo(0.24, 10, 8), ramMat, [s * 0.94, y - 0.02, 2.96], undefined, [0.55, 1.15, 0.95], false);
  }

  // Cropped trapezoidal stealth wings
  const wingPort: WingSection[] = [
    { x: 1.12, y: y + 0.0, z: 1.15, chord: 3.85, thickness: 0.22, camber: 0.015 },
    { x: 3.1, y: y - 0.03, z: -0.22, chord: 2.68, thickness: 0.15, camber: 0.01 },
    { x: 5.08, y: y - 0.06, z: -1.62, chord: 1.25, thickness: 0.075, camber: 0.0 },
  ];
  addMirroredAirfoil(root, 'f35_wing', wingPort, bodyMat, 10, true);
  addMirroredAirfoil(
    root,
    'f35_ram',
    [
      { x: 1.6, y: y - 0.008, z: 0.45, chord: 1.75, thickness: 0.22 },
      { x: 3.6, y: y - 0.038, z: -0.82, chord: 1.2, thickness: 0.15 },
    ],
    ramMat,
    6,
    false
  );

  // Horizontal stabilators & twin outward-canted vertical tails
  addMirroredAirfoil(
    root,
    'f35_stab',
    [
      { x: 0.85, y: y - 0.04, z: -3.1, chord: 2.05, thickness: 0.11 },
      { x: 2.25, y: y - 0.05, z: -4.15, chord: 1.32, thickness: 0.07 },
      { x: 3.05, y: y - 0.06, z: -4.72, chord: 0.68, thickness: 0.045 },
    ],
    bodyMat,
    8,
    true
  );
  addMirroredAirfoil(
    root,
    'f35_vtail',
    [
      { x: 0.78, y: y + 0.34, z: -2.4, chord: 2.25, thickness: 0.13 },
      { x: 1.38, y: y + 1.48, z: -3.42, chord: 1.42, thickness: 0.085 },
      { x: 1.78, y: y + 2.18, z: -4.08, chord: 0.78, thickness: 0.055 },
    ],
    ramMat,
    8,
    true
  );

  // Illuminated panoramic MFD cockpit + HUD
  createMfdFlightDeck(root, cache, {
    center: [0, y + 0.3, 2.55],
    scale: 0.84,
    layout: 'single',
    hasHud: true,
    controlType: 'sidestick',
    mfdCount: 3,
    mfdPalette: 'military',
    ejectionSeats: true,
  });

  // Frameless bubble canopy (with subtle dark internal arch bow)
  const canopyStations: CanopyStation[] = [
    { z: 1.25, yBase: y + 0.38, rx: 0.04, ry: 0.02 },
    { z: 1.65, yBase: y + 0.34, rx: 0.48, ry: 0.54 },
    { z: 2.45, yBase: y + 0.32, rx: 0.56, ry: 0.74 },
    { z: 3.25, yBase: y + 0.32, rx: 0.52, ry: 0.64 },
    { z: 3.9, yBase: y + 0.32, rx: 0.34, ry: 0.32 },
    { z: 4.35, yBase: y + 0.32, rx: 0.025, ry: 0.015 },
  ];
  const canopy = addPart(root, createBubbleCanopy('f35_canopy', canopyStations, 16), glassMat);
  tagWindow(canopy, 'Window_Canopy');
  addPart(root, createCanopyBow('f35_bow', 2.95, 2.68, y + 0.34, 0.53, 0.68, 0.025), darkMat, [0, 0, 0], undefined, undefined, false);

  // Single serrated round vectoring nozzle + downward-pointing cool-blue ventral lift-fan exhaust glow
  addAfterburner(root, cache, pivots, 'Afterburner_Main', [0, y - 0.04, -4.65], 0.56, 1.65, false, true);
  const liftAb = addAfterburner(root, cache, pivots, 'Afterburner_Lift', [0, y - 0.48, 0.25], 0.42, 0.62, false, false, true);
  liftAb.rotation.x = -Math.PI / 2;

  // Tricycle landing gear resting at y = 0 (within AIRCRAFT_GEAR_BOUNDS)
  addLandingGear(root, cache, { name: 'LandingGear_Nose', x: 0, z: 3.85, topY: 1.18, wheelRadius: 0.32, wheelWidth: 0.22, addLandingLight: true, pivots, lightName: 'Headlight_L' });
  addLandingGear(root, cache, { name: 'LandingGear_L', x: 1.55, z: -1.1, topY: 1.2, wheelRadius: 0.38, wheelWidth: 0.28 });
  addLandingGear(root, cache, { name: 'LandingGear_R', x: -1.55, z: -1.1, topY: 1.2, wheelRadius: 0.38, wheelWidth: 0.28 });

  addWingtipNavLights(root, cache, 5.08, y - 0.06, -1.78, 0.11, [0, y + 0.44, -4.45]);
}

// ---------------------------------------------------------------------------
// 3. Carrier Fighter -> F/A-18 Hornet
// ---------------------------------------------------------------------------

function buildCarrierFighter(
  root: THREE.Group,
  cache: SharedAssetCache,
  pivots: AssetPivots,
  paintHex: number
): void {
  const bodyMat = cache.getPaint(paintHex, 0.34, 0.38); // Tactical USN ghost gray
  const bellyMat = cache.getPaint(0x9aa4ae, 0.38, 0.28);
  const squadronMat = cache.getPaint(0x1f2d40, 0.3, 0.45); // Navy squadron tail stripe
  const goldTrim = cache.getMetal(0xd4af37, 0.25, 0.85);
  const darkMat = cache.getMetal(0x22272e, 0.46, 0.78);
  const missileMat = cache.getPaint(0xe8ecf0, 0.3, 0.4);
  const glassMat = cache.getGlass(0x1e384e, 0.36);

  const y = 1.65;

  // Sleek rounded-oval multi-station Hornet fuselage (twin-engine aft, slender forward)
  const fuseStations: FuselageStation[] = [
    { z: -5.25, yCenter: y - 0.06, rx: 1.04, ryTop: 0.46, ryBot: 0.42, squareness: 0.22, flatBottom: 0.6 },
    { z: -2.6, yCenter: y - 0.02, rx: 1.22, ryTop: 0.62, ryBot: 0.5, squareness: 0.18, flatBottom: 0.72 },
    { z: 0.4, yCenter: y, rx: 1.12, ryTop: 0.68, ryBot: 0.52, squareness: 0.14, flatBottom: 0.65 },
    { z: 1.55, yCenter: y + 0.04, rx: 0.92, ryTop: 0.66, ryBot: 0.48 },
    { z: 1.85, yCenter: y + 0.02, rx: 0.84, ryTop: 0.38, ryBot: 0.46, flatTop: 0.9 },
    { z: 3.45, yCenter: y, rx: 0.76, ryTop: 0.36, ryBot: 0.44, flatTop: 0.9 },
    { z: 4.85, yCenter: y - 0.03, rx: 0.68, ryTop: 0.44, ryBot: 0.4 },
    { z: 6.65, yCenter: y - 0.08, rx: 0.46, ryTop: 0.34, ryBot: 0.32 },
    { z: 8.15, yCenter: y - 0.12, rx: 0.19, ryTop: 0.14, ryBot: 0.14 },
    { z: 8.95, yCenter: y - 0.13, rx: 0.02, ryTop: 0.02, ryBot: 0.02 },
  ];
  addPart(root, createLoftedFuselage('f18_fuse', fuseStations, 20), bodyMat);

  // Dark radome nose tip
  addPart(root, cache.getCylinderGeo(0.015, 0.21, 0.95, 12), squadronMat, [0, y - 0.125, 8.48], [Math.PI / 2, 0, 0]);

  // Iconic curved LEX (Leading Edge Extension) strakes sweeping along cockpit
  const lexPort: WingSection[] = [
    { x: 0.66, y: y + 0.18, z: 4.35, chord: 5.05, thickness: 0.16, camber: 0.02 },
    { x: 1.02, y: y + 0.15, z: 3.45, chord: 4.45, thickness: 0.14, camber: 0.015 },
    { x: 1.38, y: y + 0.1, z: 2.05, chord: 3.45, thickness: 0.13, camber: 0.01 },
    { x: 1.62, y: y + 0.06, z: 0.35, chord: 2.35, thickness: 0.12 },
  ];
  addMirroredAirfoil(root, 'f18_lex', lexPort, bellyMat, 8, false);

  // Rounded D-shaped twin side intakes tucked beneath LEX strakes
  const dIntakeGeo = createLoftedFuselage(
    'f18_intake',
    [
      { z: -2.6, yCenter: 0, rx: 0.44, ryTop: 0.4, ryBot: 0.38, squareness: 0.25 },
      { z: 0.8, yCenter: 0, rx: 0.42, ryTop: 0.38, ryBot: 0.36, squareness: 0.25 },
      { z: 2.25, yCenter: 0, rx: 0.36, ryTop: 0.34, ryBot: 0.32, squareness: 0.3 },
    ],
    14
  );
  for (const s of [1, -1]) {
    addPart(root, dIntakeGeo, bodyMat, [s * 1.08, y - 0.18, 0]);
    addPart(root, cache.getCylinderGeo(0.28, 0.28, 0.14, 12), darkMat, [s * 1.1, y - 0.18, 2.26], [Math.PI / 2, 0, 0], [1.0, 1.0, 1.06], false);
  }

  // Moderately swept trapezoidal main airfoil wings (with slight anhedral)
  const wingPort: WingSection[] = [
    { x: 1.25, y: y + 0.08, z: 0.45, chord: 2.95, thickness: 0.19, camber: 0.018 },
    { x: 3.65, y: y + 0.03, z: -0.22, chord: 2.12, thickness: 0.13, camber: 0.012 },
    { x: 5.95, y: y - 0.02, z: -0.88, chord: 1.28, thickness: 0.08, camber: 0.0 },
  ];
  addMirroredAirfoil(root, 'f18_wing', wingPort, bodyMat, 10, true);

  // Wingtip Sidewinder launch rails & inert AIM-9X missiles + twin underwing pylons
  for (const s of [1, -1]) {
    addPart(root, cache.getBoxGeo(0.12, 0.15, 2.15), darkMat, [s * 6.02, y - 0.01, -1.48]);
    addMissile(root, cache, [s * 6.18, y - 0.01, -1.35], 2.35, 0.062, missileMat, darkMat, 0x3b82f6);
    for (const px of [2.55, 4.15]) {
      addPart(root, cache.getBoxGeo(0.11, 0.34, 1.38), darkMat, [s * px, y - 0.16, -0.98]);
      addMissile(root, cache, [s * px, y - 0.38, -0.85], 2.2, 0.092, missileMat, darkMat, 0xf59e0b);
    }
  }

  // Twin outward-canted vertical tails mounted forward of horizontal stabilators (~20 deg cant)
  const vtailPort: WingSection[] = [
    { x: 0.88, y: y + 0.42, z: -2.65, chord: 2.15, thickness: 0.13 },
    { x: 1.48, y: y + 2.22, z: -3.72, chord: 1.08, thickness: 0.07 },
  ];
  addMirroredAirfoil(root, 'f18_vtail', vtailPort, bodyMat, 8, true);
  // Dark squadron tail caps + gold stripe
  for (const s of [1, -1]) {
    addPart(root, cache.getBoxGeo(0.11, 0.34, 1.18), squadronMat, [s * 1.42, y + 2.02, -4.16], [-0.46, 0, s * -0.32], undefined, false);
    addPart(root, cache.getBoxGeo(0.12, 0.08, 1.24), goldTrim, [s * 1.36, y + 1.82, -4.12], [-0.46, 0, s * -0.32], undefined, false);
  }

  // Low horizontal stabilators mounted aft of twin tails
  addMirroredAirfoil(
    root,
    'f18_stab',
    [
      { x: 0.92, y: y - 0.08, z: -4.1, chord: 1.72, thickness: 0.1 },
      { x: 2.95, y: y - 0.12, z: -5.22, chord: 0.88, thickness: 0.055 },
    ],
    bodyMat,
    8,
    true
  );

  // Ventral carrier arresting tailhook with black/yellow hook tip
  const hook = new THREE.Group();
  hook.position.set(0, y - 0.46, -3.75);
  addPart(hook, cache.getCylinderGeo(0.04, 0.045, 2.05, 6), darkMat, [0, -0.18, -0.95], [1.38, 0, 0]);
  addPart(hook, cache.getBoxGeo(0.14, 0.22, 0.18), goldTrim, [0, -0.4, -1.94]);
  root.add(hook);

  // Illuminated MFD fighter cockpit + HUD
  createMfdFlightDeck(root, cache, {
    center: [0, y + 0.32, 3.25],
    scale: 0.86,
    layout: 'single',
    hasHud: true,
    controlType: 'stick',
    mfdCount: 3,
    mfdPalette: 'military',
    ejectionSeats: true,
  });

  // Framed teardrop canopy
  const canopyStations: CanopyStation[] = [
    { z: 1.65, yBase: y + 0.42, rx: 0.04, ry: 0.02 },
    { z: 2.1, yBase: y + 0.36, rx: 0.46, ry: 0.56 },
    { z: 3.1, yBase: y + 0.34, rx: 0.54, ry: 0.78 },
    { z: 4.05, yBase: y + 0.34, rx: 0.5, ry: 0.68 },
    { z: 4.65, yBase: y + 0.36, rx: 0.32, ry: 0.3 },
    { z: 4.98, yBase: y + 0.38, rx: 0.025, ry: 0.015 },
  ];
  const canopy = addPart(root, createBubbleCanopy('f18_canopy', canopyStations, 16), glassMat);
  tagWindow(canopy, 'Window_Canopy');
  // Iconic Hornet curved windshield bow arch
  addPart(root, createCanopyBow('f18_bow', 4.05, 3.75, y + 0.36, 0.51, 0.72, 0.032), darkMat, [0, 0, 0], undefined, undefined, false);

  // Twin closely spaced round convergent-divergent afterburner nozzles
  addAfterburner(root, cache, pivots, 'Afterburner_L', [0.54, y - 0.06, -5.35], 0.42, 1.55, false, true);
  addAfterburner(root, cache, pivots, 'Afterburner_R', [-0.54, y - 0.06, -5.35], 0.42, 1.55, false, true);

  // Reinforced carrier tricycle gear (dual nose wheel) resting at y = 0
  addLandingGear(root, cache, { name: 'LandingGear_Nose', x: 0, z: 4.9, topY: 1.24, wheelRadius: 0.3, wheelWidth: 0.2, config: 'dual', addLandingLight: true, pivots, lightName: 'Headlight_L' });
  addLandingGear(root, cache, { name: 'LandingGear_L', x: 1.65, z: -1.35, topY: 1.26, wheelRadius: 0.42, wheelWidth: 0.3 });
  addLandingGear(root, cache, { name: 'LandingGear_R', x: -1.65, z: -1.35, topY: 1.26, wheelRadius: 0.42, wheelWidth: 0.3 });

  addWingtipNavLights(root, cache, 6.24, y + 0.04, -1.65, 0.11, [0, y + 0.38, -5.1]);
}

// ---------------------------------------------------------------------------
// 4. Commercial Airliner -> Airbus A350-900
// ---------------------------------------------------------------------------

function buildAirliner(
  root: THREE.Group,
  cache: SharedAssetCache,
  pivots: AssetPivots,
  paintHex: number
): void {
  const bodyMat = cache.getPaint(paintHex, 0.18, 0.88);
  const liveryMat = cache.getPaint(0x0f3d7a, 0.22, 0.82); // Deep Airbus navy-blue
  const accentMat = cache.getPaint(0x1ea3d8, 0.24, 0.78); // Crisp sky-cyan ribbon
  const wingMat = cache.getPaint(0xd8dde4, 0.28, 0.52);
  const maskMat = cache.getMetal(0x11151b, 0.28, 0.45); // Iconic A350 black raccoon mask
  const darkMat = cache.getMetal(0x1e232a, 0.45, 0.72);
  const glassMat = cache.getGlass(0x142c40, 0.36);

  const y = 3.55;

  // Sleek widebody lofted fuselage (recessed cockpit notch at z = 11.45..13.55)
  const fuseStations: FuselageStation[] = [
    { z: -18.2, yCenter: y + 0.78, rx: 0.22, ryTop: 0.24, ryBot: 0.2 },
    { z: -15.4, yCenter: y + 0.52, rx: 0.92, ryTop: 1.02, ryBot: 0.86 },
    { z: -11.6, yCenter: y + 0.22, rx: 1.72, ryTop: 1.82, ryBot: 1.62 },
    { z: -8.2, yCenter: y + 0.02, rx: 2.06, ryTop: 2.12, ryBot: 1.98 },
    { z: 7.8, yCenter: y + 0.02, rx: 2.06, ryTop: 2.12, ryBot: 1.98 },
    { z: 10.6, yCenter: y - 0.04, rx: 1.88, ryTop: 1.96, ryBot: 1.82 },
    { z: 11.45, yCenter: y - 0.08, rx: 1.68, ryTop: 0.46, ryBot: 1.68, flatTop: 0.92 },
    { z: 13.35, yCenter: y - 0.2, rx: 1.28, ryTop: 0.34, ryBot: 1.32, flatTop: 0.92 },
    { z: 14.35, yCenter: y - 0.34, rx: 0.92, ryTop: 0.58, ryBot: 0.95 },
    { z: 15.25, yCenter: y - 0.46, rx: 0.42, ryTop: 0.32, ryBot: 0.42 },
    { z: 15.75, yCenter: y - 0.5, rx: 0.04, ryTop: 0.04, ryBot: 0.04 },
  ];
  addPart(root, createLoftedFuselage('a350_fuse', fuseStations, 24), bodyMat);

  // Smooth upper cockpit brow roof bridging seamlessly above the see-through windshield
  const roofStations: FuselageStation[] = [
    { z: 10.55, yCenter: y + 1.05, rx: 1.72, ryTop: 0.92, ryBot: 0.08, flatBottom: 0.9 },
    { z: 11.6, yCenter: y + 1.02, rx: 1.38, ryTop: 0.68, ryBot: 0.08, flatBottom: 0.9 },
    { z: 12.65, yCenter: y + 0.98, rx: 0.94, ryTop: 0.34, ryBot: 0.06, flatBottom: 0.9 },
    { z: 13.32, yCenter: y + 0.9, rx: 0.42, ryTop: 0.1, ryBot: 0.04 },
  ];
  addPart(root, createLoftedFuselage('a350_brow', roofStations, 16), bodyMat);

  // Aerodynamic wing-to-body belly fairing
  const bellyStations: FuselageStation[] = [
    { z: -5.8, yCenter: y - 1.55, rx: 0.4, ryTop: 0.2, ryBot: 0.15 },
    { z: -2.4, yCenter: y - 1.48, rx: 2.38, ryTop: 0.68, ryBot: 0.48, squareness: 0.45, flatBottom: 0.9 },
    { z: 2.4, yCenter: y - 1.48, rx: 2.32, ryTop: 0.65, ryBot: 0.46, squareness: 0.45, flatBottom: 0.9 },
    { z: 5.4, yCenter: y - 1.55, rx: 0.5, ryTop: 0.22, ryBot: 0.16 },
  ];
  addPart(root, createLoftedFuselage('a350_belly', bellyStations, 16), liveryMat);

  // Dorsal Wi-Fi / satcom radome hump
  addPart(root, cache.getSphereGeo(0.72, 12, 8), bodyMat, [0, y + 2.1, -2.6], undefined, [0.85, 0.36, 2.35]);
  // APU dark exhaust cone at tail tip
  addPart(root, cache.getCylinderGeo(0.18, 0.12, 0.52, 10), darkMat, [0, y + 0.78, -18.38], [Math.PI / 2, 0, 0]);

  // Illuminated dual-pilot A350 glass cockpit (6-screen feel, sidesticks)
  createMfdFlightDeck(root, cache, {
    center: [0, y + 0.32, 12.15],
    scale: 1.05,
    layout: 'dual',
    hasHud: true,
    controlType: 'sidestick',
    mfdCount: 4,
    mfdPalette: 'airliner',
    seatSpacing: 0.92,
  });

  // Iconic A350 curved black "raccoon-mask" framing the transparent wraparound cockpit glazing
  const glassStations: CanopyStation[] = [
    { z: 11.58, yBase: y + 0.3, rx: 1.65, ry: 0.82, squareness: 0.22 },
    { z: 12.45, yBase: y + 0.26, rx: 1.47, ry: 0.82, squareness: 0.22 },
    { z: 13.28, yBase: y + 0.2, rx: 1.22, ry: 0.74, squareness: 0.18 },
    { z: 13.72, yBase: y + 0.16, rx: 0.86, ry: 0.38, squareness: 0.14 },
  ];
  const cockpitWin = addPart(root, createBubbleCanopy('a350_win', glassStations, 18), glassMat);
  tagWindow(cockpitWin, 'Window_Cockpit');

  // Open-frame curved raccoon mask perimeter (eyebrow arch, lower cheek band, teardrop rear wings & mullions)
  // so Window_Cockpit remains crystal-clear and the illuminated MFD flight deck is visible from outside.
  addPart(root, createCanopyBow('a350_mask_brow', 12.72, 13.34, y + 0.24, 1.32, 0.74, 0.058, 14), maskMat, [0, 0, 0], undefined, undefined, false);
  // Center & angled windshield pillars
  addPart(root, cache.getBoxGeo(0.08, 0.68, 0.08), maskMat, [0, y + 0.64, 13.52], [-0.48, 0, 0], undefined, false);
  for (const s of [1, -1]) {
    addPart(root, cache.getBoxGeo(0.08, 0.72, 0.08), maskMat, [s * 0.68, y + 0.66, 13.26], [-0.4, s * -0.46, 0], undefined, false);
    addPart(root, cache.getBoxGeo(0.09, 0.72, 0.1), maskMat, [s * 1.22, y + 0.68, 12.5], [-0.18, s * -0.35, 0], undefined, false);
    // Iconic swept black raccoon-mask cheek swoosh wrapping lower rim & aft window edge (flares out aft, tapers in fwd)
    addPart(root, cache.getBoxGeo(0.14, 0.22, 2.38), maskMat, [s * 1.44, y + 0.3, 12.45], [-0.05, s * -0.2, 0], undefined, false);
    addPart(root, cache.getBoxGeo(0.14, 0.72, 0.56), maskMat, [s * 1.66, y + 0.62, 11.42], [0.18, s * -0.14, 0], undefined, false);
  }
  // Curved dark nose-glare lower sill connecting both cheek swooshes beneath windshield
  addPart(
    root,
    createLoftedFuselage(
      'a350_mask_sill',
      [
        { z: 12.82, yCenter: y + 0.26, rx: 1.32, ryTop: 0.09, ryBot: 0.09, flatTop: 0.85 },
        { z: 13.68, yCenter: y + 0.16, rx: 0.92, ryTop: 0.09, ryBot: 0.08, flatTop: 0.85 },
        { z: 13.92, yCenter: y + 0.12, rx: 0.42, ryTop: 0.07, ryBot: 0.06 },
      ],
      14
    ),
    maskMat,
    [0, 0, 0],
    undefined,
    undefined,
    false
  );

  // Curved cabin passenger window strips + airline cheatline livery
  const winStripMat = getCabinWindowMaterial('a350_windows', 36, '#0f3d7a', '#1ea3d8');
  for (const s of [1, -1] as const) {
    const stripGeo = createCurvedSideStrip(
      `a350_wstrip_${s > 0 ? 'L' : 'R'}`,
      s,
      -8.0,
      9.4,
      y + 0.02,
      2.09,
      2.15,
      -0.02,
      0.32,
      4
    );
    addPart(root, stripGeo, winStripMat, [0, 0, 0], undefined, undefined, false, false);
    // Aft diagonal livery accent ribbon
    addPart(root, cache.getBoxGeo(0.12, 1.35, 3.8), accentMat, [s * 1.48, y + 0.18, -11.4], [0, s * 0.22, 0], undefined, false);
  }

  // Swept high-aspect supercritical airfoil wings with iconic curved blended A350 scimitar winglets
  const wingPort: WingSection[] = [
    { x: 1.85, y: y - 1.18, z: 3.1, chord: 6.4, thickness: 0.72, camber: 0.08 },
    { x: 5.4, y: y - 0.88, z: 1.15, chord: 4.35, thickness: 0.48, camber: 0.06 },
    { x: 9.8, y: y - 0.46, z: -1.35, chord: 2.75, thickness: 0.28, camber: 0.04 },
    { x: 12.85, y: y - 0.12, z: -3.15, chord: 1.72, thickness: 0.17, camber: 0.02 },
    { x: 13.72, y: y + 0.18, z: -3.72, chord: 1.38, thickness: 0.14, camber: 0.01 },
    { x: 14.22, y: y + 0.78, z: -4.22, chord: 1.08, thickness: 0.11, camber: 0.0 },
    { x: 14.52, y: y + 1.68, z: -4.82, chord: 0.78, thickness: 0.08, camber: 0.0 },
    { x: 14.68, y: y + 2.48, z: -5.38, chord: 0.48, thickness: 0.055, camber: 0.0 },
  ];
  addMirroredAirfoil(root, 'a350_wing', wingPort, wingMat, 12, true);

  // Flared navy livery accent on outer winglet
  addMirroredAirfoil(
    root,
    'a350_winglet_trim',
    [
      { x: 14.18, y: y + 0.75, z: -4.18, chord: 1.1, thickness: 0.135 },
      { x: 14.52, y: y + 1.68, z: -4.82, chord: 0.8, thickness: 0.102 },
      { x: 14.68, y: y + 2.48, z: -5.38, chord: 0.5, thickness: 0.072 },
    ],
    liveryMat,
    6,
    false
  );

  // Twin large high-bypass Rolls-Royce Trent XWB turbofans on sculpted forward-swept pylons
  for (const [s, propName] of [
    [1, 'Propeller_L'],
    [-1, 'Propeller_R'],
  ] as const) {
    const ex = s * 5.45;
    const ey = y - 1.72; // bottom at ~0.77m (clean clearance above ground)
    const ez = 1.25;
    // Sculpted airfoil pylon connecting nacelle to underwing
    const pylonGeo = createSweptAirfoilWing(
      `a350_pylon_${s > 0 ? 'L' : 'R'}`,
      [
        { x: ex, y: ey + 0.65, z: ez + 0.95, chord: 3.1, thickness: 0.34 },
        { x: ex, y: y - 0.85, z: ez + 0.15, chord: 3.4, thickness: 0.42 },
      ],
      6
    );
    addPart(root, pylonGeo, wingMat);

    const { group: engGrp, fanPivot } = buildTurbofanPod(root, cache, {
      keyPrefix: 'a350_trent',
      pos: [ex, ey, ez],
      length: 3.95,
      rInlet: 1.04,
      rMax: 1.1,
      rExhaust: 0.92,
      chevrons: true,
      cowlMat: bodyMat,
      fanPivotName: propName,
      bladeCount: 14,
      segs: 22,
    });
    tagDetachable(engGrp);
    pivots.propellers.push(fanPivot);
  }

  // Tall swept airfoil vertical tail fin (with modern navy + cyan airline sweep)
  const vtailGeo = createSweptAirfoilWing(
    'a350_vtail',
    [
      { x: 0, y: y + 1.05, z: -11.0, chord: 6.4, thickness: 0.56 },
      { x: 0, y: y + 3.85, z: -13.6, chord: 4.15, thickness: 0.36 },
      { x: 0, y: y + 6.95, z: -16.15, chord: 2.15, thickness: 0.19 },
    ],
    10
  );
  tagDetachable(addPart(root, vtailGeo, liveryMat));
  // Cyan diagonal slash on tail fin
  addPart(root, cache.getBoxGeo(0.42, 4.4, 0.95), accentMat, [0, y + 3.85, -14.6], [-0.58, 0, 0], undefined, false);

  // Swept horizontal stabilizers
  addMirroredAirfoil(
    root,
    'a350_hstab',
    [
      { x: 0.55, y: y + 0.62, z: -13.2, chord: 3.45, thickness: 0.28 },
      { x: 3.45, y: y + 0.88, z: -15.1, chord: 2.15, thickness: 0.18 },
      { x: 5.95, y: y + 1.1, z: -16.65, chord: 1.05, thickness: 0.095 },
    ],
    wingMat,
    8,
    true
  );

  // Detailed twin nose gear + 4-wheel bogie main gear resting at y = 0 (within AIRCRAFT_GEAR_BOUNDS)
  addLandingGear(root, cache, { name: 'LandingGear_Nose', x: 0, z: 10.6, topY: 2.24, wheelRadius: 0.46, wheelWidth: 0.28, config: 'dual', addLandingLight: true, pivots, lightName: 'Headlight_L' });
  addLandingGear(root, cache, { name: 'LandingGear_L', x: 3.35, z: -0.75, topY: 2.28, wheelRadius: 0.58, wheelWidth: 0.34, config: 'bogie4' });
  addLandingGear(root, cache, { name: 'LandingGear_R', x: -3.35, z: -0.75, topY: 2.28, wheelRadius: 0.58, wheelWidth: 0.34, config: 'bogie4' });

  addWingtipNavLights(root, cache, 14.55, y + 1.35, -4.55, 0.18, [0, y + 0.92, -18.35]);
}

// ---------------------------------------------------------------------------
// 5. Business Jet -> Boeing 737 BBJ
// ---------------------------------------------------------------------------

function buildBusinessJet(
  root: THREE.Group,
  cache: SharedAssetCache,
  pivots: AssetPivots,
  paintHex: number
): void {
  const bodyMat = cache.getPaint(paintHex, 0.16, 0.92);
  const navyMat = cache.getPaint(0x142b4c, 0.22, 0.84);
  const goldMat = cache.getMetal(0xd4af37, 0.24, 0.88);
  const wingMat = cache.getPaint(0xdbe0e6, 0.26, 0.56);
  const frameMat = cache.getMetal(0x1c2128, 0.4, 0.7);
  const glassMat = cache.getGlass(0x162d42, 0.36);

  const y = 2.02;

  // Classic narrowbody 737 fuselage with pointed nose & recessed cockpit cutout
  const fuseStations: FuselageStation[] = [
    { z: -9.5, yCenter: y + 0.34, rx: 0.14, ryTop: 0.15, ryBot: 0.12 },
    { z: -7.5, yCenter: y + 0.18, rx: 0.62, ryTop: 0.68, ryBot: 0.56 },
    { z: -5.2, yCenter: y + 0.02, rx: 1.04, ryTop: 1.12, ryBot: 1.0 },
    { z: 4.5, yCenter: y + 0.02, rx: 1.04, ryTop: 1.12, ryBot: 1.0 },
    { z: 5.55, yCenter: y - 0.02, rx: 0.96, ryTop: 1.04, ryBot: 0.92 },
    { z: 5.9, yCenter: y - 0.04, rx: 0.92, ryTop: 0.28, ryBot: 0.88, flatTop: 0.92 },
    { z: 7.25, yCenter: y - 0.14, rx: 0.68, ryTop: 0.22, ryBot: 0.68, flatTop: 0.92 },
    { z: 8.15, yCenter: y - 0.24, rx: 0.46, ryTop: 0.36, ryBot: 0.46 },
    { z: 9.05, yCenter: y - 0.32, rx: 0.18, ryTop: 0.16, ryBot: 0.18 },
    { z: 9.48, yCenter: y - 0.34, rx: 0.02, ryTop: 0.02, ryBot: 0.02 },
  ];
  addPart(root, createLoftedFuselage('b737_fuse', fuseStations, 22), bodyMat);

  // Upper 737 cockpit brow roof with iconic angled crown
  const browStations: FuselageStation[] = [
    { z: 5.45, yCenter: y + 0.64, rx: 0.88, ryTop: 0.42, ryBot: 0.06, flatBottom: 0.9 },
    { z: 6.45, yCenter: y + 0.62, rx: 0.64, ryTop: 0.24, ryBot: 0.05, flatBottom: 0.9 },
    { z: 7.08, yCenter: y + 0.56, rx: 0.3, ryTop: 0.08, ryBot: 0.04 },
  ];
  addPart(root, createLoftedFuselage('b737_brow', browStations, 14), bodyMat);

  // Lower navy executive belly + gold stripe
  const bellyStations: FuselageStation[] = [
    { z: -6.8, yCenter: y - 0.45, rx: 0.32, ryTop: 0.12, ryBot: 0.22 },
    { z: -4.2, yCenter: y - 0.52, rx: 1.02, ryTop: 0.2, ryBot: 0.48, flatBottom: 0.72 },
    { z: 4.0, yCenter: y - 0.52, rx: 1.02, ryTop: 0.2, ryBot: 0.48, flatBottom: 0.72 },
    { z: 6.4, yCenter: y - 0.55, rx: 0.42, ryTop: 0.12, ryBot: 0.28 },
  ];
  addPart(root, createLoftedFuselage('b737_belly', bellyStations, 16), navyMat);

  // Illuminated dual-pilot 737 BBJ flight deck with twin yokes
  createMfdFlightDeck(root, cache, {
    center: [0, y + 0.16, 6.42],
    scale: 0.58,
    layout: 'dual',
    hasHud: false,
    controlType: 'yoke',
    mfdCount: 4,
    mfdPalette: 'airliner',
    seatSpacing: 0.78,
  });

  // Distinctive 6-pane angled brow 737 cockpit glazing + mullions
  const glassStations: CanopyStation[] = [
    { z: 5.88, yBase: y + 0.2, rx: 0.9, ry: 0.52, squareness: 0.32 },
    { z: 6.55, yBase: y + 0.16, rx: 0.8, ry: 0.5, squareness: 0.32 },
    { z: 7.22, yBase: y + 0.1, rx: 0.66, ry: 0.44, squareness: 0.25 },
    { z: 7.62, yBase: y + 0.06, rx: 0.42, ry: 0.18, squareness: 0.18 },
  ];
  const cockpitWin = addPart(root, createBubbleCanopy('b737_win', glassStations, 12), glassMat);
  tagWindow(cockpitWin, 'Window_Cockpit');
  // 5 angled vertical mullions forming classic 6-pane 737 V-windshield
  addPart(root, cache.getBoxGeo(0.055, 0.44, 0.055), bodyMat, [0, y + 0.38, 7.42], [-0.46, 0, 0], undefined, false);
  for (const s of [1, -1]) {
    addPart(root, cache.getBoxGeo(0.05, 0.44, 0.05), bodyMat, [s * 0.44, y + 0.39, 7.22], [-0.42, s * -0.45, 0], undefined, false);
    addPart(root, cache.getBoxGeo(0.05, 0.42, 0.05), bodyMat, [s * 0.74, y + 0.41, 6.65], [-0.12, 0, 0], undefined, false);
  }

  // Executive white/navy/gold cheatline & curved passenger window strips
  const bbjWinMat = getCabinWindowMaterial('b737_windows', 20, '#142b4c', '#d4af37');
  for (const s of [1, -1] as const) {
    const stripGeo = createCurvedSideStrip(
      `b737_wstrip_${s > 0 ? 'L' : 'R'}`,
      s,
      -4.6,
      4.4,
      y + 0.02,
      1.06,
      1.14,
      -0.08,
      0.34,
      4
    );
    addPart(root, stripGeo, bbjWinMat, [0, 0, 0], undefined, undefined, false, false);
  }
  // Forward port airstair entry door outline
  addPart(root, cache.getBoxGeo(0.03, 0.72, 0.46), frameMat, [1.02, y + 0.04, 4.95], undefined, undefined, false);

  // Swept airfoil wings with iconic split-scimitar / blended sharklets
  const wingPort: WingSection[] = [
    { x: 0.92, y: y - 0.56, z: 1.55, chord: 3.15, thickness: 0.34, camber: 0.045 },
    { x: 2.95, y: y - 0.42, z: 0.52, chord: 2.25, thickness: 0.24, camber: 0.032 },
    { x: 5.85, y: y - 0.22, z: -0.95, chord: 1.32, thickness: 0.14, camber: 0.018 },
    { x: 7.08, y: y - 0.12, z: -1.62, chord: 0.92, thickness: 0.1, camber: 0.008 },
    { x: 7.45, y: y + 0.28, z: -1.96, chord: 0.72, thickness: 0.075 },
    { x: 7.72, y: y + 1.18, z: -2.48, chord: 0.44, thickness: 0.05 },
  ];
  addMirroredAirfoil(root, 'b737_wing', wingPort, wingMat, 10, true);
  // Downward ventral scimitar strakelet & navy upper winglet flash
  addMirroredAirfoil(
    root,
    'b737_scimitar_bot',
    [
      { x: 7.12, y: y - 0.12, z: -1.68, chord: 0.72, thickness: 0.07 },
      { x: 7.48, y: y - 0.58, z: -2.08, chord: 0.34, thickness: 0.04 },
    ],
    navyMat,
    6,
    false
  );
  addMirroredAirfoil(
    root,
    'b737_scimitar_top',
    [
      { x: 7.42, y: y + 0.26, z: -1.94, chord: 0.74, thickness: 0.095 },
      { x: 7.72, y: y + 1.18, z: -2.48, chord: 0.46, thickness: 0.068 },
    ],
    navyMat,
    6,
    false
  );

  // Twin underwing CFM56/LEAP engines on close-coupled pylons with FLATTENED-BOTTOM nacelles!
  for (const [s, propName] of [
    [1, 'Propeller_L'],
    [-1, 'Propeller_R'],
  ] as const) {
    const ex = s * 2.95;
    const ey = 0.88; // Low-slung close-coupled 737 clearance (flattened bottom clears ~0.42m!)
    const ez = 0.68;
    addPart(
      root,
      createSweptAirfoilWing(
        `b737_pylon_${s > 0 ? 'L' : 'R'}`,
        [
          { x: ex, y: ey + 0.34, z: ez + 0.55, chord: 1.75, thickness: 0.18 },
          { x: ex, y: y - 0.42, z: ez + 0.05, chord: 1.95, thickness: 0.24 },
        ],
        6
      ),
      wingMat
    );

    const { group: engGrp, fanPivot } = buildTurbofanPod(root, cache, {
      keyPrefix: 'b737_cfm',
      pos: [ex, ey, ez],
      length: 2.38,
      rInlet: 0.55,
      rMax: 0.59,
      rExhaust: 0.48,
      flattenBottom: true, // Iconic 737 "hamster-pouch" flattened bottom!
      chevrons: false,
      cowlMat: navyMat,
      fanPivotName: propName,
      bladeCount: 12,
      segs: 20,
    });
    tagDetachable(engGrp);
    pivots.propellers.push(fanPivot);
  }

  // Swept 737 vertical tail WITH iconic forward dorsal fillet!
  const vtailGeo = createSweptAirfoilWing(
    'b737_vtail',
    [
      { x: 0, y: y + 0.42, z: -4.2, chord: 4.85, thickness: 0.26 },
      { x: 0, y: y + 0.92, z: -5.55, chord: 3.65, thickness: 0.24 },
      { x: 0, y: y + 2.35, z: -6.95, chord: 2.32, thickness: 0.18 },
      { x: 0, y: y + 3.92, z: -8.38, chord: 1.18, thickness: 0.11 },
    ],
    10
  );
  tagDetachable(addPart(root, vtailGeo, navyMat));
  // Gold executive sweep stripe on tail fin
  addPart(root, cache.getBoxGeo(0.22, 2.55, 0.34), goldMat, [0, y + 2.35, -7.8], [-0.72, 0, 0], undefined, false);

  // Low-mounted swept horizontal stabilizers (NOT T-tail — authentic 737!)
  addMirroredAirfoil(
    root,
    'b737_hstab',
    [
      { x: 0.32, y: y + 0.22, z: -7.05, chord: 1.78, thickness: 0.15 },
      { x: 2.95, y: y + 0.42, z: -8.48, chord: 0.84, thickness: 0.075 },
    ],
    wingMat,
    8,
    true
  );

  // Twin-wheel tricycle landing gear resting at y = 0 (within AIRCRAFT_GEAR_BOUNDS)
  addLandingGear(root, cache, { name: 'LandingGear_Nose', x: 0, z: 6.45, topY: 1.24, wheelRadius: 0.26, wheelWidth: 0.18, config: 'dual', addLandingLight: true, pivots, lightName: 'Headlight_L' });
  addLandingGear(root, cache, { name: 'LandingGear_L', x: 1.55, z: -0.65, topY: 1.28, wheelRadius: 0.34, wheelWidth: 0.22, config: 'dual' });
  addLandingGear(root, cache, { name: 'LandingGear_R', x: -1.55, z: -0.65, topY: 1.28, wheelRadius: 0.34, wheelWidth: 0.22, config: 'dual' });

  addWingtipNavLights(root, cache, 7.62, y + 0.72, -2.22, 0.12, [0, y + 0.42, -9.58]);
}

// ---------------------------------------------------------------------------
// 6. Stunt Plane -> Cessna 172 Skyhawk
// ---------------------------------------------------------------------------

function buildStuntPlane(
  root: THREE.Group,
  cache: SharedAssetCache,
  pivots: AssetPivots,
  paintHex: number
): void {
  // Classic aviation white fuselage with crimson (or paintOverride) & gold Skyhawk stripes
  const whiteMat = cache.getPaint(0xf5f7fa, 0.18, 0.9);
  const stripeMat = cache.getPaint(paintHex, 0.2, 0.88);
  const goldMat = cache.getMetal(0xd4af37, 0.25, 0.85);
  const chromeMat = cache.getMetal(0xe2e7ec, 0.12, 0.96);
  const darkMat = cache.getMetal(0x20252b, 0.45, 0.76);
  const glassMat = cache.getGlass(0x22384c, 0.34);

  // Lower cabin tub & cowled nose (depressed to window beltline y = 1.38 in cabin z = -1.25..1.18)
  const fuseStations: FuselageStation[] = [
    { z: -3.55, yCenter: 1.32, rx: 0.09, ryTop: 0.18, ryBot: 0.14, squareness: 0.25 },
    { z: -2.05, yCenter: 1.22, rx: 0.34, ryTop: 0.44, ryBot: 0.32, squareness: 0.45, flatBottom: 0.75 },
    { z: -1.28, yCenter: 1.12, rx: 0.56, ryTop: 0.26, ryBot: 0.34, squareness: 0.65, flatBottom: 0.9, flatTop: 0.95 },
    { z: 0.98, yCenter: 1.08, rx: 0.62, ryTop: 0.28, ryBot: 0.34, squareness: 0.72, flatBottom: 0.92, flatTop: 0.95 },
    { z: 1.35, yCenter: 1.1, rx: 0.58, ryTop: 0.34, ryBot: 0.34, squareness: 0.65, flatBottom: 0.85 },
    { z: 2.32, yCenter: 1.14, rx: 0.44, ryTop: 0.28, ryBot: 0.28, squareness: 0.42 },
    { z: 2.82, yCenter: 1.18, rx: 0.26, ryTop: 0.2, ryBot: 0.18, squareness: 0.2 },
    { z: 2.94, yCenter: 1.19, rx: 0.16, ryTop: 0.14, ryBot: 0.14 },
  ];
  addPart(root, createLoftedFuselage('c172_fuse', fuseStations, 18), whiteMat);

  // Twin cooling intake nostrils on rounded Cessna cowling nose + lower induction chin
  for (const s of [1, -1]) {
    addPart(root, cache.getBoxGeo(0.14, 0.1, 0.08), darkMat, [s * 0.16, 1.22, 2.82], [0, s * -0.18, 0], undefined, false);
  }
  addPart(root, cache.getBoxGeo(0.18, 0.07, 0.12), darkMat, [0, 1.0, 2.74], [0.22, 0, 0], undefined, false);

  // Classic crimson & gold Skyhawk fuselage side stripes
  for (const s of [1, -1]) {
    addPart(root, cache.getBoxGeo(0.03, 0.12, 3.6), stripeMat, [s * 0.6, 1.12, 0.65], undefined, undefined, false);
    addPart(root, cache.getBoxGeo(0.03, 0.045, 3.6), goldMat, [s * 0.605, 1.02, 0.65], undefined, undefined, false);
    addPart(root, cache.getBoxGeo(0.03, 0.09, 2.4), stripeMat, [s * 0.36, 1.22, -2.05], [0, s * 0.18, 0], undefined, false);
  }

  // Stepped cabin roof fairing beneath high wing center
  addPart(root, cache.getBoxGeo(1.18, 0.09, 1.72), whiteMat, [0, 1.98, -0.12]);
  // A-pillars, B-pillars & rear C-pillars framing clear cabin glass
  for (const s of [1, -1]) {
    addPart(root, cache.getBoxGeo(0.055, 0.72, 0.055), whiteMat, [s * 0.56, 1.68, 0.92], [-0.52, 0, s * 0.08]);
    addPart(root, cache.getBoxGeo(0.05, 0.62, 0.055), whiteMat, [s * 0.58, 1.67, -0.26]);
    addPart(root, cache.getBoxGeo(0.05, 0.58, 0.055), whiteMat, [s * 0.52, 1.68, -0.98], [0.28, 0, s * -0.08]);
  }

  // Illuminated Cessna Garmin G1000 dual-MFD cockpit + twin yokes & seats
  createMfdFlightDeck(root, cache, {
    center: [0, 1.02, 0.25],
    scale: 0.82,
    layout: 'dual',
    hasHud: false,
    controlType: 'yoke',
    mfdCount: 2,
    mfdPalette: 'g1000',
    seatSpacing: 0.56,
  });

  // Wraparound clear cabin windows: Windshield, rear Omni-Vision, side FR, and hinged Door_FL!
  const ws = addPart(root, cache.getBoxGeo(1.08, 0.72, 0.04), glassMat, [0, 1.68, 0.98], [-0.62, 0, 0]);
  tagWindow(ws, 'Window_Windshield');

  // Starboard side window (Window_FR) & rear side pane
  const winFR = addPart(root, cache.getBoxGeo(0.04, 0.56, 0.92), glassMat, [-0.59, 1.66, 0.22]);
  tagWindow(winFR, 'Window_FR');
  for (const s of [1, -1]) {
    const winRearSide = addPart(root, cache.getBoxGeo(0.04, 0.48, 0.68), glassMat, [s * 0.55, 1.66, -0.62]);
    tagWindow(winRearSide, s > 0 ? 'Window_RL' : 'Window_RR');
  }
  // Signature Cessna 172 Omni-Vision rear window
  const winRear = addPart(
    root,
    createBubbleCanopy(
      'c172_omni',
      [
        { z: -1.48, yBase: 1.48, rx: 0.44, ry: 0.08, squareness: 0.4 },
        { z: -1.0, yBase: 1.42, rx: 0.52, ry: 0.52, squareness: 0.45 },
      ],
      10
    ),
    glassMat
  );
  tagWindow(winRear, 'Window_Rear');

  // Hinged port Door_FL at front hinge edge (+X = left, extends toward -Z so -angle swings outward toward +X)
  const doorFL = new THREE.Group();
  doorFL.name = 'Door_FL';
  doorFL.position.set(0.61, 1.08, 0.68);
  doorFL.userData.hingeSide = 'left';
  doorFL.userData.maxOpenAngle = 1.02;
  tagDetachable(doorFL);
  // Lower solid door skin (with crimson stripe continuation)
  addPart(doorFL, cache.getBoxGeo(0.045, 0.52, 0.92), whiteMat, [0, 0.02, -0.46]);
  addPart(doorFL, cache.getBoxGeo(0.052, 0.12, 0.92), stripeMat, [0.004, 0.04, -0.46], undefined, undefined, false);
  // Door window frame & shatterable Window_FL
  const winFL = addPart(doorFL, cache.getBoxGeo(0.036, 0.54, 0.84), glassMat, [-0.008, 0.56, -0.46]);
  tagWindow(winFL, 'Window_FL');
  addPart(doorFL, cache.getBoxGeo(0.04, 0.045, 0.92), whiteMat, [0, 0.85, -0.46], undefined, undefined, false);
  addPart(doorFL, cache.getBoxGeo(0.04, 0.58, 0.045), whiteMat, [0, 0.56, -0.02], undefined, undefined, false);
  addPart(doorFL, cache.getBoxGeo(0.04, 0.58, 0.045), whiteMat, [0, 0.56, -0.9], undefined, undefined, false);
  root.add(doorFL);
  pivots.doors.Door_FL = doorFL;

  // High rectangular-tapered cambered airfoil wing (NACA 2412 look, iconic Skyhawk planform)
  const wingPort: WingSection[] = [
    { x: 0.0, y: 2.04, z: 0.72, chord: 1.34, thickness: 0.18, camber: 0.038 },
    { x: 2.15, y: 2.08, z: 0.72, chord: 1.34, thickness: 0.17, camber: 0.036 },
    { x: 4.32, y: 2.14, z: 0.64, chord: 0.96, thickness: 0.12, camber: 0.024 },
  ];
  addMirroredAirfoil(root, 'c172_wing', wingPort, whiteMat, 10, true);
  // Crimson wingtip fairings & wing stripe
  for (const s of [1, -1]) {
    addPart(root, cache.getSphereGeo(0.11, 10, 8), stripeMat, [s * 4.34, 2.14, 0.16], undefined, [0.85, 0.72, 4.4]);
    addPart(root, cache.getBoxGeo(0.42, 0.17, 1.24), stripeMat, [s * 2.8, 2.1, 0.06], undefined, undefined, false);

    // Angled aerodynamic diagonal wing strut (named WingBrace so gear regex excludes it)
    const pBot = new THREE.Vector3(s * 0.52, 0.84, 0.18);
    const pTop = new THREE.Vector3(s * 2.28, 2.04, 0.24);
    const dir = new THREE.Vector3().subVectors(pTop, pBot);
    const len = dir.length();
    const brace = addPart(
      root,
      cache.getBoxGeo(0.042, len, 0.088),
      whiteMat,
      [(pBot.x + pTop.x) * 0.5, (pBot.y + pTop.y) * 0.5, (pBot.z + pTop.z) * 0.5]
    );
    brace.name = `WingBrace_${s > 0 ? 'L' : 'R'}`;
    brace.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  }

  // Swept dorsal-fillet vertical fin (signature Cessna 172 tail!) + horizontal stabilizer
  const vtailGeo = createSweptAirfoilWing(
    'c172_vtail',
    [
      { x: 0, y: 1.44, z: -1.62, chord: 1.98, thickness: 0.14 },
      { x: 0, y: 1.72, z: -2.28, chord: 1.38, thickness: 0.12 },
      { x: 0, y: 2.78, z: -3.02, chord: 0.74, thickness: 0.075 },
    ],
    8
  );
  tagDetachable(addPart(root, vtailGeo, whiteMat));
  addPart(root, cache.getBoxGeo(0.13, 0.92, 0.36), stripeMat, [0, 2.34, -3.12], [-0.58, 0, 0], undefined, false);
  addPart(root, cache.getBoxGeo(0.14, 0.86, 0.09), goldMat, [0, 2.28, -2.92], [-0.58, 0, 0], undefined, false);

  addMirroredAirfoil(
    root,
    'c172_hstab',
    [
      { x: 0.08, y: 1.42, z: -2.68, chord: 0.92, thickness: 0.09 },
      { x: 1.56, y: 1.42, z: -2.86, chord: 0.74, thickness: 0.07 },
    ],
    whiteMat,
    8,
    true
  );

  // Nose-mounted spinning 2-blade metal propeller with polished chrome spinner cone
  addPropellerPivot(root, cache, pivots, 'Propeller_Nose', [0, 1.19, 2.98], 0.88, 2, chromeMat);

  // Fixed tricycle landing gear with streamlined wheel pants/fairings resting at y = 0
  addLandingGear(root, cache, { name: 'LandingGear_Nose', x: 0, z: 2.08, topY: 0.9, wheelRadius: 0.18, wheelWidth: 0.12, wheelPantMat: whiteMat, strutColor: 0xdce1e8, addLandingLight: true, pivots, lightName: 'Headlight_L' });
  addLandingGear(root, cache, { name: 'LandingGear_L', x: 1.08, z: -0.14, topY: 0.84, topOffsetX: -0.56, wheelRadius: 0.21, wheelWidth: 0.14, wheelPantMat: whiteMat, strutColor: 0xf5f7fa });
  addLandingGear(root, cache, { name: 'LandingGear_R', x: -1.08, z: -0.14, topY: 0.84, topOffsetX: 0.56, wheelRadius: 0.21, wheelWidth: 0.14, wheelPantMat: whiteMat, strutColor: 0xf5f7fa });

  addWingtipNavLights(root, cache, 4.38, 2.14, 0.36, 0.08, [0, 2.8, -3.42]);
}

// ---------------------------------------------------------------------------
// 7. Cargo Turboprop -> C-17 Globemaster III
// ---------------------------------------------------------------------------

function buildCargoTurboprop(
  root: THREE.Group,
  cache: SharedAssetCache,
  pivots: AssetPivots,
  paintHex: number
): void {
  const bodyMat = cache.getPaint(paintHex, 0.56, 0.12); // Matte AMC tactical gray
  const wingMat = cache.getPaint(0x636b6e, 0.58, 0.1);
  const darkMat = cache.getMetal(0x23282e, 0.48, 0.72);
  const stripeMat = cache.getPaint(0x30363c, 0.55, 0.15);
  const glassMat = cache.getGlass(0x162e40, 0.36);

  const y = 2.78;

  // Massive broad-shouldered C-17 fuselage with upswept beaver-tail ramp & cockpit cutout
  const fuseStations: FuselageStation[] = [
    { z: -13.6, yCenter: y + 1.55, rx: 0.36, ryTop: 0.34, ryBot: 0.22, squareness: 0.35 },
    { z: -10.8, yCenter: y + 1.05, rx: 1.28, ryTop: 1.15, ryBot: 0.62, squareness: 0.42, flatBottom: 0.88 },
    { z: -7.2, yCenter: y + 0.42, rx: 1.88, ryTop: 1.72, ryBot: 1.18, squareness: 0.42, flatBottom: 0.92 },
    { z: -4.2, yCenter: y + 0.05, rx: 2.04, ryTop: 1.98, ryBot: 1.68, squareness: 0.36, flatBottom: 0.95 },
    { z: 5.6, yCenter: y + 0.05, rx: 2.04, ryTop: 1.98, ryBot: 1.68, squareness: 0.36, flatBottom: 0.95 },
    { z: 7.25, yCenter: y - 0.02, rx: 1.88, ryTop: 1.84, ryBot: 1.56, squareness: 0.32, flatBottom: 0.88 },
    { z: 7.55, yCenter: y - 0.06, rx: 1.8, ryTop: 0.44, ryBot: 1.48, squareness: 0.3, flatBottom: 0.85, flatTop: 0.92 },
    { z: 9.15, yCenter: y - 0.18, rx: 1.32, ryTop: 0.34, ryBot: 1.15, squareness: 0.26, flatBottom: 0.78, flatTop: 0.92 },
    { z: 10.1, yCenter: y - 0.34, rx: 0.82, ryTop: 0.62, ryBot: 0.72, squareness: 0.18 },
    { z: 10.65, yCenter: y - 0.42, rx: 0.24, ryTop: 0.22, ryBot: 0.22 },
  ];
  addPart(root, createLoftedFuselage('c17_fuse', fuseStations, 22), bodyMat);

  // Broad upper flight-deck brow roof bridging above the cockpit visor
  const browStations: FuselageStation[] = [
    { z: 7.1, yCenter: y + 1.04, rx: 1.78, ryTop: 0.82, ryBot: 0.08, flatBottom: 0.9 },
    { z: 8.15, yCenter: y + 1.02, rx: 1.42, ryTop: 0.54, ryBot: 0.06, flatBottom: 0.9 },
    { z: 8.95, yCenter: y + 0.94, rx: 0.86, ryTop: 0.18, ryBot: 0.05 },
  ];
  addPart(root, createLoftedFuselage('c17_brow', browStations, 16), bodyMat);

  // Upswept beaver-tail rear cargo ramp seam & twin hydraulic actuator fairings
  addPart(root, cache.getBoxGeo(2.45, 0.08, 4.4), darkMat, [0, y - 0.42, -8.2], [-0.34, 0, 0], undefined, false);
  for (const s of [1, -1]) {
    addPart(root, cache.getCylinderGeo(0.14, 0.16, 2.8, 8), stripeMat, [s * 1.18, y - 0.28, -7.8], [Math.PI / 2 - 0.34, 0, 0], undefined, false);
  }

  // Flared lower main landing gear sponsons hugging the fuselage sides
  const sponsonGeo = createLoftedFuselage(
    'c17_sponson',
    [
      { z: -4.2, yCenter: 0, rx: 0.12, ryTop: 0.22, ryBot: 0.18 },
      { z: -2.4, yCenter: 0, rx: 0.72, ryTop: 0.68, ryBot: 0.48, squareness: 0.62, flatBottom: 0.95 },
      { z: 1.6, yCenter: 0, rx: 0.72, ryTop: 0.68, ryBot: 0.48, squareness: 0.62, flatBottom: 0.95 },
      { z: 3.4, yCenter: 0, rx: 0.12, ryTop: 0.22, ryBot: 0.18 },
    ],
    14
  );
  for (const s of [1, -1]) {
    addPart(root, sponsonGeo, bodyMat, [s * 2.02, y - 1.02, 0]);
  }

  // Glowing 4-MFD glass cockpit + dual HUDs
  createMfdFlightDeck(root, cache, {
    center: [0, y + 0.34, 8.15],
    scale: 1.02,
    layout: 'dual',
    hasHud: true,
    controlType: 'stick',
    mfdCount: 4,
    mfdPalette: 'airliner',
    seatSpacing: 0.96,
  });

  // Broad C-17 flight-deck visor glazing + heavy tactical mullions
  const visorStations: CanopyStation[] = [
    { z: 7.58, yBase: y + 0.28, rx: 1.76, ry: 0.84, squareness: 0.35 },
    { z: 8.38, yBase: y + 0.24, rx: 1.56, ry: 0.82, squareness: 0.35 },
    { z: 9.15, yBase: y + 0.16, rx: 1.28, ry: 0.76, squareness: 0.3 },
    { z: 9.58, yBase: y + 0.12, rx: 0.86, ry: 0.32, squareness: 0.22 },
  ];
  const visor = addPart(root, createBubbleCanopy('c17_visor', visorStations, 16), glassMat);
  tagWindow(visor, 'Window_Cockpit');
  addPart(root, cache.getBoxGeo(0.11, 0.76, 0.11), bodyMat, [0, y + 0.62, 9.36], [-0.42, 0, 0], undefined, false);
  for (const s of [1, -1]) {
    addPart(root, cache.getBoxGeo(0.1, 0.72, 0.1), bodyMat, [s * 0.76, y + 0.64, 9.05], [-0.36, s * -0.45, 0], undefined, false);
    addPart(root, cache.getBoxGeo(0.1, 0.68, 0.1), bodyMat, [s * 1.38, y + 0.66, 8.28], [-0.14, 0, 0], undefined, false);
  }

  // High-mounted swept ANHEDRAL airfoil wings with canted upward winglets
  const wingPort: WingSection[] = [
    { x: 0.0, y: y + 1.82, z: 2.95, chord: 5.4, thickness: 0.68, camber: 0.075 },
    { x: 4.8, y: y + 1.54, z: 1.35, chord: 4.15, thickness: 0.5, camber: 0.058 },
    { x: 9.4, y: y + 1.28, z: -0.25, chord: 3.05, thickness: 0.36, camber: 0.042 },
    { x: 13.15, y: y + 1.04, z: -1.62, chord: 1.98, thickness: 0.22, camber: 0.02 },
    { x: 13.95, y: y + 2.65, z: -2.42, chord: 1.12, thickness: 0.12 },
  ];
  addMirroredAirfoil(root, 'c17_wing', wingPort, wingMat, 10, true);

  // Four underwing high-bypass Pratt & Whitney F117 turbofans on forward-cantilevered pylons
  const engines: Array<{ name: string; x: number; yOff: number; z: number }> = [
    { name: 'Propeller_1', x: 8.85, yOff: 0.32, z: 1.05 },
    { name: 'Propeller_2', x: 4.85, yOff: 0.54, z: 2.45 },
    { name: 'Propeller_3', x: -4.85, yOff: 0.54, z: 2.45 },
    { name: 'Propeller_4', x: -8.85, yOff: 0.32, z: 1.05 },
  ];
  for (const eng of engines) {
    const ey = y + eng.yOff;
    const wingYAtX = Math.abs(eng.x) > 6 ? y + 1.32 : y + 1.54;
    addPart(
      root,
      createSweptAirfoilWing(
        `c17_pylon_${eng.name}`,
        [
          { x: eng.x, y: ey + 0.55, z: eng.z + 0.65, chord: 2.6, thickness: 0.28 },
          { x: eng.x, y: wingYAtX, z: eng.z - 0.15, chord: 2.95, thickness: 0.36 },
        ],
        6
      ),
      wingMat
    );
    const { group: engGrp, fanPivot } = buildTurbofanPod(root, cache, {
      keyPrefix: 'c17_f117',
      pos: [eng.x, ey, eng.z],
      length: 3.15,
      rInlet: 0.78,
      rMax: 0.84,
      rExhaust: 0.7,
      cowlMat: bodyMat,
      fanPivotName: eng.name,
      bladeCount: 12,
      segs: 18,
    });
    tagDetachable(engGrp);
    pivots.propellers.push(fanPivot);
  }

  // Iconic towering swept high T-tail with aerodynamic bullet fairing at cruciform junction
  const vtailGeo = createSweptAirfoilWing(
    'c17_vtail',
    [
      { x: 0, y: y + 1.55, z: -8.65, chord: 4.85, thickness: 0.48 },
      { x: 0, y: y + 4.45, z: -10.85, chord: 3.95, thickness: 0.38 },
      { x: 0, y: y + 7.45, z: -13.15, chord: 3.15, thickness: 0.3 },
    ],
    10
  );
  tagDetachable(addPart(root, vtailGeo, bodyMat));
  // AMC squadron dark tail flash
  addPart(root, cache.getBoxGeo(0.36, 0.55, 3.05), stripeMat, [0, y + 6.45, -13.95], [0, 0, 0], undefined, false);
  // T-tail junction bullet fairing
  addPart(root, cache.getSphereGeo(0.46, 12, 8), bodyMat, [0, y + 7.48, -14.65], undefined, [0.95, 0.88, 4.4]);
  // High horizontal stabilizer atop T-tail (swept with subtle anhedral)
  addMirroredAirfoil(
    root,
    'c17_hstab',
    [
      { x: 0.0, y: y + 7.48, z: -12.95, chord: 3.05, thickness: 0.28 },
      { x: 3.45, y: y + 7.36, z: -14.35, chord: 2.22, thickness: 0.2 },
      { x: 6.45, y: y + 7.22, z: -15.65, chord: 1.32, thickness: 0.12 },
    ],
    wingMat,
    8,
    true
  );

  // Rugged tricycle gear (dual nose + tandem bogie main units inside sponsons, within AIRCRAFT_GEAR_BOUNDS)
  addLandingGear(root, cache, { name: 'LandingGear_Nose', x: 0, z: 7.25, topY: 1.3, wheelRadius: 0.42, wheelWidth: 0.26, config: 'dual', addLandingLight: true, pivots, lightName: 'Headlight_L' });
  addLandingGear(root, cache, { name: 'LandingGear_LF', x: 1.98, z: 0.65, topY: 1.32, wheelRadius: 0.52, wheelWidth: 0.28, config: 'dual' });
  addLandingGear(root, cache, { name: 'LandingGear_LR', x: 1.98, z: -1.15, topY: 1.32, wheelRadius: 0.52, wheelWidth: 0.28, config: 'dual' });
  addLandingGear(root, cache, { name: 'LandingGear_RF', x: -1.98, z: 0.65, topY: 1.32, wheelRadius: 0.52, wheelWidth: 0.28, config: 'dual' });
  addLandingGear(root, cache, { name: 'LandingGear_RR', x: -1.98, z: -1.15, topY: 1.32, wheelRadius: 0.52, wheelWidth: 0.28, config: 'dual' });

  addWingtipNavLights(root, cache, 13.85, y + 2.35, -2.28, 0.18, [0, y + 7.52, -16.65]);
}

// ---------------------------------------------------------------------------
// 8. Attack Helicopter -> AH-64D/E Apache Longbow
// ---------------------------------------------------------------------------

function buildAttackHeli(
  root: THREE.Group,
  cache: SharedAssetCache,
  pivots: AssetPivots,
  paintHex: number
): void {
  const bodyMat = cache.getPaint(paintHex, 0.6, 0.08); // Matte CARC helo drab green
  const darkMat = cache.getMetal(0x1e2226, 0.48, 0.78);
  const ordnanceMat = cache.getPaint(0x2d322b, 0.52, 0.14);
  const missileMat = cache.getMetal(0x181b1e, 0.36, 0.72);
  const yellowMat = cache.getEmissive(0xf2c21a, 0.9);
  const glassMat = cache.getGlass(0x1a303a, 0.36);

  const y = 1.62;

  // Narrow faceted angular gunship lofted fuselage (stepped flat cockpit sills)
  const fuseStations: FuselageStation[] = [
    { z: -2.4, yCenter: y + 0.1, rx: 0.64, ryTop: 0.72, ryBot: 0.44, squareness: 0.68, flatBottom: 0.9 },
    { z: -0.2, yCenter: y + 0.04, rx: 0.76, ryTop: 0.88, ryBot: 0.56, squareness: 0.72, flatBottom: 0.92 },
    { z: 0.55, yCenter: y + 0.02, rx: 0.74, ryTop: 0.82, ryBot: 0.54, squareness: 0.72, flatBottom: 0.92 },
    { z: 0.82, yCenter: y - 0.02, rx: 0.68, ryTop: 0.42, ryBot: 0.54, squareness: 0.75, flatBottom: 0.92, flatTop: 0.96 },
    { z: 2.25, yCenter: y - 0.06, rx: 0.62, ryTop: 0.38, ryBot: 0.52, squareness: 0.75, flatBottom: 0.92, flatTop: 0.96 },
    { z: 2.55, yCenter: y - 0.1, rx: 0.58, ryTop: 0.24, ryBot: 0.48, squareness: 0.75, flatBottom: 0.92, flatTop: 0.96 },
    { z: 4.1, yCenter: y - 0.16, rx: 0.5, ryTop: 0.22, ryBot: 0.42, squareness: 0.72, flatBottom: 0.88, flatTop: 0.95 },
    { z: 4.95, yCenter: y - 0.2, rx: 0.4, ryTop: 0.22, ryBot: 0.32, squareness: 0.68 },
  ];
  addPart(root, createLoftedFuselage('ah64_fuse', fuseStations, 16), bodyMat);

  // Tapered angular tail boom (z = -9.6..-2.1)
  const boomStations: FuselageStation[] = [
    { z: -9.55, yCenter: y + 0.36, rx: 0.18, ryTop: 0.28, ryBot: 0.2, squareness: 0.65 },
    { z: -6.2, yCenter: y + 0.24, rx: 0.34, ryTop: 0.46, ryBot: 0.32, squareness: 0.68 },
    { z: -2.15, yCenter: y + 0.12, rx: 0.58, ryTop: 0.68, ryBot: 0.42, squareness: 0.68 },
  ];
  addPart(root, createLoftedFuselage('ah64_boom', boomStations, 12), bodyMat);

  // Cheek EFABS (Extended Forward Avionics Bays) sponsons flanking cockpit
  const efabsGeo = createLoftedFuselage(
    'ah64_efabs',
    [
      { z: -0.6, yCenter: 0, rx: 0.18, ryTop: 0.26, ryBot: 0.22, squareness: 0.78 },
      { z: 1.8, yCenter: 0, rx: 0.28, ryTop: 0.28, ryBot: 0.24, squareness: 0.82 },
      { z: 3.45, yCenter: 0, rx: 0.24, ryTop: 0.24, ryBot: 0.2, squareness: 0.82 },
      { z: 4.35, yCenter: 0, rx: 0.06, ryTop: 0.14, ryBot: 0.12, squareness: 0.75 },
    ],
    12
  );
  for (const s of [1, -1]) {
    addPart(root, efabsGeo, bodyMat, [s * 0.78, y - 0.18, 0]);
  }

  // Twin high-mounted T700 turboshaft engine nacelles + angled Black Hole IR exhaust suppressors
  const t700Geo = createLoftedFuselage(
    'ah64_t700',
    [
      { z: -1.85, yCenter: 0, rx: 0.34, ryTop: 0.32, ryBot: 0.28, squareness: 0.55 },
      { z: -0.1, yCenter: 0, rx: 0.38, ryTop: 0.36, ryBot: 0.32, squareness: 0.55 },
      { z: 1.15, yCenter: 0, rx: 0.28, ryTop: 0.26, ryBot: 0.24, squareness: 0.48 },
    ],
    14
  );
  for (const s of [1, -1]) {
    const eng = addPart(root, t700Geo, bodyMat, [s * 0.96, y + 0.56, 0]);
    tagDetachable(eng);
    // Forward particle-separator intake & dark plug
    addPart(root, cache.getCylinderGeo(0.24, 0.24, 0.14, 10), darkMat, [s * 0.96, y + 0.56, 1.16], [Math.PI / 2, 0, 0], undefined, false);
    // Side-slotted Black Hole IR suppressor box
    addPart(root, cache.getBoxGeo(0.42, 0.28, 0.95), darkMat, [s * 1.16, y + 0.56, -1.38], [0, s * -0.18, 0]);
    addPart(root, cache.getBoxGeo(0.08, 0.18, 0.72), cache.getMetal(0x0c0e11, 0.85, 0.2), [s * 1.37, y + 0.56, -1.42], [0, s * -0.18, 0], undefined, false);
  }

  // Stepped tandem illuminated MFD flight decks (front gunner + raised rear pilot)
  createMfdFlightDeck(root, cache, {
    center: [0, y + 0.08, 2.38],
    scale: 0.78,
    layout: 'tandem',
    hasHud: true,
    controlType: 'stick',
    mfdCount: 3,
    mfdPalette: 'military',
    tandemSpacing: 1.68,
    tandemStepY: 0.36,
    ejectionSeats: false,
  });

  // Iconic flat-pane armored tandem canopy (front gunner + raised rear pilot)
  const frontCanopy = addPart(
    root,
    createBubbleCanopy(
      'ah64_canopy_f',
      [
        { z: 2.35, yBase: y + 0.12, rx: 0.58, ry: 0.68, squareness: 0.82 },
        { z: 3.45, yBase: y + 0.08, rx: 0.54, ry: 0.56, squareness: 0.82 },
        { z: 4.25, yBase: y + 0.02, rx: 0.44, ry: 0.2, squareness: 0.78 },
      ],
      6
    ),
    glassMat
  );
  tagWindow(frontCanopy, 'Window_Canopy_Front');

  const rearCanopy = addPart(
    root,
    createBubbleCanopy(
      'ah64_canopy_r',
      [
        { z: 0.65, yBase: y + 0.34, rx: 0.66, ry: 0.68, squareness: 0.82 },
        { z: 1.85, yBase: y + 0.34, rx: 0.62, ry: 0.68, squareness: 0.82 },
        { z: 2.48, yBase: y + 0.22, rx: 0.58, ry: 0.6, squareness: 0.82 },
      ],
      6
    ),
    glassMat
  );
  tagWindow(rearCanopy, 'Window_Canopy_Rear');

  // Heavy angular armored canopy frame struts & flat armored top roof
  addPart(root, cache.getBoxGeo(1.16, 0.08, 1.35), bodyMat, [0, y + 1.02, 1.28]);
  addPart(root, cache.getBoxGeo(1.18, 0.09, 0.12), darkMat, [0, y + 0.84, 2.38]);
  addPart(root, cache.getBoxGeo(0.98, 0.08, 0.1), darkMat, [0, y + 0.64, 3.45]);
  for (const s of [1, -1]) {
    addPart(root, cache.getBoxGeo(0.08, 0.68, 0.08), darkMat, [s * 0.54, y + 0.68, 2.15], [-0.42, 0, s * 0.08]);
    addPart(root, cache.getBoxGeo(0.08, 0.58, 0.08), darkMat, [s * 0.48, y + 0.4, 3.85], [-0.72, 0, s * 0.08]);
  }
  // Wire-strike cutter blades above and below cockpit
  addPart(root, cache.getBoxGeo(0.04, 0.42, 0.24), darkMat, [0, y + 1.2, 1.65], [-0.45, 0, 0], undefined, false);

  // Hinged side canopy Door_FL (port +X rear pilot hatch)
  const doorFL = new THREE.Group();
  doorFL.name = 'Door_FL';
  doorFL.position.set(0.64, y + 0.36, 2.15);
  doorFL.userData.hingeSide = 'left';
  doorFL.userData.maxOpenAngle = 1.02;
  tagDetachable(doorFL);
  const doorGlass = addPart(doorFL, cache.getBoxGeo(0.04, 0.56, 0.96), glassMat, [0.02, 0.3, -0.48], [0, 0, 0.08]);
  tagWindow(doorGlass, 'Window_FL');
  addPart(doorFL, cache.getBoxGeo(0.055, 0.055, 0.98), darkMat, [0.04, 0.6, -0.48], undefined, undefined, false);
  addPart(doorFL, cache.getBoxGeo(0.055, 0.62, 0.055), darkMat, [0.02, 0.3, -0.02], undefined, undefined, false);
  addPart(doorFL, cache.getBoxGeo(0.055, 0.62, 0.055), darkMat, [0.02, 0.3, -0.94], undefined, undefined, false);
  root.add(doorFL);
  pivots.doors.Door_FL = doorFL;

  // Nose-mounted TADS/PNVS twin-turret targeting sensor pod with glowing emerald/amber optics
  addPart(root, cache.getBoxGeo(0.66, 0.34, 0.48), darkMat, [0, y - 0.16, 5.18]);
  addPart(root, cache.getSphereGeo(0.11, 10, 8), cache.getEmissive(0x28ff88, 1.35), [0.16, y - 0.16, 5.42], undefined, undefined, false, false);
  addPart(root, cache.getSphereGeo(0.1, 10, 8), cache.getEmissive(0xffa020, 1.35), [-0.16, y - 0.16, 5.42], undefined, undefined, false, false);
  // Upper PNVS night-vision dome
  addPart(root, cache.getCylinderGeo(0.17, 0.19, 0.24, 10), darkMat, [0, y + 0.12, 5.14]);
  addPart(root, cache.getSphereGeo(0.09, 8, 6), cache.getEmissive(0x38d8ff, 1.25), [0, y + 0.14, 5.31], undefined, undefined, false, false);

  // Under-nose M230 30mm chain gun (Cannon_Barrel pivot extending +Z)
  const chinGun = new THREE.Group();
  chinGun.name = 'Cannon_Barrel';
  chinGun.position.set(0, y - 0.66, 3.35);
  addPart(chinGun, cache.getCylinderGeo(0.28, 0.22, 0.18, 10), darkMat, [0, 0.18, -0.1]);
  addPart(chinGun, cache.getBoxGeo(0.32, 0.26, 0.78), darkMat, [0, 0, 0]);
  addPart(chinGun, cache.getCylinderGeo(0.048, 0.068, 1.72, 8), darkMat, [0, -0.02, 1.02], [Math.PI / 2, 0, 0]);
  // Muzzle flash suppressor & recoil shroud
  addPart(chinGun, cache.getCylinderGeo(0.072, 0.072, 0.18, 8), darkMat, [0, -0.02, 1.88], [Math.PI / 2, 0, 0]);
  root.add(chinGun);
  pivots.cannonBarrel = chinGun;

  // Anhedral airfoil stub wings with 19-tube Hydra rocket pods + quad AGM-114 Hellfire racks + jammer pods
  addMirroredAirfoil(
    root,
    'ah64_stubwing',
    [
      { x: 0.72, y: y - 0.02, z: 1.15, chord: 1.38, thickness: 0.2 },
      { x: 2.88, y: y - 0.34, z: 0.85, chord: 0.96, thickness: 0.13 },
    ],
    bodyMat,
    8,
    true
  );
  for (const s of [1, -1]) {
    // Wingtip ASE jammer pod
    addPart(root, cache.getCylinderGeo(0.09, 0.1, 1.15, 8), darkMat, [s * 2.94, y - 0.34, 0.35], [Math.PI / 2, 0, 0]);
    // Inner pylon + 19-tube Hydra 70 rocket pod
    addPart(root, cache.getBoxGeo(0.14, 0.28, 0.9), darkMat, [s * 1.52, y - 0.26, 0.45]);
    addPart(root, cache.getCylinderGeo(0.28, 0.28, 1.58, 12), ordnanceMat, [s * 1.52, y - 0.56, 0.58], [Math.PI / 2, 0, 0]);
    addPart(root, cache.getCylinderGeo(0.24, 0.24, 0.08, 12), darkMat, [s * 1.52, y - 0.56, 1.38], [Math.PI / 2, 0, 0], undefined, false);
    // Outer pylon + quad AGM-114 Hellfire M299 2x2 launcher rack (4 missiles per side!)
    addPart(root, cache.getBoxGeo(0.16, 0.48, 1.05), darkMat, [s * 2.38, y - 0.48, 0.48]);
    for (const dx of [-0.14, 0.14]) {
      for (const dy of [-0.38, -0.66]) {
        const mx = s * 2.38 + dx;
        const my = y + dy;
        addPart(root, cache.getCylinderGeo(0.068, 0.068, 1.62, 8), missileMat, [mx, my, 0.62], [Math.PI / 2, 0, 0]);
        addPart(root, cache.getSphereGeo(0.065, 8, 6), glassMat, [mx, my, 1.44], undefined, undefined, false, false);
        addPart(root, cache.getCylinderGeo(0.072, 0.072, 0.06, 8), yellowMat, [mx, my, 1.15], [Math.PI / 2, 0, 0], undefined, false, false);
      }
    }
  }

  // Swept vertical tail fin + low-mounted all-moving stabilator
  tagDetachable(
    addPart(
      root,
      createSweptAirfoilWing(
        'ah64_vtail',
        [
          { x: 0, y: y + 0.36, z: -8.35, chord: 1.42, thickness: 0.2 },
          { x: 0, y: y + 2.22, z: -9.38, chord: 0.86, thickness: 0.12 },
        ],
        8
      ),
      bodyMat
    )
  );
  addMirroredAirfoil(
    root,
    'ah64_stab',
    [
      { x: 0.12, y: y + 0.28, z: -8.85, chord: 0.72, thickness: 0.1 },
      { x: 1.48, y: y + 0.24, z: -8.98, chord: 0.56, thickness: 0.08 },
    ],
    bodyMat,
    8,
    true
  );

  // Main rotor mast + 4-blade swept airfoil Rotor_Main (rotates around Y) + Longbow AN/APG-78 radar dome!
  addPart(root, cache.getCylinderGeo(0.24, 0.34, 0.88, 12), darkMat, [0, y + 1.32, 0.05]);
  const rotorMain = new THREE.Group();
  rotorMain.name = 'Rotor_Main';
  rotorMain.position.set(0, y + 1.78, 0.05);
  tagDetachable(rotorMain);
  addPart(rotorMain, cache.getCylinderGeo(0.46, 0.46, 0.24, 12), darkMat, [0, 0, 0]);
  const mainBladeGeo = createSweptAirfoilWing(
    'ah64_mblade',
    [
      { x: 0.42, y: 0, z: 0.16, chord: 0.34, thickness: 0.055 },
      { x: 5.55, y: 0, z: 0.16, chord: 0.34, thickness: 0.05 },
      { x: 6.35, y: 0, z: -0.04, chord: 0.28, thickness: 0.04 }, // swept tip!
    ],
    6
  );
  for (let i = 0; i < 4; i++) {
    const holder = new THREE.Group();
    holder.rotation.y = (i / 4) * Math.PI * 2;
    addPart(holder, mainBladeGeo, darkMat, [0, 0, 0], [0.06, 0, 0]);
    rotorMain.add(holder);
  }
  root.add(rotorMain);
  pivots.rotorMain = rotorMain;

  // Mast-mounted Longbow AN/APG-78 fire-control radar dome (stationary atop hub on real Apache)
  addPart(root, cache.getCylinderGeo(0.11, 0.14, 0.38, 10), darkMat, [0, y + 2.08, 0.05]);
  const longbowGeo = createExtrudedProfile(
    'ah64_longbow',
    [
      [0.62, 0.18],
      [0.18, 0.62],
      [-0.18, 0.62],
      [-0.62, 0.18],
      [-0.62, -0.18],
      [-0.18, -0.62],
      [0.18, -0.62],
      [0.62, -0.18],
    ],
    0.34,
    0.06,
    0.06,
    2
  );
  addPart(root, longbowGeo, bodyMat, [0, y + 2.42, 0.05], [Math.PI / 2, 0, 0]);
  addPart(root, cache.getCylinderGeo(0.66, 0.66, 0.08, 16), darkMat, [0, y + 2.42, 0.05], undefined, undefined, false);

  // Scissor-angled 4-blade tail rotor (Rotor_Tail, rotates around X — 60°/120° quiet-scissor X-angle!)
  const rotorTail = new THREE.Group();
  rotorTail.name = 'Rotor_Tail';
  rotorTail.position.set(0.32, y + 1.82, -9.55);
  tagDetachable(rotorTail);
  addPart(rotorTail, cache.getCylinderGeo(0.14, 0.14, 0.36, 10), darkMat, [-0.1, 0, 0], [0, 0, Math.PI / 2]);
  const tailBladeGeo = cache.getBoxGeo(0.036, 1.56, 0.17);
  // Two 2-blade pairs offset laterally and angled at 0° and 60° (iconic Apache 60°/120° scissor!)
  addPart(rotorTail, tailBladeGeo, darkMat, [0.0, 0, 0], [0, 0, 0]);
  addPart(rotorTail, tailBladeGeo, darkMat, [0.09, 0, 0], [Math.PI / 3, 0, 0]);
  root.add(rotorTail);
  pivots.rotorTail = rotorTail;

  // Conventional Apache tailwheel wheeled landing gear resting strictly at y = 0!
  const rubberMat = cache.getRubber();
  const rimMat = cache.getMetal(0x4a5048, 0.4, 0.72);
  for (const s of [1, -1]) {
    // Trailing-arm main gear beam from lower cheek sponson down to wheel axle
    addPart(root, cache.getBoxGeo(0.16, 0.18, 0.92), bodyMat, [s * 0.92, 0.74, 2.02], [-0.58, s * -0.18, 0]);
    // Main gear oleo damper strut
    addPart(root, cache.getCylinderGeo(0.055, 0.055, 0.78, 8), darkMat, [s * 0.96, 0.88, 1.72], [0, 0, s * -0.32]);
    // Main tire (radius 0.34 resting at y = 0)
    addPart(root, cache.getCylinderGeo(0.34, 0.34, 0.24, 14), rubberMat, [s * 1.12, 0.34, 1.85], [0, 0, Math.PI / 2]);
    addPart(root, cache.getCylinderGeo(0.16, 0.16, 0.26, 10), rimMat, [s * 1.12, 0.34, 1.85], [0, 0, Math.PI / 2], undefined, false);
  }
  // Aft tailwheel fork & tire resting at y = 0
  addPart(root, cache.getCylinderGeo(0.045, 0.045, 1.62, 8), darkMat, [0, 0.96, -9.28], [0.12, 0, 0]);
  addPart(root, cache.getCylinderGeo(0.17, 0.17, 0.12, 12), rubberMat, [0, 0.17, -9.35], [0, 0, Math.PI / 2]);
  addPart(root, cache.getCylinderGeo(0.08, 0.08, 0.13, 8), rimMat, [0, 0.17, -9.35], [0, 0, Math.PI / 2], undefined, false);

  addWingtipNavLights(root, cache, 2.98, y - 0.34, 0.65, 0.09, [0, y + 2.28, -10.18]);
}

// ---------------------------------------------------------------------------
// Entry Point & Default Colors
// ---------------------------------------------------------------------------

const DEFAULT_AIRCRAFT_COLORS: Record<AircraftId, number> = {
  stealth_fighter: 0x4f5a66,
  vtol_jumpjet: 0x3b434d,
  carrier_fighter: 0x7c8793,
  airliner: 0xf4f6fa,
  business_jet: 0xf7f8fb,
  stunt_plane: 0xc81d25,
  cargo_turboprop: 0x6b7370,
  attack_heli: 0x373e34,
};

export function buildProceduralAircraft(
  id: AircraftId,
  cache: SharedAssetCache,
  paintOverride?: number
): LoadedVehicleAsset {
  const root = new THREE.Group();
  root.name = `aircraft_${id}`;
  const pivots = createEmptyPivots();
  const color = paintOverride ?? DEFAULT_AIRCRAFT_COLORS[id];

  switch (id) {
    case 'stealth_fighter':
      buildStealthFighter(root, cache, pivots, color);
      break;
    case 'vtol_jumpjet':
      buildVtolJumpjet(root, cache, pivots, color);
      break;
    case 'carrier_fighter':
      buildCarrierFighter(root, cache, pivots, color);
      break;
    case 'airliner':
      buildAirliner(root, cache, pivots, color);
      break;
    case 'business_jet':
      buildBusinessJet(root, cache, pivots, color);
      break;
    case 'stunt_plane':
      buildStuntPlane(root, cache, pivots, color);
      break;
    case 'cargo_turboprop':
      buildCargoTurboprop(root, cache, pivots, color);
      break;
    case 'attack_heli':
      buildAttackHeli(root, cache, pivots, color);
      break;
  }

  return {
    id,
    root,
    pivots,
    source: 'procedural',
  };
}
