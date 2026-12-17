import * as THREE from 'three';
import type { SharedAssetCache } from './materialCache';
import {
  createEmptyPivots,
  type AssetPivots,
  type LoadedVehicleAsset,
  type MilitaryBoatId,
} from './types';

export const MILITARY_BOAT_IDS: readonly MilitaryBoatId[] = [
  'main_battle_tank',
  'military_humvee',
  'powerboat',
  'luxury_yacht',
];

function addMesh(
  parent: THREE.Object3D,
  geo: THREE.BufferGeometry,
  mat: THREE.Material,
  pos: [number, number, number],
  rot?: [number, number, number],
  scale?: [number, number, number],
  castShadow = true
): THREE.Mesh {
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(pos[0], pos[1], pos[2]);
  if (rot) mesh.rotation.set(rot[0], rot[1], rot[2]);
  if (scale) mesh.scale.set(scale[0], scale[1], scale[2]);
  mesh.castShadow = castShadow;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

/** Builds a rugged off-road wheel pivot resting at y = radius. */
function addOffroadWheel(
  parent: THREE.Object3D,
  cache: SharedAssetCache,
  pivots: AssetPivots,
  name: string,
  pos: [number, number, number],
  radius: number,
  width: number
): THREE.Group {
  const wheel = new THREE.Group();
  wheel.name = name;
  wheel.position.set(pos[0], pos[1], pos[2]);

  const rubberMat = cache.getRubber();
  const rimMat = cache.getMetal(0x474a44, 0.45, 0.72);
  const boltMat = cache.getMetal(0x1f2226, 0.35, 0.85);

  // Chunky off-road tire
  addMesh(wheel, cache.getCylinderGeo(radius, radius, width, 16), rubberMat, [0, 0, 0], [0, 0, Math.PI / 2]);
  // Heavy military beadlock rim
  addMesh(wheel, cache.getCylinderGeo(radius * 0.56, radius * 0.56, width * 1.04, 12), rimMat, [0, 0, 0], [0, 0, Math.PI / 2]);
  // Center hubcap
  addMesh(wheel, cache.getCylinderGeo(radius * 0.22, radius * 0.24, width * 1.12, 8), boltMat, [0, 0, 0], [0, 0, Math.PI / 2]);

  parent.add(wheel);
  pivots.wheels[name] = wheel;
  return wheel;
}

/** Builds a marine bronze/steel 3-blade propeller rotating around local Z. */
function addMarinePropeller(
  parent: THREE.Object3D,
  cache: SharedAssetCache,
  pivots: AssetPivots,
  name: string,
  pos: [number, number, number],
  radius: number
): THREE.Group {
  const prop = new THREE.Group();
  prop.name = name;
  prop.position.set(pos[0], pos[1], pos[2]);

  const bronzeMat = cache.getMetal(0xb58d3d, 0.28, 0.88);
  addMesh(prop, cache.getCylinderGeo(radius * 0.24, radius * 0.16, radius * 0.45, 10), bronzeMat, [0, 0, 0], [Math.PI / 2, 0, 0]);

  const bladeGeo = cache.getBoxGeo(radius * 0.36, radius * 0.82, 0.03);
  for (let i = 0; i < 3; i++) {
    const holder = new THREE.Group();
    holder.rotation.z = (i / 3) * Math.PI * 2;
    const blade = new THREE.Mesh(bladeGeo, bronzeMat);
    blade.position.set(0, radius * 0.48, 0);
    blade.rotation.y = 0.38;
    blade.castShadow = true;
    holder.add(blade);
    prop.add(holder);
  }

  parent.add(prop);
  pivots.propellers.push(prop);
  return prop;
}

/** Adds an empty named wake emitter pivot behind a watercraft stern. */
function addWakeEmitter(
  parent: THREE.Object3D,
  pivots: AssetPivots,
  name: string,
  pos: [number, number, number]
): THREE.Group {
  const emitter = new THREE.Group();
  emitter.name = name;
  emitter.position.set(pos[0], pos[1], pos[2]);
  parent.add(emitter);
  pivots.wakeEmitters.push(emitter);
  return emitter;
}

/** Adds a steering wheel / helm pivot. */
function addSteeringWheel(
  parent: THREE.Object3D,
  cache: SharedAssetCache,
  pivots: AssetPivots,
  pos: [number, number, number],
  tiltX: number,
  radius = 0.2
): THREE.Group {
  const sw = new THREE.Group();
  sw.name = 'SteeringWheel';
  sw.position.set(pos[0], pos[1], pos[2]);
  sw.rotation.x = tiltX;

  const rimMat = cache.getMetal(0x1f2329, 0.35, 0.78);
  addMesh(sw, cache.getCylinderGeo(radius, radius, 0.035, 12), rimMat, [0, 0, 0], [Math.PI / 2, 0, 0], undefined, false);
  addMesh(sw, cache.getBoxGeo(radius * 1.85, 0.03, 0.03), rimMat, [0, 0, 0], undefined, undefined, false);
  addMesh(sw, cache.getCylinderGeo(0.035, 0.035, 0.16, 8), rimMat, [0, 0, 0.08], [Math.PI / 2, 0, 0], undefined, false);

  parent.add(sw);
  pivots.steeringWheel = sw;
  return sw;
}

/** 1. Main Battle Tank (M1 Abrams / Leopard 2 style) */
function buildMainBattleTank(
  root: THREE.Group,
  cache: SharedAssetCache,
  pivots: AssetPivots,
  paintHex: number
): void {
  const armorMat = cache.getPaint(paintHex, 0.65, 0.08);
  const darkMetal = cache.getMetal(0x282b2e, 0.5, 0.75);
  const trackMat = cache.getRubber();
  const headlightMat = cache.getEmissive(0xfff4d6, 2.2);
  const taillightMat = cache.getEmissive(0xff2222, 1.8);

  // Heavy armored lower & main hull
  addMesh(root, cache.getBoxGeo(2.55, 0.92, 6.9), armorMat, [0, 0.95, 0]);
  // Sharply sloped front upper glacis
  addMesh(root, cache.getBoxGeo(2.52, 0.45, 1.75), armorMat, [0, 1.18, 3.35], [0.34, 0, 0]);
  // Lower front glacis plate
  addMesh(root, cache.getBoxGeo(2.52, 0.55, 0.85), armorMat, [0, 0.68, 3.65], [-0.45, 0, 0]);
  // Raised rear engine deck + radiator louver grilles
  addMesh(root, cache.getBoxGeo(2.45, 0.25, 2.35), armorMat, [0, 1.48, -2.15]);
  for (const s of [1, -1]) {
    addMesh(root, cache.getBoxGeo(0.85, 0.08, 1.45), darkMetal, [s * 0.68, 1.62, -2.15]);
    // Rear exhaust vents
    addMesh(root, cache.getBoxGeo(0.75, 0.35, 0.16), darkMetal, [s * 0.72, 1.12, -3.48]);
  }

  // Continuous track housings, armored side skirts, roadwheels & sprockets
  const roadwheelGeo = cache.getCylinderGeo(0.36, 0.36, 0.54, 12);
  const hubGeo = cache.getCylinderGeo(0.16, 0.16, 0.58, 8);
  for (const s of [1, -1]) {
    const tx = s * 1.46;
    // Track upper & lower runs
    addMesh(root, cache.getBoxGeo(0.62, 0.12, 6.45), trackMat, [tx, 0.06, 0]);
    addMesh(root, cache.getBoxGeo(0.62, 0.12, 6.85), trackMat, [tx, 0.98, 0.05]);
    // Front & rear angled track ramps
    addMesh(root, cache.getBoxGeo(0.62, 0.12, 0.85), trackMat, [tx, 0.48, 3.45], [-0.88, 0, 0]);
    addMesh(root, cache.getBoxGeo(0.62, 0.12, 0.85), trackMat, [tx, 0.48, -3.35], [0.88, 0, 0]);

    // 6 roadwheels resting on lower track
    for (let i = 0; i < 6; i++) {
      const wz = 2.45 - i * 0.98;
      addMesh(root, roadwheelGeo, trackMat, [tx, 0.44, wz], [0, 0, Math.PI / 2]);
      addMesh(root, hubGeo, armorMat, [tx, 0.44, wz], [0, 0, Math.PI / 2], undefined, false);
    }
    // Front idler & rear drive sprocket
    addMesh(root, cache.getCylinderGeo(0.32, 0.32, 0.56, 10), darkMetal, [tx, 0.72, 3.32], [0, 0, Math.PI / 2]);
    addMesh(root, cache.getCylinderGeo(0.34, 0.34, 0.56, 10), darkMetal, [tx, 0.72, -3.22], [0, 0, Math.PI / 2]);

    // Heavy armored composite side skirt panels
    addMesh(root, cache.getBoxGeo(0.16, 0.72, 7.15), armorMat, [s * 1.82, 0.96, 0.05]);
    // Front & rear mudguards
    addMesh(root, cache.getBoxGeo(0.68, 0.14, 0.65), armorMat, [tx, 1.12, 3.68], [0.22, 0, 0]);
  }

  // Headlights & Taillights on hull
  const hlL = addMesh(root, cache.getBoxGeo(0.26, 0.18, 0.12), headlightMat, [1.22, 1.32, 3.72], undefined, undefined, false);
  hlL.name = 'Headlight_L';
  const hlR = addMesh(root, cache.getBoxGeo(0.26, 0.18, 0.12), headlightMat, [-1.22, 1.32, 3.72], undefined, undefined, false);
  hlR.name = 'Headlight_R';
  pivots.headlights.push(hlL, hlR);

  const tlL = addMesh(root, cache.getBoxGeo(0.24, 0.14, 0.1), taillightMat, [1.22, 1.24, -3.48], undefined, undefined, false);
  tlL.name = 'Taillight_L';
  const tlR = addMesh(root, cache.getBoxGeo(0.24, 0.14, 0.1), taillightMat, [-1.22, 1.24, -3.48], undefined, undefined, false);
  tlR.name = 'Taillight_R';
  pivots.taillights.push(tlL, tlR);

  // Rotating Turret pivot
  const turret = new THREE.Group();
  turret.name = 'Turret';
  turret.position.set(0, 1.48, 0.25);

  // Main composite turret body
  addMesh(turret, cache.getBoxGeo(2.45, 0.84, 3.65), armorMat, [0, 0.42, -0.35]);
  // Sloped angular front composite armor cheeks
  for (const s of [1, -1]) {
    addMesh(turret, cache.getBoxGeo(1.05, 0.78, 1.35), armorMat, [s * 0.74, 0.4, 1.48], [0, s * -0.42, 0]);
    // Smoke grenade discharger banks
    addMesh(turret, cache.getBoxGeo(0.24, 0.22, 0.36), darkMetal, [s * 1.28, 0.62, 0.85], [-0.35, s * 0.25, 0]);
  }
  // Rear turret bustle stowage rack
  addMesh(turret, cache.getBoxGeo(2.25, 0.56, 0.85), darkMetal, [0, 0.48, -2.55]);
  // Commander cupola, hatch & pintle MG
  addMesh(turret, cache.getCylinderGeo(0.42, 0.45, 0.24, 10), armorMat, [-0.58, 0.94, -0.35]);
  addMesh(turret, cache.getCylinderGeo(0.36, 0.38, 0.16, 10), armorMat, [0.58, 0.9, -0.25]);
  addMesh(turret, cache.getCylinderGeo(0.03, 0.035, 1.05, 6), darkMetal, [-0.58, 1.18, 0.1], [Math.PI / 2, 0, 0]);
  // Twin radio whip antennas
  for (const s of [1, -1]) {
    addMesh(turret, cache.getCylinderGeo(0.015, 0.025, 2.2, 6), darkMetal, [s * 0.98, 1.9, -1.95]);
  }

  // Elevating Cannon_Barrel pivot (child of Turret)
  const cannon = new THREE.Group();
  cannon.name = 'Cannon_Barrel';
  cannon.position.set(0, 0.44, 1.55);

  // Armored gun mantlet
  addMesh(cannon, cache.getBoxGeo(0.76, 0.56, 0.68), armorMat, [0, 0, 0.15]);
  // 120mm smoothbore barrel
  addMesh(cannon, cache.getCylinderGeo(0.095, 0.12, 5.2, 12), armorMat, [0, 0, 2.85], [Math.PI / 2, 0, 0]);
  // Prominent bore evacuator (fume extractor)
  addMesh(cannon, cache.getCylinderGeo(0.17, 0.17, 0.95, 12), armorMat, [0, 0, 2.45], [Math.PI / 2, 0, 0]);
  // Muzzle tip & reference sensor
  addMesh(cannon, cache.getCylinderGeo(0.11, 0.11, 0.24, 10), darkMetal, [0, 0, 5.42], [Math.PI / 2, 0, 0]);

  turret.add(cannon);
  root.add(turret);
  pivots.turret = turret;
  pivots.cannonBarrel = cannon;
}

/** 2. Military Humvee (Armored HMMWV 4x4) */
function buildMilitaryHumvee(
  root: THREE.Group,
  cache: SharedAssetCache,
  pivots: AssetPivots,
  paintHex: number
): void {
  const armorMat = cache.getPaint(paintHex, 0.62, 0.1);
  const darkMetal = cache.getMetal(0x22262a, 0.48, 0.78);
  const glassMat = cache.getGlass(0x162430, 0.58);
  const headlightMat = cache.getEmissive(0xfff5d8, 2.2);
  const taillightMat = cache.getEmissive(0xff2222, 1.8);

  const wheelRadius = 0.52;
  const wheelWidth = 0.36;

  // Wide lower chassis tub
  addMesh(root, cache.getBoxGeo(2.12, 0.62, 4.75), armorMat, [0, 0.82, 0]);
  // Iconic wide sloped hood with recessed center louvers
  addMesh(root, cache.getBoxGeo(2.08, 0.36, 1.72), armorMat, [0, 1.24, 1.48], [0.06, 0, 0]);
  addMesh(root, cache.getBoxGeo(1.02, 0.08, 0.75), darkMetal, [0, 1.44, 1.65]);

  // Slatted vertical front grille & heavy steel brush guard
  addMesh(root, cache.getBoxGeo(1.55, 0.54, 0.12), darkMetal, [0, 1.05, 2.38]);
  // Heavy front bumper + tubular bullbar / brush guard
  addMesh(root, cache.getBoxGeo(2.24, 0.24, 0.28), darkMetal, [0, 0.68, 2.52]);
  addMesh(root, cache.getBoxGeo(2.1, 0.08, 0.08), darkMetal, [0, 1.32, 2.58]);
  for (const bx of [-0.95, -0.42, 0.42, 0.95]) {
    addMesh(root, cache.getBoxGeo(0.08, 0.68, 0.08), darkMetal, [bx, 1.0, 2.58]);
  }

  // Armored cabin & slant-back rear cargo shell
  addMesh(root, cache.getBoxGeo(2.06, 0.78, 2.25), armorMat, [0, 1.56, -0.35]);
  // Slant-back armored rear hatch
  addMesh(root, cache.getBoxGeo(1.98, 0.14, 1.45), armorMat, [0, 1.54, -1.85], [-0.52, 0, 0]);
  // Roof armor plate
  addMesh(root, cache.getBoxGeo(2.02, 0.12, 2.15), armorMat, [0, 1.98, -0.32]);

  // Flat two-pane armored windshield + center mullion
  addMesh(root, cache.getBoxGeo(1.88, 0.58, 0.08), glassMat, [0, 1.62, 0.76], [-0.14, 0, 0], undefined, false);
  addMesh(root, cache.getBoxGeo(0.1, 0.62, 0.12), armorMat, [0, 1.62, 0.76], [-0.14, 0, 0]);
  // Armored side windows
  for (const s of [1, -1]) {
    addMesh(root, cache.getBoxGeo(0.06, 0.48, 1.55), glassMat, [s * 1.03, 1.62, -0.25], undefined, undefined, false);
    // Side step bars
    addMesh(root, cache.getBoxGeo(0.22, 0.08, 2.2), darkMetal, [s * 1.12, 0.48, 0]);
  }
  // Rear bumper + spare tire carrier
  addMesh(root, cache.getBoxGeo(2.2, 0.22, 0.24), darkMetal, [0, 0.68, -2.44]);

  // 4 rugged off-road wheels resting cleanly at y = 0
  addOffroadWheel(root, cache, pivots, 'Wheel_FL', [1.04, wheelRadius, 1.56], wheelRadius, wheelWidth);
  addOffroadWheel(root, cache, pivots, 'Wheel_FR', [-1.04, wheelRadius, 1.56], wheelRadius, wheelWidth);
  addOffroadWheel(root, cache, pivots, 'Wheel_RL', [1.04, wheelRadius, -1.56], wheelRadius, wheelWidth);
  addOffroadWheel(root, cache, pivots, 'Wheel_RR', [-1.04, wheelRadius, -1.56], wheelRadius, wheelWidth);

  // Headlights & Taillights
  const hlL = addMesh(root, cache.getCylinderGeo(0.11, 0.11, 0.08, 10), headlightMat, [0.76, 1.1, 2.42], [Math.PI / 2, 0, 0], undefined, false);
  hlL.name = 'Headlight_L';
  const hlR = addMesh(root, cache.getCylinderGeo(0.11, 0.11, 0.08, 10), headlightMat, [-0.76, 1.1, 2.42], [Math.PI / 2, 0, 0], undefined, false);
  hlR.name = 'Headlight_R';
  pivots.headlights.push(hlL, hlR);

  const tlL = addMesh(root, cache.getBoxGeo(0.22, 0.16, 0.08), taillightMat, [0.85, 0.98, -2.4], undefined, undefined, false);
  tlL.name = 'Taillight_L';
  const tlR = addMesh(root, cache.getBoxGeo(0.22, 0.16, 0.08), taillightMat, [-0.85, 0.98, -2.4], undefined, undefined, false);
  tlR.name = 'Taillight_R';
  pivots.taillights.push(tlL, tlR);

  // Interior SteeringWheel
  addSteeringWheel(root, cache, pivots, [0.56, 1.42, 0.42], -0.45, 0.19);

  // Roof Turret ring + armored shield + mounted heavy MG (Cannon_Barrel)
  const turret = new THREE.Group();
  turret.name = 'Turret';
  turret.position.set(0, 2.04, -0.25);

  // Armored turret ring & gunner shield
  addMesh(turret, cache.getCylinderGeo(0.56, 0.6, 0.22, 14), armorMat, [0, 0.11, 0]);
  addMesh(turret, cache.getBoxGeo(0.92, 0.56, 0.08), armorMat, [0, 0.48, 0.52]);
  for (const s of [1, -1]) {
    addMesh(turret, cache.getBoxGeo(0.08, 0.48, 0.56), armorMat, [s * 0.48, 0.44, 0.26], [0, s * -0.22, 0]);
  }

  // Mounted .50 cal M2 heavy MG (Cannon_Barrel)
  const mg = new THREE.Group();
  mg.name = 'Cannon_Barrel';
  mg.position.set(0, 0.56, 0.35);
  addMesh(mg, cache.getBoxGeo(0.18, 0.2, 0.62), darkMetal, [0, 0, 0]);
  addMesh(mg, cache.getCylinderGeo(0.032, 0.042, 1.15, 8), darkMetal, [0, 0.02, 0.85], [Math.PI / 2, 0, 0]);
  // Side ammo box
  addMesh(mg, cache.getBoxGeo(0.24, 0.24, 0.3), armorMat, [0.22, -0.04, 0.04]);

  turret.add(mg);
  root.add(turret);
  pivots.turret = turret;
  pivots.cannonBarrel = mg;
}

/** 3. Racing Powerboat (Sleek V-hull speedboat) */
function buildPowerboat(
  root: THREE.Group,
  cache: SharedAssetCache,
  pivots: AssetPivots,
  paintHex: number
): void {
  const hullMat = cache.getPaint(paintHex, 0.16, 0.95);
  const stripeMat = cache.getPaint(0xd92626, 0.2, 0.88);
  const interiorMat = cache.getPaint(0x23272e, 0.55, 0.15);
  const seatMat = cache.getPaint(0xeaecef, 0.48, 0.2);
  const chromeMat = cache.getMetal(0xd8dde4, 0.16, 0.94);
  const outboardMat = cache.getPaint(0x1b1e24, 0.25, 0.72);
  const glassMat = cache.getGlass(0x101c28, 0.62);

  // V-hull main aft/mid section (waterline at y = 0)
  addMesh(root, cache.getBoxGeo(2.36, 0.78, 5.4), hullMat, [0, 0.28, -1.1]);
  // Lower V-keel chine
  addMesh(root, cache.getBoxGeo(1.75, 0.42, 5.4), hullMat, [0, -0.14, -1.1], [0, 0, Math.PI / 4], [1.0, 1.0, 1.0]);
  // Sharp pointed V-bow (+Z)
  addMesh(root, cache.getCylinderGeo(0.04, 1.18, 3.6, 4), hullMat, [0, 0.34, 3.35], [Math.PI / 2 - 0.05, Math.PI / 4, 0], [1.4, 1.0, 0.58]);
  // Racing bow stripe
  addMesh(root, cache.getBoxGeo(0.56, 0.06, 3.4), stripeMat, [0, 0.72, 2.35], [0.04, 0, 0]);
  // Hull side racing stripes
  for (const s of [1, -1]) {
    addMesh(root, cache.getBoxGeo(0.06, 0.2, 5.3), stripeMat, [s * 1.19, 0.42, -1.0]);
  }

  // Recessed cockpit tub & aft sunpad
  addMesh(root, cache.getBoxGeo(1.88, 0.34, 2.85), interiorMat, [0, 0.54, -0.95]);
  addMesh(root, cache.getBoxGeo(2.1, 0.26, 1.25), seatMat, [0, 0.78, -3.1]);

  // Wraparound tinted aerodynamic windshield
  addMesh(root, cache.getBoxGeo(1.96, 0.46, 0.08), glassMat, [0, 0.94, 0.55], [-0.55, 0, 0], undefined, false);
  for (const s of [1, -1]) {
    addMesh(root, cache.getBoxGeo(0.08, 0.42, 1.45), glassMat, [s * 0.98, 0.9, -0.15], [0, 0, s * 0.14], undefined, false);
    // Chrome deck grab rail
    addMesh(root, cache.getCylinderGeo(0.025, 0.025, 2.2, 6), chromeMat, [s * 0.92, 0.84, 1.9], [Math.PI / 2, 0, 0]);
  }

  // Twin contoured racing bucket seats
  for (const s of [1, -1]) {
    addMesh(root, cache.getBoxGeo(0.56, 0.18, 0.56), seatMat, [s * 0.48, 0.74, -0.75]);
    addMesh(root, cache.getBoxGeo(0.54, 0.68, 0.16), stripeMat, [s * 0.48, 1.06, -1.02], [-0.18, 0, 0]);
  }
  // Aft bench seat
  addMesh(root, cache.getBoxGeo(1.72, 0.2, 0.52), seatMat, [0, 0.74, -1.95]);
  addMesh(root, cache.getBoxGeo(1.72, 0.48, 0.16), seatMat, [0, 0.98, -2.22], [-0.15, 0, 0]);

  // Helm dashboard & SteeringWheel
  addMesh(root, cache.getBoxGeo(1.75, 0.34, 0.45), interiorMat, [0, 0.82, 0.18]);
  addSteeringWheel(root, cache, pivots, [-0.46, 0.92, -0.08], -0.35, 0.18);

  // Twin transom outboard engines with spinning Propeller_L & Propeller_R
  for (const [side, name] of [
    [1, 'Propeller_L'],
    [-1, 'Propeller_R'],
  ] as const) {
    const ex = side * 0.52;
    // Engine cowling
    addMesh(root, cache.getBoxGeo(0.38, 0.72, 0.68), outboardMat, [ex, 0.68, -4.15]);
    addMesh(root, cache.getBoxGeo(0.4, 0.1, 0.69), stripeMat, [ex, 0.84, -4.15]);
    // Lower unit shaft & skeg
    addMesh(root, cache.getBoxGeo(0.14, 0.82, 0.34), outboardMat, [ex, 0.02, -4.08]);
    // Spinning marine propeller
    addMarinePropeller(root, cache, pivots, name, [ex, -0.26, -4.34], 0.24);
  }

  // Wake emitter pivots at waterline
  addWakeEmitter(root, pivots, 'Wake_L', [0.85, 0.0, -4.4]);
  addWakeEmitter(root, pivots, 'Wake_R', [-0.85, 0.0, -4.4]);

  // Bow nav lights (port red, starboard green)
  addMesh(root, cache.getSphereGeo(0.07, 8, 6), cache.getEmissive(0xff2222, 2.0), [0.35, 0.74, 4.3], undefined, undefined, false);
  addMesh(root, cache.getSphereGeo(0.07, 8, 6), cache.getEmissive(0x22ff44, 2.0), [-0.35, 0.74, 4.3], undefined, undefined, false);
}

/** 4. Luxury Yacht (Multi-deck coastal motor cruiser) */
function buildLuxuryYacht(
  root: THREE.Group,
  cache: SharedAssetCache,
  pivots: AssetPivots,
  paintHex: number
): void {
  const hullMat = cache.getPaint(paintHex, 0.16, 0.95);
  const navyMat = cache.getPaint(0x162944, 0.22, 0.85);
  const teakMat = cache.getPaint(0x9b6b3e, 0.68, 0.12);
  const cushionMat = cache.getPaint(0xf4f1ea, 0.75, 0.08);
  const chromeMat = cache.getMetal(0xdce1e8, 0.18, 0.92);
  const glassMat = cache.getGlass(0x111f2e, 0.68);

  // Glossy white main V-hull + navy waterline band
  addMesh(root, cache.getBoxGeo(5.4, 2.15, 14.4), hullMat, [0, 0.78, -1.6]);
  addMesh(root, cache.getBoxGeo(5.46, 0.36, 14.5), navyMat, [0, 0.12, -1.6]);
  // Lower submerged V-keel
  addMesh(root, cache.getBoxGeo(3.6, 0.9, 13.8), navyMat, [0, -0.52, -1.4]);
  // Sharply raked pointed bow (+Z)
  addMesh(root, cache.getCylinderGeo(0.14, 2.68, 6.8, 4), hullMat, [0, 0.92, 8.8], [Math.PI / 2 - 0.08, Math.PI / 4, 0], [1.42, 1.0, 0.56]);

  // Aft teak swim platform at waterline
  addMesh(root, cache.getBoxGeo(5.1, 0.28, 2.1), teakMat, [0, 0.22, -9.65]);

  // Teak foredeck & aft sun deck lounge
  addMesh(root, cache.getBoxGeo(4.8, 0.12, 4.8), teakMat, [0, 1.9, 5.2]);
  addMesh(root, cache.getBoxGeo(4.9, 0.12, 3.8), teakMat, [0, 1.9, -6.9]);
  // Foredeck sunpad cushions
  addMesh(root, cache.getBoxGeo(2.8, 0.22, 2.4), cushionMat, [0, 2.06, 5.4]);
  // Aft sun deck L-lounge sofa & table
  addMesh(root, cache.getBoxGeo(3.4, 0.42, 0.85), cushionMat, [0, 2.16, -8.1]);
  addMesh(root, cache.getBoxGeo(1.4, 0.55, 0.85), teakMat, [0, 2.22, -6.8]);

  // Hull side porthole windows
  for (const s of [1, -1]) {
    addMesh(root, cache.getBoxGeo(0.08, 0.46, 5.2), glassMat, [s * 2.71, 1.15, 0.8], undefined, undefined, false);
    // Stainless steel bow safety rails
    addMesh(root, cache.getCylinderGeo(0.035, 0.035, 6.5, 6), chromeMat, [s * 2.15, 2.52, 6.4], [Math.PI / 2, s * 0.24, 0]);
  }

  // Main deck cabin superstructure
  addMesh(root, cache.getBoxGeo(4.4, 1.85, 8.6), hullMat, [0, 2.82, -0.8]);
  // Swept tinted panoramic main cabin windows (front + sides)
  addMesh(root, cache.getBoxGeo(4.1, 1.18, 0.12), glassMat, [0, 2.95, 3.65], [-0.45, 0, 0], undefined, false);
  for (const s of [1, -1]) {
    addMesh(root, cache.getBoxGeo(0.1, 1.05, 7.6), glassMat, [s * 2.21, 2.92, -0.9], undefined, undefined, false);
  }
  // Aft glass salon sliding doors
  addMesh(root, cache.getBoxGeo(3.2, 1.45, 0.1), glassMat, [0, 2.72, -5.12], undefined, undefined, false);

  // Upper flybridge helm deck
  addMesh(root, cache.getBoxGeo(4.15, 0.24, 6.8), hullMat, [0, 3.82, -1.6]);
  addMesh(root, cache.getBoxGeo(3.85, 0.1, 6.2), teakMat, [0, 3.96, -1.65]);
  // Flybridge coaming + tinted wind deflector
  addMesh(root, cache.getBoxGeo(3.9, 0.65, 0.14), hullMat, [0, 4.25, 1.65], [-0.3, 0, 0]);
  addMesh(root, cache.getBoxGeo(3.7, 0.48, 0.08), glassMat, [0, 4.65, 1.5], [-0.42, 0, 0], undefined, false);
  for (const s of [1, -1]) {
    addMesh(root, cache.getBoxGeo(0.16, 0.56, 6.2), hullMat, [s * 1.98, 4.2, -1.5]);
  }
  // Flybridge helm console + SteeringWheel + lounge seating
  addMesh(root, cache.getBoxGeo(1.8, 0.72, 0.68), hullMat, [0, 4.3, 0.72]);
  addSteeringWheel(root, cache, pivots, [-0.35, 4.62, 0.35], -0.45, 0.22);
  addMesh(root, cache.getBoxGeo(2.8, 0.42, 1.15), cushionMat, [0, 4.22, -3.45]);

  // Iconic swept-back radar arch + satcom dome + mast
  for (const s of [1, -1]) {
    addMesh(root, cache.getBoxGeo(0.32, 2.2, 0.65), hullMat, [s * 1.85, 4.95, -2.05], [-0.34, 0, 0]);
  }
  addMesh(root, cache.getBoxGeo(4.0, 0.26, 0.85), hullMat, [0, 5.95, -2.42]);
  addMesh(root, cache.getSphereGeo(0.42, 12, 8), hullMat, [0, 6.32, -2.42]);
  addMesh(root, cache.getCylinderGeo(0.03, 0.04, 1.25, 6), chromeMat, [0, 6.72, -2.42]);
  // Masthead white anchor light
  addMesh(root, cache.getSphereGeo(0.09, 8, 6), cache.getEmissive(0xffffff, 2.0), [0, 7.38, -2.42], undefined, undefined, false);

  // Twin submerged propeller shafts & spinning Propeller_L / Propeller_R
  for (const [side, name] of [
    [1, 'Propeller_L'],
    [-1, 'Propeller_R'],
  ] as const) {
    const px = side * 1.25;
    addMesh(root, cache.getCylinderGeo(0.07, 0.07, 2.4, 8), chromeMat, [px, -0.78, -6.9], [Math.PI / 2 - 0.14, 0, 0]);
    addMesh(root, cache.getBoxGeo(0.1, 0.68, 0.38), chromeMat, [px, -0.58, -7.85]);
    addMarinePropeller(root, cache, pivots, name, [px, -0.96, -8.15], 0.42);
  }

  // Wake emitter pivots behind aft swim platform
  addWakeEmitter(root, pivots, 'Wake_L', [1.75, 0.0, -10.8]);
  addWakeEmitter(root, pivots, 'Wake_R', [-1.75, 0.0, -10.8]);

  // Port (red) and Starboard (green) navigation lights on superstructure
  addMesh(root, cache.getSphereGeo(0.11, 8, 6), cache.getEmissive(0xff2222, 2.0), [2.26, 3.65, 2.2], undefined, undefined, false);
  addMesh(root, cache.getSphereGeo(0.11, 8, 6), cache.getEmissive(0x22ff44, 2.0), [-2.26, 3.65, 2.2], undefined, undefined, false);
}

const DEFAULT_MILITARY_BOAT_COLORS: Record<MilitaryBoatId, number> = {
  main_battle_tank: 0x595e49,
  military_humvee: 0x6c654d,
  powerboat: 0xf4f6f9,
  luxury_yacht: 0xf7f8fb,
};

export function buildProceduralMilitaryBoat(
  id: MilitaryBoatId,
  cache: SharedAssetCache,
  paintHex?: number
): LoadedVehicleAsset {
  const root = new THREE.Group();
  root.name = `military_boat_${id}`;
  const pivots = createEmptyPivots();
  const color = paintHex ?? DEFAULT_MILITARY_BOAT_COLORS[id];

  switch (id) {
    case 'main_battle_tank':
      buildMainBattleTank(root, cache, pivots, color);
      break;
    case 'military_humvee':
      buildMilitaryHumvee(root, cache, pivots, color);
      break;
    case 'powerboat':
      buildPowerboat(root, cache, pivots, color);
      break;
    case 'luxury_yacht':
      buildLuxuryYacht(root, cache, pivots, color);
      break;
  }

  return {
    id,
    root,
    pivots,
    source: 'procedural',
  };
}
