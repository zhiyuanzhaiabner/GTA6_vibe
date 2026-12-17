import type * as THREE from 'three';

export type VehicleType =
  | 'supercar'
  | 'muscle'
  | 'police'
  | 'suv'
  | 'motorcycle'
  | 'helicopter';

export type WeaponId =
  | 'pistol'
  | 'pdw'
  | 'carbine'
  | 'sniper'
  | 'shotgun'
  | 'minigun'
  | 'rpg'
  | 'sticky';

export type WeatherType = 'clear' | 'overcast' | 'rain' | 'storm' | 'wet';

export type CameraMode = 'chase' | 'far' | 'hood';

export interface WeaponSpec {
  id: WeaponId;
  name: string;
  shortName: string;
  category: string;
  damage: number;
  fireRate: number; // rounds per second
  automatic: boolean;
  pellets: number;
  spread: number; // radians
  range: number;
  impulse: number;
  recoilPitch: number;
  recoilYaw: number;
  muzzleColor: number;
  tracerColor: number;
  tracerSpeed: number;
  tracerLength: number;
  isProjectile?: 'rpg' | 'sticky';
  explosionRadius?: number;
  explosionForce?: number;
  hasScope?: boolean;
  spinUpTime?: number;
  ejectShell?: boolean;
  icon: string;
}

export interface VehicleSpec {
  type: VehicleType;
  name: string;
  className: string;
  description: string;
  mass: number;
  dimensions: [number, number, number]; // width, height, length
  defaultColor: number;
  accentColor: number;
  colors: { name: string; hex: number }[];
  // Ground vehicles
  wheelCount: number; // 4, 2, or 0 for heli
  wheelRadius: number;
  wheelWidth: number;
  suspensionRest: number;
  suspensionStiffness: number;
  suspensionDamping: number;
  maxSuspensionTravel: number;
  engineForce: number;
  reverseForce: number;
  brakeForce: number;
  maxSpeedKmh: number;
  maxSteer: number;
  lateralGrip: number;
  driftRearGrip: number;
  nitroForce: number;
  hasSiren?: boolean;
  // Helicopter
  isHelicopter?: boolean;
  liftForce?: number;
  pitchTorque?: number;
  rollTorque?: number;
  yawTorque?: number;
  // Camera offsets
  camDistance: number;
  camHeight: number;
  hoodOffset: [number, number, number];
  maxHealth: number;
}

export interface GodModeState {
  enabled: boolean;
  infiniteHealth: boolean;
  infiniteStamina: boolean;
  infiniteAmmo: boolean;
  superJump: boolean;
  vehicleInvulnerability: boolean;
  wantedEnabled: boolean;
}

export type GraphicsPreset = 'low' | 'medium' | 'high' | 'ultra';

export interface GraphicsSettings {
  preset: GraphicsPreset;
  ssao: boolean;
  bloom: boolean;
  volumetricFog: boolean;
  shadows: boolean;
  showFps: boolean;
  pixelRatioCap: number;
  shadowMapSize: number;
  anisotropy: number;
  ssaoScale: number;
  propDrawDist: number;
}

export interface EnvironmentState {
  timeOfDay: number; // 0..24
  freezeTime: boolean;
  timeScale: number; // in-game hours per real minute
  weather: WeatherType;
  autoWeather: boolean;
  rainIntensity: number; // 0..1
  wetness: number; // 0..1
  cloudCover: number; // 0..1
}

export type PhysicsEntityKind =
  | 'ground'
  | 'building'
  | 'player'
  | 'vehicle'
  | 'traffic'
  | 'pedestrian'
  | 'destructible'
  | 'sticky'
  | 'debris';

export interface PhysicsEntityTag {
  kind: PhysicsEntityKind;
  id: string;
  object?: unknown;
  material?: 'asphalt' | 'concrete' | 'metal' | 'glass' | 'wood' | 'sand' | 'flesh' | 'water' | 'foliage';
}

export interface VehicleRigHooks {
  root: THREE.Group;
  wheels: {
    FL?: THREE.Object3D;
    FR?: THREE.Object3D;
    RL?: THREE.Object3D;
    RR?: THREE.Object3D;
    F?: THREE.Object3D;
    R?: THREE.Object3D;
  };
  wheelOffsets: Map<string, { restPos: THREE.Vector3; radius: number }>;
  headlights: THREE.Mesh[];
  taillights: THREE.Mesh[];
  sirens: THREE.Mesh[];
  rotorMain?: THREE.Object3D;
  rotorTail?: THREE.Object3D;
  rotorBlurMain?: THREE.Mesh;
  rotorBlurTail?: THREE.Mesh;
  deformableMeshes: THREE.Mesh[];
  paintMaterials: THREE.MeshPhysicalMaterial[];
  exhaustOffsets: THREE.Vector3[];
  source: 'glb' | 'procedural';
  detectedNames: string[];
}

export interface DamageEvent {
  amount: number;
  point: THREE.Vector3;
  normal: THREE.Vector3;
  impulse: THREE.Vector3;
  source: 'bullet' | 'explosion' | 'collision' | 'fall';
}

export interface AssetManifest {
  version: string;
  dracoDecoderPath: string;
  city: { file: string; scale: number; position: [number, number, number]; fallback: string };
  player: { file: string; scale: number; fallback: string };
  vehicles: Record<VehicleType, { file: string; scale: number; fallback: string }>;
}

export interface HudSnapshot {
  health: number;
  maxHealth: number;
  stamina: number;
  nitro: number;
  godMode: GodModeState;
  weapon: WeaponSpec;
  activeStickies: number;
  wantedStars: number;
  wantedFlashing: boolean;
  wantedEnabled: boolean;
  inVehicle: boolean;
  vehicleName: string;
  vehicleType: VehicleType | null;
  speedKmh: number;
  gear: string;
  rpm: number; // 0..1
  isDrifting: boolean;
  isAbs: boolean;
  isNitro: boolean;
  sirenOn: boolean;
  headlightsOn: boolean;
  vehicleHealthPct: number;
  altitudeM: number;
  cameraMode: CameraMode;
  timeOfDay: number;
  weather: WeatherType;
  fps: number;
  drawCalls: number;
  triangles: number;
  prompt: string;
  crosshairSpread: number;
  hitmarkerAlpha: number;
  scoped: boolean;
  showCrosshair: boolean;
  muted: boolean;
  showFps: boolean;
  isRagdoll: boolean;
  playerX: number;
  playerZ: number;
  cameraYaw: number;
  vehicles: { x: number; z: number; yaw: number; isPolice: boolean; isPlayer: boolean; isHeli: boolean }[];
  traffic: { x: number; z: number }[];
  stickies: { x: number; z: number }[];
  explosions: { x: number; z: number; alpha: number }[];
}
