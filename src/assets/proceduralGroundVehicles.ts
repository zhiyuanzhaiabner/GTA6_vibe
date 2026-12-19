import * as THREE from 'three';
import {
  createEmptyPivots,
  type AssetPivots,
  type GroundVehicleId,
  type LoadedVehicleAsset,
} from './types';
import { SharedAssetCache } from './materialCache';
import {
  createBenchSeat,
  createBucketSeat,
  createCurvedBumper,
  createCurvedSideWindow,
  createCurvedTube,
  createCurvedWindshield,
  createExhaustTip,
  createFenderFlank,
  createLatheWheel,
  createProfileExtrude,
  createRecessedGrille,
  createRoundedBox,
  createSculptedDoorPanel,
  createSculptedHood,
  createSculptedMirror,
  createSculptedRoofCap,
  createSculptedSpoiler,
  createSteeringWheelRim,
  createSweptLens,
  createTaperedBodyShell,
  createWheelArchFender,
  createWheelArchLiner,
  getVehicleDetailSegments,
  type WheelRimStyle,
  type WindowQuadCorners,
} from './vehicleGeometry';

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
  glassTint: THREE.MeshPhysicalMaterial;
  chrome: THREE.MeshStandardMaterial;
  darkMetal: THREE.MeshStandardMaterial;
  carbon: THREE.MeshStandardMaterial;
  trimBlack: THREE.MeshStandardMaterial;
  interior: THREE.MeshStandardMaterial;
  interiorLight: THREE.MeshStandardMaterial;
  rubber: THREE.MeshStandardMaterial;
  headlightMat: THREE.MeshBasicMaterial;
  taillightMat: THREE.MeshBasicMaterial;
  amberMat: THREE.MeshBasicMaterial;
  screenCyan: THREE.MeshBasicMaterial;
  screenGreen: THREE.MeshBasicMaterial;
}

function makePalette(
  cache: SharedAssetCache,
  paintHex: number,
  roughness = 0.18,
  clearcoat = 0.94,
  glassOpacity = 0.38
): SharedPalette {
  return {
    paint: cache.getPaint(paintHex, roughness, clearcoat),
    // Clear-tinted glass so sculpted interiors remain clearly visible from exterior and cockpit camera
    glass: cache.getGlass(0x1b2d3e, glassOpacity),
    glassTint: cache.getGlass(0x1b2d3e, Math.min(0.44, glassOpacity + 0.04)),
    chrome: cache.getMetal(0xe4e8ee, 0.12, 0.96),
    darkMetal: cache.getMetal(0x282c34, 0.42, 0.78),
    carbon: cache.getMetal(0x181a1f, 0.34, 0.58),
    trimBlack: cache.getMetal(0x14161a, 0.72, 0.2),
    interior: cache.getFabric(0x1d2026, 0.86),
    interiorLight: cache.getFabric(0x3a3f48, 0.82),
    rubber: cache.getRubber(),
    headlightMat: cache.getEmissive(0xfff7e4, 2.2),
    taillightMat: cache.getEmissive(0xff1a1a, 2.0),
    amberMat: cache.getEmissive(0xffaa00, 1.8),
    screenCyan: cache.getEmissive(0x28d6ff, 1.4),
    screenGreen: cache.getEmissive(0x30f078, 1.4),
  };
}

// ---------------------------------------------------------------------------
// Core Geometry & Tagging Helpers
// ---------------------------------------------------------------------------

function addGeo(
  parent: THREE.Object3D,
  geo: THREE.BufferGeometry,
  mat: THREE.Material,
  x = 0,
  y = 0,
  z = 0,
  rx = 0,
  ry = 0,
  rz = 0,
  castShadow = true,
  receiveShadow = true
): THREE.Mesh {
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(x, y, z);
  if (rx !== 0 || ry !== 0 || rz !== 0) {
    mesh.rotation.set(rx, ry, rz);
  }
  mesh.castShadow = castShadow;
  mesh.receiveShadow = receiveShadow;
  parent.add(mesh);
  return mesh;
}

function addBox(
  parent: THREE.Object3D,
  cache: SharedAssetCache,
  w: number,
  h: number,
  d: number,
  mat: THREE.Material,
  x = 0,
  y = 0,
  z = 0,
  rx = 0,
  ry = 0,
  rz = 0,
  castShadow = true
): THREE.Mesh {
  return addGeo(parent, cache.getBoxGeo(w, h, d), mat, x, y, z, rx, ry, rz, castShadow);
}

function addCyl(
  parent: THREE.Object3D,
  cache: SharedAssetCache,
  rTop: number,
  rBot: number,
  h: number,
  segs: number,
  mat: THREE.Material,
  x = 0,
  y = 0,
  z = 0,
  rx = 0,
  ry = 0,
  rz = 0,
  castShadow = true
): THREE.Mesh {
  return addGeo(parent, cache.getCylinderGeo(rTop, rBot, h, segs), mat, x, y, z, rx, ry, rz, castShadow);
}

function addSphere(
  parent: THREE.Object3D,
  cache: SharedAssetCache,
  r: number,
  wSegs: number,
  hSegs: number,
  mat: THREE.Material,
  x = 0,
  y = 0,
  z = 0,
  sx = 1,
  sy = 1,
  sz = 1,
  castShadow = true
): THREE.Mesh {
  const mesh = addGeo(parent, cache.getSphereGeo(r, wSegs, hSegs), mat, x, y, z, 0, 0, 0, castShadow);
  if (sx !== 1 || sy !== 1 || sz !== 1) {
    mesh.scale.set(sx, sy, sz);
  }
  return mesh;
}

function tagGlass(pivots: AssetPivots, mesh: THREE.Mesh, name: string): THREE.Mesh {
  mesh.name = name;
  mesh.userData.shatterableGlass = true;
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  mesh.renderOrder = 2;
  pivots.windows.push(mesh);
  return mesh;
}

function tagDetachable(obj: THREE.Object3D): THREE.Object3D {
  obj.userData.detachablePart = true;
  return obj;
}

function addRounded(
  parent: THREE.Object3D,
  key: string,
  w: number,
  h: number,
  l: number,
  r: number,
  mat: THREE.Material,
  x = 0,
  y = 0,
  z = 0,
  rx = 0,
  ry = 0,
  rz = 0,
  castShadow = true
): THREE.Mesh {
  return addGeo(parent, createRoundedBox(key, w, h, l, r, 2), mat, x, y, z, rx, ry, rz, castShadow);
}

function addTube(
  parent: THREE.Object3D,
  key: string,
  points: readonly (readonly [number, number, number])[],
  radius: number,
  mat: THREE.Material,
  tubularSegs = 14,
  radialSegs = 7,
  castShadow = true
): THREE.Mesh {
  return addGeo(parent, createCurvedTube(key, points, radius, tubularSegs, radialSegs), mat, 0, 0, 0, 0, 0, 0, castShadow);
}

// ---------------------------------------------------------------------------
// Lathe Wheels with Brake Discs, Calipers & Arch Liners
// ---------------------------------------------------------------------------

interface WheelSpec {
  name: string;
  keyPrefix: string;
  x: number;
  z: number;
  radius: number;
  width: number;
  rimHex?: number;
  rimStyle?: WheelRimStyle;
  rimRatio?: number;
  caliperHex?: number;
  dually?: boolean;
  crownedMoto?: boolean;
  addWell?: boolean;
  wellInset?: number;
  archExtraR?: number;
}

function addLatheWheel(
  root: THREE.Group,
  pivots: AssetPivots,
  cache: SharedAssetCache,
  pal: SharedPalette,
  spec: WheelSpec
): THREE.Group {
  const {
    name,
    keyPrefix,
    x,
    z,
    radius,
    width,
    rimHex = 0xd4d9e0,
    rimStyle = '5spoke',
    rimRatio = 0.64,
    caliperHex = 0x3a3f48,
    dually = false,
    crownedMoto = false,
    addWell = true,
    wellInset = 0.03,
    archExtraR = 0.065,
  } = spec;

  const { tireSegs, archSegs } = getVehicleDetailSegments();
  const isRail = rimStyle === 'rail';
  const group = new THREE.Group();
  group.name = name;
  group.position.set(x, radius, z);
  tagDetachable(group);

  const geos = createLatheWheel(
    `wh_${keyPrefix}_${rimStyle}_${radius.toFixed(3)}_${width.toFixed(3)}_${rimRatio.toFixed(2)}_${crownedMoto ? 'm' : 'c'}`,
    radius,
    width,
    tireSegs,
    rimStyle,
    rimRatio,
    crownedMoto
  );

  const tireMat = isRail ? cache.getMetal(0x555b63, 0.32, 0.88) : pal.rubber;
  const rimMat = cache.getMetal(rimHex, rimStyle === 'steelie' ? 0.34 : 0.2, 0.9);
  const lipMat = rimStyle === 'deepdish' || rimStyle === 'mesh' ? pal.chrome : rimMat;
  const discMat = cache.getMetal(0x888f98, 0.36, 0.86);
  const calMat = cache.getPaint(caliperHex, 0.28, 0.72);

  // Mirror entire wheel sub-group cleanly on left side (-X) so outer rim dish faces outward
  const wheelVisual = new THREE.Group();
  if (x < -0.01) {
    wheelVisual.rotation.y = Math.PI;
  }

  addGeo(wheelVisual, geos.tire, tireMat, 0, 0, 0, 0, 0, 0, true);
  addGeo(wheelVisual, geos.rimBarrel, pal.darkMetal, 0, 0, 0, 0, 0, 0, false);
  addGeo(wheelVisual, geos.rimLip, lipMat, 0, 0, 0, 0, 0, 0, false);
  addGeo(wheelVisual, geos.spokes, rimMat, 0, 0, 0, 0, 0, 0, false);
  addGeo(wheelVisual, geos.hub, pal.chrome, 0, 0, 0, 0, 0, 0, false);
  if (!isRail) {
    addGeo(wheelVisual, geos.brakeDisc, discMat, 0, 0, 0, 0, 0, 0, false);
    addGeo(wheelVisual, geos.caliper, calMat, 0, 0, 0, 0, 0, 0, false);
  }
  if (dually) {
    // Inner twin tire for commercial/emergency dual-rear-wheel axles
    const duallyOff = -width * 0.96;
    addGeo(wheelVisual, geos.tire, tireMat, duallyOff, 0, 0, 0, 0, 0, true);
  }

  group.add(wheelVisual);
  root.add(group);
  pivots.wheels[name] = group;

  if (addWell && !isRail) {
    const linerDepth = dually ? width * 1.95 : width + 0.14;
    const linerR = radius + archExtraR;
    const linerGeo = createWheelArchLiner(
      `liner_${keyPrefix}_${linerR.toFixed(3)}_${linerDepth.toFixed(3)}`,
      linerR,
      linerDepth,
      archSegs
    );
    const side: -1 | 1 = x >= 0 ? 1 : -1;
    const wellX = x - side * (dually ? width * 0.45 : wellInset);
    addGeo(root, linerGeo, pal.trimBlack, wellX, radius + 0.015, z, 0, side < 0 ? Math.PI : 0, 0, false);
  }

  return group;
}

interface FourWheelConfig {
  keyPrefix: string;
  halfTrack: number;
  frontZ: number;
  rearZ: number;
  frontR: number;
  frontW: number;
  rearR?: number;
  rearW?: number;
  rimHex?: number;
  rimStyle?: WheelRimStyle;
  rimRatio?: number;
  caliperHex?: number;
  rearDually?: boolean;
  archExtraR?: number;
}

function addFourLatheWheels(
  root: THREE.Group,
  pivots: AssetPivots,
  cache: SharedAssetCache,
  pal: SharedPalette,
  cfg: FourWheelConfig
): void {
  const rearR = cfg.rearR ?? cfg.frontR;
  const rearW = cfg.rearW ?? cfg.frontW;
  const base = {
    rimHex: cfg.rimHex,
    rimStyle: cfg.rimStyle,
    rimRatio: cfg.rimRatio,
    caliperHex: cfg.caliperHex,
    archExtraR: cfg.archExtraR,
  };
  addLatheWheel(root, pivots, cache, pal, {
    ...base,
    name: 'Wheel_FL',
    keyPrefix: `${cfg.keyPrefix}_f`,
    x: -cfg.halfTrack,
    z: cfg.frontZ,
    radius: cfg.frontR,
    width: cfg.frontW,
  });
  addLatheWheel(root, pivots, cache, pal, {
    ...base,
    name: 'Wheel_FR',
    keyPrefix: `${cfg.keyPrefix}_f`,
    x: cfg.halfTrack,
    z: cfg.frontZ,
    radius: cfg.frontR,
    width: cfg.frontW,
  });
  addLatheWheel(root, pivots, cache, pal, {
    ...base,
    name: 'Wheel_RL',
    keyPrefix: `${cfg.keyPrefix}_r`,
    x: -cfg.halfTrack,
    z: cfg.rearZ,
    radius: rearR,
    width: rearW,
    dually: cfg.rearDually,
  });
  addLatheWheel(root, pivots, cache, pal, {
    ...base,
    name: 'Wheel_RR',
    keyPrefix: `${cfg.keyPrefix}_r`,
    x: cfg.halfTrack,
    z: cfg.rearZ,
    radius: rearR,
    width: rearW,
    dually: cfg.rearDually,
  });
}

// ---------------------------------------------------------------------------
// Sculpted Wheel Arches, Fenders, Doors, Pillars, Lights & Steering
// ---------------------------------------------------------------------------

function addArchEyebrows(
  root: THREE.Group,
  keyPrefix: string,
  mat: THREE.Material,
  outerX: number,
  frontZ: number,
  rearZ: number,
  frontR: number,
  rearR: number,
  lipThick: number,
  width: number,
  extraR = 0.055
): void {
  const { archSegs } = getVehicleDetailSegments();
  const fGeo = createWheelArchFender(
    `arch_${keyPrefix}_f_${frontR.toFixed(3)}_${lipThick.toFixed(3)}_${width.toFixed(3)}`,
    frontR + extraR + lipThick,
    frontR + extraR,
    width,
    -0.08,
    Math.PI + 0.08,
    archSegs
  );
  const rGeo = createWheelArchFender(
    `arch_${keyPrefix}_r_${rearR.toFixed(3)}_${lipThick.toFixed(3)}_${width.toFixed(3)}`,
    rearR + extraR + lipThick,
    rearR + extraR,
    width,
    -0.08,
    Math.PI + 0.08,
    archSegs
  );
  for (const s of [-1, 1] as const) {
    addGeo(root, fGeo, mat, s * outerX, frontR + 0.01, frontZ, 0, s < 0 ? Math.PI : 0, 0);
    addGeo(root, rGeo, mat, s * outerX, rearR + 0.01, rearZ, 0, s < 0 ? Math.PI : 0, 0);
  }
}

interface DoorSpec {
  keyPrefix: string;
  side: -1 | 1;
  xHinge: number;
  zHinge: number;
  length: number;
  yBot: number;
  yTopFront: number;
  yTopRear: number;
  thickness?: number;
  bulge?: number;
  rockerTuck?: number;
  taperRear?: number;
  paintMat: THREE.Material;
  cardMat: THREE.Material;
  handleMat: THREE.Material;
  mirrorMat?: THREE.Material;
  mirrorScale?: number;
  mirrorY?: number;
  mirrorZ?: number;
  accentBandMat?: THREE.Material;
  accentBandY?: number;
  accentBandH?: number;
  glassMat?: THREE.Material;
  windowCorners?: {
    yTopFront: number;
    yTopRear: number;
    tumbleIn: number;
    frontRakeZ: number;
    rearOffsetZ?: number;
    bulge?: number;
  };
  frameTrimMat?: THREE.Material;
}

function addHingedDoor(
  root: THREE.Group,
  pivots: AssetPivots,
  cache: SharedAssetCache,
  pal: SharedPalette,
  spec: DoorSpec
): THREE.Group {
  const {
    keyPrefix,
    side,
    xHinge,
    zHinge,
    length,
    yBot,
    yTopFront,
    yTopRear,
    thickness = 0.095,
    bulge = 0.036,
    rockerTuck = 0.028,
    taperRear = 0,
    paintMat,
    cardMat,
    handleMat,
    mirrorMat = paintMat,
    mirrorScale = 0.92,
    mirrorY,
    mirrorZ = 0.14,
    accentBandMat,
    accentBandY,
    accentBandH = 0.08,
    glassMat,
    windowCorners,
    frameTrimMat = pal.trimBlack,
  } = spec;

  const doorName = side < 0 ? 'Door_FL' : 'Door_FR';
  const door = new THREE.Group();
  door.name = doorName;
  door.position.set(side * xHinge, 0, zHinge);
  door.userData.hingeSide = side < 0 ? 'left' : 'right';
  door.userData.maxOpenAngle = 1.05;
  tagDetachable(door);

  // Outer sculpted curved door panel
  const panelGeo = createSculptedDoorPanel(
    `door_${keyPrefix}_${side > 0 ? 'r' : 'l'}_${length.toFixed(3)}`,
    {
      length,
      yBot,
      yTopFront,
      yTopRear,
      thickness,
      bulge,
      rockerTuck,
      taperRear,
      side,
    }
  );
  addGeo(door, panelGeo, paintMat, 0, 0, 0, 0, 0, 0, true);

  // Interior door card with recessed armrest, pull handle & speaker grille
  const innerX = side * -(thickness - 0.014);
  const midY = (yBot + Math.min(yTopFront, yTopRear)) * 0.5;
  const hCard = Math.max(0.24, Math.min(yTopFront, yTopRear) - yBot - 0.08);
  addBox(door, cache, 0.028, hCard, length * 0.9, cardMat, innerX, midY, length * 0.5, 0, 0, 0, false);
  // Armrest & grab pull
  addBox(
    door,
    cache,
    0.055,
    0.055,
    length * 0.48,
    pal.trimBlack,
    innerX - side * 0.025,
    midY + hCard * 0.06,
    length * 0.46,
    0,
    0,
    0,
    false
  );
  // Speaker ring
  addCyl(
    door,
    cache,
    0.075,
    0.075,
    0.02,
    10,
    pal.darkMetal,
    innerX - side * 0.012,
    yBot + 0.14,
    length * 0.24,
    0,
    0,
    Math.PI * 0.5,
    false
  );
  // Upper window sill trim inside door
  addBox(
    door,
    cache,
    0.06,
    0.035,
    length * 0.94,
    pal.trimBlack,
    side * -(thickness * 0.55),
    (yTopFront + yTopRear) * 0.5 - 0.005,
    length * 0.5,
    Math.atan2(yTopRear - yTopFront, length) * -1,
    0,
    0,
    false
  );

  // Exterior recessed pull handle
  const handleY = yTopRear - 0.11;
  addBox(
    door,
    cache,
    0.026,
    0.038,
    0.15,
    handleMat,
    side * (bulge * 0.72 + 0.014 - taperRear * 0.78),
    handleY,
    length * 0.78,
    0,
    0,
    0,
    false
  );

  // Optional side livery stripe / molding band
  if (accentBandMat && accentBandY !== undefined) {
    addBox(
      door,
      cache,
      0.018,
      accentBandH,
      length * 0.98,
      accentBandMat,
      side * (bulge * 0.95 + 0.005 - taperRear * 0.5),
      accentBandY,
      length * 0.5,
      0,
      0,
      0,
      false
    );
  }

  // Aerodynamic sculpted side mirror mounted on front upper corner of door
  if (mirrorScale > 0.05) {
    const mGeos = createSculptedMirror(`mir_${keyPrefix}_${side > 0 ? 'r' : 'l'}_${mirrorScale.toFixed(2)}`, side, mirrorScale);
    const my = mirrorY ?? yTopFront + 0.035;
    const mx = side * (bulge * 0.25);
    addGeo(door, mGeos.stalk, pal.trimBlack, mx, my, mirrorZ, 0, 0, 0, false);
    addGeo(door, mGeos.cap, mirrorMat, mx, my, mirrorZ, 0, 0, 0, false);
    addGeo(door, mGeos.lens, pal.chrome, mx, my, mirrorZ, 0, 0, 0, false);
  }

  // Hinged side door window glass (Window_FL / Window_FR)
  if (glassMat && windowCorners) {
    const {
      yTopFront: wfTop,
      yTopRear: wrTop,
      tumbleIn,
      frontRakeZ,
      rearOffsetZ = 0.03,
      bulge: winBulge = 0.015,
    } = windowCorners;
    const wCorners: WindowQuadCorners = {
      fb: [side * -0.025, yTopFront + 0.005, 0.03],
      rb: [side * (-0.025 - taperRear), yTopRear + 0.005, length - rearOffsetZ],
      ft: [side * -tumbleIn, wfTop, frontRakeZ],
      rt: [side * (-tumbleIn - taperRear * 0.4), wrTop, length - rearOffsetZ],
    };
    const wGeo = createCurvedSideWindow(
      `win_${keyPrefix}_${doorName}`,
      wCorners,
      side,
      winBulge,
      0.014
    );
    const winMesh = addGeo(door, wGeo, glassMat, 0, 0, 0, 0, 0, 0, false, false);
    tagGlass(pivots, winMesh, side < 0 ? 'Window_FL' : 'Window_FR');

    // Thin upper/rear door sash frame (gives realistic window framing when door opens)
    const sashPts: Array<[number, number, number]> = [
      [wCorners.fb[0], wCorners.fb[1], wCorners.fb[2]],
      [wCorners.ft[0], wCorners.ft[1], wCorners.ft[2]],
      [wCorners.rt[0], wCorners.rt[1], wCorners.rt[2]],
      [wCorners.rb[0], wCorners.rb[1], wCorners.rb[2]],
    ];
    addTube(door, `sash_${keyPrefix}_${side > 0 ? 'r' : 'l'}`, sashPts, 0.016, frameTrimMat, 12, 5, false);
  }

  root.add(door);
  pivots.doors[doorName] = door;
  return door;
}

function addWindowPane(
  root: THREE.Group,
  pivots: AssetPivots,
  key: string,
  name: string,
  mat: THREE.Material,
  widthBot: number,
  widthTop: number,
  height: number,
  curveDepth: number,
  tiltAngle: number,
  x: number,
  y: number,
  z: number,
  ry = 0,
  thickness = 0.016
): THREE.Mesh {
  const geo = createCurvedWindshield(key, widthBot, widthTop, height, curveDepth, tiltAngle, thickness);
  const mesh = addGeo(root, geo, mat, x, y, z, 0, ry, 0, false, false);
  return tagGlass(pivots, mesh, name);
}

function addSideGlass(
  root: THREE.Group,
  pivots: AssetPivots,
  key: string,
  name: string,
  mat: THREE.Material,
  corners: WindowQuadCorners,
  side: -1 | 1,
  bulge = 0.014,
  thickness = 0.014
): THREE.Mesh {
  const geo = createCurvedSideWindow(key, corners, side, bulge, thickness);
  const mesh = addGeo(root, geo, mat, 0, 0, 0, 0, 0, 0, false, false);
  return tagGlass(pivots, mesh, name);
}

function addPillarPair(
  root: THREE.Group,
  keyPrefix: string,
  mat: THREE.Material,
  bx: number,
  by: number,
  bz: number,
  tx: number,
  ty: number,
  tz: number,
  radius = 0.032
): void {
  for (const s of [-1, 1] as const) {
    addTube(
      root,
      `pil_${keyPrefix}_${s > 0 ? 'r' : 'l'}`,
      [
        [s * bx, by, bz],
        [s * (bx * 0.45 + tx * 0.55), (by + ty) * 0.5, (bz + tz) * 0.5],
        [s * tx, ty, tz],
      ],
      radius,
      mat,
      6,
      6,
      true
    );
  }
}

function addSweptLights(
  root: THREE.Group,
  pivots: AssetPivots,
  keyPrefix: string,
  isHeadlight: boolean,
  mat: THREE.Material,
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  d: number,
  sweepBack = 0.08,
  housingMat?: THREE.Material
): void {
  const ry = isHeadlight ? 0 : Math.PI;
  const sideLabel = (s: -1 | 1) => (s < 0 ? 'L' : 'R');
  for (const s of [-1, 1] as const) {
    const geo = createSweptLens(
      `lens_${keyPrefix}_${isHeadlight ? 'h' : 't'}_${s > 0 ? 'r' : 'l'}_${w.toFixed(2)}_${h.toFixed(2)}`,
      w,
      h,
      d,
      sweepBack,
      s
    );
    const mesh = addGeo(root, geo, mat, s * x, y, z, 0, ry, 0, false, false);
    mesh.name = `${isHeadlight ? 'Headlight' : 'Taillight'}_${sideLabel(s)}`;
    if (isHeadlight) {
      pivots.headlights.push(mesh);
    } else {
      pivots.taillights.push(mesh);
    }
    if (housingMat) {
      const hGeo = createSweptLens(
        `lhouse_${keyPrefix}_${isHeadlight ? 'h' : 't'}_${s > 0 ? 'r' : 'l'}_${w.toFixed(2)}_${h.toFixed(2)}`,
        w * 1.12,
        h * 1.24,
        d * 0.8,
        sweepBack,
        s
      );
      addGeo(root, hGeo, housingMat, s * x, y, z + (isHeadlight ? 0.025 : -0.025), 0, ry, 0, false);
    }
  }
}

function addRoundHeadlights(
  root: THREE.Group,
  pivots: AssetPivots,
  cache: SharedAssetCache,
  pal: SharedPalette,
  x: number,
  y: number,
  z: number,
  radius: number,
  depth = 0.08
): void {
  for (const [name, sx] of [
    ['Headlight_L', -x],
    ['Headlight_R', x],
  ] as const) {
    addCyl(root, cache, radius * 1.14, radius * 1.18, depth * 1.2, 14, pal.chrome, sx, y, z + 0.015, Math.PI * 0.5, 0, 0, false);
    const lens = addCyl(root, cache, radius, radius, depth, 14, pal.headlightMat, sx, y, z, Math.PI * 0.5, 0, 0, false);
    lens.name = name;
    pivots.headlights.push(lens);
  }
}

function addBoxTaillights(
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
  for (const [name, sx] of [
    ['Taillight_L', -x],
    ['Taillight_R', x],
  ] as const) {
    addBox(root, cache, w + 0.03, h + 0.03, d * 0.7, pal.trimBlack, sx, y, z - 0.015, 0, 0, 0, false);
    const lens = addBox(root, cache, w, h, d, pal.taillightMat, sx, y, z, 0, 0, 0, false);
    lens.name = name;
    pivots.taillights.push(lens);
  }
}

function addGrille(
  root: THREE.Group,
  key: string,
  width: number,
  height: number,
  depth: number,
  slats: number,
  surroundMat: THREE.Material,
  backingMat: THREE.Material,
  slatMat: THREE.Material,
  x: number,
  y: number,
  z: number,
  rx = 0
): void {
  const g = createRecessedGrille(key, width, height, depth, slats);
  const grp = new THREE.Group();
  grp.position.set(x, y, z);
  if (rx !== 0) grp.rotation.x = rx;
  addGeo(grp, g.surround, surroundMat, 0, 0, 0, 0, 0, 0, false);
  addGeo(grp, g.backing, backingMat, 0, 0, 0, 0, 0, 0, false);
  if (slats !== 0) {
    addGeo(grp, g.slats, slatMat, 0, 0, 0, 0, 0, 0, false);
  }
  root.add(grp);
}

function addBumper(
  root: THREE.Group,
  key: string,
  width: number,
  height: number,
  depth: number,
  curveDepth: number,
  mat: THREE.Material,
  y: number,
  z: number,
  isRear = false
): THREE.Mesh {
  const geo = createCurvedBumper(key, width, height, depth, curveDepth);
  const mesh = addGeo(root, geo, mat, 0, y, z, 0, isRear ? Math.PI : 0, 0, true);
  tagDetachable(mesh);
  return mesh;
}

function addSteeringAssembly(
  root: THREE.Group,
  pivots: AssetPivots,
  cache: SharedAssetCache,
  pal: SharedPalette,
  x: number,
  y: number,
  z: number,
  radius = 0.165,
  opts?: {
    flatBottom?: boolean;
    rimMat?: THREE.Material;
    spokeMat?: THREE.Material;
    paddles?: boolean;
    centerStripeHex?: number;
    tilt?: number;
  }
): THREE.Group {
  const sw = new THREE.Group();
  sw.name = 'SteeringWheel';
  sw.position.set(x, y, z);
  sw.rotation.x = opts?.tilt ?? -0.38;

  const rimMat = opts?.rimMat ?? pal.rubber;
  const spokeMat = opts?.spokeMat ?? pal.chrome;
  const flatBottom = opts?.flatBottom ?? false;

  addCyl(sw, cache, 0.024, 0.032, 0.28, 8, pal.darkMetal, 0, 0, -0.14, Math.PI * 0.5, 0, 0, false);
  addCyl(sw, cache, 0.052, 0.056, 0.042, 12, pal.trimBlack, 0, 0, 0, Math.PI * 0.5, 0, 0, false);

  const rimGeo = createSteeringWheelRim(`sw_${radius.toFixed(3)}_${flatBottom ? 'fb' : 'rd'}`, radius, flatBottom, Math.max(0.014, radius * 0.095));
  addGeo(sw, rimGeo, rimMat, 0, 0, 0, 0, 0, 0, false);

  // 3 sculpted spokes
  addBox(sw, cache, radius * 1.84, 0.024, 0.02, spokeMat, 0, 0.005, -0.004, 0, 0, 0, false);
  addBox(sw, cache, 0.026, radius * (flatBottom ? 0.7 : 0.9), 0.02, spokeMat, 0, -radius * (flatBottom ? 0.36 : 0.45), -0.004, 0, 0, 0, false);

  if (opts?.centerStripeHex !== undefined) {
    addBox(sw, cache, 0.024, 0.036, 0.036, cache.getPaint(opts.centerStripeHex, 0.35, 0.5), 0, radius, 0, 0, 0, 0, false);
  }
  if (opts?.paddles) {
    for (const s of [-1, 1]) {
      addBox(sw, cache, 0.032, 0.11, 0.01, pal.chrome, s * radius * 0.52, 0.02, -0.04, 0, 0, s * -0.16, false);
    }
  }

  root.add(sw);
  pivots.steeringWheel = sw;
  return sw;
}

function addLightbar(
  root: THREE.Group,
  cache: SharedAssetCache,
  pal: SharedPalette,
  y: number,
  z: number,
  width: number,
  redBothSides = false
): THREE.Group {
  const bar = new THREE.Group();
  bar.name = 'Lightbar';
  bar.position.set(0, y, z);

  const redMat = cache.getEmissive(0xff1220, 2.4);
  const blueMat = cache.getEmissive(0x1466ff, 2.4);
  const whiteMat = cache.getEmissive(0xffffff, 2.0);

  // Low-profile aerodynamic mounting rails & feet
  for (const s of [-1, 1]) {
    addBox(bar, cache, 0.08, 0.04, 0.18, pal.trimBlack, s * width * 0.36, -0.01, 0, 0, 0, 0, false);
  }
  addRounded(bar, `lb_base_${width.toFixed(2)}`, width, 0.042, 0.24, 0.018, pal.trimBlack, 0, 0.02, 0, 0, 0, 0, false);
  const sideW = width * 0.36;
  addRounded(bar, `lb_lens_${sideW.toFixed(2)}`, sideW, 0.075, 0.2, 0.022, redMat, -width * 0.3, 0.068, 0, 0, 0, 0, false);
  addRounded(
    bar,
    `lb_lens_${sideW.toFixed(2)}`,
    sideW,
    0.075,
    0.2,
    0.022,
    redBothSides ? redMat : blueMat,
    width * 0.3,
    0.068,
    0,
    0,
    0,
    0,
    false
  );
  addRounded(bar, `lb_ctr_${width.toFixed(2)}`, width * 0.2, 0.07, 0.18, 0.018, whiteMat, 0, 0.068, 0, 0, 0, 0, false);
  root.add(bar);
  return bar;
}

// ---------------------------------------------------------------------------
// Dedicated Class Interiors (Visible Through Clear Glass & Cockpit Camera V)
// ---------------------------------------------------------------------------

interface SeatPairCfg {
  keyPrefix: string;
  floorY: number;
  seatX: number;
  seatZ: number;
  scale?: number;
  shellMat: THREE.Material;
  bolsterMat: THREE.Material;
  centerMat: THREE.Material;
  harnessMat?: THREE.Material;
}

function addFrontBucketPair(root: THREE.Group, cache: SharedAssetCache, cfg: SeatPairCfg): void {
  const s = cfg.scale ?? 0.94;
  const geos = createBucketSeat(`seat_${cfg.keyPrefix}_${s.toFixed(2)}`, s);
  for (const side of [-1, 1]) {
    const grp = new THREE.Group();
    grp.position.set(side * cfg.seatX, cfg.floorY + 0.02, cfg.seatZ);
    addGeo(grp, geos.shell, cfg.shellMat, 0, 0, 0, 0, 0, 0, false);
    addGeo(grp, geos.bolsters, cfg.bolsterMat, 0, 0, 0, 0, 0, 0, false);
    addGeo(grp, geos.center, cfg.centerMat, 0, 0, 0, 0, 0, 0, false);
    if (cfg.harnessMat) {
      for (const hx of [-0.075, 0.075]) {
        addBox(grp, cache, 0.036, 0.34 * s, 0.018, cfg.harnessMat, hx * s, 0.36 * s, 0.125 * s, 0.22, 0, 0, false);
      }
    }
    root.add(grp);
  }
}

function addFloorAndBulkheads(
  root: THREE.Group,
  cache: SharedAssetCache,
  pal: SharedPalette,
  width: number,
  floorY: number,
  frontZ: number,
  rearZ: number,
  wallH: number,
  mat: THREE.Material = pal.interior
): void {
  const len = Math.max(0.4, rearZ - frontZ);
  const midZ = (frontZ + rearZ) * 0.5;
  addBox(root, cache, width, 0.06, len, pal.trimBlack, 0, floorY, midZ, 0, 0, 0, false);
  // Firewall & rear bulkhead so camera never sees open void ahead/behind floor
  addBox(root, cache, width, wallH, 0.08, mat, 0, floorY + wallH * 0.5, frontZ, 0, 0, 0, false);
  addBox(root, cache, width, wallH * 0.9, 0.08, mat, 0, floorY + wallH * 0.45, rearZ, 0, 0, 0, false);
}

/** 1. Supercar / Hypercar / JDM / Pony racing cockpit */
function buildRaceInterior(
  root: THREE.Group,
  pivots: AssetPivots,
  cache: SharedAssetCache,
  pal: SharedPalette,
  cfg: {
    keyPrefix: string;
    floorY: number;
    dashZ: number;
    dashW: number;
    dashY: number;
    seatX: number;
    seatZ: number;
    rearZ: number;
    swX: number;
    swY: number;
    swZ: number;
    swRadius?: number;
    accentHex: number;
    rollCage?: boolean;
    rearBench?: boolean;
    scale?: number;
  }
): void {
  const accentMat = cache.getFabric(cfg.accentHex, 0.72);
  const alcantara = cache.getFabric(0x1f2228, 0.92);

  addFloorAndBulkheads(root, cache, pal, cfg.dashW + 0.08, cfg.floorY, cfg.dashZ - 0.14, cfg.rearZ, cfg.dashY - cfg.floorY + 0.06, pal.carbon);

  // Curved low-profile carbon dashboard + hooded digital binnacle
  addRounded(root, `dash_r_${cfg.keyPrefix}`, cfg.dashW, 0.2, 0.34, 0.04, pal.carbon, 0, cfg.dashY, cfg.dashZ, 0.14, 0, 0, false);
  addRounded(root, `binn_${cfg.keyPrefix}`, 0.34, 0.1, 0.18, 0.025, alcantara, cfg.swX, cfg.dashY + 0.1, cfg.dashZ + 0.05, 0.08, 0, 0, false);
  // Glowing digital instrument cluster + center telemetry touchscreen
  addBox(root, cache, 0.28, 0.068, 0.015, pal.screenCyan, cfg.swX, cfg.dashY + 0.095, cfg.dashZ + 0.142, -0.18, 0, 0, false);
  addBox(root, cache, 0.18, 0.11, 0.018, pal.screenGreen, 0, cfg.dashY + 0.03, cfg.dashZ + 0.175, -0.22, 0, 0, false);
  // Center carbon tunnel + sequential shifter
  const tunnelLen = Math.max(0.5, cfg.rearZ - cfg.dashZ - 0.2);
  addBox(root, cache, 0.22, 0.18, tunnelLen, pal.carbon, 0, cfg.floorY + 0.1, (cfg.dashZ + cfg.rearZ) * 0.5, 0, 0, 0, false);
  addCyl(root, cache, 0.01, 0.012, 0.14, 6, pal.chrome, 0.02, cfg.floorY + 0.25, cfg.dashZ + 0.36, -0.1, 0, 0, false);
  addSphere(root, cache, 0.022, 8, 6, accentMat, 0.02, cfg.floorY + 0.32, cfg.dashZ + 0.35, 1, 1, 1, false);

  // Carbon racing buckets with colored bolsters & 4-point harness straps
  addFrontBucketPair(root, cache, {
    keyPrefix: cfg.keyPrefix,
    floorY: cfg.floorY,
    seatX: cfg.seatX,
    seatZ: cfg.seatZ,
    scale: cfg.scale ?? 0.9,
    shellMat: pal.carbon,
    bolsterMat: accentMat,
    centerMat: alcantara,
    harnessMat: accentMat,
  });

  if (cfg.rearBench) {
    addGeo(
      root,
      createBenchSeat(`bench_${cfg.keyPrefix}`, cfg.dashW - 0.14, 0.36, 0.44),
      alcantara,
      0,
      cfg.floorY + 0.03,
      cfg.rearZ - 0.28,
      0,
      0,
      0,
      false
    );
  }

  // Optional rear X-brace roll cage (JDM tuner)
  if (cfg.rollCage) {
    const cageMat = cache.getPaint(cfg.accentHex, 0.24, 0.85);
    const cz = cfg.seatZ + 0.36;
    const hw = cfg.dashW * 0.44;
    addTube(root, `cage_hoop_${cfg.keyPrefix}`, [
      [-hw, cfg.floorY + 0.05, cz],
      [-hw * 0.88, cfg.dashY + 0.44, cz + 0.06],
      [hw * 0.88, cfg.dashY + 0.44, cz + 0.06],
      [hw, cfg.floorY + 0.05, cz],
    ], 0.022, cageMat, 12, 6, false);
    addTube(root, `cage_x1_${cfg.keyPrefix}`, [
      [-hw * 0.84, cfg.dashY + 0.4, cz + 0.06],
      [hw * 0.86, cfg.floorY + 0.08, cfg.rearZ - 0.08],
    ], 0.018, cageMat, 4, 6, false);
    addTube(root, `cage_x2_${cfg.keyPrefix}`, [
      [hw * 0.84, cfg.dashY + 0.4, cz + 0.06],
      [-hw * 0.86, cfg.floorY + 0.08, cfg.rearZ - 0.08],
    ], 0.018, cageMat, 4, 6, false);
  }

  addSteeringAssembly(root, pivots, cache, pal, cfg.swX, cfg.swY, cfg.swZ, cfg.swRadius ?? 0.15, {
    flatBottom: true,
    rimMat: alcantara,
    spokeMat: pal.carbon,
    paddles: true,
    centerStripeHex: cfg.accentHex,
  });
}

/** 2. Classic Muscle vinyl + wood-rim + chrome twin gauges + Hurst shifter */
function buildMuscleInterior(
  root: THREE.Group,
  pivots: AssetPivots,
  cache: SharedAssetCache,
  pal: SharedPalette,
  floorY: number,
  dashZ: number,
  rearZ: number,
  swX: number,
  swY: number,
  swZ: number
): void {
  const vinyl = cache.getFabric(0x1f1c1a, 0.72);
  const wood = cache.getPaint(0x6e3d1e, 0.28, 0.72);
  const dialGlow = cache.getEmissive(0xffe19e, 1.3);

  addFloorAndBulkheads(root, cache, pal, 1.56, floorY, dashZ - 0.14, rearZ, 0.48, vinyl);
  // Flat retro steel/vinyl dash pad
  addRounded(root, 'dash_muscle', 1.5, 0.2, 0.28, 0.03, vinyl, 0, floorY + 0.44, dashZ, 0, 0, 0, false);
  addBox(root, cache, 1.46, 0.04, 0.025, pal.chrome, 0, floorY + 0.43, dashZ + 0.142, 0, 0, 0, false);
  // Chrome-rimmed twin round gauges
  for (const gx of [swX - 0.09, swX + 0.09]) {
    addCyl(root, cache, 0.056, 0.056, 0.03, 12, pal.chrome, gx, floorY + 0.47, dashZ + 0.145, Math.PI * 0.5, 0, 0, false);
    addCyl(root, cache, 0.044, 0.044, 0.034, 12, dialGlow, gx, floorY + 0.47, dashZ + 0.148, Math.PI * 0.5, 0, 0, false);
  }
  // Center tunnel + Hurst pistol-grip chrome floor shifter
  addBox(root, cache, 0.26, 0.14, rearZ - dashZ - 0.2, vinyl, 0, floorY + 0.09, (dashZ + rearZ) * 0.5, 0, 0, 0, false);
  addCyl(root, cache, 0.011, 0.014, 0.28, 8, pal.chrome, 0.02, floorY + 0.28, dashZ + 0.42, 0.12, 0, 0, false);
  addSphere(root, cache, 0.028, 10, 8, cache.getPaint(0xf4f4f0, 0.2, 0.9), 0.02, floorY + 0.42, dashZ + 0.44, 1, 1, 1, false);

  addFrontBucketPair(root, cache, {
    keyPrefix: 'muscle',
    floorY,
    seatX: 0.39,
    seatZ: 0.04,
    scale: 0.96,
    shellMat: vinyl,
    bolsterMat: vinyl,
    centerMat: cache.getFabric(0x2d2926, 0.78),
  });
  addGeo(root, createBenchSeat('bench_muscle', 1.38, 0.42, 0.52), vinyl, 0, floorY + 0.03, rearZ - 0.28, 0, 0, 0, false);

  addSteeringAssembly(root, pivots, cache, pal, swX, swY, swZ, 0.175, {
    flatBottom: false,
    rimMat: wood,
    spokeMat: pal.chrome,
  });
}

/** 3. Luxury Sedan / SUV / Hatchback plush leather & widescreen cockpit */
function buildLuxuryInterior(
  root: THREE.Group,
  pivots: AssetPivots,
  cache: SharedAssetCache,
  pal: SharedPalette,
  cfg: {
    keyPrefix: string;
    floorY: number;
    dashZ: number;
    dashW: number;
    dashY: number;
    seatX: number;
    seatZ: number;
    rearZ: number;
    swX: number;
    swY: number;
    swZ: number;
    swRadius?: number;
    leatherHex: number;
    trimMat: THREE.Material;
    thirdRowZ?: number;
    scale?: number;
  }
): void {
  const leather = cache.getFabric(cfg.leatherHex, 0.68);
  const leatherDark = cache.getFabric(0x262320, 0.76);

  addFloorAndBulkheads(root, cache, pal, cfg.dashW + 0.1, cfg.floorY, cfg.dashZ - 0.16, cfg.rearZ, cfg.dashY - cfg.floorY + 0.08, leatherDark);
  // Wide trimmed luxury dash + brushed wood/metal fascia
  addRounded(root, `dash_lux_${cfg.keyPrefix}`, cfg.dashW, 0.24, 0.36, 0.045, leatherDark, 0, cfg.dashY, cfg.dashZ, 0.08, 0, 0, false);
  addBox(root, cache, cfg.dashW * 0.92, 0.055, 0.025, cfg.trimMat, 0, cfg.dashY - 0.02, cfg.dashZ + 0.18, 0, 0, 0, false);
  // Panoramic widescreen infotainment + gauge display
  addBox(root, cache, 0.56, 0.11, 0.02, pal.trimBlack, cfg.swX * 0.45, cfg.dashY + 0.085, cfg.dashZ + 0.165, -0.08, 0, 0, false);
  addBox(root, cache, 0.52, 0.085, 0.022, pal.screenCyan, cfg.swX * 0.45, cfg.dashY + 0.085, cfg.dashZ + 0.17, -0.08, 0, 0, false);

  // Panoramic center console + leather armrest + rotary chrome selector
  addRounded(root, `cons_lux_${cfg.keyPrefix}`, 0.28, 0.22, 0.96, 0.03, leatherDark, 0, cfg.floorY + 0.14, cfg.dashZ + 0.56, 0, 0, 0, false);
  addBox(root, cache, 0.26, 0.07, 0.36, leather, 0, cfg.floorY + 0.27, cfg.seatZ + 0.08, 0, 0, 0, false);
  addCyl(root, cache, 0.032, 0.032, 0.03, 12, pal.chrome, 0, cfg.floorY + 0.26, cfg.dashZ + 0.36, 0, 0, 0, false);

  addFrontBucketPair(root, cache, {
    keyPrefix: cfg.keyPrefix,
    floorY: cfg.floorY,
    seatX: cfg.seatX,
    seatZ: cfg.seatZ,
    scale: cfg.scale ?? 0.98,
    shellMat: leatherDark,
    bolsterMat: leather,
    centerMat: leather,
  });
  addGeo(
    root,
    createBenchSeat(`bench_lux_${cfg.keyPrefix}`, cfg.dashW - 0.12, 0.46, 0.56),
    leather,
    0,
    cfg.floorY + 0.04,
    cfg.seatZ + 0.92,
    0,
    0,
    0,
    false
  );
  if (cfg.thirdRowZ !== undefined) {
    addGeo(
      root,
      createBenchSeat(`bench3_lux_${cfg.keyPrefix}`, cfg.dashW - 0.18, 0.42, 0.5),
      leather,
      0,
      cfg.floorY + 0.04,
      cfg.thirdRowZ,
      0,
      0,
      0,
      false
    );
  }

  addSteeringAssembly(root, pivots, cache, pal, cfg.swX, cfg.swY, cfg.swZ, cfg.swRadius ?? 0.17, {
    rimMat: leatherDark,
    spokeMat: pal.chrome,
  });
}

/** 4. SF Taxi interior: vinyl seats, clear acrylic/mesh partition, glowing fare meter & dispatch tablet */
function buildTaxiInterior(
  root: THREE.Group,
  pivots: AssetPivots,
  cache: SharedAssetCache,
  pal: SharedPalette,
  floorY: number,
  dashZ: number,
  rearZ: number
): void {
  const vinyl = cache.getFabric(0x282b30, 0.78);
  addFloorAndBulkheads(root, cache, pal, 1.56, floorY, dashZ - 0.14, rearZ, 0.48, vinyl);
  addRounded(root, 'dash_taxi', 1.52, 0.22, 0.34, 0.035, pal.trimBlack, 0, floorY + 0.46, dashZ, 0, 0, 0, false);
  // Glowing digital fare meter + dispatch tablet
  addBox(root, cache, 0.18, 0.09, 0.05, pal.trimBlack, 0.0, floorY + 0.62, dashZ + 0.12, -0.14, 0, 0, false);
  addBox(root, cache, 0.14, 0.055, 0.055, cache.getEmissive(0xff4a2a, 1.7), 0.0, floorY + 0.62, dashZ + 0.126, -0.14, 0, 0, false);
  addBox(root, cache, 0.2, 0.13, 0.025, pal.screenCyan, 0.24, floorY + 0.56, dashZ + 0.16, -0.1, -0.18, 0, false);

  addFrontBucketPair(root, cache, {
    keyPrefix: 'taxi',
    floorY,
    seatX: 0.4,
    seatZ: -0.08,
    scale: 0.94,
    shellMat: pal.trimBlack,
    bolsterMat: vinyl,
    centerMat: vinyl,
  });
  addGeo(root, createBenchSeat('bench_taxi', 1.44, 0.46, 0.56), vinyl, 0, floorY + 0.04, 0.76, 0, 0, 0, false);

  // Driver/passenger safety partition frame + clear shatterable divider
  addBox(root, cache, 1.48, 0.46, 0.04, pal.trimBlack, 0, floorY + 0.3, 0.22, 0, 0, 0, false);
  const partGlass = addBox(root, cache, 1.42, 0.54, 0.02, pal.glass, 0, floorY + 0.8, 0.22, 0, 0, 0, false);
  tagGlass(pivots, partGlass, 'Window_Partition');
  addBox(root, cache, 1.48, 0.04, 0.05, pal.darkMetal, 0, floorY + 0.54, 0.22, 0, 0, 0, false);

  addSteeringAssembly(root, pivots, cache, pal, -0.4, floorY + 0.54, dashZ + 0.32, 0.17);
}

/** 5. Police Cruiser / SWAT Van tactical cockpit with MDT laptop, radio rack & steel prisoner cage */
function buildPoliceInterior(
  root: THREE.Group,
  pivots: AssetPivots,
  cache: SharedAssetCache,
  pal: SharedPalette,
  cfg: {
    keyPrefix: string;
    floorY: number;
    dashZ: number;
    dashW: number;
    seatX: number;
    seatZ: number;
    rearZ: number;
    swX: number;
    swY: number;
    swZ: number;
    swRadius: number;
    swatMode?: boolean;
  }
): void {
  const tacCloth = cache.getFabric(0x1f242c, 0.88);
  addFloorAndBulkheads(root, cache, pal, cfg.dashW + 0.1, cfg.floorY, cfg.dashZ - 0.16, cfg.rearZ, 0.56, pal.trimBlack);

  addRounded(root, `dash_pol_${cfg.keyPrefix}`, cfg.dashW, 0.24, 0.38, 0.04, pal.trimBlack, 0, cfg.floorY + 0.5, cfg.dashZ, 0, 0, 0, false);
  // Glowing multi-tier radio rack & siren controller console
  addBox(root, cache, 0.28, 0.26, 0.72, pal.darkMetal, 0, cfg.floorY + 0.2, cfg.dashZ + 0.44, 0, 0, 0, false);
  addBox(root, cache, 0.22, 0.05, 0.03, cache.getEmissive(0xff2030, 1.6), 0, cfg.floorY + 0.33, cfg.dashZ + 0.18, -0.35, 0, 0, false);
  addBox(root, cache, 0.22, 0.05, 0.03, cache.getEmissive(0x2277ff, 1.6), 0, cfg.floorY + 0.28, cfg.dashZ + 0.23, -0.35, 0, 0, false);

  // Mounted MDT patrol laptop glowing toward driver
  addCyl(root, cache, 0.018, 0.02, 0.32, 8, pal.chrome, 0.12, cfg.floorY + 0.44, cfg.dashZ + 0.36, 0, 0, 0, false);
  addBox(root, cache, 0.28, 0.02, 0.22, pal.trimBlack, 0.1, cfg.floorY + 0.6, cfg.dashZ + 0.36, 0.05, -0.35, 0, false);
  addBox(root, cache, 0.28, 0.18, 0.018, pal.trimBlack, 0.06, cfg.floorY + 0.7, cfg.dashZ + 0.27, -0.18, -0.35, 0, false);
  addBox(root, cache, 0.24, 0.14, 0.02, pal.screenCyan, 0.06, cfg.floorY + 0.7, cfg.dashZ + 0.274, -0.18, -0.35, 0, false);

  addFrontBucketPair(root, cache, {
    keyPrefix: cfg.keyPrefix,
    floorY: cfg.floorY,
    seatX: cfg.seatX,
    seatZ: cfg.seatZ,
    scale: cfg.swatMode ? 1.04 : 0.96,
    shellMat: pal.trimBlack,
    bolsterMat: tacCloth,
    centerMat: tacCloth,
  });

  if (cfg.swatMode) {
    // Rear inward-facing tactical troop benches + rifle rack
    for (const s of [-1, 1]) {
      addBox(root, cache, 0.42, 0.1, 2.2, tacCloth, s * 0.84, cfg.floorY + 0.44, 0.92, 0, 0, 0, false);
      addBox(root, cache, 0.08, 0.48, 2.2, tacCloth, s * 1.02, cfg.floorY + 0.72, 0.92, 0, 0, 0, false);
    }
    // Vertical tactical grab pole & equipment rack
    addCyl(root, cache, 0.022, 0.022, 1.38, 8, pal.darkMetal, 0, cfg.floorY + 0.7, 0.8, 0, 0, 0, false);
    addBox(root, cache, 0.18, 0.68, 0.6, pal.darkMetal, 0, cfg.floorY + 0.9, -0.15, 0, 0, 0, false);
  } else {
    // Prisoner partition steel bar cage + clear lower mesh shield
    const cageZ = 0.26;
    addBox(root, cache, 1.48, 0.36, 0.04, pal.trimBlack, 0, cfg.floorY + 0.26, cageZ, 0, 0, 0, false);
    for (let i = -3; i <= 3; i++) {
      addCyl(root, cache, 0.012, 0.012, 0.54, 6, pal.darkMetal, i * 0.2, cfg.floorY + 0.7, cageZ, 0, 0, 0, false);
    }
    addBox(root, cache, 1.48, 0.04, 0.04, pal.darkMetal, 0, cfg.floorY + 0.68, cageZ, 0, 0, 0, false);
    addGeo(root, createBenchSeat('bench_police', 1.44, 0.44, 0.54), pal.trimBlack, 0, cfg.floorY + 0.04, 0.8, 0, 0, 0, false);
  }

  addSteeringAssembly(root, pivots, cache, pal, cfg.swX, cfg.swY, cfg.swZ, cfg.swRadius, {
    rimMat: pal.rubber,
    spokeMat: pal.darkMetal,
  });
}

/** 6. SF Muni Transit Bus interior: molded passenger seat rows, yellow stanchions & farebox */
function buildBusInterior(
  root: THREE.Group,
  pivots: AssetPivots,
  cache: SharedAssetCache,
  pal: SharedPalette
): void {
  const floorMat = cache.getFabric(0x3a3e44, 0.9);
  const seatBlue = cache.getPaint(0x1f4e8c, 0.55, 0.25);
  const yellowPole = cache.getPaint(0xf2b705, 0.28, 0.75);

  addBox(root, cache, 2.34, 0.08, 10.1, floorMat, 0, 0.62, 0.0, 0, 0, 0, false);
  // Curved cockpit wrap dash + farebox
  addRounded(root, 'dash_bus', 1.46, 0.34, 0.58, 0.06, pal.trimBlack, -0.52, 1.24, -4.88, 0, 0, 0, false);
  addBox(root, cache, 0.28, 0.72, 0.32, pal.darkMetal, -0.05, 1.0, -4.32, 0, 0, 0, false);
  addBox(root, cache, 0.2, 0.08, 0.14, pal.screenGreen, -0.05, 1.38, -4.32, 0, 0, 0, false);
  // Driver seat only on left side
  const drvSeat = createBucketSeat('seat_bus_driver', 1.0);
  const dg = new THREE.Group();
  dg.position.set(-0.78, 0.68, -4.18);
  addGeo(dg, drvSeat.shell, pal.trimBlack, 0, 0, 0, 0, 0, 0, false);
  addGeo(dg, drvSeat.center, seatBlue, 0, 0, 0, 0, 0, 0, false);
  root.add(dg);

  // Molded transit passenger rows (left & right with center aisle)
  const benchGeo = createBenchSeat('bus_row', 0.84, 0.42, 0.54);
  for (const rz of [-2.4, -1.35, -0.3, 1.15, 2.2, 3.25, 4.2]) {
    for (const s of [-1, 1]) {
      addGeo(root, benchGeo, seatBlue, s * 0.72, 0.76, rz, 0, 0, 0, false);
    }
  }
  // Yellow vertical grab stanchions & overhead handrail bars
  for (const pz of [-2.9, -0.8, 1.2, 3.2]) {
    for (const s of [-1, 1]) {
      addCyl(root, cache, 0.022, 0.022, 1.98, 8, yellowPole, s * 0.36, 1.65, pz, 0, 0, 0, false);
    }
  }
  for (const s of [-1, 1]) {
    addCyl(root, cache, 0.018, 0.018, 8.2, 8, yellowPole, s * 0.36, 2.38, 0.25, Math.PI * 0.5, 0, 0, false);
  }

  addSteeringAssembly(root, pivots, cache, pal, -0.78, 1.48, -4.74, 0.23, {
    tilt: -0.72,
    rimMat: pal.rubber,
    spokeMat: pal.darkMetal,
  });
}

/** 7. SF Cable Car interior: mahogany slat benches, brass stanchions, grip levers & hanging straps */
function buildCableCarInterior(
  root: THREE.Group,
  pivots: AssetPivots,
  cache: SharedAssetCache,
  pal: SharedPalette,
  woodMat: THREE.Material,
  brassMat: THREE.Material
): void {
  const strapMat = cache.getFabric(0x52341c, 0.85);
  // Open-deck outward-facing mahogany benches (front & rear sections)
  for (const bz of [-2.72, 2.72]) {
    for (const s of [-1, 1]) {
      addBox(root, cache, 0.44, 0.08, 1.72, woodMat, s * 0.76, 1.06, bz, 0, 0, 0, false);
      addBox(root, cache, 0.07, 0.46, 1.72, woodMat, s * 0.5, 1.32, bz, 0, 0, 0, false);
      // Ornamental brass end brackets
      for (const ez of [-0.82, 0.82]) {
        addBox(root, cache, 0.48, 0.14, 0.04, brassMat, s * 0.74, 1.12, bz + ez, 0, 0, 0, false);
      }
    }
  }
  // Enclosed center cabin inward-facing varnished slat benches
  for (const s of [-1, 1]) {
    addBox(root, cache, 0.42, 0.08, 3.0, woodMat, s * 0.78, 1.06, 0, 0, 0, 0, false);
    addBox(root, cache, 0.07, 0.48, 3.0, woodMat, s * 0.99, 1.34, 0, 0, 0, 0, false);
    // Overhead brass rail + hanging leather grab straps
    addCyl(root, cache, 0.016, 0.016, 3.1, 8, brassMat, s * 0.46, 2.38, 0, Math.PI * 0.5, 0, 0, false);
    for (let i = -2; i <= 2; i++) {
      addBox(root, cache, 0.03, 0.22, 0.02, strapMat, s * 0.46, 2.24, i * 0.58, 0, 0, 0, false);
    }
  }
  // Central gripman cast-iron grip lever + brake wheel housing
  addBox(root, cache, 0.34, 0.62, 0.28, pal.darkMetal, 0, 0.98, -3.28, 0, 0, 0, false);
  addCyl(root, cache, 0.022, 0.026, 1.12, 8, brassMat, 0.18, 1.24, -3.12, 0.18, 0, 0, false);
  addCyl(root, cache, 0.022, 0.026, 0.98, 8, pal.darkMetal, -0.18, 1.2, -3.12, -0.12, 0, 0, false);
  // Vertical brass stanchions along open decks
  for (const s of [-1, 1]) {
    for (const pz of [-3.58, -2.72, -1.86, 1.86, 2.72, 3.58]) {
      addCyl(root, cache, 0.024, 0.024, 1.98, 8, brassMat, s * 1.04, 1.66, pz, 0, 0, 0, false);
    }
  }

  addSteeringAssembly(root, pivots, cache, pal, 0, 1.4, -3.52, 0.18, {
    rimMat: brassMat,
    spokeMat: pal.darkMetal,
    tilt: -0.65,
  });
}

/** 8. Pickup / Box Truck / Semi Truck heavy-duty dual-tone cabin (+ sleeper bunk for semi) */
function buildTruckInterior(
  root: THREE.Group,
  pivots: AssetPivots,
  cache: SharedAssetCache,
  pal: SharedPalette,
  cfg: {
    keyPrefix: string;
    floorY: number;
    dashZ: number;
    dashW: number;
    dashY: number;
    seatX: number;
    seatZ: number;
    rearZ: number;
    swX: number;
    swY: number;
    swZ: number;
    swRadius: number;
    sleeperBunk?: boolean;
    rearBench?: boolean;
    accentHex?: number;
  }
): void {
  const twoTone = cache.getFabric(cfg.accentHex ?? 0x4b4640, 0.84);
  const darkVinyl = cache.getFabric(0x202226, 0.82);
  addFloorAndBulkheads(root, cache, pal, cfg.dashW + 0.12, cfg.floorY, cfg.dashZ - 0.18, cfg.rearZ, cfg.dashY - cfg.floorY + 0.1, darkVinyl);

  // Wide commercial dash + chrome gauge switch bank
  addRounded(root, `dash_trk_${cfg.keyPrefix}`, cfg.dashW, 0.28, 0.44, 0.04, darkVinyl, 0, cfg.dashY, cfg.dashZ, 0.06, 0, 0, false);
  addBox(root, cache, cfg.dashW * 0.48, 0.12, 0.03, pal.chrome, cfg.swX * 0.55, cfg.dashY + 0.08, cfg.dashZ + 0.22, -0.14, 0, 0, false);
  addBox(root, cache, 0.26, 0.08, 0.035, pal.screenCyan, cfg.swX, cfg.dashY + 0.09, cfg.dashZ + 0.225, -0.14, 0, 0, false);

  addFrontBucketPair(root, cache, {
    keyPrefix: cfg.keyPrefix,
    floorY: cfg.floorY,
    seatX: cfg.seatX,
    seatZ: cfg.seatZ,
    scale: 1.06,
    shellMat: pal.trimBlack,
    bolsterMat: darkVinyl,
    centerMat: twoTone,
  });

  if (cfg.rearBench) {
    addGeo(root, createBenchSeat(`bench_${cfg.keyPrefix}`, cfg.dashW - 0.16, 0.46, 0.56), twoTone, 0, cfg.floorY + 0.05, cfg.rearZ - 0.3, 0, 0, 0, false);
  }
  if (cfg.sleeperBunk) {
    // CB radio overhead box + sleeper bunk mattress + privacy curtain
    addBox(root, cache, 0.46, 0.12, 0.2, pal.trimBlack, 0, cfg.dashY + 0.56, cfg.dashZ + 0.08, 0, 0, 0, false);
    const curtainMat = cache.getFabric(0x3b1f22, 0.9);
    for (const s of [-1, 1]) {
      addBox(root, cache, 0.48, 1.15, 0.06, curtainMat, s * 0.78, cfg.floorY + 0.85, cfg.seatZ + 0.48, 0, 0, 0, false);
    }
    addBox(root, cache, 1.98, 0.22, 0.94, cache.getFabric(0x4b5563, 0.9), 0, cfg.floorY + 0.36, cfg.rearZ - 0.52, 0, 0, 0, false);
  }

  addSteeringAssembly(root, pivots, cache, pal, cfg.swX, cfg.swY, cfg.swZ, cfg.swRadius, {
    tilt: -0.64,
    rimMat: pal.rubber,
    spokeMat: pal.chrome,
  });
}

/** 9. Retro Camper Van interior: plaid/teal bench, cream dash, kitchenette & fold-out table */
function buildCamperVanInterior(
  root: THREE.Group,
  pivots: AssetPivots,
  cache: SharedAssetCache,
  pal: SharedPalette
): void {
  const tealSeat = cache.getFabric(0x2a8896, 0.82);
  const creamMat = cache.getPaint(0xf5f0e1, 0.32, 0.65);
  const wood = cache.getFabric(0x8c5a32, 0.76);

  addFloorAndBulkheads(root, cache, pal, 1.62, 0.52, -2.06, 2.08, 0.6, wood);
  addRounded(root, 'dash_van', 1.56, 0.22, 0.32, 0.04, creamMat, 0, 1.1, -1.9, 0.08, 0, 0, false);
  addCyl(root, cache, 0.08, 0.08, 0.04, 12, pal.chrome, -0.44, 1.16, -1.72, Math.PI * 0.5, 0, 0, false);

  addFrontBucketPair(root, cache, {
    keyPrefix: 'van',
    floorY: 0.56,
    seatX: 0.44,
    seatZ: -1.28,
    scale: 0.95,
    shellMat: creamMat,
    bolsterMat: creamMat,
    centerMat: tealSeat,
  });

  // Camper rear plaid/teal bench + kitchenette cabinet + fold-out table
  addGeo(root, createBenchSeat('bench_van_r', 1.24, 0.48, 0.54), tealSeat, 0.16, 0.58, 1.38, 0, 0, 0, false);
  addBox(root, cache, 0.38, 0.78, 1.48, wood, -0.62, 0.94, 0.26, 0, 0, 0, false);
  addBox(root, cache, 0.42, 0.05, 0.72, creamMat, -0.58, 1.34, -0.1, 0, 0, 0, false);
  // Fold-out camper table
  addCyl(root, cache, 0.025, 0.025, 0.64, 8, pal.chrome, 0.22, 0.86, 0.62, 0, 0, 0, false);
  addBox(root, cache, 0.58, 0.04, 0.62, creamMat, 0.22, 1.18, 0.62, 0, 0, 0, false);

  addSteeringAssembly(root, pivots, cache, pal, -0.44, 1.26, -1.68, 0.19, {
    tilt: -0.68,
    rimMat: pal.trimBlack,
    spokeMat: pal.chrome,
  });
}

/** 10. Fire Truck / Ambulance crew cab (+ stretcher bay & ECG monitor in ambulance) */
function buildEmergencyInterior(
  root: THREE.Group,
  pivots: AssetPivots,
  cache: SharedAssetCache,
  pal: SharedPalette,
  isAmbulance: boolean
): void {
  const redTank = cache.getPaint(0xd91828, 0.28, 0.82);
  const darkSeat = cache.getFabric(0x282b30, 0.82);
  const emsWhite = cache.getPaint(0xedf0f4, 0.35, 0.5);

  if (isAmbulance) {
    addFloorAndBulkheads(root, cache, pal, 1.9, 0.66, -1.78, 2.95, 0.62, pal.trimBlack);
    addRounded(root, 'dash_amb', 1.82, 0.26, 0.4, 0.04, pal.trimBlack, 0, 1.36, -1.56, 0.06, 0, 0, false);
    addBox(root, cache, 0.34, 0.1, 0.04, cache.getEmissive(0xff2030, 1.5), 0, 1.44, -1.36, -0.18, 0, 0, false);
    addFrontBucketPair(root, cache, {
      keyPrefix: 'amb',
      floorY: 0.72,
      seatX: 0.52,
      seatZ: -0.98,
      scale: 1.0,
      shellMat: pal.trimBlack,
      bolsterMat: darkSeat,
      centerMat: darkSeat,
    });
    // Rear medical bay visible through rear window doors!
    // Wheeled stretcher gurney + mattress
    addBox(root, cache, 0.66, 0.12, 1.82, cache.getPaint(0xd64820, 0.42, 0.4), 0.18, 1.18, 1.48, 0, 0, 0, false);
    addBox(root, cache, 0.58, 0.06, 1.72, pal.chrome, 0.18, 1.06, 1.48, 0, 0, 0, false);
    for (const lz of [0.85, 2.08]) {
      addCyl(root, cache, 0.025, 0.025, 0.36, 8, pal.chrome, -0.05, 0.86, lz, 0, 0, 0, false);
      addCyl(root, cache, 0.025, 0.025, 0.36, 8, pal.chrome, 0.4, 0.86, lz, 0, 0, 0, false);
    }
    // Oxygen tanks (green) + white medical cabinets + glowing heart monitor
    const o2Green = cache.getPaint(0x1b8a44, 0.3, 0.7);
    for (const oz of [0.42, 0.66]) {
      addCyl(root, cache, 0.08, 0.08, 0.68, 10, o2Green, -0.82, 1.12, oz, 0, 0, 0, false);
    }
    addBox(root, cache, 0.46, 1.38, 2.2, emsWhite, -0.86, 1.56, 1.78, 0, 0, 0, false);
    addBox(root, cache, 0.32, 0.22, 0.08, pal.trimBlack, -0.58, 1.62, 1.38, 0, Math.PI * 0.5, 0, false);
    addBox(root, cache, 0.26, 0.16, 0.088, pal.screenGreen, -0.57, 1.62, 1.38, 0, Math.PI * 0.5, 0, false);

    addSteeringAssembly(root, pivots, cache, pal, -0.52, 1.54, -1.36, 0.19, { tilt: -0.58 });
  } else {
    // Fire truck multi-seat crew cab w/ red SCBA tank seatbacks & radio/siren stack
    addFloorAndBulkheads(root, cache, pal, 2.18, 0.82, -4.48, -1.86, 0.68, pal.trimBlack);
    addRounded(root, 'dash_fire', 2.14, 0.3, 0.46, 0.04, pal.trimBlack, 0, 1.64, -4.28, 0.05, 0, 0, false);
    addBox(root, cache, 0.48, 0.18, 0.22, pal.darkMetal, 0, 1.66, -4.08, 0, 0, 0, false);
    addBox(root, cache, 0.34, 0.08, 0.04, cache.getEmissive(0xff2230, 1.6), 0, 1.74, -3.96, -0.2, 0, 0, false);
    // Front seats + rear crew seats with red SCBA air packs
    addFrontBucketPair(root, cache, {
      keyPrefix: 'fire_f',
      floorY: 0.86,
      seatX: 0.68,
      seatZ: -3.56,
      scale: 1.06,
      shellMat: redTank,
      bolsterMat: darkSeat,
      centerMat: darkSeat,
    });
    for (const sx of [-0.66, 0, 0.66]) {
      addBox(root, cache, 0.48, 0.56, 0.14, darkSeat, sx, 1.24, -2.14, 0, 0, 0, false);
      addCyl(root, cache, 0.09, 0.09, 0.44, 10, redTank, sx, 1.32, -2.28, 0, 0, 0, false);
      addBox(root, cache, 0.48, 0.1, 0.44, darkSeat, sx, 1.02, -2.36, 0, 0, 0, false);
    }
    addSteeringAssembly(root, pivots, cache, pal, -0.68, 1.84, -4.06, 0.22, {
      tilt: -0.64,
      rimMat: pal.rubber,
      spokeMat: pal.chrome,
    });
  }
}

// ---------------------------------------------------------------------------
// 1. HYPERCAR: ultra-low sculpted aero wedge, clear cockpit canopy, mid-engine
//    display bay, swan-neck airfoil wing, quad diffuser & titanium exhausts
// ---------------------------------------------------------------------------
function buildHypercar(root: THREE.Group, pivots: AssetPivots, cache: SharedAssetCache, paintHex: number): void {
  const pal = makePalette(cache, paintHex, 0.12, 1.0, 0.36);

  // Carbon monocoque tub, rocker sills & extended front splitter
  addRounded(root, 'hyp_floor', 1.88, 0.08, 4.38, 0.025, pal.carbon, 0, 0.17, 0.02);
  addGeo(
    root,
    createTaperedBodyShell('hyp_splitter', [
      { z: -2.28, yBottom: 0.11, yBelt: 0.15, yRoof: 0.15, halfWBottom: 0.88, halfWBelt: 0.9, halfWRoof: 0.9, crown: 0.01 },
      { z: -1.82, yBottom: 0.12, yBelt: 0.17, yRoof: 0.17, halfWBottom: 1.0, halfWBelt: 1.02, halfWRoof: 1.02, crown: 0.01 },
    ]),
    pal.carbon
  );

  // Sculpted front nose cone & tapered rear deck core
  addGeo(
    root,
    createTaperedBodyShell('hyp_nose', [
      { z: -2.22, yBottom: 0.18, yBelt: 0.34, yRoof: 0.36, halfWBottom: 0.84, halfWBelt: 0.88, halfWRoof: 0.82, crown: 0.03 },
      { z: -1.52, yBottom: 0.18, yBelt: 0.56, yRoof: 0.6, halfWBottom: 0.94, halfWBelt: 0.96, halfWRoof: 0.86, crown: 0.04 },
      { z: -0.62, yBottom: 0.18, yBelt: 0.7, yRoof: 0.72, halfWBottom: 0.94, halfWBelt: 0.96, halfWRoof: 0.82, crown: 0.02 },
    ]),
    pal.paint
  );
  // Detachable sculpted front hood bonnet
  const hood = addGeo(
    root,
    createSculptedHood('hyp_hood', { widthFront: 1.18, widthRear: 1.44, length: 1.42, frontDrop: -0.26, crown: 0.045, domeHeight: 0.03, longBow: 0.05 }),
    pal.paint,
    0,
    0.72,
    -1.36
  );
  tagDetachable(hood);

  // Front & rear sculpted fender flanks with genuine circular wheel arches
  for (const s of [-1, 1] as const) {
    addGeo(
      root,
      createFenderFlank(`hyp_ff_${s}`, {
        zFront: -2.2,
        zRear: -0.62,
        yBotFront: 0.2,
        yBot: 0.17,
        yBotRear: 0.18,
        topProfile: [
          [-2.2, 0.34],
          [-1.85, 0.58],
          [-1.36, 0.76],
          [-0.86, 0.74],
          [-0.62, 0.7],
        ],
        wheelZ: -1.36,
        wheelY: 0.34,
        archR: 0.41,
        thickness: 0.16,
        side: s,
        outerX: 1.0,
        taperFront: 0.16,
        bulge: 0.052,
        rockerTuck: 0.035,
      }),
      pal.paint
    );
    addGeo(
      root,
      createFenderFlank(`hyp_rf_${s}`, {
        zFront: 0.62,
        zRear: 2.18,
        yBotFront: 0.18,
        yBot: 0.18,
        yBotRear: 0.26,
        topProfile: [
          [0.62, 0.76],
          [0.95, 0.84],
          [1.38, 0.89],
          [1.82, 0.82],
          [2.18, 0.72],
        ],
        wheelZ: 1.38,
        wheelY: 0.37,
        archR: 0.44,
        thickness: 0.18,
        side: s,
        outerX: 1.02,
        taperRear: 0.08,
        bulge: 0.06,
        rockerTuck: 0.035,
      }),
      pal.paint
    );
    // Deep recessed carbon side aero scoop ahead of rear wheels
    addBox(root, cache, 0.14, 0.34, 0.46, pal.carbon, s * 0.91, 0.48, 0.56, 0, s * 0.24, 0);
    // Carbon lower side skirt
    addBox(root, cache, 0.12, 0.055, 1.36, pal.carbon, s * 0.98, 0.17, 0.0);
  }
  addArchEyebrows(root, 'hyp', pal.carbon, 1.0, -1.36, 1.38, 0.34, 0.37, 0.036, 0.08, 0.065);

  // Rear engine bay lower hull + V12 chrome/red intake plenum visible through rear glass
  addGeo(
    root,
    createTaperedBodyShell('hyp_rear', [
      { z: 0.56, yBottom: 0.2, yBelt: 0.64, yRoof: 0.66, halfWBottom: 0.88, halfWBelt: 0.88, halfWRoof: 0.8, crown: 0.02 },
      { z: 1.75, yBottom: 0.22, yBelt: 0.68, yRoof: 0.72, halfWBottom: 0.94, halfWBelt: 0.94, halfWRoof: 0.86, crown: 0.02 },
      { z: 2.2, yBottom: 0.32, yBelt: 0.7, yRoof: 0.72, halfWBottom: 0.88, halfWBelt: 0.9, halfWRoof: 0.82, crown: 0.02 },
    ]),
    pal.paint
  );
  addBox(root, cache, 0.58, 0.14, 0.82, pal.darkMetal, 0, 0.7, 1.24, 0, 0, 0, false);
  for (const s of [-1, 1]) {
    addBox(root, cache, 0.16, 0.09, 0.72, cache.getPaint(0xd01820, 0.28, 0.7), s * 0.17, 0.77, 1.24, 0, 0, s * 0.16, false);
    addCyl(root, cache, 0.032, 0.032, 0.68, 8, pal.chrome, s * 0.11, 0.82, 1.24, Math.PI * 0.5, 0, 0, false);
    // Flying buttress sails
    addGeo(
      root,
      createProfileExtrude(
        'hyp_buttress',
        [
          [0.42, 0.98],
          [0.52, 1.07],
          { z: 1.98, y: 0.78, cz: 1.28, cy: 0.94 },
          [1.82, 0.72],
        ],
        0.1,
        0.015,
        0.015,
        1,
        8
      ),
      pal.paint,
      s * 0.56,
      0,
      0
    );
  }
  // Transparent mid-engine deck cover
  addWindowPane(root, pivots, 'hyp_engglass', 'Window_EngineDeck', pal.glass, 0.86, 0.94, 1.02, -0.05, -1.42, 0, 0.88, 1.2, Math.PI, 0.016);

  // Curved panoramic canopy windshield, roof cap & snorkel intake
  addGeo(
    root,
    createSculptedRoofCap('hyp_roof', { widthFront: 1.04, widthRear: 0.98, length: 0.92, crossCrown: 0.055, longCrown: 0.04, rearDrop: -0.04, thickness: 0.042 }),
    pal.carbon,
    0,
    1.09,
    0.04
  );
  addGeo(
    root,
    createProfileExtrude(
      'hyp_snorkel',
      [
        [-0.14, 1.12],
        { z: 0.72, y: 0.98, cz: 0.28, cy: 1.2 },
        [0.72, 0.92],
        [-0.08, 1.06],
      ],
      0.22,
      0.016,
      0.016,
      1,
      8
    ),
    pal.carbon
  );
  addPillarPair(root, 'hyp_a', pal.carbon, 0.74, 0.7, -0.6, 0.52, 1.09, -0.32, 0.028);
  addPillarPair(root, 'hyp_b', pal.carbon, 0.74, 0.74, 0.58, 0.52, 1.07, 0.44, 0.03);
  addWindowPane(root, pivots, 'hyp_ws', 'Window_Windshield', pal.glass, 1.38, 1.04, 0.68, 0.14, 0.92, 0, 0.9, -0.52);

  // Hinged doors (Door_FL, Door_FR)
  for (const s of [-1, 1] as const) {
    addHingedDoor(root, pivots, cache, pal, {
      keyPrefix: 'hyp',
      side: s,
      xHinge: 1.0,
      zHinge: -0.62,
      length: 1.24,
      yBot: 0.18,
      yTopFront: 0.7,
      yTopRear: 0.76,
      bulge: 0.048,
      rockerTuck: 0.035,
      paintMat: pal.paint,
      cardMat: pal.carbon,
      handleMat: pal.carbon,
      mirrorMat: pal.carbon,
      mirrorScale: 0.82,
      mirrorY: 0.76,
      mirrorZ: 0.18,
      glassMat: pal.glass,
      windowCorners: { yTopFront: 1.05, yTopRear: 1.05, tumbleIn: 0.44, frontRakeZ: 0.34, rearOffsetZ: 0.12 },
    });
  }

  // Swan-neck carbon airfoil rear wing (detachable)
  const wing = new THREE.Group();
  wing.position.set(0, 1.2, 2.02);
  const wingGeos = createSculptedSpoiler('hyp_wing', 1.98, 0.38, 0.05, true);
  addGeo(wing, wingGeos.blade, pal.carbon, 0, 0, 0, 0.1, 0, 0);
  for (const s of [-1, 1]) {
    addGeo(wing, wingGeos.endplate, pal.paint, s * 1.0, -0.02, 0);
    addTube(wing, `hyp_pylon_${s}`, [[s * 0.44, -0.44, -0.18], [s * 0.44, 0.04, -0.16], [s * 0.44, 0.06, -0.02]], 0.024, pal.carbon, 8, 6);
  }
  tagDetachable(wing);
  root.add(wing);

  // Sculpted front bumper grille, quad rear diffuser fins & dual titanium exhausts
  addGrille(root, 'hyp_grille', 1.48, 0.18, 0.12, 3, pal.carbon, pal.trimBlack, pal.darkMetal, 0, 0.25, -2.21, 0.12);
  addBumper(root, 'hyp_fb', 1.92, 0.14, 0.16, 0.18, pal.carbon, 0.22, -2.22, false);
  addBumper(root, 'hyp_rb', 1.94, 0.22, 0.22, 0.16, pal.carbon, 0.24, 2.16, true);
  for (const fx of [-0.66, -0.26, 0.26, 0.66]) {
    addBox(root, cache, 0.036, 0.22, 0.32, pal.carbon, fx, 0.22, 2.2, 0, 0, 0, false);
  }
  const exGeo = createExhaustTip('hyp_ex', 0.056, 0.22);
  for (const ex of [-0.14, 0.14]) {
    addGeo(root, exGeo, pal.chrome, ex, 0.48, 2.08, 0, 0, 0, false);
  }

  // Distinct carbon racing cockpit
  buildRaceInterior(root, pivots, cache, pal, {
    keyPrefix: 'hyp',
    floorY: 0.22,
    dashZ: -0.58,
    dashW: 1.44,
    dashY: 0.62,
    seatX: 0.34,
    seatZ: -0.04,
    rearZ: 0.56,
    swX: -0.34,
    swY: 0.68,
    swZ: -0.32,
    swRadius: 0.145,
    accentHex: 0xff4b12,
    scale: 0.86,
  });

  addFourLatheWheels(root, pivots, cache, pal, {
    keyPrefix: 'hyp',
    halfTrack: 0.96,
    frontZ: -1.36,
    rearZ: 1.38,
    frontR: 0.34,
    frontW: 0.28,
    rearR: 0.37,
    rearW: 0.34,
    rimHex: 0x2a2e36,
    rimStyle: 'multispoke',
    rimRatio: 0.68,
    caliperHex: 0xf5b301,
    archExtraR: 0.055,
  });
  addSweptLights(root, pivots, 'hyp', true, pal.headlightMat, 0.72, 0.44, -2.1, 0.36, 0.065, 0.12, 0.16, pal.carbon);
  addSweptLights(root, pivots, 'hyp', false, pal.taillightMat, 0.64, 0.62, 2.18, 0.56, 0.06, 0.08, 0.09, pal.carbon);
}

// ---------------------------------------------------------------------------
// 2. SUPERCAR_V12: sharp Italian V12 wedge, side strakes, flying buttresses,
//    louvered glass engine bay, quad exhausts
// ---------------------------------------------------------------------------
function buildSupercarV12(root: THREE.Group, pivots: AssetPivots, cache: SharedAssetCache, paintHex: number): void {
  const pal = makePalette(cache, paintHex, 0.14, 0.98, 0.38);

  addRounded(root, 'v12_floor', 1.88, 0.08, 4.48, 0.025, pal.carbon, 0, 0.17, 0.0);
  addGeo(
    root,
    createTaperedBodyShell('v12_nose', [
      { z: -2.28, yBottom: 0.17, yBelt: 0.33, yRoof: 0.35, halfWBottom: 0.88, halfWBelt: 0.92, halfWRoof: 0.86, crown: 0.02 },
      { z: -1.48, yBottom: 0.18, yBelt: 0.56, yRoof: 0.59, halfWBottom: 0.95, halfWBelt: 0.96, halfWRoof: 0.88, crown: 0.03 },
      { z: -0.64, yBottom: 0.18, yBelt: 0.72, yRoof: 0.73, halfWBottom: 0.95, halfWBelt: 0.96, halfWRoof: 0.84, crown: 0.02 },
    ]),
    pal.paint
  );
  const hood = addGeo(
    root,
    createSculptedHood('v12_hood', { widthFront: 1.32, widthRear: 1.54, length: 1.48, frontDrop: -0.28, crown: 0.03, longBow: 0.035 }),
    pal.paint,
    0,
    0.72,
    -1.42
  );
  tagDetachable(hood);

  for (const s of [-1, 1] as const) {
    addGeo(
      root,
      createFenderFlank(`v12_ff_${s}`, {
        zFront: -2.24,
        zRear: -0.64,
        yBotFront: 0.18,
        yBot: 0.17,
        yBotRear: 0.18,
        topProfile: [
          [-2.24, 0.34],
          [-1.85, 0.56],
          [-1.38, 0.74],
          [-0.86, 0.75],
          [-0.64, 0.72],
        ],
        wheelZ: -1.38,
        wheelY: 0.34,
        archR: 0.41,
        thickness: 0.16,
        side: s,
        outerX: 0.99,
        taperFront: 0.12,
        bulge: 0.044,
        rockerTuck: 0.032,
      }),
      pal.paint
    );
    addGeo(
      root,
      createFenderFlank(`v12_rf_${s}`, {
        zFront: 0.62,
        zRear: 2.24,
        yBotFront: 0.18,
        yBot: 0.19,
        yBotRear: 0.28,
        topProfile: [
          [0.62, 0.78],
          [0.98, 0.86],
          [1.4, 0.9],
          [1.92, 0.84],
          [2.24, 0.78],
        ],
        wheelZ: 1.4,
        wheelY: 0.37,
        archR: 0.44,
        thickness: 0.18,
        side: s,
        outerX: 1.01,
        taperRear: 0.05,
        bulge: 0.054,
        rockerTuck: 0.032,
      }),
      pal.paint
    );
    // Iconic Italian side strakes inside deep recessed intake
    addBox(root, cache, 0.14, 0.34, 1.08, pal.trimBlack, s * 0.91, 0.46, 0.22);
    for (let k = 0; k < 3; k++) {
      addBox(root, cache, 0.19, 0.032, 0.98, pal.paint, s * 0.96, 0.35 + k * 0.1, 0.26, 0, s * 0.04, 0);
    }
  }
  addArchEyebrows(root, 'v12', pal.paint, 0.99, -1.38, 1.4, 0.34, 0.37, 0.032, 0.08, 0.055);

  // Rear deck core, V12 engine detail & louvered engine bay cover + flying buttresses
  addGeo(
    root,
    createTaperedBodyShell('v12_rear', [
      { z: 0.56, yBottom: 0.2, yBelt: 0.68, yRoof: 0.7, halfWBottom: 0.88, halfWBelt: 0.9, halfWRoof: 0.8, crown: 0.02 },
      { z: 2.24, yBottom: 0.3, yBelt: 0.76, yRoof: 0.78, halfWBottom: 0.94, halfWBelt: 0.95, halfWRoof: 0.88, crown: 0.02 },
    ]),
    pal.paint
  );
  addBox(root, cache, 0.74, 0.14, 0.96, pal.darkMetal, 0, 0.74, 1.24, 0, 0, 0, false);
  for (const s of [-1, 1]) {
    addBox(root, cache, 0.22, 0.08, 0.84, pal.chrome, s * 0.22, 0.82, 1.24, 0, 0, s * 0.14, false);
    addGeo(
      root,
      createProfileExtrude(
        'v12_buttress',
        [
          [0.52, 1.07],
          { z: 2.02, y: 0.82, cz: 1.32, cy: 0.96 },
          [1.86, 0.74],
          [0.58, 0.78],
        ],
        0.16,
        0.018,
        0.018,
        1,
        8
      ),
      pal.paint,
      s * 0.68,
      0,
      0
    );
  }
  for (let i = 0; i < 4; i++) {
    addBox(root, cache, 1.12, 0.032, 0.14, pal.carbon, 0, 1.0 - i * 0.052, 0.82 + i * 0.26, -0.34, 0, 0);
  }
  addWindowPane(root, pivots, 'v12_engglass', 'Window_EngineDeck', pal.glass, 1.08, 1.12, 0.98, -0.04, -1.36, 0, 0.91, 1.22, Math.PI, 0.016);

  // Roof cap, curved raked windshield & pillars
  addGeo(
    root,
    createSculptedRoofCap('v12_roof', { widthFront: 1.16, widthRear: 1.14, length: 0.94, crossCrown: 0.045, longCrown: 0.03, rearDrop: -0.02, thickness: 0.045 }),
    pal.paint,
    0,
    1.1,
    0.1
  );
  addPillarPair(root, 'v12_a', pal.paint, 0.78, 0.72, -0.64, 0.58, 1.09, -0.36, 0.03);
  addPillarPair(root, 'v12_b', pal.trimBlack, 0.78, 0.76, 0.6, 0.58, 1.08, 0.52, 0.032);
  addWindowPane(root, pivots, 'v12_ws', 'Window_Windshield', pal.glass, 1.44, 1.16, 0.66, 0.12, 0.9, 0, 0.92, -0.56);

  for (const s of [-1, 1] as const) {
    addHingedDoor(root, pivots, cache, pal, {
      keyPrefix: 'v12',
      side: s,
      xHinge: 0.99,
      zHinge: -0.64,
      length: 1.26,
      yBot: 0.18,
      yTopFront: 0.72,
      yTopRear: 0.78,
      bulge: 0.045,
      rockerTuck: 0.03,
      paintMat: pal.paint,
      cardMat: pal.carbon,
      handleMat: pal.trimBlack,
      mirrorScale: 0.88,
      mirrorY: 0.8,
      mirrorZ: 0.14,
      glassMat: pal.glass,
      windowCorners: { yTopFront: 1.07, yTopRear: 1.06, tumbleIn: 0.39, frontRakeZ: 0.32, rearOffsetZ: 0.08 },
    });
  }

  // Front angular splitter grille, rear mesh grille, quad rolled exhausts & integrated ducktail lip
  addGrille(root, 'v12_fg', 1.62, 0.18, 0.12, 2, pal.carbon, pal.trimBlack, pal.darkMetal, 0, 0.25, -2.26, 0.1);
  addGrille(root, 'v12_rg', 1.76, 0.24, 0.12, 3, pal.carbon, pal.trimBlack, pal.darkMetal, 0, 0.44, 2.24);
  addBumper(root, 'v12_fb', 1.94, 0.12, 0.16, 0.16, pal.carbon, 0.2, -2.26, false);
  addBumper(root, 'v12_rb', 1.98, 0.2, 0.18, 0.15, pal.carbon, 0.25, 2.22, true);
  const lip = addGeo(root, createSculptedSpoiler('v12_lip', 1.88, 0.2, 0.03, false).blade, pal.paint, 0, 0.82, 2.2, -0.18, 0, 0);
  tagDetachable(lip);
  const exGeo = createExhaustTip('v12_ex', 0.046, 0.18);
  for (const ex of [-0.56, -0.42, 0.42, 0.56]) {
    addGeo(root, exGeo, pal.chrome, ex, 0.28, 2.18, 0, 0, 0, false);
  }

  buildRaceInterior(root, pivots, cache, pal, {
    keyPrefix: 'v12',
    floorY: 0.23,
    dashZ: -0.6,
    dashW: 1.48,
    dashY: 0.66,
    seatX: 0.36,
    seatZ: -0.08,
    rearZ: 0.58,
    swX: -0.36,
    swY: 0.74,
    swZ: -0.34,
    swRadius: 0.15,
    accentHex: 0xd90429,
    scale: 0.88,
  });

  addFourLatheWheels(root, pivots, cache, pal, {
    keyPrefix: 'v12',
    halfTrack: 0.94,
    frontZ: -1.38,
    rearZ: 1.4,
    frontR: 0.34,
    frontW: 0.27,
    rearR: 0.37,
    rearW: 0.33,
    rimHex: 0xd8dce4,
    rimStyle: '5spoke',
    rimRatio: 0.68,
    caliperHex: 0xd90429,
    archExtraR: 0.055,
  });
  addSweptLights(root, pivots, 'v12', true, pal.headlightMat, 0.7, 0.44, -2.2, 0.34, 0.075, 0.12, 0.14, pal.trimBlack);
  addSweptLights(root, pivots, 'v12', false, pal.taillightMat, 0.68, 0.64, 2.24, 0.46, 0.09, 0.08, 0.08, pal.trimBlack);
}

// ---------------------------------------------------------------------------
// 3. MUSCLE_1969: coke-bottle fastback, supercharger blower scoop, racing
//    stripes, louvered rear glass, chrome bumpers, deep-dish rims
// ---------------------------------------------------------------------------
function buildMuscle1969(root: THREE.Group, pivots: AssetPivots, cache: SharedAssetCache, paintHex: number): void {
  const pal = makePalette(cache, paintHex, 0.16, 0.96, 0.38);
  const stripeMat = cache.getPaint(0xf2f4f8, 0.2, 0.9);
  const intakeRed = cache.getPaint(0xd01820, 0.28, 0.65);

  addBox(root, cache, 1.72, 0.1, 4.54, pal.darkMetal, 0, 0.28, 0.0);
  // Sculpted front nose core + long hood w/ white twin stripes
  addGeo(
    root,
    createTaperedBodyShell('mus_nose', [
      { z: -2.36, yBottom: 0.32, yBelt: 0.76, yRoof: 0.78, halfWBottom: 0.88, halfWBelt: 0.92, halfWRoof: 0.88, crown: 0.03 },
      { z: -0.62, yBottom: 0.28, yBelt: 0.82, yRoof: 0.84, halfWBottom: 0.9, halfWBelt: 0.92, halfWRoof: 0.86, crown: 0.03 },
    ]),
    pal.paint
  );
  const hood = new THREE.Group();
  hood.position.set(0, 0.83, -1.46);
  addGeo(
    hood,
    createSculptedHood('mus_hood', { widthFront: 1.56, widthRear: 1.66, length: 1.68, frontDrop: -0.06, crown: 0.035, domeHeight: 0.03, longBow: 0.025 }),
    pal.paint
  );
  for (const sx of [-0.22, 0.22]) {
    addBox(hood, cache, 0.16, 0.024, 1.64, stripeMat, sx, 0.032, 0.0, -0.035, 0, 0, false);
  }
  tagDetachable(hood);
  root.add(hood);

  // Towering chrome supercharger blower + butterfly scoop protruding through hood
  addRounded(root, 'mus_blower', 0.44, 0.24, 0.6, 0.03, pal.chrome, 0, 0.95, -1.24);
  addRounded(root, 'mus_scoop', 0.5, 0.16, 0.42, 0.04, pal.chrome, 0, 1.12, -1.28);
  for (const bx of [-0.14, 0, 0.14]) {
    addCyl(root, cache, 0.048, 0.048, 0.06, 10, intakeRed, bx, 1.12, -1.49, Math.PI * 0.5, 0, 0, false);
  }

  // Coke-bottle front & rear fender flanks with true circular arches
  for (const s of [-1, 1] as const) {
    addGeo(
      root,
      createFenderFlank(`mus_ff_${s}`, {
        zFront: -2.36,
        zRear: -0.62,
        yBotFront: 0.34,
        yBot: 0.26,
        yBotRear: 0.26,
        topProfile: [
          [-2.36, 0.78],
          [-1.44, 0.85],
          [-0.62, 0.84],
        ],
        wheelZ: -1.44,
        wheelY: 0.35,
        archR: 0.42,
        thickness: 0.16,
        side: s,
        outerX: 0.94,
        taperFront: 0.04,
        bulge: 0.045,
        rockerTuck: 0.04,
      }),
      pal.paint
    );
    addGeo(
      root,
      createFenderFlank(`mus_rf_${s}`, {
        zFront: 0.68,
        zRear: 2.36,
        yBotFront: 0.26,
        yBot: 0.27,
        yBotRear: 0.34,
        topProfile: [
          [0.68, 0.86],
          [1.22, 0.9],
          [1.68, 0.86],
          [2.36, 0.8],
        ],
        wheelZ: 1.42,
        wheelY: 0.38,
        archR: 0.45,
        thickness: 0.18,
        side: s,
        outerX: 0.96,
        taperRear: 0.05,
        bulge: 0.058,
        rockerTuck: 0.04,
      }),
      pal.paint
    );
    addBox(root, cache, 0.04, 0.04, 1.32, pal.chrome, s * 0.92, 0.28, 0.03, 0, 0, 0, false);
  }
  addArchEyebrows(root, 'mus', pal.chrome, 0.95, -1.44, 1.42, 0.35, 0.38, 0.024, 0.06, 0.06);

  // Rear trunk deck + racing stripes
  addGeo(
    root,
    createTaperedBodyShell('mus_trunk', [
      { z: 1.56, yBottom: 0.3, yBelt: 0.82, yRoof: 0.85, halfWBottom: 0.9, halfWBelt: 0.92, halfWRoof: 0.86, crown: 0.03 },
      { z: 2.38, yBottom: 0.34, yBelt: 0.78, yRoof: 0.8, halfWBottom: 0.86, halfWBelt: 0.89, halfWRoof: 0.84, crown: 0.02 },
    ]),
    pal.paint
  );
  for (const sx of [-0.22, 0.22]) {
    addBox(root, cache, 0.16, 0.022, 0.74, stripeMat, sx, 0.845, 1.98, -0.06, 0, 0, false);
    addBox(root, cache, 0.16, 0.022, 0.96, stripeMat, sx, 1.33, 0.1, 0, 0, 0, false);
  }

  // Fastback roofline, curved windshield & louvered rear glass
  addGeo(
    root,
    createSculptedRoofCap('mus_roof', { widthFront: 1.4, widthRear: 1.38, length: 1.0, crossCrown: 0.05, longCrown: 0.03, rearDrop: -0.02, thickness: 0.048 }),
    pal.paint,
    0,
    1.29,
    0.1
  );
  addPillarPair(root, 'mus_a', pal.paint, 0.84, 0.83, -0.62, 0.7, 1.28, -0.36, 0.03);
  addPillarPair(root, 'mus_b', pal.trimBlack, 0.84, 0.84, 0.68, 0.7, 1.27, 0.56, 0.032);
  addWindowPane(root, pivots, 'mus_ws', 'Window_Windshield', pal.glass, 1.54, 1.4, 0.58, 0.08, 0.54, 0, 1.06, -0.5);
  addWindowPane(root, pivots, 'mus_rear', 'Window_Rear', pal.glass, 1.44, 1.34, 1.12, 0.06, 1.08, 0, 1.06, 1.08, Math.PI);
  for (let i = 0; i < 4; i++) {
    addBox(root, cache, 1.28, 0.025, 0.12, pal.trimBlack, 0, 1.2 - i * 0.085, 0.8 + i * 0.22, -0.44, 0, 0);
  }
  for (const s of [-1, 1] as const) {
    // Fastback C-pillar sail panels
    addGeo(
      root,
      createProfileExtrude(
        'mus_sail',
        [
          [0.54, 1.28],
          [0.68, 0.84],
          [1.68, 0.85],
          { z: 0.62, y: 1.28, cz: 1.28, cy: 1.08 },
        ],
        0.11,
        0.015,
        0.015,
        1,
        6
      ),
      pal.paint,
      s * 0.74,
      0,
      0
    );
  }

  for (const s of [-1, 1] as const) {
    addHingedDoor(root, pivots, cache, pal, {
      keyPrefix: 'mus',
      side: s,
      xHinge: 0.94,
      zHinge: -0.62,
      length: 1.3,
      yBot: 0.26,
      yTopFront: 0.84,
      yTopRear: 0.86,
      bulge: 0.044,
      rockerTuck: 0.04,
      paintMat: pal.paint,
      cardMat: pal.interior,
      handleMat: pal.chrome,
      mirrorMat: pal.chrome,
      mirrorScale: 0.82,
      mirrorY: 0.89,
      mirrorZ: 0.14,
      glassMat: pal.glass,
      windowCorners: { yTopFront: 1.25, yTopRear: 1.24, tumbleIn: 0.24, frontRakeZ: 0.28, rearOffsetZ: 0.04 },
      frameTrimMat: pal.chrome,
    });
  }

  // Deep recessed black grille + curved heavy chrome bumpers + dual exhausts
  addGrille(root, 'mus_grille', 1.66, 0.28, 0.14, 5, pal.chrome, pal.trimBlack, pal.darkMetal, 0, 0.58, -2.35);
  addBumper(root, 'mus_fb', 1.94, 0.15, 0.16, 0.14, pal.chrome, 0.38, -2.4, false);
  addBumper(root, 'mus_rb', 1.94, 0.15, 0.16, 0.14, pal.chrome, 0.4, 2.4, true);
  const exGeo = createExhaustTip('mus_ex', 0.052, 0.24);
  for (const ex of [-0.56, 0.56]) {
    addGeo(root, exGeo, pal.chrome, ex, 0.28, 2.26, 0, 0, 0, false);
  }

  buildMuscleInterior(root, pivots, cache, pal, 0.36, -0.58, 1.38, -0.4, 0.92, -0.32);

  addFourLatheWheels(root, pivots, cache, pal, {
    keyPrefix: 'mus',
    halfTrack: 0.88,
    frontZ: -1.44,
    rearZ: 1.42,
    frontR: 0.35,
    frontW: 0.26,
    rearR: 0.38,
    rearW: 0.32,
    rimHex: 0xd8dce4,
    rimStyle: 'deepdish',
    rimRatio: 0.6,
    caliperHex: 0x3b3f46,
    archExtraR: 0.06,
  });
  addRoundHeadlights(root, pivots, cache, pal, 0.66, 0.58, -2.36, 0.11, 0.08);
  addBoxTaillights(root, pivots, cache, pal, 0.6, 0.62, 2.38, 0.48, 0.14, 0.08);
}

// ---------------------------------------------------------------------------
// 4. PONY_V8: modern sculpted V8 coupe, power-dome vented hood, trapezoidal
//    grille, ducktail lip spoiler, tri-bar taillights
// ---------------------------------------------------------------------------
function buildPonyV8(root: THREE.Group, pivots: AssetPivots, cache: SharedAssetCache, paintHex: number): void {
  const pal = makePalette(cache, paintHex, 0.15, 0.96, 0.38);

  addBox(root, cache, 1.76, 0.1, 4.5, pal.trimBlack, 0, 0.25, 0.0);
  addGeo(
    root,
    createTaperedBodyShell('pony_nose', [
      { z: -2.34, yBottom: 0.24, yBelt: 0.68, yRoof: 0.71, halfWBottom: 0.86, halfWBelt: 0.9, halfWRoof: 0.84, crown: 0.03 },
      { z: -1.4, yBottom: 0.24, yBelt: 0.81, yRoof: 0.84, halfWBottom: 0.92, halfWBelt: 0.94, halfWRoof: 0.86, crown: 0.03 },
      { z: -0.64, yBottom: 0.24, yBelt: 0.85, yRoof: 0.86, halfWBottom: 0.92, halfWBelt: 0.94, halfWRoof: 0.85, crown: 0.02 },
    ]),
    pal.paint
  );
  // Power-dome vented detachable hood
  const hood = new THREE.Group();
  hood.position.set(0, 0.86, -1.42);
  addGeo(
    hood,
    createSculptedHood('pony_hood', { widthFront: 1.48, widthRear: 1.62, length: 1.54, frontDrop: -0.14, crown: 0.035, domeHeight: 0.055, domeWidthFrac: 0.44, longBow: 0.03 }),
    pal.paint
  );
  for (const s of [-1, 1]) {
    addBox(hood, cache, 0.24, 0.035, 0.44, pal.carbon, s * 0.34, 0.04, 0.08, 0.07, 0, 0);
  }
  tagDetachable(hood);
  root.add(hood);

  for (const s of [-1, 1] as const) {
    addGeo(
      root,
      createFenderFlank(`pony_ff_${s}`, {
        zFront: -2.32,
        zRear: -0.64,
        yBotFront: 0.26,
        yBot: 0.24,
        yBotRear: 0.24,
        topProfile: [
          [-2.32, 0.68],
          [-1.42, 0.84],
          [-0.64, 0.86],
        ],
        wheelZ: -1.42,
        wheelY: 0.35,
        archR: 0.42,
        thickness: 0.16,
        side: s,
        outerX: 0.95,
        taperFront: 0.1,
        bulge: 0.048,
        rockerTuck: 0.038,
      }),
      pal.paint
    );
    addGeo(
      root,
      createFenderFlank(`pony_rf_${s}`, {
        zFront: 0.68,
        zRear: 2.32,
        yBotFront: 0.24,
        yBot: 0.24,
        yBotRear: 0.32,
        topProfile: [
          [0.68, 0.88],
          [1.24, 0.93],
          [1.76, 0.89],
          [2.32, 0.84],
        ],
        wheelZ: 1.4,
        wheelY: 0.36,
        archR: 0.43,
        thickness: 0.17,
        side: s,
        outerX: 0.96,
        taperRear: 0.08,
        bulge: 0.056,
        rockerTuck: 0.036,
      }),
      pal.paint
    );
    addBox(root, cache, 0.1, 0.05, 1.36, pal.trimBlack, s * 0.94, 0.23, 0.02);
  }
  addArchEyebrows(root, 'pony', pal.paint, 0.95, -1.42, 1.4, 0.35, 0.36, 0.028, 0.07, 0.06);

  // Rear deck + black decklid fascia + ducktail spoiler (detachable)
  addGeo(
    root,
    createTaperedBodyShell('pony_rear', [
      { z: 1.28, yBottom: 0.26, yBelt: 0.84, yRoof: 0.86, halfWBottom: 0.9, halfWBelt: 0.92, halfWRoof: 0.84, crown: 0.02 },
      { z: 2.34, yBottom: 0.32, yBelt: 0.78, yRoof: 0.81, halfWBottom: 0.86, halfWBelt: 0.9, halfWRoof: 0.84, crown: 0.02 },
    ]),
    pal.paint
  );
  addBox(root, cache, 1.72, 0.24, 0.08, pal.trimBlack, 0, 0.64, 2.33);
  const duck = addGeo(root, createSculptedSpoiler('pony_duck', 1.84, 0.24, 0.04, false).blade, pal.paint, 0, 0.91, 2.24, -0.32, 0, 0);
  tagDetachable(duck);

  // Fastback roofline & clear glass
  addGeo(
    root,
    createSculptedRoofCap('pony_roof', { widthFront: 1.38, widthRear: 1.34, length: 1.06, crossCrown: 0.05, longCrown: 0.035, rearDrop: -0.04, thickness: 0.046 }),
    pal.paint,
    0,
    1.32,
    0.12
  );
  addPillarPair(root, 'pony_a', pal.paint, 0.84, 0.85, -0.64, 0.68, 1.31, -0.34, 0.03);
  addPillarPair(root, 'pony_b', pal.trimBlack, 0.84, 0.86, 0.68, 0.68, 1.28, 0.62, 0.032);
  addPillarPair(root, 'pony_c', pal.paint, 0.82, 0.88, 1.32, 0.66, 1.26, 0.72, 0.045);
  addWindowPane(root, pivots, 'pony_ws', 'Window_Windshield', pal.glass, 1.5, 1.36, 0.62, 0.1, 0.64, 0, 1.08, -0.54);
  addWindowPane(root, pivots, 'pony_rear', 'Window_Rear', pal.glass, 1.44, 1.32, 0.76, 0.08, 0.9, 0, 1.09, 1.0, Math.PI);

  for (const s of [-1, 1] as const) {
    addHingedDoor(root, pivots, cache, pal, {
      keyPrefix: 'pony',
      side: s,
      xHinge: 0.95,
      zHinge: -0.64,
      length: 1.32,
      yBot: 0.24,
      yTopFront: 0.86,
      yTopRear: 0.88,
      bulge: 0.046,
      rockerTuck: 0.036,
      paintMat: pal.paint,
      cardMat: pal.interior,
      handleMat: pal.paint,
      mirrorScale: 0.9,
      mirrorY: 0.92,
      mirrorZ: 0.15,
      glassMat: pal.glass,
      windowCorners: { yTopFront: 1.28, yTopRear: 1.26, tumbleIn: 0.27, frontRakeZ: 0.34, rearOffsetZ: 0.06 },
    });
  }

  // Front trapezoidal grille, chin splitter, rear bumper & quad exhausts
  addGrille(root, 'pony_gu', 1.32, 0.24, 0.12, 3, pal.trimBlack, pal.trimBlack, pal.darkMetal, 0, 0.56, -2.31);
  addGrille(root, 'pony_gl', 1.52, 0.14, 0.12, 2, pal.trimBlack, pal.trimBlack, pal.darkMetal, 0, 0.34, -2.33);
  addBumper(root, 'pony_fb', 1.94, 0.14, 0.18, 0.16, pal.carbon, 0.22, -2.33, false);
  addBumper(root, 'pony_rb', 1.92, 0.2, 0.18, 0.14, pal.trimBlack, 0.28, 2.31, true);
  const exGeo = createExhaustTip('pony_ex', 0.045, 0.18);
  for (const ex of [-0.62, -0.48, 0.48, 0.62]) {
    addGeo(root, exGeo, pal.chrome, ex, 0.28, 2.24, 0, 0, 0, false);
  }

  // Iconic tri-bar taillights
  for (const [name, side] of [
    ['Taillight_L', -1],
    ['Taillight_R', 1],
  ] as const) {
    const tlGroup = new THREE.Group();
    tlGroup.name = name;
    tlGroup.position.set(side * 0.62, 0.64, 2.36);
    for (const bx of [-0.14, 0, 0.14]) {
      addBox(tlGroup, cache, 0.068, 0.2, 0.06, pal.taillightMat, bx, 0, 0, 0, 0, 0, false);
    }
    root.add(tlGroup);
    pivots.taillights.push(tlGroup);
  }

  buildRaceInterior(root, pivots, cache, pal, {
    keyPrefix: 'pony',
    floorY: 0.34,
    dashZ: -0.58,
    dashW: 1.48,
    dashY: 0.84,
    seatX: 0.38,
    seatZ: -0.02,
    rearZ: 1.24,
    swX: -0.38,
    swY: 0.94,
    swZ: -0.34,
    swRadius: 0.16,
    accentHex: 0x0ea5e9,
    rearBench: true,
    scale: 0.92,
  });

  addFourLatheWheels(root, pivots, cache, pal, {
    keyPrefix: 'pony',
    halfTrack: 0.9,
    frontZ: -1.42,
    rearZ: 1.4,
    frontR: 0.35,
    frontW: 0.27,
    rearR: 0.36,
    rearW: 0.3,
    rimHex: 0x2c3038,
    rimStyle: 'multispoke',
    rimRatio: 0.66,
    caliperHex: 0xe63946,
    archExtraR: 0.058,
  });
  addSweptLights(root, pivots, 'pony', true, pal.headlightMat, 0.68, 0.6, -2.28, 0.3, 0.1, 0.1, 0.12, pal.trimBlack);
}

// ---------------------------------------------------------------------------
// 5. JDM_TUNER: widebody fender flares, exposed intercooler, vented carbon
//    hood, tall GT wing, cannon exhaust, roll cage
// ---------------------------------------------------------------------------
function buildJdmTuner(root: THREE.Group, pivots: AssetPivots, cache: SharedAssetCache, paintHex: number): void {
  const pal = makePalette(cache, paintHex, 0.15, 0.96, 0.38);

  addBox(root, cache, 1.72, 0.08, 4.3, pal.carbon, 0, 0.2, 0.0);
  addGeo(
    root,
    createTaperedBodyShell('jdm_nose', [
      { z: -2.2, yBottom: 0.19, yBelt: 0.62, yRoof: 0.64, halfWBottom: 0.84, halfWBelt: 0.88, halfWRoof: 0.82, crown: 0.03 },
      { z: -0.62, yBottom: 0.2, yBelt: 0.78, yRoof: 0.8, halfWBottom: 0.88, halfWBelt: 0.9, halfWRoof: 0.82, crown: 0.02 },
    ]),
    pal.paint
  );
  // Detachable vented carbon hood
  const hood = new THREE.Group();
  hood.position.set(0, 0.8, -1.38);
  addGeo(
    hood,
    createSculptedHood('jdm_hood', { widthFront: 1.4, widthRear: 1.54, length: 1.44, frontDrop: -0.14, crown: 0.03, domeHeight: 0.02, longBow: 0.03 }),
    pal.carbon
  );
  addBox(hood, cache, 0.62, 0.03, 0.24, pal.trimBlack, 0, 0.02, -0.18, 0.12, 0, 0);
  tagDetachable(hood);
  root.add(hood);

  // Exposed silver front-mount intercooler inside open mouth
  addGrille(root, 'jdm_fm', 1.18, 0.3, 0.14, 0, pal.carbon, pal.trimBlack, pal.darkMetal, 0, 0.34, -2.18);
  addBox(root, cache, 0.96, 0.22, 0.1, pal.chrome, 0, 0.34, -2.19);
  for (let i = 0; i < 4; i++) {
    addBox(root, cache, 0.92, 0.015, 0.12, pal.darkMetal, 0, 0.27 + i * 0.048, -2.2, 0, 0, 0, false);
  }

  for (const s of [-1, 1] as const) {
    addGeo(
      root,
      createFenderFlank(`jdm_ff_${s}`, {
        zFront: -2.18,
        zRear: -0.62,
        yBotFront: 0.22,
        yBot: 0.2,
        yBotRear: 0.2,
        topProfile: [
          [-2.18, 0.62],
          [-1.32, 0.78],
          [-0.62, 0.8],
        ],
        wheelZ: -1.32,
        wheelY: 0.33,
        archR: 0.4,
        thickness: 0.16,
        side: s,
        outerX: 0.92,
        taperFront: 0.08,
        bulge: 0.044,
        rockerTuck: 0.03,
      }),
      pal.paint
    );
    addGeo(
      root,
      createFenderFlank(`jdm_rf_${s}`, {
        zFront: 0.62,
        zRear: 2.18,
        yBotFront: 0.2,
        yBot: 0.2,
        yBotRear: 0.28,
        topProfile: [
          [0.62, 0.82],
          [1.32, 0.86],
          [2.18, 0.78],
        ],
        wheelZ: 1.32,
        wheelY: 0.33,
        archR: 0.4,
        thickness: 0.16,
        side: s,
        outerX: 0.92,
        taperRear: 0.06,
        bulge: 0.048,
        rockerTuck: 0.03,
      }),
      pal.paint
    );
    // Aggressive carbon side skirts
    addBox(root, cache, 0.14, 0.055, 1.32, pal.carbon, s * 0.94, 0.19, 0.0);
  }
  // Widebody riveted bolted-on fender flares framing all 4 tires
  addArchEyebrows(root, 'jdm', pal.paint, 0.94, -1.32, 1.32, 0.33, 0.33, 0.062, 0.12, 0.055);

  addGeo(
    root,
    createTaperedBodyShell('jdm_rear', [
      { z: 1.24, yBottom: 0.22, yBelt: 0.78, yRoof: 0.8, halfWBottom: 0.86, halfWBelt: 0.88, halfWRoof: 0.8, crown: 0.02 },
      { z: 2.2, yBottom: 0.28, yBelt: 0.76, yRoof: 0.78, halfWBottom: 0.84, halfWBelt: 0.86, halfWRoof: 0.8, crown: 0.02 },
    ]),
    pal.paint
  );

  // Coupe greenhouse & roll-cage-framed cockpit
  addGeo(
    root,
    createSculptedRoofCap('jdm_roof', { widthFront: 1.34, widthRear: 1.3, length: 1.04, crossCrown: 0.048, longCrown: 0.032, rearDrop: -0.03, thickness: 0.045 }),
    pal.carbon,
    0,
    1.28,
    0.06
  );
  addPillarPair(root, 'jdm_a', pal.paint, 0.82, 0.8, -0.62, 0.66, 1.27, -0.34, 0.028);
  addPillarPair(root, 'jdm_b', pal.trimBlack, 0.82, 0.82, 0.62, 0.66, 1.25, 0.56, 0.03);
  addPillarPair(root, 'jdm_c', pal.paint, 0.8, 0.84, 1.26, 0.64, 1.24, 0.62, 0.04);
  addWindowPane(root, pivots, 'jdm_ws', 'Window_Windshield', pal.glass, 1.46, 1.34, 0.6, 0.1, 0.62, 0, 1.04, -0.52);
  addWindowPane(root, pivots, 'jdm_rear', 'Window_Rear', pal.glass, 1.4, 1.28, 0.72, 0.08, 0.84, 0, 1.05, 0.92, Math.PI);

  for (const s of [-1, 1] as const) {
    addHingedDoor(root, pivots, cache, pal, {
      keyPrefix: 'jdm',
      side: s,
      xHinge: 0.92,
      zHinge: -0.62,
      length: 1.24,
      yBot: 0.2,
      yTopFront: 0.8,
      yTopRear: 0.82,
      bulge: 0.044,
      rockerTuck: 0.03,
      paintMat: pal.paint,
      cardMat: pal.carbon,
      handleMat: pal.carbon,
      mirrorMat: pal.carbon,
      mirrorScale: 0.86,
      mirrorY: 0.86,
      mirrorZ: 0.14,
      glassMat: pal.glass,
      windowCorners: { yTopFront: 1.24, yTopRear: 1.22, tumbleIn: 0.25, frontRakeZ: 0.3, rearOffsetZ: 0.06 },
    });
  }

  // Tall GT carbon airfoil rear wing (detachable)
  const wing = new THREE.Group();
  wing.position.set(0, 1.35, 2.0);
  const wGeos = createSculptedSpoiler('jdm_wing', 1.96, 0.34, 0.045, true);
  addGeo(wing, wGeos.blade, pal.carbon, 0, 0, 0, 0.1, 0, 0);
  for (const s of [-1, 1]) {
    addGeo(wing, wGeos.endplate, pal.carbon, s * 0.98, -0.02, 0);
    addBox(wing, cache, 0.038, 0.56, 0.14, pal.darkMetal, s * 0.5, -0.3, -0.06, -0.1, 0, 0);
  }
  tagDetachable(wing);
  root.add(wing);

  // Carbon front splitter, rear diffuser & oversized angled titanium cannon exhaust
  addBumper(root, 'jdm_fb', 1.96, 0.12, 0.2, 0.16, pal.carbon, 0.18, -2.2, false);
  addBumper(root, 'jdm_rb', 1.88, 0.22, 0.18, 0.14, pal.carbon, 0.25, 2.18, true);
  addGeo(root, createExhaustTip('jdm_cannon', 0.082, 0.34), pal.chrome, 0.58, 0.26, 2.04, -0.08, 0.22, 0, false);

  buildRaceInterior(root, pivots, cache, pal, {
    keyPrefix: 'jdm',
    floorY: 0.3,
    dashZ: -0.56,
    dashW: 1.44,
    dashY: 0.78,
    seatX: 0.36,
    seatZ: -0.04,
    rearZ: 1.18,
    swX: -0.36,
    swY: 0.9,
    swZ: -0.34,
    swRadius: 0.15,
    accentHex: 0xf59e0b,
    rollCage: true,
    scale: 0.9,
  });

  addFourLatheWheels(root, pivots, cache, pal, {
    keyPrefix: 'jdm',
    halfTrack: 0.94,
    frontZ: -1.32,
    rearZ: 1.32,
    frontR: 0.33,
    frontW: 0.28,
    rearR: 0.33,
    rearW: 0.28,
    rimHex: 0xd4af37,
    rimStyle: 'mesh',
    rimRatio: 0.65,
    caliperHex: 0xe63946,
    archExtraR: 0.052,
  });
  addSweptLights(root, pivots, 'jdm', true, pal.headlightMat, 0.66, 0.56, -2.14, 0.32, 0.11, 0.1, 0.14, pal.carbon);
  addSweptLights(root, pivots, 'jdm', false, pal.taillightMat, 0.6, 0.62, 2.2, 0.44, 0.13, 0.08, 0.08, pal.trimBlack);
}

// ---------------------------------------------------------------------------
// 6. LUXURY_SEDAN: sculpted 5.0m executive 3-box sedan, slatted chrome grille,
//    tan leather & wood cabin, rear quarter windows
// ---------------------------------------------------------------------------
function buildLuxurySedan(root: THREE.Group, pivots: AssetPivots, cache: SharedAssetCache, paintHex: number): void {
  const pal = makePalette(cache, paintHex, 0.15, 0.95, 0.4);
  const woodTrim = cache.getPaint(0x5e3418, 0.24, 0.85);

  addBox(root, cache, 1.76, 0.1, 4.86, pal.darkMetal, 0, 0.28, 0.0);
  addGeo(
    root,
    createTaperedBodyShell('sed_nose', [
      { z: -2.52, yBottom: 0.28, yBelt: 0.74, yRoof: 0.78, halfWBottom: 0.86, halfWBelt: 0.9, halfWRoof: 0.84, crown: 0.03 },
      { z: -0.92, yBottom: 0.26, yBelt: 0.88, yRoof: 0.9, halfWBottom: 0.92, halfWBelt: 0.94, halfWRoof: 0.86, crown: 0.02 },
    ]),
    pal.paint
  );
  const hood = addGeo(
    root,
    createSculptedHood('sed_hood', { widthFront: 1.48, widthRear: 1.62, length: 1.54, frontDrop: -0.1, crown: 0.04, longBow: 0.03 }),
    pal.paint,
    0,
    0.88,
    -1.66
  );
  tagDetachable(hood);

  // Front & rear fenders + fixed sculpted rear door panels spanning 0.12..0.88
  for (const s of [-1, 1] as const) {
    addGeo(
      root,
      createFenderFlank(`sed_ff_${s}`, {
        zFront: -2.5,
        zRear: -0.92,
        yBotFront: 0.3,
        yBot: 0.26,
        yBotRear: 0.26,
        topProfile: [
          [-2.5, 0.76],
          [-1.56, 0.89],
          [-0.92, 0.9],
        ],
        wheelZ: -1.56,
        wheelY: 0.36,
        archR: 0.43,
        thickness: 0.15,
        side: s,
        outerX: 0.95,
        taperFront: 0.09,
        bulge: 0.04,
        rockerTuck: 0.035,
      }),
      pal.paint
    );
    addGeo(
      root,
      createFenderFlank(`sed_rf_${s}`, {
        zFront: 0.12,
        zRear: 2.5,
        yBotFront: 0.26,
        yBot: 0.26,
        yBotRear: 0.34,
        topProfile: [
          [0.12, 0.9],
          [0.88, 0.91],
          [1.52, 0.92],
          [2.5, 0.85],
        ],
        wheelZ: 1.52,
        wheelY: 0.36,
        archR: 0.43,
        thickness: 0.15,
        side: s,
        outerX: 0.95,
        taperRear: 0.09,
        bulge: 0.04,
        rockerTuck: 0.035,
      }),
      pal.paint
    );
    // Chrome rocker molding, beltline trim & rear door handle
    addBox(root, cache, 0.03, 0.045, 2.58, pal.chrome, s * 0.94, 0.32, 0.0, 0, 0, 0, false);
    addBox(root, cache, 0.03, 0.03, 2.02, pal.chrome, s * 0.93, 0.91, 0.12, 0, 0, 0, false);
    addBox(root, cache, 0.024, 0.036, 0.15, pal.chrome, s * 0.98, 0.8, 0.72, 0, 0, 0, false);
    // Fixed rear passenger window (Window_RL / Window_RR)
    addSideGlass(
      root,
      pivots,
      `sed_rw_${s}`,
      s < 0 ? 'Window_RL' : 'Window_RR',
      pal.glass,
      { fb: [s * 0.92, 0.92, 0.16], rb: [s * 0.9, 0.92, 1.06], ft: [s * 0.74, 1.38, 0.16], rt: [s * 0.72, 1.34, 0.88] },
      s
    );
  }
  addArchEyebrows(root, 'sed', pal.paint, 0.95, -1.56, 1.52, 0.36, 0.36, 0.026, 0.06, 0.06);

  addGeo(
    root,
    createTaperedBodyShell('sed_trunk', [
      { z: 1.54, yBottom: 0.28, yBelt: 0.86, yRoof: 0.89, halfWBottom: 0.9, halfWBelt: 0.92, halfWRoof: 0.86, crown: 0.03 },
      { z: 2.52, yBottom: 0.34, yBelt: 0.82, yRoof: 0.85, halfWBottom: 0.84, halfWBelt: 0.87, halfWRoof: 0.82, crown: 0.02 },
    ]),
    pal.paint
  );
  addBox(root, cache, 1.48, 0.038, 0.06, pal.chrome, 0, 0.72, 2.53, 0, 0, 0, false);

  // Roof cap, pillars, curved windshield & rear glass
  addGeo(
    root,
    createSculptedRoofCap('sed_roof', { widthFront: 1.46, widthRear: 1.44, length: 1.52, crossCrown: 0.05, longCrown: 0.03, thickness: 0.048 }),
    pal.paint,
    0,
    1.42,
    0.16
  );
  addPillarPair(root, 'sed_a', pal.paint, 0.9, 0.9, -0.92, 0.73, 1.41, -0.58, 0.032);
  addPillarPair(root, 'sed_b', pal.trimBlack, 0.9, 0.91, 0.12, 0.74, 1.4, 0.12, 0.036);
  addPillarPair(root, 'sed_c', pal.paint, 0.88, 0.91, 1.24, 0.72, 1.38, 0.9, 0.044);
  addWindowPane(root, pivots, 'sed_ws', 'Window_Windshield', pal.glass, 1.66, 1.46, 0.62, 0.1, 0.56, 0, 1.16, -0.78);
  addWindowPane(root, pivots, 'sed_rear', 'Window_Rear', pal.glass, 1.58, 1.44, 0.62, 0.09, 0.56, 0, 1.16, 1.12, Math.PI);

  for (const s of [-1, 1] as const) {
    addHingedDoor(root, pivots, cache, pal, {
      keyPrefix: 'sed',
      side: s,
      xHinge: 0.95,
      zHinge: -0.92,
      length: 1.04,
      yBot: 0.26,
      yTopFront: 0.9,
      yTopRear: 0.9,
      bulge: 0.04,
      rockerTuck: 0.035,
      paintMat: pal.paint,
      cardMat: cache.getFabric(0x3a2a1e, 0.78),
      handleMat: pal.chrome,
      mirrorScale: 0.92,
      mirrorY: 0.96,
      mirrorZ: 0.16,
      glassMat: pal.glass,
      windowCorners: { yTopFront: 1.38, yTopRear: 1.38, tumbleIn: 0.21, frontRakeZ: 0.34, rearOffsetZ: 0.03 },
      frameTrimMat: pal.chrome,
    });
  }

  addGrille(root, 'sed_grille', 0.92, 0.38, 0.14, 5, pal.chrome, pal.trimBlack, pal.chrome, 0, 0.58, -2.51);
  addBumper(root, 'sed_fb', 1.92, 0.2, 0.18, 0.18, pal.paint, 0.36, -2.51, false);
  addBumper(root, 'sed_rb', 1.92, 0.2, 0.18, 0.16, pal.paint, 0.38, 2.51, true);
  const exGeo = createExhaustTip('sed_ex', 0.044, 0.16);
  for (const ex of [-0.58, 0.58]) {
    addGeo(root, exGeo, pal.chrome, ex, 0.32, 2.44, 0, 0, 0, false);
  }

  buildLuxuryInterior(root, pivots, cache, pal, {
    keyPrefix: 'sed',
    floorY: 0.36,
    dashZ: -0.82,
    dashW: 1.58,
    dashY: 0.92,
    seatX: 0.41,
    seatZ: -0.1,
    rearZ: 1.24,
    swX: -0.4,
    swY: 1.0,
    swZ: -0.54,
    leatherHex: 0x9e6f44,
    trimMat: woodTrim,
  });

  addFourLatheWheels(root, pivots, cache, pal, {
    keyPrefix: 'sed',
    halfTrack: 0.89,
    frontZ: -1.56,
    rearZ: 1.52,
    frontR: 0.36,
    frontW: 0.25,
    rearR: 0.36,
    rearW: 0.25,
    rimHex: 0xdce0e8,
    rimStyle: 'multispoke',
    rimRatio: 0.66,
    caliperHex: 0x3b4048,
    archExtraR: 0.058,
  });
  addSweptLights(root, pivots, 'sed', true, pal.headlightMat, 0.69, 0.66, -2.47, 0.36, 0.12, 0.12, 0.14, pal.chrome);
  addSweptLights(root, pivots, 'sed', false, pal.taillightMat, 0.65, 0.72, 2.5, 0.46, 0.13, 0.08, 0.1, pal.trimBlack);
}

// ---------------------------------------------------------------------------
// 7. HATCHBACK: compact 5-door hot hatch, steeply raked rear hatch, roof spoiler
// ---------------------------------------------------------------------------
function buildHatchback(root: THREE.Group, pivots: AssetPivots, cache: SharedAssetCache, paintHex: number): void {
  const pal = makePalette(cache, paintHex, 0.18, 0.92, 0.38);

  addBox(root, cache, 1.66, 0.1, 3.86, pal.darkMetal, 0, 0.26, 0.0);
  addGeo(
    root,
    createTaperedBodyShell('hat_nose', [
      { z: -2.02, yBottom: 0.26, yBelt: 0.68, yRoof: 0.72, halfWBottom: 0.8, halfWBelt: 0.85, halfWRoof: 0.78, crown: 0.03 },
      { z: -0.7, yBottom: 0.26, yBelt: 0.84, yRoof: 0.86, halfWBottom: 0.87, halfWBelt: 0.89, halfWRoof: 0.82, crown: 0.02 },
    ]),
    pal.paint
  );
  const hood = addGeo(
    root,
    createSculptedHood('hat_hood', { widthFront: 1.38, widthRear: 1.54, length: 1.24, frontDrop: -0.14, crown: 0.04, longBow: 0.03 }),
    pal.paint,
    0,
    0.85,
    -1.32
  );
  tagDetachable(hood);

  for (const s of [-1, 1] as const) {
    addGeo(
      root,
      createFenderFlank(`hat_ff_${s}`, {
        zFront: -2.0,
        zRear: -0.7,
        yBotFront: 0.28,
        yBot: 0.26,
        yBotRear: 0.26,
        topProfile: [
          [-2.0, 0.7],
          [-1.26, 0.84],
          [-0.7, 0.86],
        ],
        wheelZ: -1.26,
        wheelY: 0.33,
        archR: 0.4,
        thickness: 0.14,
        side: s,
        outerX: 0.9,
        taperFront: 0.08,
        bulge: 0.038,
        rockerTuck: 0.03,
      }),
      pal.paint
    );
    addGeo(
      root,
      createFenderFlank(`hat_rf_${s}`, {
        zFront: 0.26,
        zRear: 2.0,
        yBotFront: 0.26,
        yBot: 0.26,
        yBotRear: 0.32,
        topProfile: [
          [0.26, 0.88],
          [1.24, 0.9],
          [2.0, 0.84],
        ],
        wheelZ: 1.24,
        wheelY: 0.33,
        archR: 0.4,
        thickness: 0.14,
        side: s,
        outerX: 0.9,
        taperRear: 0.06,
        bulge: 0.038,
        rockerTuck: 0.03,
      }),
      pal.paint
    );
    addBox(root, cache, 0.024, 0.036, 0.14, pal.trimBlack, s * 0.93, 0.78, 0.82, 0, 0, 0, false);
    addSideGlass(
      root,
      pivots,
      `hat_rw_${s}`,
      s < 0 ? 'Window_RL' : 'Window_RR',
      pal.glass,
      { fb: [s * 0.87, 0.9, 0.3], rb: [s * 0.84, 0.9, 1.56], ft: [s * 0.72, 1.38, 0.3], rt: [s * 0.69, 1.36, 1.38] },
      s
    );
  }
  addArchEyebrows(root, 'hat', pal.paint, 0.9, -1.26, 1.24, 0.33, 0.33, 0.024, 0.06, 0.055);

  addGeo(
    root,
    createTaperedBodyShell('hat_rear', [
      { z: 1.38, yBottom: 0.28, yBelt: 0.84, yRoof: 0.86, halfWBottom: 0.84, halfWBelt: 0.86, halfWRoof: 0.82, crown: 0.02 },
      { z: 2.02, yBottom: 0.32, yBelt: 0.8, yRoof: 0.82, halfWBottom: 0.8, halfWBelt: 0.82, halfWRoof: 0.78, crown: 0.02 },
    ]),
    pal.paint
  );
  addGeo(
    root,
    createSculptedRoofCap('hat_roof', { widthFront: 1.42, widthRear: 1.38, length: 1.84, crossCrown: 0.05, longCrown: 0.03, thickness: 0.045 }),
    pal.paint,
    0,
    1.42,
    0.46
  );
  addPillarPair(root, 'hat_a', pal.paint, 0.86, 0.86, -0.7, 0.71, 1.4, -0.44, 0.03);
  addPillarPair(root, 'hat_b', pal.trimBlack, 0.86, 0.88, 0.26, 0.72, 1.39, 0.26, 0.032);
  addPillarPair(root, 'hat_c', pal.paint, 0.84, 0.86, 1.82, 0.69, 1.39, 1.36, 0.042);
  addWindowPane(root, pivots, 'hat_ws', 'Window_Windshield', pal.glass, 1.56, 1.42, 0.6, 0.09, 0.46, 0, 1.13, -0.58);
  addWindowPane(root, pivots, 'hat_rear', 'Window_Rear', pal.glass, 1.46, 1.34, 0.62, 0.08, 0.48, 0, 1.14, 1.68, Math.PI);

  // Sporty roof-edge hatch spoiler (detachable)
  const sp = addGeo(root, createSculptedSpoiler('hat_sp', 1.48, 0.28, 0.03, true).blade, pal.trimBlack, 0, 1.44, 1.56, 0.14, 0, 0);
  tagDetachable(sp);

  for (const s of [-1, 1] as const) {
    addHingedDoor(root, pivots, cache, pal, {
      keyPrefix: 'hat',
      side: s,
      xHinge: 0.9,
      zHinge: -0.7,
      length: 0.96,
      yBot: 0.26,
      yTopFront: 0.86,
      yTopRear: 0.88,
      bulge: 0.038,
      rockerTuck: 0.03,
      paintMat: pal.paint,
      cardMat: pal.interior,
      handleMat: pal.paint,
      mirrorScale: 0.86,
      mirrorY: 0.92,
      mirrorZ: 0.14,
      glassMat: pal.glass,
      windowCorners: { yTopFront: 1.37, yTopRear: 1.37, tumbleIn: 0.18, frontRakeZ: 0.26, rearOffsetZ: 0.03 },
    });
  }

  addGrille(root, 'hat_grille', 1.28, 0.22, 0.12, 2, pal.trimBlack, pal.trimBlack, pal.darkMetal, 0, 0.42, -2.01);
  addBumper(root, 'hat_fb', 1.82, 0.16, 0.16, 0.16, pal.paint, 0.32, -2.01, false);
  addBumper(root, 'hat_rb', 1.8, 0.2, 0.18, 0.14, pal.trimBlack, 0.31, 2.0, true);
  const exGeo = createExhaustTip('hat_ex', 0.044, 0.16);
  for (const ex of [-0.46, 0.46]) {
    addGeo(root, exGeo, pal.chrome, ex, 0.26, 1.96, 0, 0, 0, false);
  }

  buildLuxuryInterior(root, pivots, cache, pal, {
    keyPrefix: 'hat',
    floorY: 0.34,
    dashZ: -0.66,
    dashW: 1.48,
    dashY: 0.88,
    seatX: 0.38,
    seatZ: -0.02,
    rearZ: 1.15,
    swX: -0.38,
    swY: 0.96,
    swZ: -0.4,
    leatherHex: 0x383c46,
    trimMat: cache.getPaint(0xd02030, 0.26, 0.7),
    scale: 0.92,
  });

  addFourLatheWheels(root, pivots, cache, pal, {
    keyPrefix: 'hat',
    halfTrack: 0.85,
    frontZ: -1.26,
    rearZ: 1.24,
    frontR: 0.33,
    frontW: 0.23,
    rearR: 0.33,
    rearW: 0.23,
    rimHex: 0x363c46,
    rimStyle: '5spoke',
    rimRatio: 0.66,
    caliperHex: 0xe63946,
    archExtraR: 0.052,
  });
  addSweptLights(root, pivots, 'hat', true, pal.headlightMat, 0.65, 0.62, -1.97, 0.3, 0.13, 0.1, 0.12, pal.trimBlack);
  addSweptLights(root, pivots, 'hat', false, pal.taillightMat, 0.64, 0.74, 1.99, 0.34, 0.16, 0.08, 0.08, pal.trimBlack);
}

// ---------------------------------------------------------------------------
// 8. SF_TAXI: sculpted SF yellow cab sedan with checkered stripe,
//    illuminated TAXI roof pod, driver partition & digital fare meter
// ---------------------------------------------------------------------------
function buildSfTaxi(root: THREE.Group, pivots: AssetPivots, cache: SharedAssetCache, paintHex: number): void {
  const pal = makePalette(cache, paintHex, 0.22, 0.84, 0.38);
  const whiteMat = cache.getPaint(0xf5f5f5, 0.28, 0.6);
  const blackMat = cache.getPaint(0x14161a, 0.34, 0.5);

  addBox(root, cache, 1.72, 0.1, 4.66, pal.darkMetal, 0, 0.28, 0.0);
  addGeo(
    root,
    createTaperedBodyShell('tax_nose', [
      { z: -2.4, yBottom: 0.28, yBelt: 0.74, yRoof: 0.78, halfWBottom: 0.86, halfWBelt: 0.9, halfWRoof: 0.84, crown: 0.03 },
      { z: -0.82, yBottom: 0.26, yBelt: 0.88, yRoof: 0.9, halfWBottom: 0.92, halfWBelt: 0.93, halfWRoof: 0.85, crown: 0.02 },
    ]),
    pal.paint
  );
  const hood = addGeo(
    root,
    createSculptedHood('tax_hood', { widthFront: 1.48, widthRear: 1.6, length: 1.48, frontDrop: -0.1, crown: 0.035, longBow: 0.025 }),
    pal.paint,
    0,
    0.88,
    -1.56
  );
  tagDetachable(hood);

  for (const s of [-1, 1] as const) {
    addGeo(
      root,
      createFenderFlank(`tax_ff_${s}`, {
        zFront: -2.38,
        zRear: -0.82,
        yBotFront: 0.3,
        yBot: 0.26,
        yBotRear: 0.26,
        topProfile: [
          [-2.38, 0.76],
          [-1.46, 0.88],
          [-0.82, 0.9],
        ],
        wheelZ: -1.46,
        wheelY: 0.34,
        archR: 0.41,
        thickness: 0.15,
        side: s,
        outerX: 0.94,
        taperFront: 0.06,
        bulge: 0.038,
        rockerTuck: 0.035,
      }),
      pal.paint
    );
    addGeo(
      root,
      createFenderFlank(`tax_rf_${s}`, {
        zFront: 0.16,
        zRear: 2.38,
        yBotFront: 0.26,
        yBot: 0.26,
        yBotRear: 0.34,
        topProfile: [
          [0.16, 0.9],
          [1.42, 0.91],
          [2.38, 0.84],
        ],
        wheelZ: 1.42,
        wheelY: 0.34,
        archR: 0.41,
        thickness: 0.15,
        side: s,
        outerX: 0.94,
        taperRear: 0.07,
        bulge: 0.038,
        rockerTuck: 0.035,
      }),
      pal.paint
    );
    // Checkered SF taxi stripe along fenders
    for (let i = 0; i < 6; i++) {
      addBox(root, cache, 0.018, 0.085, 0.24, i % 2 === 0 ? blackMat : whiteMat, s * 0.97, 0.68, 0.28 + i * 0.25, 0, 0, 0, false);
    }
    addBox(root, cache, 0.024, 0.036, 0.14, pal.trimBlack, s * 0.97, 0.78, 0.78, 0, 0, 0, false);
    addSideGlass(
      root,
      pivots,
      `tax_rw_${s}`,
      s < 0 ? 'Window_RL' : 'Window_RR',
      pal.glass,
      { fb: [s * 0.91, 0.92, 0.2], rb: [s * 0.89, 0.92, 1.04], ft: [s * 0.74, 1.38, 0.2], rt: [s * 0.72, 1.36, 0.86] },
      s
    );
  }
  addArchEyebrows(root, 'tax', pal.paint, 0.94, -1.46, 1.42, 0.34, 0.34, 0.025, 0.06, 0.055);

  addGeo(
    root,
    createTaperedBodyShell('tax_trunk', [
      { z: 1.44, yBottom: 0.28, yBelt: 0.86, yRoof: 0.89, halfWBottom: 0.88, halfWBelt: 0.9, halfWRoof: 0.84, crown: 0.02 },
      { z: 2.38, yBottom: 0.34, yBelt: 0.82, yRoof: 0.84, halfWBottom: 0.84, halfWBelt: 0.86, halfWRoof: 0.8, crown: 0.02 },
    ]),
    pal.paint
  );

  addGeo(
    root,
    createSculptedRoofCap('tax_roof', { widthFront: 1.46, widthRear: 1.44, length: 1.44, crossCrown: 0.05, longCrown: 0.03, thickness: 0.048 }),
    pal.paint,
    0,
    1.44,
    0.1
  );
  addPillarPair(root, 'tax_a', pal.paint, 0.88, 0.9, -0.82, 0.73, 1.42, -0.52, 0.032);
  addPillarPair(root, 'tax_b', pal.trimBlack, 0.88, 0.91, 0.16, 0.74, 1.41, 0.16, 0.034);
  addPillarPair(root, 'tax_c', pal.paint, 0.86, 0.91, 1.18, 0.72, 1.4, 0.86, 0.042);
  addWindowPane(root, pivots, 'tax_ws', 'Window_Windshield', pal.glass, 1.64, 1.46, 0.6, 0.09, 0.5, 0, 1.16, -0.7);
  addWindowPane(root, pivots, 'tax_rear', 'Window_Rear', pal.glass, 1.56, 1.42, 0.6, 0.08, 0.5, 0, 1.16, 1.06, Math.PI);

  for (const s of [-1, 1] as const) {
    const door = addHingedDoor(root, pivots, cache, pal, {
      keyPrefix: 'tax',
      side: s,
      xHinge: 0.94,
      zHinge: -0.82,
      length: 0.98,
      yBot: 0.26,
      yTopFront: 0.9,
      yTopRear: 0.9,
      bulge: 0.038,
      rockerTuck: 0.035,
      paintMat: pal.paint,
      cardMat: pal.interior,
      handleMat: pal.trimBlack,
      mirrorMat: pal.trimBlack,
      mirrorScale: 0.88,
      mirrorY: 0.96,
      mirrorZ: 0.14,
      glassMat: pal.glass,
      windowCorners: { yTopFront: 1.39, yTopRear: 1.39, tumbleIn: 0.21, frontRakeZ: 0.3, rearOffsetZ: 0.03 },
    });
    // Checkered squares on the door itself so they swing open cleanly with the door!
    for (let i = 0; i < 4; i++) {
      addBox(door, cache, 0.018, 0.085, 0.22, i % 2 === 0 ? blackMat : whiteMat, s * 0.038, 0.68, 0.14 + i * 0.23, 0, 0, 0, false);
    }
  }

  // Illuminated rooftop TAXI sign pod
  const taxiGlow = cache.getEmissive(0xffe878, 1.9);
  addRounded(root, 'tax_pod_b', 0.72, 0.06, 0.26, 0.02, pal.trimBlack, 0, 1.52, -0.02, 0, 0, 0, false);
  addRounded(root, 'tax_pod_l', 0.64, 0.16, 0.22, 0.03, taxiGlow, 0, 1.61, -0.02, 0, 0, 0, false);
  addBox(root, cache, 0.44, 0.07, 0.23, blackMat, 0, 1.61, -0.02, 0, 0, 0, false);

  addGrille(root, 'tax_grille', 1.0, 0.28, 0.12, 4, pal.chrome, pal.trimBlack, pal.darkMetal, 0, 0.6, -2.39);
  addBumper(root, 'tax_fb', 1.9, 0.18, 0.18, 0.16, pal.trimBlack, 0.36, -2.4, false);
  addBumper(root, 'tax_rb', 1.9, 0.18, 0.18, 0.15, pal.trimBlack, 0.38, 2.38, true);

  buildTaxiInterior(root, pivots, cache, pal, 0.36, -0.76, 1.24);

  addFourLatheWheels(root, pivots, cache, pal, {
    keyPrefix: 'tax',
    halfTrack: 0.88,
    frontZ: -1.46,
    rearZ: 1.42,
    frontR: 0.34,
    frontW: 0.24,
    rearR: 0.34,
    rearW: 0.24,
    rimHex: 0x9aa2ad,
    rimStyle: 'steelie',
    rimRatio: 0.58,
    caliperHex: 0x3b4048,
    archExtraR: 0.055,
  });
  addSweptLights(root, pivots, 'tax', true, pal.headlightMat, 0.68, 0.62, -2.37, 0.3, 0.15, 0.1, 0.1, pal.trimBlack);
  addBoxTaillights(root, pivots, cache, pal, 0.68, 0.66, 2.38, 0.34, 0.16, 0.08);
}

// ---------------------------------------------------------------------------
// 9. LUXURY_SUV: tall sculpted full-size 2-box SUV, wide chrome grille,
//    aluminum roof rails, running boards, 3-row ivory leather interior
// ---------------------------------------------------------------------------
function buildLuxurySuv(root: THREE.Group, pivots: AssetPivots, cache: SharedAssetCache, paintHex: number): void {
  const pal = makePalette(cache, paintHex, 0.15, 0.96, 0.4);

  addBox(root, cache, 1.84, 0.14, 4.78, pal.darkMetal, 0, 0.38, 0.0);
  addGeo(
    root,
    createTaperedBodyShell('suv_nose', [
      { z: -2.46, yBottom: 0.38, yBelt: 1.06, yRoof: 1.1, halfWBottom: 0.94, halfWBelt: 0.98, halfWRoof: 0.92, crown: 0.03 },
      { z: -0.86, yBottom: 0.36, yBelt: 1.16, yRoof: 1.18, halfWBottom: 0.98, halfWBelt: 1.0, halfWRoof: 0.94, crown: 0.02 },
    ]),
    pal.paint
  );
  const hood = addGeo(
    root,
    createSculptedHood('suv_hood', { widthFront: 1.66, widthRear: 1.8, length: 1.54, frontDrop: -0.07, crown: 0.045, domeHeight: 0.025, longBow: 0.02 }),
    pal.paint,
    0,
    1.17,
    -1.66
  );
  tagDetachable(hood);

  for (const s of [-1, 1] as const) {
    addGeo(
      root,
      createFenderFlank(`suv_ff_${s}`, {
        zFront: -2.44,
        zRear: -0.86,
        yBotFront: 0.4,
        yBot: 0.36,
        yBotRear: 0.36,
        topProfile: [
          [-2.44, 1.08],
          [-1.52, 1.18],
          [-0.86, 1.18],
        ],
        wheelZ: -1.52,
        wheelY: 0.44,
        archR: 0.51,
        thickness: 0.17,
        side: s,
        outerX: 1.02,
        taperFront: 0.07,
        bulge: 0.04,
        rockerTuck: 0.04,
      }),
      pal.paint
    );
    addGeo(
      root,
      createFenderFlank(`suv_rf_${s}`, {
        zFront: 0.12,
        zRear: 2.44,
        yBotFront: 0.36,
        yBot: 0.36,
        yBotRear: 0.42,
        topProfile: [
          [0.12, 1.18],
          [1.52, 1.2],
          [2.44, 1.16],
        ],
        wheelZ: 1.52,
        wheelY: 0.44,
        archR: 0.51,
        thickness: 0.17,
        side: s,
        outerX: 1.02,
        taperRear: 0.05,
        bulge: 0.04,
        rockerTuck: 0.04,
      }),
      pal.paint
    );
    // Side running boards & aluminum roof rails
    addRounded(root, `suv_rb_${s}`, 0.16, 0.065, 2.38, 0.02, pal.trimBlack, s * 1.04, 0.34, 0.06);
    addTube(root, `suv_rail_${s}`, [[s * 0.78, 1.88, -0.58], [s * 0.78, 1.93, -0.46], [s * 0.78, 1.93, 1.92], [s * 0.78, 1.88, 2.04]], 0.026, pal.chrome, 10, 6);
    addBox(root, cache, 0.024, 0.04, 0.16, pal.chrome, s * 1.05, 1.06, 0.88, 0, 0, 0, false);
    addSideGlass(
      root,
      pivots,
      `suv_rw_${s}`,
      s < 0 ? 'Window_RL' : 'Window_RR',
      pal.glass,
      { fb: [s * 0.99, 1.2, 0.16], rb: [s * 0.97, 1.2, 2.24], ft: [s * 0.86, 1.82, 0.16], rt: [s * 0.84, 1.8, 2.12] },
      s
    );
  }
  addArchEyebrows(root, 'suv', pal.paint, 1.02, -1.52, 1.52, 0.44, 0.44, 0.036, 0.08, 0.065);

  addGeo(
    root,
    createTaperedBodyShell('suv_rear', [
      { z: 1.94, yBottom: 0.4, yBelt: 1.12, yRoof: 1.16, halfWBottom: 0.94, halfWBelt: 0.98, halfWRoof: 0.94, crown: 0.02 },
      { z: 2.46, yBottom: 0.42, yBelt: 1.12, yRoof: 1.16, halfWBottom: 0.92, halfWBelt: 0.96, halfWRoof: 0.92, crown: 0.02 },
    ]),
    pal.paint
  );
  addGeo(
    root,
    createSculptedRoofCap('suv_roof', { widthFront: 1.72, widthRear: 1.68, length: 2.94, crossCrown: 0.048, longCrown: 0.028, thickness: 0.06 }),
    pal.paint,
    0,
    1.86,
    0.76
  );
  addPillarPair(root, 'suv_a', pal.paint, 0.96, 1.18, -0.86, 0.85, 1.84, -0.62, 0.038);
  addPillarPair(root, 'suv_b', pal.trimBlack, 0.96, 1.18, 0.12, 0.86, 1.83, 0.12, 0.04);
  addPillarPair(root, 'suv_c', pal.trimBlack, 0.95, 1.19, 1.16, 0.85, 1.82, 1.16, 0.038);
  addPillarPair(root, 'suv_d', pal.paint, 0.94, 1.18, 2.38, 0.84, 1.82, 2.18, 0.048);
  addWindowPane(root, pivots, 'suv_ws', 'Window_Windshield', pal.glass, 1.8, 1.68, 0.72, 0.1, 0.36, 0, 1.5, -0.78);
  addWindowPane(root, pivots, 'suv_rear', 'Window_Rear', pal.glass, 1.72, 1.64, 0.68, 0.07, 0.24, 0, 1.5, 2.3, Math.PI);

  for (const s of [-1, 1] as const) {
    addHingedDoor(root, pivots, cache, pal, {
      keyPrefix: 'suv',
      side: s,
      xHinge: 1.02,
      zHinge: -0.86,
      length: 0.98,
      yBot: 0.36,
      yTopFront: 1.18,
      yTopRear: 1.18,
      bulge: 0.04,
      rockerTuck: 0.04,
      paintMat: pal.paint,
      cardMat: cache.getFabric(0x3a322a, 0.78),
      handleMat: pal.chrome,
      mirrorScale: 1.08,
      mirrorY: 1.24,
      mirrorZ: 0.14,
      glassMat: pal.glass,
      windowCorners: { yTopFront: 1.82, yTopRear: 1.82, tumbleIn: 0.16, frontRakeZ: 0.24, rearOffsetZ: 0.03 },
      frameTrimMat: pal.chrome,
    });
  }

  addGrille(root, 'suv_grille', 1.24, 0.48, 0.14, 5, pal.chrome, pal.trimBlack, pal.chrome, 0, 0.82, -2.45);
  addBumper(root, 'suv_fb', 2.04, 0.22, 0.2, 0.18, pal.paint, 0.48, -2.46, false);
  addBumper(root, 'suv_rb', 2.04, 0.22, 0.2, 0.16, pal.paint, 0.48, 2.45, true);

  buildLuxuryInterior(root, pivots, cache, pal, {
    keyPrefix: 'suv',
    floorY: 0.46,
    dashZ: -0.78,
    dashW: 1.76,
    dashY: 1.2,
    seatX: 0.46,
    seatZ: -0.1,
    rearZ: 2.04,
    swX: -0.46,
    swY: 1.32,
    swZ: -0.58,
    swRadius: 0.18,
    leatherHex: 0xd8cbb8,
    trimMat: pal.chrome,
    thirdRowZ: 1.62,
    scale: 1.02,
  });

  addFourLatheWheels(root, pivots, cache, pal, {
    keyPrefix: 'suv',
    halfTrack: 0.96,
    frontZ: -1.52,
    rearZ: 1.52,
    frontR: 0.44,
    frontW: 0.3,
    rearR: 0.44,
    rearW: 0.3,
    rimHex: 0xdce2ea,
    rimStyle: 'multispoke',
    rimRatio: 0.65,
    caliperHex: 0x3b4048,
    archExtraR: 0.065,
  });
  addSweptLights(root, pivots, 'suv', true, pal.headlightMat, 0.78, 0.88, -2.42, 0.34, 0.16, 0.12, 0.14, pal.chrome);
  addBoxTaillights(root, pivots, cache, pal, 0.86, 0.98, 2.46, 0.2, 0.48, 0.08);
}

// ---------------------------------------------------------------------------
// 10. OFFROAD_PICKUP: lifted 4x4 crew cab, winch bumper, flared arches,
//     open recessed cargo bed, tubular roll bar + 4 floodlights, knobby tires
// ---------------------------------------------------------------------------
function buildOffroadPickup(root: THREE.Group, pivots: AssetPivots, cache: SharedAssetCache, paintHex: number): void {
  const pal = makePalette(cache, paintHex, 0.32, 0.58, 0.38);

  // Lifted ladder frame & steel front skid plate
  addBox(root, cache, 1.36, 0.18, 4.92, pal.darkMetal, 0, 0.56, 0.0);
  addBox(root, cache, 1.12, 0.09, 0.58, pal.chrome, 0, 0.52, -2.38, 0.42, 0, 0);

  addGeo(
    root,
    createTaperedBodyShell('pku_nose', [
      { z: -2.62, yBottom: 0.72, yBelt: 1.28, yRoof: 1.32, halfWBottom: 0.94, halfWBelt: 0.98, halfWRoof: 0.92, crown: 0.03 },
      { z: -0.92, yBottom: 0.66, yBelt: 1.34, yRoof: 1.36, halfWBottom: 0.98, halfWBelt: 0.98, halfWRoof: 0.94, crown: 0.02 },
    ]),
    pal.paint
  );
  const hood = addGeo(
    root,
    createSculptedHood('pku_hood', { widthFront: 1.66, widthRear: 1.78, length: 1.64, frontDrop: -0.05, crown: 0.04, domeHeight: 0.045, domeWidthFrac: 0.48 }),
    pal.paint,
    0,
    1.35,
    -1.76
  );
  tagDetachable(hood);

  for (const s of [-1, 1] as const) {
    // Front crew cab fender with wheel arch
    addGeo(
      root,
      createFenderFlank(`pku_ff_${s}`, {
        zFront: -2.6,
        zRear: -0.92,
        yBotFront: 0.72,
        yBot: 0.64,
        yBotRear: 0.64,
        topProfile: [
          [-2.6, 1.28],
          [-1.66, 1.36],
          [-0.92, 1.36],
        ],
        wheelZ: -1.66,
        wheelY: 0.54,
        archR: 0.62,
        thickness: 0.16,
        side: s,
        outerX: 1.0,
        taperFront: 0.04,
        bulge: 0.04,
        rockerTuck: 0.04,
      }),
      pal.paint
    );
    // Short crew cab lower flank between door and bed
    addBox(root, cache, 0.14, 0.72, 0.82, pal.paint, s * 0.94, 1.0, 0.46);
    addBox(root, cache, 0.024, 0.04, 0.15, pal.trimBlack, s * 1.03, 1.24, 0.64, 0, 0, 0, false);
    addSideGlass(
      root,
      pivots,
      `pku_rw_${s}`,
      s < 0 ? 'Window_RL' : 'Window_RR',
      pal.glass,
      { fb: [s * 0.96, 1.38, 0.08], rb: [s * 0.95, 1.38, 0.78], ft: [s * 0.84, 1.92, 0.08], rt: [s * 0.84, 1.92, 0.74] },
      s
    );
    // Rear open cargo bed side wall with wheel arch cutout
    addGeo(
      root,
      createFenderFlank(`pku_bed_${s}`, {
        zFront: 0.86,
        zRear: 2.7,
        yBotFront: 0.68,
        yBot: 0.68,
        yBotRear: 0.74,
        topProfile: [
          [0.86, 1.38],
          [1.66, 1.4],
          [2.7, 1.38],
        ],
        wheelZ: 1.66,
        wheelY: 0.54,
        archR: 0.62,
        thickness: 0.15,
        side: s,
        outerX: 1.0,
        bulge: 0.035,
        rockerTuck: 0.03,
      }),
      pal.paint
    );
  }
  // Rugged matte-black flared off-road wheel-arch eyebrows
  addArchEyebrows(root, 'pku', pal.trimBlack, 1.02, -1.66, 1.66, 0.54, 0.54, 0.068, 0.14, 0.075);

  // Open recessed cargo bed floor + headboard + tailgate
  addBox(root, cache, 1.84, 0.12, 1.82, pal.trimBlack, 0, 0.8, 1.78);
  addBox(root, cache, 1.9, 0.62, 0.1, pal.trimBlack, 0, 1.1, 0.9);
  addBox(root, cache, 1.92, 0.62, 0.12, pal.paint, 0, 1.1, 2.66);

  // Crew cab roof cap, pillars & glass
  addGeo(
    root,
    createSculptedRoofCap('pku_roof', { widthFront: 1.7, widthRear: 1.68, length: 1.62, crossCrown: 0.048, longCrown: 0.025, thickness: 0.06 }),
    pal.paint,
    0,
    1.98,
    0.02
  );
  addPillarPair(root, 'pku_a', pal.paint, 0.95, 1.36, -0.92, 0.84, 1.96, -0.66, 0.038);
  addPillarPair(root, 'pku_b', pal.trimBlack, 0.95, 1.36, 0.04, 0.84, 1.95, 0.04, 0.04);
  addPillarPair(root, 'pku_c', pal.paint, 0.95, 1.36, 0.84, 0.84, 1.96, 0.8, 0.048);
  addWindowPane(root, pivots, 'pku_ws', 'Window_Windshield', pal.glass, 1.78, 1.68, 0.66, 0.08, 0.36, 0, 1.66, -0.82);
  addWindowPane(root, pivots, 'pku_rear', 'Window_Rear', pal.glass, 1.68, 1.66, 0.56, 0.02, 0.02, 0, 1.66, 0.82, Math.PI);

  for (const s of [-1, 1] as const) {
    addHingedDoor(root, pivots, cache, pal, {
      keyPrefix: 'pku',
      side: s,
      xHinge: 1.0,
      zHinge: -0.92,
      length: 0.96,
      yBot: 0.64,
      yTopFront: 1.36,
      yTopRear: 1.36,
      bulge: 0.038,
      rockerTuck: 0.038,
      paintMat: pal.paint,
      cardMat: pal.interior,
      handleMat: pal.trimBlack,
      mirrorMat: pal.trimBlack,
      mirrorScale: 1.12,
      mirrorY: 1.46,
      mirrorZ: 0.14,
      glassMat: pal.glass,
      windowCorners: { yTopFront: 1.92, yTopRear: 1.92, tumbleIn: 0.16, frontRakeZ: 0.24, rearOffsetZ: 0.03 },
    });
  }

  // Tubular black roll bar in bed + 4 round floodlights
  addTube(root, 'pku_rbar', [[-0.78, 0.88, 1.1], [-0.74, 2.08, 1.1], [0.74, 2.08, 1.1], [0.78, 0.88, 1.1]], 0.044, pal.trimBlack, 14, 7);
  for (const s of [-1, 1]) {
    addTube(root, `pku_rb_diag_${s}`, [[s * 0.74, 2.04, 1.1], [s * 0.78, 0.9, 1.88]], 0.036, pal.trimBlack, 6, 6);
  }
  for (const lx of [-0.52, -0.18, 0.18, 0.52]) {
    addCyl(root, cache, 0.09, 0.09, 0.08, 10, pal.trimBlack, lx, 2.2, 1.08, Math.PI * 0.5, 0, 0, false);
    addCyl(root, cache, 0.075, 0.075, 0.04, 10, pal.headlightMat, lx, 2.2, 1.03, Math.PI * 0.5, 0, 0, false);
  }

  // Grille, steel winch bumper & rear step bumper
  addGrille(root, 'pku_grille', 1.48, 0.34, 0.14, 3, pal.trimBlack, pal.trimBlack, pal.darkMetal, 0, 1.06, -2.6);
  addBumper(root, 'pku_fb', 2.08, 0.24, 0.26, 0.14, pal.trimBlack, 0.72, -2.66, false);
  addBumper(root, 'pku_rb', 2.04, 0.2, 0.22, 0.12, pal.trimBlack, 0.68, 2.74, true);

  buildTruckInterior(root, pivots, cache, pal, {
    keyPrefix: 'pku',
    floorY: 0.74,
    dashZ: -0.82,
    dashW: 1.72,
    dashY: 1.4,
    seatX: 0.44,
    seatZ: -0.18,
    rearZ: 0.78,
    swX: -0.44,
    swY: 1.5,
    swZ: -0.6,
    swRadius: 0.18,
    rearBench: true,
    accentHex: 0x8b4c28,
  });

  addFourLatheWheels(root, pivots, cache, pal, {
    keyPrefix: 'pku',
    halfTrack: 1.02,
    frontZ: -1.66,
    rearZ: 1.66,
    frontR: 0.54,
    frontW: 0.36,
    rearR: 0.54,
    rearW: 0.36,
    rimHex: 0x262930,
    rimStyle: 'offroad',
    rimRatio: 0.54,
    caliperHex: 0xc85a17,
    archExtraR: 0.075,
  });
  addSweptLights(root, pivots, 'pku', true, pal.headlightMat, 0.74, 1.12, -2.59, 0.28, 0.17, 0.1, 0.1, pal.trimBlack);
  addBoxTaillights(root, pivots, cache, pal, 0.86, 1.12, 2.74, 0.18, 0.36, 0.08);
}

// ---------------------------------------------------------------------------
// 11. RETRO_VAN: rounded classic two-tone surf/camper van, split windshield,
//     roof rack + surfboard, interior kitchenette & camper bench
// ---------------------------------------------------------------------------
function buildRetroVan(root: THREE.Group, pivots: AssetPivots, cache: SharedAssetCache, paintHex: number): void {
  const pal = makePalette(cache, paintHex, 0.24, 0.82, 0.36);
  const creamMat = cache.getPaint(0xf5f0e1, 0.26, 0.78);

  addBox(root, cache, 1.64, 0.12, 4.24, pal.darkMetal, 0, 0.34, 0.0);
  // Sculpted rounded two-tone front nose & rear panel
  addGeo(
    root,
    createTaperedBodyShell('van_nose_low', [
      { z: -2.24, yBottom: 0.34, yBelt: 0.88, yRoof: 1.08, halfWBottom: 0.84, halfWBelt: 0.9, halfWRoof: 0.88, crown: 0.04, sideBulge: 0.05 },
      { z: -1.78, yBottom: 0.32, yBelt: 0.92, yRoof: 1.12, halfWBottom: 0.88, halfWBelt: 0.91, halfWRoof: 0.89, crown: 0.02, sideBulge: 0.04 },
    ]),
    pal.paint
  );
  addGeo(
    root,
    createTaperedBodyShell('van_rear_low', [
      { z: 1.72, yBottom: 0.32, yBelt: 0.92, yRoof: 1.12, halfWBottom: 0.88, halfWBelt: 0.91, halfWRoof: 0.89, crown: 0.02, sideBulge: 0.04 },
      { z: 2.24, yBottom: 0.36, yBelt: 0.88, yRoof: 1.1, halfWBottom: 0.84, halfWBelt: 0.89, halfWRoof: 0.86, crown: 0.03, sideBulge: 0.04 },
    ]),
    pal.paint
  );

  // Side lower flanks with true wheel-arch cutouts (front door spans -1.86..-0.92)
  for (const s of [-1, 1] as const) {
    addGeo(
      root,
      createFenderFlank(`van_rf_${s}`, {
        zFront: -0.86,
        zRear: 2.22,
        yBotFront: 0.32,
        yBot: 0.32,
        yBotRear: 0.36,
        topProfile: [
          [-0.86, 1.12],
          [1.32, 1.12],
          [2.22, 1.1],
        ],
        wheelZ: 1.32,
        wheelY: 0.34,
        archR: 0.41,
        thickness: 0.14,
        side: s,
        outerX: 0.9,
        taperRear: 0.04,
        bulge: 0.04,
        rockerTuck: 0.03,
      }),
      pal.paint
    );
    // Short front cheek panel below windshield edge / ahead of door wheel arch
    addGeo(
      root,
      createFenderFlank(`van_ff_${s}`, {
        zFront: -2.2,
        zRear: -0.86,
        yBotFront: 0.36,
        yBot: 0.32,
        yBotRear: 0.32,
        topProfile: [
          [-2.2, 1.08],
          [-1.32, 1.12],
          [-0.86, 1.12],
        ],
        wheelZ: -1.32,
        wheelY: 0.34,
        archR: 0.41,
        thickness: 0.14,
        side: s,
        outerX: 0.9,
        taperFront: 0.05,
        bulge: 0.04,
        rockerTuck: 0.03,
      }),
      pal.paint
    );
    // Classic cream upper belt trim band & camper window pillars
    addBox(root, cache, 0.03, 0.055, 4.3, creamMat, s * 0.92, 1.12, 0.0, 0, 0, 0, false);
    for (const pz of [-0.92, 0.15, 1.2, 2.16]) {
      addTube(root, `van_p_${s}_${pz}`, [[s * 0.88, 1.12, pz], [s * 0.82, 1.76, pz]], 0.038, creamMat, 4, 6);
    }
    // Side camper windows (clear glass!)
    addSideGlass(
      root,
      pivots,
      `van_sw1_${s}`,
      `Window_Side_${s < 0 ? 'L' : 'R'}1`,
      pal.glass,
      { fb: [s * 0.87, 1.15, -0.88], rb: [s * 0.87, 1.15, 0.11], ft: [s * 0.81, 1.73, -0.88], rt: [s * 0.81, 1.73, 0.11] },
      s
    );
    addSideGlass(
      root,
      pivots,
      `van_sw2_${s}`,
      `Window_Side_${s < 0 ? 'L' : 'R'}2`,
      pal.glass,
      { fb: [s * 0.87, 1.15, 0.19], rb: [s * 0.87, 1.15, 1.16], ft: [s * 0.81, 1.73, 0.19], rt: [s * 0.81, 1.73, 1.16] },
      s
    );
    addSideGlass(
      root,
      pivots,
      `van_sw3_${s}`,
      `Window_Side_${s < 0 ? 'L' : 'R'}3`,
      pal.glass,
      { fb: [s * 0.87, 1.15, 1.24], rb: [s * 0.85, 1.15, 2.12], ft: [s * 0.81, 1.73, 1.24], rt: [s * 0.79, 1.73, 2.08] },
      s
    );
  }
  addArchEyebrows(root, 'van', creamMat, 0.9, -1.32, 1.32, 0.34, 0.34, 0.025, 0.06, 0.055);

  // Rounded classic cream roof dome
  addGeo(
    root,
    createSculptedRoofCap('van_roof', { widthFront: 1.66, widthRear: 1.64, length: 4.18, crossCrown: 0.11, longCrown: 0.06, thickness: 0.09 }),
    creamMat,
    0,
    1.8,
    0.04
  );

  // Iconic split front windshield (left + right curved panes + cream center bar)
  addWindowPane(root, pivots, 'van_ws_l', 'Window_Windshield_L', pal.glass, 0.76, 0.72, 0.62, 0.05, 0.16, -0.4, 1.44, -2.14, 0.08);
  addWindowPane(root, pivots, 'van_ws_r', 'Window_Windshield_R', pal.glass, 0.76, 0.72, 0.62, 0.05, 0.16, 0.4, 1.44, -2.14, -0.08);
  addBox(root, cache, 0.1, 0.64, 0.08, creamMat, 0, 1.44, -2.16, 0.16, 0, 0);
  addPillarPair(root, 'van_a', creamMat, 0.86, 1.1, -2.14, 0.8, 1.78, -1.96, 0.04);
  // Rear upper hatch panel + window
  addBox(root, cache, 1.58, 0.7, 0.1, creamMat, 0, 1.46, 2.2, 0, 0, 0);
  addWindowPane(root, pivots, 'van_rear', 'Window_Rear', pal.glass, 1.24, 1.18, 0.46, 0.04, 0.08, 0, 1.46, 2.24, Math.PI);

  // Hinged front doors (Door_FL, Door_FR)
  for (const s of [-1, 1] as const) {
    addHingedDoor(root, pivots, cache, pal, {
      keyPrefix: 'van',
      side: s,
      xHinge: 0.91,
      zHinge: -1.86,
      length: 0.94,
      yBot: 0.74,
      yTopFront: 1.12,
      yTopRear: 1.12,
      bulge: 0.032,
      rockerTuck: 0.015,
      paintMat: pal.paint,
      cardMat: creamMat,
      handleMat: pal.chrome,
      mirrorMat: pal.chrome,
      mirrorScale: 0.9,
      mirrorY: 1.26,
      mirrorZ: 0.08,
      glassMat: pal.glass,
      windowCorners: { yTopFront: 1.74, yTopRear: 1.74, tumbleIn: 0.09, frontRakeZ: 0.12, rearOffsetZ: 0.03 },
      frameTrimMat: pal.chrome,
    });
  }

  // Classic V-shaped front badge, round chrome emblem & curved chrome bumpers
  addCyl(root, cache, 0.14, 0.14, 0.05, 14, pal.chrome, 0, 0.84, -2.25, Math.PI * 0.5, 0, 0, false);
  for (const s of [-1, 1]) {
    addBox(root, cache, 0.96, 0.045, 0.03, creamMat, s * 0.44, 0.98, -2.24, 0, 0, s * 0.24, false);
  }
  addBumper(root, 'van_fb', 1.88, 0.16, 0.16, 0.16, pal.chrome, 0.36, -2.28, false);
  addBumper(root, 'van_rb', 1.88, 0.16, 0.16, 0.14, pal.chrome, 0.38, 2.27, true);

  // Full-length tubular chrome roof rack + sculpted surfboard
  for (const s of [-1, 1]) {
    addTube(root, `van_rack_${s}`, [[s * 0.72, 1.9, -1.2], [s * 0.72, 2.02, -1.1], [s * 0.72, 2.02, 1.65], [s * 0.72, 1.9, 1.75]], 0.022, pal.chrome, 10, 6);
  }
  for (let i = 0; i < 6; i++) {
    addBox(root, cache, 1.44, 0.03, 0.05, pal.chrome, 0, 1.98, -1.0 + i * 0.52, 0, 0, 0, false);
  }
  const surfMat = cache.getPaint(0xffb703, 0.18, 0.92);
  addGeo(
    root,
    createTaperedBodyShell('van_surf', [
      { z: -1.05, yBottom: 2.0, yBelt: 2.03, yRoof: 2.05, halfWBottom: 0.04, halfWBelt: 0.07, halfWRoof: 0.04, crown: 0.01 },
      { z: -0.35, yBottom: 1.99, yBelt: 2.03, yRoof: 2.05, halfWBottom: 0.25, halfWBelt: 0.28, halfWRoof: 0.23, crown: 0.02 },
      { z: 0.55, yBottom: 1.99, yBelt: 2.03, yRoof: 2.05, halfWBottom: 0.26, halfWBelt: 0.29, halfWRoof: 0.24, crown: 0.02 },
      { z: 1.4, yBottom: 2.0, yBelt: 2.03, yRoof: 2.05, halfWBottom: 0.12, halfWBelt: 0.14, halfWRoof: 0.1, crown: 0.01 },
    ]),
    surfMat,
    0.2,
    0.04,
    0.15
  );

  buildCamperVanInterior(root, pivots, cache, pal);

  addFourLatheWheels(root, pivots, cache, pal, {
    keyPrefix: 'van',
    halfTrack: 0.84,
    frontZ: -1.32,
    rearZ: 1.32,
    frontR: 0.34,
    frontW: 0.22,
    rearR: 0.34,
    rearW: 0.22,
    rimHex: 0xe8e4d8,
    rimStyle: 'steelie',
    rimRatio: 0.6,
    caliperHex: 0x3b4048,
    archExtraR: 0.055,
  });
  addRoundHeadlights(root, pivots, cache, pal, 0.62, 0.72, -2.23, 0.12, 0.08);
  addBoxTaillights(root, pivots, cache, pal, 0.68, 0.74, 2.25, 0.16, 0.24, 0.08);
}

// ---------------------------------------------------------------------------
// 12. BOX_TRUCK: rounded COE forward cab, aero roof fairing, wide cargo box
//     with chrome ribs, clearance lamps, dual rear wheels
// ---------------------------------------------------------------------------
function buildBoxTruck(root: THREE.Group, pivots: AssetPivots, cache: SharedAssetCache, paintHex: number): void {
  const pal = makePalette(cache, paintHex, 0.32, 0.56, 0.38);
  const boxMat = cache.getPaint(0xf2f4f7, 0.38, 0.4);

  // Ladder chassis rails & rear step bumper
  addBox(root, cache, 1.5, 0.2, 6.24, pal.darkMetal, 0, 0.56, 0.0);
  addBumper(root, 'box_rb', 2.28, 0.18, 0.26, 0.06, pal.darkMetal, 0.64, 3.22, true);

  // Sculpted cab-over-engine forward lower hull & roof
  addRounded(root, 'box_cab_low', 2.1, 0.88, 1.72, 0.08, pal.paint, 0, 1.06, -2.38);
  addGeo(
    root,
    createSculptedRoofCap('box_cab_roof', { widthFront: 2.02, widthRear: 2.06, length: 1.66, crossCrown: 0.06, longCrown: 0.04, thickness: 0.09 }),
    pal.paint,
    0,
    2.2,
    -2.36
  );
  // Rear cab bulkhead wall
  addBox(root, cache, 2.08, 0.82, 0.1, pal.paint, 0, 1.82, -1.56);
  // Curved panoramic windshield & A-pillars
  addPillarPair(root, 'box_a', pal.paint, 1.02, 1.44, -3.18, 0.99, 2.18, -3.08, 0.045);
  addWindowPane(root, pivots, 'box_ws', 'Window_Windshield', pal.glass, 1.98, 1.9, 0.78, 0.08, 0.14, 0, 1.82, -3.2, 0, 0.018);
  // Aerodynamic sculpted cab roof fairing curving up to cargo box
  addGeo(
    root,
    createProfileExtrude(
      'box_fairing',
      [
        [-2.78, 2.22],
        { z: -1.42, y: 2.94, cz: -2.28, cy: 2.74 },
        [-1.38, 2.2],
      ],
      1.98,
      0.04,
      0.04,
      2,
      10
    ),
    pal.paint
  );

  // Hinged COE cab doors (Door_FL, Door_FR)
  for (const s of [-1, 1] as const) {
    addHingedDoor(root, pivots, cache, pal, {
      keyPrefix: 'box',
      side: s,
      xHinge: 1.06,
      zHinge: -3.04,
      length: 1.24,
      yBot: 0.94,
      yTopFront: 1.42,
      yTopRear: 1.42,
      bulge: 0.025,
      rockerTuck: 0.015,
      paintMat: pal.paint,
      cardMat: pal.interior,
      handleMat: pal.trimBlack,
      mirrorMat: pal.trimBlack,
      mirrorScale: 1.25,
      mirrorY: 1.78,
      mirrorZ: 0.08,
      glassMat: pal.glass,
      windowCorners: { yTopFront: 2.14, yTopRear: 2.14, tumbleIn: 0.05, frontRakeZ: 0.1, rearOffsetZ: 0.04 },
    });
  }

  // Chamfered wide white cargo box body with vertical chrome ribs & roll-up rear door lines
  addRounded(root, 'box_cargo', 2.34, 2.26, 4.46, 0.055, boxMat, 0, 1.96, 0.88);
  for (let i = 0; i < 5; i++) {
    const rz = -0.96 + i * 0.92;
    for (const s of [-1, 1]) {
      addBox(root, cache, 0.036, 2.16, 0.07, pal.chrome, s * 1.175, 1.96, rz, 0, 0, 0, false);
    }
  }
  for (const s of [-1, 1]) {
    addBox(root, cache, 0.12, 0.08, 0.08, pal.amberMat, s * 1.04, 2.98, -1.36, 0, 0, 0, false);
    addBox(root, cache, 0.12, 0.08, 0.08, pal.taillightMat, s * 1.04, 2.98, 3.12, 0, 0, 0, false);
  }
  addGrille(root, 'box_grille', 1.44, 0.38, 0.12, 3, pal.trimBlack, pal.trimBlack, pal.darkMetal, 0, 1.04, -3.23);
  addBumper(root, 'box_fb', 2.18, 0.22, 0.18, 0.1, pal.trimBlack, 0.62, -3.26, false);

  buildTruckInterior(root, pivots, cache, pal, {
    keyPrefix: 'box',
    floorY: 0.88,
    dashZ: -3.02,
    dashW: 1.88,
    dashY: 1.44,
    seatX: 0.54,
    seatZ: -2.26,
    rearZ: -1.62,
    swX: -0.54,
    swY: 1.56,
    swZ: -2.82,
    swRadius: 0.21,
  });

  addFourLatheWheels(root, pivots, cache, pal, {
    keyPrefix: 'box',
    halfTrack: 1.02,
    frontZ: -2.22,
    rearZ: 1.72,
    frontR: 0.44,
    frontW: 0.28,
    rearR: 0.46,
    rearW: 0.26,
    rimHex: 0xb8bec8,
    rimStyle: 'steelie',
    rimRatio: 0.58,
    caliperHex: 0x3b4048,
    rearDually: true,
    archExtraR: 0.065,
  });
  addSweptLights(root, pivots, 'box', true, pal.headlightMat, 0.8, 0.9, -3.23, 0.28, 0.17, 0.09, 0.08, pal.trimBlack);
  addBoxTaillights(root, pivots, cache, pal, 0.94, 0.88, 3.13, 0.24, 0.14, 0.08);
}

// ---------------------------------------------------------------------------
// 13. SEMI_TRUCK: long-nose classic sleeper tractor, chrome radiator grille,
//     vertical exhaust stacks, fuel tanks, fifth-wheel, tandem rear dual axles
// ---------------------------------------------------------------------------
function buildSemiTruck(root: THREE.Group, pivots: AssetPivots, cache: SharedAssetCache, paintHex: number): void {
  const pal = makePalette(cache, paintHex, 0.18, 0.92, 0.38);

  // Heavy steel ladder frame rails
  addBox(root, cache, 1.24, 0.26, 7.42, pal.darkMetal, 0, 0.68, 0.0);

  // Long sculpted nose + detachable hood + towering chrome radiator grille
  addGeo(
    root,
    createTaperedBodyShell('sem_nose', [
      { z: -3.68, yBottom: 0.84, yBelt: 1.88, yRoof: 1.94, halfWBottom: 0.72, halfWBelt: 0.76, halfWRoof: 0.7, crown: 0.05 },
      { z: -1.52, yBottom: 0.84, yBelt: 1.92, yRoof: 1.98, halfWBottom: 0.82, halfWBelt: 0.84, halfWRoof: 0.78, crown: 0.05 },
    ]),
    pal.paint
  );
  const hood = addGeo(
    root,
    createSculptedHood('sem_hood', { widthFront: 1.38, widthRear: 1.56, length: 2.08, frontDrop: -0.06, crown: 0.06, domeHeight: 0.03 }),
    pal.paint,
    0,
    1.97,
    -2.58
  );
  tagDetachable(hood);

  addGrille(root, 'sem_grille', 1.3, 1.06, 0.18, -9, pal.chrome, pal.trimBlack, pal.chrome, 0, 1.4, -3.72);
  addBumper(root, 'sem_fb', 2.44, 0.36, 0.22, 0.08, pal.chrome, 0.64, -3.82, false);

  // Teardrop sculpted front fenders, chrome air cleaners & cylindrical fuel tanks
  addArchEyebrows(root, 'sem_ff', pal.paint, 1.02, -2.76, 1.98, 0.52, 0.52, 0.12, 0.42, 0.08);
  for (const s of [-1, 1] as const) {
    addBox(root, cache, 0.36, 0.22, 1.48, pal.paint, s * 1.02, 1.08, -2.76);
    addCyl(root, cache, 0.16, 0.16, 0.62, 12, pal.chrome, s * 0.96, 1.64, -1.52);
    addCyl(root, cache, 0.28, 0.28, 1.66, 14, pal.chrome, s * 0.96, 0.68, -0.32, Math.PI * 0.5, 0, 0);
    // Twin towering curved vertical chrome exhaust stacks
    addTube(
      root,
      `sem_stack_${s}`,
      [
        [s * 0.98, 0.95, 0.06],
        [s * 1.18, 1.18, 0.06],
        [s * 1.18, 3.45, 0.06],
        [s * 1.24, 3.68, 0.18],
      ],
      0.075,
      pal.chrome,
      14,
      8
    );
    addCyl(root, cache, 0.125, 0.125, 1.15, 12, pal.chrome, s * 1.18, 2.02, 0.06);
  }

  // Day cab lower base + high-roof aerodynamic sleeper module
  addRounded(root, 'sem_sleeper', 2.34, 2.32, 1.78, 0.1, pal.paint, 0, 2.18, 0.72);
  addGeo(
    root,
    createProfileExtrude(
      'sem_fairing',
      [
        [-1.34, 2.66],
        { z: 0.15, y: 3.32, cz: -0.68, cy: 3.22 },
        [0.15, 2.6],
      ],
      2.22,
      0.06,
      0.06,
      2,
      8
    ),
    pal.paint
  );
  addBox(root, cache, 2.24, 0.18, 1.22, pal.paint, 0, 1.0, -0.84);
  addGeo(
    root,
    createSculptedRoofCap('sem_cabroof', { widthFront: 2.2, widthRear: 2.28, length: 1.38, crossCrown: 0.06, longCrown: 0.04, thickness: 0.08 }),
    pal.paint,
    0,
    2.64,
    -0.84
  );
  // Chrome sun visor & 5 amber roof clearance markers
  addBox(root, cache, 2.24, 0.13, 0.34, pal.chrome, 0, 2.68, -1.62, 0.18, 0, 0);
  for (const lx of [-0.82, -0.41, 0, 0.41, 0.82]) {
    addBox(root, cache, 0.1, 0.07, 0.08, pal.amberMat, lx, 2.78, -1.48, 0, 0, 0, false);
  }
  // Split truck windshield & sleeper side windows
  addWindowPane(root, pivots, 'sem_ws_l', 'Window_Windshield_L', pal.glass, 0.98, 0.94, 0.66, 0.04, 0.1, -0.52, 2.24, -1.5, 0, 0.018);
  addWindowPane(root, pivots, 'sem_ws_r', 'Window_Windshield_R', pal.glass, 0.98, 0.94, 0.66, 0.04, 0.1, 0.52, 2.24, -1.5, 0, 0.018);
  addBox(root, cache, 0.08, 0.68, 0.08, pal.paint, 0, 2.24, -1.5, 0.1, 0, 0);
  addPillarPair(root, 'sem_a', pal.paint, 1.12, 1.88, -1.48, 1.09, 2.62, -1.42, 0.045);

  for (const s of [-1, 1] as const) {
    addSideGlass(
      root,
      pivots,
      `sem_sw_${s}`,
      `Window_Side_${s < 0 ? 'L' : 'R'}`,
      pal.glass,
      { fb: [s * 1.18, 2.22, 0.42], rb: [s * 1.18, 2.22, 1.12], ft: [s * 1.16, 2.66, 0.42], rt: [s * 1.16, 2.66, 1.12] },
      s
    );
    addHingedDoor(root, pivots, cache, pal, {
      keyPrefix: 'sem',
      side: s,
      xHinge: 1.14,
      zHinge: -1.42,
      length: 1.14,
      yBot: 1.02,
      yTopFront: 1.88,
      yTopRear: 1.88,
      bulge: 0.028,
      rockerTuck: 0.015,
      paintMat: pal.paint,
      cardMat: pal.interior,
      handleMat: pal.chrome,
      mirrorMat: pal.chrome,
      mirrorScale: 1.28,
      mirrorY: 2.18,
      mirrorZ: 0.12,
      glassMat: pal.glass,
      windowCorners: { yTopFront: 2.58, yTopRear: 2.58, tumbleIn: 0.05, frontRakeZ: 0.08, rearOffsetZ: 0.04 },
      frameTrimMat: pal.chrome,
    });
  }

  // Fifth-wheel hitch plate over tandem rear axles
  addCyl(root, cache, 0.54, 0.54, 0.12, 14, pal.darkMetal, 0, 0.92, 2.52);
  addBox(root, cache, 0.88, 0.1, 0.62, pal.darkMetal, 0, 0.94, 2.68);

  buildTruckInterior(root, pivots, cache, pal, {
    keyPrefix: 'sem',
    floorY: 1.12,
    dashZ: -1.36,
    dashW: 2.02,
    dashY: 1.86,
    seatX: 0.56,
    seatZ: -0.78,
    rearZ: 1.48,
    swX: -0.56,
    swY: 2.02,
    swZ: -1.16,
    swRadius: 0.22,
    sleeperBunk: true,
    accentHex: 0x7c2d12,
  });

  // Steer front axle + tandem dual rear drive axles (Wheel_RL/RR + Wheel_RL2/RR2)
  addFourLatheWheels(root, pivots, cache, pal, {
    keyPrefix: 'sem',
    halfTrack: 1.06,
    frontZ: -2.76,
    rearZ: 1.98,
    frontR: 0.52,
    frontW: 0.3,
    rearR: 0.52,
    rearW: 0.26,
    rimHex: 0xdce0e8,
    rimStyle: 'steelie',
    rimRatio: 0.56,
    caliperHex: 0x3b4048,
    rearDually: true,
    archExtraR: 0.075,
  });
  addLatheWheel(root, pivots, cache, pal, {
    name: 'Wheel_RL2',
    keyPrefix: 'sem_r2',
    x: -1.06,
    z: 3.16,
    radius: 0.52,
    width: 0.26,
    rimHex: 0xdce0e8,
    rimStyle: 'steelie',
    rimRatio: 0.56,
    dually: true,
    archExtraR: 0.075,
  });
  addLatheWheel(root, pivots, cache, pal, {
    name: 'Wheel_RR2',
    keyPrefix: 'sem_r2',
    x: 1.06,
    z: 3.16,
    radius: 0.52,
    width: 0.26,
    rimHex: 0xdce0e8,
    rimStyle: 'steelie',
    rimRatio: 0.56,
    dually: true,
    archExtraR: 0.075,
  });

  addRoundHeadlights(root, pivots, cache, pal, 0.98, 1.04, -3.52, 0.12, 0.09);
  addBoxTaillights(root, pivots, cache, pal, 0.56, 0.72, 3.72, 0.26, 0.12, 0.08);
}

// ---------------------------------------------------------------------------
// 14. CITY_BUS: sculpted low-floor SF Muni transit bus, panoramic windshield,
//     amber LED headsign, side windows, bi-fold doors, HVAC pods, full seating
// ---------------------------------------------------------------------------
function buildCityBus(root: THREE.Group, pivots: AssetPivots, cache: SharedAssetCache, paintHex: number): void {
  const pal = makePalette(cache, paintHex, 0.24, 0.74, 0.36);
  const muniRed = cache.getPaint(0xc8102e, 0.22, 0.78);
  const muniGrey = cache.getPaint(0x6e7580, 0.32, 0.52);

  // Lower skirted hull (open cabin above y = 1.28!)
  addBox(root, cache, 2.34, 0.18, 10.4, pal.darkMetal, 0, 0.48, 0.0);
  // Front & rear lower masks
  addRounded(root, 'bus_front_low', 2.48, 0.88, 0.48, 0.08, pal.paint, 0, 0.88, -5.08);
  addRounded(root, 'bus_rear_low', 2.48, 2.28, 0.52, 0.08, pal.paint, 0, 1.62, 5.06);
  // Lower side walls with wheel arch cutouts & SF Muni crimson/grey stripes
  for (const s of [-1, 1] as const) {
    addGeo(
      root,
      createFenderFlank(`bus_f_${s}`, {
        zFront: -5.22,
        zRear: 0.0,
        yBotFront: 0.44,
        yBot: 0.42,
        yBotRear: 0.42,
        topProfile: [
          [-5.22, 1.28],
          [-3.22, 1.3],
          [0.0, 1.3],
        ],
        wheelZ: -3.22,
        wheelY: 0.48,
        archR: 0.56,
        thickness: 0.12,
        side: s,
        outerX: 1.24,
        bulge: 0.015,
        rockerTuck: 0.01,
      }),
      pal.paint
    );
    addGeo(
      root,
      createFenderFlank(`bus_r_${s}`, {
        zFront: 0.0,
        zRear: 5.22,
        yBotFront: 0.42,
        yBot: 0.42,
        yBotRear: 0.46,
        topProfile: [
          [0.0, 1.3],
          [3.04, 1.3],
          [5.22, 1.3],
        ],
        wheelZ: 3.04,
        wheelY: 0.48,
        archR: 0.56,
        thickness: 0.12,
        side: s,
        outerX: 1.24,
        bulge: 0.015,
        rockerTuck: 0.01,
      }),
      pal.paint
    );
    addBox(root, cache, 0.024, 0.24, 10.3, muniRed, s * 1.255, 1.0, 0.0, 0, 0, 0, false);
    addBox(root, cache, 0.024, 0.16, 10.3, muniGrey, s * 1.255, 0.72, 0.0, 0, 0, 0, false);
    // Window mullions
    for (let i = 0; i < 6; i++) {
      const mz = -3.4 + i * 1.56;
      addBox(root, cache, 0.08, 1.18, 0.12, pal.trimBlack, s * 1.21, 1.9, mz);
    }
    // Continuous recessed clear passenger windows (Window_Side_*)
    addSideGlass(
      root,
      pivots,
      `bus_sw_${s}`,
      `Window_Side_${s < 0 ? 'L' : 'R'}`,
      pal.glass,
      { fb: [s * 1.2, 1.32, -3.55], rb: [s * 1.2, 1.32, 4.78], ft: [s * 1.18, 2.48, -3.55], rt: [s * 1.18, 2.48, 4.78] },
      s,
      0.008
    );
  }
  addArchEyebrows(root, 'bus', pal.trimBlack, 1.24, -3.22, 3.04, 0.48, 0.48, 0.032, 0.07, 0.068);

  // Curved panoramic roof cap & aerodynamic front forehead w/ glowing amber destination LED
  addGeo(
    root,
    createSculptedRoofCap('bus_roof', { widthFront: 2.38, widthRear: 2.38, length: 10.48, crossCrown: 0.09, longCrown: 0.03, thickness: 0.14 }),
    pal.paint,
    0,
    2.64,
    0.0
  );
  addRounded(root, 'bus_led_box', 2.28, 0.34, 0.24, 0.05, pal.trimBlack, 0, 2.54, -5.22);
  addBox(root, cache, 1.72, 0.18, 0.08, pal.amberMat, 0, 2.54, -5.33, 0, 0, 0, false);
  addPillarPair(root, 'bus_a', pal.trimBlack, 1.2, 1.3, -5.22, 1.17, 2.48, -5.12, 0.045);
  addWindowPane(root, pivots, 'bus_ws', 'Window_Windshield', pal.glass, 2.34, 2.26, 1.18, 0.12, 0.09, 0, 1.9, -5.22, 0, 0.02);

  // Hinged front driver-side door/panel (Door_FL) & curbside folding entry door (Door_FR)
  for (const s of [-1, 1] as const) {
    addHingedDoor(root, pivots, cache, pal, {
      keyPrefix: 'bus',
      side: s,
      xHinge: 1.24,
      zHinge: -4.92,
      length: 1.1,
      yBot: 0.48,
      yTopFront: 1.3,
      yTopRear: 1.3,
      bulge: 0.015,
      rockerTuck: 0.01,
      paintMat: s > 0 ? pal.trimBlack : pal.paint,
      cardMat: pal.interior,
      handleMat: pal.chrome,
      mirrorMat: pal.trimBlack,
      mirrorScale: 1.32,
      mirrorY: 1.98,
      mirrorZ: -0.06,
      glassMat: pal.glass,
      windowCorners: { yTopFront: 2.44, yTopRear: 2.44, tumbleIn: 0.04, frontRakeZ: 0.06, rearOffsetZ: 0.03 },
    });
  }

  // Sculpted rooftop CNG/HVAC fairing pods
  addRounded(root, 'bus_hvac1', 1.88, 0.3, 2.2, 0.1, pal.paint, 0, 2.86, -1.65);
  addRounded(root, 'bus_hvac2', 1.88, 0.3, 2.5, 0.1, pal.paint, 0, 2.86, 2.15);
  addBumper(root, 'bus_fb', 2.52, 0.28, 0.2, 0.1, pal.trimBlack, 0.5, -5.32, false);
  addBumper(root, 'bus_rb', 2.52, 0.28, 0.2, 0.08, pal.trimBlack, 0.5, 5.32, true);

  buildBusInterior(root, pivots, cache, pal);

  addFourLatheWheels(root, pivots, cache, pal, {
    keyPrefix: 'bus',
    halfTrack: 1.14,
    frontZ: -3.22,
    rearZ: 3.04,
    frontR: 0.48,
    frontW: 0.32,
    rearR: 0.48,
    rearW: 0.28,
    rimHex: 0xc8ced6,
    rimStyle: 'steelie',
    rimRatio: 0.58,
    caliperHex: 0x3b4048,
    rearDually: true,
    archExtraR: 0.07,
  });
  addSweptLights(root, pivots, 'bus', true, pal.headlightMat, 0.94, 0.78, -5.3, 0.32, 0.16, 0.09, 0.08, pal.trimBlack);
  addBoxTaillights(root, pivots, cache, pal, 1.02, 1.04, 5.32, 0.2, 0.44, 0.08);
}

// ---------------------------------------------------------------------------
// 15. SF_CABLE_CAR: authentic Powell-Hyde wooden cable car, clerestory monitor
//     roof w/ glowing transoms, brass bells, stanchions, bogie steel rail wheels
// ---------------------------------------------------------------------------
function buildSfCableCar(root: THREE.Group, pivots: AssetPivots, cache: SharedAssetCache, paintHex: number): void {
  const pal = makePalette(cache, paintHex, 0.28, 0.72, 0.36);
  const goldMat = cache.getPaint(0xd4a017, 0.24, 0.76);
  const creamMat = cache.getPaint(0xf2ead3, 0.3, 0.58);
  const woodMat = cache.getFabric(0x6b3e26, 0.72);
  const brassMat = cache.getMetal(0xd9a838, 0.18, 0.94);

  // Bogie chassis frame, wooden plank deck & side running boards
  addBox(root, cache, 1.56, 0.24, 6.4, pal.darkMetal, 0, 0.44, 0.0);
  addRounded(root, 'cc_deck', 2.28, 0.14, 8.14, 0.03, woodMat, 0, 0.64, 0.0);
  for (const s of [-1, 1]) {
    addBox(root, cache, 0.22, 0.07, 7.2, woodMat, s * 1.2, 0.46, 0.0);
  }
  // Curved iron cowcatcher bumpers & ornate maroon/gold end dashes
  for (const sz of [-1, 1]) {
    addBumper(root, `cc_cow_${sz}`, 2.12, 0.16, 0.24, 0.14, pal.darkMetal, 0.44, sz * 4.14, sz > 0);
    addRounded(root, `cc_dash_${sz}`, 1.98, 0.88, 0.14, 0.04, pal.paint, 0, 1.14, sz * 3.96);
    addBox(root, cache, 1.98, 0.12, 0.16, goldMat, 0, 1.16, sz * 3.97, 0, 0, 0, false);
  }

  // Enclosed center wooden cabin (open interior visible through clear glass panes)
  for (const s of [-1, 1] as const) {
    addBox(root, cache, 0.1, 0.88, 3.4, pal.paint, s * 1.08, 1.14, 0.0);
    addBox(root, cache, 0.12, 0.12, 3.44, goldMat, s * 1.09, 1.18, 0.0, 0, 0, 0, false);
    addSideGlass(
      root,
      pivots,
      `cc_sw_${s}`,
      `Window_Side_${s < 0 ? 'L' : 'R'}`,
      pal.glass,
      { fb: [s * 1.08, 1.58, -1.62], rb: [s * 1.08, 1.58, 1.62], ft: [s * 1.08, 2.52, -1.62], rt: [s * 1.08, 2.52, 1.62] },
      s,
      0.005
    );
    for (let i = 0; i < 5; i++) {
      addBox(root, cache, 0.11, 0.98, 0.09, creamMat, s * 1.09, 2.04, -1.56 + i * 0.78);
    }
  }
  // Cabin bulkheads with framed doorway/window glass
  for (const sz of [-1, 1]) {
    addBox(root, cache, 2.16, 0.88, 0.12, pal.paint, 0, 1.14, sz * 1.68);
    addBox(root, cache, 0.3, 1.0, 0.12, creamMat, -0.92, 2.06, sz * 1.68);
    addBox(root, cache, 0.3, 1.0, 0.12, creamMat, 0.92, 2.06, sz * 1.68);
    addWindowPane(
      root,
      pivots,
      `cc_bw_${sz}`,
      sz < 0 ? 'Window_Front' : 'Window_Rear',
      pal.glass,
      1.54,
      1.54,
      0.86,
      0.02,
      0.02,
      0,
      2.06,
      sz * 1.68,
      sz > 0 ? Math.PI : 0
    );
  }

  // Ornate overhanging arched roof + raised clerestory monitor roof w/ glowing amber transoms
  addGeo(
    root,
    createSculptedRoofCap('cc_eaves', { widthFront: 2.38, widthRear: 2.38, length: 8.28, crossCrown: 0.11, longCrown: 0.03, thickness: 0.1 }),
    creamMat,
    0,
    2.64,
    0.0
  );
  addRounded(root, 'cc_monitor', 1.54, 0.34, 6.24, 0.04, pal.paint, 0, 2.94, 0.0);
  addGeo(
    root,
    createSculptedRoofCap('cc_mcap', { widthFront: 1.72, widthRear: 1.72, length: 6.52, crossCrown: 0.08, longCrown: 0.02, thickness: 0.08 }),
    woodMat,
    0,
    3.13,
    0.0
  );
  const transomGlow = cache.getEmissive(0xffd27d, 1.3);
  for (const s of [-1, 1]) {
    addBox(root, cache, 0.06, 0.18, 5.8, transomGlow, s * 0.78, 2.94, 0.0, 0, 0, 0, false);
    addBox(root, cache, 0.04, 0.06, 8.2, brassMat, s * 1.19, 2.66, 0.0, 0, 0, 0, false);
  }
  // Ornate brass roof bells
  for (const sz of [-1, 1]) {
    addCyl(root, cache, 0.055, 0.14, 0.2, 12, brassMat, 0, 2.86, sz * 3.55);
  }

  // Small hinged ornate wooden/brass grip-deck entry gates (Door_FL, Door_FR)
  for (const s of [-1, 1] as const) {
    addHingedDoor(root, pivots, cache, pal, {
      keyPrefix: 'cc',
      side: s,
      xHinge: 1.06,
      zHinge: -3.86,
      length: 0.68,
      yBot: 0.72,
      yTopFront: 1.24,
      yTopRear: 1.24,
      thickness: 0.05,
      bulge: 0.01,
      rockerTuck: 0,
      paintMat: woodMat,
      cardMat: pal.paint,
      handleMat: brassMat,
      mirrorScale: 0,
    });
  }

  buildCableCarInterior(root, pivots, cache, pal, woodMat, brassMat);

  // Flanged steel bogie rail wheels
  addFourLatheWheels(root, pivots, cache, pal, {
    keyPrefix: 'cc',
    halfTrack: 0.82,
    frontZ: -2.15,
    rearZ: 2.15,
    frontR: 0.32,
    frontW: 0.14,
    rearR: 0.32,
    rearW: 0.14,
    rimHex: 0x777e88,
    rimStyle: 'rail',
    rimRatio: 0.62,
    archExtraR: 0.03,
  });
  addRoundHeadlights(root, pivots, cache, pal, 0.54, 1.18, -4.04, 0.12, 0.1);
  addBoxTaillights(root, pivots, cache, pal, 0.68, 1.18, 4.06, 0.18, 0.18, 0.08);
}

// ---------------------------------------------------------------------------
// 16. POLICE_CRUISER: sculpted SFPD B&W pursuit interceptor, wraparound PIT
//     push bar, A-pillar spotlights, aero lightbar, MDT laptop & cage
// ---------------------------------------------------------------------------
function buildPoliceCruiser(root: THREE.Group, pivots: AssetPivots, cache: SharedAssetCache, paintHex: number): void {
  const pal = makePalette(cache, paintHex, 0.15, 0.95, 0.38);
  const whiteMat = cache.getPaint(0xf4f6f9, 0.18, 0.92);

  addBox(root, cache, 1.74, 0.1, 4.78, pal.darkMetal, 0, 0.28, 0.0);
  // Black sculpted front nose & rear quarters; crisp white doors & roof
  addGeo(
    root,
    createTaperedBodyShell('pol_nose', [
      { z: -2.48, yBottom: 0.28, yBelt: 0.72, yRoof: 0.76, halfWBottom: 0.88, halfWBelt: 0.92, halfWRoof: 0.86, crown: 0.03 },
      { z: -0.84, yBottom: 0.26, yBelt: 0.88, yRoof: 0.9, halfWBottom: 0.93, halfWBelt: 0.95, halfWRoof: 0.86, crown: 0.02 },
    ]),
    pal.paint
  );
  const hood = addGeo(
    root,
    createSculptedHood('pol_hood', { widthFront: 1.5, widthRear: 1.64, length: 1.54, frontDrop: -0.12, crown: 0.038, domeHeight: 0.025, longBow: 0.03 }),
    pal.paint,
    0,
    0.89,
    -1.62
  );
  tagDetachable(hood);

  // Heavy-duty wraparound matte-black tubular PIT push bar (bull bar)
  for (const s of [-1, 1]) {
    addBox(root, cache, 0.085, 0.54, 0.18, pal.trimBlack, s * 0.44, 0.56, -2.62);
    addTube(root, `pol_pit_${s}`, [[s * 0.44, 0.72, -2.66], [s * 0.78, 0.72, -2.6], [s * 0.88, 0.46, -2.54]], 0.028, pal.trimBlack, 8, 6);
  }
  addBox(root, cache, 0.96, 0.075, 0.08, pal.trimBlack, 0, 0.72, -2.66);
  addBox(root, cache, 0.96, 0.075, 0.08, pal.trimBlack, 0, 0.44, -2.66);

  for (const s of [-1, 1] as const) {
    // Black front fender
    addGeo(
      root,
      createFenderFlank(`pol_ff_${s}`, {
        zFront: -2.46,
        zRear: -0.84,
        yBotFront: 0.3,
        yBot: 0.26,
        yBotRear: 0.26,
        topProfile: [
          [-2.46, 0.74],
          [-1.5, 0.89],
          [-0.84, 0.9],
        ],
        wheelZ: -1.5,
        wheelY: 0.35,
        archR: 0.42,
        thickness: 0.15,
        side: s,
        outerX: 0.96,
        taperFront: 0.08,
        bulge: 0.042,
        rockerTuck: 0.036,
      }),
      pal.paint
    );
    // White fixed rear door section (0.16..0.92) + black rear quarter fender (0.92..2.46)
    addBox(root, cache, 0.15, 0.64, 0.78, whiteMat, s * 0.885, 0.58, 0.54);
    addGeo(
      root,
      createFenderFlank(`pol_rf_${s}`, {
        zFront: 0.92,
        zRear: 2.46,
        yBotFront: 0.26,
        yBot: 0.26,
        yBotRear: 0.34,
        topProfile: [
          [0.92, 0.91],
          [1.48, 0.92],
          [2.46, 0.85],
        ],
        wheelZ: 1.48,
        wheelY: 0.35,
        archR: 0.42,
        thickness: 0.15,
        side: s,
        outerX: 0.96,
        taperRear: 0.08,
        bulge: 0.042,
        rockerTuck: 0.036,
      }),
      pal.paint
    );
    addBox(root, cache, 0.024, 0.036, 0.14, pal.trimBlack, s * 0.97, 0.79, 0.76, 0, 0, 0, false);
    addSideGlass(
      root,
      pivots,
      `pol_rw_${s}`,
      s < 0 ? 'Window_RL' : 'Window_RR',
      pal.glass,
      { fb: [s * 0.92, 0.92, 0.2], rb: [s * 0.9, 0.92, 1.06], ft: [s * 0.74, 1.38, 0.2], rt: [s * 0.72, 1.36, 0.88] },
      s
    );
  }
  addArchEyebrows(root, 'pol', pal.trimBlack, 0.96, -1.5, 1.48, 0.35, 0.35, 0.028, 0.07, 0.058);

  addGeo(
    root,
    createTaperedBodyShell('pol_trunk', [
      { z: 1.5, yBottom: 0.28, yBelt: 0.86, yRoof: 0.89, halfWBottom: 0.9, halfWBelt: 0.92, halfWRoof: 0.85, crown: 0.02 },
      { z: 2.48, yBottom: 0.34, yBelt: 0.82, yRoof: 0.85, halfWBottom: 0.85, halfWBelt: 0.88, halfWRoof: 0.82, crown: 0.02 },
    ]),
    pal.paint
  );
  // Subtle white pursuit roof cap + pillars + curved glass
  addGeo(
    root,
    createSculptedRoofCap('pol_roof', { widthFront: 1.48, widthRear: 1.46, length: 1.52, crossCrown: 0.05, longCrown: 0.03, thickness: 0.048 }),
    whiteMat,
    0,
    1.44,
    0.1
  );
  addPillarPair(root, 'pol_a', pal.paint, 0.9, 0.9, -0.84, 0.74, 1.42, -0.54, 0.034);
  addPillarPair(root, 'pol_b', pal.trimBlack, 0.9, 0.91, 0.16, 0.74, 1.41, 0.16, 0.036);
  addPillarPair(root, 'pol_c', whiteMat, 0.88, 0.91, 1.2, 0.72, 1.4, 0.88, 0.044);
  addWindowPane(root, pivots, 'pol_ws', 'Window_Windshield', pal.glass, 1.66, 1.48, 0.6, 0.09, 0.52, 0, 1.16, -0.72);
  addWindowPane(root, pivots, 'pol_rear', 'Window_Rear', pal.glass, 1.58, 1.44, 0.6, 0.08, 0.52, 0, 1.16, 1.08, Math.PI);

  // Hinged crisp white SFPD doors (Door_FL, Door_FR)
  for (const s of [-1, 1] as const) {
    addHingedDoor(root, pivots, cache, pal, {
      keyPrefix: 'pol',
      side: s,
      xHinge: 0.96,
      zHinge: -0.84,
      length: 1.0,
      yBot: 0.26,
      yTopFront: 0.9,
      yTopRear: 0.9,
      bulge: 0.042,
      rockerTuck: 0.036,
      paintMat: whiteMat,
      cardMat: pal.interior,
      handleMat: pal.trimBlack,
      mirrorMat: pal.trimBlack,
      mirrorScale: 0.9,
      mirrorY: 0.96,
      mirrorZ: 0.14,
      glassMat: pal.glass,
      windowCorners: { yTopFront: 1.39, yTopRear: 1.39, tumbleIn: 0.22, frontRakeZ: 0.3, rearOffsetZ: 0.03 },
    });
  }

  // Aero LED lightbar matching SIREN_BEACON_LAYOUT { y: 1.59, z: -0.02, width: 1.32 }
  addLightbar(root, cache, pal, 1.5, -0.02, 1.32, false);

  // Driver-side A-pillar tactical spotlight
  addCyl(root, cache, 0.09, 0.07, 0.14, 12, pal.trimBlack, -0.94, 1.18, -0.78, Math.PI * 0.5, 0, 0, false);
  addCyl(root, cache, 0.075, 0.075, 0.04, 12, pal.headlightMat, -0.94, 1.18, -0.86, Math.PI * 0.5, 0, 0, false);

  addGrille(root, 'pol_grille', 1.24, 0.26, 0.12, 3, pal.trimBlack, pal.trimBlack, pal.darkMetal, 0, 0.58, -2.47);
  addBumper(root, 'pol_fb', 1.94, 0.2, 0.18, 0.16, pal.trimBlack, 0.36, -2.48, false);
  addBumper(root, 'pol_rb', 1.94, 0.2, 0.18, 0.15, pal.trimBlack, 0.38, 2.46, true);
  const exGeo = createExhaustTip('pol_ex', 0.046, 0.18);
  for (const ex of [-0.58, 0.58]) {
    addGeo(root, exGeo, pal.chrome, ex, 0.28, 2.4, 0, 0, 0, false);
  }

  buildPoliceInterior(root, pivots, cache, pal, {
    keyPrefix: 'pol',
    floorY: 0.36,
    dashZ: -0.78,
    dashW: 1.58,
    seatX: 0.4,
    seatZ: -0.08,
    rearZ: 1.24,
    swX: -0.4,
    swY: 1.0,
    swZ: -0.52,
    swRadius: 0.17,
    swatMode: false,
  });

  addFourLatheWheels(root, pivots, cache, pal, {
    keyPrefix: 'pol',
    halfTrack: 0.9,
    frontZ: -1.5,
    rearZ: 1.48,
    frontR: 0.35,
    frontW: 0.25,
    rearR: 0.35,
    rearW: 0.25,
    rimHex: 0x20242c,
    rimStyle: 'steelie',
    rimRatio: 0.58,
    caliperHex: 0x3b4048,
    archExtraR: 0.058,
  });
  addSweptLights(root, pivots, 'pol', true, pal.headlightMat, 0.7, 0.64, -2.45, 0.32, 0.13, 0.1, 0.12, pal.trimBlack);
  addSweptLights(root, pivots, 'pol', false, pal.taillightMat, 0.68, 0.68, 2.46, 0.42, 0.13, 0.08, 0.09, pal.trimBlack);
}

// ---------------------------------------------------------------------------
// 17. SWAT_VAN: angled BearCat armored tactical truck, ballistic visor glass,
//     battering ram bumper, gun ports, roof turret hatch, troop benches
// ---------------------------------------------------------------------------
function buildSwatVan(root: THREE.Group, pivots: AssetPivots, cache: SharedAssetCache, paintHex: number): void {
  const pal = makePalette(cache, paintHex, 0.58, 0.12, 0.42);

  // Heavy chassis & massive front battering ram bumper
  addBox(root, cache, 1.6, 0.22, 5.7, pal.darkMetal, 0, 0.6, -0.15);
  const fb = addBumper(root, 'swat_fb', 2.4, 0.42, 0.38, 0.12, pal.trimBlack, 0.74, -3.12, false);
  addBox(fb, cache, 1.54, 0.3, 0.24, pal.darkMetal, 0, 0.05, -0.24);

  // Angled armored hood nose + ballistic louvered grille
  addGeo(
    root,
    createTaperedBodyShell('swat_nose', [
      { z: -3.02, yBottom: 0.72, yBelt: 1.38, yRoof: 1.44, halfWBottom: 1.04, halfWBelt: 1.1, halfWRoof: 1.0, crown: 0.02, sideBulge: 0.015 },
      { z: -1.68, yBottom: 0.72, yBelt: 1.54, yRoof: 1.58, halfWBottom: 1.14, halfWBelt: 1.18, halfWRoof: 1.08, crown: 0.02, sideBulge: 0.015 },
    ]),
    pal.paint
  );
  const hood = addGeo(
    root,
    createSculptedHood('swat_hood', { widthFront: 1.88, widthRear: 2.04, length: 1.24, frontDrop: -0.16, crown: 0.02 }),
    pal.paint,
    0,
    1.57,
    -2.34
  );
  tagDetachable(hood);
  addGrille(root, 'swat_grille', 1.4, 0.48, 0.14, 4, pal.trimBlack, pal.trimBlack, pal.darkMetal, 0, 1.12, -3.01);

  // Angled armored troop flanks with wheel arch cutouts (front door sits cleanly behind arch: -1.30..-0.26)
  for (const s of [-1, 1] as const) {
    addGeo(
      root,
      createFenderFlank(`swat_ff_${s}`, {
        zFront: -2.98,
        zRear: -1.3,
        yBotFront: 0.74,
        yBot: 0.7,
        yBotRear: 0.7,
        topProfile: [
          [-2.98, 1.38],
          [-1.96, 1.56],
          [-1.3, 1.58],
        ],
        wheelZ: -1.96,
        wheelY: 0.52,
        archR: 0.6,
        thickness: 0.18,
        side: s,
        outerX: 1.18,
        bulge: 0.01,
        rockerTuck: 0.02,
      }),
      pal.paint
    );
    addGeo(
      root,
      createFenderFlank(`swat_rf_${s}`, {
        zFront: -0.26,
        zRear: 2.8,
        yBotFront: 0.7,
        yBot: 0.7,
        yBotRear: 0.76,
        topProfile: [
          [-0.26, 1.58],
          [1.78, 1.58],
          [2.8, 1.54],
        ],
        wheelZ: 1.78,
        wheelY: 0.52,
        archR: 0.6,
        thickness: 0.18,
        side: s,
        outerX: 1.18,
        bulge: 0.01,
        rockerTuck: 0.02,
      }),
      pal.paint
    );
    // Upper angled armored troop side walls w/ gun ports & small ballistic glass ports
    addBox(root, cache, 0.14, 0.78, 3.06, pal.paint, s * 1.1, 1.96, 1.27, 0, 0, s * 0.1);
    for (let gi = 0; gi < 3; gi++) {
      const gz = [0.1, 1.02, 1.95][gi];
      const portGlass = addBox(root, cache, 0.08, 0.24, 0.34, pal.glassTint, s * 1.16, 1.92, gz);
      tagGlass(pivots, portGlass, `Window_Side_${s < 0 ? 'L' : 'R'}${gi + 1}`);
      addCyl(root, cache, 0.055, 0.055, 0.08, 8, pal.darkMetal, s * 1.17, 1.62, gz, 0, 0, Math.PI * 0.5, false);
    }
    // Small fixed front ballistic cheek glass between A-pillar and door front edge
    addSideGlass(
      root,
      pivots,
      `swat_fq_${s}`,
      `Window_Side_${s < 0 ? 'L' : 'R'}F`,
      pal.glassTint,
      { fb: [s * 1.14, 1.58, -1.64], rb: [s * 1.14, 1.58, -1.3], ft: [s * 1.04, 2.26, -1.42], rt: [s * 1.06, 2.26, -1.3] },
      s,
      0.005
    );
    // Side running boards & rooftop tactical grab rails
    addRounded(root, `swat_rb_${s}`, 0.24, 0.08, 3.7, 0.02, pal.trimBlack, s * 1.24, 0.58, 0.45);
    addTube(root, `swat_rail_${s}`, [[s * 1.0, 2.38, -1.0], [s * 1.0, 2.48, -0.9], [s * 1.0, 2.48, 2.4], [s * 1.0, 2.38, 2.5]], 0.026, pal.darkMetal, 10, 6);
  }
  addArchEyebrows(root, 'swat', pal.trimBlack, 1.18, -1.96, 1.78, 0.52, 0.52, 0.05, 0.1, 0.075);

  // Rear armored bulkhead + double doors w/ small ballistic ports
  addBox(root, cache, 2.22, 1.62, 0.14, pal.paint, 0, 1.56, 2.74);
  for (const s of [-1, 1]) {
    const rw = addBox(root, cache, 0.36, 0.28, 0.08, pal.glassTint, s * 0.44, 1.94, 2.82);
    tagGlass(pivots, rw, `Window_Rear_${s < 0 ? 'L' : 'R'}`);
  }
  // Armored roof plate & turret hatch
  addRounded(root, 'swat_roof', 2.08, 0.12, 4.18, 0.04, pal.paint, 0, 2.34, 0.68);
  addCyl(root, cache, 0.58, 0.62, 0.22, 14, pal.darkMetal, 0, 2.48, 0.38);
  addBox(root, cache, 0.96, 0.32, 0.1, pal.paint, 0, 2.66, -0.14);

  // Sloped ballistic split windshield + protective upper visor
  addBox(root, cache, 2.2, 0.14, 0.28, pal.trimBlack, 0, 2.24, -1.58, 0.18, 0, 0);
  addPillarPair(root, 'swat_a', pal.paint, 1.12, 1.56, -1.68, 1.02, 2.3, -1.42, 0.05);
  addWindowPane(root, pivots, 'swat_ws_l', 'Window_Windshield_L', pal.glassTint, 0.86, 0.8, 0.46, 0.03, 0.34, -0.5, 1.92, -1.6, 0, 0.024);
  addWindowPane(root, pivots, 'swat_ws_r', 'Window_Windshield_R', pal.glassTint, 0.86, 0.8, 0.46, 0.03, 0.34, 0.5, 1.92, -1.6, 0, 0.024);
  addBox(root, cache, 0.12, 0.52, 0.1, pal.paint, 0, 1.92, -1.6, 0.34, 0, 0);

  // Hinged armored front cab doors (Door_FL, Door_FR)
  for (const s of [-1, 1] as const) {
    addHingedDoor(root, pivots, cache, pal, {
      keyPrefix: 'swat',
      side: s,
      xHinge: 1.18,
      zHinge: -1.3,
      length: 1.04,
      yBot: 0.72,
      yTopFront: 1.58,
      yTopRear: 1.58,
      thickness: 0.12,
      bulge: 0.015,
      rockerTuck: 0.01,
      paintMat: pal.paint,
      cardMat: pal.darkMetal,
      handleMat: pal.chrome,
      mirrorMat: pal.trimBlack,
      mirrorScale: 1.2,
      mirrorY: 1.72,
      mirrorZ: 0.06,
      glassMat: pal.glassTint,
      windowCorners: { yTopFront: 2.26, yTopRear: 2.26, tumbleIn: 0.12, frontRakeZ: 0.04, rearOffsetZ: 0.04 },
    });
  }

  // Tactical strobe bar matching SIREN_BEACON_LAYOUT { y: 2.47, z: -1.28, width: 1.48 }
  addLightbar(root, cache, pal, 2.38, -1.28, 1.48, false);

  buildPoliceInterior(root, pivots, cache, pal, {
    keyPrefix: 'swat',
    floorY: 0.82,
    dashZ: -1.52,
    dashW: 1.92,
    seatX: 0.56,
    seatZ: -0.92,
    rearZ: 2.38,
    swX: -0.56,
    swY: 1.66,
    swZ: -1.24,
    swRadius: 0.2,
    swatMode: true,
  });

  addFourLatheWheels(root, pivots, cache, pal, {
    keyPrefix: 'swat',
    halfTrack: 1.08,
    frontZ: -1.96,
    rearZ: 1.78,
    frontR: 0.52,
    frontW: 0.36,
    rearR: 0.52,
    rearW: 0.36,
    rimHex: 0x22262e,
    rimStyle: 'offroad',
    rimRatio: 0.52,
    caliperHex: 0x3b4048,
    archExtraR: 0.075,
  });
  addSweptLights(root, pivots, 'swat', true, pal.headlightMat, 0.86, 1.06, -3.0, 0.26, 0.15, 0.1, 0.08, pal.trimBlack);
  addBoxTaillights(root, pivots, cache, pal, 0.92, 1.14, 2.82, 0.22, 0.32, 0.08);
}

// ---------------------------------------------------------------------------
// 18. FIRE_TRUCK: sculpted crimson SFFD ladder pumper, forward crew cab,
//     recessed roll-up bay shutters, pump panel dials, trussed aerial ladder, Q-siren
// ---------------------------------------------------------------------------
function buildFireTruck(root: THREE.Group, pivots: AssetPivots, cache: SharedAssetCache, paintHex: number): void {
  const pal = makePalette(cache, paintHex, 0.16, 0.95, 0.36);
  const whiteStripe = cache.getPaint(0xf5f7fa, 0.22, 0.82);

  addBox(root, cache, 1.64, 0.26, 9.12, pal.darkMetal, 0, 0.62, 0.0);
  // Extended chrome front bumper + iconic chrome Federal Q-siren cone
  const fb = addBumper(root, 'fire_fb', 2.52, 0.34, 0.4, 0.08, pal.chrome, 0.68, -4.76, false);
  addCyl(fb, cache, 0.11, 0.14, 0.22, 12, pal.chrome, -0.78, 0.22, -0.05, Math.PI * 0.5, 0, 0);

  // Rounded forward crew cab lower body & sculpted roof
  addRounded(root, 'fire_cab_low', 2.42, 0.86, 2.86, 0.09, pal.paint, 0, 1.18, -3.18);
  addGeo(
    root,
    createSculptedRoofCap('fire_cab_roof', { widthFront: 2.34, widthRear: 2.38, length: 2.82, crossCrown: 0.06, longCrown: 0.03, thickness: 0.1 }),
    pal.paint,
    0,
    2.62,
    -3.18
  );
  addBox(root, cache, 2.38, 1.0, 0.14, pal.paint, 0, 2.1, -1.78);
  addGrille(root, 'fire_grille', 1.56, 0.56, 0.14, 5, pal.chrome, pal.trimBlack, pal.chrome, 0, 1.18, -4.6);

  // Split panoramic fire-engine windshield
  addPillarPair(root, 'fire_a', pal.paint, 1.18, 1.62, -4.54, 1.15, 2.58, -4.46, 0.05);
  addWindowPane(root, pivots, 'fire_ws_l', 'Window_Windshield_L', pal.glass, 1.06, 1.02, 0.78, 0.04, 0.08, -0.56, 2.08, -4.58, 0, 0.018);
  addWindowPane(root, pivots, 'fire_ws_r', 'Window_Windshield_R', pal.glass, 1.06, 1.02, 0.78, 0.04, 0.08, 0.56, 2.08, -4.58, 0, 0.018);
  addBox(root, cache, 0.1, 0.82, 0.08, pal.paint, 0, 2.08, -4.58, 0.08, 0, 0);

  // Fixed rear crew cab window walls & white SFFD side stripe
  for (const s of [-1, 1] as const) {
    addBox(root, cache, 0.12, 0.96, 1.18, pal.paint, s * 1.16, 1.24, -2.38);
    addSideGlass(
      root,
      pivots,
      `fire_rw_${s}`,
      s < 0 ? 'Window_RL' : 'Window_RR',
      pal.glass,
      { fb: [s * 1.2, 1.72, -2.92], rb: [s * 1.2, 1.72, -1.94], ft: [s * 1.16, 2.5, -2.92], rt: [s * 1.16, 2.5, -1.94] },
      s
    );
    addBox(root, cache, 0.024, 0.18, 9.0, whiteStripe, s * 1.24, 1.18, 0.0, 0, 0, 0, false);
    // Hinged crew cab front doors (Door_FL, Door_FR)
    addHingedDoor(root, pivots, cache, pal, {
      keyPrefix: 'fire',
      side: s,
      xHinge: 1.21,
      zHinge: -4.44,
      length: 1.48,
      yBot: 1.1,
      yTopFront: 1.66,
      yTopRear: 1.66,
      bulge: 0.02,
      rockerTuck: 0.01,
      paintMat: pal.paint,
      cardMat: pal.interior,
      handleMat: pal.chrome,
      mirrorMat: pal.chrome,
      mirrorScale: 1.32,
      mirrorY: 2.04,
      mirrorZ: 0.06,
      accentBandMat: whiteStripe,
      accentBandY: 1.18,
      accentBandH: 0.18,
      glassMat: pal.glass,
      windowCorners: { yTopFront: 2.5, yTopRear: 2.5, tumbleIn: 0.05, frontRakeZ: 0.06, rearOffsetZ: 0.04 },
    });
  }

  // Mid-body chrome pump panel + rear sculpted equipment module w/ roll-up bay shutters
  addRounded(root, 'fire_pump', 2.44, 1.62, 1.22, 0.04, pal.chrome, 0, 1.5, -1.14);
  addRounded(root, 'fire_body', 2.44, 1.66, 4.94, 0.05, pal.paint, 0, 1.52, 1.96);
  for (const s of [-1, 1]) {
    for (const pz of [-1.42, -1.14, -0.86]) {
      addCyl(root, cache, 0.095, 0.095, 0.12, 12, pal.darkMetal, s * 1.24, 1.48, pz, 0, 0, Math.PI * 0.5, false);
      addCyl(root, cache, 0.06, 0.06, 0.14, 10, pal.chrome, s * 1.24, 1.72, pz, 0, 0, Math.PI * 0.5, false);
    }
    // Recessed chrome roll-up equipment bay shutters with horizontal slats
    for (const cz of [0.35, 1.75, 3.25]) {
      addBox(root, cache, 0.05, 1.18, 1.16, pal.darkMetal, s * 1.225, 1.56, cz, 0, 0, 0, false);
      addBox(root, cache, 0.06, 1.1, 1.06, pal.chrome, s * 1.23, 1.56, cz, 0, 0, 0, false);
    }
  }
  addArchEyebrows(root, 'fire', pal.chrome, 1.22, -3.46, 2.68, 0.52, 0.52, 0.036, 0.09, 0.075);

  // Extendable trussed rooftop aerial ladder on rear turntable
  addCyl(root, cache, 0.68, 0.76, 0.36, 14, pal.darkMetal, 0, 2.52, 3.16);
  const ladderGroup = new THREE.Group();
  ladderGroup.position.set(0, 2.94, 0.42);
  ladderGroup.rotation.x = 0.06;
  for (const s of [-1, 1]) {
    addBox(ladderGroup, cache, 0.08, 0.08, 7.6, pal.chrome, s * 0.44, 0.12, 0);
    addBox(ladderGroup, cache, 0.08, 0.08, 7.6, pal.chrome, s * 0.44, -0.14, 0);
    // Diagonal truss struts
    for (let i = 0; i < 10; i++) {
      addBox(ladderGroup, cache, 0.04, 0.34, 0.04, pal.chrome, s * 0.44, -0.01, -3.2 + i * 0.72, i % 2 === 0 ? 0.58 : -0.58, 0, 0, false);
    }
  }
  for (let i = 0; i < 14; i++) {
    addBox(ladderGroup, cache, 0.86, 0.045, 0.06, pal.chrome, 0, -0.12, -3.5 + i * 0.54, 0, 0, 0, false);
  }
  root.add(ladderGroup);

  // Red/white aero roof lightbar matching SIREN_BEACON_LAYOUT { y: 2.79, z: -4.18, width: 2.1, redBoth: true }
  addLightbar(root, cache, pal, 2.7, -4.18, 2.1, true);

  buildEmergencyInterior(root, pivots, cache, pal, false);

  addFourLatheWheels(root, pivots, cache, pal, {
    keyPrefix: 'fire',
    halfTrack: 1.12,
    frontZ: -3.46,
    rearZ: 2.68,
    frontR: 0.52,
    frontW: 0.34,
    rearR: 0.52,
    rearW: 0.28,
    rimHex: 0xe2e6ee,
    rimStyle: 'steelie',
    rimRatio: 0.56,
    caliperHex: 0xc8102e,
    rearDually: true,
    archExtraR: 0.075,
  });
  addSweptLights(root, pivots, 'fire', true, pal.headlightMat, 0.94, 1.16, -4.6, 0.3, 0.18, 0.09, 0.08, pal.chrome);
  addBoxTaillights(root, pivots, cache, pal, 1.02, 1.12, 4.44, 0.2, 0.4, 0.08);
}

// ---------------------------------------------------------------------------
// 19. AMBULANCE: sculpted cutaway van cab + chamfered modular medical box,
//     chevron stripes, aero lightbar, visible medical bay w/ stretcher & ECG
// ---------------------------------------------------------------------------
function buildAmbulance(root: THREE.Group, pivots: AssetPivots, cache: SharedAssetCache, paintHex: number): void {
  const pal = makePalette(cache, paintHex, 0.18, 0.92, 0.36);
  const emsRed = cache.getPaint(0xd91424, 0.22, 0.85);
  const emsBlue = cache.getPaint(0x1450b8, 0.24, 0.8);
  const hiVisAmber = cache.getPaint(0xffb000, 0.24, 0.8);

  // Forward heavy-duty cutaway van nose & hood
  addGeo(
    root,
    createTaperedBodyShell('amb_nose', [
      { z: -3.04, yBottom: 0.54, yBelt: 1.24, yRoof: 1.28, halfWBottom: 0.98, halfWBelt: 1.02, halfWRoof: 0.96, crown: 0.03 },
      { z: -1.78, yBottom: 0.54, yBelt: 1.34, yRoof: 1.36, halfWBottom: 1.02, halfWBelt: 1.04, halfWRoof: 0.98, crown: 0.03 },
    ]),
    pal.paint
  );
  const hood = addGeo(
    root,
    createSculptedHood('amb_hood', { widthFront: 1.72, widthRear: 1.88, length: 1.18, frontDrop: -0.1, crown: 0.045 }),
    pal.paint,
    0,
    1.35,
    -2.38
  );
  tagDetachable(hood);
  addGrille(root, 'amb_grille', 1.34, 0.38, 0.14, 4, pal.chrome, pal.trimBlack, pal.chrome, 0, 0.92, -3.04);
  addBumper(root, 'amb_fb', 2.14, 0.2, 0.2, 0.14, pal.chrome, 0.56, -3.12, false);

  for (const s of [-1, 1] as const) {
    addGeo(
      root,
      createFenderFlank(`amb_ff_${s}`, {
        zFront: -3.02,
        zRear: -1.5,
        yBotFront: 0.56,
        yBot: 0.52,
        yBotRear: 0.52,
        topProfile: [
          [-3.02, 1.24],
          [-2.06, 1.35],
          [-1.5, 1.36],
        ],
        wheelZ: -2.06,
        wheelY: 0.42,
        archR: 0.49,
        thickness: 0.15,
        side: s,
        outerX: 1.04,
        bulge: 0.032,
        rockerTuck: 0.025,
      }),
      pal.paint
    );
    // Small fixed front vent glass bridging A-pillar to front door edge
    addSideGlass(
      root,
      pivots,
      `amb_fq_${s}`,
      `Window_Side_${s < 0 ? 'L' : 'R'}F`,
      pal.glass,
      { fb: [s * 1.01, 1.38, -1.74], rb: [s * 1.01, 1.38, -1.5], ft: [s * 0.92, 2.02, -1.54], rt: [s * 0.92, 2.02, -1.5] },
      s,
      0.005
    );
    // Hinged cutaway van cab doors (Door_FL, Door_FR)
    addHingedDoor(root, pivots, cache, pal, {
      keyPrefix: 'amb',
      side: s,
      xHinge: 1.04,
      zHinge: -1.5,
      length: 1.12,
      yBot: 0.54,
      yTopFront: 1.36,
      yTopRear: 1.36,
      bulge: 0.032,
      rockerTuck: 0.025,
      paintMat: pal.paint,
      cardMat: pal.interior,
      handleMat: pal.trimBlack,
      mirrorMat: pal.trimBlack,
      mirrorScale: 1.15,
      mirrorY: 1.62,
      mirrorZ: 0.08,
      accentBandMat: emsRed,
      accentBandY: 1.04,
      accentBandH: 0.18,
      glassMat: pal.glass,
      windowCorners: { yTopFront: 2.02, yTopRear: 2.02, tumbleIn: 0.12, frontRakeZ: 0.04, rearOffsetZ: 0.04 },
    });
  }
  addGeo(
    root,
    createSculptedRoofCap('amb_cab_roof', { widthFront: 1.84, widthRear: 1.88, length: 1.24, crossCrown: 0.05, longCrown: 0.03, thickness: 0.08 }),
    pal.paint,
    0,
    2.1,
    -1.02
  );
  addPillarPair(root, 'amb_a', pal.paint, 0.99, 1.36, -1.76, 0.9, 2.06, -1.52, 0.04);
  addWindowPane(root, pivots, 'amb_ws', 'Window_Windshield', pal.glass, 1.88, 1.78, 0.68, 0.09, 0.34, 0, 1.72, -1.68);

  // Hollow chamfered modular medical rescue box (left, right, front, roof so interior gurney is visible from rear!)
  addBox(root, cache, 2.34, 0.14, 3.46, pal.darkMetal, 0, 0.66, 1.36);
  addRounded(root, 'amb_box_top', 2.34, 0.18, 3.48, 0.07, pal.paint, 0, 2.64, 1.36);
  addBox(root, cache, 2.34, 1.98, 0.12, pal.paint, 0, 1.66, -0.34);
  for (const s of [-1, 1] as const) {
    addGeo(
      root,
      createFenderFlank(`amb_box_s_${s}`, {
        zFront: -0.38,
        zRear: 3.1,
        yBotFront: 0.66,
        yBot: 0.66,
        yBotRear: 0.68,
        topProfile: [
          [-0.38, 2.62],
          [3.1, 2.62],
        ],
        wheelZ: 1.78,
        wheelY: 0.42,
        archR: 0.5,
        thickness: 0.12,
        side: s,
        outerX: 1.17,
        bulge: 0.012,
        rockerTuck: 0.01,
      }),
      pal.paint
    );
    // Red/blue/amber chevron livery stripes & Red Cross emblem
    addBox(root, cache, 0.025, 0.24, 3.42, emsRed, s * 1.18, 1.24, 1.36, 0, 0, 0, false);
    addBox(root, cache, 0.025, 0.1, 3.42, hiVisAmber, s * 1.18, 1.04, 1.36, 0, 0, 0, false);
    addBox(root, cache, 0.025, 0.09, 3.42, emsBlue, s * 1.18, 0.92, 1.36, 0, 0, 0, false);
    addBox(root, cache, 0.03, 0.52, 0.18, emsRed, s * 1.18, 1.98, 1.36, 0, 0, 0, false);
    addBox(root, cache, 0.03, 0.18, 0.52, emsRed, s * 1.18, 1.98, 1.36, 0, 0, 0, false);
  }
  addArchEyebrows(root, 'amb', pal.trimBlack, 1.16, -2.06, 1.78, 0.42, 0.42, 0.03, 0.08, 0.068);

  // Rear medical double-door frame with LARGE clear shatterable windows (so medical bay shines through!)
  addBox(root, cache, 2.32, 0.94, 0.1, pal.paint, 0, 1.18, 3.06);
  addBox(root, cache, 2.32, 0.34, 0.1, pal.paint, 0, 2.48, 3.06);
  for (const s of [-1, 1]) {
    addBox(root, cache, 0.28, 0.68, 0.1, pal.paint, s * 1.02, 1.98, 3.06);
  }
  addBox(root, cache, 0.07, 1.74, 0.08, pal.darkMetal, 0, 1.66, 3.08, 0, 0, 0, false);
  for (const s of [-1, 1]) {
    addWindowPane(
      root,
      pivots,
      `amb_rw_${s}`,
      `Window_Rear_${s < 0 ? 'L' : 'R'}`,
      pal.glass,
      0.8,
      0.78,
      0.62,
      0.015,
      0.0,
      s * 0.46,
      1.98,
      3.08,
      Math.PI
    );
  }
  addBumper(root, 'amb_rb', 2.34, 0.16, 0.26, 0.06, pal.chrome, 0.58, 3.2, true);

  // Aero lightbar matching SIREN_BEACON_LAYOUT { y: 2.24, z: -1.22, width: 1.78, redBoth: true }
  addLightbar(root, cache, pal, 2.15, -1.22, 1.78, true);
  const redFlash = cache.getEmissive(0xff1420, 2.3);
  for (const s of [-1, 1]) {
    addBox(root, cache, 0.26, 0.14, 0.08, redFlash, s * 0.88, 2.54, -0.39, 0, 0, 0, false);
    addBox(root, cache, 0.26, 0.14, 0.08, redFlash, s * 0.88, 2.54, 3.12, 0, 0, 0, false);
  }

  buildEmergencyInterior(root, pivots, cache, pal, true);

  addFourLatheWheels(root, pivots, cache, pal, {
    keyPrefix: 'amb',
    halfTrack: 1.0,
    frontZ: -2.06,
    rearZ: 1.78,
    frontR: 0.42,
    frontW: 0.28,
    rearR: 0.42,
    rearW: 0.24,
    rimHex: 0xd8dde6,
    rimStyle: 'steelie',
    rimRatio: 0.58,
    caliperHex: 0xd91424,
    rearDually: true,
    archExtraR: 0.068,
  });
  addSweptLights(root, pivots, 'amb', true, pal.headlightMat, 0.82, 0.94, -3.02, 0.28, 0.18, 0.09, 0.08, pal.chrome);
  addBoxTaillights(root, pivots, cache, pal, 0.98, 1.14, 3.12, 0.18, 0.38, 0.08);
}

// ---------------------------------------------------------------------------
// 20. SUPERBIKE: sculpted aerodynamic sportbike fairing, contoured fuel tank,
//     twin-spar frame, USD gold forks, TFT dash, clip-on bars, upswept exhaust
// ---------------------------------------------------------------------------
function buildSuperbike(root: THREE.Group, pivots: AssetPivots, cache: SharedAssetCache, paintHex: number): void {
  const pal = makePalette(cache, paintHex, 0.12, 0.99, 0.4);
  const forkGold = cache.getMetal(0xd4a438, 0.2, 0.94);

  // Exposed dark metallic engine core + twin-spar sculpted aluminum frame
  addRounded(root, 'sb_eng', 0.34, 0.36, 0.62, 0.05, pal.darkMetal, 0, 0.48, -0.02);
  addCyl(root, cache, 0.11, 0.11, 0.38, 12, pal.chrome, 0, 0.42, 0.04, 0, 0, Math.PI * 0.5, false);
  for (const s of [-1, 1]) {
    addTube(root, `sb_spar_${s}`, [[s * 0.17, 0.78, -0.44], [s * 0.2, 0.68, -0.08], [s * 0.17, 0.46, 0.24]], 0.032, pal.chrome, 10, 6);
  }

  // Sculpted aerodynamic nose cowl + twin side fairings + carbon belly pan
  addGeo(
    root,
    createTaperedBodyShell('sb_nose', [
      { z: -0.94, yBottom: 0.7, yBelt: 0.84, yRoof: 0.9, halfWBottom: 0.1, halfWBelt: 0.18, halfWRoof: 0.12, crown: 0.03 },
      { z: -0.52, yBottom: 0.54, yBelt: 0.88, yRoof: 0.98, halfWBottom: 0.22, halfWBelt: 0.26, halfWRoof: 0.18, crown: 0.03 },
    ]),
    pal.paint
  );
  for (const s of [-1, 1]) {
    addGeo(
      root,
      createProfileExtrude(
        'sb_fairing',
        [
          [-0.78, 0.52],
          [-0.58, 0.84],
          [-0.18, 0.78],
          { z: 0.16, y: 0.36, cz: -0.1, cy: 0.48 },
          [-0.44, 0.24],
        ],
        0.045,
        0.012,
        0.012,
        1,
        8
      ),
      pal.paint,
      s * 0.22,
      0,
      0
    );
  }
  addGeo(
    root,
    createTaperedBodyShell('sb_belly', [
      { z: -0.58, yBottom: 0.24, yBelt: 0.32, yRoof: 0.32, halfWBottom: 0.12, halfWBelt: 0.19, halfWRoof: 0.19, crown: 0.01 },
      { z: 0.28, yBottom: 0.22, yBelt: 0.36, yRoof: 0.36, halfWBottom: 0.14, halfWBelt: 0.2, halfWRoof: 0.2, crown: 0.01 },
    ]),
    pal.carbon
  );

  // Curved bubble windscreen (Window_Windshield, shatterableGlass = true)
  addWindowPane(root, pivots, 'sb_ws', 'Window_Windshield', pal.glass, 0.36, 0.26, 0.34, 0.08, 0.86, 0, 1.03, -0.58, 0, 0.012);

  // Sculpted knee-indented fuel tank, rider/pillion saddle & upswept stubby tail fairing
  addGeo(
    root,
    createTaperedBodyShell('sb_tank', [
      { z: -0.44, yBottom: 0.74, yBelt: 0.9, yRoof: 0.96, halfWBottom: 0.18, halfWBelt: 0.22, halfWRoof: 0.14, crown: 0.05 },
      { z: -0.12, yBottom: 0.72, yBelt: 0.9, yRoof: 1.0, halfWBottom: 0.2, halfWBelt: 0.23, halfWRoof: 0.15, crown: 0.05 },
      { z: 0.14, yBottom: 0.7, yBelt: 0.8, yRoof: 0.84, halfWBottom: 0.14, halfWBelt: 0.15, halfWRoof: 0.11, crown: 0.02 },
    ]),
    pal.paint
  );
  addRounded(root, 'sb_seat', 0.26, 0.09, 0.44, 0.03, pal.interior, 0, 0.77, 0.28, 0.1, 0, 0);
  addGeo(
    root,
    createTaperedBodyShell('sb_tail', [
      { z: 0.36, yBottom: 0.76, yBelt: 0.86, yRoof: 0.9, halfWBottom: 0.16, halfWBelt: 0.19, halfWRoof: 0.14, crown: 0.02 },
      { z: 0.78, yBottom: 0.86, yBelt: 0.98, yRoof: 1.02, halfWBottom: 0.12, halfWBelt: 0.16, halfWRoof: 0.12, crown: 0.02 },
      { z: 1.0, yBottom: 0.93, yBelt: 1.0, yRoof: 1.02, halfWBottom: 0.08, halfWBelt: 0.11, halfWRoof: 0.08, crown: 0.01 },
    ]),
    pal.paint
  );
  addRounded(root, 'sb_pillion', 0.2, 0.06, 0.24, 0.02, pal.interior, 0, 0.96, 0.64, 0.22, 0, 0);

  // USD golden front forks + sculpted carbon front fender hugger
  for (const s of [-1, 1]) {
    addCyl(root, cache, 0.028, 0.023, 0.66, 10, forkGold, s * 0.115, 0.62, -0.62, -0.4, 0, 0);
  }
  addGeo(
    root,
    createWheelArchFender('sb_fender', 0.355, 0.328, 0.16, 0.4, Math.PI * 0.88, 10),
    pal.carbon,
    0,
    0.31,
    -0.76,
    0,
    0,
    0
  );

  // Single-sided sculpted swingarm + upswept titanium exhaust header & canister
  addBox(root, cache, 0.055, 0.11, 0.64, pal.chrome, -0.14, 0.38, 0.42, 0.1, 0, 0);
  addTube(root, 'sb_ex_pipe', [[0.14, 0.28, 0.0], [0.22, 0.32, 0.3], [0.24, 0.44, 0.46]], 0.026, pal.darkMetal, 10, 6);
  addGeo(root, createExhaustTip('sb_ex_can', 0.055, 0.34), pal.chrome, 0.24, 0.44, 0.46, -0.34, 0.06, 0, false);

  // Grooved rounded-crown sportbike slick tires (Wheel_F, Wheel_R)
  addLatheWheel(root, pivots, cache, pal, {
    name: 'Wheel_F',
    keyPrefix: 'sb_f',
    x: 0,
    z: -0.76,
    radius: 0.31,
    width: 0.14,
    rimHex: 0x262930,
    rimStyle: '5spoke',
    rimRatio: 0.72,
    caliperHex: 0xd4a438,
    crownedMoto: true,
    addWell: false,
  });
  addLatheWheel(root, pivots, cache, pal, {
    name: 'Wheel_R',
    keyPrefix: 'sb_r',
    x: 0,
    z: 0.72,
    radius: 0.32,
    width: 0.21,
    rimHex: 0x262930,
    rimStyle: '5spoke',
    rimRatio: 0.72,
    caliperHex: 0xd4a438,
    crownedMoto: true,
    addWell: false,
  });

  // Clip-on handlebars under SteeringWheel pivot + glowing TFT race instrument cluster
  const bars = new THREE.Group();
  bars.name = 'SteeringWheel';
  bars.position.set(0, 0.92, -0.44);
  addBox(bars, cache, 0.26, 0.04, 0.07, pal.chrome, 0, 0.01, -0.02, 0, 0, 0, false);
  // TFT dash cluster
  addBox(bars, cache, 0.16, 0.085, 0.02, pal.trimBlack, 0, 0.07, -0.09, -0.48, 0, 0, false);
  addBox(bars, cache, 0.14, 0.068, 0.024, pal.screenCyan, 0, 0.07, -0.088, -0.48, 0, 0, false);
  // Angled clip-on grips & levers
  for (const s of [-1, 1]) {
    addCyl(bars, cache, 0.016, 0.016, 0.22, 8, pal.darkMetal, s * 0.21, -0.02, 0.03, 0, s * -0.22, Math.PI * 0.5 + s * 0.14, false);
    addCyl(bars, cache, 0.022, 0.022, 0.14, 8, pal.rubber, s * 0.29, -0.03, 0.05, 0, s * -0.22, Math.PI * 0.5 + s * 0.14, false);
    addBox(bars, cache, 0.12, 0.01, 0.015, pal.chrome, s * 0.26, -0.02, -0.01, 0, s * -0.22, 0, false);
  }
  root.add(bars);
  pivots.steeringWheel = bars;

  addSweptLights(root, pivots, 'sb', true, pal.headlightMat, 0.1, 0.78, -0.89, 0.14, 0.065, 0.08, 0.08, pal.carbon);
  addSweptLights(root, pivots, 'sb', false, pal.taillightMat, 0.08, 0.96, 0.99, 0.11, 0.05, 0.06, 0.05, pal.trimBlack);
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
