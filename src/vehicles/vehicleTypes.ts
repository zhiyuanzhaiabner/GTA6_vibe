import type * as THREE from 'three';
import type { RAPIER } from '../core/physics';
import type { PhysicsWorld } from '../core/physics';
import type { SoundEngine } from '../core/audio';
import type { VfxSystem } from '../graphics/vfx';
import type { OceanSystem } from '../world/oceanBuoyancy';
import type { DestructibleManager } from '../world/destructibles';
import type { GodModeState, GraphicsPreset } from '../core/types';
import type {
  AssetPivots,
  CharacterArchetype,
  LoadedCharacterAsset,
  RosterVehicleId,
} from '../assets/types';
import type { PlayerController } from '../player/playerController';

/**
 * PHASE 2 PROCEDURAL MODEL FORWARD-AXIS AUDIT & PHASE 4 NORMALIZATION CONTRACT
 * ----------------------------------------------------------------------------
 * Raw procedural asset forward axes (verified against Phase 2 builders):
 *  - src/assets/proceduralGroundVehicles.ts (20 ground vehicles):
 *      Forward = -Z (Three.js default), Left = -X, Right = +X, Up = +Y.
 *      Tire bottoms rest at model y = 0.
 *      Wheels: Wheel_FL, Wheel_FR, Wheel_RL, Wheel_RR (plus Wheel_RL2, Wheel_RR2 on semi_truck;
 *              Wheel_F, Wheel_R on superbike).
 *  - src/assets/proceduralAircraft.ts (8 aircraft):
 *      Forward = +Z, Port/Left = +X, Starboard/Right = -X, Up = +Y.
 *      Landing gear wheels / helicopter skids rest at model y = 0.
 *      Note: airliner & business_jet do not populate pivots.afterburners; landing gear
 *      struts are unnamed meshes detected via low-Y heuristic in VehicleManager.
 *  - src/assets/proceduralMilitaryBoats.ts (tank, humvee, powerboat, luxury_yacht):
 *      Forward = +Z, Left = +X, Right = -X, Up = +Y.
 *      Tank tracks & Humvee tires rest at model y = 0; boats have waterline at model y = 0.
 *
 * Unified runtime coordinate convention (enforced by VehicleManager.spawnVehicle):
 *  - VehicleManager wraps the 12 +Z-forward procedural models (aircraft, military, boats)
 *    inside a child `visualRoot` rotated by `rotation.y = Math.PI` (keeping `visualRoot.position`
 *    at (0,0,0) and shifting direct children vertically/longitudinally to align the mesh with
 *    the Rapier rigid body center).
 *  - Therefore, for ALL 32 VehicleInstances, `v.root` and `v.body` local axes are ALWAYS:
 *      Forward = (0, 0, -1) (-Z)
 *      Right   = (+1, 0, 0) (+X)
 *      Left    = (-1, 0, 0) (-X)
 *      Up      = (0, +1, 0) (+Y)
 *  - `WheelRuntime.restLocalPos` is expressed in `v.root` (body) local space:
 *      front wheels have z < 0, rear z > 0, left x < 0, right x > 0.
 *    For procedural models, `w.obj.position.y` equals `w.restLocalPos.y` at rest.
 *  - Pivot notes on the 12 flipped procedural models (`v.extra.meshFlipped === 1`):
 *      - `pivots.turret.rotation.y` (+ = CCW/left) and `w.obj.rotation.y` (+ = left) match directly.
 *      - `pivots.cannonBarrel` extends along its own local +Z, so `rotation.x = -cannonPitch`
 *        pitches UP; use `localToWorld` with a +Z offset for muzzle position/direction.
 *      - `military_humvee` wheels are inside `visualRoot` (rotated PI around Y), so forward roll
 *        increments `w.obj.rotation.x += dAngle` (vs `-= dAngle` on unflipped ground vehicles).
 *      - `pivots.afterburners` flames point along local -Z (which points aft after the PI flip).
 *      - `pivots.propellers` spin around local Z; `rotorMain` around Y; `rotorTail` around X.
 *      - `pivots.wakeEmitters`: read `getWorldPosition()` (automatically positioned aft of stern).
 *  - Suspension constants are tuned for `WORLD.GRAVITY = -24.0` so static per-wheel sag
 *    `(mass * 24 / wheelCount) / suspensionStiffness` is ~0.28..0.38 of `suspensionRest`,
 *    with damping ratio zeta ~0.55..0.70.
 */

export type VehicleDomain = 'ground' | 'aircraft' | 'military' | 'boat';
export type VehicleCameraMode = 'chase' | 'hood' | 'orbit';
export type VehicleDamageStage = 'ok' | 'smoke' | 'fire' | 'wreck';

export interface VehicleWindowRuntime {
  mesh: THREE.Mesh;
  shattered: boolean;
  health: number;
  localCenter: THREE.Vector3;
  localRadius: number;
}

export interface VehicleDetachablePart {
  obj: THREE.Object3D;
  detached: boolean;
}

export interface VehicleNpcDriver {
  asset: LoadedCharacterAsset;
  archetype: CharacterArchetype;
}

export interface VehicleEnterAnim {
  phase: 'open' | 'pullout' | 'board' | 'close';
  timer: number;
  duration: number;
  isCarjack: boolean;
  player: PlayerController;
  npcEjected?: boolean;
}

export interface VehicleHandlingSpec {
  id: RosterVehicleId;
  name: string;
  domain: VehicleDomain;
  mass: number;
  halfExtents: [number, number, number];
  maxSpeedKmh: number;
  engineForce: number;
  brakeForce: number;
  maxSteer: number;
  lateralGrip: number;
  driftGrip: number;
  nitroForce: number;
  suspensionRest: number;
  suspensionStiffness: number;
  suspensionDamping: number;
  wheelRadius: number;
  isMotorcycle?: boolean;
  isTank?: boolean;
  isHumvee?: boolean;
  isHelicopter?: boolean;
  isVtol?: boolean;
  isSupersonic?: boolean;
  hasSiren?: boolean;
  hasWeapons?: boolean;
  camDist: number;
  camHeight: number;
  hoodOffset: [number, number, number];
  seatOffset: [number, number, number];
  maxHealth: number;
}

export interface VehicleControlInput {
  throttle: number;   // -1..1 (W/S)
  steer: number;      // -1..1 (A=+1 left, D=-1 right)
  pitch: number;      // -1..1 (aircraft pitch / collective cyclic)
  roll: number;       // -1..1 (aircraft roll)
  handbrake: boolean; // Space
  boost: boolean;     // Shift (nitro / afterburner)
  firePrimary: boolean;
  fireSecondary: boolean;
  aimDeltaX: number;
  aimDeltaY: number;
  toggleSirenOrVtol: boolean; // H (or Q for siren)
  toggleGear: boolean;        // G when airborne in aircraft
}

export interface WheelRuntime {
  key: string;
  obj: THREE.Object3D;
  restLocalPos: THREE.Vector3;
  isFront: boolean;
  isRear: boolean;
  isLeft: boolean;
  steerAngle: number;
  spinAngle: number;
  compression: number;
  grounded: boolean;
  contactPoint: THREE.Vector3;
}

export interface VehicleInstance {
  uid: string;
  id: RosterVehicleId;
  spec: VehicleHandlingSpec;
  root: THREE.Group;
  pivots: AssetPivots;
  body: RAPIER.RigidBody;
  collider: RAPIER.Collider;
  wheels: WheelRuntime[];
  health: number;
  nitro: number;          // 0..1
  speedMs: number;
  speedKmh: number;
  forwardSpeedMs: number;
  rpm: number;            // 0..1
  gear: string;
  isDrifting: boolean;
  isAbs: boolean;
  isBoosting: boolean;
  isBraking: boolean;
  sirenOn: boolean;
  headlightsOn: boolean;
  vtolMode: boolean;
  gearDown: boolean;
  gearProgress: number;   // 1 = down, 0 = retracted
  airThrottle: number;    // 0..1
  altitudeM: number;
  turretYaw: number;
  cannonPitch: number;
  primaryCooldown: number;
  secondaryCooldown: number;
  damageLevel: number;    // 0..1 crash deformation
  prevSpeedMs: number;
  skidAccum: number;
  smokeAccum: number;
  wakeAccum: number;
  sirenLights: THREE.Mesh[];
  landingGearMeshes: THREE.Object3D[];
  baseLocalScale: THREE.Vector3;
  // Phase 4.5 interactive doors, glass, damage stages, NPC driver & boarding animation
  doorAngleFL: number;
  doorTargetFL: number;
  doorAngleFR: number;
  doorTargetFR: number;
  doorCloseTimerFL: number;
  doorCloseTimerFR: number;
  windows: VehicleWindowRuntime[];
  detachableParts: VehicleDetachablePart[];
  damageStage: VehicleDamageStage;
  isDestroyed: boolean;
  fireTimer: number;
  fireAccum: number;
  burnoutTimer: number;
  npcDriver: VehicleNpcDriver | null;
  enterAnim: VehicleEnterAnim | null;
  hasBulletHoles: number;
  /** Optional custom numeric state bag for domain physics modules */
  extra: Record<string, number>;
}

export interface VehiclePhysicsContext {
  scene: THREE.Scene;
  physics: PhysicsWorld;
  vfx: VfxSystem;
  audio: SoundEngine;
  ocean: OceanSystem;
  destructibles: DestructibleManager;
  godMode: GodModeState;
  vehicles: VehicleInstance[];
  particleScale: number; // 0.35 (low) .. 1.0 (ultra)
  nightFactor: number;
  onExplosion: (center: THREE.Vector3, radius: number, force: number) => void;
  onCameraShake: (amount: number) => void;
  onVehicleBulletHit?: (
    vehicle: VehicleInstance,
    hitPoint: THREE.Vector3,
    hitNormal: THREE.Vector3,
    damage: number,
    impulseDir: THREE.Vector3,
    impulseMag: number,
    rayOrigin?: THREE.Vector3,
    rayDir?: THREE.Vector3
  ) => void;
}

export interface VehicleHudSnapshot {
  inVehicle: boolean;
  id: RosterVehicleId | null;
  name: string;
  domain: VehicleDomain | null;
  speedKmh: number;
  gear: string;
  rpm: number;
  nitro: number;
  healthPct: number;
  altitudeM: number;
  airThrottle: number;
  isDrifting: boolean;
  isAbs: boolean;
  isBoosting: boolean;
  sirenOn: boolean;
  headlightsOn: boolean;
  vtolMode: boolean;
  gearDown: boolean;
  hasSiren: boolean;
  hasWeapons: boolean;
  isVtol: boolean;
  isDestroyed: boolean;
  damageStage: VehicleDamageStage;
  cameraMode: VehicleCameraMode;
}

export const VEHICLE_SPECS: Record<RosterVehicleId, VehicleHandlingSpec> = {
  // -------------------------------------------------------------------------
  // GROUND VEHICLES (20)
  // -------------------------------------------------------------------------
  hypercar: {
    id: 'hypercar',
    name: 'Apex Hypercar',
    domain: 'ground',
    mass: 1350,
    halfExtents: [1.02, 0.44, 2.26],
    maxSpeedKmh: 340,
    engineForce: 33500,
    brakeForce: 44000,
    maxSteer: 0.54,
    lateralGrip: 15.8,
    driftGrip: 3.4,
    nitroForce: 31000,
    suspensionRest: 0.4,
    suspensionStiffness: 70000,
    suspensionDamping: 6800,
    wheelRadius: 0.36,
    camDist: 6.4,
    camHeight: 2.2,
    hoodOffset: [0, 0.42, -0.78],
    seatOffset: [-0.34, 0.08, -0.05],
    maxHealth: 1000,
  },
  supercar_v12: {
    id: 'supercar_v12',
    name: 'V12 Supercar',
    domain: 'ground',
    mass: 1480,
    halfExtents: [1.0, 0.45, 2.28],
    maxSpeedKmh: 325,
    engineForce: 34000,
    brakeForce: 43000,
    maxSteer: 0.55,
    lateralGrip: 15.0,
    driftGrip: 3.1,
    nitroForce: 30000,
    suspensionRest: 0.42,
    suspensionStiffness: 74000,
    suspensionDamping: 7200,
    wheelRadius: 0.36,
    camDist: 6.5,
    camHeight: 2.25,
    hoodOffset: [0, 0.44, -0.82],
    seatOffset: [-0.36, 0.1, -0.08],
    maxHealth: 1050,
  },
  muscle_1969: {
    id: 'muscle_1969',
    name: '1969 Classic Muscle',
    domain: 'ground',
    mass: 1620,
    halfExtents: [0.96, 0.5, 2.42],
    maxSpeedKmh: 250,
    engineForce: 33500,
    brakeForce: 36000,
    maxSteer: 0.6,
    lateralGrip: 11.4,
    driftGrip: 2.3,
    nitroForce: 30000,
    suspensionRest: 0.48,
    suspensionStiffness: 66000,
    suspensionDamping: 6400,
    wheelRadius: 0.37,
    camDist: 6.9,
    camHeight: 2.45,
    hoodOffset: [0, 0.52, -0.68],
    seatOffset: [-0.4, 0.16, 0.08],
    maxHealth: 1250,
  },
  pony_v8: {
    id: 'pony_v8',
    name: 'V8 Pony Coupe',
    domain: 'ground',
    mass: 1660,
    halfExtents: [0.96, 0.5, 2.36],
    maxSpeedKmh: 265,
    engineForce: 34500,
    brakeForce: 38500,
    maxSteer: 0.58,
    lateralGrip: 12.6,
    driftGrip: 2.6,
    nitroForce: 29500,
    suspensionRest: 0.46,
    suspensionStiffness: 70000,
    suspensionDamping: 6900,
    wheelRadius: 0.36,
    camDist: 6.8,
    camHeight: 2.45,
    hoodOffset: [0, 0.54, -0.72],
    seatOffset: [-0.38, 0.16, 0.06],
    maxHealth: 1200,
  },
  jdm_tuner: {
    id: 'jdm_tuner',
    name: 'Widebody JDM Tuner',
    domain: 'ground',
    mass: 1320,
    halfExtents: [0.99, 0.48, 2.24],
    maxSpeedKmh: 278,
    engineForce: 30500,
    brakeForce: 37500,
    maxSteer: 0.64,
    lateralGrip: 13.0,
    driftGrip: 2.0,
    nitroForce: 29000,
    suspensionRest: 0.42,
    suspensionStiffness: 64000,
    suspensionDamping: 6200,
    wheelRadius: 0.33,
    camDist: 6.4,
    camHeight: 2.35,
    hoodOffset: [0, 0.48, -0.72],
    seatOffset: [-0.36, 0.14, 0.02],
    maxHealth: 1050,
  },
  luxury_sedan: {
    id: 'luxury_sedan',
    name: 'Executive Luxury Sedan',
    domain: 'ground',
    mass: 2050,
    halfExtents: [0.96, 0.54, 2.54],
    maxSpeedKmh: 238,
    engineForce: 33500,
    brakeForce: 42000,
    maxSteer: 0.56,
    lateralGrip: 12.8,
    driftGrip: 3.2,
    nitroForce: 28000,
    suspensionRest: 0.5,
    suspensionStiffness: 78000,
    suspensionDamping: 7800,
    wheelRadius: 0.36,
    camDist: 7.2,
    camHeight: 2.6,
    hoodOffset: [0, 0.58, -0.82],
    seatOffset: [-0.4, 0.18, -0.1],
    maxHealth: 1450,
  },
  hatchback: {
    id: 'hatchback',
    name: 'Hot Hatchback',
    domain: 'ground',
    mass: 1280,
    halfExtents: [0.91, 0.54, 2.04],
    maxSpeedKmh: 220,
    engineForce: 24500,
    brakeForce: 31000,
    maxSteer: 0.62,
    lateralGrip: 13.4,
    driftGrip: 3.0,
    nitroForce: 22000,
    suspensionRest: 0.44,
    suspensionStiffness: 58000,
    suspensionDamping: 5600,
    wheelRadius: 0.33,
    camDist: 6.0,
    camHeight: 2.35,
    hoodOffset: [0, 0.56, -0.68],
    seatOffset: [-0.38, 0.18, -0.02],
    maxHealth: 980,
  },
  sf_taxi: {
    id: 'sf_taxi',
    name: 'San Solis Yellow Taxi',
    domain: 'ground',
    mass: 1720,
    halfExtents: [0.95, 0.55, 2.42],
    maxSpeedKmh: 202,
    engineForce: 26500,
    brakeForce: 35000,
    maxSteer: 0.6,
    lateralGrip: 11.8,
    driftGrip: 2.9,
    nitroForce: 24000,
    suspensionRest: 0.48,
    suspensionStiffness: 68000,
    suspensionDamping: 6800,
    wheelRadius: 0.34,
    camDist: 6.9,
    camHeight: 2.6,
    hoodOffset: [0, 0.6, -0.78],
    seatOffset: [-0.4, 0.18, -0.08],
    maxHealth: 1300,
  },
  luxury_suv: {
    id: 'luxury_suv',
    name: 'Full-Size Luxury SUV',
    domain: 'ground',
    mass: 2480,
    halfExtents: [1.04, 0.72, 2.5],
    maxSpeedKmh: 212,
    engineForce: 41500,
    brakeForce: 50000,
    maxSteer: 0.55,
    lateralGrip: 12.2,
    driftGrip: 3.5,
    nitroForce: 36000,
    suspensionRest: 0.58,
    suspensionStiffness: 88000,
    suspensionDamping: 9200,
    wheelRadius: 0.44,
    camDist: 7.5,
    camHeight: 2.95,
    hoodOffset: [0, 0.72, -0.88],
    seatOffset: [-0.46, 0.24, -0.1],
    maxHealth: 1900,
  },
  offroad_pickup: {
    id: 'offroad_pickup',
    name: 'Lifted 4x4 Pickup',
    domain: 'ground',
    mass: 2650,
    halfExtents: [1.08, 0.76, 2.78],
    maxSpeedKmh: 200,
    engineForce: 47500,
    brakeForce: 52000,
    maxSteer: 0.58,
    lateralGrip: 11.8,
    driftGrip: 3.3,
    nitroForce: 38000,
    suspensionRest: 0.68,
    suspensionStiffness: 84000,
    suspensionDamping: 9400,
    wheelRadius: 0.54,
    camDist: 8.2,
    camHeight: 3.25,
    hoodOffset: [0, 0.82, -0.88],
    seatOffset: [-0.44, 0.3, -0.15],
    maxHealth: 2100,
  },
  retro_van: {
    id: 'retro_van',
    name: 'Retro Surf Van',
    domain: 'ground',
    mass: 1850,
    halfExtents: [0.92, 0.76, 2.28],
    maxSpeedKmh: 158,
    engineForce: 24500,
    brakeForce: 34000,
    maxSteer: 0.58,
    lateralGrip: 10.6,
    driftGrip: 3.4,
    nitroForce: 22000,
    suspensionRest: 0.52,
    suspensionStiffness: 68000,
    suspensionDamping: 7200,
    wheelRadius: 0.34,
    camDist: 7.0,
    camHeight: 2.95,
    hoodOffset: [0, 0.58, -1.65],
    seatOffset: [-0.44, 0.22, -1.2],
    maxHealth: 1500,
  },
  box_truck: {
    id: 'box_truck',
    name: 'Commercial Box Truck',
    domain: 'ground',
    mass: 5800,
    halfExtents: [1.18, 1.24, 3.28],
    maxSpeedKmh: 142,
    engineForce: 72000,
    brakeForce: 98000,
    maxSteer: 0.52,
    lateralGrip: 10.8,
    driftGrip: 4.0,
    nitroForce: 54000,
    suspensionRest: 0.62,
    suspensionStiffness: 185000,
    suspensionDamping: 20500,
    wheelRadius: 0.45,
    camDist: 10.4,
    camHeight: 4.4,
    hoodOffset: [0, 0.55, -2.55],
    seatOffset: [-0.54, 0.15, -2.25],
    maxHealth: 2600,
  },
  semi_truck: {
    id: 'semi_truck',
    name: 'Heavy Semi Tractor',
    domain: 'ground',
    mass: 14000,
    halfExtents: [1.22, 1.32, 3.85],
    maxSpeedKmh: 140,
    engineForce: 195000,
    brakeForce: 250000,
    maxSteer: 0.5,
    lateralGrip: 11.4,
    driftGrip: 4.2,
    nitroForce: 130000,
    suspensionRest: 0.66,
    suspensionStiffness: 310000,
    suspensionDamping: 35000,
    wheelRadius: 0.52,
    camDist: 11.8,
    camHeight: 4.9,
    hoodOffset: [0, 0.88, -1.65],
    seatOffset: [-0.56, 0.45, -0.8],
    maxHealth: 3800,
  },
  city_bus: {
    id: 'city_bus',
    name: 'San Solis Transit Bus',
    domain: 'ground',
    mass: 12500,
    halfExtents: [1.26, 1.24, 5.38],
    maxSpeedKmh: 118,
    engineForce: 145000,
    brakeForce: 210000,
    maxSteer: 0.48,
    lateralGrip: 11.0,
    driftGrip: 4.4,
    nitroForce: 95000,
    suspensionRest: 0.6,
    suspensionStiffness: 390000,
    suspensionDamping: 44000,
    wheelRadius: 0.48,
    camDist: 14.2,
    camHeight: 5.2,
    hoodOffset: [0, 0.62, -4.65],
    seatOffset: [-0.78, 0.15, -4.2],
    maxHealth: 3400,
  },
  sf_cable_car: {
    id: 'sf_cable_car',
    name: 'Historic SF Cable Car',
    domain: 'ground',
    mass: 7800,
    halfExtents: [1.22, 1.32, 4.22],
    maxSpeedKmh: 84,
    engineForce: 155000,
    brakeForce: 165000,
    maxSteer: 0.46,
    lateralGrip: 13.5,
    driftGrip: 5.0,
    nitroForce: 78000,
    suspensionRest: 0.48,
    suspensionStiffness: 295000,
    suspensionDamping: 32000,
    wheelRadius: 0.32,
    camDist: 12.0,
    camHeight: 4.8,
    hoodOffset: [0, 0.52, -3.55],
    seatOffset: [0, 0.12, -3.15],
    maxHealth: 2800,
  },
  police_cruiser: {
    id: 'police_cruiser',
    name: 'SFPD Interceptor Cruiser',
    domain: 'ground',
    mass: 1740,
    halfExtents: [0.97, 0.56, 2.6],
    maxSpeedKmh: 262,
    engineForce: 35000,
    brakeForce: 42000,
    maxSteer: 0.58,
    lateralGrip: 13.2,
    driftGrip: 2.8,
    nitroForce: 30000,
    suspensionRest: 0.48,
    suspensionStiffness: 72000,
    suspensionDamping: 7200,
    wheelRadius: 0.35,
    hasSiren: true,
    camDist: 7.0,
    camHeight: 2.55,
    hoodOffset: [0, 0.58, -0.82],
    seatOffset: [-0.4, 0.18, -0.08],
    maxHealth: 1550,
  },
  swat_van: {
    id: 'swat_van',
    name: 'Armored SWAT Van',
    domain: 'ground',
    mass: 6400,
    halfExtents: [1.22, 1.04, 3.12],
    maxSpeedKmh: 162,
    engineForce: 96000,
    brakeForce: 125000,
    maxSteer: 0.52,
    lateralGrip: 12.0,
    driftGrip: 3.8,
    nitroForce: 68000,
    suspensionRest: 0.64,
    suspensionStiffness: 205000,
    suspensionDamping: 22500,
    wheelRadius: 0.52,
    hasSiren: true,
    camDist: 9.8,
    camHeight: 4.0,
    hoodOffset: [0, 0.78, -1.68],
    seatOffset: [-0.56, 0.32, -0.92],
    maxHealth: 3400,
  },
  fire_truck: {
    id: 'fire_truck',
    name: 'SFFD Ladder Fire Truck',
    domain: 'ground',
    mass: 13200,
    halfExtents: [1.26, 1.24, 4.72],
    maxSpeedKmh: 134,
    engineForce: 175000,
    brakeForce: 230000,
    maxSteer: 0.48,
    lateralGrip: 11.2,
    driftGrip: 4.2,
    nitroForce: 115000,
    suspensionRest: 0.64,
    suspensionStiffness: 395000,
    suspensionDamping: 45000,
    wheelRadius: 0.52,
    hasSiren: true,
    camDist: 13.4,
    camHeight: 5.1,
    hoodOffset: [0, 0.85, -4.05],
    seatOffset: [-0.68, 0.36, -3.55],
    maxHealth: 3600,
  },
  ambulance: {
    id: 'ambulance',
    name: 'EMS Paramedic Ambulance',
    domain: 'ground',
    mass: 4200,
    halfExtents: [1.18, 1.12, 3.16],
    maxSpeedKmh: 178,
    engineForce: 64000,
    brakeForce: 82000,
    maxSteer: 0.54,
    lateralGrip: 11.6,
    driftGrip: 3.6,
    nitroForce: 48000,
    suspensionRest: 0.58,
    suspensionStiffness: 145000,
    suspensionDamping: 15500,
    wheelRadius: 0.42,
    hasSiren: true,
    camDist: 9.8,
    camHeight: 4.1,
    hoodOffset: [0, 0.64, -1.62],
    seatOffset: [-0.52, 0.2, -0.95],
    maxHealth: 2200,
  },
  superbike: {
    id: 'superbike',
    name: '1000cc Track Superbike',
    domain: 'ground',
    mass: 240,
    halfExtents: [0.34, 0.44, 1.08],
    maxSpeedKmh: 295,
    engineForce: 6600,
    brakeForce: 7800,
    maxSteer: 0.5,
    lateralGrip: 14.5,
    driftGrip: 4.8,
    nitroForce: 6000,
    suspensionRest: 0.38,
    suspensionStiffness: 21500,
    suspensionDamping: 2100,
    wheelRadius: 0.315,
    isMotorcycle: true,
    camDist: 4.5,
    camHeight: 1.85,
    hoodOffset: [0, 0.56, -0.46],
    seatOffset: [0, 0.28, 0.22],
    maxHealth: 600,
  },

  // -------------------------------------------------------------------------
  // AIRCRAFT (8)
  // -------------------------------------------------------------------------
  stealth_fighter: {
    id: 'stealth_fighter',
    name: 'Stealth Fighter',
    domain: 'aircraft',
    mass: 14500,
    halfExtents: [5.6, 1.35, 6.8],
    maxSpeedKmh: 680,
    engineForce: 290000,
    brakeForce: 140000,
    maxSteer: 0.42,
    lateralGrip: 7.5,
    driftGrip: 5.0,
    nitroForce: 260000,
    suspensionRest: 0.55,
    suspensionStiffness: 240000,
    suspensionDamping: 32000,
    wheelRadius: 0.38,
    isSupersonic: true,
    hasWeapons: true,
    camDist: 20.0,
    camHeight: 5.2,
    hoodOffset: [0, 1.15, -2.6],
    seatOffset: [0, 0.9, -1.8],
    maxHealth: 2400,
  },
  vtol_jumpjet: {
    id: 'vtol_jumpjet',
    name: 'VTOL Jump Jet',
    domain: 'aircraft',
    mass: 12800,
    halfExtents: [4.6, 1.25, 6.1],
    maxSpeedKmh: 580,
    engineForce: 270000,
    brakeForce: 130000,
    maxSteer: 0.44,
    lateralGrip: 7.5,
    driftGrip: 5.0,
    nitroForce: 220000,
    suspensionRest: 0.52,
    suspensionStiffness: 220000,
    suspensionDamping: 29000,
    wheelRadius: 0.35,
    isVtol: true,
    isSupersonic: true,
    hasWeapons: true,
    camDist: 18.0,
    camHeight: 4.8,
    hoodOffset: [0, 1.1, -2.35],
    seatOffset: [0, 0.85, -1.6],
    maxHealth: 2200,
  },
  carrier_fighter: {
    id: 'carrier_fighter',
    name: 'Carrier Strike Fighter',
    domain: 'aircraft',
    mass: 14000,
    halfExtents: [5.6, 1.35, 6.8],
    maxSpeedKmh: 640,
    engineForce: 275000,
    brakeForce: 150000,
    maxSteer: 0.44,
    lateralGrip: 7.8,
    driftGrip: 5.0,
    nitroForce: 235000,
    suspensionRest: 0.58,
    suspensionStiffness: 245000,
    suspensionDamping: 33000,
    wheelRadius: 0.38,
    isSupersonic: true,
    hasWeapons: true,
    camDist: 19.5,
    camHeight: 5.1,
    hoodOffset: [0, 1.18, -3.05],
    seatOffset: [0, 0.92, -2.2],
    maxHealth: 2400,
  },
  airliner: {
    id: 'airliner',
    name: 'Commercial Airliner',
    domain: 'aircraft',
    mass: 45000,
    halfExtents: [11.5, 2.8, 15.5],
    maxSpeedKmh: 460,
    engineForce: 680000,
    brakeForce: 420000,
    maxSteer: 0.36,
    lateralGrip: 8.5,
    driftGrip: 6.0,
    nitroForce: 280000,
    suspensionRest: 0.85,
    suspensionStiffness: 620000,
    suspensionDamping: 88000,
    wheelRadius: 0.56,
    camDist: 42.0,
    camHeight: 11.5,
    hoodOffset: [0, 1.55, -13.6],
    seatOffset: [0, 1.3, -12.6],
    maxHealth: 4500,
  },
  business_jet: {
    id: 'business_jet',
    name: 'Luxury Business Jet',
    domain: 'aircraft',
    mass: 11500,
    halfExtents: [6.5, 1.65, 9.0],
    maxSpeedKmh: 495,
    engineForce: 215000,
    brakeForce: 120000,
    maxSteer: 0.4,
    lateralGrip: 8.0,
    driftGrip: 5.5,
    nitroForce: 120000,
    suspensionRest: 0.52,
    suspensionStiffness: 195000,
    suspensionDamping: 26000,
    wheelRadius: 0.32,
    camDist: 24.0,
    camHeight: 6.2,
    hoodOffset: [0, 0.85, -6.5],
    seatOffset: [0, 0.65, -5.6],
    maxHealth: 1900,
  },
  stunt_plane: {
    id: 'stunt_plane',
    name: 'Aerobatic Stunt Plane',
    domain: 'aircraft',
    mass: 1250,
    halfExtents: [3.6, 0.95, 3.2],
    maxSpeedKmh: 295,
    engineForce: 30000,
    brakeForce: 18000,
    maxSteer: 0.52,
    lateralGrip: 7.2,
    driftGrip: 4.5,
    nitroForce: 17000,
    suspensionRest: 0.4,
    suspensionStiffness: 28000,
    suspensionDamping: 3800,
    wheelRadius: 0.2,
    camDist: 11.2,
    camHeight: 3.1,
    hoodOffset: [0, 0.88, -0.65],
    seatOffset: [0, 0.65, -0.25],
    maxHealth: 1100,
  },
  cargo_turboprop: {
    id: 'cargo_turboprop',
    name: 'Cargo Turboprop',
    domain: 'aircraft',
    mass: 28000,
    halfExtents: [11.0, 2.35, 11.4],
    maxSpeedKmh: 365,
    engineForce: 450000,
    brakeForce: 290000,
    maxSteer: 0.38,
    lateralGrip: 8.5,
    driftGrip: 6.0,
    nitroForce: 180000,
    suspensionRest: 0.72,
    suspensionStiffness: 420000,
    suspensionDamping: 58000,
    wheelRadius: 0.5,
    camDist: 34.0,
    camHeight: 9.2,
    hoodOffset: [0, 1.25, -10.0],
    seatOffset: [0, 0.95, -9.0],
    maxHealth: 4200,
  },
  attack_heli: {
    id: 'attack_heli',
    name: 'Attack Helicopter',
    domain: 'aircraft',
    mass: 5200,
    halfExtents: [2.6, 1.55, 6.8],
    maxSpeedKmh: 285,
    engineForce: 195000,
    brakeForce: 90000,
    maxSteer: 0.5,
    lateralGrip: 6.0,
    driftGrip: 4.0,
    nitroForce: 80000,
    suspensionRest: 0.45,
    suspensionStiffness: 120000,
    suspensionDamping: 18000,
    wheelRadius: 0.25,
    isHelicopter: true,
    hasWeapons: true,
    camDist: 16.5,
    camHeight: 5.0,
    hoodOffset: [0, 0.85, -4.6],
    seatOffset: [0, 0.65, -3.2],
    maxHealth: 2600,
  },

  // -------------------------------------------------------------------------
  // MILITARY (2)
  // -------------------------------------------------------------------------
  main_battle_tank: {
    id: 'main_battle_tank',
    name: 'Main Battle Tank',
    domain: 'military',
    mass: 48000,
    halfExtents: [1.88, 1.05, 3.65],
    maxSpeedKmh: 68,
    engineForce: 760000,
    brakeForce: 860000,
    maxSteer: 0.68,
    lateralGrip: 18.0,
    driftGrip: 12.0,
    nitroForce: 280000,
    suspensionRest: 0.52,
    suspensionStiffness: 1020000,
    suspensionDamping: 125000,
    wheelRadius: 0.36,
    isTank: true,
    hasWeapons: true,
    camDist: 12.2,
    camHeight: 4.4,
    hoodOffset: [0, 1.45, -1.65],
    seatOffset: [0, 0.95, -0.35],
    maxHealth: 6500,
  },
  military_humvee: {
    id: 'military_humvee',
    name: 'Armored Military Humvee',
    domain: 'military',
    mass: 3600,
    halfExtents: [1.18, 0.72, 2.52],
    maxSpeedKmh: 158,
    engineForce: 72000,
    brakeForce: 78000,
    maxSteer: 0.56,
    lateralGrip: 12.4,
    driftGrip: 3.6,
    nitroForce: 48000,
    suspensionRest: 0.62,
    suspensionStiffness: 118000,
    suspensionDamping: 13000,
    wheelRadius: 0.52,
    isHumvee: true,
    hasWeapons: true,
    camDist: 8.0,
    camHeight: 3.25,
    hoodOffset: [0, 0.86, -0.82],
    seatOffset: [-0.54, 0.38, -0.05],
    maxHealth: 2900,
  },

  // -------------------------------------------------------------------------
  // BOATS (2)
  // -------------------------------------------------------------------------
  powerboat: {
    id: 'powerboat',
    name: 'Racing Powerboat',
    domain: 'boat',
    mass: 2200,
    halfExtents: [1.22, 0.65, 4.4],
    maxSpeedKmh: 142,
    engineForce: 46000,
    brakeForce: 28000,
    maxSteer: 0.62,
    lateralGrip: 6.5,
    driftGrip: 3.2,
    nitroForce: 32000,
    suspensionRest: 0,
    suspensionStiffness: 0,
    suspensionDamping: 0,
    wheelRadius: 0,
    camDist: 10.6,
    camHeight: 3.6,
    hoodOffset: [0, 0.92, -0.85],
    seatOffset: [0.46, 0.55, 0.55],
    maxHealth: 1450,
  },
  luxury_yacht: {
    id: 'luxury_yacht',
    name: 'Luxury Motor Yacht',
    domain: 'boat',
    mass: 22000,
    halfExtents: [2.72, 1.85, 10.6],
    maxSpeedKmh: 76,
    engineForce: 255000,
    brakeForce: 170000,
    maxSteer: 0.45,
    lateralGrip: 5.5,
    driftGrip: 3.8,
    nitroForce: 125000,
    suspensionRest: 0,
    suspensionStiffness: 0,
    suspensionDamping: 0,
    wheelRadius: 0,
    camDist: 28.0,
    camHeight: 9.8,
    hoodOffset: [0, 4.15, -1.65],
    seatOffset: [0.35, 3.6, -0.25],
    maxHealth: 4000,
  },
};

export function getVehicleDomain(id: RosterVehicleId): VehicleDomain {
  return VEHICLE_SPECS[id].domain;
}

export function getParticleScaleForPreset(preset: GraphicsPreset): number {
  switch (preset) {
    case 'low':
      return 0.35;
    case 'medium':
      return 0.65;
    case 'high':
      return 0.9;
    case 'ultra':
      return 1.0;
  }
}

export function getMaxPhysicsSubStepsForPreset(preset: GraphicsPreset): number {
  switch (preset) {
    case 'low':
      return 2;
    case 'medium':
      return 3;
    case 'high':
    case 'ultra':
      return 4;
  }
}

export function createEmptyVehicleInput(): VehicleControlInput {
  return {
    throttle: 0,
    steer: 0,
    pitch: 0,
    roll: 0,
    handbrake: false,
    boost: false,
    firePrimary: false,
    fireSecondary: false,
    aimDeltaX: 0,
    aimDeltaY: 0,
    toggleSirenOrVtol: false,
    toggleGear: false,
  };
}
