import * as THREE from 'three';
import {
  createEmptyPivots,
  type AssetPivots,
  type GroundVehicleId,
  type LoadedVehicleAsset,
} from './types';
import { SharedAssetCache } from './materialCache';

export const GROUND_VEHICLE_IDS: readonly GroundVehicleId[] = [
  'hypercar',
  'supercar_v12',
  'muscle_1969',
  'pony_v8',
  'jdm_tuner',
  'luxury_sedan',
  'hatchback',
  'sf_taxi',
  'luxury_suv',
  'offroad_pickup',
  'retro_van',
  'box_truck',
  'semi_truck',
  'city_bus',
  'sf_cable_car',
  'police_cruiser',
  'swat_van',
  'fire_truck',
  'ambulance',
  'superbike',
];

const DEFAULT_PAINT: Record<GroundVehicleId, number> = {
  hypercar: 0xff3d00,
  supercar_v12: 0xd90429,
  muscle_1969: 0x162f58,
  pony_v8: 0x005ec4,
  jdm_tuner: 0x2244cc,
  luxury_sedan: 0xb8bcc6,
  hatchback: 0xe63946,
  sf_taxi: 0xf4b400,
  luxury_suv: 0xe8ecf0,
  offroad_pickup: 0xc85a17,
  retro_van: 0x2ab7ca,
  box_truck: 0xf0f2f5,
  semi_truck: 0x9e1b22,
  city_bus: 0xe6e9ee,
  sf_cable_car: 0x7a1622,
  police_cruiser: 0x111318,
  swat_van: 0x1a2639,
  fire_truck: 0xc8102e,
  ambulance: 0xf4f6f9,
  superbike: 0xe6192e,
};

interface SharedPalette {
  paint: THREE.MeshPhysicalMaterial;
  glass: THREE.MeshPhysicalMaterial;
  chrome: THREE.MeshStandardMaterial;
  darkMetal: THREE.MeshStandardMaterial;
  carbon: THREE.MeshStandardMaterial;
  trimBlack: THREE.MeshStandardMaterial;
  interior: THREE.MeshStandardMaterial;
  rubber: THREE.MeshStandardMaterial;
  headlightMat: THREE.MeshBasicMaterial;
  taillightMat: THREE.MeshBasicMaterial;
  amberMat: THREE.MeshBasicMaterial;
}

function makePalette(
  cache: SharedAssetCache,
  paintHex: number,
  roughness = 0.2,
  clearcoat = 0.92
): SharedPalette {
  return {
    paint: cache.getPaint(paintHex, roughness, clearcoat),
    glass: cache.getGlass(0x13202e, 0.54),
    chrome: cache.getMetal(0xe4e8ee, 0.12, 0.96),
    darkMetal: cache.getMetal(0x282c34, 0.42, 0.78),
    carbon: cache.getMetal(0x181a1f, 0.36, 0.55),
    trimBlack: cache.getMetal(0x14161a, 0.72, 0.2),
    interior: cache.getFabric(0x1c1e22, 0.88),
    rubber: cache.getRubber(),
    headlightMat: cache.getEmissive(0xfff7e4, 2.2),
    taillightMat: cache.getEmissive(0xff1a1a, 2.0),
    amberMat: cache.getEmissive(0xffaa00, 1.8),
  };
}

function addBox(
  parent: THREE.Object3D,
  cache: SharedAssetCache,
  w: number,
  h: number,
  d: number,
  mat: THREE.Material,
  x: number,
  y: number,
  z: number,
  rx = 0,
  ry = 0,
  rz = 0,
  castShadow = true
): THREE.Mesh {
  const mesh = new THREE.Mesh(cache.getBoxGeo(w, h, d), mat);
  mesh.position.set(x, y, z);
  if (rx !== 0 || ry !== 0 || rz !== 0) {
    mesh.rotation.set(rx, ry, rz);
  }
  mesh.castShadow = castShadow;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

function addCyl(
  parent: THREE.Object3D,
  cache: SharedAssetCache,
  rTop: number,
  rBot: number,
  h: number,
  segs: number,
  mat: THREE.Material,
  x: number,
  y: number,
  z: number,
  rx = 0,
  ry = 0,
  rz = 0,
  castShadow = true
): THREE.Mesh {
  const mesh = new THREE.Mesh(cache.getCylinderGeo(rTop, rBot, h, segs), mat);
  mesh.position.set(x, y, z);
  if (rx !== 0 || ry !== 0 || rz !== 0) {
    mesh.rotation.set(rx, ry, rz);
  }
  mesh.castShadow = castShadow;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

function addSphere(
  parent: THREE.Object3D,
  cache: SharedAssetCache,
  r: number,
  wSegs: number,
  hSegs: number,
  mat: THREE.Material,
  x: number,
  y: number,
  z: number,
  sx = 1,
  sy = 1,
  sz = 1,
  castShadow = true
): THREE.Mesh {
  const mesh = new THREE.Mesh(cache.getSphereGeo(r, wSegs, hSegs), mat);
  mesh.position.set(x, y, z);
  if (sx !== 1 || sy !== 1 || sz !== 1) {
    mesh.scale.set(sx, sy, sz);
  }
  mesh.castShadow = castShadow;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

function addCapsule(
  parent: THREE.Object3D,
  cache: SharedAssetCache,
  r: number,
  len: number,
  mat: THREE.Material,
  x: number,
  y: number,
  z: number,
  rx = 0,
  ry = 0,
  rz = 0,
  castShadow = true
): THREE.Mesh {
  const mesh = new THREE.Mesh(cache.getCapsuleGeo(r, len, 5, 10), mat);
  mesh.position.set(x, y, z);
  if (rx !== 0 || ry !== 0 || rz !== 0) {
    mesh.rotation.set(rx, ry, rz);
  }
  mesh.castShadow = castShadow;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

interface WheelSpec {
  name: string;
  x: number;
  z: number;
  radius: number;
  width: number;
  rimHex?: number;
  knobby?: boolean;
  flangedRail?: boolean;
  addWell?: boolean;
  wellInset?: number;
}

function addWheel(
  root: THREE.Group,
  pivots: AssetPivots,
  cache: SharedAssetCache,
  pal: SharedPalette,
  spec: WheelSpec
): THREE.Group {
  const {
    name,
    x,
    z,
    radius,
    width,
    rimHex = 0xcfd4dc,
    knobby = false,
    flangedRail = false,
    addWell = true,
    wellInset = 0.04,
  } = spec;

  const group = new THREE.Group();
  group.name = name;
  group.position.set(x, radius, z);

  // Main tire or steel rail wheel
  const tireMat = flangedRail ? cache.getMetal(0x555b63, 0.34, 0.88) : pal.rubber;
  addCyl(group, cache, radius, radius, width, 16, tireMat, 0, 0, 0, 0, 0, Math.PI * 0.5);

  if (flangedRail) {
    // Inner steel flange for SF cable car bogie
    const flangeX = x < 0 ? width * 0.45 : -width * 0.45;
    addCyl(
      group,
      cache,
      radius * 1.12,
      radius * 1.12,
      0.03,
      16,
      pal.chrome,
      flangeX,
      0,
      0,
      0,
      0,
      Math.PI * 0.5,
      false
    );
  }

  // Alloy rim barrel + 5-bar spinning spokes + center hub
  const rimR = radius * (flangedRail ? 0.65 : 0.62);
  const rimMat = cache.getMetal(rimHex, 0.22, 0.88);
  addCyl(
    group,
    cache,
    rimR,
    rimR,
    width + 0.015,
    14,
    pal.darkMetal,
    0,
    0,
    0,
    0,
    0,
    Math.PI * 0.5,
    false
  );

  const spokeThick = Math.max(0.035, rimR * 0.19);
  for (let i = 0; i < 3; i++) {
    const angle = (i * Math.PI) / 3;
    addBox(
      group,
      cache,
      width + 0.025,
      rimR * 1.82,
      spokeThick,
      rimMat,
      0,
      0,
      0,
      angle,
      0,
      0,
      false
    );
  }
  addCyl(
    group,
    cache,
    rimR * 0.28,
    rimR * 0.28,
    width + 0.04,
    10,
    pal.chrome,
    0,
    0,
    0,
    0,
    0,
    Math.PI * 0.5,
    false
  );

  // Off-road knobby tread lugs
  if (knobby) {
    const lugCount = 10;
    for (let i = 0; i < lugCount; i++) {
      const a = (i / lugCount) * Math.PI * 2;
      const ly = Math.cos(a) * (radius - 0.01);
      const lz = Math.sin(a) * (radius - 0.01);
      addBox(
        group,
        cache,
        width * 0.92,
        0.045,
        0.09,
        pal.rubber,
        0,
        ly,
        lz,
        a,
        0,
        0,
        false
      );
    }
  }

  root.add(group);
  pivots.wheels[name] = group;

  // Recessed dark wheel well housing on chassis
  if (addWell && !flangedRail) {
    const wellX = x > 0 ? x - wellInset : x + wellInset;
    addCyl(
      root,
      cache,
      radius * 1.14,
      radius * 1.14,
      width + 0.08,
      12,
      pal.trimBlack,
      wellX,
      radius + 0.03,
      z,
      0,
      0,
      Math.PI * 0.5,
      false
    );
  }

  return group;
}

function addFourWheels(
  root: THREE.Group,
  pivots: AssetPivots,
  cache: SharedAssetCache,
  pal: SharedPalette,
  halfTrack: number,
  frontZ: number,
  rearZ: number,
  frontR: number,
  frontW: number,
  rearR = frontR,
  rearW = frontW,
  rimHex = 0xcfd4dc,
  knobby = false,
  flangedRail = false
): void {
  addWheel(root, pivots, cache, pal, {
    name: 'Wheel_FL',
    x: -halfTrack,
    z: frontZ,
    radius: frontR,
    width: frontW,
    rimHex,
    knobby,
    flangedRail,
  });
  addWheel(root, pivots, cache, pal, {
    name: 'Wheel_FR',
    x: halfTrack,
    z: frontZ,
    radius: frontR,
    width: frontW,
    rimHex,
    knobby,
    flangedRail,
  });
  addWheel(root, pivots, cache, pal, {
    name: 'Wheel_RL',
    x: -halfTrack,
    z: rearZ,
    radius: rearR,
    width: rearW,
    rimHex,
    knobby,
    flangedRail,
  });
  addWheel(root, pivots, cache, pal, {
    name: 'Wheel_RR',
    x: halfTrack,
    z: rearZ,
    radius: rearR,
    width: rearW,
    rimHex,
    knobby,
    flangedRail,
  });
}

function addHeadlights(
  root: THREE.Group,
  pivots: AssetPivots,
  cache: SharedAssetCache,
  pal: SharedPalette,
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  d: number,
  round = false
): void {
  const makeOne = (name: string, sx: number) => {
    const mesh = round
      ? addCyl(root, cache, w * 0.5, w * 0.5, d, 12, pal.headlightMat, sx, y, z, Math.PI * 0.5, 0, 0, false)
      : addBox(root, cache, w, h, d, pal.headlightMat, sx, y, z, 0, 0, 0, false);
    mesh.name = name;
    pivots.headlights.push(mesh);
  };
  makeOne('Headlight_L', -x);
  makeOne('Headlight_R', x);
}

function addTaillights(
  root: THREE.Group,
  pivots: AssetPivots,
  cache: SharedAssetCache,
  pal: SharedPalette,
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  d: number
): void {
  const left = addBox(root, cache, w, h, d, pal.taillightMat, -x, y, z, 0, 0, 0, false);
  left.name = 'Taillight_L';
  pivots.taillights.push(left);

  const right = addBox(root, cache, w, h, d, pal.taillightMat, x, y, z, 0, 0, 0, false);
  right.name = 'Taillight_R';
  pivots.taillights.push(right);
}

function addSteeringWheel(
  root: THREE.Group,
  pivots: AssetPivots,
  cache: SharedAssetCache,
  pal: SharedPalette,
  x: number,
  y: number,
  z: number,
  radius = 0.17
): void {
  const sw = new THREE.Group();
  sw.name = 'SteeringWheel';
  sw.position.set(x, y, z);
  sw.rotation.x = -0.38;

  // Steering column shaft
  addCyl(sw, cache, 0.025, 0.03, 0.24, 8, pal.darkMetal, 0, 0, -0.12, Math.PI * 0.5, 0, 0, false);
  // Wheel hub + spokes + segmented octagonal rim
  addCyl(sw, cache, 0.055, 0.055, 0.04, 10, pal.trimBlack, 0, 0, 0, Math.PI * 0.5, 0, 0, false);
  addBox(sw, cache, radius * 1.85, 0.026, 0.024, pal.chrome, 0, 0, 0, 0, 0, 0, false);
  addBox(sw, cache, 0.026, radius * 0.9, 0.024, pal.chrome, 0, -radius * 0.45, 0, 0, 0, 0, false);

  const segs = 8;
  const segLen = radius * 0.82;
  for (let i = 0; i < segs; i++) {
    const a = (i / segs) * Math.PI * 2;
    addBox(
      sw,
      cache,
      segLen,
      0.028,
      0.028,
      pal.rubber,
      Math.cos(a) * radius,
      Math.sin(a) * radius,
      0,
      0,
      0,
      a + Math.PI * 0.5,
      false
    );
  }

  root.add(sw);
  pivots.steeringWheel = sw;
}

function addSideMirrors(
  root: THREE.Group,
  cache: SharedAssetCache,
  pal: SharedPalette,
  x: number,
  y: number,
  z: number,
  mat: THREE.Material = pal.paint
): void {
  for (const s of [-1, 1]) {
    addBox(root, cache, 0.18, 0.09, 0.12, mat, s * x, y, z, 0, 0, 0, false);
    addBox(root, cache, 0.08, 0.03, 0.05, pal.trimBlack, s * (x - 0.08), y - 0.03, z, 0, 0, s * 0.25, false);
  }
}

function addEmergencyLightbar(
  root: THREE.Group,
  cache: SharedAssetCache,
  pal: SharedPalette,
  y: number,
  z: number,
  width: number,
  redBothSides = false
): void {
  const redMat = cache.getEmissive(0xff1220, 2.4);
  const blueMat = cache.getEmissive(0x1466ff, 2.4);
  const whiteMat = cache.getEmissive(0xffffff, 2.0);
  // Base mounting rail
  addBox(root, cache, width, 0.05, 0.22, pal.trimBlack, 0, y, z, 0, 0, 0, false);
  const sideW = width * 0.36;
  addBox(root, cache, sideW, 0.09, 0.2, redMat, -width * 0.3, y + 0.07, z, 0, 0, 0, false);
  addBox(
    root,
    cache,
    sideW,
    0.09,
    0.2,
    redBothSides ? redMat : blueMat,
    width * 0.3,
    y + 0.07,
    z,
    0,
    0,
    0,
    false
  );
  addBox(root, cache, width * 0.22, 0.09, 0.19, whiteMat, 0, y + 0.07, z, 0, 0, 0, false);
}

// ---------------------------------------------------------------------------
// 1. HYPERCAR: ultra-low mid-engine aero wedge, sculpted cockpit bubble,
//    side intakes, swan-neck rear wing, quad diffusers
// ---------------------------------------------------------------------------
function buildHypercar(root: THREE.Group, pivots: AssetPivots, cache: SharedAssetCache, paintHex: number): void {
  const pal = makePalette(cache, paintHex, 0.12, 1.0);

  // Carbon floor & front aero splitter
  addBox(root, cache, 2.04, 0.07, 4.46, pal.carbon, 0, 0.16, 0.02);
  addBox(root, cache, 2.08, 0.05, 0.56, pal.carbon, 0, 0.14, -2.06);

  // Ultra-low wedge nose & sculpted central tub
  addBox(root, cache, 1.92, 0.28, 1.25, pal.paint, 0, 0.34, -1.55, 0.16, 0, 0);
  addBox(root, cache, 1.78, 0.38, 2.25, pal.paint, 0, 0.44, 0.1);
  addBox(root, cache, 1.98, 0.42, 1.28, pal.paint, 0, 0.52, 1.52, -0.06, 0, 0);

  // Sculpted front & rear fender haunches
  for (const s of [-1, 1]) {
    addSphere(root, cache, 0.42, 12, 10, pal.paint, s * 0.84, 0.48, -1.32, 0.55, 0.72, 1.55);
    addSphere(root, cache, 0.48, 12, 10, pal.paint, s * 0.88, 0.56, 1.32, 0.62, 0.78, 1.65);
    // Deep recessed carbon side aero intakes
    addBox(root, cache, 0.24, 0.34, 0.92, pal.carbon, s * 0.92, 0.44, 0.38, 0, s * 0.14, 0);
    addBox(root, cache, 0.06, 0.28, 0.86, pal.paint, s * 1.03, 0.46, 0.42, 0, s * 0.12, 0);
  }

  // Teardrop sculpted cockpit glass bubble + dark interior
  addBox(root, cache, 1.18, 0.36, 1.25, pal.interior, 0, 0.62, -0.08, 0, 0, 0, false);
  addSphere(root, cache, 0.72, 16, 12, pal.glass, 0, 0.74, -0.06, 0.92, 0.56, 1.72);
  // Roof spine / snorkel intake
  addBox(root, cache, 0.36, 0.14, 0.85, pal.carbon, 0, 1.07, 0.36, -0.08, 0, 0);
  // Mid-engine transparent deck + V12/V8 metallic plenum inside
  addBox(root, cache, 0.96, 0.1, 1.05, pal.glass, 0, 0.82, 1.22, -0.14, 0, 0);
  addBox(root, cache, 0.56, 0.16, 0.78, pal.chrome, 0, 0.72, 1.24, 0, 0, 0, false);

  // Swan-neck carbon rear wing
  addBox(root, cache, 1.96, 0.055, 0.38, pal.carbon, 0, 1.18, 2.02, 0.08, 0, 0);
  for (const s of [-1, 1]) {
    addBox(root, cache, 0.04, 0.22, 0.42, pal.paint, s * 0.99, 1.15, 2.02, 0, 0, 0);
    // Curved swan-neck pylons hanging the wing from above
    addBox(root, cache, 0.045, 0.46, 0.12, pal.carbon, s * 0.44, 0.98, 1.88, -0.22, 0, 0);
    addBox(root, cache, 0.045, 0.1, 0.24, pal.carbon, s * 0.44, 1.22, 1.95, 0, 0, 0);
  }

  // Quad rear diffuser fins + dual center titanium exhausts
  addBox(root, cache, 1.9, 0.22, 0.26, pal.carbon, 0, 0.24, 2.18);
  for (const fx of [-0.62, -0.22, 0.22, 0.62]) {
    addBox(root, cache, 0.04, 0.24, 0.34, pal.carbon, fx, 0.23, 2.22, 0, 0, 0, false);
  }
  for (const ex of [-0.14, 0.14]) {
    addCyl(root, cache, 0.055, 0.055, 0.18, 10, pal.chrome, ex, 0.46, 2.22, Math.PI * 0.5, 0, 0, false);
  }

  addSideMirrors(root, cache, pal, 1.02, 0.78, -0.45, pal.carbon);
  addFourWheels(root, pivots, cache, pal, 0.96, -1.36, 1.38, 0.34, 0.28, 0.37, 0.34, 0x2a2d34);
  addHeadlights(root, pivots, cache, pal, 0.72, 0.46, -2.14, 0.36, 0.06, 0.12);
  addTaillights(root, pivots, cache, pal, 0.64, 0.64, 2.18, 0.56, 0.06, 0.08);
  addSteeringWheel(root, pivots, cache, pal, -0.34, 0.68, -0.32, 0.15);
}

// ---------------------------------------------------------------------------
// 2. SUPERCAR_V12: sleek Italian V12 wedge, louvered engine deck, low nose,
//    dramatic side strakes
// ---------------------------------------------------------------------------
function buildSupercarV12(root: THREE.Group, pivots: AssetPivots, cache: SharedAssetCache, paintHex: number): void {
  const pal = makePalette(cache, paintHex, 0.14, 0.98);

  // Low wedge underbody & splitter
  addBox(root, cache, 1.98, 0.08, 4.54, pal.carbon, 0, 0.17, 0.0);
  // Sharp Italian wedge nose
  addBox(root, cache, 1.92, 0.28, 1.48, pal.paint, 0, 0.34, -1.52, 0.14, 0, 0);
  // Wide sculpted mid-section + wide rear haunches
  addBox(root, cache, 1.88, 0.44, 1.8, pal.paint, 0, 0.46, 0.02);
  addBox(root, cache, 2.02, 0.5, 1.42, pal.paint, 0, 0.53, 1.54);

  // Dramatic Testarossa / Aventador side strakes inside side air scoops
  for (const s of [-1, 1]) {
    addBox(root, cache, 0.18, 0.34, 1.35, pal.trimBlack, s * 0.92, 0.46, 0.42);
    for (let k = 0; k < 3; k++) {
      addBox(root, cache, 0.24, 0.035, 1.28, pal.paint, s * 0.95, 0.36 + k * 0.1, 0.44, 0, s * 0.05, 0);
    }
  }

  // Sharply raked cabin & windshield
  addBox(root, cache, 1.26, 0.36, 1.2, pal.interior, 0, 0.72, -0.12, 0, 0, 0, false);
  addBox(root, cache, 1.36, 0.08, 0.92, pal.paint, 0, 1.09, 0.12);
  addBox(root, cache, 1.34, 0.42, 0.88, pal.glass, 0, 0.86, -0.58, 0.56, 0, 0);
  for (const s of [-1, 1]) {
    addBox(root, cache, 0.06, 0.34, 0.96, pal.glass, s * 0.67, 0.88, 0.02, 0, 0, s * -0.22);
    // Flying buttresses flanking rear engine deck
    addBox(root, cache, 0.18, 0.28, 1.36, pal.paint, s * 0.76, 0.88, 1.26, -0.18, 0, 0);
  }

  // Louvered V12 rear engine deck (5 angled dark slats)
  for (let i = 0; i < 5; i++) {
    addBox(root, cache, 1.18, 0.04, 0.18, pal.carbon, 0, 0.98 - i * 0.05, 0.76 + i * 0.24, -0.34, 0, 0);
  }

  // Rear grille + quad exhausts + subtle integrated lip
  addBox(root, cache, 1.88, 0.24, 0.1, pal.trimBlack, 0, 0.46, 2.25);
  addBox(root, cache, 1.92, 0.06, 0.18, pal.paint, 0, 0.82, 2.18, 0.1, 0, 0);
  for (const ex of [-0.56, -0.42, 0.42, 0.56]) {
    addCyl(root, cache, 0.045, 0.045, 0.16, 10, pal.chrome, ex, 0.28, 2.28, Math.PI * 0.5, 0, 0, false);
  }

  addSideMirrors(root, cache, pal, 0.98, 0.82, -0.52);
  addFourWheels(root, pivots, cache, pal, 0.94, -1.38, 1.4, 0.34, 0.27, 0.37, 0.33, 0xd8dce2);
  addHeadlights(root, pivots, cache, pal, 0.7, 0.44, -2.22, 0.34, 0.08, 0.14);
  addTaillights(root, pivots, cache, pal, 0.68, 0.64, 2.26, 0.46, 0.1, 0.08);
  addSteeringWheel(root, pivots, cache, pal, -0.36, 0.74, -0.34, 0.16);
}

// ---------------------------------------------------------------------------
// 3. MUSCLE_1969: long sculpted hood with chrome supercharger blower scoop,
//    fastback roofline, chrome bumpers
// ---------------------------------------------------------------------------
function buildMuscle1969(root: THREE.Group, pivots: AssetPivots, cache: SharedAssetCache, paintHex: number): void {
  const pal = makePalette(cache, paintHex, 0.18, 0.95);
  const stripeMat = cache.getPaint(0xf2f4f8, 0.22, 0.9);

  // Classic muscular long-hood body
  addBox(root, cache, 1.88, 0.52, 4.74, pal.paint, 0, 0.56, 0.0);
  // Subtle coke-bottle rear quarter bulge
  for (const s of [-1, 1]) {
    addBox(root, cache, 0.12, 0.34, 1.65, pal.paint, s * 0.93, 0.62, 1.25);
  }

  // Twin white racing stripes along hood, roof, trunk
  for (const sx of [-0.22, 0.22]) {
    addBox(root, cache, 0.16, 0.02, 1.75, stripeMat, sx, 0.83, -1.42, 0, 0, 0, false);
    addBox(root, cache, 0.16, 0.02, 0.96, stripeMat, sx, 1.32, 0.15, 0, 0, 0, false);
    addBox(root, cache, 0.16, 0.02, 0.65, stripeMat, sx, 0.83, 2.0, 0, 0, 0, false);
  }

  // Towering chrome supercharger blower + butterfly intake scoop protruding from hood
  addBox(root, cache, 0.46, 0.24, 0.62, pal.chrome, 0, 0.94, -1.22);
  addBox(root, cache, 0.52, 0.16, 0.42, pal.chrome, 0, 1.12, -1.26);
  // Triple red butterfly intake valves on front of scoop
  const intakeRed = cache.getPaint(0xd01820, 0.3, 0.6);
  for (const bx of [-0.14, 0, 0.14]) {
    addCyl(root, cache, 0.05, 0.05, 0.06, 10, intakeRed, bx, 1.12, -1.48, Math.PI * 0.5, 0, 0, false);
  }

  // Fastback roofline & cabin
  addBox(root, cache, 1.44, 0.42, 1.6, pal.interior, 0, 0.96, 0.16, 0, 0, 0, false);
  addBox(root, cache, 1.54, 0.09, 1.05, pal.paint, 0, 1.28, 0.12);
  // Windshield
  addBox(root, cache, 1.52, 0.48, 0.08, pal.glass, 0, 1.04, -0.58, 0.52, 0, 0);
  // Sloped fastback rear glass with matte black louvers
  addBox(root, cache, 1.46, 0.1, 1.22, pal.glass, 0, 1.05, 1.16, -0.38, 0, 0);
  for (let i = 0; i < 4; i++) {
    addBox(root, cache, 1.36, 0.03, 0.14, pal.trimBlack, 0, 1.18 - i * 0.09, 0.82 + i * 0.24, -0.32, 0, 0);
  }
  for (const s of [-1, 1]) {
    // Fastback C-pillar sails
    addBox(root, cache, 0.12, 0.38, 1.22, pal.paint, s * 0.76, 1.04, 1.12, -0.34, 0, 0);
    // Side windows
    addBox(root, cache, 0.06, 0.38, 1.1, pal.glass, s * 0.77, 1.04, 0.05);
  }

  // Recessed black front grille + heavy chrome front & rear bumpers
  addBox(root, cache, 1.72, 0.26, 0.12, pal.trimBlack, 0, 0.58, -2.35);
  addBox(root, cache, 1.94, 0.14, 0.18, pal.chrome, 0, 0.38, -2.42);
  addBox(root, cache, 1.94, 0.14, 0.18, pal.chrome, 0, 0.4, 2.42);
  for (const ex of [-0.56, 0.56]) {
    addCyl(root, cache, 0.05, 0.05, 0.22, 10, pal.chrome, ex, 0.28, 2.44, Math.PI * 0.5, 0, 0, false);
  }

  addSideMirrors(root, cache, pal, 0.96, 0.9, -0.52, pal.chrome);
  addFourWheels(root, pivots, cache, pal, 0.88, -1.44, 1.42, 0.35, 0.26, 0.38, 0.31, 0xdce0e6);
  addHeadlights(root, pivots, cache, pal, 0.66, 0.58, -2.38, 0.22, 0.22, 0.08, true);
  addTaillights(root, pivots, cache, pal, 0.6, 0.62, 2.38, 0.48, 0.14, 0.08);
  addSteeringWheel(root, pivots, cache, pal, -0.4, 0.92, -0.34, 0.17);
}

// ---------------------------------------------------------------------------
// 4. PONY_V8: modern aggressive V8 coupe, vented hood, ducktail spoiler,
//    tri-bar taillights
// ---------------------------------------------------------------------------
function buildPonyV8(root: THREE.Group, pivots: AssetPivots, cache: SharedAssetCache, paintHex: number): void {
  const pal = makePalette(cache, paintHex, 0.16, 0.95);

  // Lower rocker & front chin splitter
  addBox(root, cache, 1.92, 0.12, 4.72, pal.trimBlack, 0, 0.24, 0.0);
  addBox(root, cache, 1.9, 0.54, 4.66, pal.paint, 0, 0.56, 0.0);

  // Sculpted power-dome hood + twin black heat-extractor vents
  addBox(root, cache, 1.06, 0.1, 1.48, pal.paint, 0, 0.86, -1.32, 0.06, 0, 0);
  for (const s of [-1, 1]) {
    addBox(root, cache, 0.26, 0.04, 0.46, pal.carbon, s * 0.36, 0.88, -1.24, 0.06, 0, 0);
  }

  // Aggressive trapezoidal front grille
  addBox(root, cache, 1.32, 0.24, 0.1, pal.trimBlack, 0, 0.56, -2.33);
  addBox(root, cache, 1.56, 0.14, 0.1, pal.trimBlack, 0, 0.34, -2.35);

  // Sleek modern coupe cabin
  addBox(root, cache, 1.42, 0.44, 1.55, pal.interior, 0, 0.98, 0.14, 0, 0, 0, false);
  addBox(root, cache, 1.48, 0.09, 1.12, pal.paint, 0, 1.32, 0.14);
  addBox(root, cache, 1.48, 0.52, 0.08, pal.glass, 0, 1.06, -0.62, 0.58, 0, 0);
  addBox(root, cache, 1.44, 0.48, 0.08, pal.glass, 0, 1.08, 1.02, -0.64, 0, 0);
  for (const s of [-1, 1]) {
    addBox(root, cache, 0.06, 0.38, 1.24, pal.glass, s * 0.74, 1.06, 0.12);
    addBox(root, cache, 0.12, 0.4, 0.46, pal.paint, s * 0.74, 1.06, 0.88, -0.42, 0, 0);
  }

  // Rear ducktail lip spoiler + black decklid panel
  addBox(root, cache, 1.84, 0.14, 0.22, pal.paint, 0, 0.9, 2.26, -0.32, 0, 0);
  addBox(root, cache, 1.76, 0.26, 0.08, pal.trimBlack, 0, 0.64, 2.34);

  // Signature tri-bar taillights (3 glowing vertical bars inside Taillight_L and Taillight_R)
  for (const [name, side] of [
    ['Taillight_L', -1],
    ['Taillight_R', 1],
  ] as const) {
    const tlGroup = new THREE.Group();
    tlGroup.name = name;
    tlGroup.position.set(side * 0.62, 0.64, 2.36);
    for (const bx of [-0.14, 0, 0.14]) {
      addBox(tlGroup, cache, 0.07, 0.2, 0.06, pal.taillightMat, bx, 0, 0, 0, 0, 0, false);
    }
    root.add(tlGroup);
    pivots.taillights.push(tlGroup);
  }

  // Quad exhaust tips
  for (const ex of [-0.62, -0.48, 0.48, 0.62]) {
    addCyl(root, cache, 0.045, 0.045, 0.16, 10, pal.chrome, ex, 0.28, 2.36, Math.PI * 0.5, 0, 0, false);
  }

  addSideMirrors(root, cache, pal, 0.96, 0.94, -0.46);
  addFourWheels(root, pivots, cache, pal, 0.9, -1.42, 1.4, 0.35, 0.27, 0.36, 0.29, 0x2c3038);
  addHeadlights(root, pivots, cache, pal, 0.7, 0.6, -2.33, 0.32, 0.1, 0.1);
  addSteeringWheel(root, pivots, cache, pal, -0.38, 0.94, -0.34, 0.16);
}

// ---------------------------------------------------------------------------
// 5. JDM_TUNER: widebody fender flares, front splitter, intercooler grille,
//    tall GT carbon rear wing, large exhaust tip
// ---------------------------------------------------------------------------
function buildJdmTuner(root: THREE.Group, pivots: AssetPivots, cache: SharedAssetCache, paintHex: number): void {
  const pal = makePalette(cache, paintHex, 0.16, 0.95);

  // Core coupe chassis
  addBox(root, cache, 1.82, 0.5, 4.42, pal.paint, 0, 0.52, 0.0);
  // Carbon front splitter + side skirts + rear diffuser
  addBox(root, cache, 1.98, 0.05, 0.44, pal.carbon, 0, 0.16, -2.14);
  for (const s of [-1, 1]) {
    addBox(root, cache, 0.14, 0.06, 2.5, pal.carbon, s * 0.94, 0.18, 0.0);
    // Widebody riveted fender flares over all 4 arches
    addBox(root, cache, 0.16, 0.34, 0.92, pal.paint, s * 0.95, 0.46, -1.32);
    addBox(root, cache, 0.18, 0.38, 0.98, pal.paint, s * 0.97, 0.48, 1.32);
  }

  // Exposed silver front-mount intercooler behind open bumper mouth
  addBox(root, cache, 1.12, 0.28, 0.12, pal.trimBlack, 0, 0.34, -2.21);
  addBox(root, cache, 0.92, 0.22, 0.1, pal.chrome, 0, 0.34, -2.22);

  // Vented carbon hood
  addBox(root, cache, 1.34, 0.05, 1.24, pal.carbon, 0, 0.79, -1.36, 0.05, 0, 0);

  // JDM coupe greenhouse
  addBox(root, cache, 1.36, 0.42, 1.48, pal.interior, 0, 0.94, 0.08, 0, 0, 0, false);
  addBox(root, cache, 1.44, 0.08, 1.1, pal.paint, 0, 1.28, 0.08);
  addBox(root, cache, 1.42, 0.48, 0.08, pal.glass, 0, 1.02, -0.64, 0.54, 0, 0);
  addBox(root, cache, 1.4, 0.48, 0.08, pal.glass, 0, 1.02, 0.92, -0.58, 0, 0);
  for (const s of [-1, 1]) {
    addBox(root, cache, 0.06, 0.38, 1.2, pal.glass, s * 0.72, 1.02, 0.08);
  }

  // Tall GT carbon rear wing on aluminum uprights
  addBox(root, cache, 1.94, 0.05, 0.34, pal.carbon, 0, 1.34, 2.02, 0.08, 0, 0);
  for (const s of [-1, 1]) {
    addBox(root, cache, 0.04, 0.24, 0.38, pal.carbon, s * 0.97, 1.34, 2.02);
    addBox(root, cache, 0.04, 0.56, 0.14, pal.darkMetal, s * 0.5, 1.04, 1.96, -0.1, 0, 0);
  }

  // Single oversized angled titanium cannon exhaust tip
  addCyl(root, cache, 0.085, 0.075, 0.32, 12, pal.chrome, 0.58, 0.26, 2.24, Math.PI * 0.46, 0.22, 0, false);

  addSideMirrors(root, cache, pal, 0.94, 0.9, -0.45, pal.carbon);
  addFourWheels(root, pivots, cache, pal, 0.94, -1.32, 1.32, 0.33, 0.28, 0.33, 0.28, 0xd4af37);
  addHeadlights(root, pivots, cache, pal, 0.68, 0.58, -2.21, 0.32, 0.12, 0.1);
  addTaillights(root, pivots, cache, pal, 0.6, 0.62, 2.22, 0.44, 0.14, 0.08);
  addSteeringWheel(root, pivots, cache, pal, -0.36, 0.9, -0.34, 0.16);
}

// ---------------------------------------------------------------------------
// 6. LUXURY_SEDAN: long executive 3-box profile, chrome grille, greenhouse
//    cabin, subtle trunk lip
// ---------------------------------------------------------------------------
function buildLuxurySedan(root: THREE.Group, pivots: AssetPivots, cache: SharedAssetCache, paintHex: number): void {
  const pal = makePalette(cache, paintHex, 0.16, 0.94);

  // Long executive 3-box lower hull
  addBox(root, cache, 1.9, 0.58, 5.06, pal.paint, 0, 0.6, 0.0);
  // Chrome lower rocker trim
  for (const s of [-1, 1]) {
    addBox(root, cache, 0.04, 0.06, 3.1, pal.chrome, s * 0.96, 0.34, 0.0, 0, 0, 0, false);
  }

  // Prominent upright chrome slatted executive grille
  addBox(root, cache, 0.86, 0.36, 0.1, pal.chrome, 0, 0.58, -2.53);
  for (let i = 0; i < 4; i++) {
    addBox(root, cache, 0.78, 0.03, 0.12, pal.darkMetal, 0, 0.46 + i * 0.08, -2.54, 0, 0, 0, false);
  }

  // Spacious 4-door executive greenhouse cabin
  addBox(root, cache, 1.5, 0.48, 2.1, pal.interior, 0, 1.08, 0.06, 0, 0, 0, false);
  addBox(root, cache, 1.56, 0.09, 1.68, pal.paint, 0, 1.42, 0.08);
  addBox(root, cache, 1.54, 0.54, 0.08, pal.glass, 0, 1.14, -0.96, 0.5, 0, 0);
  addBox(root, cache, 1.54, 0.52, 0.08, pal.glass, 0, 1.14, 1.14, -0.52, 0, 0);
  for (const s of [-1, 1]) {
    addBox(root, cache, 0.06, 0.44, 1.82, pal.glass, s * 0.78, 1.14, 0.08);
    // B-pillar + chrome window beltline trim
    addBox(root, cache, 0.08, 0.46, 0.12, pal.trimBlack, s * 0.78, 1.14, 0.02);
    addBox(root, cache, 0.05, 0.04, 1.92, pal.chrome, s * 0.8, 0.9, 0.08, 0, 0, 0, false);
  }

  // Subtle executive trunk lip & chrome trunk bar
  addBox(root, cache, 1.78, 0.05, 0.14, pal.paint, 0, 0.91, 2.46);
  addBox(root, cache, 1.46, 0.04, 0.08, pal.chrome, 0, 0.72, 2.53, 0, 0, 0, false);

  addSideMirrors(root, cache, pal, 0.98, 1.0, -0.68);
  addFourWheels(root, pivots, cache, pal, 0.9, -1.56, 1.52, 0.36, 0.25, 0.36, 0.25, 0xd8dce4);
  addHeadlights(root, pivots, cache, pal, 0.7, 0.66, -2.52, 0.34, 0.12, 0.1);
  addTaillights(root, pivots, cache, pal, 0.66, 0.72, 2.53, 0.46, 0.14, 0.08);
  addSteeringWheel(root, pivots, cache, pal, -0.4, 1.0, -0.56, 0.17);
}

// ---------------------------------------------------------------------------
// 7. HATCHBACK: compact 5-door hot-hatch silhouette, sloped rear hatch glass,
//    roof spoiler
// ---------------------------------------------------------------------------
function buildHatchback(root: THREE.Group, pivots: AssetPivots, cache: SharedAssetCache, paintHex: number): void {
  const pal = makePalette(cache, paintHex, 0.2, 0.9);

  // Compact lower body + sporty black rear diffuser
  addBox(root, cache, 1.8, 0.56, 4.04, pal.paint, 0, 0.56, 0.0);
  addBox(root, cache, 1.76, 0.16, 0.2, pal.trimBlack, 0, 0.3, 1.98);
  addBox(root, cache, 1.24, 0.2, 0.1, pal.trimBlack, 0, 0.44, -2.02);

  // Tall 5-door hot-hatch greenhouse extending nearly to rear bumper
  addBox(root, cache, 1.46, 0.5, 2.15, pal.interior, 0, 1.08, 0.36, 0, 0, 0, false);
  addBox(root, cache, 1.54, 0.09, 1.86, pal.paint, 0, 1.42, 0.38);
  // Front windshield
  addBox(root, cache, 1.5, 0.56, 0.08, pal.glass, 0, 1.12, -0.74, 0.52, 0, 0);
  // Steeply sloped rear hatch glass
  addBox(root, cache, 1.46, 0.58, 0.08, pal.glass, 0, 1.12, 1.72, -0.42, 0, 0);
  for (const s of [-1, 1]) {
    addBox(root, cache, 0.06, 0.46, 2.1, pal.glass, s * 0.76, 1.12, 0.42);
    addBox(root, cache, 0.08, 0.48, 0.12, pal.trimBlack, s * 0.76, 1.12, 0.24);
    addBox(root, cache, 0.1, 0.5, 0.3, pal.paint, s * 0.76, 1.12, 1.48, -0.32, 0, 0);
  }

  // Sporty roof-edge rear hatch spoiler
  addBox(root, cache, 1.56, 0.07, 0.3, pal.trimBlack, 0, 1.43, 1.58, 0.12, 0, 0);
  for (const ex of [-0.46, 0.46]) {
    addCyl(root, cache, 0.045, 0.045, 0.14, 10, pal.chrome, ex, 0.26, 2.06, Math.PI * 0.5, 0, 0, false);
  }

  addSideMirrors(root, cache, pal, 0.94, 0.98, -0.52);
  addFourWheels(root, pivots, cache, pal, 0.86, -1.26, 1.24, 0.33, 0.23, 0.33, 0.23, 0x363b44);
  addHeadlights(root, pivots, cache, pal, 0.66, 0.62, -2.01, 0.3, 0.14, 0.1);
  addTaillights(root, pivots, cache, pal, 0.66, 0.72, 2.02, 0.34, 0.18, 0.08);
  addSteeringWheel(root, pivots, cache, pal, -0.38, 0.98, -0.42, 0.16);
}

// ---------------------------------------------------------------------------
// 8. SF_TAXI: San Francisco yellow cab sedan with illuminated roof TAXI sign
//    & checkered side stripe
// ---------------------------------------------------------------------------
function buildSfTaxi(root: THREE.Group, pivots: AssetPivots, cache: SharedAssetCache, paintHex: number): void {
  const pal = makePalette(cache, paintHex, 0.24, 0.82);
  const whiteMat = cache.getPaint(0xf5f5f5, 0.3, 0.6);
  const blackMat = cache.getPaint(0x14161a, 0.35, 0.5);

  // Classic SF 4-door cab body
  addBox(root, cache, 1.88, 0.58, 4.82, pal.paint, 0, 0.58, 0.0);
  // Black bumpers & chrome front grille
  addBox(root, cache, 1.9, 0.16, 0.16, pal.trimBlack, 0, 0.36, -2.42);
  addBox(root, cache, 1.9, 0.16, 0.16, pal.trimBlack, 0, 0.36, 2.42);
  addBox(root, cache, 0.96, 0.24, 0.1, pal.chrome, 0, 0.6, -2.41);

  // Checkered black-and-white taxi stripe along both sides
  for (const s of [-1, 1]) {
    for (let i = 0; i < 12; i++) {
      const zPos = -1.65 + i * 0.3;
      addBox(
        root,
        cache,
        0.04,
        0.09,
        0.28,
        i % 2 === 0 ? blackMat : whiteMat,
        s * 0.95,
        0.64,
        zPos,
        0,
        0,
        0,
        false
      );
    }
  }

  // Sedan cabin
  addBox(root, cache, 1.5, 0.48, 2.02, pal.interior, 0, 1.08, 0.06, 0, 0, 0, false);
  addBox(root, cache, 1.56, 0.09, 1.58, pal.paint, 0, 1.44, 0.08);
  addBox(root, cache, 1.52, 0.54, 0.08, pal.glass, 0, 1.14, -0.88, 0.46, 0, 0);
  addBox(root, cache, 1.52, 0.52, 0.08, pal.glass, 0, 1.14, 1.06, -0.46, 0, 0);
  for (const s of [-1, 1]) {
    addBox(root, cache, 0.06, 0.44, 1.7, pal.glass, s * 0.77, 1.14, 0.08);
    addBox(root, cache, 0.08, 0.46, 0.12, pal.trimBlack, s * 0.77, 1.14, 0.02);
  }

  // Illuminated rooftop TAXI sign pod
  const taxiGlow = cache.getEmissive(0xffe878, 1.9);
  addBox(root, cache, 0.68, 0.06, 0.26, pal.trimBlack, 0, 1.5, -0.05);
  addBox(root, cache, 0.62, 0.18, 0.22, taxiGlow, 0, 1.61, -0.05, 0, 0, 0, false);
  addBox(root, cache, 0.42, 0.08, 0.24, blackMat, 0, 1.61, -0.05, 0, 0, 0, false);

  addSideMirrors(root, cache, pal, 0.96, 1.0, -0.62, pal.trimBlack);
  addFourWheels(root, pivots, cache, pal, 0.88, -1.46, 1.42, 0.34, 0.24, 0.34, 0.24, 0x9aa0aa);
  addHeadlights(root, pivots, cache, pal, 0.68, 0.62, -2.41, 0.3, 0.16, 0.1);
  addTaillights(root, pivots, cache, pal, 0.68, 0.66, 2.41, 0.34, 0.16, 0.08);
  addSteeringWheel(root, pivots, cache, pal, -0.4, 1.0, -0.5, 0.17);
}

// ---------------------------------------------------------------------------
// 9. LUXURY_SUV: tall full-size 2-box SUV, roof rails, large alloys,
//    wide upright grille
// ---------------------------------------------------------------------------
function buildLuxurySuv(root: THREE.Group, pivots: AssetPivots, cache: SharedAssetCache, paintHex: number): void {
  const pal = makePalette(cache, paintHex, 0.16, 0.95);

  // High commanding 2-box SUV body
  addBox(root, cache, 2.02, 0.74, 4.98, pal.paint, 0, 0.78, 0.0);
  // Side running boards
  for (const s of [-1, 1]) {
    addBox(root, cache, 0.16, 0.07, 2.45, pal.trimBlack, s * 1.04, 0.36, 0.08);
  }

  // Wide upright chrome grille
  addBox(root, cache, 1.18, 0.48, 0.12, pal.chrome, 0, 0.8, -2.49);
  for (let i = 0; i < 5; i++) {
    addBox(root, cache, 1.08, 0.035, 0.14, pal.darkMetal, 0, 0.62 + i * 0.09, -2.5, 0, 0, 0, false);
  }

  // Tall boxy tinted 2-box greenhouse
  addBox(root, cache, 1.72, 0.64, 3.05, pal.interior, 0, 1.42, 0.62, 0, 0, 0, false);
  addBox(root, cache, 1.84, 0.1, 2.94, pal.paint, 0, 1.82, 0.64);
  // Windshield & vertical rear hatch glass
  addBox(root, cache, 1.78, 0.66, 0.08, pal.glass, 0, 1.46, -0.98, 0.36, 0, 0);
  addBox(root, cache, 1.76, 0.64, 0.08, pal.glass, 0, 1.46, 2.38, -0.14, 0, 0);
  for (const s of [-1, 1]) {
    addBox(root, cache, 0.07, 0.6, 3.16, pal.glass, s * 0.91, 1.46, 0.66);
    addBox(root, cache, 0.09, 0.62, 0.14, pal.trimBlack, s * 0.92, 1.46, -0.05);
    addBox(root, cache, 0.09, 0.62, 0.14, pal.trimBlack, s * 0.92, 1.46, 1.02);
    // Brushed aluminum roof rails
    addBox(root, cache, 0.06, 0.08, 2.65, pal.chrome, s * 0.78, 1.9, 0.64);
  }

  addSideMirrors(root, cache, pal, 1.08, 1.24, -0.72);
  addFourWheels(root, pivots, cache, pal, 0.96, -1.52, 1.52, 0.44, 0.3, 0.44, 0.3, 0xdce2ea);
  addHeadlights(root, pivots, cache, pal, 0.78, 0.88, -2.48, 0.32, 0.18, 0.1);
  addTaillights(root, pivots, cache, pal, 0.84, 0.96, 2.49, 0.2, 0.46, 0.08);
  addSteeringWheel(root, pivots, cache, pal, -0.46, 1.32, -0.58, 0.18);
}

// ---------------------------------------------------------------------------
// 10. OFFROAD_PICKUP: lifted 4x4 crew cab, open cargo bed, roll bar with roof
//     lights, oversized knobby tires
// ---------------------------------------------------------------------------
function buildOffroadPickup(root: THREE.Group, pivots: AssetPivots, cache: SharedAssetCache, paintHex: number): void {
  const pal = makePalette(cache, paintHex, 0.34, 0.55);

  // Lifted ladder frame & steel front skid plate + winch bumper
  addBox(root, cache, 1.4, 0.18, 4.9, pal.darkMetal, 0, 0.58, 0.0);
  addBox(root, cache, 2.08, 0.24, 0.32, pal.trimBlack, 0, 0.72, -2.68);
  addBox(root, cache, 1.1, 0.1, 0.56, pal.chrome, 0, 0.52, -2.42, 0.42, 0, 0);

  // High hood + 4-door crew cab
  addBox(root, cache, 1.98, 0.62, 1.68, pal.paint, 0, 1.04, -1.78);
  addBox(root, cache, 1.48, 0.34, 0.12, pal.trimBlack, 0, 1.06, -2.62);
  addBox(root, cache, 1.96, 0.66, 1.92, pal.paint, 0, 1.06, -0.02);

  // Crew cab greenhouse
  addBox(root, cache, 1.66, 0.56, 1.72, pal.interior, 0, 1.62, -0.06, 0, 0, 0, false);
  addBox(root, cache, 1.8, 0.1, 1.66, pal.paint, 0, 1.96, -0.04);
  addBox(root, cache, 1.74, 0.58, 0.08, pal.glass, 0, 1.64, -0.98, 0.34, 0, 0);
  addBox(root, cache, 1.74, 0.52, 0.08, pal.glass, 0, 1.64, 0.86);
  for (const s of [-1, 1]) {
    addBox(root, cache, 0.06, 0.52, 1.68, pal.glass, s * 0.89, 1.64, -0.06);
    addBox(root, cache, 0.09, 0.54, 0.14, pal.trimBlack, s * 0.9, 1.64, -0.08);
    // Flared black off-road fender arches
    addBox(root, cache, 0.22, 0.24, 1.18, pal.trimBlack, s * 1.04, 0.88, -1.66);
    addBox(root, cache, 0.22, 0.24, 1.18, pal.trimBlack, s * 1.04, 0.88, 1.66);
  }

  // Open recessed cargo bed (left wall, right wall, floor, tailgate)
  addBox(root, cache, 1.88, 0.12, 1.86, pal.trimBlack, 0, 0.84, 1.78);
  for (const s of [-1, 1]) {
    addBox(root, cache, 0.14, 0.62, 1.88, pal.paint, s * 0.92, 1.1, 1.78);
  }
  addBox(root, cache, 1.96, 0.62, 0.14, pal.paint, 0, 1.1, 2.66);
  addBox(root, cache, 2.04, 0.2, 0.22, pal.trimBlack, 0, 0.68, 2.74);

  // Tubular black roll bar in bed + 4 roof off-road floodlights
  for (const s of [-1, 1]) {
    addCapsule(root, cache, 0.045, 0.82, pal.trimBlack, s * 0.76, 1.68, 1.08);
    addCapsule(root, cache, 0.04, 0.88, pal.trimBlack, s * 0.76, 1.56, 1.5, 0.75, 0, 0);
  }
  addCapsule(root, cache, 0.045, 1.5, pal.trimBlack, 0, 2.08, 1.08, 0, 0, Math.PI * 0.5);
  for (const lx of [-0.52, -0.18, 0.18, 0.52]) {
    addCyl(root, cache, 0.09, 0.09, 0.08, 10, pal.trimBlack, lx, 2.18, 1.06, Math.PI * 0.5, 0, 0, false);
    addCyl(root, cache, 0.075, 0.075, 0.04, 10, pal.headlightMat, lx, 2.18, 1.01, Math.PI * 0.5, 0, 0, false);
  }

  addSideMirrors(root, cache, pal, 1.08, 1.46, -0.78, pal.trimBlack);
  addFourWheels(root, pivots, cache, pal, 1.02, -1.66, 1.66, 0.54, 0.36, 0.54, 0.36, 0x262930, true);
  addHeadlights(root, pivots, cache, pal, 0.74, 1.12, -2.63, 0.28, 0.18, 0.1);
  addTaillights(root, pivots, cache, pal, 0.84, 1.12, 2.74, 0.18, 0.36, 0.08);
  addSteeringWheel(root, pivots, cache, pal, -0.44, 1.52, -0.62, 0.18);
}

// ---------------------------------------------------------------------------
// 11. RETRO_VAN: rounded classic camper/surf van, split front windshield,
//     two-tone paint, roof rack
// ---------------------------------------------------------------------------
function buildRetroVan(root: THREE.Group, pivots: AssetPivots, cache: SharedAssetCache, paintHex: number): void {
  const pal = makePalette(cache, paintHex, 0.26, 0.78);
  const creamMat = cache.getPaint(0xf5f0e1, 0.26, 0.78);

  // Two-tone van body: colored lower half + cream upper half
  addBox(root, cache, 1.8, 0.76, 4.44, pal.paint, 0, 0.68, 0.0);
  addBox(root, cache, 1.74, 0.76, 4.32, creamMat, 0, 1.42, 0.04);
  // Rounded roof dome
  addBox(root, cache, 1.62, 0.16, 4.14, creamMat, 0, 1.84, 0.06);
  // Classic V-shaped front badge + chrome bumpers
  addCyl(root, cache, 0.14, 0.14, 0.06, 12, pal.chrome, 0, 0.84, -2.23, Math.PI * 0.5, 0, 0, false);
  addBox(root, cache, 1.86, 0.14, 0.16, pal.chrome, 0, 0.36, -2.28);
  addBox(root, cache, 1.86, 0.14, 0.16, pal.chrome, 0, 0.36, 2.28);

  // Iconic split front windshield (left + right panes with center cream pillar)
  addBox(root, cache, 0.7, 0.54, 0.08, pal.glass, -0.4, 1.44, -2.14, 0.12, 0.06, 0);
  addBox(root, cache, 0.7, 0.54, 0.08, pal.glass, 0.4, 1.44, -2.14, 0.12, -0.06, 0);
  addBox(root, cache, 0.1, 0.56, 0.1, creamMat, 0, 1.44, -2.15, 0.12, 0, 0);

  // Side camper windows (3 per side) + rear window
  for (const s of [-1, 1]) {
    for (const wz of [-1.25, 0.05, 1.25]) {
      addBox(root, cache, 0.06, 0.48, 0.96, pal.glass, s * 0.88, 1.46, wz);
    }
  }
  addBox(root, cache, 1.24, 0.46, 0.08, pal.glass, 0, 1.46, 2.21);

  // Full-length metal roof rack + classic surfboard
  for (const s of [-1, 1]) {
    addBox(root, cache, 0.05, 0.12, 3.1, pal.chrome, s * 0.72, 1.98, 0.25);
  }
  for (let i = 0; i < 6; i++) {
    addBox(root, cache, 1.44, 0.04, 0.06, pal.chrome, 0, 1.96, -1.1 + i * 0.54, 0, 0, 0, false);
  }
  const surfMat = cache.getPaint(0xffb703, 0.2, 0.9);
  addSphere(root, cache, 0.34, 12, 8, surfMat, 0.18, 2.05, 0.2, 0.82, 0.18, 3.6);

  addSideMirrors(root, cache, pal, 0.96, 1.32, -1.96, pal.chrome);
  addFourWheels(root, pivots, cache, pal, 0.84, -1.32, 1.32, 0.34, 0.22, 0.34, 0.22, 0xe8e4d8);
  addHeadlights(root, pivots, cache, pal, 0.62, 0.72, -2.24, 0.24, 0.24, 0.08, true);
  addTaillights(root, pivots, cache, pal, 0.68, 0.74, 2.24, 0.16, 0.24, 0.08);
  addSteeringWheel(root, pivots, cache, pal, -0.44, 1.24, -1.68, 0.19);
}

// ---------------------------------------------------------------------------
// 12. BOX_TRUCK: cab-over-engine forward cab + tall white cargo box body
//     + rear bumper step
// ---------------------------------------------------------------------------
function buildBoxTruck(root: THREE.Group, pivots: AssetPivots, cache: SharedAssetCache, paintHex: number): void {
  const pal = makePalette(cache, paintHex, 0.34, 0.5);
  const boxMat = cache.getPaint(0xf2f4f7, 0.42, 0.35);

  // Chassis frame rails
  addBox(root, cache, 1.56, 0.22, 6.2, pal.darkMetal, 0, 0.56, 0.0);

  // Cab-over-engine (COE) flat-nosed forward cab
  addBox(root, cache, 2.12, 1.66, 1.72, pal.paint, 0, 1.44, -2.38);
  addBox(root, cache, 1.98, 0.78, 0.08, pal.glass, 0, 1.72, -3.24, 0.08, 0, 0);
  addBox(root, cache, 1.44, 0.38, 0.1, pal.trimBlack, 0, 1.02, -3.25);
  addBox(root, cache, 2.18, 0.22, 0.18, pal.trimBlack, 0, 0.62, -3.28);
  for (const s of [-1, 1]) {
    addBox(root, cache, 0.06, 0.66, 1.06, pal.glass, s * 1.06, 1.72, -2.48);
  }
  // Cab roof aero fairing
  addBox(root, cache, 1.98, 0.62, 1.18, pal.paint, 0, 2.48, -2.14, 0.44, 0, 0);

  // Tall wide white cargo box body + vertical structural ribs
  addBox(root, cache, 2.34, 2.28, 4.46, boxMat, 0, 1.94, 0.88);
  for (let i = 0; i < 5; i++) {
    const rz = -1.0 + i * 0.94;
    for (const s of [-1, 1]) {
      addBox(root, cache, 0.04, 2.24, 0.08, pal.chrome, s * 1.18, 1.94, rz, 0, 0, 0, false);
    }
  }
  // Upper corner clearance lights
  for (const s of [-1, 1]) {
    addBox(root, cache, 0.12, 0.08, 0.08, pal.amberMat, s * 1.04, 2.98, -1.36, 0, 0, 0, false);
    addBox(root, cache, 0.12, 0.08, 0.08, pal.taillightMat, s * 1.04, 2.98, 3.12, 0, 0, 0, false);
  }

  // Heavy steel rear bumper step
  addBox(root, cache, 2.28, 0.16, 0.32, pal.darkMetal, 0, 0.64, 3.22);

  addSideMirrors(root, cache, pal, 1.24, 1.74, -3.02, pal.trimBlack);
  addFourWheels(root, pivots, cache, pal, 1.02, -2.22, 1.72, 0.44, 0.28, 0.46, 0.38, 0xb8bec8);
  addHeadlights(root, pivots, cache, pal, 0.8, 0.9, -3.25, 0.28, 0.18, 0.08);
  addTaillights(root, pivots, cache, pal, 0.94, 0.88, 3.13, 0.24, 0.14, 0.08);
  addSteeringWheel(root, pivots, cache, pal, -0.54, 1.54, -2.86, 0.21);
}

// ---------------------------------------------------------------------------
// 13. SEMI_TRUCK: heavy 18-wheeler tractor (long chrome nose, sleeper cab,
//     twin vertical chrome exhaust stacks, fifth-wheel hitch, tandem rear axles)
// ---------------------------------------------------------------------------
function buildSemiTruck(root: THREE.Group, pivots: AssetPivots, cache: SharedAssetCache, paintHex: number): void {
  const pal = makePalette(cache, paintHex, 0.2, 0.9);

  // Heavy steel ladder frame rails extending back to tandem axles
  addBox(root, cache, 1.24, 0.26, 7.4, pal.darkMetal, 0, 0.68, 0.0);

  // Long sculpted nose + towering chrome slatted radiator grille + heavy chrome bumper
  addBox(root, cache, 1.66, 1.14, 2.24, pal.paint, 0, 1.42, -2.56);
  addBox(root, cache, 1.32, 1.08, 0.16, pal.chrome, 0, 1.4, -3.72);
  addBox(root, cache, 2.44, 0.36, 0.22, pal.chrome, 0, 0.64, -3.82);
  // Front fenders
  for (const s of [-1, 1]) {
    addBox(root, cache, 0.44, 0.48, 1.56, pal.paint, s * 1.02, 1.04, -2.74);
    // Chrome cylindrical air cleaners + side fuel tanks
    addCyl(root, cache, 0.16, 0.16, 0.62, 12, pal.chrome, s * 0.96, 1.64, -1.52);
    addCyl(root, cache, 0.28, 0.28, 1.66, 12, pal.chrome, s * 0.96, 0.68, -0.32, Math.PI * 0.5, 0, 0);
  }

  // Day cab + high-roof sleeper cab
  addBox(root, cache, 2.28, 1.72, 1.38, pal.paint, 0, 1.88, -0.82);
  addBox(root, cache, 2.34, 2.34, 1.78, pal.paint, 0, 2.2, 0.72);
  // Sun visor & split truck windshield
  addBox(root, cache, 2.24, 0.14, 0.34, pal.chrome, 0, 2.68, -1.62, 0.18, 0, 0);
  addBox(root, cache, 0.96, 0.66, 0.08, pal.glass, -0.52, 2.24, -1.52, 0.08, 0, 0);
  addBox(root, cache, 0.96, 0.66, 0.08, pal.glass, 0.52, 2.24, -1.52, 0.08, 0, 0);
  for (const s of [-1, 1]) {
    addBox(root, cache, 0.06, 0.62, 0.92, pal.glass, s * 1.15, 2.22, -0.88);
    addBox(root, cache, 0.06, 0.44, 0.64, pal.glass, s * 1.18, 2.46, 0.76);
  }

  // Twin vertical chrome exhaust stacks towering behind the cab
  for (const s of [-1, 1]) {
    addCyl(root, cache, 0.09, 0.09, 2.68, 12, pal.chrome, s * 1.18, 2.32, 0.06);
    addCyl(root, cache, 0.13, 0.13, 1.15, 12, pal.chrome, s * 1.18, 2.02, 0.06);
  }

  // Fifth-wheel hitch plate over rear tandem axles
  addCyl(root, cache, 0.54, 0.54, 0.12, 14, pal.darkMetal, 0, 0.92, 2.46);
  addBox(root, cache, 0.88, 0.1, 0.62, pal.darkMetal, 0, 0.94, 2.64);

  // 5 amber cab roof clearance lights
  for (const lx of [-0.82, -0.41, 0, 0.41, 0.82]) {
    addBox(root, cache, 0.1, 0.07, 0.08, pal.amberMat, lx, 2.78, -1.48, 0, 0, 0, false);
  }

  addSideMirrors(root, cache, pal, 1.38, 2.18, -1.26, pal.chrome);

  // Front steer axle + tandem rear drive axles (RL/RR + RL2/RR2)
  addFourWheels(root, pivots, cache, pal, 1.06, -2.76, 1.98, 0.52, 0.3, 0.52, 0.44, 0xdce0e8);
  addWheel(root, pivots, cache, pal, {
    name: 'Wheel_RL2',
    x: -1.06,
    z: 3.16,
    radius: 0.52,
    width: 0.44,
    rimHex: 0xdce0e8,
  });
  addWheel(root, pivots, cache, pal, {
    name: 'Wheel_RR2',
    x: 1.06,
    z: 3.16,
    radius: 0.52,
    width: 0.44,
    rimHex: 0xdce0e8,
  });

  addHeadlights(root, pivots, cache, pal, 0.98, 1.02, -3.54, 0.24, 0.24, 0.1, true);
  addTaillights(root, pivots, cache, pal, 0.56, 0.72, 3.72, 0.26, 0.12, 0.08);
  addSteeringWheel(root, pivots, cache, pal, -0.56, 2.02, -1.16, 0.22);
}

// ---------------------------------------------------------------------------
// 14. CITY_BUS: long SF Muni transit bus, panoramic side windows,
//     destination LED board, rooftop AC pods
// ---------------------------------------------------------------------------
function buildCityBus(root: THREE.Group, pivots: AssetPivots, cache: SharedAssetCache, paintHex: number): void {
  const pal = makePalette(cache, paintHex, 0.26, 0.72);
  const muniRed = cache.getPaint(0xc8102e, 0.24, 0.75);
  const muniGrey = cache.getPaint(0x6e7580, 0.34, 0.5);

  // Long low-floor transit bus body
  addBox(root, cache, 2.48, 2.46, 10.6, pal.paint, 0, 1.56, 0.0);
  // SF Muni crimson & grey side ribbon stripes
  for (const s of [-1, 1]) {
    addBox(root, cache, 0.04, 0.28, 10.4, muniRed, s * 1.25, 0.94, 0.0, 0, 0, 0, false);
    addBox(root, cache, 0.04, 0.18, 10.4, muniGrey, s * 1.25, 0.68, 0.0, 0, 0, 0, false);
  }
  // Heavy black transit bumpers
  addBox(root, cache, 2.52, 0.28, 0.2, pal.trimBlack, 0, 0.5, -5.34);
  addBox(root, cache, 2.52, 0.28, 0.2, pal.trimBlack, 0, 0.5, 5.34);

  // Huge panoramic front windshield + glowing amber destination LED board
  addBox(root, cache, 2.3, 1.24, 0.08, pal.glass, 0, 1.72, -5.31, 0.06, 0, 0);
  addBox(root, cache, 1.9, 0.3, 0.1, pal.trimBlack, 0, 2.54, -5.31);
  addBox(root, cache, 1.66, 0.18, 0.12, pal.amberMat, 0, 2.54, -5.32, 0, 0, 0, false);

  // Panoramic continuous tinted side windows + vertical mullions
  for (const s of [-1, 1]) {
    addBox(root, cache, 0.06, 1.06, 9.6, pal.glass, s * 1.24, 1.88, 0.12);
    for (let i = 0; i < 6; i++) {
      addBox(root, cache, 0.08, 1.08, 0.12, pal.trimBlack, s * 1.25, 1.88, -3.6 + i * 1.52, 0, 0, 0, false);
    }
  }
  // Curbside (right) front & center folding door frames
  for (const dz of [-4.12, 0.35]) {
    addBox(root, cache, 0.08, 1.86, 1.04, pal.trimBlack, 1.25, 1.38, dz, 0, 0, 0, false);
    addBox(root, cache, 0.09, 1.56, 0.88, pal.glass, 1.25, 1.46, dz, 0, 0, 0, false);
  }

  // Two rooftop HVAC / AC pods
  addBox(root, cache, 1.84, 0.28, 2.1, pal.paint, 0, 2.92, -1.6);
  addBox(root, cache, 1.84, 0.28, 2.4, pal.paint, 0, 2.92, 2.1);

  addSideMirrors(root, cache, pal, 1.42, 1.98, -5.18, pal.trimBlack);
  addFourWheels(root, pivots, cache, pal, 1.14, -3.22, 3.04, 0.48, 0.32, 0.48, 0.38, 0xc8ced6);
  addHeadlights(root, pivots, cache, pal, 0.94, 0.78, -5.32, 0.32, 0.16, 0.08);
  addTaillights(root, pivots, cache, pal, 1.02, 1.04, 5.32, 0.2, 0.44, 0.08);
  addSteeringWheel(root, pivots, cache, pal, -0.78, 1.46, -4.78, 0.24);
}

// ---------------------------------------------------------------------------
// 15. SF_CABLE_CAR: iconic San Francisco open-sided maroon/gold wooden cable
//     car trolley, clerestory roof, brass bell, grab poles, bogie wheels
// ---------------------------------------------------------------------------
function buildSfCableCar(root: THREE.Group, pivots: AssetPivots, cache: SharedAssetCache, paintHex: number): void {
  const pal = makePalette(cache, paintHex, 0.32, 0.65);
  const goldMat = cache.getPaint(0xd4a017, 0.28, 0.7);
  const creamMat = cache.getPaint(0xf2ead3, 0.35, 0.5);
  const woodMat = cache.getFabric(0x6b3e26, 0.76);
  const brassMat = cache.getMetal(0xd9a838, 0.2, 0.92);

  // Undercarriage bogie frame & wooden deck + side running boards
  addBox(root, cache, 1.62, 0.24, 6.4, pal.darkMetal, 0, 0.44, 0.0);
  addBox(root, cache, 2.28, 0.14, 8.1, woodMat, 0, 0.64, 0.0);
  for (const s of [-1, 1]) {
    addBox(root, cache, 0.22, 0.08, 7.2, woodMat, s * 1.2, 0.46, 0.0);
  }
  // Iron cowcatcher bumpers at both ends
  for (const sz of [-1, 1]) {
    addBox(root, cache, 2.1, 0.16, 0.24, pal.darkMetal, 0, 0.44, sz * 4.18);
    // Maroon & gold gripman end dashboards
    addBox(root, cache, 1.98, 0.88, 0.14, pal.paint, 0, 1.14, sz * 3.96);
    addBox(root, cache, 1.98, 0.14, 0.16, goldMat, 0, 1.16, sz * 3.97, 0, 0, 0, false);
  }

  // Enclosed center wooden cabin with cream window mullions
  addBox(root, cache, 2.18, 0.86, 3.4, pal.paint, 0, 1.14, 0.0);
  addBox(root, cache, 2.22, 0.14, 3.44, goldMat, 0, 1.18, 0.0, 0, 0, 0, false);
  for (const s of [-1, 1]) {
    addBox(root, cache, 0.08, 0.92, 3.24, pal.glass, s * 1.08, 2.02, 0.0);
    for (let i = 0; i < 5; i++) {
      addBox(root, cache, 0.1, 0.96, 0.1, creamMat, s * 1.09, 2.02, -1.56 + i * 0.78);
    }
    // Open-sided wooden benches in front & rear sections
    for (const bz of [-2.65, 2.65]) {
      addBox(root, cache, 0.46, 0.12, 1.72, woodMat, s * 0.74, 1.06, bz);
      addBox(root, cache, 0.1, 0.46, 1.72, woodMat, s * 0.48, 1.32, bz);
    }
    // Vertical brass grab poles along open-sided sections
    for (const pz of [-3.6, -2.7, -1.85, 1.85, 2.7, 3.6]) {
      addCyl(root, cache, 0.025, 0.025, 1.96, 8, brassMat, s * 1.06, 1.66, pz, 0, 0, 0, false);
    }
  }
  // Cabin front & rear bulkheads with glass
  for (const sz of [-1, 1]) {
    addBox(root, cache, 2.14, 1.84, 0.12, creamMat, 0, 1.64, sz * 1.68);
    addBox(root, cache, 1.56, 0.82, 0.14, pal.glass, 0, 2.02, sz * 1.68);
  }

  // Iconic overhanging roof + raised clerestory monitor roof with amber transom windows
  addBox(root, cache, 2.38, 0.14, 8.24, creamMat, 0, 2.68, 0.0);
  addBox(root, cache, 1.54, 0.34, 6.2, pal.paint, 0, 2.92, 0.0);
  addBox(root, cache, 1.68, 0.12, 6.46, woodMat, 0, 3.14, 0.0);
  const transomGlow = cache.getEmissive(0xffd27d, 1.2);
  for (const s of [-1, 1]) {
    addBox(root, cache, 0.06, 0.18, 5.8, transomGlow, s * 0.78, 2.92, 0.0, 0, 0, 0, false);
  }

  // Shiny brass bell mounted on roof ends
  for (const sz of [-1, 1]) {
    addCyl(root, cache, 0.06, 0.14, 0.18, 12, brassMat, 0, 2.86, sz * 3.55);
  }

  // Flanged steel bogie wheels
  addFourWheels(root, pivots, cache, pal, 0.82, -2.15, 2.15, 0.32, 0.14, 0.32, 0.14, 0x777e88, false, true);
  addHeadlights(root, pivots, cache, pal, 0.54, 1.18, -4.06, 0.22, 0.22, 0.1, true);
  addTaillights(root, pivots, cache, pal, 0.68, 1.18, 4.06, 0.18, 0.18, 0.08);
  // Gripman brake/steering wheel control
  addSteeringWheel(root, pivots, cache, pal, 0, 1.38, -3.55, 0.18);
}

// ---------------------------------------------------------------------------
// 16. POLICE_CRUISER: black-and-white SFPD interceptor with front push bar,
//     red/blue roof LED lightbar, spotlight
// ---------------------------------------------------------------------------
function buildPoliceCruiser(root: THREE.Group, pivots: AssetPivots, cache: SharedAssetCache, paintHex: number): void {
  const pal = makePalette(cache, paintHex, 0.16, 0.94);
  const whiteMat = cache.getPaint(0xf4f6f9, 0.18, 0.92);

  // Black front & rear quarters + crisp white doors & roof (classic SFPD B&W)
  addBox(root, cache, 1.92, 0.58, 1.56, pal.paint, 0, 0.58, -1.7);
  addBox(root, cache, 1.92, 0.58, 1.88, whiteMat, 0, 0.58, 0.02);
  addBox(root, cache, 1.92, 0.58, 1.52, pal.paint, 0, 0.58, 1.72);
  addBox(root, cache, 1.24, 0.24, 0.1, pal.trimBlack, 0, 0.58, -2.49);

  // Heavy-duty matte-black steel front push bar (bull bar)
  for (const s of [-1, 1]) {
    addBox(root, cache, 0.09, 0.52, 0.18, pal.trimBlack, s * 0.44, 0.56, -2.62);
  }
  addBox(root, cache, 0.96, 0.08, 0.08, pal.trimBlack, 0, 0.72, -2.66);
  addBox(root, cache, 0.96, 0.08, 0.08, pal.trimBlack, 0, 0.44, -2.66);

  // Interceptor cabin with white roof
  addBox(root, cache, 1.52, 0.48, 2.06, pal.interior, 0, 1.08, 0.06, 0, 0, 0, false);
  addBox(root, cache, 1.58, 0.09, 1.62, whiteMat, 0, 1.44, 0.08);
  addBox(root, cache, 1.54, 0.54, 0.08, pal.glass, 0, 1.14, -0.9, 0.48, 0, 0);
  addBox(root, cache, 1.54, 0.52, 0.08, pal.glass, 0, 1.14, 1.08, -0.48, 0, 0);
  for (const s of [-1, 1]) {
    addBox(root, cache, 0.06, 0.44, 1.74, pal.glass, s * 0.78, 1.14, 0.08);
    addBox(root, cache, 0.08, 0.46, 0.12, pal.trimBlack, s * 0.78, 1.14, 0.02);
  }

  // Red/blue aerodynamic roof LED lightbar
  addEmergencyLightbar(root, cache, pal, 1.5, -0.02, 1.32, false);

  // Driver-side A-pillar tactical spotlight
  addCyl(root, cache, 0.09, 0.07, 0.14, 10, pal.trimBlack, -0.94, 1.18, -0.78, Math.PI * 0.5, 0, 0, false);
  addCyl(root, cache, 0.075, 0.075, 0.04, 10, pal.headlightMat, -0.94, 1.18, -0.86, Math.PI * 0.5, 0, 0, false);

  // Dual interceptor exhausts
  for (const ex of [-0.58, 0.58]) {
    addCyl(root, cache, 0.045, 0.045, 0.16, 10, pal.chrome, ex, 0.28, 2.52, Math.PI * 0.5, 0, 0, false);
  }

  addSideMirrors(root, cache, pal, 0.98, 1.0, -0.62, pal.trimBlack);
  addFourWheels(root, pivots, cache, pal, 0.9, -1.5, 1.48, 0.35, 0.25, 0.35, 0.25, 0x20232a);
  addHeadlights(root, pivots, cache, pal, 0.7, 0.64, -2.49, 0.32, 0.14, 0.1);
  addTaillights(root, pivots, cache, pal, 0.68, 0.68, 2.49, 0.42, 0.14, 0.08);
  addSteeringWheel(root, pivots, cache, pal, -0.4, 1.0, -0.52, 0.17);
}

// ---------------------------------------------------------------------------
// 17. SWAT_VAN: heavy armored matte-navy tactical truck, sloped armored nose,
//     roof turret hatch, side gun ports, ram bumper
// ---------------------------------------------------------------------------
function buildSwatVan(root: THREE.Group, pivots: AssetPivots, cache: SharedAssetCache, paintHex: number): void {
  const pal = makePalette(cache, paintHex, 0.64, 0.08);

  // Heavy steel chassis + massive front ram bumper
  addBox(root, cache, 2.38, 0.44, 0.42, pal.trimBlack, 0, 0.72, -3.14);
  addBox(root, cache, 1.56, 0.32, 0.24, pal.darkMetal, 0, 0.78, -3.38);

  // Sloped armored nose + ballistic louvered grille
  addBox(root, cache, 2.22, 0.78, 1.52, pal.paint, 0, 1.18, -2.26, 0.14, 0, 0);
  addBox(root, cache, 1.38, 0.48, 0.14, pal.trimBlack, 0, 1.12, -3.02);

  // Armored slab-sided troop compartment
  addBox(root, cache, 2.34, 1.58, 4.46, pal.paint, 0, 1.58, 0.56);
  // Sloped armored windshield visor + split ballistic glass
  addBox(root, cache, 2.18, 0.58, 0.12, pal.paint, 0, 1.88, -1.62, 0.3, 0, 0);
  addBox(root, cache, 0.84, 0.36, 0.14, pal.glass, -0.5, 1.88, -1.64, 0.3, 0, 0);
  addBox(root, cache, 0.84, 0.36, 0.14, pal.glass, 0.5, 1.88, -1.64, 0.3, 0, 0);

  // Side armored gun ports (3 per side), running boards & roof grab rails
  for (const s of [-1, 1]) {
    addBox(root, cache, 0.24, 0.08, 3.8, pal.trimBlack, s * 1.24, 0.56, 0.45);
    addBox(root, cache, 0.06, 0.06, 3.4, pal.darkMetal, s * 1.14, 2.44, 0.65);
    for (const gz of [-0.55, 0.55, 1.65]) {
      addBox(root, cache, 0.08, 0.24, 0.34, pal.glass, s * 1.18, 1.84, gz);
      addCyl(root, cache, 0.055, 0.055, 0.08, 8, pal.darkMetal, s * 1.19, 1.56, gz, 0, 0, Math.PI * 0.5, false);
    }
  }

  // Circular armored roof turret hatch + low-profile tactical strobe bar
  addCyl(root, cache, 0.58, 0.62, 0.22, 14, pal.darkMetal, 0, 2.48, 0.38);
  addBox(root, cache, 0.96, 0.34, 0.1, pal.paint, 0, 2.66, -0.14);
  addEmergencyLightbar(root, cache, pal, 2.38, -1.28, 1.48, false);

  addSideMirrors(root, cache, pal, 1.32, 1.72, -1.48, pal.trimBlack);
  addFourWheels(root, pivots, cache, pal, 1.08, -1.96, 1.78, 0.52, 0.36, 0.52, 0.36, 0x22262e, true);
  addHeadlights(root, pivots, cache, pal, 0.86, 1.06, -3.02, 0.26, 0.16, 0.1);
  addTaillights(root, pivots, cache, pal, 0.92, 1.14, 2.8, 0.22, 0.32, 0.08);
  addSteeringWheel(root, pivots, cache, pal, -0.56, 1.68, -1.26, 0.2);
}

// ---------------------------------------------------------------------------
// 18. FIRE_TRUCK: crimson SF fire engine with crew cab, pump panel, extendable
//     diagonal rooftop aerial ladder, emergency lightbar
// ---------------------------------------------------------------------------
function buildFireTruck(root: THREE.Group, pivots: AssetPivots, cache: SharedAssetCache, paintHex: number): void {
  const pal = makePalette(cache, paintHex, 0.18, 0.94);
  const whiteStripe = cache.getPaint(0xf5f7fa, 0.24, 0.8);

  // Heavy chassis + extended chrome front bumper
  addBox(root, cache, 1.66, 0.26, 9.1, pal.darkMetal, 0, 0.62, 0.0);
  addBox(root, cache, 2.52, 0.32, 0.42, pal.chrome, 0, 0.66, -4.76);

  // Flat-front SFFD crew cab
  addBox(root, cache, 2.42, 1.98, 2.86, pal.paint, 0, 1.68, -3.18);
  addBox(root, cache, 1.56, 0.56, 0.12, pal.chrome, 0, 1.18, -4.62);
  addBox(root, cache, 1.04, 0.72, 0.08, pal.glass, -0.56, 2.04, -4.61);
  addBox(root, cache, 1.04, 0.72, 0.08, pal.glass, 0.56, 2.04, -4.61);
  for (const s of [-1, 1]) {
    addBox(root, cache, 0.06, 0.66, 2.2, pal.glass, s * 1.22, 2.04, -3.14);
    addBox(root, cache, 0.04, 0.18, 9.0, whiteStripe, s * 1.24, 1.18, 0.0, 0, 0, 0, false);
  }

  // Mid-body metallic pump panel with valves + rear equipment compartments
  addBox(root, cache, 2.44, 1.62, 1.22, pal.chrome, 0, 1.5, -1.14);
  addBox(root, cache, 2.44, 1.66, 4.94, pal.paint, 0, 1.52, 1.96);
  for (const s of [-1, 1]) {
    // Pump gauges/valves
    for (const pz of [-1.42, -1.14, -0.86]) {
      addCyl(root, cache, 0.1, 0.1, 0.1, 10, pal.darkMetal, s * 1.24, 1.46, pz, 0, 0, Math.PI * 0.5, false);
    }
    // Silver roll-up compartment doors along sides
    for (const cz of [0.35, 1.75, 3.25]) {
      addBox(root, cache, 0.06, 1.16, 1.14, pal.chrome, s * 1.23, 1.56, cz, 0, 0, 0, false);
    }
  }

  // Extendable diagonal rooftop aerial ladder (rear turntable + angled truss rails + rungs)
  addCyl(root, cache, 0.68, 0.76, 0.36, 14, pal.darkMetal, 0, 2.52, 3.16);
  const ladderGroup = new THREE.Group();
  ladderGroup.position.set(0, 2.94, 0.42);
  ladderGroup.rotation.x = 0.06;
  for (const s of [-1, 1]) {
    addBox(ladderGroup, cache, 0.09, 0.32, 7.6, pal.chrome, s * 0.44, 0, 0);
  }
  for (let i = 0; i < 14; i++) {
    addBox(ladderGroup, cache, 0.84, 0.05, 0.06, pal.chrome, 0, -0.1, -3.5 + i * 0.54, 0, 0, 0, false);
  }
  root.add(ladderGroup);

  // Red/white roof emergency lightbar
  addEmergencyLightbar(root, cache, pal, 2.7, -4.18, 2.1, true);

  addSideMirrors(root, cache, pal, 1.4, 2.02, -4.42, pal.chrome);
  addFourWheels(root, pivots, cache, pal, 1.12, -3.46, 2.68, 0.52, 0.34, 0.52, 0.42, 0xe2e6ee);
  addHeadlights(root, pivots, cache, pal, 0.94, 1.16, -4.62, 0.3, 0.18, 0.08);
  addTaillights(root, pivots, cache, pal, 1.02, 1.12, 4.44, 0.2, 0.4, 0.08);
  addSteeringWheel(root, pivots, cache, pal, -0.68, 1.84, -4.08, 0.22);
}

// ---------------------------------------------------------------------------
// 19. AMBULANCE: white/red emergency box ambulance with cab, high-visibility
//     stripes, roof strobe bar
// ---------------------------------------------------------------------------
function buildAmbulance(root: THREE.Group, pivots: AssetPivots, cache: SharedAssetCache, paintHex: number): void {
  const pal = makePalette(cache, paintHex, 0.2, 0.9);
  const emsRed = cache.getPaint(0xd91424, 0.22, 0.85);
  const hiVisAmber = cache.getPaint(0xffb000, 0.24, 0.8);

  // Forward heavy-duty truck cab with sloped hood
  addBox(root, cache, 2.08, 0.72, 1.46, pal.paint, 0, 0.92, -2.32);
  addBox(root, cache, 1.32, 0.38, 0.12, pal.chrome, 0, 0.92, -3.06);
  addBox(root, cache, 2.14, 0.2, 0.2, pal.chrome, 0, 0.56, -3.12);
  addBox(root, cache, 2.06, 1.48, 1.38, pal.paint, 0, 1.38, -1.04);
  addBox(root, cache, 1.86, 0.64, 0.08, pal.glass, 0, 1.72, -1.76, 0.32, 0, 0);
  for (const s of [-1, 1]) {
    addBox(root, cache, 0.06, 0.56, 0.96, pal.glass, s * 1.04, 1.72, -1.08);
  }

  // Wide high-roof medical box module behind cab
  addBox(root, cache, 2.34, 2.02, 3.46, pal.paint, 0, 1.68, 1.36);
  // High-visibility red & amber side stripes + red cross emblem on both sides
  for (const s of [-1, 1]) {
    addBox(root, cache, 0.04, 0.26, 3.44, emsRed, s * 1.18, 1.24, 1.36, 0, 0, 0, false);
    addBox(root, cache, 0.04, 0.12, 3.44, hiVisAmber, s * 1.18, 1.02, 1.36, 0, 0, 0, false);
    // Red cross emblem
    addBox(root, cache, 0.05, 0.54, 0.18, emsRed, s * 1.18, 1.98, 1.36, 0, 0, 0, false);
    addBox(root, cache, 0.05, 0.18, 0.54, emsRed, s * 1.18, 1.98, 1.36, 0, 0, 0, false);
  }
  // Rear double medical doors + step bumper
  addBox(root, cache, 0.05, 1.74, 0.06, pal.darkMetal, 0, 1.64, 3.1, 0, 0, 0, false);
  for (const s of [-1, 1]) {
    addBox(root, cache, 0.52, 0.44, 0.06, pal.glass, s * 0.46, 2.04, 3.1);
  }
  addBox(root, cache, 2.32, 0.16, 0.28, pal.chrome, 0, 0.58, 3.2);

  // Roof strobe bar on cab + upper box front/rear emergency flashers
  addEmergencyLightbar(root, cache, pal, 2.15, -1.22, 1.78, true);
  const redFlash = cache.getEmissive(0xff1420, 2.3);
  for (const s of [-1, 1]) {
    addBox(root, cache, 0.26, 0.14, 0.08, redFlash, s * 0.88, 2.52, -0.38, 0, 0, 0, false);
    addBox(root, cache, 0.26, 0.14, 0.08, redFlash, s * 0.88, 2.52, 3.11, 0, 0, 0, false);
  }

  addSideMirrors(root, cache, pal, 1.24, 1.62, -1.42, pal.trimBlack);
  addFourWheels(root, pivots, cache, pal, 1.0, -2.06, 1.78, 0.42, 0.28, 0.42, 0.34, 0xd8dde6);
  addHeadlights(root, pivots, cache, pal, 0.82, 0.94, -3.06, 0.28, 0.18, 0.08);
  addTaillights(root, pivots, cache, pal, 0.98, 1.14, 3.11, 0.18, 0.38, 0.08);
  addSteeringWheel(root, pivots, cache, pal, -0.52, 1.56, -1.36, 0.19);
}

// ---------------------------------------------------------------------------
// 20. SUPERBIKE: sleek sportbike motorcycle with aerodynamic fairing, angled
//     windscreen, twin forks, fuel tank, swingarm, Wheel_F and Wheel_R
// ---------------------------------------------------------------------------
function buildSuperbike(root: THREE.Group, pivots: AssetPivots, cache: SharedAssetCache, paintHex: number): void {
  const pal = makePalette(cache, paintHex, 0.14, 0.98);

  // Exposed dark metallic engine block + aluminum twin-spar frame
  addBox(root, cache, 0.34, 0.38, 0.62, pal.darkMetal, 0, 0.48, -0.02);
  for (const s of [-1, 1]) {
    addBox(root, cache, 0.06, 0.12, 0.82, pal.chrome, s * 0.2, 0.68, -0.06, -0.26, 0, 0);
  }

  // Sculpted aerodynamic front fairing + belly pan + angled tinted windscreen
  addBox(root, cache, 0.44, 0.46, 0.66, pal.paint, 0, 0.72, -0.56, 0.36, 0, 0);
  addBox(root, cache, 0.38, 0.22, 0.86, pal.carbon, 0, 0.32, -0.14, -0.1, 0, 0);
  addBox(root, cache, 0.36, 0.34, 0.06, pal.glass, 0, 1.02, -0.56, 0.78, 0, 0);

  // Sculpted knee-indented fuel tank + solo rider seat + upswept stubby tail fairing
  addSphere(root, cache, 0.28, 12, 10, pal.paint, 0, 0.84, -0.14, 0.84, 0.68, 1.35);
  addBox(root, cache, 0.28, 0.1, 0.46, pal.interior, 0, 0.76, 0.28, 0.1, 0, 0);
  addBox(root, cache, 0.3, 0.2, 0.68, pal.paint, 0, 0.88, 0.66, 0.26, 0, 0);

  // Twin angled golden inverted front forks connecting triple-tree to Wheel_F
  const forkGold = cache.getMetal(0xd4a438, 0.22, 0.92);
  for (const s of [-1, 1]) {
    addCyl(root, cache, 0.028, 0.024, 0.66, 10, forkGold, s * 0.12, 0.62, -0.62, -0.4, 0, 0);
  }
  // Front fender hugger
  addBox(root, cache, 0.16, 0.05, 0.34, pal.carbon, 0, 0.62, -0.74, 0.24, 0, 0);

  // Rear aluminum swingarm holding wide slick Wheel_R + side titanium exhaust
  for (const s of [-1, 1]) {
    addBox(root, cache, 0.05, 0.1, 0.66, pal.chrome, s * 0.15, 0.38, 0.42, 0.1, 0, 0);
  }
  addCyl(root, cache, 0.065, 0.05, 0.56, 10, pal.chrome, 0.24, 0.46, 0.58, Math.PI * 0.38, 0.08, 0, false);

  // Wheel_F and Wheel_R (motorcycle standardized wheel pivots)
  addWheel(root, pivots, cache, pal, {
    name: 'Wheel_F',
    x: 0,
    z: -0.76,
    radius: 0.31,
    width: 0.14,
    rimHex: 0x262930,
    addWell: false,
  });
  addWheel(root, pivots, cache, pal, {
    name: 'Wheel_R',
    x: 0,
    z: 0.72,
    radius: 0.32,
    width: 0.21,
    rimHex: 0x262930,
    addWell: false,
  });

  // Clip-on handlebars under standardized SteeringWheel pivot
  const bars = new THREE.Group();
  bars.name = 'SteeringWheel';
  bars.position.set(0, 0.92, -0.44);
  addBox(bars, cache, 0.66, 0.035, 0.04, pal.darkMetal, 0, 0, 0, 0, 0, 0, false);
  for (const s of [-1, 1]) {
    addCyl(bars, cache, 0.024, 0.024, 0.16, 8, pal.rubber, s * 0.28, 0, 0.02, 0, 0, Math.PI * 0.5, false);
  }
  root.add(bars);
  pivots.steeringWheel = bars;

  addHeadlights(root, pivots, cache, pal, 0.12, 0.78, -0.88, 0.14, 0.08, 0.08);
  addTaillights(root, pivots, cache, pal, 0.09, 0.96, 1.0, 0.11, 0.06, 0.06);
}

// ---------------------------------------------------------------------------
// Public Dispatcher
// ---------------------------------------------------------------------------
export function buildProceduralGroundVehicle(
  id: GroundVehicleId,
  cache: SharedAssetCache,
  paintHex?: number
): LoadedVehicleAsset {
  const root = new THREE.Group();
  root.name = `Vehicle_${id}`;
  const pivots = createEmptyPivots();
  const color = paintHex ?? DEFAULT_PAINT[id];

  switch (id) {
    case 'hypercar':
      buildHypercar(root, pivots, cache, color);
      break;
    case 'supercar_v12':
      buildSupercarV12(root, pivots, cache, color);
      break;
    case 'muscle_1969':
      buildMuscle1969(root, pivots, cache, color);
      break;
    case 'pony_v8':
      buildPonyV8(root, pivots, cache, color);
      break;
    case 'jdm_tuner':
      buildJdmTuner(root, pivots, cache, color);
      break;
    case 'luxury_sedan':
      buildLuxurySedan(root, pivots, cache, color);
      break;
    case 'hatchback':
      buildHatchback(root, pivots, cache, color);
      break;
    case 'sf_taxi':
      buildSfTaxi(root, pivots, cache, color);
      break;
    case 'luxury_suv':
      buildLuxurySuv(root, pivots, cache, color);
      break;
    case 'offroad_pickup':
      buildOffroadPickup(root, pivots, cache, color);
      break;
    case 'retro_van':
      buildRetroVan(root, pivots, cache, color);
      break;
    case 'box_truck':
      buildBoxTruck(root, pivots, cache, color);
      break;
    case 'semi_truck':
      buildSemiTruck(root, pivots, cache, color);
      break;
    case 'city_bus':
      buildCityBus(root, pivots, cache, color);
      break;
    case 'sf_cable_car':
      buildSfCableCar(root, pivots, cache, color);
      break;
    case 'police_cruiser':
      buildPoliceCruiser(root, pivots, cache, color);
      break;
    case 'swat_van':
      buildSwatVan(root, pivots, cache, color);
      break;
    case 'fire_truck':
      buildFireTruck(root, pivots, cache, color);
      break;
    case 'ambulance':
      buildAmbulance(root, pivots, cache, color);
      break;
    case 'superbike':
      buildSuperbike(root, pivots, cache, color);
      break;
  }

  return {
    id,
    root,
    pivots,
    source: 'procedural',
  };
}
