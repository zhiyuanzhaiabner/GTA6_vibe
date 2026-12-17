import * as THREE from 'three';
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

/** Adds port (+X, red) and starboard (-X, green) wingtip navigation lights. */
function addWingtipNavLights(
  parent: THREE.Object3D,
  cache: SharedAssetCache,
  xOffset: number,
  y: number,
  z: number,
  radius = 0.12
): void {
  const geo = cache.getSphereGeo(radius, 8, 6);
  const redMat = cache.getEmissive(0xff2222, 2.2);
  const greenMat = cache.getEmissive(0x22ff44, 2.2);

  const port = new THREE.Mesh(geo, redMat);
  port.name = 'NavLight_L';
  port.position.set(xOffset, y, z);
  parent.add(port);

  const starboard = new THREE.Mesh(geo, greenMat);
  starboard.name = 'NavLight_R';
  starboard.position.set(-xOffset, y, z);
  parent.add(starboard);
}

/** Builds a tricycle landing gear strut + rubber wheel resting cleanly at y = 0. */
function addGearStrut(
  parent: THREE.Object3D,
  cache: SharedAssetCache,
  x: number,
  z: number,
  topY: number,
  wheelRadius: number,
  wheelWidth: number,
  dualWheel = false
): void {
  const strutMat = cache.getMetal(0x555c66, 0.35, 0.8);
  const rubberMat = cache.getRubber();
  const rimMat = cache.getMetal(0xadb5bd, 0.25, 0.85);

  const strutH = Math.max(0.2, topY - wheelRadius);
  addMesh(
    parent,
    cache.getCylinderGeo(wheelWidth * 0.22, wheelWidth * 0.2, strutH, 8),
    strutMat,
    [x, wheelRadius + strutH * 0.5, z]
  );

  const wheelGeo = cache.getCylinderGeo(wheelRadius, wheelRadius, wheelWidth, 12);
  const rimGeo = cache.getCylinderGeo(wheelRadius * 0.55, wheelRadius * 0.55, wheelWidth * 1.04, 10);

  if (dualWheel) {
    const spread = wheelWidth * 0.72;
    for (const dx of [-spread, spread]) {
      addMesh(parent, wheelGeo, rubberMat, [x + dx, wheelRadius, z], [0, 0, Math.PI / 2]);
      addMesh(parent, rimGeo, rimMat, [x + dx, wheelRadius, z], [0, 0, Math.PI / 2], undefined, false);
    }
  } else {
    addMesh(parent, wheelGeo, rubberMat, [x, wheelRadius, z], [0, 0, Math.PI / 2]);
    addMesh(parent, rimGeo, rimMat, [x, wheelRadius, z], [0, 0, Math.PI / 2], undefined, false);
  }
}

/** Builds a jet afterburner pivot with metallic shroud and glowing plasma core. */
function addAfterburner(
  parent: THREE.Object3D,
  cache: SharedAssetCache,
  pivots: AssetPivots,
  name: string,
  pos: [number, number, number],
  radius: number,
  length: number,
  rectangular = false
): THREE.Group {
  const group = new THREE.Group();
  group.name = name;
  group.position.set(pos[0], pos[1], pos[2]);

  const nozzleMat = cache.getMetal(0x282c32, 0.32, 0.9);
  const flameOuterMat = cache.getEmissive(0xff6b1a, 2.0);
  const flameCoreMat = cache.getEmissive(0x7cc8ff, 2.4);

  if (rectangular) {
    addMesh(group, cache.getBoxGeo(radius * 2.1, radius * 1.2, length * 0.55), nozzleMat, [0, 0, 0]);
    addMesh(
      group,
      cache.getBoxGeo(radius * 1.55, radius * 0.72, length * 0.65),
      flameOuterMat,
      [0, 0, -length * 0.35],
      undefined,
      undefined,
      false
    );
    addMesh(
      group,
      cache.getBoxGeo(radius * 0.9, radius * 0.42, length * 0.45),
      flameCoreMat,
      [0, 0, -length * 0.28],
      undefined,
      undefined,
      false
    );
  } else {
    addMesh(
      group,
      cache.getCylinderGeo(radius * 0.88, radius, length * 0.55, 12),
      nozzleMat,
      [0, 0, 0],
      [Math.PI / 2, 0, 0]
    );
    addMesh(
      group,
      cache.getCylinderGeo(radius * 0.15, radius * 0.68, length * 0.85, 10),
      flameOuterMat,
      [0, 0, -length * 0.48],
      [Math.PI / 2, 0, 0],
      undefined,
      false
    );
    addMesh(
      group,
      cache.getCylinderGeo(radius * 0.08, radius * 0.4, length * 0.55, 10),
      flameCoreMat,
      [0, 0, -length * 0.34],
      [Math.PI / 2, 0, 0],
      undefined,
      false
    );
  }

  parent.add(group);
  pivots.afterburners.push(group);
  return group;
}

/** Builds a multi-blade propeller hub rotating around the local Z axis. */
function addPropellerPivot(
  parent: THREE.Object3D,
  cache: SharedAssetCache,
  pivots: AssetPivots,
  name: string,
  pos: [number, number, number],
  bladeRadius: number,
  bladeCount: number,
  spinnerColor = 0x2a2e35
): THREE.Group {
  const pivot = new THREE.Group();
  pivot.name = name;
  pivot.position.set(pos[0], pos[1], pos[2]);

  const spinnerMat = cache.getMetal(spinnerColor, 0.25, 0.8);
  const bladeMat = cache.getMetal(0x1f2329, 0.4, 0.6);
  const tipMat = cache.getEmissive(0xf4c430, 1.0);

  // Cone spinner pointing +Z
  addMesh(
    pivot,
    cache.getCylinderGeo(0.02, bladeRadius * 0.16, bladeRadius * 0.34, 10),
    spinnerMat,
    [0, 0, bladeRadius * 0.12],
    [Math.PI / 2, 0, 0]
  );

  const bladeGeo = cache.getBoxGeo(bladeRadius * 0.13, bladeRadius * 0.92, 0.03);
  const tipGeo = cache.getBoxGeo(bladeRadius * 0.132, bladeRadius * 0.12, 0.034);

  for (let i = 0; i < bladeCount; i++) {
    const angle = (i / bladeCount) * Math.PI * 2;
    const holder = new THREE.Group();
    holder.rotation.z = angle;

    const blade = new THREE.Mesh(bladeGeo, bladeMat);
    blade.position.set(0, bladeRadius * 0.52, 0);
    blade.rotation.y = 0.24;
    blade.castShadow = true;
    holder.add(blade);

    const tip = new THREE.Mesh(tipGeo, tipMat);
    tip.position.set(0, bladeRadius * 0.93, 0);
    tip.rotation.y = 0.24;
    holder.add(tip);

    pivot.add(holder);
  }

  parent.add(pivot);
  pivots.propellers.push(pivot);
  return pivot;
}

/** 1. Stealth Fighter (F-22 Raptor style) */
function buildStealthFighter(root: THREE.Group, cache: SharedAssetCache, pivots: AssetPivots, paintHex: number): void {
  const bodyMat = cache.getPaint(paintHex, 0.42, 0.25);
  const darkMat = cache.getMetal(0x2b313a, 0.45, 0.72);
  const glassMat = cache.getGlass(0x3a3216, 0.62); // gold-tinted stealth canopy

  const yBase = 1.65;

  // Chined fuselage core
  addMesh(root, cache.getBoxGeo(2.3, 0.92, 9.2), bodyMat, [0, yBase, -0.4]);
  // Tapered angular nose
  addMesh(root, cache.getCylinderGeo(0.08, 1.05, 4.8, 4), bodyMat, [0, yBase - 0.04, 6.4], [Math.PI / 2, Math.PI / 4, 0], [1.15, 1.0, 0.52]);
  // Dorsal spine
  addMesh(root, cache.getBoxGeo(1.35, 0.42, 6.4), bodyMat, [0, yBase + 0.54, -1.6]);

  // Caret side intakes
  for (const s of [1, -1]) {
    addMesh(root, cache.getBoxGeo(0.75, 0.68, 3.6), bodyMat, [s * 1.25, yBase - 0.08, 1.4], [0, s * -0.06, 0]);
    addMesh(root, cache.getBoxGeo(0.55, 0.5, 0.2), darkMat, [s * 1.28, yBase - 0.08, 3.22], [0, s * -0.18, 0]);
  }

  // Swept diamond main wings
  for (const s of [1, -1]) {
    addMesh(root, cache.getBoxGeo(4.8, 0.14, 3.6), bodyMat, [s * 3.1, yBase - 0.06, -0.9], [0, s * -0.44, 0]);
    addMesh(root, cache.getBoxGeo(3.6, 0.12, 2.2), bodyMat, [s * 4.5, yBase - 0.06, -2.0], [0, s * -0.25, 0]);
  }

  // Horizontal stabilators
  for (const s of [1, -1]) {
    addMesh(root, cache.getBoxGeo(2.6, 0.1, 1.85), bodyMat, [s * 2.15, yBase - 0.04, -5.2], [0, s * -0.35, 0]);
  }

  // Canted twin vertical tails
  for (const s of [1, -1]) {
    addMesh(root, cache.getBoxGeo(0.12, 2.2, 2.3), bodyMat, [s * 1.48, yBase + 1.15, -4.65], [-0.24, 0, s * -0.44]);
  }

  // Bubble canopy
  addMesh(root, cache.getSphereGeo(0.88, 14, 10), glassMat, [0, yBase + 0.52, 2.55], undefined, [0.82, 0.65, 2.45], false);
  // Cockpit interior frame
  addMesh(root, cache.getBoxGeo(0.95, 0.35, 2.4), darkMat, [0, yBase + 0.35, 2.5]);

  // Twin rectangular 2D thrust-vectoring afterburners
  addAfterburner(root, cache, pivots, 'Afterburner_L', [0.68, yBase - 0.02, -5.35], 0.42, 1.5, true);
  addAfterburner(root, cache, pivots, 'Afterburner_R', [-0.68, yBase - 0.02, -5.35], 0.42, 1.5, true);

  // Tricycle landing gear
  addGearStrut(root, cache, 0, 4.4, yBase - 0.4, 0.34, 0.24);
  addGearStrut(root, cache, 1.75, -1.5, yBase - 0.35, 0.42, 0.3);
  addGearStrut(root, cache, -1.75, -1.5, yBase - 0.35, 0.42, 0.3);

  addWingtipNavLights(root, cache, 6.25, yBase - 0.04, -2.55, 0.11);
}

/** 2. VTOL Jump Jet (F-35B / Harrier style) */
function buildVtolJumpjet(root: THREE.Group, cache: SharedAssetCache, pivots: AssetPivots, paintHex: number): void {
  const bodyMat = cache.getPaint(paintHex, 0.4, 0.28);
  const darkMat = cache.getMetal(0x232830, 0.45, 0.78);
  const louverMat = cache.getMetal(0x4c545e, 0.35, 0.85);
  const glassMat = cache.getGlass(0x182534, 0.58);

  const yBase = 1.6;

  // Compact muscular fuselage
  addMesh(root, cache.getBoxGeo(2.05, 1.05, 8.2), bodyMat, [0, yBase, -0.2]);
  // Pointed chined nose
  addMesh(root, cache.getCylinderGeo(0.08, 0.96, 4.1, 4), bodyMat, [0, yBase - 0.04, 5.75], [Math.PI / 2, Math.PI / 4, 0], [1.1, 1.0, 0.56]);

  // Dorsal lift-fan bay & raised VTOL hatch behind cockpit
  addMesh(root, cache.getCylinderGeo(0.68, 0.68, 0.22, 14), darkMat, [0, yBase + 0.5, 0.35]);
  for (let i = -2; i <= 2; i++) {
    addMesh(root, cache.getBoxGeo(1.15, 0.06, 0.14), louverMat, [0, yBase + 0.62, 0.35 + i * 0.22], [0.22, 0, 0]);
  }
  // Open dorsal lift-fan door angled up
  addMesh(root, cache.getBoxGeo(1.25, 0.08, 1.15), bodyMat, [0, yBase + 0.92, 1.08], [0.58, 0, 0]);

  // Side intakes
  for (const s of [1, -1]) {
    addMesh(root, cache.getBoxGeo(0.66, 0.72, 3.2), bodyMat, [s * 1.15, yBase - 0.05, 1.1]);
    addMesh(root, cache.getBoxGeo(0.5, 0.56, 0.18), darkMat, [s * 1.18, yBase - 0.05, 2.72]);
  }

  // Swept compact wings
  for (const s of [1, -1]) {
    addMesh(root, cache.getBoxGeo(4.2, 0.14, 2.85), bodyMat, [s * 2.85, yBase - 0.02, -0.75], [0, s * -0.36, 0]);
    // Underwing hardpoints
    addMesh(root, cache.getBoxGeo(0.14, 0.32, 1.25), darkMat, [s * 2.7, yBase - 0.26, -0.75]);
  }

  // Twin canted vertical tails + horizontal tailplanes
  for (const s of [1, -1]) {
    addMesh(root, cache.getBoxGeo(0.11, 1.85, 1.8), bodyMat, [s * 1.08, yBase + 0.98, -4.15], [-0.22, 0, s * -0.34]);
    addMesh(root, cache.getBoxGeo(2.0, 0.1, 1.5), bodyMat, [s * 1.75, yBase - 0.04, -4.35], [0, s * -0.3, 0]);
  }

  // Canopy
  addMesh(root, cache.getSphereGeo(0.76, 14, 10), glassMat, [0, yBase + 0.56, 2.45], undefined, [0.85, 0.68, 2.1], false);

  // Single large vectoring Afterburner_Main
  addAfterburner(root, cache, pivots, 'Afterburner_Main', [0, yBase - 0.04, -4.65], 0.58, 1.65, false);

  // Tricycle landing gear
  addGearStrut(root, cache, 0, 3.8, yBase - 0.42, 0.32, 0.22);
  addGearStrut(root, cache, 1.55, -1.1, yBase - 0.4, 0.38, 0.28);
  addGearStrut(root, cache, -1.55, -1.1, yBase - 0.4, 0.38, 0.28);

  addWingtipNavLights(root, cache, 4.95, yBase - 0.02, -1.65, 0.11);
}

/** 3. Carrier Fighter (F/A-18 Super Hornet style) */
function buildCarrierFighter(root: THREE.Group, cache: SharedAssetCache, pivots: AssetPivots, paintHex: number): void {
  const bodyMat = cache.getPaint(paintHex, 0.36, 0.35);
  const accentMat = cache.getPaint(0x283242, 0.38, 0.3);
  const darkMat = cache.getMetal(0x24282e, 0.4, 0.8);
  const missileMat = cache.getPaint(0xe8ecf0, 0.3, 0.4);
  const glassMat = cache.getGlass(0x162636, 0.56);

  const yBase = 1.65;

  // Main fuselage
  addMesh(root, cache.getCylinderGeo(0.75, 0.92, 9.8, 10), bodyMat, [0, yBase, -0.3], [Math.PI / 2, 0, 0], [1.22, 1.0, 0.78]);
  // Radome nose
  addMesh(root, cache.getCylinderGeo(0.06, 0.72, 4.2, 10), bodyMat, [0, yBase - 0.05, 6.6], [Math.PI / 2, 0, 0], [1.05, 1.0, 0.85]);

  // Iconic Leading-Edge Extensions (LEX) sweeping forward along the cockpit
  for (const s of [1, -1]) {
    addMesh(root, cache.getBoxGeo(1.05, 0.14, 4.4), bodyMat, [s * 1.15, yBase + 0.12, 1.65], [0, s * 0.14, 0]);
    // Rectangular side intakes beneath LEX
    addMesh(root, cache.getBoxGeo(0.78, 0.68, 3.8), bodyMat, [s * 1.18, yBase - 0.22, 0.4]);
    addMesh(root, cache.getBoxGeo(0.62, 0.52, 0.18), darkMat, [s * 1.18, yBase - 0.22, 2.32]);
  }

  // Mid-mounted swept wings + wingtip missile rails + 4 underwing missile pylons
  for (const s of [1, -1]) {
    addMesh(root, cache.getBoxGeo(5.1, 0.13, 2.35), bodyMat, [s * 3.45, yBase + 0.04, -1.15], [0, s * -0.22, 0]);
    // Wingtip Sidewinder launch rail & missile
    addMesh(root, cache.getBoxGeo(0.14, 0.18, 2.3), darkMat, [s * 6.08, yBase + 0.04, -1.7]);
    addMesh(root, cache.getCylinderGeo(0.06, 0.06, 2.4, 8), missileMat, [s * 6.22, yBase + 0.04, -1.65], [Math.PI / 2, 0, 0]);

    // 2 underwing pylons + ordnance per wing
    for (const px of [2.45, 4.05]) {
      addMesh(root, cache.getBoxGeo(0.12, 0.34, 1.45), darkMat, [s * px, yBase - 0.2, -1.1]);
      addMesh(root, cache.getCylinderGeo(0.11, 0.11, 2.2, 8), missileMat, [s * px, yBase - 0.42, -1.0], [Math.PI / 2, 0, 0]);
      addMesh(root, cache.getCylinderGeo(0.02, 0.11, 0.45, 8), darkMat, [s * px, yBase - 0.42, 0.32], [Math.PI / 2, 0, 0]);
    }
  }

  // Twin canted rudders (with dark squadron tailband)
  for (const s of [1, -1]) {
    addMesh(root, cache.getBoxGeo(0.11, 2.15, 1.9), bodyMat, [s * 1.15, yBase + 1.15, -4.2], [-0.2, 0, s * -0.32]);
    addMesh(root, cache.getBoxGeo(0.13, 0.36, 1.65), accentMat, [s * 1.45, yBase + 1.95, -4.55], [-0.2, 0, s * -0.32]);
    // Horizontal stabilators
    addMesh(root, cache.getBoxGeo(2.3, 0.1, 1.45), bodyMat, [s * 1.95, yBase - 0.06, -5.25], [0, s * -0.28, 0]);
  }

  // Arrestor tailhook
  addMesh(root, cache.getCylinderGeo(0.05, 0.05, 1.8, 6), darkMat, [0, yBase - 0.56, -4.8], [1.28, 0, 0]);

  // Bubble canopy
  addMesh(root, cache.getSphereGeo(0.76, 14, 10), glassMat, [0, yBase + 0.62, 3.15], undefined, [0.78, 0.66, 2.35], false);

  // Twin circular afterburners
  addAfterburner(root, cache, pivots, 'Afterburner_L', [0.56, yBase - 0.06, -5.35], 0.42, 1.5, false);
  addAfterburner(root, cache, pivots, 'Afterburner_R', [-0.56, yBase - 0.06, -5.35], 0.42, 1.5, false);

  // Heavy carrier tricycle gear (dual nose wheel)
  addGearStrut(root, cache, 0, 4.9, yBase - 0.4, 0.3, 0.2, true);
  addGearStrut(root, cache, 1.65, -1.35, yBase - 0.35, 0.42, 0.3);
  addGearStrut(root, cache, -1.65, -1.35, yBase - 0.35, 0.42, 0.3);

  addWingtipNavLights(root, cache, 6.26, yBase + 0.08, -1.7, 0.11);
}

/** 4. Commercial Twin-Aisle Airliner */
function buildAirliner(root: THREE.Group, cache: SharedAssetCache, pivots: AssetPivots, paintHex: number): void {
  const bodyMat = cache.getPaint(paintHex, 0.2, 0.85);
  const liveryMat = cache.getPaint(0x164a9a, 0.24, 0.78);
  const wingMat = cache.getPaint(0xd8dde4, 0.28, 0.5);
  const metalMat = cache.getMetal(0x9aa2ac, 0.26, 0.88);
  const darkMat = cache.getMetal(0x1e2229, 0.45, 0.7);
  const glassMat = cache.getGlass(0x121e2b, 0.72);

  const yBase = 3.5;

  // Widebody cylindrical fuselage
  addMesh(root, cache.getCylinderGeo(2.05, 2.05, 22.0, 16), bodyMat, [0, yBase, 0.5], [Math.PI / 2, 0, 0]);
  // Rounded nose radome
  addMesh(root, cache.getSphereGeo(2.05, 14, 10), bodyMat, [0, yBase - 0.08, 11.5], undefined, [1.0, 0.94, 1.95]);
  // Tapered tailcone
  addMesh(root, cache.getCylinderGeo(2.05, 0.45, 7.6, 14), bodyMat, [0, yBase + 0.25, -14.2], [Math.PI / 2 - 0.06, 0, 0]);
  // Livery belly stripe
  addMesh(root, cache.getCylinderGeo(2.07, 2.07, 21.2, 16), liveryMat, [0, yBase - 0.02, 0.5], [Math.PI / 2, 0, 0], [1.0, 1.0, 0.35]);

  // Cockpit wraparound windshield
  addMesh(root, cache.getCylinderGeo(1.62, 1.78, 1.15, 12), glassMat, [0, yBase + 0.55, 12.15], [0.22, 0, 0], [1.0, 0.55, 0.85], false);

  // Side passenger window strips
  for (const s of [1, -1]) {
    addMesh(root, cache.getBoxGeo(0.08, 0.42, 18.8), glassMat, [s * 2.02, yBase + 0.45, 0.6], undefined, undefined, false);
  }

  // Swept widebody wings + upturned blended winglets
  for (const s of [1, -1]) {
    addMesh(root, cache.getBoxGeo(13.8, 0.38, 4.4), wingMat, [s * 7.6, yBase - 0.82, -0.8], [0, s * -0.44, s * 0.07]);
    // Blended winglet
    addMesh(root, cache.getBoxGeo(0.18, 2.2, 1.65), liveryMat, [s * 14.3, yBase + 0.55, -4.05], [-0.22, 0, s * -0.22]);

    // Underwing high-bypass turbofan pod
    const engX = s * 5.6;
    const engY = yBase - 1.78;
    const engZ = 1.15;
    // Pylon
    addMesh(root, cache.getBoxGeo(0.38, 1.05, 2.6), wingMat, [engX, yBase - 1.12, 0.4]);
    // Nacelle cowling
    addMesh(root, cache.getCylinderGeo(1.08, 1.02, 3.8, 14), bodyMat, [engX, engY, engZ], [Math.PI / 2, 0, 0]);
    // Metallic lip & dark fan face
    addMesh(root, cache.getCylinderGeo(1.09, 1.09, 0.3, 14), metalMat, [engX, engY, engZ + 1.85], [Math.PI / 2, 0, 0]);
    addMesh(root, cache.getCylinderGeo(0.95, 0.95, 0.14, 12), darkMat, [engX, engY, engZ + 1.88], [Math.PI / 2, 0, 0]);
    // Exhaust cone
    addMesh(root, cache.getCylinderGeo(0.68, 0.35, 1.2, 12), metalMat, [engX, engY, engZ - 2.3], [Math.PI / 2, 0, 0]);
  }

  // Tall swept vertical tailfin
  addMesh(root, cache.getBoxGeo(0.36, 6.2, 4.6), liveryMat, [0, yBase + 4.05, -14.1], [-0.42, 0, 0]);
  // Horizontal stabilizers
  for (const s of [1, -1]) {
    addMesh(root, cache.getBoxGeo(5.6, 0.22, 2.3), wingMat, [s * 3.1, yBase + 0.62, -14.8], [0, s * -0.38, s * 0.08]);
  }

  // Tall tricycle landing gear (dual wheels)
  addGearStrut(root, cache, 0, 10.2, yBase - 1.5, 0.48, 0.28, true);
  addGearStrut(root, cache, 3.4, -0.8, yBase - 1.2, 0.62, 0.36, true);
  addGearStrut(root, cache, -3.4, -0.8, yBase - 1.2, 0.62, 0.36, true);

  // Nose landing headlight
  const noseLight = addMesh(root, cache.getSphereGeo(0.18, 8, 6), cache.getEmissive(0xfff6dc, 2.2), [0, yBase - 1.9, 10.5], undefined, undefined, false);
  noseLight.name = 'Headlight_L';
  pivots.headlights.push(noseLight);

  addWingtipNavLights(root, cache, 14.4, yBase - 0.15, -3.95, 0.18);
}

/** 5. Business Jet (Gulfstream / Learjet style) */
function buildBusinessJet(root: THREE.Group, cache: SharedAssetCache, pivots: AssetPivots, paintHex: number): void {
  const bodyMat = cache.getPaint(paintHex, 0.18, 0.9);
  const trimMat = cache.getPaint(0x1d3557, 0.24, 0.82);
  const goldMat = cache.getMetal(0xd4af37, 0.25, 0.85);
  const darkMat = cache.getMetal(0x20252c, 0.4, 0.78);
  const glassMat = cache.getGlass(0x131f2e, 0.68);

  const yBase = 1.95;

  // Slender cylindrical fuselage
  addMesh(root, cache.getCylinderGeo(0.96, 0.96, 11.4, 14), bodyMat, [0, yBase, 0.2], [Math.PI / 2, 0, 0]);
  // Sharp pointed nose
  addMesh(root, cache.getCylinderGeo(0.06, 0.96, 3.8, 14), bodyMat, [0, yBase - 0.06, 7.8], [Math.PI / 2, 0, 0]);
  // Tapered tailcone
  addMesh(root, cache.getCylinderGeo(0.96, 0.22, 4.2, 12), bodyMat, [0, yBase + 0.1, -7.5], [Math.PI / 2 - 0.05, 0, 0]);
  // Gold cheatline accent
  for (const s of [1, -1]) {
    addMesh(root, cache.getBoxGeo(0.06, 0.12, 11.8), goldMat, [s * 0.95, yBase - 0.05, 0.2]);
  }

  // Swept cockpit glass
  addMesh(root, cache.getSphereGeo(0.84, 12, 8), glassMat, [0, yBase + 0.34, 6.15], undefined, [0.92, 0.56, 1.55], false);

  // Iconic oval cabin windows (5 per side)
  const winGeo = cache.getSphereGeo(0.22, 10, 8);
  for (const s of [1, -1]) {
    for (let i = 0; i < 5; i++) {
      addMesh(root, winGeo, glassMat, [s * 0.91, yBase + 0.2, 3.6 - i * 1.45], undefined, [0.3, 0.85, 1.25], false);
    }
  }

  // Sleek swept low wings + upturned winglets
  for (const s of [1, -1]) {
    addMesh(root, cache.getBoxGeo(6.8, 0.18, 2.2), bodyMat, [s * 3.8, yBase - 0.55, -0.65], [0, s * -0.4, s * 0.05]);
    addMesh(root, cache.getBoxGeo(0.12, 1.15, 0.95), trimMat, [s * 7.15, yBase + 0.1, -2.15], [-0.2, 0, s * -0.18]);
  }

  // Twin rear fuselage-mounted turbofan engines
  for (const s of [1, -1]) {
    const ex = s * 1.48;
    const ey = yBase + 0.22;
    const ez = -4.65;
    addMesh(root, cache.getBoxGeo(0.8, 0.16, 1.1), bodyMat, [s * 1.05, ey, ez]);
    addMesh(root, cache.getCylinderGeo(0.48, 0.44, 2.7, 12), trimMat, [ex, ey, ez], [Math.PI / 2, 0, 0]);
    addMesh(root, cache.getCylinderGeo(0.42, 0.42, 0.14, 10), darkMat, [ex, ey, ez + 1.35], [Math.PI / 2, 0, 0]);
    addMesh(root, cache.getCylinderGeo(0.34, 0.22, 0.55, 10), darkMat, [ex, ey, ez - 1.5], [Math.PI / 2, 0, 0]);
  }

  // Swept T-Tail
  addMesh(root, cache.getBoxGeo(0.2, 3.1, 2.35), trimMat, [0, yBase + 2.05, -7.25], [-0.45, 0, 0]);
  addMesh(root, cache.getBoxGeo(5.1, 0.15, 1.2), bodyMat, [0, yBase + 3.45, -8.05]);

  // Low tricycle gear
  addGearStrut(root, cache, 0, 6.2, yBase - 0.72, 0.26, 0.2);
  addGearStrut(root, cache, 1.65, -0.7, yBase - 0.65, 0.34, 0.26);
  addGearStrut(root, cache, -1.65, -0.7, yBase - 0.65, 0.34, 0.26);

  const noseLight = addMesh(root, cache.getSphereGeo(0.12, 8, 6), cache.getEmissive(0xfff6dc, 2.0), [0, yBase - 0.88, 6.4], undefined, undefined, false);
  noseLight.name = 'Headlight_L';
  pivots.headlights.push(noseLight);

  addWingtipNavLights(root, cache, 7.22, yBase - 0.32, -2.1, 0.11);
}

/** 6. Stunt Plane (Extra 300 aerobatic prop plane) */
function buildStuntPlane(root: THREE.Group, cache: SharedAssetCache, pivots: AssetPivots, paintHex: number): void {
  const bodyMat = cache.getPaint(paintHex, 0.2, 0.88);
  const stripeMat = cache.getPaint(0xf8f9fa, 0.22, 0.82);
  const darkMat = cache.getMetal(0x23272e, 0.4, 0.75);
  const glassMat = cache.getGlass(0x1a2838, 0.54);

  const yBase = 1.25;

  // Forward cowling + tapered aft fuselage
  addMesh(root, cache.getBoxGeo(0.92, 0.88, 2.2), bodyMat, [0, yBase, 1.75]);
  addMesh(root, cache.getCylinderGeo(0.46, 0.16, 4.4, 8), bodyMat, [0, yBase - 0.04, -1.5], [Math.PI / 2, Math.PI / 8, 0], [1.0, 1.0, 1.15]);
  // Racing white side stripe
  addMesh(root, cache.getBoxGeo(0.96, 0.18, 2.15), stripeMat, [0, yBase + 0.02, 1.75]);

  // Engine intake & twin side exhausts
  addMesh(root, cache.getBoxGeo(0.68, 0.32, 0.14), darkMat, [0, yBase - 0.14, 2.86]);
  for (const s of [1, -1]) {
    addMesh(root, cache.getCylinderGeo(0.05, 0.05, 0.65, 6), darkMat, [s * 0.46, yBase - 0.34, 1.7], [Math.PI / 2 - 0.25, 0, 0]);
  }

  // Nimble mid-mounted aerobatic wings
  addMesh(root, cache.getBoxGeo(7.8, 0.14, 1.38), bodyMat, [0, yBase - 0.05, 0.65]);
  // High-contrast wingtip racing stripes
  for (const s of [1, -1]) {
    addMesh(root, cache.getBoxGeo(0.7, 0.15, 1.39), stripeMat, [s * 3.1, yBase - 0.05, 0.65]);
  }

  // Teardrop bubble canopy
  addMesh(root, cache.getSphereGeo(0.46, 12, 10), glassMat, [0, yBase + 0.42, 0.15], undefined, [0.92, 0.82, 2.45], false);

  // Tail empennage
  addMesh(root, cache.getBoxGeo(0.1, 1.35, 1.15), bodyMat, [0, yBase + 0.64, -3.2], [-0.22, 0, 0]);
  addMesh(root, cache.getBoxGeo(2.55, 0.1, 0.85), stripeMat, [0, yBase + 0.08, -3.15]);

  // Spinning nose Propeller pivot
  addPropellerPivot(root, cache, pivots, 'Propeller', [0, yBase + 0.02, 2.95], 1.05, 3, paintHex);

  // Taildragger landing gear with streamlined wheel spats
  const rubberMat = cache.getRubber();
  for (const s of [1, -1]) {
    // Swept spring-steel gear leg
    addMesh(root, cache.getBoxGeo(0.1, 1.1, 0.16), darkMat, [s * 0.68, yBase * 0.56, 1.15], [0, 0, s * -0.36]);
    // Wheel spat (fairing) + tire resting at y = 0
    addMesh(root, cache.getSphereGeo(0.22, 10, 8), bodyMat, [s * 0.95, 0.24, 1.15], undefined, [0.55, 0.8, 2.1]);
    addMesh(root, cache.getCylinderGeo(0.2, 0.2, 0.16, 10), rubberMat, [s * 0.95, 0.2, 1.15], [0, 0, Math.PI / 2]);
  }
  // Small tailwheel
  addGearStrut(root, cache, 0, -3.45, yBase - 0.25, 0.12, 0.09);

  addWingtipNavLights(root, cache, 3.92, yBase - 0.04, 0.95, 0.08);
}

/** 7. Cargo Turboprop (C-130 Hercules style) */
function buildCargoTurboprop(root: THREE.Group, cache: SharedAssetCache, pivots: AssetPivots, paintHex: number): void {
  const bodyMat = cache.getPaint(paintHex, 0.52, 0.18);
  const darkMat = cache.getMetal(0x282d33, 0.45, 0.72);
  const glassMat = cache.getGlass(0x162430, 0.62);

  const yBase = 2.65;

  // High-volume cylindrical/boxy transport fuselage
  addMesh(root, cache.getCylinderGeo(1.75, 1.75, 14.5, 14), bodyMat, [0, yBase, 0.6], [Math.PI / 2, 0, 0], [1.05, 1.0, 1.0]);
  // Rounded flight-deck nose
  addMesh(root, cache.getSphereGeo(1.75, 12, 10), bodyMat, [0, yBase - 0.1, 7.85], undefined, [1.02, 0.94, 1.55]);
  // Upswept rear cargo ramp fuselage section
  addMesh(root, cache.getCylinderGeo(1.72, 0.72, 7.2, 12), bodyMat, [0, yBase + 0.65, -9.9], [Math.PI / 2 - 0.18, 0, 0]);
  // Rear cargo ramp seam accent
  addMesh(root, cache.getBoxGeo(2.1, 0.16, 3.6), darkMat, [0, yBase - 0.85, -7.8], [-0.3, 0, 0]);

  // Lower fuselage landing-gear sponson pods
  for (const s of [1, -1]) {
    addMesh(root, cache.getBoxGeo(0.75, 1.1, 6.2), bodyMat, [s * 1.92, yBase - 0.95, -0.4]);
  }

  // Greenhouse cockpit windshield
  addMesh(root, cache.getBoxGeo(2.25, 0.62, 1.45), glassMat, [0, yBase + 0.65, 8.65], [0.28, 0, 0], undefined, false);

  // High-mounted straight/tapered wings
  addMesh(root, cache.getBoxGeo(27.0, 0.42, 3.4), bodyMat, [0, yBase + 1.52, 0.6]);

  // 4 turboprop engine nacelles + spinning propellers
  const enginePositions: Array<{ name: string; x: number; z: number }> = [
    { name: 'Propeller_L', x: 4.5, z: 3.65 },
    { name: 'Propeller_R', x: -4.5, z: 3.65 },
    { name: 'Propeller_L2', x: 8.6, z: 3.45 },
    { name: 'Propeller_R2', x: -8.6, z: 3.45 },
  ];

  for (const eng of enginePositions) {
    addMesh(root, cache.getCylinderGeo(0.52, 0.48, 3.4, 10), bodyMat, [eng.x, yBase + 1.15, eng.z - 1.55], [Math.PI / 2, 0, 0]);
    addMesh(root, cache.getBoxGeo(0.5, 0.28, 0.4), darkMat, [eng.x, yBase + 0.72, eng.z - 0.25]);
    addPropellerPivot(root, cache, pivots, eng.name, [eng.x, yBase + 1.15, eng.z + 0.25], 1.75, 4, 0x22262c);
  }

  // Tall broad vertical tailfin + horizontal stabilizer
  addMesh(root, cache.getBoxGeo(0.32, 5.4, 3.6), bodyMat, [0, yBase + 4.15, -11.8], [-0.18, 0, 0]);
  addMesh(root, cache.getBoxGeo(9.6, 0.22, 1.95), bodyMat, [0, yBase + 1.65, -12.1]);

  // Rugged tricycle gear (nose + tandem pod main wheels)
  addGearStrut(root, cache, 0, 7.2, yBase - 1.35, 0.42, 0.26, true);
  addGearStrut(root, cache, 1.95, 0.5, yBase - 1.3, 0.55, 0.36);
  addGearStrut(root, cache, -1.95, 0.5, yBase - 1.3, 0.55, 0.36);
  addGearStrut(root, cache, 1.95, -1.2, yBase - 1.3, 0.55, 0.36);
  addGearStrut(root, cache, -1.95, -1.2, yBase - 1.3, 0.55, 0.36);

  addWingtipNavLights(root, cache, 13.55, yBase + 1.52, 1.35, 0.16);
}

/** 8. Attack Helicopter (AH-64 Apache / Valkyrie gunship) */
function buildAttackHeli(root: THREE.Group, cache: SharedAssetCache, pivots: AssetPivots, paintHex: number): void {
  const bodyMat = cache.getPaint(paintHex, 0.55, 0.14);
  const darkMat = cache.getMetal(0x21252a, 0.45, 0.78);
  const ordnanceMat = cache.getMetal(0x3a4036, 0.5, 0.6);
  const glassMat = cache.getGlass(0x14222c, 0.58);

  const yBase = 1.65;

  // Angular gunship fuselage
  addMesh(root, cache.getBoxGeo(1.45, 1.35, 5.4), bodyMat, [0, yBase, 0.2]);
  // Forward stepped nose
  addMesh(root, cache.getBoxGeo(1.18, 0.85, 2.4), bodyMat, [0, yBase - 0.15, 3.85]);

  // Tandem glass cockpit canopy (front gunner + raised rear pilot)
  addMesh(root, cache.getBoxGeo(1.16, 0.72, 1.8), glassMat, [0, yBase + 0.56, 3.25], [0.22, 0, 0], undefined, false);
  addMesh(root, cache.getBoxGeo(1.26, 0.86, 2.2), glassMat, [0, yBase + 0.85, 1.45], [-0.08, 0, 0], undefined, false);
  // Cockpit frame bars
  addMesh(root, cache.getBoxGeo(1.28, 0.1, 0.12), darkMat, [0, yBase + 0.95, 2.38]);

  // Nose FLIR/TADS sensor turret
  addMesh(root, cache.getCylinderGeo(0.32, 0.36, 0.52, 10), darkMat, [0, yBase - 0.12, 5.2], [Math.PI / 2, 0, 0]);
  addMesh(root, cache.getSphereGeo(0.24, 10, 8), glassMat, [0, yBase - 0.12, 5.46], undefined, undefined, false);

  // Chin-mounted 30mm chain gun
  const chinGun = new THREE.Group();
  chinGun.name = 'Cannon_Barrel';
  chinGun.position.set(0, yBase - 0.72, 3.45);
  addMesh(chinGun, cache.getBoxGeo(0.32, 0.26, 0.75), darkMat, [0, 0, 0]);
  addMesh(chinGun, cache.getCylinderGeo(0.055, 0.065, 1.65, 8), darkMat, [0, -0.02, 0.95], [Math.PI / 2, 0, 0]);
  root.add(chinGun);
  pivots.cannonBarrel = chinGun;

  // Twin side turbine nacelles
  for (const s of [1, -1]) {
    addMesh(root, cache.getCylinderGeo(0.42, 0.38, 3.1, 10), bodyMat, [s * 0.98, yBase + 0.42, -0.4], [Math.PI / 2, 0, 0]);
    addMesh(root, cache.getBoxGeo(0.42, 0.36, 0.6), darkMat, [s * 1.12, yBase + 0.42, -1.95]);
  }

  // Stub wings with rocket pods + anti-armor missiles
  for (const s of [1, -1]) {
    addMesh(root, cache.getBoxGeo(2.35, 0.18, 1.15), bodyMat, [s * 1.75, yBase - 0.1, 0.45], [0, 0, s * -0.14]);
    // 19-tube rocket pod
    addMesh(root, cache.getCylinderGeo(0.28, 0.28, 1.55, 12), ordnanceMat, [s * 1.55, yBase - 0.45, 0.6], [Math.PI / 2, 0, 0]);
    addMesh(root, cache.getCylinderGeo(0.24, 0.24, 0.1, 10), darkMat, [s * 1.55, yBase - 0.45, 1.38], [Math.PI / 2, 0, 0]);
    // Twin Hellfire missiles on outer rack
    for (const dy of [-0.42, -0.68]) {
      addMesh(root, cache.getCylinderGeo(0.08, 0.08, 1.65, 8), darkMat, [s * 2.45, yBase + dy, 0.65], [Math.PI / 2, 0, 0]);
    }
  }

  // Long tapered tail boom + swept vertical fin + horizontal stabilator
  addMesh(root, cache.getCylinderGeo(0.52, 0.22, 7.2, 8), bodyMat, [0, yBase + 0.18, -5.85], [Math.PI / 2 + 0.04, Math.PI / 8, 0]);
  addMesh(root, cache.getBoxGeo(0.16, 2.05, 1.15), bodyMat, [0, yBase + 0.85, -9.35], [-0.28, 0, 0]);
  addMesh(root, cache.getBoxGeo(2.35, 0.12, 0.65), bodyMat, [0, yBase + 0.12, -9.1]);

  // Main rotor mast + spinning Rotor_Main (4 blades, rotates around Y)
  addMesh(root, cache.getCylinderGeo(0.22, 0.28, 0.95, 10), darkMat, [0, yBase + 1.35, 0.1]);
  const rotorMain = new THREE.Group();
  rotorMain.name = 'Rotor_Main';
  rotorMain.position.set(0, yBase + 1.88, 0.1);
  addMesh(rotorMain, cache.getCylinderGeo(0.45, 0.45, 0.24, 12), darkMat, [0, 0, 0]);
  const mainBladeGeo = cache.getBoxGeo(0.32, 0.05, 6.2);
  for (let i = 0; i < 4; i++) {
    const holder = new THREE.Group();
    holder.rotation.y = (i / 4) * Math.PI * 2;
    const blade = new THREE.Mesh(mainBladeGeo, darkMat);
    blade.position.set(0, 0, 3.25);
    blade.castShadow = true;
    holder.add(blade);
    rotorMain.add(holder);
  }
  root.add(rotorMain);
  pivots.rotorMain = rotorMain;

  // Tail rotor hub + spinning Rotor_Tail (4 blades, rotates around X)
  const rotorTail = new THREE.Group();
  rotorTail.name = 'Rotor_Tail';
  rotorTail.position.set(0.32, yBase + 1.48, -9.65);
  addMesh(rotorTail, cache.getCylinderGeo(0.14, 0.14, 0.26, 8), darkMat, [-0.1, 0, 0], [0, 0, Math.PI / 2]);
  const tailBladeGeo = cache.getBoxGeo(0.04, 1.45, 0.16);
  for (let i = 0; i < 2; i++) {
    const blade = new THREE.Mesh(tailBladeGeo, darkMat);
    blade.rotation.x = (i / 2) * Math.PI;
    blade.castShadow = true;
    rotorTail.add(blade);
  }
  root.add(rotorTail);
  pivots.rotorTail = rotorTail;

  // Armored landing skids resting cleanly at y = 0
  for (const s of [1, -1]) {
    // Skid rail
    addMesh(root, cache.getCylinderGeo(0.08, 0.08, 5.2, 8), darkMat, [s * 1.35, 0.08, 0.9], [Math.PI / 2, 0, 0]);
    // Upturned front skid tip
    addMesh(root, cache.getCylinderGeo(0.075, 0.08, 0.65, 8), darkMat, [s * 1.35, 0.26, 3.7], [Math.PI / 2 - 0.55, 0, 0]);
    // Front & rear support struts
    for (const sz of [2.1, -0.5]) {
      addMesh(root, cache.getCylinderGeo(0.06, 0.06, 1.15, 8), darkMat, [s * 1.0, 0.58, sz], [0, 0, s * -0.55]);
    }
  }

  addWingtipNavLights(root, cache, 2.95, yBase - 0.24, 0.45, 0.1);
}

const DEFAULT_AIRCRAFT_COLORS: Record<AircraftId, number> = {
  stealth_fighter: 0x4a535d,
  vtol_jumpjet: 0x3d444d,
  carrier_fighter: 0x7c8691,
  airliner: 0xf2f4f8,
  business_jet: 0xf7f7fa,
  stunt_plane: 0xd62828,
  cargo_turboprop: 0x6c7570,
  attack_heli: 0x3b4238,
};

export function buildProceduralAircraft(
  id: AircraftId,
  cache: SharedAssetCache,
  paintHex?: number
): LoadedVehicleAsset {
  const root = new THREE.Group();
  root.name = `aircraft_${id}`;
  const pivots = createEmptyPivots();
  const color = paintHex ?? DEFAULT_AIRCRAFT_COLORS[id];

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
