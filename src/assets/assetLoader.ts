import * as THREE from 'three';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import { SharedAssetCache, sharedAssetCache } from './materialCache';
import { AIRCRAFT_IDS, buildProceduralAircraft } from './proceduralAircraft';
import { buildProceduralCharacter, CHARACTER_ARCHETYPES } from './proceduralCharacters';
import { buildProceduralGroundVehicle, GROUND_VEHICLE_IDS } from './proceduralGroundVehicles';
import { buildProceduralMilitaryBoat, MILITARY_BOAT_IDS } from './proceduralMilitaryBoats';
import {
  type AircraftId,
  type AssetManifest,
  type AssetPivots,
  type AvailableModelsRegistry,
  type CharacterArchetype,
  type CharacterJoints,
  createEmptyPivots,
  type GroundVehicleId,
  type LoadedCharacterAsset,
  type LoadedVehicleAsset,
  type MilitaryBoatId,
  type RosterVehicleId,
} from './types';

const GROUND_ID_SET = new Set<string>(GROUND_VEHICLE_IDS);
const AIRCRAFT_ID_SET = new Set<string>(AIRCRAFT_IDS);
const MILITARY_BOAT_ID_SET = new Set<string>(MILITARY_BOAT_IDS);

export const ALL_VEHICLE_IDS: readonly RosterVehicleId[] = [
  ...GROUND_VEHICLE_IDS,
  ...AIRCRAFT_IDS,
  ...MILITARY_BOAT_IDS,
];

export const ALL_CHARACTER_ARCHETYPES: readonly CharacterArchetype[] = [...CHARACTER_ARCHETYPES];

const STANDARD_WHEEL_NAMES = new Set([
  'Wheel_FL',
  'Wheel_FR',
  'Wheel_RL',
  'Wheel_RR',
  'Wheel_F',
  'Wheel_R',
]);

/**
 * Strips Blender's automatic ".001" numeric suffix when matching standardized pivot names.
 */
function normalizeNodeName(name: string): string {
  return name.replace(/\.\d+$/, '');
}

/**
 * Traverses a vehicle/aircraft/boat hierarchy and extracts standardized Blender 3.6 child pivots.
 */
export function extractAssetPivots(root: THREE.Object3D): AssetPivots {
  const pivots = createEmptyPivots();

  root.traverse((obj) => {
    const rawName = obj.name || '';
    const norm = rawName ? normalizeNodeName(rawName) : '';
    const isMesh = Boolean((obj as THREE.Mesh).isMesh);

    if (isMesh && (norm.startsWith('Window_') || obj.userData?.shatterableGlass === true)) {
      pivots.windows.push(obj as THREE.Mesh);
      return;
    }
    if (!norm) return;

    if (STANDARD_WHEEL_NAMES.has(norm) || norm.startsWith('Wheel_')) {
      pivots.wheels[norm] = obj;
    } else if (norm.startsWith('Door_')) {
      pivots.doors[norm] = obj;
    } else if (norm === 'Turret') {
      pivots.turret = obj;
    } else if (norm === 'Cannon_Barrel') {
      pivots.cannonBarrel = obj;
    } else if (norm.startsWith('Propeller')) {
      pivots.propellers.push(obj);
    } else if (norm === 'Rotor_Main') {
      pivots.rotorMain = obj;
    } else if (norm === 'Rotor_Tail') {
      pivots.rotorTail = obj;
    } else if (norm.startsWith('Afterburner_') || norm === 'Afterburner') {
      pivots.afterburners.push(obj);
    } else if (norm.startsWith('Headlight_') || norm === 'Headlight') {
      pivots.headlights.push(obj);
    } else if (norm.startsWith('Taillight_') || norm === 'Taillight') {
      pivots.taillights.push(obj);
    } else if (norm === 'SteeringWheel') {
      pivots.steeringWheel = obj;
    } else if (norm.startsWith('Wake_') || norm === 'Wake') {
      pivots.wakeEmitters.push(obj);
    }
  });

  return pivots;
}

/**
 * Traverses a character hierarchy and extracts standardized Blender 3.6 skeletal joint pivots.
 */
export function extractCharacterJoints(root: THREE.Object3D): CharacterJoints {
  const found: Partial<Record<keyof CharacterJoints, THREE.Object3D>> = {};

  root.traverse((obj) => {
    if (!obj.name) return;
    const norm = normalizeNodeName(obj.name);
    switch (norm) {
      case 'Hips':
        found.hips = obj;
        break;
      case 'Spine':
        found.spine = obj;
        break;
      case 'Head':
        found.head = obj;
        break;
      case 'Arm_L':
        found.armL = obj;
        break;
      case 'Arm_R':
        found.armR = obj;
        break;
      case 'Leg_L':
        found.legL = obj;
        break;
      case 'Leg_R':
        found.legR = obj;
        break;
    }
  });

  const ensureJoint = (
    existing: THREE.Object3D | undefined,
    name: string,
    parent: THREE.Object3D
  ): THREE.Object3D => {
    if (existing) return existing;
    const fallback = new THREE.Group();
    fallback.name = name;
    parent.add(fallback);
    return fallback;
  };

  const hips = ensureJoint(found.hips, 'Hips', root);
  const spine = ensureJoint(found.spine, 'Spine', hips);
  const head = ensureJoint(found.head, 'Head', spine);
  const armL = ensureJoint(found.armL, 'Arm_L', spine);
  const armR = ensureJoint(found.armR, 'Arm_R', spine);
  const legL = ensureJoint(found.legL, 'Leg_L', hips);
  const legR = ensureJoint(found.legR, 'Leg_R', hips);

  return { hips, spine, head, armL, armR, legL, legR };
}

function enableShadows(root: THREE.Object3D): void {
  root.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh) {
      const mesh = obj as THREE.Mesh;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
    }
  });
}

/**
 * Manifest-driven Three.js GLTF + Draco asset loader with automatic hot-swap
 * over high-detail procedural fallbacks and zero 404 requests.
 */
export class AssetLoader {
  private readonly gltfLoader: GLTFLoader;
  private readonly dracoLoader: DRACOLoader;
  private readonly cache: SharedAssetCache;

  private manifest: AssetManifest | null = null;
  private readonly availablePaths = new Set<string>();
  private readonly glbTemplateCache = new Map<string, THREE.Group>();
  private readonly inflightLoads = new Map<string, Promise<THREE.Group | null>>();
  private initPromise: Promise<void> | null = null;
  private initialized = false;

  constructor(cache: SharedAssetCache = sharedAssetCache, dracoDecoderPath = '/draco/') {
    this.cache = cache;
    this.dracoLoader = new DRACOLoader();
    this.dracoLoader.setDecoderPath(dracoDecoderPath);

    this.gltfLoader = new GLTFLoader();
    this.gltfLoader.setDRACOLoader(this.dracoLoader);
  }

  /**
   * Loads /models/manifest.json and /models/available.json once.
   * Safe to call multiple times concurrently.
   */
  init(): Promise<void> {
    if (this.initPromise) return this.initPromise;
    this.initPromise = this.loadRegistries();
    return this.initPromise;
  }

  private async loadRegistries(): Promise<void> {
    try {
      const [manifestRes, availRes] = await Promise.all([
        fetch('/models/manifest.json', { cache: 'no-cache' }).catch(() => null),
        fetch('/models/available.json', { cache: 'no-cache' }).catch(() => null),
      ]);

      if (manifestRes && manifestRes.ok) {
        const parsed = (await manifestRes.json()) as AssetManifest;
        this.manifest = parsed;
        if (parsed.dracoDecoderPath) {
          this.dracoLoader.setDecoderPath(parsed.dracoDecoderPath);
        }
      }

      if (availRes && availRes.ok) {
        const raw = (await availRes.json()) as AvailableModelsRegistry | string[];
        const list = Array.isArray(raw) ? raw : Array.isArray(raw?.files) ? raw.files : [];
        for (const entry of list) {
          if (typeof entry !== 'string' || !entry.trim()) continue;
          const cleaned = entry.trim();
          this.availablePaths.add(cleaned);
          if (!cleaned.startsWith('/')) {
            this.availablePaths.add(`/${cleaned}`);
            if (!cleaned.startsWith('models/')) {
              this.availablePaths.add(`/models/${cleaned}`);
            }
          }
        }
      }
    } finally {
      this.initialized = true;
    }
  }

  getManifest(): AssetManifest | null {
    return this.manifest;
  }

  isInitialized(): boolean {
    return this.initialized;
  }

  hasAvailableGlb(manifestPath: string): boolean {
    if (this.availablePaths.size === 0) return false;
    if (this.availablePaths.has(manifestPath)) return true;
    const withoutLeadingSlash = manifestPath.replace(/^\/+/, '');
    if (this.availablePaths.has(withoutLeadingSlash)) return true;
    const withoutModelsPrefix = withoutLeadingSlash.replace(/^models\//, '');
    if (this.availablePaths.has(withoutModelsPrefix)) return true;
    const basename = manifestPath.split('/').pop() ?? '';
    return basename.length > 0 && this.availablePaths.has(basename);
  }

  private resolveVehicleManifestPath(id: RosterVehicleId): { path: string; scale: number } {
    const entry = this.manifest?.vehicles.find((v) => v.id === id);
    if (entry) {
      return { path: entry.path, scale: entry.scale ?? 1.0 };
    }
    if (AIRCRAFT_ID_SET.has(id)) {
      return { path: `/models/aircraft/${id}.glb`, scale: 1.0 };
    }
    if (id === 'main_battle_tank' || id === 'military_humvee') {
      return { path: `/models/military/${id}.glb`, scale: 1.0 };
    }
    if (id === 'powerboat' || id === 'luxury_yacht') {
      return { path: `/models/boats/${id}.glb`, scale: 1.0 };
    }
    return { path: `/models/vehicles/${id}.glb`, scale: 1.0 };
  }

  private resolveCharacterManifestPath(archetype: CharacterArchetype): { path: string; scale: number } {
    const entry = this.manifest?.characters.find((c) => c.archetype === archetype);
    if (entry) {
      return { path: entry.path, scale: entry.scale ?? 1.0 };
    }
    return { path: `/models/characters/${archetype}.glb`, scale: 1.0 };
  }

  private async fetchGlbTemplate(path: string): Promise<THREE.Group | null> {
    const cached = this.glbTemplateCache.get(path);
    if (cached) return cached;

    let inflight = this.inflightLoads.get(path);
    if (!inflight) {
      inflight = this.gltfLoader
        .loadAsync(path)
        .then((gltf) => {
          const root = gltf.scene || new THREE.Group();
          enableShadows(root);
          this.glbTemplateCache.set(path, root);
          return root;
        })
        .catch(() => null)
        .finally(() => {
          this.inflightLoads.delete(path);
        });
      this.inflightLoads.set(path, inflight);
    }
    return inflight;
  }

  /**
   * Synchronous procedural fallback builder for any of the 32 vehicles/aircraft/military/boats.
   */
  buildProceduralVehicleSync(id: RosterVehicleId, paintHex?: number): LoadedVehicleAsset {
    if (GROUND_ID_SET.has(id)) {
      return buildProceduralGroundVehicle(id as GroundVehicleId, this.cache, paintHex);
    }
    if (AIRCRAFT_ID_SET.has(id)) {
      return buildProceduralAircraft(id as AircraftId, this.cache, paintHex);
    }
    if (MILITARY_BOAT_ID_SET.has(id)) {
      return buildProceduralMilitaryBoat(id as MilitaryBoatId, this.cache, paintHex);
    }
    return buildProceduralGroundVehicle('luxury_sedan', this.cache, paintHex);
  }

  /**
   * Synchronous procedural fallback builder for any of the 4 smooth human character archetypes.
   */
  buildProceduralCharacterSync(archetype: CharacterArchetype, variant = 0): LoadedCharacterAsset {
    return buildProceduralCharacter(archetype, this.cache, variant);
  }

  /**
   * Loads a vehicle/aircraft/military/boat asset: hot-swaps to Draco GLB if registered
   * in /models/available.json, otherwise returns the high-detail procedural fallback.
   */
  async loadVehicle(id: RosterVehicleId, paintHex?: number): Promise<LoadedVehicleAsset> {
    await this.init();
    const { path, scale } = this.resolveVehicleManifestPath(id);

    if (this.hasAvailableGlb(path)) {
      const template = await this.fetchGlbTemplate(path);
      if (template) {
        const root = new THREE.Group();
        root.name = `vehicle_${id}`;
        const clone = template.clone(true);
        if (scale !== 1.0) clone.scale.setScalar(scale);
        root.add(clone);
        const pivots = extractAssetPivots(root);
        return {
          id,
          root,
          pivots,
          source: 'glb',
        };
      }
    }

    return this.buildProceduralVehicleSync(id, paintHex);
  }

  /**
   * Loads a character asset: hot-swaps to Draco GLB if registered in /models/available.json,
   * otherwise returns the smooth anatomically proportioned procedural character.
   */
  async loadCharacter(archetype: CharacterArchetype, variant = 0): Promise<LoadedCharacterAsset> {
    await this.init();
    const { path, scale } = this.resolveCharacterManifestPath(archetype);

    if (this.hasAvailableGlb(path)) {
      const template = await this.fetchGlbTemplate(path);
      if (template) {
        const root = new THREE.Group();
        root.name = `character_${archetype}`;
        const clone = SkeletonUtils.clone(template);
        if (scale !== 1.0) clone.scale.setScalar(scale);
        root.add(clone);
        const joints = extractCharacterJoints(root);
        return {
          archetype,
          root,
          joints,
          source: 'glb',
        };
      }
    }

    return this.buildProceduralCharacterSync(archetype, variant);
  }

  getRosterSummary() {
    return {
      initialized: this.initialized,
      dracoDecoderPath: this.manifest?.dracoDecoderPath ?? '/draco/',
      vehicleCount: ALL_VEHICLE_IDS.length,
      characterCount: ALL_CHARACTER_ARCHETYPES.length,
      vehicles: [...ALL_VEHICLE_IDS],
      characters: [...ALL_CHARACTER_ARCHETYPES],
      availableGlbCount: this.availablePaths.size,
      cachedGlbTemplates: this.glbTemplateCache.size,
      sharedCache: this.cache.getStats(),
    };
  }

  dispose(): void {
    this.dracoLoader.dispose();
    this.glbTemplateCache.clear();
    this.inflightLoads.clear();
  }
}

export const assetLoader = new AssetLoader(sharedAssetCache, '/draco/');
