import { WORLD } from '../core/config';

export type TrafficSignalState = 'green' | 'yellow' | 'red';

export type DistrictKind =
  | 'financial'
  | 'chinatown'
  | 'northbeach'
  | 'victorian'
  | 'lombard'
  | 'park'
  | 'plaza'
  | 'wharf'
  | 'mission'
  | 'beachfront';

export type DistrictId =
  | 'financial'
  | 'chinatown'
  | 'victorian'
  | 'wharf'
  | 'mission'
  | 'park_marin'
  | 'sfo'
  | 'port'
  | 'countryside'
  | 'military';

export interface DistrictRegionInfo {
  id: DistrictId;
  name: string;
  subtitle: string;
  accentHex: string;
  /** Subtle RGB tint multiplier applied to horizon/fog atmospheric mood */
  fogTint: [number, number, number];
  /** Subtle night hemisphere fill color hex */
  nightMoodHex: number;
}

export const DISTRICT_INFO: Record<DistrictId, DistrictRegionInfo> = {
  financial: {
    id: 'financial',
    name: 'FINANCIAL DISTRICT',
    subtitle: 'Downtown Skyline · Market St',
    accentHex: '#38bdf8',
    fogTint: [0.92, 0.98, 1.08], // crisp cool blue-white
    nightMoodHex: 0x3b82f6,
  },
  chinatown: {
    id: 'chinatown',
    name: 'CHINATOWN & NORTH BEACH',
    subtitle: 'Grant Ave · Cultural Quarter',
    accentHex: '#f59e0b',
    fogTint: [1.08, 0.96, 0.86], // warm amber lantern glow
    nightMoodHex: 0xf59e0b,
  },
  victorian: {
    id: 'victorian',
    name: 'PAINTED LADIES & PACIFIC HEIGHTS',
    subtitle: 'Victorian Hills · Lombard Switchback',
    accentHex: '#f472b6',
    fogTint: [1.03, 0.99, 1.04], // pastel hillside air
    nightMoodHex: 0xa78bfa,
  },
  wharf: {
    id: 'wharf',
    name: "FISHERMAN'S WHARF & EMBARCADERO",
    subtitle: 'Coastal Boardwalk · Cannery Piers',
    accentHex: '#fb923c',
    fogTint: [1.1, 0.97, 0.88], // warm coastal sunset mist
    nightMoodHex: 0xf97316,
  },
  mission: {
    id: 'mission',
    name: 'MISSION & SOMA WAREHOUSE',
    subtitle: 'Arts Murals · Industrial Lofts',
    accentHex: '#fb7185',
    fogTint: [1.08, 0.94, 0.82], // gritty sodium-vapor orange haze
    nightMoodHex: 0xea580c,
  },
  park_marin: {
    id: 'park_marin',
    name: 'GOLDEN GATE PARK & MARIN HEADLANDS',
    subtitle: 'Cypress Groves · Coastal Overlooks',
    accentHex: '#34d399',
    fogTint: [0.94, 1.04, 0.98], // crisp coastal pine mist
    nightMoodHex: 0x10b981,
  },
  sfo: {
    id: 'sfo',
    name: 'SFO INTERNATIONAL AIRPORT',
    subtitle: 'Runways 28L / 28R · Bay Peninsula',
    accentHex: '#60a5fa',
    fogTint: [0.96, 1.0, 1.06],
    nightMoodHex: 0x38bdf8,
  },
  port: {
    id: 'port',
    name: 'SAN SOLIS CONTAINER PORT',
    subtitle: 'Gantry Terminals · Cargo Berths',
    accentHex: '#facc15',
    fogTint: [1.04, 0.98, 0.9],
    nightMoodHex: 0xd97706,
  },
  countryside: {
    id: 'countryside',
    name: 'MARIN & WINE COUNTRY',
    subtitle: 'Sonoma Hills · Vineyards & Highway 101',
    accentHex: '#a3e635',
    fogTint: [1.06, 1.04, 0.9], // warm golden-green California countryside tint
    nightMoodHex: 0x84cc16,
  },
  military: {
    id: 'military',
    name: 'FORT SOLIS AIR BASE',
    subtitle: 'Marin Headlands · Restricted Airfield',
    accentHex: '#94a3b8',
    fogTint: [0.96, 0.99, 1.03], // crisp tactical slate mist
    nightMoodHex: 0x64748b,
  },
};

export function getDistrictAt(x: number, z: number): DistrictRegionInfo {
  // 1. Fort Solis Air Base (Northern Marin plateau)
  if (
    x >= WORLD.MILITARY_MIN_X &&
    x <= WORLD.MILITARY_MAX_X &&
    z >= WORLD.MILITARY_MIN_Z &&
    z <= WORLD.MILITARY_MAX_Z
  ) {
    return DISTRICT_INFO.military;
  }
  // 2. Marin & Wine Country (north of -2680 or flanking west/east Marin valleys)
  if (
    z < WORLD.MILITARY_MIN_Z ||
    (z < WORLD.BRIDGE_NORTH_Z - 52 && (x < WORLD.MILITARY_MIN_X - 50 || x > WORLD.MILITARY_MAX_X + 50))
  ) {
    return DISTRICT_INFO.countryside;
  }
  // 3. Golden Gate Strait & Marin Headlands
  if (z < -800) return DISTRICT_INFO.park_marin;
  // 4. SFO International Airport Peninsula (SW Bay)
  if (x < -820 && z > 940) return DISTRICT_INFO.sfo;
  // 5. SE Container Shipping Port
  if (x > 420 && z > 820) return DISTRICT_INFO.port;
  // 6. Golden Gate Park urban greenbelt (gx 0..2, gz 5..6 -> X ∈ [-768, -376], Z ∈ [-128, 124])
  if (x >= -800 && x <= -368 && z >= -136 && z <= 132) return DISTRICT_INFO.park_marin;
  // 7. Fisherman's Wharf & Embarcadero (East Bayfront) or Ocean Beach promenade (West)
  if (x > 632 || x < -628) return DISTRICT_INFO.wharf;
  // 8. Chinatown & North Beach (North-Central / NE cultural quarter)
  if ((x >= -136 && x <= 390 && z < -242) || (x > 390 && z < -370)) {
    return DISTRICT_INFO.chinatown;
  }
  // 9. Painted Ladies, Pacific Heights & Lombard (West Hills, gx 1..4, gz 0..7)
  if (x < -128 && z < 256) return DISTRICT_INFO.victorian;
  // 10. Financial District (Downtown Skyline Core & central Market/Civic plazas)
  if (x >= -128 && z >= -370 && z < 140) return DISTRICT_INFO.financial;
  // 11. Mission & SoMa Warehouse District (South Core)
  return DISTRICT_INFO.mission;
}

export interface CityBlock {
  gx: number; // 0..11
  gz: number; // 0..11
  cx: number;
  cz: number;
  sizeX: number;
  sizeZ: number;
  lotSizeX: number;
  lotSizeZ: number;
  sidewalkWidth: number;
  district: DistrictKind;
  hasAlley: boolean;
  hasCobbleAlley?: boolean;
}

export interface BuildingFootprint {
  x: number;
  z: number;
  w: number;
  d: number;
  h: number;
  color: string;
}

export interface RoadIntersection {
  x: number;
  z: number;
  ix: number;
  iz: number;
  isBoulevard: boolean;
}

export interface PolylineRoad {
  id: string;
  name: string;
  width: number;
  surface: 'asphalt' | 'boulevard' | 'streetcar' | 'cobble' | 'country' | 'dirt';
  hasTracks?: boolean;
  hasBrickCrosswalks?: boolean;
  points: [number, number][];
}

export interface YJunction {
  id: string;
  x: number;
  z: number;
  radius: number;
  angles: [number, number, number];
}

export interface CountrysidePad {
  id: string;
  name: string;
  x: number;
  z: number;
  radius: number;
  y: number;
}

export function getStreetWidth(coord: number, axis: 'x' | 'z'): number {
  // Outer perimeter boulevards (±768) & Market St (Z = 0) are wide 26m 4-lane boulevards
  if (Math.abs(coord) === 768) return WORLD.BOULEVARD_WIDTH;
  if (axis === 'z' && coord === 0) return WORLD.BOULEVARD_WIDTH;
  // Van Ness Ave (X = 0) major north-south civic corridor leading to the Golden Gate Bridge
  if (axis === 'x' && coord === 0) return 22;
  // Narrower cultural streets through Chinatown & inner-core blocks
  if (coord === 124 || coord === -128) return 13;
  return WORLD.ROAD_WIDTH;
}

export const CITY_BLOCKS: CityBlock[] = [];
export const INTERSECTIONS: RoadIntersection[] = [];
export const CHINATOWN_BLOCK_INDICES: number[] = [];

const coords = WORLD.ROAD_COORDS;
for (let ix = 0; ix < coords.length; ix++) {
  for (let iz = 0; iz < coords.length; iz++) {
    const x = coords[ix];
    const z = coords[iz];
    INTERSECTIONS.push({
      x,
      z,
      ix,
      iz,
      isBoulevard: z === 0 || Math.abs(x) === 768 || Math.abs(z) === 768,
    });
  }
}

for (let gx = 0; gx < coords.length - 1; gx++) {
  for (let gz = 0; gz < coords.length - 1; gz++) {
    const x0 = coords[gx];
    const x1 = coords[gx + 1];
    const z0 = coords[gz];
    const z1 = coords[gz + 1];
    const cx = (x0 + x1) * 0.5;
    const cz = (z0 + z1) * 0.5;

    const wLeft = getStreetWidth(x0, 'x') * 0.5;
    const wRight = getStreetWidth(x1, 'x') * 0.5;
    const wTop = getStreetWidth(z0, 'z') * 0.5;
    const wBot = getStreetWidth(z1, 'z') * 0.5;

    const sizeX = x1 - x0 - wLeft - wRight;
    const sizeZ = z1 - z0 - wTop - wBot;

    let district: DistrictKind = 'mission';
    if ((gx === 6 && gz === 5) || (gx === 8 && gz === 6)) {
      district = 'plaza';
    } else if (gx >= 0 && gx <= 2 && (gz === 5 || gz === 6)) {
      district = 'park'; // Golden Gate Park greenbelt meeting Ocean Beach
    } else if (gx === 0) {
      district = 'beachfront'; // West Ocean Beach / Pier promenade
    } else if (gx === 11) {
      district = 'wharf'; // Fisherman's Wharf & Embarcadero cannery warehouses
    } else if (gx === 4 && gz === 2) {
      district = 'lombard'; // Iconic winding Lombard-style brick/cobble switchback hill
    } else if (gx >= 7 && gx <= 10 && gz >= 3 && gz <= 6) {
      district = 'financial';
    } else if (gx >= 5 && gx <= 8 && gz >= 0 && gz <= 3) {
      district = gx === 8 && gz <= 1 ? 'northbeach' : 'chinatown';
    } else if (gx >= 9 && gx <= 10 && gz >= 0 && gz <= 2) {
      district = 'northbeach';
    } else if (gx >= 1 && gx <= 4 && gz >= 0 && gz <= 7) {
      district = 'victorian';
    } else if (gx >= 5 && gx <= 6 && gz >= 4 && gz <= 5) {
      district = 'financial'; // Civic / mid-Market transition blocks
    } else {
      district = 'mission'; // Mission & SoMa Warehouse District (south core)
    }

    let sidewalkWidth: number = WORLD.SIDEWALK_WIDTH;
    switch (district) {
      case 'plaza':
        sidewalkWidth = 7.0;
        break;
      case 'financial':
        sidewalkWidth = 6.2 + ((gx + gz) % 2) * 1.1; // 6.2..7.3m
        break;
      case 'wharf':
      case 'beachfront':
        sidewalkWidth = 6.5;
        break;
      case 'chinatown':
        sidewalkWidth = 4.0 + ((gx + gz) % 2) * 0.6; // 4.0..4.6m intimate cultural sidewalks
        break;
      case 'northbeach':
        sidewalkWidth = 4.8;
        break;
      case 'victorian':
      case 'lombard':
        sidewalkWidth = 4.5 + (gx % 2) * 0.5; // 4.5..5.0m
        break;
      case 'park':
        sidewalkWidth = 5.5;
        break;
      case 'mission':
        sidewalkWidth = 5.0 + ((gx * 3 + gz) % 3) * 0.7; // 5.0..6.4m
        break;
    }

    const hasAlley =
      district === 'chinatown' ||
      district === 'northbeach' ||
      (district === 'mission' && (gx + gz) % 2 === 0);
    const hasCobbleAlley =
      district === 'chinatown' ||
      district === 'northbeach' ||
      district === 'lombard' ||
      (district === 'financial' && gx === 8 && gz === 4);

    if (district === 'chinatown') {
      CHINATOWN_BLOCK_INDICES.push(CITY_BLOCKS.length);
    }

    CITY_BLOCKS.push({
      gx,
      gz,
      cx,
      cz,
      sizeX,
      sizeZ,
      lotSizeX: sizeX - sidewalkWidth * 2,
      lotSizeZ: sizeZ - sidewalkWidth * 2,
      sidewalkWidth,
      district,
      hasAlley,
      hasCobbleAlley,
    });
  }
}

function sampleCatmullRom(control: [number, number][], samplesPerSeg = 8): [number, number][] {
  if (control.length <= 2) return control.map((p) => [p[0], p[1]]);
  const out: [number, number][] = [];
  const n = control.length;
  for (let i = 0; i < n - 1; i++) {
    const p0 = control[Math.max(0, i - 1)];
    const p1 = control[i];
    const p2 = control[i + 1];
    const p3 = control[Math.min(n - 1, i + 2)];
    for (let s = 0; s < samplesPerSeg; s++) {
      const t = s / samplesPerSeg;
      const t2 = t * t;
      const t3 = t2 * t;
      const x =
        0.5 *
        (2 * p1[0] +
          (-p0[0] + p2[0]) * t +
          (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 +
          (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3);
      const z =
        0.5 *
        (2 * p1[1] +
          (-p0[1] + p2[1]) * t +
          (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 +
          (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3);
      out.push([x, z]);
    }
  }
  const last = control[n - 1];
  out.push([last[0], last[1]]);
  return out;
}

const MARKET_DIAGONAL: PolylineRoad = {
  id: 'market_diagonal',
  name: 'Market St',
  width: 28,
  surface: 'streetcar',
  hasTracks: true,
  hasBrickCrosswalks: true,
  points: [
    [756, -230],
    [360, -65],
    [40, 68],
    [-340, 225],
    [-740, 390],
  ],
};

export const DIAGONAL_ROADS: PolylineRoad[] = [
  MARKET_DIAGONAL,
  {
    id: 'columbus_diagonal',
    name: 'Columbus Ave',
    width: 22,
    surface: 'streetcar',
    hasTracks: true,
    hasBrickCrosswalks: true,
    points: [
      [360, -65],
      [180, -340],
      [30, -560],
      [-105, -758],
    ],
  },
  {
    id: 'embarcadero_ne_diagonal',
    name: 'Embarcadero North',
    width: 24,
    surface: 'boulevard',
    points: [
      [500, -758],
      [758, -500],
    ],
  },
  {
    id: 'bridge_approach_w',
    name: 'Presidio Bridge Approach',
    width: 18,
    surface: 'asphalt',
    points: [
      [-250, -640],
      [0, -768],
    ],
  },
  {
    id: 'bridge_approach_e',
    name: 'Marina Bridge Approach',
    width: 18,
    surface: 'asphalt',
    points: [
      [220, -640],
      [0, -768],
    ],
  },
  {
    id: 'mission_valencia_angle',
    name: 'Valencia Mission Corridor',
    width: 17,
    surface: 'asphalt',
    points: [
      [-120, 140],
      [190, 740],
    ],
  },
];

// Open-stemmed Highway 101 scenic countryside loop.
// Departs the Golden Gate north exit at (0, -1895) along the south rim, swings strictly west of X < -370
// to stay completely clear of Fort Solis (MILITARY_* = [-320, 680] x [-2680, -1888]), then loops across
// Marin & Wine Country north of Z = -2800 and closes back cleanly at the (-410, -2800) fork.
const HWY101_SAMPLES_PER_SEG = 8;
const HWY101_CONTROL: [number, number][] = [
  [0, -1895],     // 0: Golden Gate Bridge north exit interchange
  [-210, -1898],  // 1: south perimeter bypass
  [-395, -1945],  // 2: west exit outside MILITARY_MIN_X (-320)
  [-455, -2280],  // 3: Marin west valley
  [-445, -2640],  // 4: north Marin pass
  [-410, -2800],  // 5: Countryside 101 loop fork (index 40)
  [-820, -3150],  // 6: Sonoma spur fork (index 48)
  [-520, -3640],  // 7: NW Sonoma vineyard ridge
  [180, -3920],   // 8: North overlook / roadside diner stretch (index 64)
  [960, -3680],   // 9: NE Napa hills
  [1480, -3120],  // 10: Napa ridge east fork (index 80)
  [1020, -2830],  // 11: SE return curve
  [320, -2840],   // 12: North of Fort Solis (>160m clearance)
  [-240, -2810],  // 13: Return approach toward loop fork
  [-410, -2800],  // 14: Closes loop smoothly at fork (index 112)
];

const HWY101_ROAD: PolylineRoad = {
  id: 'hwy101_countryside',
  name: 'Highway 101 Scenic Loop',
  width: 14,
  surface: 'country',
  points: sampleCatmullRom(HWY101_CONTROL, HWY101_SAMPLES_PER_SEG),
};

const SONOMA_SPUR_ROAD: PolylineRoad = {
  id: 'sonoma_spur_w',
  name: 'Sonoma Valley Rd',
  width: 11,
  surface: 'country',
  points: sampleCatmullRom(
    [
      [-820, -3150],
      [-1260, -3040],
      [-1680, -3300],
      [-1940, -3720],
    ],
    8
  ),
};

const NAPA_RIDGE_ROAD: PolylineRoad = {
  id: 'napa_ridge_e',
  name: 'Napa Ridge Hwy',
  width: 11,
  surface: 'country',
  points: sampleCatmullRom(
    [
      [1480, -3120],
      [1820, -3360],
      [1980, -3760],
    ],
    8
  ),
};

export const CURVED_ROADS: PolylineRoad[] = [
  {
    id: 'twin_peaks_scenic',
    name: 'Twin Peaks Blvd',
    width: 14,
    surface: 'asphalt',
    points: sampleCatmullRom(
      [
        [-480, 180],
        [-590, 300],
        [-440, 440],
        [-580, 560],
        [-360, 660],
      ],
      8
    ),
  },
  {
    id: 'lombard_switchback',
    name: 'Lombard St',
    width: 10,
    surface: 'cobble',
    points: sampleCatmullRom(
      [
        [-236, -440],
        [-220, -456],
        [-200, -424],
        [-180, -456],
        [-160, -424],
        [-140, -440],
      ],
      6
    ),
  },
  {
    id: 'presidio_curve',
    name: 'Presidio Blvd',
    width: 16,
    surface: 'asphalt',
    points: sampleCatmullRom(
      [
        [-620, -320],
        [-560, -455],
        [-440, -560],
        [-250, -640],
      ],
      8
    ),
  },
  HWY101_ROAD,
  SONOMA_SPUR_ROAD,
  NAPA_RIDGE_ROAD,
  {
    id: 'vineyard_dirt_1',
    name: 'West Vineyard Trail',
    width: 7,
    surface: 'dirt',
    points: sampleCatmullRom(
      [
        [-520, -3640],
        [-220, -3400],
        [200, -3370],
        [520, -3520],
      ],
      6
    ),
  },
  {
    id: 'vineyard_dirt_2',
    name: 'East Winery Lane',
    width: 7,
    surface: 'dirt',
    points: sampleCatmullRom(
      [
        [320, -2840],
        [430, -3130],
        [860, -3260],
        [1220, -3180],
      ],
      6
    ),
  },
];

export const Y_JUNCTIONS: YJunction[] = [
  {
    id: 'market_columbus',
    x: 360,
    z: -65,
    radius: 26,
    angles: [
      Math.atan2(-230 - -65, 756 - 360),
      Math.atan2(68 - -65, 40 - 360),
      Math.atan2(-340 - -65, 180 - 360),
    ],
  },
  {
    id: 'bridge_south',
    x: 0,
    z: -768,
    radius: 24,
    angles: [-Math.PI * 0.5, Math.atan2(-640 - -768, -250), Math.atan2(-640 - -768, 220)],
  },
  {
    id: 'bridge_north',
    x: 0,
    z: -1895,
    radius: 24,
    angles: [Math.PI * 0.5, -Math.PI * 0.5, Math.PI],
  },
  {
    id: 'countryside_101_fork',
    x: -410,
    z: -2800,
    radius: 20,
    angles: [
      Math.atan2(-2640 - -2800, -445 - -410),
      Math.atan2(-3150 - -2800, -820 - -410),
      Math.atan2(-2810 - -2800, -240 - -410),
    ],
  },
  {
    id: 'sonoma_spur_fork',
    x: -820,
    z: -3150,
    radius: 18,
    angles: [
      Math.atan2(-2800 - -3150, -410 - -820),
      Math.atan2(-3640 - -3150, -520 - -820),
      Math.atan2(-3040 - -3150, -1260 - -820),
    ],
  },
  {
    id: 'napa_ridge_fork',
    x: 1480,
    z: -3120,
    radius: 18,
    angles: [
      Math.atan2(-3680 - -3120, 960 - 1480),
      Math.atan2(-2830 - -3120, 1020 - 1480),
      Math.atan2(-3360 - -3120, 1820 - 1480),
    ],
  },
];

interface IndexedPolyline {
  road: PolylineRoad;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

function buildIndexedPolyline(road: PolylineRoad): IndexedPolyline {
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (const [px, pz] of road.points) {
    if (px < minX) minX = px;
    if (px > maxX) maxX = px;
    if (pz < minZ) minZ = pz;
    if (pz > maxZ) maxZ = pz;
  }
  return { road, minX, maxX, minZ, maxZ };
}

const INDEXED_ALL_ROADS: IndexedPolyline[] = [...DIAGONAL_ROADS, ...CURVED_ROADS].map(buildIndexedPolyline);
const INDEXED_MARKET_DIAGONAL = buildIndexedPolyline(MARKET_DIAGONAL);

function distSqToPolyline(x: number, z: number, points: [number, number][], capSq: number): number {
  let bestSq = capSq;
  for (let i = 0; i < points.length - 1; i++) {
    const ax = points[i][0];
    const az = points[i][1];
    const bx = points[i + 1][0];
    const bz = points[i + 1][1];
    const abx = bx - ax;
    const abz = bz - az;
    const lenSq = abx * abx + abz * abz;
    let t = 0;
    if (lenSq > 1e-8) {
      t = ((x - ax) * abx + (z - az) * abz) / lenSq;
      if (t < 0) t = 0;
      else if (t > 1) t = 1;
    }
    const dx = x - (ax + abx * t);
    const dz = z - (az + abz * t);
    const dSq = dx * dx + dz * dz;
    if (dSq < bestSq) bestSq = dSq;
  }
  return bestSq;
}

export function distanceToRoadPolylines(x: number, z: number): { dist: number; road: PolylineRoad | null } {
  let bestDistSq = Infinity;
  let bestDist = Infinity;
  let bestRoad: PolylineRoad | null = null;
  for (const entry of INDEXED_ALL_ROADS) {
    if (
      x < entry.minX - bestDist ||
      x > entry.maxX + bestDist ||
      z < entry.minZ - bestDist ||
      z > entry.maxZ + bestDist
    ) {
      continue;
    }
    const dSq = distSqToPolyline(x, z, entry.road.points, bestDistSq);
    if (dSq < bestDistSq) {
      bestDistSq = dSq;
      bestDist = Math.sqrt(dSq);
      bestRoad = entry.road;
    }
  }
  return { dist: bestDist, road: bestRoad };
}

function smoothstep(e0: number, e1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
}

/**
 * Sculpted San Francisco peninsula hills (Nob Hill, Russian Hill, Pacific Heights, Telegraph Hill, Twin Peaks).
 * Smoothly flattens along Market St (Z=0), Market diagonal core, Embarcadero, Ocean Beach, S/N waterfronts,
 * and Golden Gate south bridge approach so sloped avenues climb naturally without breaking flat hubs.
 */
export function getCityHillHeight(x: number, z: number): number {
  const marketFlat = smoothstep(30, 108, Math.abs(z));
  const westEdge = smoothstep(-790, -610, x);
  const eastEdge = 1 - smoothstep(420, 620, x);
  const southEdge = 1 - smoothstep(580, 745, z);
  const northEdge = smoothstep(-760, -600, z);
  // Keep Golden Gate South Approach corridor around X=0, Z<-500 smooth
  const bridgeCorridor =
    z < -500 ? 1 - (1 - smoothstep(38, 175, Math.abs(x))) * (1 - smoothstep(-720, -500, z)) : 1;

  // Gently flatten along the grand Market St diagonal streetcar corridor
  let marketDiagFlat = 1;
  if (
    x >= INDEXED_MARKET_DIAGONAL.minX - 96 &&
    x <= INDEXED_MARKET_DIAGONAL.maxX + 96 &&
    z >= INDEXED_MARKET_DIAGONAL.minZ - 96 &&
    z <= INDEXED_MARKET_DIAGONAL.maxZ + 96
  ) {
    const dSq = distSqToPolyline(x, z, MARKET_DIAGONAL.points, 96 * 96);
    if (dSq < 96 * 96) {
      marketDiagFlat = smoothstep(22, 92, Math.sqrt(dSq));
    }
  }

  const envelope = marketFlat * marketDiagFlat * westEdge * eastEdge * southEdge * northEdge * bridgeCorridor;
  if (envelope <= 0.0005) return 0;

  // Nob Hill / Russian Hill (North-Central & NW SF, includes Lombard block at (-188, -440))
  const nobHill =
    Math.exp(-(Math.pow((x + 210) / 245, 2) + Math.pow((z + 415) / 195, 2))) * 44.0;
  // Pacific Heights ridge (West-North)
  const pacHeights =
    Math.exp(-(Math.pow((x + 490) / 205, 2) + Math.pow((z + 340) / 190, 2))) * 38.0;
  // Telegraph Hill / Chinatown slope (North-East-Central)
  const telegraph =
    Math.exp(-(Math.pow((x - 195) / 180, 2) + Math.pow((z + 455) / 160, 2))) * 30.0;
  // Twin Peaks / Painted Ladies Hill (South-West residential under Twin Peaks Blvd)
  const twinPeaks =
    Math.exp(-(Math.pow((x + 470) / 235, 2) + Math.pow((z - 395) / 210, 2))) * 46.0;

  const undulation = (Math.sin(x * 0.0085) * Math.cos(z * 0.009) * 0.5 + 0.5) * 5.0;
  return (nobHill + pacHeights + telegraph + twinPeaks + undulation) * envelope;
}

const NORTH_SEA_FLOOR = WORLD.OCEAN_LEVEL - 4;
const NORTH_STRAIT_START_Z = -1820;

function computeNorthCoastMask(x: number, z: number): number {
  if (z >= NORTH_STRAIT_START_Z) return 0;
  const coastShift = smoothstep(520, 1500, Math.abs(x)) * 180;
  const cliffRise = 1 - smoothstep(-1885 - coastShift, -1820 - coastShift, z);
  const inCountrysideT = 1 - smoothstep(-2780, -2000, z);
  const halfSpanX = 1220 + inCountrysideT * 1340; // 1220m in Marin headlands -> 2560m in Wine Country
  const sideMask = 1 - smoothstep(halfSpanX - 180, halfSpanX + 60, Math.abs(x));
  const northMask = smoothstep(-4580, -4380, z);
  return cliffRise * sideMask * northMask;
}

function computeMilitaryBaseFlatness(x: number, z: number): number {
  const inBaseX =
    smoothstep(WORLD.MILITARY_MIN_X - 48, WORLD.MILITARY_MIN_X, x) *
    (1 - smoothstep(WORLD.MILITARY_MAX_X, WORLD.MILITARY_MAX_X + 48, x));
  const inBaseZ =
    smoothstep(WORLD.MILITARY_MIN_Z - 48, WORLD.MILITARY_MIN_Z, z) *
    (1 - smoothstep(WORLD.MILITARY_MAX_Z, WORLD.MILITARY_MAX_Z + 12, z));
  return inBaseX * inBaseZ;
}

/**
 * Unflattened continuous elevation of the Marin Headlands, Fort Solis plateau, and Wine Country hills
 * before applying coastal ocean drop-off and countryside highway/pad grading.
 */
function evaluateRawNorthSurfaceHeight(x: number, z: number): number {
  const baseFlat = computeMilitaryBaseFlatness(x, z);
  if (baseFlat >= 0.9999) return WORLD.MILITARY_BASE_Y;

  const headlandsT = smoothstep(-2920, -2480, z);
  const countryT = 1 - smoothstep(-2860, -2060, z);

  // Dramatic Marin Headlands coastal ridges framing Fort Solis (keeping a pass near X = -440 for Hwy 101)
  const westHeadland =
    Math.exp(-(Math.pow((x + 840) / 250, 2) + Math.pow((z + 2280) / 290, 2))) * 68;
  const eastHeadland =
    Math.exp(-(Math.pow((x - 1020) / 245, 2) + Math.pow((z + 2280) / 310, 2))) * 56;
  const westKnoll =
    Math.exp(-(Math.pow((x + 760) / 210, 2) + Math.pow((z + 2640) / 220, 2))) * 36;

  // Rolling golden-green Marin / Sonoma / Napa Wine Country hills (X ∈ [-2400, 2400], Z ∈ [-4400, -2680])
  const sonomaWestRidge =
    Math.exp(-(Math.pow((x + 1580) / 520, 2) + Math.pow((z + 3540) / 420, 2))) * 74;
  const sonomaNwKnoll =
    Math.exp(-(Math.pow((x + 1200) / 380, 2) + Math.pow((z + 2960) / 320, 2))) * 40;
  const mayacamasNorth =
    Math.exp(-(Math.pow((x - 120) / 980, 2) + Math.pow((z + 4260) / 280, 2))) * 80;
  const napaEastRidge =
    Math.exp(-(Math.pow((x - 1780) / 500, 2) + Math.pow((z + 3520) / 440, 2))) * 72;
  const napaSeHill =
    Math.exp(-(Math.pow((x - 1440) / 360, 2) + Math.pow((z + 2760) / 290, 2))) * 38;
  const centralVineSwell =
    Math.exp(-(Math.pow((x + 180) / 440, 2) + Math.pow((z + 3420) / 340, 2))) * 16;

  const roll =
    (Math.sin(x * 0.0024 + 0.4) * Math.cos(z * 0.0027 - 0.3) * 14 +
      Math.sin(x * 0.0058 - z * 0.0049) * 6.5 +
      Math.cos(x * 0.011 + z * 0.0095) * 2.4) *
    countryT;
  const crag = Math.sin(x * 0.012 + 0.7) * Math.cos(z * 0.013) * 5.0 * headlandsT;

  const naturalH =
    WORLD.MILITARY_BASE_Y +
    4 * countryT +
    westHeadland +
    eastHeadland +
    westKnoll +
    sonomaWestRidge +
    sonomaNwKnoll +
    mayacamasNorth +
    napaEastRidge +
    napaSeHill +
    centralVineSwell +
    roll +
    crag;

  const clamped = Math.max(18, naturalH);
  return clamped * (1 - baseFlat) + WORLD.MILITARY_BASE_Y * baseFlat;
}

interface GradedCountryRoad {
  points: [number, number][];
  heights: Float32Array;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

function buildSmoothedRoadProfile(
  points: [number, number][],
  pinFn?: (heights: Float32Array) => void,
  passes = 5
): Float32Array {
  const n = points.length;
  let cur = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    cur[i] = evaluateRawNorthSurfaceHeight(points[i][0], points[i][1]);
  }
  pinFn?.(cur);
  let next = new Float32Array(n);
  for (let p = 0; p < passes; p++) {
    next[0] = cur[0];
    next[n - 1] = cur[n - 1];
    for (let i = 1; i < n - 1; i++) {
      next[i] = cur[i - 1] * 0.25 + cur[i] * 0.5 + cur[i + 1] * 0.25;
    }
    const tmp = cur;
    cur = next;
    next = tmp;
    pinFn?.(cur);
  }
  return cur;
}

function makeGradedCountryRoad(road: PolylineRoad, heights: Float32Array): GradedCountryRoad {
  const idx = buildIndexedPolyline(road);
  return {
    points: road.points,
    heights,
    minX: idx.minX,
    maxX: idx.maxX,
    minZ: idx.minZ,
    maxZ: idx.maxZ,
  };
}

const HWY101_FORK_IDX = 5 * HWY101_SAMPLES_PER_SEG; // (-410, -2800)
const HWY101_SONOMA_IDX = 6 * HWY101_SAMPLES_PER_SEG; // (-820, -3150)
const HWY101_DINER_IDX = 8 * HWY101_SAMPLES_PER_SEG; // (180, -3920)
const HWY101_NAPA_IDX = 10 * HWY101_SAMPLES_PER_SEG; // (1480, -3120)
const HWY101_END_IDX = HWY101_ROAD.points.length - 1; // (-410, -2800)

const hwy101Heights = buildSmoothedRoadProfile(
  HWY101_ROAD.points,
  (h) => {
    // Pin bridge north exit & south perimeter bypass flat at MILITARY_BASE_Y up to west base rim
    for (let i = 0; i <= 13; i++) h[i] = WORLD.MILITARY_BASE_Y;
    // Match exact elevation where the scenic loop closes back at the fork
    const forkY = 0.5 * (h[HWY101_FORK_IDX] + h[HWY101_END_IDX]);
    h[HWY101_FORK_IDX] = forkY;
    h[HWY101_END_IDX] = forkY;
  },
  6
);

const sonomaSpurHeights = buildSmoothedRoadProfile(
  SONOMA_SPUR_ROAD.points,
  (h) => {
    h[0] = hwy101Heights[HWY101_SONOMA_IDX];
  },
  5
);

const napaRidgeHeights = buildSmoothedRoadProfile(
  NAPA_RIDGE_ROAD.points,
  (h) => {
    h[0] = hwy101Heights[HWY101_NAPA_IDX];
  },
  5
);

const GRADED_COUNTRY_ROADS: GradedCountryRoad[] = [
  makeGradedCountryRoad(HWY101_ROAD, hwy101Heights),
  makeGradedCountryRoad(SONOMA_SPUR_ROAD, sonomaSpurHeights),
  makeGradedCountryRoad(NAPA_RIDGE_ROAD, napaRidgeHeights),
];

const COUNTRY_ROAD_FLAT_HALF = 14;
const COUNTRY_ROAD_BLEND_HALF = 46;
const COUNTRY_ROAD_BLEND_SQ = COUNTRY_ROAD_BLEND_HALF * COUNTRY_ROAD_BLEND_HALF;

export const COUNTRYSIDE_PADS: CountrysidePad[] = [
  {
    id: 'hwy101_diner',
    name: 'Sonoma 101 Roadside Diner',
    x: 180,
    z: -3862,
    radius: 30,
    y: hwy101Heights[HWY101_DINER_IDX],
  },
  {
    id: 'vineyard_farmhouse',
    name: 'Solis Valley Farmhouse & Winery',
    x: 460,
    z: -3300,
    radius: 42,
    y: evaluateRawNorthSurfaceHeight(460, -3300),
  },
];

function evaluateNorthLandHeight(x: number, z: number): number {
  const mask = computeNorthCoastMask(x, z);
  if (mask <= 0.001) return NORTH_SEA_FLOOR;

  let h = evaluateRawNorthSurfaceHeight(x, z);

  // Gently flatten ±14m corridor along Highway 101, Sonoma spur, and Napa ridge (outside strict base plateau)
  const baseFlat = computeMilitaryBaseFlatness(x, z);
  if (baseFlat < 0.995) {
    let weightedY = 0;
    let totalW = 0;
    let maxInfluence = 0;

    for (const road of GRADED_COUNTRY_ROADS) {
      if (
        x < road.minX - COUNTRY_ROAD_BLEND_HALF ||
        x > road.maxX + COUNTRY_ROAD_BLEND_HALF ||
        z < road.minZ - COUNTRY_ROAD_BLEND_HALF ||
        z > road.maxZ + COUNTRY_ROAD_BLEND_HALF
      ) {
        continue;
      }
      let bestSq = COUNTRY_ROAD_BLEND_SQ;
      let bestY = h;
      const pts = road.points;
      const hs = road.heights;
      for (let i = 0; i < pts.length - 1; i++) {
        const ax = pts[i][0];
        const az = pts[i][1];
        const bx = pts[i + 1][0];
        const bz = pts[i + 1][1];
        const segMinX = ax < bx ? ax : bx;
        const segMaxX = ax > bx ? ax : bx;
        if (x < segMinX - COUNTRY_ROAD_BLEND_HALF || x > segMaxX + COUNTRY_ROAD_BLEND_HALF) continue;
        const segMinZ = az < bz ? az : bz;
        const segMaxZ = az > bz ? az : bz;
        if (z < segMinZ - COUNTRY_ROAD_BLEND_HALF || z > segMaxZ + COUNTRY_ROAD_BLEND_HALF) continue;

        const abx = bx - ax;
        const abz = bz - az;
        const lenSq = abx * abx + abz * abz;
        let t = 0;
        if (lenSq > 1e-8) {
          t = ((x - ax) * abx + (z - az) * abz) / lenSq;
          if (t < 0) t = 0;
          else if (t > 1) t = 1;
        }
        const dx = x - (ax + abx * t);
        const dz = z - (az + abz * t);
        const dSq = dx * dx + dz * dz;
        if (dSq < bestSq) {
          bestSq = dSq;
          bestY = hs[i] + (hs[i + 1] - hs[i]) * t;
        }
      }
      if (bestSq < COUNTRY_ROAD_BLEND_SQ) {
        const d = Math.sqrt(bestSq);
        const inf = 1 - smoothstep(COUNTRY_ROAD_FLAT_HALF, COUNTRY_ROAD_BLEND_HALF, d);
        if (inf > 0) {
          weightedY += bestY * inf;
          totalW += inf;
          if (inf > maxInfluence) maxInfluence = inf;
        }
      }
    }

    if (totalW > 0) {
      const roadY = weightedY / totalW;
      const blend = maxInfluence * (1 - baseFlat);
      h = h * (1 - blend) + roadY * blend;
    }

    // Flatten the two Wine Country building pads (roadside diner & vineyard farmhouse)
    for (const pad of COUNTRYSIDE_PADS) {
      const outer = pad.radius + 30;
      const dx = x - pad.x;
      const dz = z - pad.z;
      const dSq = dx * dx + dz * dz;
      if (dSq < outer * outer) {
        const inf = (1 - smoothstep(pad.radius, outer, Math.sqrt(dSq))) * (1 - baseFlat);
        h = h * (1 - inf) + pad.y * inf;
      }
    }
  }

  return NORTH_SEA_FLOOR * (1 - mask) + h * mask;
}

/**
 * Rolling Marin & Wine Country terrain height (seamless with Marin Headlands and Fort Solis plateau).
 */
export function getCountrysideHeight(x: number, z: number): number {
  return evaluateNorthLandHeight(x, z);
}

/**
 * Northern Marin Headlands, Fort Solis Military Base plateau (Y = 32m), and contiguous Wine Country
 * across the Golden Gate Strait (Z < -1820).
 */
export function getMarinBluffHeight(x: number, z: number): number {
  return evaluateNorthLandHeight(x, z);
}

/**
 * Legacy helper alias for external callers; evaluates Marin Headlands/countryside or city hills.
 */
export function getHillHeight(x: number, z: number): number {
  if (z < NORTH_STRAIT_START_Z) return Math.max(0, evaluateNorthLandHeight(x, z));
  return getCityHillHeight(x, z);
}

/**
 * Master continuous ground height query across the San Francisco peninsula, beach, hubs,
 * Marin Headlands, Fort Solis plateau, and Marin & Wine Country.
 */
export function getTerrainHeight(x: number, z: number): number {
  if (z < NORTH_STRAIT_START_Z) {
    return evaluateNorthLandHeight(x, z);
  }
  if (
    x >= WORLD.AIRPORT_MIN_X &&
    x <= WORLD.AIRPORT_MAX_X &&
    z >= WORLD.AIRPORT_MIN_Z &&
    z <= WORLD.AIRPORT_MAX_Z
  ) {
    return 0;
  }
  if (
    x >= WORLD.PORT_MIN_X &&
    x <= WORLD.PORT_MAX_X &&
    z >= WORLD.PORT_MIN_Z &&
    z <= WORLD.PORT_MAX_Z
  ) {
    return 0;
  }
  if (x < WORLD.BEACH_BOARDWALK_X && x >= WORLD.BEACH_WATERLINE_X - 40 && z >= -784 && z <= 784) {
    const t = Math.min(
      1,
      (WORLD.BEACH_BOARDWALK_X - x) / (WORLD.BEACH_BOARDWALK_X - WORLD.BEACH_WATERLINE_X)
    );
    return 0.16 * (1 - t) + (WORLD.OCEAN_LEVEL - 1.4) * t;
  }
  if (x >= -796 && x <= 796 && z >= -784 && z <= 784) {
    return getCityHillHeight(x, z);
  }
  return 0;
}

/**
 * Synchronized traffic signal controller (20-second cycle: 8s green, 2s yellow, 10s red per axis).
 */
export class TrafficLightController {
  public elapsed = 0;
  public readonly cycle = 20;
  public nsState: TrafficSignalState = 'green';
  public ewState: TrafficSignalState = 'red';

  public update(dt: number): void {
    this.elapsed = (this.elapsed + dt) % this.cycle;
    const t = this.elapsed;
    if (t < 8) {
      this.nsState = 'green';
      this.ewState = 'red';
    } else if (t < 10) {
      this.nsState = 'yellow';
      this.ewState = 'red';
    } else if (t < 18) {
      this.nsState = 'red';
      this.ewState = 'green';
    } else {
      this.nsState = 'red';
      this.ewState = 'yellow';
    }
  }
}

export const BUILDING_FOOTPRINTS: BuildingFootprint[] = [];

export function isOnAnyRoad(x: number, z: number, margin = 0): boolean {
  if (
    x >= WORLD.CITY_MIN - 20 - margin &&
    x <= WORLD.CITY_MAX + 20 + margin &&
    z >= WORLD.CITY_MIN - 20 - margin &&
    z <= WORLD.CITY_MAX + 20 + margin
  ) {
    for (const c of WORLD.ROAD_COORDS) {
      const halfX = getStreetWidth(c, 'x') * 0.5 + margin;
      const halfZ = getStreetWidth(c, 'z') * 0.5 + margin;
      if (Math.abs(x - c) <= halfX && z >= WORLD.CITY_MIN - 4 - margin && z <= WORLD.CITY_MAX + 4 + margin) return true;
      if (Math.abs(z - c) <= halfZ && x >= WORLD.CITY_MIN - 4 - margin && x <= WORLD.CITY_MAX + 4 + margin) return true;
    }
  }
  for (const entry of INDEXED_ALL_ROADS) {
    const halfW = entry.road.width * 0.5 + margin;
    if (
      x < entry.minX - halfW ||
      x > entry.maxX + halfW ||
      z < entry.minZ - halfW ||
      z > entry.maxZ + halfW
    ) {
      continue;
    }
    const rSq = halfW * halfW;
    if (distSqToPolyline(x, z, entry.road.points, rSq + 1) <= rSq) {
      return true;
    }
  }
  for (const j of Y_JUNCTIONS) {
    const r = j.radius + margin;
    const dx = x - j.x;
    const dz = z - j.z;
    if (dx * dx + dz * dz <= r * r) return true;
  }
  return false;
}

export function isOnRoad(x: number, z: number, margin = 0): boolean {
  return isOnAnyRoad(x, z, margin);
}
