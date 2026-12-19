import type * as THREE from 'three';

export type GroundVehicleId =
  | 'hypercar'
  | 'supercar_v12'
  | 'muscle_1969'
  | 'pony_v8'
  | 'jdm_tuner'
  | 'luxury_sedan'
  | 'hatchback'
  | 'sf_taxi'
  | 'luxury_suv'
  | 'offroad_pickup'
  | 'retro_van'
  | 'box_truck'
  | 'semi_truck'
  | 'city_bus'
  | 'sf_cable_car'
  | 'police_cruiser'
  | 'swat_van'
  | 'fire_truck'
  | 'ambulance'
  | 'superbike';

export type AircraftId =
  | 'stealth_fighter'
  | 'vtol_jumpjet'
  | 'carrier_fighter'
  | 'airliner'
  | 'business_jet'
  | 'stunt_plane'
  | 'cargo_turboprop'
  | 'attack_heli';

export type MilitaryBoatId =
  | 'main_battle_tank'
  | 'military_humvee'
  | 'powerboat'
  | 'luxury_yacht';

export type RosterVehicleId = GroundVehicleId | AircraftId | MilitaryBoatId;

export type CharacterArchetype =
  | 'civilian_casual'
  | 'business_suit'
  | 'police_officer'
  | 'military_soldier';

export type AssetCategory = 'vehicles' | 'aircraft' | 'military' | 'boats' | 'characters';

export interface AssetPivots {
  wheels: Record<string, THREE.Object3D>;
  doors: Record<string, THREE.Object3D>;
  windows: THREE.Mesh[];
  turret?: THREE.Object3D;
  cannonBarrel?: THREE.Object3D;
  propellers: THREE.Object3D[];
  rotorMain?: THREE.Object3D;
  rotorTail?: THREE.Object3D;
  afterburners: THREE.Object3D[];
  headlights: THREE.Object3D[];
  taillights: THREE.Object3D[];
  steeringWheel?: THREE.Object3D;
  wakeEmitters: THREE.Object3D[];
}

export interface CharacterJoints {
  hips: THREE.Object3D;
  spine: THREE.Object3D;
  head: THREE.Object3D;
  armL: THREE.Object3D;
  armR: THREE.Object3D;
  legL: THREE.Object3D;
  legR: THREE.Object3D;
}

export interface LoadedVehicleAsset {
  id: RosterVehicleId;
  root: THREE.Group;
  pivots: AssetPivots;
  source: 'glb' | 'procedural';
}

export interface LoadedCharacterAsset {
  archetype: CharacterArchetype;
  root: THREE.Group;
  joints: CharacterJoints;
  source: 'glb' | 'procedural';
}

export interface ManifestVehicleEntry {
  id: RosterVehicleId;
  category: Exclude<AssetCategory, 'characters'>;
  name: string;
  path: string;
  scale?: number;
  pivots?: string[];
}

export interface ManifestCharacterEntry {
  archetype: CharacterArchetype;
  category: 'characters';
  name: string;
  path: string;
  scale?: number;
  joints?: string[];
}

export interface AssetManifest {
  version: string;
  dracoDecoderPath: string;
  directories: Record<AssetCategory, string>;
  vehicles: ManifestVehicleEntry[];
  characters: ManifestCharacterEntry[];
}

export interface AvailableModelsRegistry {
  files: string[];
}

export function createEmptyPivots(): AssetPivots {
  return {
    wheels: {},
    doors: {},
    windows: [],
    propellers: [],
    afterburners: [],
    headlights: [],
    taillights: [],
    wakeEmitters: [],
  };
}
