import * as THREE from 'three';
import type {
  CharacterArchetype,
  CharacterJoints,
  LoadedCharacterAsset,
} from './types';
import { SharedAssetCache } from './materialCache';

export const CHARACTER_ARCHETYPES: readonly CharacterArchetype[] = [
  'civilian_casual',
  'business_suit',
  'police_officer',
  'military_soldier',
];

const SKIN_TONES: readonly number[] = [
  0xf1c29b,
  0xdba279,
  0xc6865c,
  0x9a6242,
  0x6e422c,
  0xe7b690,
];

const HAIR_COLORS: readonly number[] = [
  0x1c1714,
  0x3b271a,
  0x6b472b,
  0xa67c46,
  0x2c2927,
  0x573725,
];

const CASUAL_TOP_COLORS: readonly number[] = [
  0x2b506e,
  0x8c2f39,
  0x2f5e4e,
  0xd4d0c8,
  0x353941,
  0xc46d3b,
];

const CASUAL_PANTS_COLORS: readonly number[] = [
  0x283c54,
  0x1f242c,
  0x7a6a53,
  0x3a4a5e,
];

const SUIT_COLORS: readonly number[] = [
  0x1d232d,
  0x2b303a,
  0x1c2838,
  0x332d2b,
];

const TIE_COLORS: readonly number[] = [
  0x7c1d26,
  0x1d3f6e,
  0x264e3b,
  0x614124,
];

const latheGeoCache = new Map<string, THREE.LatheGeometry>();

function getCachedLatheGeo(
  key: string,
  profile: ReadonlyArray<readonly [number, number]>,
  segments = 12,
  phiStart = 0,
  phiLength = Math.PI * 2
): THREE.LatheGeometry {
  const fullKey = `${key}_${segments}_${phiStart.toFixed(2)}_${phiLength.toFixed(2)}`;
  let geo = latheGeoCache.get(fullKey);
  if (!geo) {
    const points = profile.map(([r, y]) => new THREE.Vector2(r, y));
    geo = new THREE.LatheGeometry(points, segments, phiStart, phiLength);
    geo.computeVertexNormals();
    latheGeoCache.set(fullKey, geo);
  }
  return geo;
}

function makeMesh(
  geo: THREE.BufferGeometry,
  mat: THREE.Material,
  name?: string
): THREE.Mesh {
  const mesh = new THREE.Mesh(geo, mat);
  if (name) mesh.name = name;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

function pick<T>(arr: readonly T[], index: number): T {
  const len = arr.length;
  return arr[((index % len) + len) % len];
}

// Smooth organic anatomical profiles for LatheGeometry (radius, y)
const PELVIS_PROFILE: ReadonlyArray<readonly [number, number]> = [
  [0.002, -0.095],
  [0.118, -0.08],
  [0.146, -0.02],
  [0.142, 0.055],
  [0.128, 0.105],
  [0.002, 0.115],
];

const TORSO_ATHLETIC_PROFILE: ReadonlyArray<readonly [number, number]> = [
  [0.002, -0.02],
  [0.126, 0.0],
  [0.122, 0.08],
  [0.136, 0.18],
  [0.156, 0.29],
  [0.162, 0.37],
  [0.136, 0.425],
  [0.072, 0.455],
  [0.002, 0.462],
];

const HOODIE_TORSO_PROFILE: ReadonlyArray<readonly [number, number]> = [
  [0.002, -0.06],
  [0.134, -0.05],
  [0.144, 0.02],
  [0.142, 0.12],
  [0.156, 0.24],
  [0.168, 0.36],
  [0.144, 0.425],
  [0.082, 0.455],
  [0.002, 0.462],
];

const BLAZER_TORSO_PROFILE: ReadonlyArray<readonly [number, number]> = [
  [0.002, -0.14],
  [0.152, -0.13],
  [0.144, -0.04],
  [0.132, 0.07],
  [0.148, 0.2],
  [0.166, 0.34],
  [0.168, 0.405],
  [0.134, 0.442],
  [0.076, 0.46],
  [0.002, 0.466],
];

const PLATE_CARRIER_PROFILE: ReadonlyArray<readonly [number, number]> = [
  [0.002, 0.055],
  [0.148, 0.065],
  [0.158, 0.16],
  [0.17, 0.28],
  [0.166, 0.365],
  [0.122, 0.41],
  [0.002, 0.418],
];

const POLICE_CAP_CROWN_PROFILE: ReadonlyArray<readonly [number, number]> = [
  [0.098, 0.0],
  [0.102, 0.024],
  [0.116, 0.058],
  [0.122, 0.082],
  [0.105, 0.094],
  [0.002, 0.098],
];

const COMBAT_HELMET_PROFILE: ReadonlyArray<readonly [number, number]> = [
  [0.118, -0.015],
  [0.122, 0.018],
  [0.121, 0.052],
  [0.11, 0.088],
  [0.084, 0.116],
  [0.044, 0.132],
  [0.002, 0.136],
];

interface HeadOptions {
  skinMat: THREE.Material;
  hairMat: THREE.Material;
  eyeMat: THREE.Material;
  archetype: CharacterArchetype;
  variant: number;
  cache: SharedAssetCache;
}

function buildSculptedHead(head: THREE.Group, opts: HeadOptions): void {
  const { skinMat, hairMat, eyeMat, archetype, variant, cache } = opts;

  // Neck
  const neck = makeMesh(cache.getCylinderGeo(0.05, 0.06, 0.115, 10), skinMat, 'Neck');
  neck.position.set(0, 0.048, -0.002);
  head.add(neck);

  // Cranium (smooth sculpted oval)
  const cranium = makeMesh(cache.getSphereGeo(0.103, 14, 12), skinMat, 'Cranium');
  cranium.scale.set(0.92, 1.08, 1.02);
  cranium.position.set(0, 0.186, 0.004);
  head.add(cranium);

  // Jaw / chin contour
  const jaw = makeMesh(cache.getSphereGeo(0.076, 12, 10), skinMat, 'Jaw');
  jaw.scale.set(0.84, 0.86, 0.92);
  jaw.position.set(0, 0.126, 0.024);
  head.add(jaw);

  // Sculpted nose
  const nose = makeMesh(cache.getCapsuleGeo(0.011, 0.022, 4, 8), skinMat, 'Nose');
  nose.position.set(0, 0.166, 0.104);
  nose.rotation.x = -0.24;
  head.add(nose);

  // Ears
  const earGeo = cache.getSphereGeo(0.023, 8, 8);
  for (const side of [-1, 1]) {
    const ear = makeMesh(earGeo, skinMat, side > 0 ? 'Ear_L' : 'Ear_R');
    ear.scale.set(0.42, 1.15, 0.72);
    ear.position.set(side * 0.095, 0.174, -0.004);
    head.add(ear);
  }

  // Eyes & brow ridges
  const eyeGeo = cache.getSphereGeo(0.0115, 8, 8);
  const browGeo = cache.getCapsuleGeo(0.006, 0.022, 4, 6);
  for (const side of [-1, 1]) {
    const eye = makeMesh(eyeGeo, eyeMat);
    eye.position.set(side * 0.034, 0.186, 0.094);
    head.add(eye);

    const brow = makeMesh(browGeo, hairMat);
    brow.position.set(side * 0.034, 0.204, 0.095);
    brow.rotation.z = Math.PI * 0.5 + side * 0.08;
    head.add(brow);
  }

  // Archetype-specific hair or headgear
  if (archetype === 'police_officer') {
    addCroppedHair(head, hairMat, cache);
    addPolicePeakedCap(head, cache);
  } else if (archetype === 'military_soldier') {
    addCroppedHair(head, hairMat, cache);
    addCombatHelmet(head, cache, variant);
  } else if (archetype === 'business_suit') {
    addExecutiveHair(head, hairMat, cache, variant);
  } else {
    addCasualHairVariant(head, hairMat, cache, variant);
  }
}

function addCroppedHair(
  head: THREE.Group,
  hairMat: THREE.Material,
  cache: SharedAssetCache
): void {
  const cap = makeMesh(cache.getSphereGeo(0.104, 12, 10), hairMat, 'HairCrop');
  cap.scale.set(0.94, 0.88, 1.03);
  cap.position.set(0, 0.212, -0.01);
  head.add(cap);
}

function addExecutiveHair(
  head: THREE.Group,
  hairMat: THREE.Material,
  cache: SharedAssetCache,
  variant: number
): void {
  // Sleek styled side-parted hair
  const base = makeMesh(cache.getSphereGeo(0.108, 12, 10), hairMat, 'HairBase');
  base.scale.set(0.95, 0.96, 1.05);
  base.position.set(0, 0.214, -0.01);
  head.add(base);

  const sweep = makeMesh(cache.getCapsuleGeo(0.034, 0.075, 5, 10), hairMat, 'HairSweep');
  const partSide = variant % 2 === 0 ? 1 : -1;
  sweep.position.set(partSide * 0.018, 0.268, 0.025);
  sweep.rotation.set(0.28, 0, Math.PI * 0.5 - partSide * 0.16);
  sweep.scale.set(0.75, 1.0, 1.15);
  head.add(sweep);
}

function addCasualHairVariant(
  head: THREE.Group,
  hairMat: THREE.Material,
  cache: SharedAssetCache,
  variant: number
): void {
  const style = ((variant % 4) + 4) % 4;
  if (style === 0) {
    // Textured short crop
    addCroppedHair(head, hairMat, cache);
    const tuft = makeMesh(cache.getSphereGeo(0.068, 10, 8), hairMat, 'HairTop');
    tuft.scale.set(1.12, 0.55, 1.2);
    tuft.position.set(0, 0.278, 0.015);
    head.add(tuft);
  } else if (style === 1) {
    // Medium swept hair
    addExecutiveHair(head, hairMat, cache, variant);
    const backFlow = makeMesh(cache.getSphereGeo(0.078, 10, 8), hairMat, 'HairBack');
    backFlow.scale.set(1.12, 1.05, 0.72);
    backFlow.position.set(0, 0.175, -0.068);
    head.add(backFlow);
  } else if (style === 2) {
    // Smooth pulled-back ponytail / bun
    const scalp = makeMesh(cache.getSphereGeo(0.106, 12, 10), hairMat, 'HairScalp');
    scalp.scale.set(0.95, 0.96, 1.04);
    scalp.position.set(0, 0.21, -0.01);
    head.add(scalp);

    const bun = makeMesh(cache.getSphereGeo(0.048, 10, 8), hairMat, 'HairBun');
    bun.scale.set(0.95, 0.95, 1.15);
    bun.position.set(0, 0.205, -0.118);
    head.add(bun);

    const tail = makeMesh(cache.getCapsuleGeo(0.026, 0.09, 5, 8), hairMat, 'HairTail');
    tail.position.set(0, 0.138, -0.132);
    tail.rotation.x = 0.22;
    head.add(tail);
  } else {
    // Curly voluminous tapered hair
    const crown = makeMesh(cache.getSphereGeo(0.114, 12, 10), hairMat, 'HairCurlCrown');
    crown.scale.set(1.02, 0.92, 1.05);
    crown.position.set(0, 0.236, -0.008);
    head.add(crown);

    const puffOffsets: ReadonlyArray<readonly [number, number, number]> = [
      [0, 0.292, 0.015],
      [0.058, 0.274, 0.01],
      [-0.058, 0.274, 0.01],
      [0, 0.268, -0.062],
    ];
    const puffGeo = cache.getSphereGeo(0.048, 10, 8);
    for (const [x, y, z] of puffOffsets) {
      const puff = makeMesh(puffGeo, hairMat);
      puff.position.set(x, y, z);
      head.add(puff);
    }
  }
}

function addPolicePeakedCap(head: THREE.Group, cache: SharedAssetCache): void {
  const navyMat = cache.getFabric(0x162238, 0.72);
  const visorMat = cache.getPaint(0x111318, 0.14, 0.92);
  const goldMat = cache.getMetal(0xd4af37, 0.24, 0.9);

  const capGroup = new THREE.Group();
  capGroup.name = 'PoliceCap';
  capGroup.position.set(0, 0.228, 0.004);
  capGroup.rotation.x = -0.08;
  head.add(capGroup);

  // Sculpted peaked crown
  const crownGeo = getCachedLatheGeo('police_cap_crown', POLICE_CAP_CROWN_PROFILE, 12);
  const crown = makeMesh(crownGeo, navyMat, 'CapCrown');
  crown.scale.set(0.98, 1.0, 1.08);
  capGroup.add(crown);

  // Glossy black hatband
  const band = makeMesh(cache.getCylinderGeo(0.101, 0.101, 0.022, 12), visorMat, 'CapBand');
  band.scale.set(0.98, 1.0, 1.08);
  band.position.set(0, 0.014, 0);
  capGroup.add(band);

  // Gold cord across front
  const cord = makeMesh(cache.getCapsuleGeo(0.005, 0.09, 4, 8), goldMat, 'CapCord');
  cord.rotation.z = Math.PI * 0.5;
  cord.position.set(0, 0.022, 0.105);
  capGroup.add(cord);

  // Curved glossy visor brim
  const visor = makeMesh(cache.getSphereGeo(0.092, 12, 8), visorMat, 'CapVisor');
  visor.scale.set(1.06, 0.14, 0.85);
  visor.position.set(0, 0.006, 0.088);
  visor.rotation.x = 0.18;
  capGroup.add(visor);

  // Front metallic SFPD cap badge
  const badge = makeMesh(cache.getCylinderGeo(0.016, 0.016, 0.006, 10), goldMat, 'CapBadge');
  badge.rotation.x = Math.PI * 0.5 - 0.18;
  badge.position.set(0, 0.056, 0.116);
  capGroup.add(badge);
}

function addCombatHelmet(
  head: THREE.Group,
  cache: SharedAssetCache,
  variant: number
): void {
  const helmetHex = variant % 2 === 0 ? 0x454f38 : 0x56503f;
  const helmetMat = cache.getFabric(helmetHex, 0.58);
  const strapMat = cache.getFabric(0x272a22, 0.85);
  const goggleFrameMat = cache.getRubber();
  const visorGlassMat = cache.getGlass(0x1b2b36, 0.72);

  const helmetGroup = new THREE.Group();
  helmetGroup.name = 'CombatHelmet';
  helmetGroup.position.set(0, 0.194, -0.004);
  head.add(helmetGroup);

  // Curved ACH/FAST dome
  const domeGeo = getCachedLatheGeo('combat_helmet', COMBAT_HELMET_PROFILE, 12);
  const dome = makeMesh(domeGeo, helmetMat, 'HelmetShell');
  dome.scale.set(0.97, 1.0, 1.08);
  helmetGroup.add(dome);

  // Tactical goggle strap around shell
  const strap = makeMesh(cache.getCylinderGeo(0.123, 0.123, 0.024, 12), strapMat, 'GoggleStrap');
  strap.scale.set(0.97, 1.0, 1.08);
  strap.position.set(0, 0.036, 0);
  helmetGroup.add(strap);

  // Curved ballistic goggles resting on front brow
  const goggleFrame = makeMesh(
    cache.getCapsuleGeo(0.026, 0.095, 5, 10),
    goggleFrameMat,
    'GoggleFrame'
  );
  goggleFrame.rotation.z = Math.PI * 0.5;
  goggleFrame.scale.set(0.85, 1.0, 0.65);
  goggleFrame.position.set(0, 0.036, 0.126);
  helmetGroup.add(goggleFrame);

  const goggleLens = makeMesh(
    cache.getCapsuleGeo(0.021, 0.084, 5, 10),
    visorGlassMat,
    'GoggleLens'
  );
  goggleLens.rotation.z = Math.PI * 0.5;
  goggleLens.scale.set(0.78, 1.0, 0.52);
  goggleLens.position.set(0, 0.036, 0.136);
  helmetGroup.add(goggleLens);

  // Chinstrap arcs on each side
  const chinGeo = cache.getCapsuleGeo(0.005, 0.095, 4, 6);
  for (const side of [-1, 1]) {
    const cs = makeMesh(chinGeo, strapMat);
    cs.position.set(side * 0.088, -0.055, 0.022);
    cs.rotation.z = side * 0.28;
    cs.rotation.x = -0.22;
    helmetGroup.add(cs);
  }
}

interface LimbArmOptions {
  side: 1 | -1;
  upperMat: THREE.Material;
  lowerMat: THREE.Material;
  handMat: THREE.Material;
  cuffMat?: THREE.Material;
  sleeveShort?: boolean;
  cache: SharedAssetCache;
}

function buildArm(arm: THREE.Group, opts: LimbArmOptions): void {
  const { side, upperMat, lowerMat, handMat, cuffMat, sleeveShort, cache } = opts;

  // Rounded deltoid shoulder cap
  const shoulder = makeMesh(cache.getSphereGeo(0.062, 10, 8), upperMat, 'ShoulderCap');
  shoulder.scale.set(1.0, 1.08, 0.96);
  arm.add(shoulder);

  if (sleeveShort) {
    // Short sleeve upper half + bare lower upper-arm
    const sleeve = makeMesh(cache.getCapsuleGeo(0.054, 0.095, 5, 10), upperMat, 'ShortSleeve');
    sleeve.position.set(0, -0.068, 0);
    arm.add(sleeve);

    const bicep = makeMesh(cache.getCapsuleGeo(0.045, 0.155, 5, 10), lowerMat, 'UpperArmSkin');
    bicep.position.set(0, -0.175, 0);
    arm.add(bicep);
  } else {
    // Full-sleeve upper arm
    const upperArm = makeMesh(cache.getCapsuleGeo(0.05, 0.19, 5, 10), upperMat, 'UpperArm');
    upperArm.position.set(0, -0.145, 0);
    arm.add(upperArm);
  }

  // Smooth elbow transition
  const elbow = makeMesh(cache.getSphereGeo(0.043, 10, 8), lowerMat, 'Elbow');
  elbow.position.set(0, -0.295, -0.004);
  arm.add(elbow);

  // Forearm
  const forearm = makeMesh(cache.getCapsuleGeo(0.04, 0.18, 5, 10), lowerMat, 'Forearm');
  forearm.position.set(0, -0.425, 0.004);
  arm.add(forearm);

  // Optional crisp shirt cuff or tactical wrist cuff
  if (cuffMat) {
    const cuff = makeMesh(cache.getCylinderGeo(0.041, 0.038, 0.032, 10), cuffMat, 'WristCuff');
    cuff.position.set(0, -0.542, 0.006);
    arm.add(cuff);
  }

  // Sculpted hand palm + subtle thumb
  const palm = makeMesh(cache.getSphereGeo(0.041, 10, 8), handMat, 'Hand');
  palm.scale.set(0.62, 1.18, 0.94);
  palm.position.set(0, -0.602, 0.008);
  arm.add(palm);

  const thumb = makeMesh(cache.getCapsuleGeo(0.011, 0.028, 4, 6), handMat, 'Thumb');
  thumb.position.set(-side * 0.022, -0.586, 0.032);
  thumb.rotation.set(0.35, 0, side * 0.42);
  arm.add(thumb);
}

type FootwearStyle = 'sneaker' | 'dress' | 'tactical_boot' | 'combat_boot';

interface LimbLegOptions {
  pantsMat: THREE.Material;
  shoeMat: THREE.Material;
  soleMat: THREE.Material;
  footwear: FootwearStyle;
  kneePadMat?: THREE.Material;
  cargoPocketMat?: THREE.Material;
  side: 1 | -1;
  cache: SharedAssetCache;
}

function buildLeg(leg: THREE.Group, opts: LimbLegOptions): void {
  const {
    pantsMat,
    shoeMat,
    soleMat,
    footwear,
    kneePadMat,
    cargoPocketMat,
    side,
    cache,
  } = opts;

  // Rounded hip joint blend
  const hipCap = makeMesh(cache.getSphereGeo(0.08, 10, 8), pantsMat, 'HipJoint');
  leg.add(hipCap);

  // Thigh
  const thigh = makeMesh(cache.getCapsuleGeo(0.072, 0.28, 5, 10), pantsMat, 'Thigh');
  thigh.position.set(0, -0.21, 0);
  leg.add(thigh);

  // Optional smooth cargo pocket on outer thigh (military)
  if (cargoPocketMat) {
    const pocket = makeMesh(cache.getCapsuleGeo(0.024, 0.075, 4, 8), cargoPocketMat, 'CargoPocket');
    pocket.scale.set(0.55, 1.0, 1.25);
    pocket.position.set(side * 0.066, -0.23, 0.008);
    leg.add(pocket);
  }

  // Knee
  const knee = makeMesh(cache.getSphereGeo(0.06, 10, 8), pantsMat, 'Knee');
  knee.position.set(0, -0.43, 0.005);
  leg.add(knee);

  if (kneePadMat) {
    const pad = makeMesh(cache.getSphereGeo(0.044, 10, 8), kneePadMat, 'KneePad');
    pad.scale.set(0.95, 1.15, 0.55);
    pad.position.set(0, -0.43, 0.052);
    leg.add(pad);
  }

  // Calf
  const calf = makeMesh(cache.getCapsuleGeo(0.054, 0.31, 5, 10), pantsMat, 'Calf');
  calf.position.set(0, -0.64, -0.004);
  leg.add(calf);

  // Sculpted footwear resting cleanly at local y = -0.94 (world y = 0.00)
  const isBoot = footwear === 'tactical_boot' || footwear === 'combat_boot';
  const soleHeight = isBoot ? 0.034 : 0.026;
  const soleY = -0.94 + soleHeight * 0.5;

  // Elliptical smooth sole
  const sole = makeMesh(
    cache.getCylinderGeo(0.052, 0.055, soleHeight, 12),
    soleMat,
    'ShoeSole'
  );
  sole.scale.set(0.96, 1.0, footwear === 'dress' ? 2.15 : 1.98);
  sole.position.set(0, soleY, 0.036);
  leg.add(sole);

  // Rounded vamp / upper foot
  const upper = makeMesh(cache.getCapsuleGeo(0.045, 0.095, 5, 10), shoeMat, 'ShoeUpper');
  upper.rotation.x = Math.PI * 0.5;
  upper.scale.set(1.04, footwear === 'dress' ? 1.15 : 1.02, 0.78);
  upper.position.set(0, soleY + soleHeight * 0.5 + 0.02, 0.036);
  leg.add(upper);

  // Heel / ankle collar
  if (isBoot) {
    const bootShaft = makeMesh(
      cache.getCylinderGeo(0.056, 0.052, 0.14, 10),
      shoeMat,
      'BootShaft'
    );
    bootShaft.position.set(0, -0.815, -0.002);
    leg.add(bootShaft);
  } else {
    const ankleCollar = makeMesh(
      cache.getCylinderGeo(0.049, 0.051, 0.05, 10),
      shoeMat,
      'ShoeCollar'
    );
    ankleCollar.position.set(0, -0.875, -0.002);
    leg.add(ankleCollar);
  }
}

function addTorsoBase(
  spine: THREE.Group,
  profileKey: string,
  profile: ReadonlyArray<readonly [number, number]>,
  mat: THREE.Material,
  scaleX = 1.22,
  scaleZ = 0.78
): THREE.Mesh {
  const geo = getCachedLatheGeo(profileKey, profile, 12);
  const torso = makeMesh(geo, mat, 'Torso');
  torso.scale.set(scaleX, 1.0, scaleZ);
  spine.add(torso);

  return torso;
}

function addShoulderBridge(
  spine: THREE.Group,
  mat: THREE.Material,
  cache: SharedAssetCache,
  radius = 0.064
): void {
  const bridge = makeMesh(cache.getCapsuleGeo(radius, 0.34, 5, 10), mat, 'ShoulderBridge');
  bridge.rotation.z = Math.PI * 0.5;
  bridge.scale.set(0.95, 1.0, 1.05);
  bridge.position.set(0, 0.388, 0);
  spine.add(bridge);
}

function addWaistBelt(
  hips: THREE.Group,
  beltMat: THREE.Material,
  buckleMat: THREE.Material,
  cache: SharedAssetCache,
  thickness = 0.044,
  y = 0.072
): void {
  const belt = makeMesh(cache.getCylinderGeo(0.145, 0.146, thickness, 14), beltMat, 'WaistBelt');
  belt.scale.set(1.16, 1.0, 0.8);
  belt.position.set(0, y, 0);
  hips.add(belt);

  const buckle = makeMesh(
    cache.getCapsuleGeo(thickness * 0.42, 0.032, 4, 8),
    buckleMat,
    'BeltBuckle'
  );
  buckle.rotation.z = Math.PI * 0.5;
  buckle.scale.set(1.0, 1.0, 0.55);
  buckle.position.set(0, y, 0.118);
  hips.add(buckle);
}

function buildCivilianCasual(
  hips: THREE.Group,
  spine: THREE.Group,
  head: THREE.Group,
  armL: THREE.Group,
  armR: THREE.Group,
  legL: THREE.Group,
  legR: THREE.Group,
  cache: SharedAssetCache,
  variant: number
): void {
  const skinMat = cache.getSkin(pick(SKIN_TONES, variant));
  const hairMat = cache.getFabric(pick(HAIR_COLORS, variant + 1), 0.78);
  const eyeMat = cache.getPaint(0x161412, 0.12, 0.9);
  const topMat = cache.getFabric(pick(CASUAL_TOP_COLORS, variant), 0.86);
  const pantsMat = cache.getFabric(pick(CASUAL_PANTS_COLORS, variant), 0.88);
  const sneakerMat = cache.getFabric(variant % 2 === 0 ? 0x2a2d34 : 0xdad7d0, 0.68);
  const soleMat = cache.getFabric(0xefede8, 0.72);
  const isHoodie = variant % 2 === 0;

  // Pelvis
  const pelvisGeo = getCachedLatheGeo('pelvis', PELVIS_PROFILE, 12);
  const pelvis = makeMesh(pelvisGeo, pantsMat, 'Pelvis');
  pelvis.scale.set(1.14, 1.0, 0.78);
  hips.add(pelvis);

  // Torso: hoodie/jacket or fitted t-shirt
  if (isHoodie) {
    addTorsoBase(spine, 'hoodie_torso', HOODIE_TORSO_PROFILE, topMat, 1.24, 0.82);
    addShoulderBridge(spine, topMat, cache, 0.068);

    // Sculpted relaxed hood resting behind neck
    const hood = makeMesh(cache.getSphereGeo(0.088, 10, 8), topMat, 'HoodieHood');
    hood.scale.set(1.18, 0.72, 1.05);
    hood.position.set(0, 0.425, -0.072);
    spine.add(hood);

    // Front kangaroo pocket subtle volume
    const pocket = makeMesh(cache.getCapsuleGeo(0.036, 0.15, 5, 10), topMat, 'HoodiePocket');
    pocket.rotation.z = Math.PI * 0.5;
    pocket.scale.set(1.0, 1.0, 0.42);
    pocket.position.set(0, 0.075, 0.106);
    spine.add(pocket);
  } else {
    addTorsoBase(spine, 'torso_athletic', TORSO_ATHLETIC_PROFILE, topMat, 1.2, 0.76);
    addShoulderBridge(spine, topMat, cache, 0.062);

    // Crew-neck collar ring
    const collar = makeMesh(cache.getCylinderGeo(0.074, 0.082, 0.026, 12), topMat, 'TShirtCollar');
    collar.position.set(0, 0.445, 0);
    spine.add(collar);
  }

  buildSculptedHead(head, {
    skinMat,
    hairMat,
    eyeMat,
    archetype: 'civilian_casual',
    variant,
    cache,
  });

  buildArm(armL, {
    side: 1,
    upperMat: topMat,
    lowerMat: isHoodie ? topMat : skinMat,
    handMat: skinMat,
    sleeveShort: !isHoodie,
    cache,
  });
  buildArm(armR, {
    side: -1,
    upperMat: topMat,
    lowerMat: isHoodie ? topMat : skinMat,
    handMat: skinMat,
    sleeveShort: !isHoodie,
    cache,
  });

  buildLeg(legL, {
    side: 1,
    pantsMat,
    shoeMat: sneakerMat,
    soleMat,
    footwear: 'sneaker',
    cache,
  });
  buildLeg(legR, {
    side: -1,
    pantsMat,
    shoeMat: sneakerMat,
    soleMat,
    footwear: 'sneaker',
    cache,
  });
}

function buildBusinessSuit(
  hips: THREE.Group,
  spine: THREE.Group,
  head: THREE.Group,
  armL: THREE.Group,
  armR: THREE.Group,
  legL: THREE.Group,
  legR: THREE.Group,
  cache: SharedAssetCache,
  variant: number
): void {
  const skinMat = cache.getSkin(pick(SKIN_TONES, variant + 2));
  const hairMat = cache.getFabric(pick(HAIR_COLORS, variant), 0.72);
  const eyeMat = cache.getPaint(0x161412, 0.12, 0.9);
  const suitMat = cache.getFabric(pick(SUIT_COLORS, variant), 0.76);
  const shirtMat = cache.getFabric(0xf0f2f5, 0.74);
  const tieMat = cache.getFabric(pick(TIE_COLORS, variant), 0.56);
  const leatherMat = cache.getPaint(0x1d1410, 0.22, 0.65);
  const buckleMat = cache.getMetal(0xc9cdd4, 0.25, 0.9);

  // Pelvis (dress slacks)
  const pelvisGeo = getCachedLatheGeo('pelvis', PELVIS_PROFILE, 12);
  const pelvis = makeMesh(pelvisGeo, suitMat, 'Pelvis');
  pelvis.scale.set(1.13, 1.0, 0.78);
  hips.add(pelvis);

  addWaistBelt(hips, leatherMat, buckleMat, cache, 0.036, 0.068);

  // Tailored blazer body
  addTorsoBase(spine, 'blazer_torso', BLAZER_TORSO_PROFILE, suitMat, 1.24, 0.8);
  addShoulderBridge(spine, suitMat, cache, 0.066);

  // Crisp collared dress shirt V-insert
  const shirtV = makeMesh(cache.getCapsuleGeo(0.048, 0.13, 5, 10), shirtMat, 'ShirtFront');
  shirtV.scale.set(1.05, 1.0, 0.42);
  shirtV.position.set(0, 0.345, 0.114);
  spine.add(shirtV);

  const shirtCollar = makeMesh(cache.getCylinderGeo(0.068, 0.078, 0.042, 12), shirtMat, 'ShirtCollar');
  shirtCollar.position.set(0, 0.448, 0.002);
  spine.add(shirtCollar);

  // Sculpted blazer lapels flanking the shirt V
  const lapelGeo = cache.getCapsuleGeo(0.018, 0.19, 4, 8);
  for (const side of [-1, 1]) {
    const lapel = makeMesh(lapelGeo, suitMat, side > 0 ? 'Lapel_L' : 'Lapel_R');
    lapel.scale.set(1.0, 1.0, 0.45);
    lapel.position.set(side * 0.056, 0.325, 0.12);
    lapel.rotation.z = side * 0.26;
    spine.add(lapel);
  }

  // Sculpted necktie (knot + tapered blade)
  const tieKnot = makeMesh(cache.getSphereGeo(0.019, 8, 8), tieMat, 'TieKnot');
  tieKnot.scale.set(1.0, 1.15, 0.65);
  tieKnot.position.set(0, 0.422, 0.104);
  spine.add(tieKnot);

  const tieBlade = makeMesh(cache.getCapsuleGeo(0.018, 0.18, 4, 8), tieMat, 'TieBlade');
  tieBlade.scale.set(1.15, 1.0, 0.32);
  tieBlade.position.set(0, 0.305, 0.129);
  spine.add(tieBlade);

  buildSculptedHead(head, {
    skinMat,
    hairMat,
    eyeMat,
    archetype: 'business_suit',
    variant,
    cache,
  });

  buildArm(armL, {
    side: 1,
    upperMat: suitMat,
    lowerMat: suitMat,
    handMat: skinMat,
    cuffMat: shirtMat,
    cache,
  });
  buildArm(armR, {
    side: -1,
    upperMat: suitMat,
    lowerMat: suitMat,
    handMat: skinMat,
    cuffMat: shirtMat,
    cache,
  });

  buildLeg(legL, {
    side: 1,
    pantsMat: suitMat,
    shoeMat: leatherMat,
    soleMat: cache.getRubber(),
    footwear: 'dress',
    cache,
  });
  buildLeg(legR, {
    side: -1,
    pantsMat: suitMat,
    shoeMat: leatherMat,
    soleMat: cache.getRubber(),
    footwear: 'dress',
    cache,
  });
}

function buildPoliceOfficer(
  hips: THREE.Group,
  spine: THREE.Group,
  head: THREE.Group,
  armL: THREE.Group,
  armR: THREE.Group,
  legL: THREE.Group,
  legR: THREE.Group,
  cache: SharedAssetCache,
  variant: number
): void {
  const skinMat = cache.getSkin(pick(SKIN_TONES, variant + 3));
  const hairMat = cache.getFabric(pick(HAIR_COLORS, variant + 2), 0.76);
  const eyeMat = cache.getPaint(0x161412, 0.12, 0.9);
  const navyMat = cache.getFabric(0x162238, 0.78);
  const navyPantsMat = cache.getFabric(0x131c2e, 0.82);
  const beltMat = cache.getPaint(0x141518, 0.32, 0.45);
  const goldMat = cache.getMetal(0xd8b23c, 0.22, 0.92);
  const silverMat = cache.getMetal(0xcbd1d9, 0.24, 0.9);
  const bootMat = cache.getPaint(0x14161a, 0.28, 0.52);
  const shortSleeve = variant % 2 === 0;

  // Pelvis
  const pelvisGeo = getCachedLatheGeo('pelvis', PELVIS_PROFILE, 12);
  const pelvis = makeMesh(pelvisGeo, navyPantsMat, 'Pelvis');
  pelvis.scale.set(1.15, 1.0, 0.8);
  hips.add(pelvis);

  // Heavy-duty police utility belt with rounded pouches & holster
  addWaistBelt(hips, beltMat, silverMat, cache, 0.056, 0.072);

  // Duty belt pouches (capsules/cylinders — zero boxes)
  const pouchSpecs: ReadonlyArray<{
    x: number;
    z: number;
    ry: number;
    r: number;
    len: number;
    name: string;
  }> = [
    { x: 0.135, z: 0.075, ry: 0.55, r: 0.024, len: 0.052, name: 'MagPouch' },
    { x: 0.168, z: -0.025, ry: 1.45, r: 0.026, len: 0.072, name: 'RadioPouch' },
    { x: -0.155, z: 0.045, ry: -0.85, r: 0.028, len: 0.088, name: 'SidearmHolster' },
    { x: -0.115, z: -0.095, ry: -2.4, r: 0.025, len: 0.042, name: 'CuffCase' },
    { x: 0.095, z: -0.102, ry: 2.5, r: 0.022, len: 0.058, name: 'UtilityPouch' },
  ];
  for (const p of pouchSpecs) {
    const pouch = makeMesh(cache.getCapsuleGeo(p.r, p.len, 4, 8), beltMat, p.name);
    pouch.position.set(p.x, 0.058, p.z);
    pouch.rotation.y = p.ry;
    pouch.scale.set(0.85, 1.0, 0.65);
    hips.add(pouch);
  }

  // SFPD uniform shirt torso
  addTorsoBase(spine, 'torso_athletic', TORSO_ATHLETIC_PROFILE, navyMat, 1.24, 0.8);
  addShoulderBridge(spine, navyMat, cache, 0.066);

  // Uniform collar & dark undershirt V
  const collar = makeMesh(cache.getCylinderGeo(0.072, 0.084, 0.036, 12), navyMat, 'UniformCollar');
  collar.position.set(0, 0.445, 0);
  spine.add(collar);

  // Shoulder epaulets
  const epauletGeo = cache.getCapsuleGeo(0.011, 0.072, 4, 6);
  for (const side of [-1, 1]) {
    const ep = makeMesh(epauletGeo, navyMat, side > 0 ? 'Epaulet_L' : 'Epaulet_R');
    ep.rotation.z = Math.PI * 0.5 - side * 0.14;
    ep.scale.set(0.55, 1.0, 1.25);
    ep.position.set(side * 0.135, 0.432, 0);
    spine.add(ep);
  }

  // Metallic SFPD star badge on left chest (+X)
  const badge = makeMesh(cache.getCylinderGeo(0.022, 0.022, 0.008, 10), goldMat, 'SFPD_Badge');
  badge.rotation.x = Math.PI * 0.5;
  badge.position.set(0.074, 0.315, 0.128);
  spine.add(badge);

  // Metallic nameplate on right chest (-X)
  const nameplate = makeMesh(cache.getCapsuleGeo(0.008, 0.036, 4, 6), silverMat, 'Nameplate');
  nameplate.rotation.z = Math.PI * 0.5;
  nameplate.scale.set(1.0, 1.0, 0.4);
  nameplate.position.set(-0.074, 0.312, 0.128);
  spine.add(nameplate);

  buildSculptedHead(head, {
    skinMat,
    hairMat,
    eyeMat,
    archetype: 'police_officer',
    variant,
    cache,
  });

  buildArm(armL, {
    side: 1,
    upperMat: navyMat,
    lowerMat: shortSleeve ? skinMat : navyMat,
    handMat: skinMat,
    sleeveShort: shortSleeve,
    cache,
  });
  buildArm(armR, {
    side: -1,
    upperMat: navyMat,
    lowerMat: shortSleeve ? skinMat : navyMat,
    handMat: skinMat,
    sleeveShort: shortSleeve,
    cache,
  });

  buildLeg(legL, {
    side: 1,
    pantsMat: navyPantsMat,
    shoeMat: bootMat,
    soleMat: cache.getRubber(),
    footwear: 'tactical_boot',
    cache,
  });
  buildLeg(legR, {
    side: -1,
    pantsMat: navyPantsMat,
    shoeMat: bootMat,
    soleMat: cache.getRubber(),
    footwear: 'tactical_boot',
    cache,
  });
}

function buildMilitarySoldier(
  hips: THREE.Group,
  spine: THREE.Group,
  head: THREE.Group,
  armL: THREE.Group,
  armR: THREE.Group,
  legL: THREE.Group,
  legR: THREE.Group,
  cache: SharedAssetCache,
  variant: number
): void {
  const skinMat = cache.getSkin(pick(SKIN_TONES, variant + 4));
  const hairMat = cache.getFabric(pick(HAIR_COLORS, variant + 3), 0.78);
  const eyeMat = cache.getPaint(0x161412, 0.12, 0.9);
  const oliveMode = variant % 2 === 0;
  const fatigueMat = cache.getFabric(oliveMode ? 0x4a553a : 0x5c5340, 0.88);
  const accentCamoMat = cache.getFabric(oliveMode ? 0x38422b : 0x474133, 0.88);
  const vestMat = cache.getFabric(oliveMode ? 0x3b402f : 0x6c6049, 0.82);
  const pouchMat = cache.getFabric(oliveMode ? 0x2f3426 : 0x594f3c, 0.84);
  const gloveMat = cache.getFabric(0x232521, 0.86);
  const bootMat = cache.getFabric(0x746348, 0.84);
  const buckleMat = cache.getMetal(0x3a3e38, 0.45, 0.75);

  // Pelvis (combat fatigues)
  const pelvisGeo = getCachedLatheGeo('pelvis', PELVIS_PROFILE, 12);
  const pelvis = makeMesh(pelvisGeo, fatigueMat, 'Pelvis');
  pelvis.scale.set(1.18, 1.0, 0.84);
  hips.add(pelvis);

  // Tactical web belt
  addWaistBelt(hips, pouchMat, buckleMat, cache, 0.052, 0.072);

  // Base combat blouse torso
  addTorsoBase(spine, 'torso_athletic', TORSO_ATHLETIC_PROFILE, fatigueMat, 1.24, 0.82);
  addShoulderBridge(spine, fatigueMat, cache, 0.07);

  // Layered contoured plate carrier vest
  const vestGeo = getCachedLatheGeo('plate_carrier', PLATE_CARRIER_PROFILE, 12);
  const vest = makeMesh(vestGeo, vestMat, 'PlateCarrierVest');
  vest.scale.set(1.25, 1.0, 0.86);
  spine.add(vest);

  // Padded plate carrier shoulder straps
  const strapGeo = cache.getCapsuleGeo(0.024, 0.11, 4, 8);
  for (const side of [-1, 1]) {
    const strap = makeMesh(strapGeo, vestMat, side > 0 ? 'VestStrap_L' : 'VestStrap_R');
    strap.scale.set(1.15, 1.0, 0.65);
    strap.rotation.x = Math.PI * 0.5;
    strap.position.set(side * 0.105, 0.425, 0);
    spine.add(strap);
  }

  // Front triple magazine pouches (smooth capsules)
  const magGeo = cache.getCapsuleGeo(0.023, 0.078, 4, 8);
  for (const x of [-0.068, 0, 0.068]) {
    const mag = makeMesh(magGeo, pouchMat, 'MagPouch');
    mag.scale.set(1.0, 1.0, 0.62);
    mag.position.set(x, 0.155, 0.144);
    spine.add(mag);
  }

  // Upper chest admin pouch
  const admin = makeMesh(cache.getCapsuleGeo(0.026, 0.095, 4, 8), pouchMat, 'AdminPouch');
  admin.rotation.z = Math.PI * 0.5;
  admin.scale.set(1.0, 1.0, 0.52);
  admin.position.set(0, 0.295, 0.145);
  spine.add(admin);

  // Neck gaiter / tactical collar
  const collar = makeMesh(cache.getCylinderGeo(0.076, 0.088, 0.044, 12), accentCamoMat, 'TacticalCollar');
  collar.position.set(0, 0.448, 0);
  spine.add(collar);

  buildSculptedHead(head, {
    skinMat,
    hairMat,
    eyeMat,
    archetype: 'military_soldier',
    variant,
    cache,
  });

  buildArm(armL, {
    side: 1,
    upperMat: fatigueMat,
    lowerMat: fatigueMat,
    handMat: gloveMat,
    cuffMat: accentCamoMat,
    cache,
  });
  buildArm(armR, {
    side: -1,
    upperMat: fatigueMat,
    lowerMat: fatigueMat,
    handMat: gloveMat,
    cuffMat: accentCamoMat,
    cache,
  });

  buildLeg(legL, {
    side: 1,
    pantsMat: fatigueMat,
    shoeMat: bootMat,
    soleMat: cache.getRubber(),
    footwear: 'combat_boot',
    kneePadMat: pouchMat,
    cargoPocketMat: accentCamoMat,
    cache,
  });
  buildLeg(legR, {
    side: -1,
    pantsMat: fatigueMat,
    shoeMat: bootMat,
    soleMat: cache.getRubber(),
    footwear: 'combat_boot',
    kneePadMat: pouchMat,
    cargoPocketMat: accentCamoMat,
    cache,
  });
}

/**
 * Builds an anatomically proportioned, smooth-shaded human character with
 * full hierarchical skeletal pivots (Hips -> Spine -> Head/Arm_L/Arm_R, Leg_L/Leg_R).
 */
export function buildProceduralCharacter(
  archetype: CharacterArchetype,
  cache: SharedAssetCache,
  variant = 0
): LoadedCharacterAsset {
  const root = new THREE.Group();
  root.name = `Character_${archetype}_${variant}`;

  const hips = new THREE.Group();
  hips.name = 'Hips';
  hips.position.set(0, 0.96, 0);
  root.add(hips);

  const spine = new THREE.Group();
  spine.name = 'Spine';
  spine.position.set(0, 0.08, 0);
  hips.add(spine);

  const head = new THREE.Group();
  head.name = 'Head';
  head.position.set(0, 0.46, 0);
  spine.add(head);

  const armL = new THREE.Group();
  armL.name = 'Arm_L';
  armL.position.set(0.215, 0.39, 0);
  spine.add(armL);

  const armR = new THREE.Group();
  armR.name = 'Arm_R';
  armR.position.set(-0.215, 0.39, 0);
  spine.add(armR);

  const legL = new THREE.Group();
  legL.name = 'Leg_L';
  legL.position.set(0.098, -0.02, 0);
  hips.add(legL);

  const legR = new THREE.Group();
  legR.name = 'Leg_R';
  legR.position.set(-0.098, -0.02, 0);
  hips.add(legR);

  switch (archetype) {
    case 'civilian_casual':
      buildCivilianCasual(hips, spine, head, armL, armR, legL, legR, cache, variant);
      break;
    case 'business_suit':
      buildBusinessSuit(hips, spine, head, armL, armR, legL, legR, cache, variant);
      break;
    case 'police_officer':
      buildPoliceOfficer(hips, spine, head, armL, armR, legL, legR, cache, variant);
      break;
    case 'military_soldier':
      buildMilitarySoldier(hips, spine, head, armL, armR, legL, legR, cache, variant);
      break;
  }

  const joints: CharacterJoints = {
    hips,
    spine,
    head,
    armL,
    armR,
    legL,
    legR,
  };

  return {
    archetype,
    root,
    joints,
    source: 'procedural',
  };
}
