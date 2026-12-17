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
  | 'port';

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
};

export function getDistrictAt(x: number, z: number): DistrictRegionInfo {
  // 1. Marin Headlands, Golden Gate Strait & Fort Solis Military Bluffs
  if (z < -405) return DISTRICT_INFO.park_marin;
  // 2. SFO International Airport Peninsula
  if (x < -420 && z > 490) return DISTRICT_INFO.sfo;
  // 3. SE Container Shipping Port
  if (x > 210 && z > 418) return DISTRICT_INFO.port;
  // 4. Golden Gate Park urban greenbelt (West-Central corridor X ∈ [-390, -170], Z ∈ [-12, 110])
  if (x >= -400 && x <= -180 && z >= -10 && z <= 110) return DISTRICT_INFO.park_marin;
  // 5. Fisherman's Wharf & Embarcadero (East Bayfront X > 275 or West Ocean Beach/Pier X < -290)
  if (x > 275 || x < -290) return DISTRICT_INFO.wharf;
  // 6. Chinatown & North Beach (North-Central / NE)
  if (x >= -96 && z < -110) return DISTRICT_INFO.chinatown;
  // 7. Painted Ladies & Pacific Heights (West Hills)
  if (x < -96 && z < 192) return DISTRICT_INFO.victorian;
  // 8. Financial District (Downtown Skyline Core)
  if (x >= -40 && z >= -110 && z < 140) return DISTRICT_INFO.financial;
  // 9. Mission & SoMa Warehouse District (South Core)
  return DISTRICT_INFO.mission;
}

export interface CityBlock {
  gx: number; // 0..7
  gz: number; // 0..7
  cx: number;
  cz: number;
  sizeX: number;
  sizeZ: number;
  lotSizeX: number;
  lotSizeZ: number;
  district: DistrictKind;
  hasAlley: boolean;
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

export function getStreetWidth(coord: number, axis: 'x' | 'z'): number {
  // Market St (Z = 0) and Embarcadero / Ocean Beach Blvd (X = ±384) are wide 4-lane palm boulevards
  if (axis === 'z' && coord === 0) return WORLD.BOULEVARD_WIDTH;
  if (axis === 'x' && Math.abs(coord) === 384) return WORLD.BOULEVARD_WIDTH;
  return WORLD.ROAD_WIDTH;
}

export const CITY_BLOCKS: CityBlock[] = [];
export const INTERSECTIONS: RoadIntersection[] = [];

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
      isBoulevard: z === 0 || Math.abs(x) === 384,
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
    if ((gx === 4 && gz === 3) || (gx === 5 && gz === 4)) {
      district = 'plaza';
    } else if (gx === 0 && (gz === 4 || gz === 3)) {
      district = 'park'; // Golden Gate Park meeting Ocean Beach
    } else if (gx === 1 && gz === 4) {
      district = 'park'; // Golden Gate Park lush interior grove & stone bridge
    } else if (gx === 2 && gz === 1) {
      district = 'lombard'; // Iconic winding Lombard-style brick switchback hill!
    } else if (gx === 7) {
      district = 'wharf'; // Fisherman's Wharf & Embarcadero cannery warehouses
    } else if (gx === 0) {
      district = 'beachfront'; // West Ocean Beach / Pier promenade
    } else if (gx >= 4 && gx <= 6 && gz >= 2 && gz <= 4) {
      district = 'financial';
    } else if (gx >= 3 && gx <= 5 && gz <= 1) {
      district = 'chinatown';
    } else if (gx === 6 && gz <= 1) {
      district = 'northbeach';
    } else if (gx === 3 && (gz === 2 || gz === 3)) {
      district = 'chinatown';
    } else if (gx <= 2 && gz <= 5) {
      district = 'victorian';
    } else {
      district = 'mission'; // Mission & SoMa Warehouse District
    }

    const hasAlley =
      district === 'chinatown' ||
      district === 'northbeach' ||
      (district === 'mission' && (gx + gz) % 2 === 0);

    CITY_BLOCKS.push({
      gx,
      gz,
      cx,
      cz,
      sizeX,
      sizeZ,
      lotSizeX: sizeX - WORLD.SIDEWALK_WIDTH * 2,
      lotSizeZ: sizeZ - WORLD.SIDEWALK_WIDTH * 2,
      district,
      hasAlley,
    });
  }
}

function smoothstep(e0: number, e1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
}

/**
 * Sculpted San Francisco peninsula hills (Nob Hill, Russian Hill, Pacific Heights, Twin Peaks).
 * Smoothly flattens along Market St (Z=0), Embarcadero (X>300), Financial District, Ocean Beach, and S/N waterfronts
 * so sloped avenues climb realistically without breaking flat hubs or bridge anchors.
 */
export function getCityHillHeight(x: number, z: number): number {
  // Keep Market St corridor and outer waterfront perimeter smooth
  const marketFlat = smoothstep(22, 76, Math.abs(z));
  const westEdge = smoothstep(-392, -310, x);
  const eastEdge = 1 - smoothstep(170, 310, x);
  const southEdge = 1 - smoothstep(295, 372, z);
  const northEdge = smoothstep(-382, -305, z);
  // Keep Golden Gate South Approach corridor around X=0, Z<-310 smooth
  const bridgeCorridor =
    z < -280 ? 1 - (1 - smoothstep(24, 96, Math.abs(x))) * (1 - smoothstep(-360, -280, z)) : 1;

  const envelope = marketFlat * westEdge * eastEdge * southEdge * northEdge * bridgeCorridor;
  if (envelope <= 0.0005) return 0;

  // Nob Hill / Russian Hill (North-Central & NW SF)
  const nobHill =
    Math.exp(-(Math.pow((x + 115) / 145, 2) + Math.pow((z + 205) / 115, 2))) * 34.0;
  // Pacific Heights ridge (West-North)
  const pacHeights =
    Math.exp(-(Math.pow((x + 255) / 110, 2) + Math.pow((z + 180) / 110, 2))) * 28.0;
  // Telegraph Hill / Chinatown slope (North-East-Central)
  const telegraph =
    Math.exp(-(Math.pow((x - 75) / 95, 2) + Math.pow((z + 235) / 88, 2))) * 22.0;
  // Twin Peaks / Painted Ladies Hill (South-West residential)
  const twinPeaks =
    Math.exp(-(Math.pow((x + 215) / 128, 2) + Math.pow((z - 195) / 115, 2))) * 25.0;

  const undulation = (Math.sin(x * 0.015) * Math.cos(z * 0.016) * 0.5 + 0.5) * 4.5;
  return (nobHill + pacHeights + telegraph + twinPeaks + undulation) * envelope;
}

/**
 * Northern Marin Headlands / Military Base Bluffs across the Golden Gate Strait (Z < -895).
 */
export function getMarinBluffHeight(x: number, z: number): number {
  if (z > -895) return WORLD.OCEAN_LEVEL - 4;
  // Steep coastal cliff rise from bay up to Marin plateau
  const cliffRise = smoothstep(-900, -955, z);
  const westCoast = smoothstep(-660, -490, x);
  const eastCoast = 1 - smoothstep(520, 690, x);
  const northCoast = 1 - smoothstep(-1620, -1420, z);
  const mask = cliffRise * westCoast * eastCoast * northCoast;
  if (mask <= 0.001) return WORLD.OCEAN_LEVEL - 4;

  // Flatten the fortified military airfield plateau inside WORLD.MILITARY_* bounds
  const inBaseX =
    smoothstep(WORLD.MILITARY_MIN_X - 45, WORLD.MILITARY_MIN_X + 18, x) *
    (1 - smoothstep(WORLD.MILITARY_MAX_X - 18, WORLD.MILITARY_MAX_X + 45, x));
  const inBaseZ =
    smoothstep(WORLD.MILITARY_MIN_Z - 45, WORLD.MILITARY_MIN_Z + 18, z) *
    (1 - smoothstep(WORLD.MILITARY_MAX_Z - 18, WORLD.MILITARY_MAX_Z + 45, z));
  const baseFlat = inBaseX * inBaseZ;

  // Dramatic Marin Headlands coastal ridges framing the military base
  const westPeak =
    Math.exp(-(Math.pow((x + 365) / 155, 2) + Math.pow((z + 1110) / 170, 2))) * 58;
  const eastPeak =
    Math.exp(-(Math.pow((x - 455) / 145, 2) + Math.pow((z + 1140) / 180, 2))) * 46;
  const backRidge =
    Math.exp(-(Math.pow((x - 40) / 360, 2) + Math.pow((z + 1445) / 110, 2))) * 44;
  const crag = Math.sin(x * 0.022 + 0.7) * Math.cos(z * 0.024) * 6.5;

  const naturalH = WORLD.MILITARY_BASE_Y + westPeak + eastPeak + backRidge + crag;
  const h = naturalH * (1 - baseFlat) + WORLD.MILITARY_BASE_Y * baseFlat;
  return (WORLD.OCEAN_LEVEL - 4) * (1 - mask) + h * mask;
}

/**
 * Legacy helper alias for external callers; evaluates Marin Headlands bluffs or city hills.
 */
export function getHillHeight(x: number, z: number): number {
  if (z < -895) return Math.max(0, getMarinBluffHeight(x, z));
  return getCityHillHeight(x, z);
}

/**
 * Master continuous ground height query across the San Francisco peninsula, beach, and Marin bluffs.
 */
export function getTerrainHeight(x: number, z: number): number {
  if (z < -895) {
    return getMarinBluffHeight(x, z);
  }
  if (x < WORLD.BEACH_BOARDWALK_X && z >= -396 && z <= 396) {
    const t = Math.min(
      1,
      (WORLD.BEACH_BOARDWALK_X - x) / (WORLD.BEACH_BOARDWALK_X - WORLD.BEACH_WATERLINE_X)
    );
    return 0.16 * (1 - t) + (WORLD.OCEAN_LEVEL - 1.4) * t;
  }
  if (x >= -404 && x <= 404 && z >= -396 && z <= 396) {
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

export function isOnRoad(x: number, z: number, margin = 0): boolean {
  for (const c of WORLD.ROAD_COORDS) {
    const halfX = getStreetWidth(c, 'x') * 0.5 + margin;
    const halfZ = getStreetWidth(c, 'z') * 0.5 + margin;
    if (Math.abs(x - c) <= halfX && z >= WORLD.CITY_MIN - 4 && z <= WORLD.CITY_MAX + 4) return true;
    if (Math.abs(z - c) <= halfZ && x >= WORLD.CITY_MIN - 4 && x <= WORLD.CITY_MAX + 4) return true;
  }
  return false;
}
