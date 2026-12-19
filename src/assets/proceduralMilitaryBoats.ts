import * as THREE from 'three';
import {
  addPart,
  createBubbleCanopy,
  createExtrudedProfile,
  createLatheTubeZ,
  createLoftedFuselage,
  createLoftedHull,
  createProfiledTire,
  getCachedGeometry,
  tagDetachable,
  tagWindow,
  type HullStation,
} from './aircraftGeometry';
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

/** Builds a sculpted knobby beadlock off-road wheel pivot resting at y = radius. */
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
  const rimMat = cache.getMetal(0x525144, 0.44, 0.72);
  const ringMat = cache.getMetal(0x2d3034, 0.36, 0.85);
  const boltMat = cache.getMetal(0xb8bec6, 0.28, 0.92);

  // Knobby profiled off-road tire (LatheGeometry aligned along X)
  const tireGeo = createProfiledTire(`mil_tire_${radius.toFixed(2)}_${width.toFixed(2)}`, radius, width, 20);
  addPart(wheel, tireGeo, rubberMat);

  // Recessed deep-dish military steel rim
  addPart(wheel, cache.getCylinderGeo(radius * 0.57, radius * 0.57, width * 0.86, 14), rimMat, [0, 0, 0], [0, 0, Math.PI / 2]);
  // Outer beadlock clamp rings & 10 lug bolts on outboard face
  const sideSign = pos[0] >= 0 ? 1 : -1;
  const outX = sideSign * (width * 0.45);
  addPart(wheel, cache.getCylinderGeo(radius * 0.59, radius * 0.59, 0.035, 14), ringMat, [outX, 0, 0], [0, 0, Math.PI / 2], undefined, false);
  const boltGeo = cache.getCylinderGeo(0.018, 0.018, 0.04, 6);
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    addPart(
      wheel,
      boltGeo,
      boltMat,
      [outX + sideSign * 0.012, Math.cos(a) * radius * 0.48, Math.sin(a) * radius * 0.48],
      [0, 0, Math.PI / 2],
      undefined,
      false,
      false
    );
  }
  // Center CTIS (Central Tire Inflation System) hub & valve guard
  addPart(wheel, cache.getCylinderGeo(radius * 0.2, radius * 0.25, width * 1.06, 10), ringMat, [0, 0, 0], [0, 0, Math.PI / 2], undefined, false);

  parent.add(wheel);
  pivots.wheels[name] = wheel;
  return wheel;
}

/** Builds a sculpted marine bronze propeller rotating around local Z. */
function addMarinePropeller(
  parent: THREE.Object3D,
  cache: SharedAssetCache,
  pivots: AssetPivots,
  name: string,
  pos: [number, number, number],
  radius: number,
  bladeCount = 3
): THREE.Group {
  const prop = new THREE.Group();
  prop.name = name;
  prop.position.set(pos[0], pos[1], pos[2]);

  const bronzeMat = cache.getMetal(0xc29843, 0.24, 0.9);
  const hubGeo = createLatheTubeZ(
    `mprop_hub_${radius.toFixed(2)}`,
    [
      [radius * 0.04, -radius * 0.34],
      [radius * 0.16, -radius * 0.18],
      [radius * 0.25, radius * 0.02],
      [radius * 0.23, radius * 0.26],
      [radius * 0.1, radius * 0.28],
    ],
    12
  );
  addPart(prop, hubGeo, bronzeMat);

  const bladeGeo = createExtrudedProfile(
    `mprop_blade_${radius.toFixed(2)}`,
    [
      [-radius * 0.09, radius * 0.16],
      [-radius * 0.22, radius * 0.56],
      [-radius * 0.12, radius * 0.94],
      [radius * 0.12, radius * 0.92],
      [radius * 0.24, radius * 0.52],
      [radius * 0.1, radius * 0.16],
    ],
    Math.max(0.016, radius * 0.08),
    0.006,
    0.006,
    1
  );
  for (let i = 0; i < bladeCount; i++) {
    const holder = new THREE.Group();
    holder.rotation.z = (i / bladeCount) * Math.PI * 2;
    addPart(holder, bladeGeo, bronzeMat, [0, 0, 0], [0, 0.44, 0]);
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

/** Adds a detailed steering wheel / helm pivot. */
function addSteeringWheel(
  parent: THREE.Object3D,
  cache: SharedAssetCache,
  pivots: AssetPivots,
  pos: [number, number, number],
  tiltX: number,
  radius = 0.2,
  marineChrome = false
): THREE.Group {
  const sw = new THREE.Group();
  sw.name = 'SteeringWheel';
  sw.position.set(pos[0], pos[1], pos[2]);
  sw.rotation.x = tiltX;

  const rimMat = marineChrome ? cache.getMetal(0xdce2e8, 0.14, 0.96) : cache.getMetal(0x1f2329, 0.4, 0.72);
  const gripMat = cache.getMetal(0x14171c, 0.65, 0.35);

  const rimGeo = getCachedGeometry(
    `mil_sw_rim_${radius.toFixed(2)}`,
    () => new THREE.TorusGeometry(radius, radius * 0.1, 8, 18)
  );
  addPart(sw, rimGeo, rimMat, [0, 0, 0], undefined, undefined, false, false);
  // 3 spokes
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 + Math.PI / 2;
    addPart(
      sw,
      cache.getBoxGeo(radius * 0.1, radius * 0.92, radius * 0.08),
      rimMat,
      [Math.cos(a) * radius * 0.46, Math.sin(a) * radius * 0.46, 0],
      [0, 0, a - Math.PI / 2],
      undefined,
      false,
      false
    );
  }
  addPart(sw, cache.getCylinderGeo(radius * 0.22, radius * 0.22, radius * 0.28, 10), gripMat, [0, 0, 0], [Math.PI / 2, 0, 0], undefined, false, false);
  addPart(sw, cache.getCylinderGeo(0.032, 0.032, 0.18, 8), gripMat, [0, 0, 0.09], [Math.PI / 2, 0, 0], undefined, false, false);

  parent.add(sw);
  pivots.steeringWheel = sw;
  return sw;
}

/** Adds an angled 6-tube (2x3) smoke grenade discharger bank for the Abrams turret cheeks. */
function addSmokeDischargerBank(
  parent: THREE.Object3D,
  cache: SharedAssetCache,
  side: 1 | -1,
  pos: [number, number, number]
): void {
  const darkMetal = cache.getMetal(0x282b2f, 0.48, 0.78);
  const capMat = cache.getRubber();
  const bank = new THREE.Group();
  bank.position.set(pos[0], pos[1], pos[2]);
  bank.rotation.set(-0.34, side * 0.26, side * -0.14);

  // Back mounting plate & angled bracket
  addPart(bank, cache.getBoxGeo(0.32, 0.24, 0.08), darkMetal, [0, 0, -0.1]);
  const tubeGeo = cache.getCylinderGeo(0.04, 0.042, 0.28, 8);
  const capGeo = cache.getCylinderGeo(0.042, 0.042, 0.03, 8);
  for (let row = 0; row < 2; row++) {
    for (let col = -1; col <= 1; col++) {
      const tx = col * 0.095;
      const ty = (row - 0.5) * 0.095;
      const fanYaw = col * 0.12;
      const fanPitch = row === 1 ? -0.12 : 0.04;
      addPart(bank, tubeGeo, darkMetal, [tx, ty, 0.05], [Math.PI / 2 + fanPitch, 0, fanYaw], undefined, false);
      addPart(bank, capGeo, capMat, [tx + Math.sin(fanYaw) * 0.02, ty - Math.sin(fanPitch) * 0.02, 0.19], [Math.PI / 2 + fanPitch, 0, fanYaw], undefined, false);
    }
  }
  parent.add(bank);
}

/** Adds an Abrams dual-disc roadwheel resting on the lower track run. */
function addAbramsRoadwheel(
  parent: THREE.Object3D,
  cache: SharedAssetCache,
  tx: number,
  axleY: number,
  wz: number,
  side: 1 | -1,
  armorMat: THREE.Material,
  rubberMat: THREE.Material,
  darkMetal: THREE.Material
): void {
  const wheelR = 0.335;
  const discW = 0.18;
  const tireGeo = cache.getCylinderGeo(wheelR, wheelR, discW, 14);
  const dishGeo = cache.getCylinderGeo(wheelR * 0.72, wheelR * 0.72, discW * 1.04, 12);
  const capGeo = cache.getCylinderGeo(0.09, 0.1, discW * 1.18, 8);

  // Dual parallel roadwheel discs with central gap for track center guide horns
  for (const dx of [-0.155, 0.155]) {
    addPart(parent, tireGeo, rubberMat, [tx + dx, axleY, wz], [0, 0, Math.PI / 2]);
    addPart(parent, dishGeo, armorMat, [tx + dx, axleY, wz], [0, 0, Math.PI / 2], undefined, false);
  }
  // Outboard grease hubcap
  addPart(parent, capGeo, darkMetal, [tx + side * 0.16, axleY, wz], [0, 0, Math.PI / 2], undefined, false);
  // Torsion-bar trailing swing arm connecting hub up toward lower hull
  addPart(parent, cache.getBoxGeo(0.09, 0.1, 0.34), darkMetal, [tx - side * 0.24, axleY + 0.08, wz + 0.14], [0.36, 0, 0], undefined, false);
}

/**
 * 1. Main Battle Tank -> M1A2 Abrams
 * Raw space: Forward = +Z, Left = +X, Tracks rest at y = 0.
 * Preserves Turret, Cannon_Barrel (muzzle tip at local z = 5.56), Headlight_*, Taillight_*.
 */
function buildMainBattleTank(
  root: THREE.Group,
  cache: SharedAssetCache,
  pivots: AssetPivots,
  paintHex: number
): void {
  const armorMat = cache.getPaint(paintHex, 0.68, 0.08);
  const shadeArmor = cache.getPaint(0x9b845d, 0.72, 0.06);
  const darkMetal = cache.getMetal(0x282b2e, 0.5, 0.78);
  const gunMetal = cache.getMetal(0x3a3d40, 0.44, 0.84);
  const trackMat = cache.getRubber();
  const stowageMat = cache.getFabric(0x636647, 0.9);
  const tarpMat = cache.getFabric(0x8e7c58, 0.92);
  const opticGlass = cache.getGlass(0x1f6858, 0.55);
  const headlightMat = cache.getEmissive(0xfff4d6, 2.2);
  const taillightMat = cache.getEmissive(0xff2222, 1.8);

  // Sculpted low-profile Abrams hull via beveled side-silhouette ExtrudeGeometry
  const hullGeo = createExtrudedProfile(
    'm1a2_hull_profile',
    [
      [-3.02, 0.42],
      [3.12, 0.42],
      [3.88, 0.98], // steep lower composite front glacis
      [3.88, 1.05], // sharp nose beak
      [2.05, 1.4], // long shallow upper glacis slope
      [-0.86, 1.42], // fighting compartment roof
      [-1.08, 1.54], // raised AGT1500 gas turbine rear deck
      [-3.32, 1.54],
      [-3.52, 1.24], // turbine exhaust transom
      [-3.38, 0.56],
    ],
    2.44,
    0.04,
    0.04,
    1
  );
  addPart(root, hullGeo, armorMat, [0, 0, 0], [0, -Math.PI / 2, 0]);

  // Sculpted front armored hull cheek sponsons framing headlights & driver station
  for (const s of [1, -1]) {
    addPart(root, cache.getBoxGeo(0.66, 0.24, 1.35), armorMat, [s * 1.48, 1.12, 3.16], [0.16, 0, 0]);
    // Armored front fender mudflap & rear mudflap
    tagDetachable(addPart(root, cache.getBoxGeo(0.7, 0.1, 0.58), armorMat, [s * 1.48, 1.14, 3.74], [0.34, 0, 0]));
    addPart(root, cache.getBoxGeo(0.68, 0.28, 0.08), trackMat, [s * 1.48, 0.92, -3.48], [0.18, 0, 0], undefined, false);
    // Heavy front & rear tow shackles
    addPart(root, cache.getBoxGeo(0.12, 0.16, 0.26), darkMetal, [s * 0.72, 0.88, 3.92], [0.22, 0, 0], undefined, false);
    addPart(root, cache.getBoxGeo(0.12, 0.16, 0.24), darkMetal, [s * 0.72, 0.88, -3.52], undefined, undefined, false);
  }

  // Driver center sliding hatch + 3 armored periscope vision blocks
  addPart(root, cache.getBoxGeo(0.68, 0.09, 0.56), shadeArmor, [0, 1.42, 2.04], [0.18, 0, 0]);
  for (const px of [-0.2, 0, 0.2]) {
    addPart(root, cache.getBoxGeo(0.14, 0.1, 0.12), darkMetal, [px, 1.46, 2.28], [0.18, 0, 0], undefined, false);
    addPart(root, cache.getBoxGeo(0.1, 0.055, 0.03), opticGlass, [px, 1.47, 2.34], [0.18, 0, 0], undefined, false, false);
  }

  // Rear AGT1500 turbine intake radiator grilles & iconic V-shaped exhaust louver heat deflectors
  for (const s of [1, -1]) {
    addPart(root, cache.getBoxGeo(0.88, 0.07, 1.48), darkMetal, [s * 0.68, 1.56, -2.05], undefined, undefined, false);
    for (let i = 0; i < 6; i++) {
      addPart(root, cache.getBoxGeo(0.84, 0.03, 0.08), shadeArmor, [s * 0.68, 1.59, -1.48 - i * 0.22], [0.35, 0, 0], undefined, false, false);
    }
    // Rear turbine exhaust louver bank with downward-angled deflector slats
    addPart(root, cache.getBoxGeo(0.82, 0.42, 0.14), darkMetal, [s * 0.68, 1.12, -3.52], undefined, undefined, false);
    for (let j = 0; j < 4; j++) {
      addPart(root, cache.getBoxGeo(0.76, 0.04, 0.16), shadeArmor, [s * 0.68, 1.24 - j * 0.09, -3.58], [0.42, 0, 0], undefined, false, false);
    }
  }
  // Center rear engine access door seam & tow cables laid along rear deck sides
  addPart(root, cache.getBoxGeo(0.46, 0.44, 0.08), shadeArmor, [0, 1.14, -3.52], undefined, undefined, false);
  for (const s of [1, -1]) {
    addPart(root, cache.getCylinderGeo(0.032, 0.032, 2.05, 6), darkMetal, [s * 1.12, 1.56, -2.18], [Math.PI / 2, 0, 0], undefined, false);
  }

  // Track assemblies: EXACTLY 7 dual roadwheels per side (14 total) + idler + toothed sprocket + 7-panel Chobham skirts
  const ROADWHEEL_COUNT = 7;
  const wheelStartZ = 2.46;
  const wheelSpacingZ = 0.82; // -> 2.46, 1.64, 0.82, 0, -0.82, -1.64, -2.46
  const wheelAxleY = 0.445; // sits directly atop 0.11m lower track run

  const idlerGeo = cache.getCylinderGeo(0.285, 0.285, 0.5, 14);
  const sprocketGeo = cache.getCylinderGeo(0.265, 0.265, 0.54, 14);
  const toothGeo = cache.getBoxGeo(0.08, 0.08, 0.08);
  const rollerGeo = cache.getCylinderGeo(0.1, 0.1, 0.46, 10);
  const padGeo = cache.getBoxGeo(0.56, 0.03, 0.18);

  for (const s of [1, -1] as const) {
    const tx = s * 1.48;

    // Lower T-158 track run resting flush at y = 0
    addPart(root, cache.getBoxGeo(0.62, 0.11, 5.18), trackMat, [tx, 0.055, 0]);
    // Rubber track pads along lower run
    for (let p = -10; p <= 10; p++) {
      addPart(root, padGeo, darkMetal, [tx, 0.015, p * 0.24], undefined, undefined, false, false);
    }
    // Upper track run across return rollers, idler & drive sprocket
    addPart(root, cache.getBoxGeo(0.62, 0.09, 6.42), trackMat, [tx, 1.03, 0.05]);
    // Angled front & rear track ramps hugging idler & sprocket
    addPart(root, cache.getBoxGeo(0.62, 0.09, 1.02), trackMat, [tx, 0.42, 2.94], [-0.78, 0, 0]);
    addPart(root, cache.getBoxGeo(0.62, 0.09, 1.02), trackMat, [tx, 0.42, -2.86], [0.78, 0, 0]);
    // Curved wrap caps around front idler & rear sprocket
    addPart(root, cache.getBoxGeo(0.62, 0.38, 0.09), trackMat, [tx, 0.84, 3.48], [0.18, 0, 0]);
    addPart(root, cache.getBoxGeo(0.62, 0.38, 0.09), trackMat, [tx, 0.84, -3.4], [-0.18, 0, 0]);

    // 7 dual roadwheels per side
    for (let i = 0; i < ROADWHEEL_COUNT; i++) {
      const wz = wheelStartZ - i * wheelSpacingZ;
      addAbramsRoadwheel(root, cache, tx, wheelAxleY, wz, s, armorMat, trackMat, darkMetal);
    }

    // Raised front idler wheel
    addPart(root, idlerGeo, armorMat, [tx, 0.78, 3.24], [0, 0, Math.PI / 2]);
    addPart(root, cache.getCylinderGeo(0.14, 0.14, 0.56, 10), darkMetal, [tx, 0.78, 3.24], [0, 0, Math.PI / 2], undefined, false);

    // Raised rear toothed drive sprocket (with 10 dual tooth lugs)
    addPart(root, sprocketGeo, darkMetal, [tx, 0.78, -3.14], [0, 0, Math.PI / 2]);
    for (const dx of [-0.25, 0.25]) {
      for (let t = 0; t < 10; t++) {
        const a = (t / 10) * Math.PI * 2;
        addPart(
          root,
          toothGeo,
          darkMetal,
          [tx + dx, 0.78 + Math.cos(a) * 0.28, -3.14 + Math.sin(a) * 0.28],
          [a, 0, 0],
          undefined,
          false,
          false
        );
      }
    }

    // Two upper return rollers tucked beneath skirt
    addPart(root, rollerGeo, trackMat, [tx, 0.9, 1.64], [0, 0, Math.PI / 2], undefined, false);
    addPart(root, rollerGeo, trackMat, [tx, 0.9, -0.82], [0, 0, Math.PI / 2], undefined, false);

    // 7-panel segmented ballistic Chobham side skirts (bottom at y >= 0.68 so ALL 7 roadwheels stay visible!)
    const skirtGroup = new THREE.Group();
    tagDetachable(skirtGroup);
    const panelSpecs: ReadonlyArray<{ z: number; len: number; h: number; y: number; thick: number }> = [
      { z: 3.1, len: 0.94, h: 0.44, y: 0.96, thick: 0.2 }, // heavy front panel 1
      { z: 2.13, len: 0.96, h: 0.46, y: 0.95, thick: 0.2 }, // heavy front panel 2
      { z: 1.14, len: 0.96, h: 0.46, y: 0.95, thick: 0.18 }, // heavy front panel 3
      { z: 0.16, len: 0.94, h: 0.44, y: 0.96, thick: 0.14 }, // mid panel 4
      { z: -0.81, len: 0.94, h: 0.44, y: 0.96, thick: 0.14 }, // mid panel 5
      { z: -1.78, len: 0.94, h: 0.42, y: 0.97, thick: 0.14 }, // rear panel 6
      { z: -2.84, len: 1.06, h: 0.34, y: 1.03, thick: 0.13 }, // scalloped sprocket clearance panel 7
    ];
    for (let k = 0; k < panelSpecs.length; k++) {
      const ps = panelSpecs[k];
      const mat = k % 2 === 0 ? armorMat : shadeArmor;
      addPart(skirtGroup, cache.getBoxGeo(ps.thick, ps.h, ps.len), mat, [s * (1.76 + ps.thick * 0.38), ps.y, ps.z]);
      // Hinge strip / panel lip across top edge
      addPart(skirtGroup, cache.getBoxGeo(ps.thick + 0.03, 0.05, ps.len - 0.04), darkMetal, [s * (1.76 + ps.thick * 0.38), ps.y + ps.h * 0.5 - 0.025, ps.z], undefined, undefined, false);
    }
    root.add(skirtGroup);
  }

  // Brush-guarded headlights & rear blackout taillights
  const hlL = addPart(root, cache.getBoxGeo(0.24, 0.14, 0.1), headlightMat, [1.26, 1.24, 3.82], undefined, undefined, false, false);
  hlL.name = 'Headlight_L';
  const hlR = addPart(root, cache.getBoxGeo(0.24, 0.14, 0.1), headlightMat, [-1.26, 1.24, 3.82], undefined, undefined, false, false);
  hlR.name = 'Headlight_R';
  for (const s of [1, -1]) {
    addPart(root, cache.getBoxGeo(0.32, 0.04, 0.2), darkMetal, [s * 1.26, 1.34, 3.82], undefined, undefined, false);
    addPart(root, cache.getBoxGeo(0.04, 0.22, 0.2), darkMetal, [s * 1.4, 1.24, 3.82], undefined, undefined, false);
  }
  pivots.headlights.push(hlL, hlR);

  const tlL = addPart(root, cache.getBoxGeo(0.24, 0.14, 0.09), taillightMat, [1.26, 1.24, -3.56], undefined, undefined, false, false);
  tlL.name = 'Taillight_L';
  const tlR = addPart(root, cache.getBoxGeo(0.24, 0.14, 0.09), taillightMat, [-1.26, 1.24, -3.56], undefined, undefined, false, false);
  tlR.name = 'Taillight_R';
  pivots.taillights.push(tlL, tlR);

  // Rotating Angular Wedge Chobham Turret pivot
  const turret = new THREE.Group();
  turret.name = 'Turret';
  turret.position.set(0, 1.44, 0.25);

  // Main faceted arrowhead/wedge Chobham composite turret polygon (plan-view extruded vertically)
  const turretGeo = createExtrudedProfile(
    'm1a2_turret_plan',
    [
      [0.36, 1.72],
      [1.36, 0.96], // sharply angled port cheek
      [1.4, -0.58],
      [1.2, -2.18], // long tapered rear ammo bustle
      [-1.2, -2.18],
      [-1.4, -0.58],
      [-1.36, 0.96], // sharply angled starboard cheek
      [-0.36, 1.72],
    ],
    0.66,
    0.05,
    0.05,
    1
  );
  addPart(turret, turretGeo, armorMat, [0, 0.4, 0], [Math.PI / 2, 0, 0]);

  // Sloped upper cheek armor wedges & bustle blowout panels
  for (const s of [1, -1]) {
    addPart(turret, cache.getBoxGeo(0.96, 0.54, 0.18), shadeArmor, [s * 0.86, 0.38, 1.38], [-0.28, s * 0.62, 0]);
    // Turret side bustle blowout rails & slatted CIP (Combat Identification Panel)
    addPart(turret, cache.getBoxGeo(0.08, 0.42, 0.72), shadeArmor, [s * 1.36, 0.44, -1.25], undefined, undefined, false);
    for (let r = -2; r <= 2; r++) {
      addPart(turret, cache.getBoxGeo(0.05, 0.04, 0.64), darkMetal, [s * 1.41, 0.44 + r * 0.08, -1.25], undefined, undefined, false, false);
    }
    // 6-tube smoke grenade dischargers (2x3 bank per cheek)
    addSmokeDischargerBank(turret, cache, s as 1 | -1, [s * 1.34, 0.56, 0.8]);
  }
  // Roof ammo bustle blowout panel plates & seams
  for (const s of [1, -1]) {
    addPart(turret, cache.getBoxGeo(0.98, 0.06, 1.12), shadeArmor, [s * 0.54, 0.79, -1.48], undefined, undefined, false);
  }

  // Welded tubular wire-mesh rear bustle rack packed with stowage/duffel packs/ammo cans
  const rack = new THREE.Group();
  tagDetachable(rack);
  const rackZ0 = -2.22;
  const rackZ1 = -2.96;
  const rackMidZ = (rackZ0 + rackZ1) * 0.5;
  const rackD = Math.abs(rackZ1 - rackZ0);
  // Top & bottom perimeter frame rails
  for (const ry of [0.22, 0.74]) {
    addPart(rack, cache.getBoxGeo(2.38, 0.045, 0.045), darkMetal, [0, ry, rackZ1], undefined, undefined, false);
    for (const s of [1, -1]) {
      addPart(rack, cache.getBoxGeo(0.045, 0.045, rackD), darkMetal, [s * 1.18, ry, rackMidZ], undefined, undefined, false);
    }
  }
  // Vertical wire-mesh bars across rear and sides
  for (let bx = -1.05; bx <= 1.06; bx += 0.21) {
    addPart(rack, cache.getBoxGeo(0.025, 0.54, 0.025), darkMetal, [bx, 0.48, rackZ1], undefined, undefined, false, false);
  }
  for (const s of [1, -1]) {
    for (let bz = rackZ0 - 0.14; bz >= rackZ1; bz -= 0.2) {
      addPart(rack, cache.getBoxGeo(0.025, 0.54, 0.025), darkMetal, [s * 1.18, 0.48, bz], undefined, undefined, false, false);
    }
  }
  // Floor grate + packed tactical stowage (rolled tarps, ammo crates, duffel bags, water cans)
  addPart(rack, cache.getBoxGeo(2.32, 0.04, rackD), darkMetal, [0, 0.21, rackMidZ], undefined, undefined, false);
  addPart(rack, cache.getBoxGeo(0.68, 0.42, 0.48), stowageMat, [0.68, 0.44, rackMidZ]);
  addPart(rack, cache.getBoxGeo(0.56, 0.34, 0.46), shadeArmor, [0.02, 0.4, rackMidZ + 0.06]);
  addPart(rack, cache.getCylinderGeo(0.2, 0.2, 0.92, 10), tarpMat, [-0.58, 0.44, rackMidZ], [0, 0, Math.PI / 2]);
  addPart(rack, cache.getBoxGeo(0.26, 0.38, 0.36), darkMetal, [-0.94, 0.42, rackMidZ + 0.04]);
  turret.add(rack);

  // Doghouse GPS (Gunner's Primary Sight) on right (-X) roof forward of commander cupola
  addPart(turret, cache.getBoxGeo(0.54, 0.34, 0.52), armorMat, [-0.66, 0.9, 1.0]);
  addPart(turret, cache.getBoxGeo(0.38, 0.2, 0.08), darkMetal, [-0.66, 0.9, 1.25], undefined, undefined, false);
  addPart(turret, cache.getBoxGeo(0.3, 0.14, 0.04), opticGlass, [-0.66, 0.9, 1.28], undefined, undefined, false, false);

  // Commander's cupola (-X right) + CROWS-LP remote .50 cal weapon station
  addPart(turret, cache.getCylinderGeo(0.38, 0.42, 0.22, 10), armorMat, [-0.56, 0.88, -0.22]);
  addPart(turret, cache.getCylinderGeo(0.34, 0.34, 0.07, 10), shadeArmor, [-0.56, 1.0, -0.22]);
  // CROWS-LP pedestal, thermal camera head & remote M2 .50 cal
  addPart(turret, cache.getCylinderGeo(0.11, 0.14, 0.26, 8), darkMetal, [-0.56, 1.12, 0.18]);
  addPart(turret, cache.getBoxGeo(0.28, 0.22, 0.36), darkMetal, [-0.56, 1.32, 0.16]);
  addPart(turret, cache.getSphereGeo(0.06, 8, 6), opticGlass, [-0.68, 1.33, 0.32], undefined, undefined, false, false);
  addPart(turret, cache.getCylinderGeo(0.025, 0.034, 1.05, 6), gunMetal, [-0.46, 1.36, 0.72], [Math.PI / 2, 0, 0]);
  addPart(turret, cache.getBoxGeo(0.16, 0.18, 0.24), stowageMat, [-0.36, 1.3, 0.22], undefined, undefined, false);

  // CITV panoramic thermal sight (+X left roof ahead of loader)
  addPart(turret, cache.getCylinderGeo(0.22, 0.25, 0.32, 12), armorMat, [0.68, 0.92, 0.62]);
  addPart(turret, cache.getBoxGeo(0.26, 0.14, 0.08), darkMetal, [0.68, 0.94, 0.82], undefined, undefined, false);
  addPart(turret, cache.getBoxGeo(0.18, 0.09, 0.04), opticGlass, [0.68, 0.94, 0.85], undefined, undefined, false, false);

  // Loader's hatch (+X left) + pintle M240B machine gun
  addPart(turret, cache.getCylinderGeo(0.32, 0.35, 0.16, 10), armorMat, [0.58, 0.86, -0.34]);
  addPart(turret, cache.getCylinderGeo(0.02, 0.026, 0.78, 6), darkMetal, [0.64, 1.12, 0.04], [Math.PI / 2 - 0.06, 0, 0], undefined, false);

  // Twin spring-mounted whip radio antennas at rear bustle corners
  for (const s of [1, -1]) {
    const ant = new THREE.Group();
    addPart(ant, cache.getCylinderGeo(0.04, 0.05, 0.16, 6), darkMetal, [s * 1.06, 0.82, -2.02], undefined, undefined, false);
    addPart(ant, cache.getCylinderGeo(0.012, 0.022, 2.25, 6), darkMetal, [s * 1.06, 1.98, -2.02], undefined, undefined, false);
    tagDetachable(ant);
    turret.add(ant);
  }

  // Elevating 120mm M256 smoothbore Cannon_Barrel pivot (child of Turret, muzzle tip at local z = 5.56)
  const cannon = new THREE.Group();
  cannon.name = 'Cannon_Barrel';
  cannon.position.set(0, 0.42, 1.48);

  // Beveled armored gun mantlet + coaxial M240 port
  const mantletGeo = createExtrudedProfile(
    'm1a2_mantlet',
    [
      [-0.42, -0.26],
      [0.42, -0.26],
      [0.38, 0.28],
      [-0.38, 0.28],
    ],
    0.58,
    0.04,
    0.04,
    1
  );
  addPart(cannon, mantletGeo, shadeArmor, [0, 0, 0.14]);
  addPart(cannon, cache.getCylinderGeo(0.026, 0.026, 0.18, 6), darkMetal, [0.24, 0.02, 0.48], [Math.PI / 2, 0, 0], undefined, false);

  // Multi-diameter LatheGeometry 120mm smoothbore barrel w/ thermal shroud & concentric bore evacuator!
  const barrelGeo = createLatheTubeZ(
    'm1a2_m256_barrel',
    [
      [0.145, 0.34],
      [0.135, 1.15],
      [0.125, 1.98],
      [0.135, 2.08], // rear evacuator collar
      [0.188, 2.22], // iconic M256 bore evacuator (fume extractor)
      [0.188, 2.98],
      [0.132, 3.14], // fwd evacuator taper
      [0.118, 3.22],
      [0.106, 4.28],
      [0.1, 5.26],
      [0.116, 5.34], // muzzle thermal collar
      [0.116, 5.54],
      [0.088, 5.56], // outer muzzle lip
      [0.068, 5.55], // hollow dark bore recess
      [0.065, 5.18],
    ],
    14
  );
  addPart(cannon, barrelGeo, armorMat);

  // Thermal shroud clamp bands & dark hollow muzzle ring
  for (const bz of [1.12, 1.96, 3.24, 4.32, 5.26]) {
    const r = bz < 2.1 ? 0.138 : bz < 3.3 ? 0.124 : 0.114;
    addPart(cannon, cache.getCylinderGeo(r, r, 0.06, 12), gunMetal, [0, 0, bz], [Math.PI / 2, 0, 0], undefined, false);
  }
  addPart(cannon, cache.getCylinderGeo(0.066, 0.066, 0.12, 10), cache.getMetal(0x090b0d, 0.9, 0.2), [0, 0, 5.48], [Math.PI / 2, 0, 0], undefined, false, false);

  // Muzzle Reference Sensor (MRS) mast atop muzzle tip
  addPart(cannon, cache.getBoxGeo(0.036, 0.16, 0.046), gunMetal, [0, 0.17, 5.42], undefined, undefined, false);
  addPart(cannon, cache.getBoxGeo(0.05, 0.05, 0.06), darkMetal, [0, 0.25, 5.42], undefined, undefined, false);

  turret.add(cannon);
  root.add(turret);
  pivots.turret = turret;
  pivots.cannonBarrel = cannon;
}

/**
 * 2. Military Humvee -> M1151 Up-Armored HMMWV
 * Preserves Wheel_FL/FR/RL/RR (y=0), Door_FL/FR, Window_*, SteeringWheel, Turret, Cannon_Barrel (muzzle 0, 0.02, 1.45).
 */
function buildMilitaryHumvee(
  root: THREE.Group,
  cache: SharedAssetCache,
  pivots: AssetPivots,
  paintHex: number
): void {
  const armorMat = cache.getPaint(paintHex, 0.64, 0.08);
  const shadeArmor = cache.getPaint(0x9a845e, 0.68, 0.06);
  const darkMetal = cache.getMetal(0x22262a, 0.48, 0.78);
  const glassMat = cache.getGlass(0x1a2e3a, 0.34);
  const interiorMat = cache.getMetal(0x232629, 0.72, 0.32);
  const seatMat = cache.getFabric(0x3a3e34, 0.9);
  const screenGreen = cache.getEmissive(0x28ff78, 0.95);
  const screenAmber = cache.getEmissive(0xffaa28, 0.95);
  const headlightMat = cache.getEmissive(0xfff5d8, 2.2);
  const taillightMat = cache.getEmissive(0xff2222, 1.8);

  const wheelRadius = 0.52;
  const wheelWidth = 0.38;

  // Wide lower portal-axle chassis tub & beveled underbody skid plate
  addPart(root, cache.getBoxGeo(2.04, 0.42, 4.72), darkMetal, [0, 0.64, -0.02]);
  addPart(root, cache.getBoxGeo(1.76, 0.14, 0.72), darkMetal, [0, 0.56, 2.18], [0.42, 0, 0]);
  // Armored rocker sill armor + side step bars
  for (const s of [1, -1]) {
    addPart(root, cache.getBoxGeo(0.24, 0.12, 2.28), darkMetal, [s * 1.12, 0.52, -0.05]);
    // Recessed flared wheel arches / fender flares
    for (const wz of [1.56, -1.56]) {
      addPart(root, cache.getBoxGeo(0.32, 0.1, 1.24), armorMat, [s * 1.06, 1.14, wz]);
      addPart(root, cache.getBoxGeo(0.28, 0.36, 0.12), armorMat, [s * 1.05, 0.96, wz + 0.58], [0.24, 0, 0]);
      addPart(root, cache.getBoxGeo(0.28, 0.36, 0.12), armorMat, [s * 1.05, 0.96, wz - 0.58], [-0.24, 0, 0]);
    }
  }

  // Sloped louvered fiberglass HMMWV hood via beveled side profile ExtrudeGeometry
  const hoodGeo = createExtrudedProfile(
    'm1151_hood',
    [
      [0.68, 0.86],
      [2.36, 0.86],
      [2.36, 1.26],
      [2.24, 1.32],
      [0.68, 1.44],
    ],
    1.86,
    0.04,
    0.04,
    1
  );
  addPart(root, hoodGeo, armorMat, [0, 0, 0], [0, -Math.PI / 2, 0]);
  // Front fender top wings flanking sloped hood
  for (const s of [1, -1]) {
    addPart(root, cache.getBoxGeo(0.28, 0.34, 1.62), shadeArmor, [s * 0.98, 1.12, 1.54], [0.06, 0, 0]);
    // Hood tie-down latches
    addPart(root, cache.getBoxGeo(0.06, 0.16, 0.08), darkMetal, [s * 0.88, 1.3, 1.88], undefined, undefined, false);
  }
  // Recessed center hood cooling louver grille
  addPart(root, cache.getBoxGeo(1.06, 0.05, 0.78), darkMetal, [0, 1.37, 1.66], [0.08, 0, 0], undefined, false);
  for (let i = 0; i < 6; i++) {
    addPart(root, cache.getBoxGeo(0.98, 0.03, 0.055), shadeArmor, [0, 1.4 - i * 0.01, 1.36 + i * 0.12], [-0.22, 0, 0], undefined, false, false);
  }

  // Iconic 7-slot vertical front grille
  addPart(root, cache.getBoxGeo(1.48, 0.42, 0.1), darkMetal, [0, 1.08, 2.38], undefined, undefined, false);
  for (let i = -3; i <= 3; i++) {
    addPart(root, cache.getBoxGeo(0.06, 0.38, 0.11), armorMat, [i * 0.2, 1.08, 2.4], undefined, undefined, false, false);
  }

  // Heavy steel front bumper, winch drum, D-ring shackles & angled tubular brush guard
  addPart(root, cache.getBoxGeo(2.26, 0.26, 0.3), darkMetal, [0, 0.7, 2.52]);
  addPart(root, cache.getCylinderGeo(0.11, 0.11, 0.46, 10), darkMetal, [0, 0.74, 2.66], [0, 0, Math.PI / 2], undefined, false);
  for (const s of [1, -1]) {
    addPart(root, cache.getBoxGeo(0.09, 0.16, 0.14), darkMetal, [s * 0.56, 0.7, 2.68], undefined, undefined, false);
  }
  const brushGuard = new THREE.Group();
  tagDetachable(brushGuard);
  addPart(brushGuard, cache.getBoxGeo(2.14, 0.07, 0.07), darkMetal, [0, 1.32, 2.58]);
  addPart(brushGuard, cache.getBoxGeo(1.62, 0.06, 0.06), darkMetal, [0, 1.02, 2.6]);
  for (const bx of [-0.98, -0.44, 0.44, 0.98]) {
    addPart(brushGuard, cache.getBoxGeo(0.075, 0.64, 0.075), darkMetal, [bx, 1.0, 2.58]);
  }
  root.add(brushGuard);

  // Armored cabin shell floor, lower side sills, rear bulkhead, pillars, slant-back hatch & roof
  addPart(root, cache.getBoxGeo(2.04, 0.26, 2.98), armorMat, [0, 0.86, -0.82]); // cabin floor tub
  addPart(root, cache.getBoxGeo(2.06, 0.12, 2.22), armorMat, [0, 1.98, -0.32]); // armored roof plate
  // Slant-back armored rear hatch & louver vent
  addPart(root, cache.getBoxGeo(1.98, 0.14, 1.54), armorMat, [0, 1.52, -1.86], [-0.54, 0, 0]);
  addPart(root, cache.getBoxGeo(1.24, 0.05, 0.52), darkMetal, [0, 1.58, -1.9], [-0.54, 0, 0], undefined, false);
  // Lower rear cargo side armor panels & triangular slant-back upper side panels
  for (const s of [1, -1]) {
    addPart(root, cache.getBoxGeo(0.12, 0.5, 2.08), armorMat, [s * 0.98, 1.12, -1.36]);
    // A-, B-, and C-pillars framing doors & clear side windows
    addPart(root, cache.getBoxGeo(0.1, 0.72, 0.1), armorMat, [s * 0.98, 1.62, 0.74], [-0.14, 0, 0]);
    addPart(root, cache.getBoxGeo(0.1, 0.72, 0.1), armorMat, [s * 0.98, 1.62, -0.26]);
    addPart(root, cache.getBoxGeo(0.1, 0.66, 0.12), armorMat, [s * 0.98, 1.62, -1.24]);
  }
  // Right A-pillar snorkel air intake & rear whip antenna
  addPart(root, cache.getCylinderGeo(0.068, 0.072, 0.88, 8), darkMetal, [-1.06, 1.62, 0.82], [-0.14, 0, 0]);
  addPart(root, cache.getCylinderGeo(0.12, 0.08, 0.14, 8), darkMetal, [-1.06, 2.06, 0.76], undefined, undefined, false);
  addPart(root, cache.getCylinderGeo(0.012, 0.02, 1.95, 6), darkMetal, [-0.88, 2.04, -2.28], undefined, undefined, false);

  // Rear bumper, spare tire carrier (angled knobby tire) & jerry can
  addPart(root, cache.getBoxGeo(2.22, 0.24, 0.26), darkMetal, [0, 0.7, -2.44]);
  const spare = new THREE.Group();
  spare.position.set(-0.34, 1.24, -2.52);
  spare.rotation.set(-0.28, Math.PI / 2, 0);
  addPart(spare, createProfiledTire('m1151_spare_tire', 0.48, 0.32, 16), cache.getRubber());
  addPart(spare, cache.getCylinderGeo(0.26, 0.26, 0.34, 10), shadeArmor, [0, 0, 0], [0, 0, Math.PI / 2], undefined, false);
  tagDetachable(spare);
  root.add(spare);
  addPart(root, cache.getBoxGeo(0.36, 0.46, 0.2), cache.getPaint(0x4a533d, 0.7, 0.08), [0.58, 1.18, -2.44]);

  // Detailed cabin interior clearly visible through clear armored Window_* panes!
  // Wide iconic HMMWV drivetrain doghouse tunnel
  addPart(root, cache.getBoxGeo(0.56, 0.56, 1.85), interiorMat, [0, 1.12, -0.05], undefined, undefined, false, false);
  // Instrument dashboard + glowing tactical SINCGARS radio rack & green/amber screens
  addPart(root, cache.getBoxGeo(1.78, 0.32, 0.38), interiorMat, [0, 1.38, 0.56], undefined, undefined, false, false);
  addPart(root, cache.getBoxGeo(0.28, 0.14, 0.06), screenGreen, [0.54, 1.4, 0.38], [-0.15, 0, 0], undefined, false, false);
  addPart(root, cache.getBoxGeo(0.22, 0.12, 0.06), screenAmber, [0.02, 1.48, 0.36], [-0.15, 0, 0], undefined, false, false);
  // 4 contoured tactical crew seats
  for (const sx of [0.56, -0.56]) {
    for (const sz of [0.0, -0.92]) {
      addPart(root, cache.getBoxGeo(0.46, 0.12, 0.48), seatMat, [sx, 1.04, sz], undefined, undefined, false, false);
      addPart(root, cache.getBoxGeo(0.44, 0.56, 0.1), seatMat, [sx, 1.36, sz - 0.22], [-0.14, 0, 0], undefined, false, false);
      addPart(root, cache.getBoxGeo(0.26, 0.16, 0.1), interiorMat, [sx, 1.68, sz - 0.28], undefined, undefined, false, false);
    }
  }
  addSteeringWheel(root, cache, pivots, [0.56, 1.42, 0.42], -0.45, 0.19);

  // Flat two-pane armored windshield (Window_Windshield_L / _R) + center mullion & wipers
  const wsL = addPart(root, cache.getBoxGeo(0.86, 0.56, 0.055), glassMat, [0.47, 1.62, 0.74], [-0.14, 0, 0]);
  tagWindow(wsL, 'Window_Windshield_L');
  const wsR = addPart(root, cache.getBoxGeo(0.86, 0.56, 0.055), glassMat, [-0.47, 1.62, 0.74], [-0.14, 0, 0]);
  tagWindow(wsR, 'Window_Windshield_R');
  addPart(root, cache.getBoxGeo(0.11, 0.64, 0.1), armorMat, [0, 1.62, 0.74], [-0.14, 0, 0]);
  for (const s of [1, -1]) {
    addPart(root, cache.getBoxGeo(0.36, 0.025, 0.025), darkMetal, [s * 0.42, 1.42, 0.8], [-0.14, 0, 0.3], undefined, false, false);
    // Rear armored side passenger windows
    const wr = addPart(root, cache.getBoxGeo(0.05, 0.44, 0.82), glassMat, [s * 0.99, 1.64, -0.75]);
    tagWindow(wr, s > 0 ? 'Window_RL' : 'Window_RR');
  }

  // Hinged armored front doors: Door_FL (+X left) and Door_FR (-X right)
  for (const [side, doorName, winName, hingeSide] of [
    [1, 'Door_FL', 'Window_FL', 'left'],
    [-1, 'Door_FR', 'Window_FR', 'right'],
  ] as const) {
    const door = new THREE.Group();
    door.name = doorName;
    door.position.set(side * 1.0, 1.02, 0.68);
    door.userData.hingeSide = hingeSide;
    door.userData.maxOpenAngle = 1.02;
    tagDetachable(door);

    // Thick armored lower door skin extending toward -Z (so -angle swings FL outward +X, +angle swings FR outward -X)
    addPart(door, cache.getBoxGeo(0.09, 0.48, 0.92), armorMat, [0, 0.14, -0.46]);
    // Door frame bars + exterior handle + armored mirror bracket
    addPart(door, cache.getBoxGeo(0.08, 0.06, 0.92), armorMat, [0, 0.86, -0.46], undefined, undefined, false);
    addPart(door, cache.getBoxGeo(0.08, 0.48, 0.06), armorMat, [0, 0.62, -0.03], undefined, undefined, false);
    addPart(door, cache.getBoxGeo(0.08, 0.48, 0.06), armorMat, [0, 0.62, -0.89], undefined, undefined, false);
    addPart(door, cache.getBoxGeo(0.035, 0.05, 0.14), darkMetal, [side * 0.055, 0.24, -0.74], undefined, undefined, false);
    // Side mirror arm & housing
    addPart(door, cache.getBoxGeo(0.18, 0.035, 0.035), darkMetal, [side * 0.14, 0.46, -0.14], undefined, undefined, false);
    addPart(door, cache.getBoxGeo(0.05, 0.24, 0.14), darkMetal, [side * 0.24, 0.48, -0.14], undefined, undefined, false);
    // Clear armored door window
    const dWin = addPart(door, cache.getBoxGeo(0.048, 0.42, 0.78), glassMat, [0, 0.62, -0.46]);
    tagWindow(dWin, winName);

    root.add(door);
    pivots.doors[doorName] = door;
  }

  // 4 knobby beadlock off-road wheels resting cleanly at y = 0
  addOffroadWheel(root, cache, pivots, 'Wheel_FL', [1.04, wheelRadius, 1.56], wheelRadius, wheelWidth);
  addOffroadWheel(root, cache, pivots, 'Wheel_FR', [-1.04, wheelRadius, 1.56], wheelRadius, wheelWidth);
  addOffroadWheel(root, cache, pivots, 'Wheel_RL', [1.04, wheelRadius, -1.56], wheelRadius, wheelWidth);
  addOffroadWheel(root, cache, pivots, 'Wheel_RR', [-1.04, wheelRadius, -1.56], wheelRadius, wheelWidth);

  // Recessed brush-caged headlights & rear taillights
  const hlL = addPart(root, cache.getCylinderGeo(0.11, 0.11, 0.08, 10), headlightMat, [0.84, 1.08, 2.42], [Math.PI / 2, 0, 0], undefined, false, false);
  hlL.name = 'Headlight_L';
  const hlR = addPart(root, cache.getCylinderGeo(0.11, 0.11, 0.08, 10), headlightMat, [-0.84, 1.08, 2.42], [Math.PI / 2, 0, 0], undefined, false, false);
  hlR.name = 'Headlight_R';
  pivots.headlights.push(hlL, hlR);

  const tlL = addPart(root, cache.getBoxGeo(0.22, 0.16, 0.08), taillightMat, [0.86, 0.98, -2.4], undefined, undefined, false, false);
  tlL.name = 'Taillight_L';
  const tlR = addPart(root, cache.getBoxGeo(0.22, 0.16, 0.08), taillightMat, [-0.86, 0.98, -2.4], undefined, undefined, false, false);
  tlR.name = 'Taillight_R';
  pivots.taillights.push(tlL, tlR);

  // Roof armored OGPK gunner turret ring + ballistic shield + M2HB .50 cal MG
  const turret = new THREE.Group();
  turret.name = 'Turret';
  turret.position.set(0, 2.04, -0.25);

  addPart(turret, cache.getCylinderGeo(0.58, 0.62, 0.2, 14), armorMat, [0, 0.1, 0]);
  // Angled OGPK ballistic gunner shield plates with clear vision window
  addPart(turret, cache.getBoxGeo(0.78, 0.56, 0.075), armorMat, [0, 0.46, 0.54], [-0.14, 0, 0]);
  for (const s of [1, -1]) {
    addPart(turret, cache.getBoxGeo(0.075, 0.5, 0.62), armorMat, [s * 0.48, 0.44, 0.24], [0, s * -0.26, 0]);
    const gWin = addPart(turret, cache.getBoxGeo(0.22, 0.18, 0.09), glassMat, [s * 0.26, 0.56, 0.54], [-0.14, 0, 0]);
    tagWindow(gWin, `Window_Turret_${s > 0 ? 'L' : 'R'}`);
  }
  addPart(turret, cache.getBoxGeo(0.74, 0.38, 0.07), shadeArmor, [0, 0.38, -0.44], [0.18, 0, 0]);

  // Mounted .50 cal M2HB heavy MG (Cannon_Barrel muzzle tip strictly at local (0, 0.02, 1.45))
  const mg = new THREE.Group();
  mg.name = 'Cannon_Barrel';
  mg.position.set(0, 0.56, 0.35);
  addPart(mg, cache.getBoxGeo(0.16, 0.19, 0.64), darkMetal, [0, 0, 0]);
  // Perforated cooling barrel jacket + heavy barrel extending to z = 1.45
  addPart(mg, cache.getCylinderGeo(0.048, 0.052, 0.42, 8), darkMetal, [0, 0.02, 0.48], [Math.PI / 2, 0, 0]);
  addPart(mg, cache.getCylinderGeo(0.028, 0.036, 0.86, 8), darkMetal, [0, 0.02, 1.02], [Math.PI / 2, 0, 0]);
  // Spade grips & ammo box
  for (const s of [1, -1]) {
    addPart(mg, cache.getCylinderGeo(0.016, 0.016, 0.14, 6), darkMetal, [s * 0.07, 0.01, -0.36], undefined, undefined, false);
  }
  addPart(mg, cache.getBoxGeo(0.24, 0.24, 0.32), shadeArmor, [0.21, -0.04, 0.04]);

  turret.add(mg);
  root.add(turret);
  pivots.turret = turret;
  pivots.cannonBarrel = mg;
}

/**
 * 3. Racing Powerboat -> Sculpted Stepped Deep-V Offshore Racer
 * Waterline around y = 0. Preserves Propeller_L/R, SteeringWheel, Wake_L/R.
 */
function buildPowerboat(
  root: THREE.Group,
  cache: SharedAssetCache,
  pivots: AssetPivots,
  paintHex: number
): void {
  const hullMat = cache.getPaint(paintHex, 0.15, 0.96);
  const accentMat = cache.getPaint(0xd6242b, 0.18, 0.92);
  const navyMat = cache.getPaint(0x132642, 0.2, 0.88);
  const deckMat = cache.getPaint(0xdce2e8, 0.56, 0.18);
  const seatMat = cache.getFabric(0xf3f5f8, 0.72);
  const interiorMat = cache.getMetal(0x1f242c, 0.55, 0.32);
  const chromeMat = cache.getMetal(0xdce2e8, 0.14, 0.96);
  const outboardMat = cache.getPaint(0x181c22, 0.2, 0.82);
  const glassMat = cache.getGlass(0x102230, 0.34);
  const screenCyan = cache.getEmissive(0x2fd2ff, 1.0);
  const screenAmber = cache.getEmissive(0xffaa2b, 0.95);

  // Sculpted flared deep-V racing hull with continuously recessed open cockpit
  const hullStations: HullStation[] = [
    { z: -3.85, yKeel: -0.32, yChine: 0.0, yDeck: 0.72, halfBeamChine: 1.06, halfBeamDeck: 1.18, deckCamber: 0.04 },
    { z: -2.4, yKeel: -0.34, yChine: 0.0, yDeck: 0.74, halfBeamChine: 1.1, halfBeamDeck: 1.24, recessDepth: 0.42, recessHalfBeam: 0.94 },
    { z: -0.6, yKeel: -0.36, yChine: 0.02, yDeck: 0.76, halfBeamChine: 1.12, halfBeamDeck: 1.26, recessDepth: 0.42, recessHalfBeam: 0.96 },
    { z: 0.75, yKeel: -0.34, yChine: 0.04, yDeck: 0.78, halfBeamChine: 1.06, halfBeamDeck: 1.2, recessDepth: 0.34, recessHalfBeam: 0.86 },
    { z: 1.3, yKeel: -0.3, yChine: 0.08, yDeck: 0.82, halfBeamChine: 0.98, halfBeamDeck: 1.14, deckCamber: 0.12 },
    { z: 2.8, yKeel: -0.18, yChine: 0.18, yDeck: 0.86, halfBeamChine: 0.72, halfBeamDeck: 0.9, deckCamber: 0.11 },
    { z: 4.1, yKeel: -0.02, yChine: 0.34, yDeck: 0.9, halfBeamChine: 0.34, halfBeamDeck: 0.52, deckCamber: 0.08 },
    { z: 5.05, yKeel: 0.24, yChine: 0.54, yDeck: 0.92, halfBeamChine: 0.06, halfBeamDeck: 0.14, deckCamber: 0.04 },
  ];
  addPart(root, createLoftedHull('powerboat_hull', hullStations), hullMat);

  // Subtle offshore stepped hull accent stripes & racing foredeck cowl blister
  for (const s of [1, -1]) {
    addPart(root, cache.getBoxGeo(0.05, 0.14, 4.9), accentMat, [s * 1.2, 0.42, -1.05]);
    addPart(root, cache.getBoxGeo(0.04, 0.08, 4.4), navyMat, [s * 1.18, 0.28, -1.15]);
    // Tapered bow graphic strip following flare (aft flares out, fwd tapers inward)
    addPart(root, cache.getBoxGeo(0.05, 0.12, 3.35), accentMat, [s * 0.78, 0.52, 2.58], [0, s * -0.2, 0], undefined, false);
    // Stainless bow deck grab rails & chrome cleats
    addPart(root, cache.getCylinderGeo(0.022, 0.022, 2.55, 6), chromeMat, [s * 0.68, 0.92, 2.35], [Math.PI / 2, s * -0.18, 0], undefined, false);
    addPart(root, cache.getBoxGeo(0.04, 0.04, 0.22), chromeMat, [s * 1.08, 0.78, -3.1], undefined, undefined, false);
    addPart(root, cache.getBoxGeo(0.04, 0.04, 0.22), chromeMat, [s * 0.68, 0.89, 3.25], undefined, undefined, false);
  }
  addPart(root, cache.getBoxGeo(0.48, 0.06, 3.2), accentMat, [0, 0.94, 2.65], [-0.03, 0, 0], undefined, false);
  addPart(root, cache.getBoxGeo(0.16, 0.065, 3.05), navyMat, [0, 0.945, 2.55], [-0.03, 0, 0], undefined, false);

  // Non-slip cockpit sole & aft diamond-stitched sunpad lounge
  addPart(root, cache.getBoxGeo(1.78, 0.04, 2.95), deckMat, [0, 0.36, -0.82], undefined, undefined, false);
  addPart(root, cache.getBoxGeo(2.14, 0.16, 1.32), seatMat, [0, 0.82, -3.08]);
  addPart(root, cache.getBoxGeo(1.5, 0.17, 1.08), accentMat, [0, 0.83, -3.08], undefined, undefined, false);

  // Wraparound curved tinted aerodynamic windscreen (Window_Windshield) + sleek aluminum rim
  const wsGeo = createBubbleCanopy(
    'powerboat_windscreen',
    [
      { z: -0.78, yBase: 0.76, rx: 1.04, ry: 0.36, squareness: 0.45 },
      { z: 0.08, yBase: 0.78, rx: 1.0, ry: 0.48, squareness: 0.35 },
      { z: 0.68, yBase: 0.8, rx: 0.86, ry: 0.4, squareness: 0.25 },
      { z: 1.08, yBase: 0.82, rx: 0.42, ry: 0.12, squareness: 0.2 },
    ],
    14
  );
  const ws = addPart(root, wsGeo, glassMat);
  tagWindow(ws, 'Window_Windshield');
  addPart(root, cache.getBoxGeo(1.98, 0.045, 0.05), chromeMat, [0, 1.22, 0.4], undefined, undefined, false);

  // Dual contoured offshore bolster bucket seats
  for (const s of [1, -1]) {
    const sx = s * 0.48;
    addPart(root, cache.getBoxGeo(0.54, 0.16, 0.56), seatMat, [sx, 0.58, -0.74]);
    addPart(root, cache.getBoxGeo(0.52, 0.62, 0.14), accentMat, [sx, 0.9, -1.0], [-0.18, 0, 0]);
    for (const bx of [-0.24, 0.24]) {
      addPart(root, cache.getBoxGeo(0.08, 0.44, 0.22), seatMat, [sx + bx, 0.86, -0.9], [-0.16, 0, 0], undefined, false);
    }
  }
  // Aft cockpit bench seat
  addPart(root, cache.getBoxGeo(1.76, 0.18, 0.54), seatMat, [0, 0.58, -1.96]);
  addPart(root, cache.getBoxGeo(1.76, 0.44, 0.15), seatMat, [0, 0.82, -2.22], [-0.15, 0, 0]);

  // Starboard helm dashboard (-X raw matches unified seatOffset [+0.46, ...]) + glowing chartplotters + throttles
  addPart(root, cache.getBoxGeo(1.74, 0.44, 0.46), interiorMat, [0, 0.72, 0.22]);
  addPart(root, cache.getBoxGeo(0.32, 0.16, 0.04), screenCyan, [-0.46, 0.94, 0.04], [-0.32, 0, 0], undefined, false, false);
  addPart(root, cache.getBoxGeo(0.24, 0.14, 0.04), screenAmber, [-0.08, 0.94, 0.04], [-0.32, 0, 0], undefined, false, false);
  for (const dx of [-0.18, -0.11]) {
    addPart(root, cache.getCylinderGeo(0.012, 0.012, 0.2, 6), chromeMat, [dx, 0.94, -0.02], [0.35, 0, 0], undefined, false, false);
  }
  addSteeringWheel(root, cache, pivots, [-0.46, 0.92, -0.08], -0.35, 0.18, true);

  // Twin sculpted cowled V8 outboards with aerodynamic lofted cowlings & bronze 3-blade Propeller_L/R
  const cowlGeo = createLoftedFuselage(
    'pb_outboard_cowl',
    [
      { z: -0.42, yCenter: 0, rx: 0.17, ryTop: 0.34, ryBot: 0.26, squareness: 0.45 },
      { z: 0.04, yCenter: 0.02, rx: 0.22, ryTop: 0.4, ryBot: 0.32, squareness: 0.42 },
      { z: 0.38, yCenter: 0.04, rx: 0.16, ryTop: 0.32, ryBot: 0.26, squareness: 0.35 },
    ],
    14
  );
  for (const [side, name] of [
    [1, 'Propeller_L'],
    [-1, 'Propeller_R'],
  ] as const) {
    const ex = side * 0.54;
    const ob = new THREE.Group();
    ob.position.set(ex, 0.68, -4.22);
    tagDetachable(ob);

    addPart(ob, cowlGeo, outboardMat);
    addPart(ob, cache.getBoxGeo(0.42, 0.065, 0.56), accentMat, [0, 0.16, -0.02], undefined, undefined, false);
    // Streamlined midsection leg, cavitation plate & skeg
    addPart(ob, cache.getBoxGeo(0.14, 0.86, 0.36), outboardMat, [0, -0.64, 0.08]);
    addPart(ob, cache.getBoxGeo(0.32, 0.04, 0.48), outboardMat, [0, -0.78, 0.04], undefined, undefined, false);
    addPart(ob, cache.getCylinderGeo(0.08, 0.055, 0.38, 10), outboardMat, [0, -0.94, 0.02], [Math.PI / 2, 0, 0], undefined, false);
    root.add(ob);

    addMarinePropeller(root, cache, pivots, name, [ex, -0.26, -4.42], 0.25, 3);
  }

  addWakeEmitter(root, pivots, 'Wake_L', [0.85, 0.0, -4.45]);
  addWakeEmitter(root, pivots, 'Wake_R', [-0.85, 0.0, -4.45]);

  // Port (red) / Starboard (green) bow nav lights + white stern anchor light
  addPart(root, cache.getSphereGeo(0.065, 8, 6), cache.getEmissive(0xff2222, 2.0), [0.36, 0.88, 4.35], undefined, undefined, false, false);
  addPart(root, cache.getSphereGeo(0.065, 8, 6), cache.getEmissive(0x22ff44, 2.0), [-0.36, 0.88, 4.35], undefined, undefined, false, false);
  addPart(root, cache.getCylinderGeo(0.018, 0.018, 0.62, 6), chromeMat, [0.92, 1.02, -3.55], undefined, undefined, false, false);
  addPart(root, cache.getSphereGeo(0.055, 8, 6), cache.getEmissive(0xffffff, 2.0), [0.92, 1.35, -3.55], undefined, undefined, false, false);
}

/**
 * 4. Luxury Yacht -> Multi-Deck Swept-Bow Motor Cruiser
 * Waterline around y = 0. Preserves Propeller_L/R, SteeringWheel (-0.35, 4.62, 0.35), Wake_L/R.
 */
function buildLuxuryYacht(
  root: THREE.Group,
  cache: SharedAssetCache,
  pivots: AssetPivots,
  paintHex: number
): void {
  const hullMat = cache.getPaint(paintHex, 0.14, 0.96);
  const navyMat = cache.getPaint(0x132744, 0.2, 0.88);
  const teakMat = cache.getPaint(0x9b6b3e, 0.68, 0.12);
  const sofaMat = cache.getFabric(0xf3f0e8, 0.78);
  const interiorWood = cache.getPaint(0x523724, 0.45, 0.25);
  const warmLight = cache.getEmissive(0xffe3b0, 1.05);
  const screenCyan = cache.getEmissive(0x2cd4ff, 1.0);
  const chromeMat = cache.getMetal(0xdce2e8, 0.15, 0.95);
  const glassMat = cache.getGlass(0x122638, 0.36);

  // Graceful multi-station swept-bow motor yacht hull
  const hullStations: HullStation[] = [
    { z: -8.85, yKeel: -0.92, yChine: -0.05, yDeck: 1.84, halfBeamChine: 2.38, halfBeamDeck: 2.66, deckCamber: 0.04 },
    { z: -5.4, yKeel: -0.98, yChine: -0.02, yDeck: 1.88, halfBeamChine: 2.48, halfBeamDeck: 2.74, deckCamber: 0.05 },
    { z: 0.4, yKeel: -1.0, yChine: 0.02, yDeck: 1.92, halfBeamChine: 2.48, halfBeamDeck: 2.76, deckCamber: 0.05 },
    { z: 4.8, yKeel: -0.92, yChine: 0.12, yDeck: 2.02, halfBeamChine: 2.18, halfBeamDeck: 2.54, deckCamber: 0.08 },
    { z: 7.9, yKeel: -0.68, yChine: 0.28, yDeck: 2.12, halfBeamChine: 1.56, halfBeamDeck: 2.02, deckCamber: 0.1 },
    { z: 10.6, yKeel: -0.26, yChine: 0.58, yDeck: 2.24, halfBeamChine: 0.78, halfBeamDeck: 1.24, deckCamber: 0.08 },
    { z: 12.15, yKeel: 0.35, yChine: 1.15, yDeck: 2.32, halfBeamChine: 0.12, halfBeamDeck: 0.26, deckCamber: 0.04 },
  ];
  addPart(root, createLoftedHull('yacht_hull', hullStations), hullMat);

  // Dark navy waterline boot-stripe along both flared hull sides
  for (const s of [1, -1]) {
    addPart(root, cache.getBoxGeo(0.08, 0.34, 15.2), navyMat, [s * 2.52, 0.14, -1.15], undefined, undefined, false);
    // Panoramic recessed hull-side cabin porthole windows (shatterable)
    const hullWin = addPart(root, cache.getBoxGeo(0.08, 0.48, 5.4), glassMat, [s * 2.66, 1.16, 0.95]);
    tagWindow(hullWin, `Window_Hull_${s > 0 ? 'L' : 'R'}`);
    addPart(root, cache.getBoxGeo(0.11, 0.06, 5.5), chromeMat, [s * 2.68, 1.42, 0.95], undefined, undefined, false);
    addPart(root, cache.getBoxGeo(0.11, 0.06, 5.5), chromeMat, [s * 2.68, 0.9, 0.95], undefined, undefined, false);
  }

  // Aft teak swim platform at waterline + transom steps + aft deck lounge
  addPart(root, cache.getBoxGeo(5.1, 0.24, 2.05), teakMat, [0, 0.22, -9.85]);
  for (const s of [1, -1]) {
    addPart(root, cache.getBoxGeo(0.76, 1.56, 0.86), hullMat, [s * 2.24, 1.05, -8.55]);
  }
  addPart(root, cache.getBoxGeo(4.9, 0.08, 3.85), teakMat, [0, 1.92, -6.95]);
  addPart(root, cache.getBoxGeo(4.65, 0.08, 4.9), teakMat, [0, 2.05, 5.45], [-0.025, 0, 0]);
  // Foredeck sunpad cushions + aft lounge sofa & teak table
  addPart(root, cache.getBoxGeo(2.86, 0.2, 2.55), sofaMat, [0, 2.2, 5.65], [-0.025, 0, 0]);
  addPart(root, cache.getBoxGeo(2.86, 0.22, 0.56), sofaMat, [0, 2.34, 4.46], [0.46, 0, 0]);
  addPart(root, cache.getBoxGeo(3.45, 0.44, 0.88), sofaMat, [0, 2.18, -8.12]);
  addPart(root, cache.getBoxGeo(1.48, 0.56, 0.86), teakMat, [0, 2.22, -6.78]);

  // Stainless steel bow safety rails & stanchions curving to bow pulpit
  for (const s of [1, -1]) {
    addPart(root, cache.getCylinderGeo(0.032, 0.032, 6.2, 6), chromeMat, [s * 1.85, 2.66, 6.4], [Math.PI / 2 - 0.03, s * -0.21, 0], undefined, false);
    for (let k = 0; k < 4; k++) {
      const rz = 3.9 + k * 1.65;
      const rx = 2.4 - k * 0.36;
      addPart(root, cache.getCylinderGeo(0.022, 0.022, 0.62, 6), chromeMat, [s * rx, 2.34, rz], undefined, undefined, false);
    }
  }

  // Main deck saloon superstructure (open glazed shell exposing warm illuminated luxury interior!)
  // Saloon lower sill, roof ceiling slab & structural aft/mid window mullions
  addPart(root, cache.getBoxGeo(4.36, 0.42, 8.55), hullMat, [0, 2.14, -0.82]);
  addPart(root, cache.getBoxGeo(4.42, 0.22, 9.15), hullMat, [0, 3.74, -1.05]);
  // Visible warm-lit luxury salon interior: L-shaped cream sofa, teak table, lower helm & ceiling light coves!
  addPart(root, cache.getBoxGeo(3.96, 0.06, 8.1), interiorWood, [0, 2.36, -0.82], undefined, undefined, false, false);
  addPart(root, cache.getBoxGeo(2.8, 0.42, 0.86), sofaMat, [0.45, 2.6, -2.55], undefined, undefined, false, false);
  addPart(root, cache.getBoxGeo(0.86, 0.42, 2.2), sofaMat, [1.42, 2.6, -1.45], undefined, undefined, false, false);
  addPart(root, cache.getBoxGeo(1.18, 0.42, 0.72), teakMat, [0.45, 2.6, -1.4], undefined, undefined, false, false);
  // Lower helm console + glowing nav screens
  addPart(root, cache.getBoxGeo(1.85, 0.66, 0.74), interiorWood, [-0.52, 2.7, 2.15], undefined, undefined, false, false);
  addPart(root, cache.getBoxGeo(0.42, 0.22, 0.04), screenCyan, [-0.52, 3.02, 1.82], [-0.24, 0, 0], undefined, false, false);
  for (const s of [1, -1]) {
    addPart(root, cache.getBoxGeo(0.08, 0.04, 6.8), warmLight, [s * 1.4, 3.61, -0.9], undefined, undefined, false, false);
    // Sleek angled structural window pillars
    for (const pz of [-4.85, -1.65, 1.55]) {
      addPart(root, cache.getBoxGeo(0.14, 1.32, 0.28), navyMat, [s * 2.12, 3.02, pz]);
    }
  }

  // Swept panoramic clear salon glass (Window_Salon_*)
  const sf = addPart(root, cache.getBoxGeo(4.1, 1.24, 0.08), glassMat, [0, 2.98, 3.45], [-0.45, 0, 0]);
  tagWindow(sf, 'Window_Salon_Front');
  for (const s of [1, -1]) {
    const ss = addPart(root, cache.getBoxGeo(0.08, 1.22, 7.65), glassMat, [s * 2.14, 3.0, -0.82]);
    tagWindow(ss, `Window_Salon_${s > 0 ? 'L' : 'R'}`);
  }
  const sa = addPart(root, cache.getBoxGeo(3.6, 1.36, 0.08), glassMat, [0, 2.98, -5.06]);
  tagWindow(sa, 'Window_Salon_Aft');

  // Sculpted upper flybridge deck + teak sole + curved wind deflector
  addPart(root, cache.getBoxGeo(4.16, 0.24, 6.95), hullMat, [0, 3.88, -1.58]);
  addPart(root, cache.getBoxGeo(3.86, 0.08, 6.45), teakMat, [0, 4.02, -1.62]);
  addPart(root, cache.getBoxGeo(3.92, 0.62, 0.14), hullMat, [0, 4.28, 1.72], [-0.32, 0, 0]);
  const fbWin = addPart(root, cache.getBoxGeo(3.7, 0.44, 0.07), glassMat, [0, 4.66, 1.54], [-0.42, 0, 0]);
  tagWindow(fbWin, 'Window_Flybridge');
  for (const s of [1, -1]) {
    addPart(root, cache.getBoxGeo(0.16, 0.56, 6.35), hullMat, [s * 1.98, 4.26, -1.52]);
  }

  // Flybridge helm console + glowing chartplotters + SteeringWheel (kept strictly at [-0.35, 4.62, 0.35]) + captain chairs
  addPart(root, cache.getBoxGeo(1.88, 0.72, 0.7), hullMat, [-0.1, 4.34, 0.74]);
  addPart(root, cache.getBoxGeo(0.4, 0.2, 0.04), screenCyan, [-0.35, 4.74, 0.46], [-0.36, 0, 0], undefined, false, false);
  addPart(root, cache.getBoxGeo(0.32, 0.18, 0.04), screenCyan, [0.16, 4.74, 0.46], [-0.36, 0, 0], undefined, false, false);
  addSteeringWheel(root, cache, pivots, [-0.35, 4.62, 0.35], -0.45, 0.22, true);
  for (const cx of [-0.35, 0.38]) {
    addPart(root, cache.getBoxGeo(0.5, 0.16, 0.5), sofaMat, [cx, 4.34, -0.32]);
    addPart(root, cache.getBoxGeo(0.48, 0.56, 0.12), sofaMat, [cx, 4.66, -0.56], [-0.14, 0, 0]);
  }
  // U-shaped flybridge dining sofa & aft wet bar
  addPart(root, cache.getBoxGeo(2.86, 0.42, 0.85), sofaMat, [0, 4.26, -3.55]);
  addPart(root, cache.getBoxGeo(1.32, 0.54, 0.72), teakMat, [0, 4.3, -2.55]);
  addPart(root, cache.getBoxGeo(0.75, 0.68, 1.1), hullMat, [1.45, 4.38, -2.25]);

  // Sculpted swept-back airfoil radar arch + bimini hardtop brow + dual KVH satcom domes + open-array radar
  const archGeo = createExtrudedProfile(
    'yacht_radar_arch',
    [
      [-1.35, 0],
      [-2.15, 0],
      [-2.78, 1.98],
      [-2.05, 1.98],
    ],
    0.28,
    0.04,
    0.04,
    1
  );
  for (const s of [1, -1]) {
    addPart(root, archGeo, hullMat, [s * 1.88, 4.16, -0.25], [0, -Math.PI / 2, 0]);
  }
  // Hardtop bimini roof shading flybridge
  addPart(root, cache.getBoxGeo(4.06, 0.16, 3.25), hullMat, [0, 6.14, -1.65]);
  addPart(root, cache.getBoxGeo(3.6, 0.05, 2.8), warmLight, [0, 6.05, -1.65], undefined, undefined, false, false);
  // Dual satcom radomes & open-array radar scanner bar
  for (const s of [1, -1]) {
    addPart(root, cache.getSphereGeo(0.36, 12, 8), hullMat, [s * 1.15, 6.46, -2.42]);
  }
  addPart(root, cache.getCylinderGeo(0.14, 0.18, 0.36, 8), hullMat, [0, 6.4, -2.18]);
  addPart(root, cache.getBoxGeo(1.38, 0.1, 0.22), hullMat, [0, 6.62, -2.18], undefined, undefined, false);
  addPart(root, cache.getCylinderGeo(0.032, 0.042, 1.15, 6), chromeMat, [0, 6.86, -2.42], undefined, undefined, false);
  addPart(root, cache.getSphereGeo(0.095, 8, 6), cache.getEmissive(0xffffff, 2.0), [0, 7.46, -2.42], undefined, undefined, false, false);

  // Twin submerged propeller shafts, P-brackets, bronze rudders & 4-blade Propeller_L / Propeller_R
  for (const [side, name] of [
    [1, 'Propeller_L'],
    [-1, 'Propeller_R'],
  ] as const) {
    const px = side * 1.25;
    addPart(root, cache.getCylinderGeo(0.07, 0.07, 2.5, 8), chromeMat, [px, -0.78, -6.95], [Math.PI / 2 - 0.14, 0, 0]);
    addPart(root, cache.getBoxGeo(0.09, 0.68, 0.36), chromeMat, [px, -0.58, -7.88]);
    // Bronze rudder behind propeller
    addPart(root, cache.getBoxGeo(0.07, 0.62, 0.44), cache.getMetal(0xba9040, 0.3, 0.88), [px, -0.76, -8.72]);
    addMarinePropeller(root, cache, pivots, name, [px, -0.96, -8.18], 0.44, 4);
  }

  addWakeEmitter(root, pivots, 'Wake_L', [1.75, 0.0, -10.95]);
  addWakeEmitter(root, pivots, 'Wake_R', [-1.75, 0.0, -10.95]);

  // Port (red) and Starboard (green) navigation lights on superstructure wings
  addPart(root, cache.getSphereGeo(0.11, 8, 6), cache.getEmissive(0xff2222, 2.0), [2.26, 3.74, 2.15], undefined, undefined, false, false);
  addPart(root, cache.getSphereGeo(0.11, 8, 6), cache.getEmissive(0x22ff44, 2.0), [-2.26, 3.74, 2.15], undefined, undefined, false, false);
}

const DEFAULT_MILITARY_BOAT_COLORS: Record<MilitaryBoatId, number> = {
  main_battle_tank: 0xbfa578, // Iconic M1A2 Abrams NATO CARC desert tan
  military_humvee: 0xbba274, // M1151 desert sand tan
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
