import './style.css';
import * as THREE from 'three';
import { ALL_CHARACTER_ARCHETYPES, ALL_VEHICLE_IDS, AssetLoader } from './assets/assetLoader';
import { sharedAssetCache } from './assets/materialCache';
import type { CharacterArchetype, LoadedCharacterAsset, RosterVehicleId } from './assets/types';
import { setVehicleDetailTier } from './assets/vehicleGeometry';
import { CAMERA_PRESETS, FlyCamera } from './camera/flyCamera';
import { SoundEngine } from './core/audio';
import { COLLISION_GROUPS, GRAPHICS_PRESETS, makeCollisionGroups, WEAPONS, WORLD } from './core/config';
import { InputManager } from './core/input';
import { PhysicsWorld, RAPIER } from './core/physics';
import { TextureLibrary } from './core/textures';
import type {
  EnvironmentState,
  GodModeState,
  GraphicsPreset,
  GraphicsSettings,
  WeaponId,
  WeatherType,
} from './core/types';
import { PostProcessPipeline } from './graphics/postprocessing';
import { SkyAtmosphere } from './graphics/sky';
import { VfxSystem } from './graphics/vfx';
import { WeatherSystem } from './graphics/weather';
import { PlayerController } from './player/playerController';
import { Phase1Hud } from './ui/phase1Hud';
import { WeaponWheel } from './ui/weaponWheel';
import { WeaponSystem, type WeaponHudState } from './weapons/weaponSystem';
import { VehicleManager } from './vehicles/vehicleManager';
import {
  VEHICLE_SPECS,
  createEmptyVehicleInput,
  getMaxPhysicsSubStepsForPreset,
  type VehicleControlInput,
  type VehicleInstance,
} from './vehicles/vehicleTypes';
import { CityBuilder } from './world/cityBuilder';
import { getDistrictAt, getTerrainHeight, TrafficLightController } from './world/cityLayout';
import { CountrysideBuilder } from './world/countrysideBuilder';
import { DestructibleManager, type DestructibleKind, type DestructibleProp } from './world/destructibles';
import { GoldenGateBridge } from './world/goldenGateBridge';
import { HubsBuilder } from './world/hubsBuilder';
import { OceanSystem } from './world/oceanBuoyancy';
import { RailwaySystem } from './world/railwaySystem';
import { TreeLibrary } from './world/treeLibrary';
import { WalkInStoreBuilder } from './world/walkInStores';

// Capture runtime console errors & unhandled rejections for automated QA verification
const runtimeErrors: string[] = [];
const origError = console.error.bind(console);
console.error = (...args: unknown[]) => {
  runtimeErrors.push(args.map((a) => String(a)).join(' '));
  origError(...args);
};
window.addEventListener('error', (e) => {
  runtimeErrors.push(`window.error: ${e.message}`);
});
window.addEventListener('unhandledrejection', (e) => {
  runtimeErrors.push(`unhandledrejection: ${String(e.reason)}`);
});

function setLoading(pct: number, msg: string): void {
  const bar = document.getElementById('loading-bar');
  const status = document.getElementById('loading-status');
  if (bar) bar.style.width = `${pct}%`;
  if (status) status.textContent = msg;
}

const PROP_LABELS: Record<DestructibleKind, string> = {
  hydrant: 'LMB · Break Fire Hydrant',
  glass: 'LMB · Shatter Glass Panel',
  lamp: 'LMB · Topple Streetlamp',
  trafficLight: 'LMB · Topple Traffic Light',
  barrel: 'LMB · Detonate Fuel Barrel',
  crate: 'LMB · Smash Wooden Crate',
  gate: 'LMB · Smash Security Gate',
};

async function bootstrap(): Promise<void> {
  const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
  setLoading(20, 'Creating WebGL2 renderer (ACES Filmic · PCFSoftShadowMap)…');

  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: false, // EffectComposer handles post-processing pipeline
    powerPreference: 'high-performance',
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.02;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.info.autoReset = false;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(62, window.innerWidth / window.innerHeight, 0.3, 12000);
  const flyCam = new FlyCamera(camera);

  const env: EnvironmentState = {
    timeOfDay: 15.6, // crisp golden late-afternoon daylight
    freezeTime: false,
    timeScale: 0.65, // smooth subtle day/night progression
    weather: 'clear',
    autoWeather: true,
    rainIntensity: 0.0,
    wetness: 0.0,
    cloudCover: 0.22,
  };

  // Phase 3 God Mode enabled by default on spawn for instant sandbox chaos
  const godMode: GodModeState = {
    enabled: true,
    infiniteHealth: true,
    infiniteStamina: true,
    infiniteAmmo: true,
    superJump: true,
    vehicleInvulnerability: true,
    wantedEnabled: false,
  };

  // Safe cross-device Medium default; user can switch to Low, High, or Ultra (M4 Max) in [F1]
  const gfx: GraphicsSettings = { ...GRAPHICS_PRESETS.medium };
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, gfx.pixelRatioCap));

  setLoading(42, 'Initializing Rapier3D physics engine…');
  const physics = new PhysicsWorld();
  await physics.init();

  setLoading(58, 'Synthesizing procedural PBR textures & atmosphere…');
  const textures = new TextureLibrary(renderer.capabilities.getMaxAnisotropy(), gfx.anisotropy);
  const audio = new SoundEngine();
  const input = new InputManager(canvas);
  input.onFirstGesture(() => audio.unlock());

  const sky = new SkyAtmosphere(renderer, scene);
  const weather = new WeatherSystem(scene, textures);
  const vfx = new VfxSystem(scene, textures);
  const destructibles = new DestructibleManager(scene, physics, vfx, audio, textures);
  const signals = new TrafficLightController();

  let shakeIntensity = 0;
  let vehicleManagerRef: VehicleManager | null = null;
  const triggerExplosion = (center: THREE.Vector3, radius: number, force: number) => {
    const dist = camera.position.distanceTo(center);
    audio.playExplosion(dist);
    shakeIntensity = Math.max(shakeIntensity, Math.max(0, 1 - dist / 65) * 0.9);
    physics.applyRadialExplosion(center, radius, force);
    destructibles.explodeRadius(center, radius, force);
    vehicleManagerRef?.applyExplosionDamage(center, radius, force);
  };
  destructibles.setExplosionCallback(triggerExplosion);

  setLoading(72, 'Constructing 2× San Solis peninsula, hills, walk-in stores & banks…');
  const ocean = new OceanSystem(scene, physics, textures);
  ocean.setQuality(
    gfx.preset === 'low' ? 0.25 : gfx.preset === 'medium' ? 0.65 : gfx.preset === 'high' ? 0.9 : 1.0
  );
  // Strict Wave 2 build order: walk-in stores reserve occupiedRects before CityBuilder places blocks
  const walkInStores = new WalkInStoreBuilder(scene, physics, textures, destructibles);
  const city = new CityBuilder(scene, physics, textures, weather, destructibles, walkInStores.occupiedRects);
  city.build();

  setLoading(77, 'Growing 22-species organic foliage & Marin Wine Country…');
  const treeLibrary = new TreeLibrary(scene, physics, textures);
  const countryside = new CountrysideBuilder(scene, physics, textures, treeLibrary);
  const bankExclusionCenters: readonly [number, number][] = [
    [188, -64],
    [318, 62],
  ];
  treeLibrary.populateWorld((x, z, r) => {
    for (let i = 0; i < walkInStores.occupiedRects.length; i++) {
      const rect = walkInStores.occupiedRects[i];
      if (x + r >= rect.minX && x - r <= rect.maxX && z + r >= rect.minZ && z - r <= rect.maxZ) {
        return true;
      }
    }
    for (let i = 0; i < countryside.occupiedFootprints.length; i++) {
      const fp = countryside.occupiedFootprints[i];
      const dx = x - fp.x;
      const dz = z - fp.z;
      const minR = fp.r + r;
      if (dx * dx + dz * dz < minR * minR) return true;
    }
    for (let i = 0; i < bankExclusionCenters.length; i++) {
      const [bx, bz] = bankExclusionCenters[i];
      const dx = x - bx;
      const dz = z - bz;
      const minR = 48 + r;
      if (dx * dx + dz * dz < minR * minR) return true;
    }
    return false;
  });
  treeLibrary.finalize();

  setLoading(80, 'Spanning Golden Gate Bridge across the Strait…');
  const bridge = new GoldenGateBridge(scene, physics, textures, weather);
  bridge.build();

  setLoading(86, 'Building SFO Airport, Container Port, Fort Solis Air Base & Railway…');
  const hubs = new HubsBuilder(scene, physics, textures, weather, destructibles);
  hubs.build();
  const railway = new RailwaySystem(scene, physics, textures, audio);
  railway.build();

  // Apply initial graphics preset across all Wave 2 builders
  city.setGraphicsPreset(gfx.preset);
  walkInStores.setGraphicsPreset(gfx.preset);
  treeLibrary.setGraphicsPreset(gfx.preset);
  countryside.setGraphicsPreset(gfx.preset);
  hubs.setGraphicsPreset(gfx.preset);

  let ridingTrain = false;
  let trainCarIndex = 0;
  let trainView: 'roof' | 'interior' = 'roof';
  let flyCamMode = false;

  // Player physics lock while riding the looping train (mirrors VehicleManager seated lock)
  let trainPlayerBody: RAPIER.RigidBody | null = null;
  let trainPlayerCollider: RAPIER.Collider | null = null;
  let savedTrainPlayerGroups: number | null = null;

  const lockTrainPlayerPhysics = () => {
    if (trainPlayerBody) return;
    for (const [handle, tag] of physics.bodyTags) {
      if (tag.kind === 'player' && (tag.object === player || tag.id === 'player')) {
        const body = physics.world.getRigidBody(handle);
        if (!body) break;
        trainPlayerBody = body;
        body.setGravityScale(0, false);
        body.setLinvel({ x: 0, y: 0, z: 0 }, false);
        body.setAngvel({ x: 0, y: 0, z: 0 }, false);
        if (body.numColliders() > 0) {
          const col = body.collider(0);
          if (col) {
            trainPlayerCollider = col;
            savedTrainPlayerGroups = col.collisionGroups();
            col.setCollisionGroups(0);
            col.setSensor(true);
            col.setEnabled(false);
          }
        }
        break;
      }
    }
  };

  const unlockTrainPlayerPhysics = () => {
    if (trainPlayerCollider) {
      if (physics.world.getCollider(trainPlayerCollider.handle)) {
        if (savedTrainPlayerGroups !== null) {
          trainPlayerCollider.setCollisionGroups(savedTrainPlayerGroups);
        }
        trainPlayerCollider.setSensor(false);
        trainPlayerCollider.setEnabled(true);
      }
      trainPlayerCollider = null;
      savedTrainPlayerGroups = null;
    }
    if (trainPlayerBody) {
      if (physics.world.getRigidBody(trainPlayerBody.handle)) {
        trainPlayerBody.setGravityScale(1, true);
      }
      trainPlayerBody = null;
    }
  };

  setLoading(89, 'Loading Phase 2 AssetLoader, Player & 8-Weapon Arsenal…');
  const assetLoader = new AssetLoader(sharedAssetCache, '/draco/');
  await assetLoader.init();

  // Spawn third-person PlayerController on clean 2× Market St curb facing showcase vehicles, Banks & Chinatown
  const player = new PlayerController(scene, physics, assetLoader);
  await player.init(new THREE.Vector3(60, 1.5, 12.2));
  player.yaw = -0.25;

  // Deploy articulated Phase 2 human characters inside both enterable banks
  const bankHumans: {
    asset: LoadedCharacterAsset;
    role: 'teller' | 'guard' | 'manager' | 'customer';
    basePos: THREE.Vector3;
    phase: number;
  }[] = [];
  await Promise.all(
    city.bankDeployPoints.map(async (pt, idx) => {
      const archetype: CharacterArchetype =
        pt.role === 'guard'
          ? 'police_officer'
          : pt.role === 'customer'
            ? 'civilian_casual'
            : 'business_suit';
      const asset = await assetLoader.loadCharacter(archetype, idx % 4);
      asset.root.position.set(pt.position[0], pt.position[1], pt.position[2]);
      asset.root.rotation.y = pt.rotY;
      scene.add(asset.root);
      bankHumans.push({
        asset,
        role: pt.role,
        basePos: new THREE.Vector3(pt.position[0], pt.position[1], pt.position[2]),
        phase: idx * 1.17,
      });
    })
  ).catch((err) => {
    console.error('Failed to deploy bank characters:', err);
  });

  // Instantiate 8-weapon WeaponSystem and attach held weapon rig to player hand mount
  const weaponSystem = new WeaponSystem(scene, physics, vfx, audio, destructibles, triggerExplosion);
  weaponSystem.attachToMount(player.weaponMount);

  // Set vehicle procedural geometry tier before initial vehicle spawns
  setVehicleDetailTier(gfx.preset === 'low' ? 'base' : gfx.preset === 'medium' ? 'balanced' : 'high');

  // Instantiate Phase 4 VehicleManager (all 32 vehicles, physics domains, cameras & showcase)
  const addCameraShake = (amount: number) => {
    if (Number.isFinite(amount) && amount > 0) {
      shakeIntensity = Math.max(shakeIntensity, Math.min(2.0, amount));
    }
  };
  const vehicleManager = new VehicleManager(
    scene,
    physics,
    assetLoader,
    vfx,
    audio,
    ocean,
    destructibles,
    godMode,
    triggerExplosion,
    addCameraShake
  );
  vehicleManagerRef = vehicleManager;
  weaponSystem.setVehicleHitHandler((veh, pt, n, dmg, dir, imp, origin) =>
    vehicleManager.handleBulletHit(veh, pt, n, dmg, dir, imp, origin)
  );
  vehicleManager.setGraphicsPreset(gfx.preset);

  setLoading(92, 'Spawning showcase vehicles across San Solis…');
  await vehicleManager.spawnParkedShowcase().catch((err) => {
    console.error('Failed to spawn parked showcase vehicles:', err);
  });

  setLoading(95, 'Compiling SSAO, volumetric fog & bloom pipeline…');
  const post = new PostProcessPipeline(renderer, scene, camera, gfx);

  // Initial atmosphere & PMREM environment bake
  sky.update(0, env, camera.position, true);
  post.update(env, sky);

  // Per-frame latched vehicle edge inputs & accumulated mouse aim across 0-substep frames
  const vehicleInput: VehicleControlInput = createEmptyVehicleInput();
  let pendingToggleSirenOrVtol = false;
  let pendingToggleGear = false;
  let pendingAimDX = 0;
  let pendingAimDY = 0;
  const clearPendingVehicleInputs = () => {
    pendingToggleSirenOrVtol = false;
    pendingToggleGear = false;
    pendingAimDX = 0;
    pendingAimDY = 0;
    vehicleInput.throttle = 0;
    vehicleInput.steer = 0;
    vehicleInput.pitch = 0;
    vehicleInput.roll = 0;
    vehicleInput.handbrake = false;
    vehicleInput.boost = false;
    vehicleInput.firePrimary = false;
    vehicleInput.fireSecondary = false;
    vehicleInput.toggleSirenOrVtol = false;
    vehicleInput.toggleGear = false;
    vehicleInput.aimDeltaX = 0;
    vehicleInput.aimDeltaY = 0;
  };

  const worldOnlyMask = makeCollisionGroups(0xffff, COLLISION_GROUPS.WORLD);
  const exitBlockMask = makeCollisionGroups(
    0xffff,
    COLLISION_GROUPS.WORLD | COLLISION_GROUPS.VEHICLE | COLLISION_GROUPS.DESTRUCTIBLE
  );
  const tmpDown = new THREE.Vector3(0, -1, 0);
  const tmpTrainRight = new THREE.Vector3();
  const tmpTrainFwd = new THREE.Vector3();

  const exitTrain = (silent = false) => {
    if (!ridingTrain) return;
    ridingTrain = false;
    const car = railway.cars[Math.min(railway.cars.length - 1, Math.max(0, trainCarIndex))];
    unlockTrainPlayerPhysics();
    if (car) {
      tmpTrainFwd.set(0, 0, -1).applyQuaternion(car.currentQuat);
      tmpTrainFwd.y = 0;
      if (tmpTrainFwd.lengthSq() < 0.0001) tmpTrainFwd.set(0, 0, -1);
      tmpTrainFwd.normalize();
      tmpTrainRight.set(1, 0, 0).applyQuaternion(car.currentQuat);
      tmpTrainRight.y = 0;
      if (tmpTrainRight.lengthSq() < 0.0001) tmpTrainRight.set(1, 0, 0);
      tmpTrainRight.normalize();

      const sideDist = car.width * 0.5 + 1.5;
      let exitPos: THREE.Vector3 | null = null;
      for (const side of [1, -1]) {
        const dir = tmpTrainRight.clone().multiplyScalar(side);
        const start = car.currentPos.clone().add(new THREE.Vector3(0, 0.3, 0));
        const blocked = physics.castRay(start, dir, sideDist + 0.4, car.body, exitBlockMask, true);
        if (blocked) continue;
        const cx = car.currentPos.x + dir.x * sideDist;
        const cz = car.currentPos.z + dir.z * sideDist;
        const downHit = physics.castRay(
          new THREE.Vector3(cx, car.currentPos.y + 2.0, cz),
          tmpDown,
          14,
          car.body,
          exitBlockMask,
          true
        );
        const waterY = ocean.sampleWaveHeight(cx, cz);
        const cy = downHit
          ? Math.max(downHit.point.y + 1.05, waterY + 0.4)
          : Math.max(car.currentPos.y - 0.2, waterY + 0.4);
        exitPos = new THREE.Vector3(cx, cy, cz);
        break;
      }
      if (!exitPos) {
        const waterY = ocean.sampleWaveHeight(car.currentPos.x, car.currentPos.z);
        exitPos = new THREE.Vector3(
          car.currentPos.x,
          Math.max(car.currentPos.y + car.roofYOffset + 1.6, waterY + 1.0),
          car.currentPos.z
        );
      }
      player.teleport(exitPos.x, exitPos.y, exitPos.z);
      player.yaw = Math.atan2(-tmpTrainFwd.x, -tmpTrainFwd.z);
    }
    if (!flyCamMode && !vehicleManager.activeVehicle) {
      player.setVisible(true);
    }
    if (!silent) hud.showToast('Exited train');
  };

  const boardTrain = (carIdx = 0, view: 'roof' | 'interior' = 'roof') => {
    if (railway.cars.length === 0) return;
    if (vehicleManager.activeVehicle) {
      vehicleManager.exitVehicle(player);
      clearPendingVehicleInputs();
    }
    if (weaponWheel.isOpen) weaponWheel.close();
    flyCam.orbitDemo = false;
    if (flyCamMode) {
      flyCamMode = false;
      hud.syncFlyCamToggle(false);
    }
    trainCarIndex = Math.min(railway.cars.length - 1, Math.max(0, carIdx));
    trainView = view;
    ridingTrain = true;
    player.setVisible(false);
    const car = railway.cars[trainCarIndex];
    player.teleport(car.currentPos.x, car.currentPos.y + car.roofYOffset + 1.2, car.currentPos.z);
    lockTrainPlayerPhysics();
    audio.playUiTick(560);
    hud.showToast(
      `Riding train (${view === 'interior' ? 'Interior' : 'Roof'}) · Press V for view · E/T to exit`
    );
  };

  const syncPlayerToTrain = () => {
    const car = railway.cars[Math.min(railway.cars.length - 1, Math.max(0, trainCarIndex))];
    if (!car) return;
    const tx = car.currentPos.x;
    const ty = car.currentPos.y + car.roofYOffset + 1.2;
    const tz = car.currentPos.z;
    if (trainPlayerBody) {
      trainPlayerBody.setTranslation({ x: tx, y: ty, z: tz }, false);
      trainPlayerBody.setLinvel({ x: 0, y: 0, z: 0 }, false);
      trainPlayerBody.setAngvel({ x: 0, y: 0, z: 0 }, false);
    } else {
      player.teleport(tx, ty, tz);
    }
    player.root.position.set(tx, ty, tz);
  };

  const spawnVehicleInFront = async (id: RosterVehicleId): Promise<VehicleInstance> => {
    const spec = VEHICLE_SPECS[id];
    const origin = new THREE.Vector3();
    const fwd = new THREE.Vector3();
    let extraOffset = 0;

    if (vehicleManager.activeVehicle && !flyCamMode && !ridingTrain && hud.isStarted()) {
      const vt = vehicleManager.activeVehicle.body.translation();
      const vr = vehicleManager.activeVehicle.body.rotation();
      origin.set(vt.x, vt.y, vt.z);
      fwd.set(0, 0, -1).applyQuaternion(new THREE.Quaternion(vr.x, vr.y, vr.z, vr.w));
      fwd.y = 0;
      if (fwd.lengthSq() < 0.001) fwd.set(0, 0, -1);
      fwd.normalize();
      extraOffset = vehicleManager.activeVehicle.spec.halfExtents[2];
    } else if (flyCamMode || ridingTrain || !hud.isStarted()) {
      origin.copy(camera.position);
      flyCam.getForward(fwd);
      fwd.y = 0;
      if (fwd.lengthSq() < 0.001) fwd.set(0, 0, -1);
      fwd.normalize();
    } else {
      player.getPosition(origin);
      player.getForward(fwd);
    }

    // Place ~9–18m ahead based on vehicle length so huge aircraft like airliner clear the player
    const spawnDist = THREE.MathUtils.clamp(spec.halfExtents[2] + 5.5, 9.0, 18.0) + extraOffset;
    const sx = origin.x + fwd.x * spawnDist;
    const sz = origin.z + fwd.z * spawnDist;

    let sy: number;
    if (id === 'powerboat' || id === 'luxury_yacht') {
      const approxY = getTerrainHeight(sx, sz);
      const hit = physics.castRay(
        new THREE.Vector3(sx, Math.max(origin.y, approxY) + 48, sz),
        tmpDown,
        140,
        undefined,
        worldOnlyMask,
        true
      );
      const terrainY = hit ? hit.point.y : approxY;
      sy = Math.max(
        ocean.waterLevel + (id === 'luxury_yacht' ? 1.05 : 0.6),
        terrainY + spec.halfExtents[1] + 0.25
      );
    } else {
      const groundedY = vehicleManager.getGroundedSpawnY(id, sx, sz);
      const waterFloorY = ocean.waterLevel + spec.halfExtents[1] + 0.4;
      sy = Math.max(groundedY, waterFloorY) + 0.25;
    }

    // Orient perpendicular to view so the full vehicle silhouette is immediately visible
    const spawnYaw = Math.atan2(fwd.x, fwd.z) + Math.PI * 0.5;
    const inst = await vehicleManager.spawnVehicle(id, new THREE.Vector3(sx, sy, sz), spawnYaw);
    hud.showToast(`Spawned ${spec.name} · Press E to enter`);
    audio.playUiTick(640);
    return inst;
  };

  const applyGraphicsAll = (patch: Partial<GraphicsSettings>) => {
    Object.assign(gfx, patch);
    sky.setShadowMapSize(gfx.shadowMapSize);
    textures.setAnisotropy(gfx.anisotropy);
    city.setPropDrawDistance(gfx.propDrawDist);
    city.setGraphicsPreset(gfx.preset);
    walkInStores.setGraphicsPreset(gfx.preset);
    treeLibrary.setGraphicsPreset(gfx.preset);
    countryside.setGraphicsPreset(gfx.preset);
    hubs.setGraphicsPreset(gfx.preset);
    ocean.setQuality(
      gfx.preset === 'low' ? 0.25 : gfx.preset === 'medium' ? 0.65 : gfx.preset === 'high' ? 0.9 : 1.0
    );
    setVehicleDetailTier(gfx.preset === 'low' ? 'base' : gfx.preset === 'medium' ? 'balanced' : 'high');
    vehicleManager.setGraphicsPreset(gfx.preset);
    post.applySettings(gfx);
    hud.syncGraphicsControls(gfx);
  };

  const applyGraphicsPreset = (preset: GraphicsPreset) => {
    applyGraphicsAll({ ...GRAPHICS_PRESETS[preset] });
    const label = preset === 'ultra' ? 'ULTRA (M4 MAX · 4K Shadows · 16x AF)' : preset.toUpperCase();
    hud.showToast(`Graphics Preset: ${label}`);
  };

  const setFlyCamMode = (enabled: boolean, silent = false) => {
    if (flyCamMode === enabled) return;
    if (enabled && ridingTrain) exitTrain(true);
    flyCamMode = enabled;
    flyCam.orbitDemo = false;
    hud.syncFlyCamToggle(flyCamMode);
    if (flyCamMode) {
      const lookDir = new THREE.Vector3();
      camera.getWorldDirection(lookDir);
      flyCam.setLookAt(camera.position.clone(), camera.position.clone().addScaledVector(lookDir, 25));
      if (!silent) hud.showToast('Free-Roam Fly-Cam enabled · Toggle back in [F1]');
    } else {
      if (!vehicleManager.activeVehicle && !ridingTrain) {
        player.setVisible(true);
      }
      if (!silent) hud.showToast(vehicleManager.activeVehicle ? 'Returned to vehicle camera' : 'Third-Person Character Controller active');
    }
  };

  const hud = new Phase1Hud(
    {
      onStartExplore: () => {
        audio.unlock();
        flyCam.orbitDemo = false;
        flyCamMode = false;
        hud.syncFlyCamToggle(false);
        if (!vehicleManager.activeVehicle && !ridingTrain) {
          player.setVisible(true);
        }
        input.requestPointerLock();
        hud.showToast('Sandbox Active · Press E to enter nearby vehicles · Tab for Weapons · F1 for Spawner');
      },
      onSetTime: (h) => {
        env.timeOfDay = ((h % 24) + 24) % 24;
        sky.update(0, env, camera.position, true);
        post.update(env, sky);
      },
      onToggleFreezeTime: (freeze) => {
        env.freezeTime = freeze;
      },
      onSetWeather: (w) => {
        weather.applyPresetInstant(env, w);
        sky.update(0, env, camera.position, true);
        post.update(env, sky);
        hud.syncEnvControls(env);
        hud.showToast(`Weather: ${w === 'wet' ? 'Wet Roads (Post-Rain)' : w.toUpperCase()}`);
      },
      onToggleAutoWeather: (auto) => {
        env.autoWeather = auto;
      },
      onSetGraphicsPreset: (preset) => {
        applyGraphicsPreset(preset);
      },
      onUpdateGraphics: (patch) => {
        applyGraphicsAll(patch);
      },
      onFlyTo: (preset) => {
        if (ridingTrain) exitTrain(true);
        flyCam.orbitDemo = false;
        setFlyCamMode(true, true);
        flyCam.flyTo(preset, false);
        hud.showToast(`Flying to ${preset.label}`);
      },
      onToggleMute: () => {
        audio.unlock();
        audio.setMuted(!audio.muted);
        hud.setMuted(audio.muted);
      },
      onTriggerDemoSmash: () => {
        smashNearestShowcase();
      },
      onToggleRideTrain: () => {
        if (ridingTrain) exitTrain();
        else boardTrain(0, trainView);
      },
      onUpdateGodMode: (patch) => {
        Object.assign(godMode, patch);
        hud.syncGodModeControls(godMode);
        if (patch.enabled !== undefined) {
          hud.showToast(godMode.enabled ? 'GOD MODE ENABLED' : 'God Mode Disabled');
        }
      },
      onToggleFlyCam: (enabled) => {
        setFlyCamMode(enabled);
      },
      onSpawnVehicle: (id) => {
        void spawnVehicleInFront(id).catch((err) => {
          console.error(`Failed to spawn vehicle ${id}:`, err);
          hud.showToast(`Vehicle spawn error: ${id}`);
        });
      },
      onTriggerRagdoll: () => {
        if (vehicleManager.activeVehicle) {
          hud.showToast('Exit vehicle [E] before testing ragdoll');
          return;
        }
        if (ridingTrain) exitTrain(true);
        if (flyCamMode) setFlyCamMode(false, true);
        if (player.isRagdoll) {
          player.recoverRagdoll();
          hud.showToast('Recovered upright from ragdoll');
        } else {
          player.triggerRagdoll();
          hud.showToast('Ragdoll Physics Test · Press Space to recover');
        }
      },
    },
    env,
    gfx,
    godMode
  );

  // Radial Weapon Wheel (hold Tab to open, release to equip)
  const weaponWheel = new WeaponWheel((id: WeaponId) => {
    weaponSystem.selectWeapon(id);
    hud.showToast(`Weapon: ${WEAPONS[id].name}`);
  });

  // Aimed destructible prop label lookup (works in both third-person & fly-cam modes)
  const rayDir = new THREE.Vector3();
  const findAimedProp = (): { prop: DestructibleProp; point: THREE.Vector3 } | null => {
    camera.getWorldDirection(rayDir);
    const hit = physics.castRay(camera.position, rayDir, 110, undefined, undefined, true);
    if (!hit || hit.tag?.kind !== 'destructible') return null;
    const prop = hit.tag.object as DestructibleProp;
    if (!prop || prop.destroyed) return null;
    return { prop, point: hit.point };
  };

  const smashNearestShowcase = (): number => {
    const kinds: DestructibleKind[] = ['hydrant', 'glass', 'lamp', 'trafficLight', 'barrel', 'gate'];
    let smashed = 0;
    for (const k of kinds) {
      let best: DestructibleProp | null = null;
      let bestD2 = Infinity;
      for (const p of destructibles.props) {
        if (p.kind !== k || p.destroyed) continue;
        const d2 = p.mesh.position.distanceToSquared(camera.position);
        if (d2 < bestD2 && d2 < 95 * 95) {
          bestD2 = d2;
          best = p;
        }
      }
      if (best) {
        const dir = best.mesh.position.clone().sub(camera.position).normalize();
        destructibles.destroyProp(best, best.mesh.position.clone(), dir, 950);
        smashed++;
      }
    }
    hud.showToast(smashed > 0 ? `Smashed ${smashed} nearby destructible props!` : 'Move closer to street props to smash.');
    return smashed;
  };

  window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    post.resize(window.innerWidth, window.innerHeight);
  });

  // Expose Phase 2 AssetLoader hook
  (window as unknown as Record<string, unknown>).__PHASE2_ASSETS__ = {
    loader: assetLoader,
    cache: sharedAssetCache,
    vehicleIds: ALL_VEHICLE_IDS,
    characterArchetypes: ALL_CHARACTER_ARCHETYPES,
    getSummary: () => assetLoader.getRosterSummary(),
    loadVehicle: (id: (typeof ALL_VEHICLE_IDS)[number], paintHex?: number) => assetLoader.loadVehicle(id, paintHex),
    loadCharacter: (archetype: (typeof ALL_CHARACTER_ARCHETYPES)[number], variant = 0) =>
      assetLoader.loadCharacter(archetype, variant),
  };

  let stickyDetonateCooldown = 0;
  let lastWeaponState: WeaponHudState = {
    weapon: WEAPONS[weaponSystem.currentId],
    activeStickies: 0,
    crosshairSpread: 0,
    hitmarkerAlpha: 0,
    scoped: false,
    recoilKick: 0,
  };

  const enterVehicleSafe = (veh: VehicleInstance): void => {
    if (!vehicleManager.canEnterVehicle(veh)) {
      hud.showToast(`${veh.spec.name} is wrecked`);
      return;
    }
    const wasOccupied = veh.npcDriver !== null;
    if (ridingTrain) exitTrain(true);
    if (flyCamMode) setFlyCamMode(false, true);
    if (weaponWheel.isOpen) weaponWheel.close();
    // Ensure sniper scope releases FOV control cleanly before VehicleManager drives speed-FOV
    if (lastWeaponState.scoped || camera.fov < 50) {
      camera.fov = 62;
      camera.updateProjectionMatrix();
      weaponSystem.update(0.001, input, camera, camera.position, godMode, false, false);
    }
    clearPendingVehicleInputs();
    lastWeaponState = {
      ...lastWeaponState,
      scoped: false,
      hitmarkerAlpha: 0,
      recoilKick: 0,
    };
    vehicleManager.enterVehicle(veh, player);
    hud.showToast(wasOccupied ? `Carjacked ${veh.spec.name}` : `Entered ${veh.spec.name}`);
  };

  type InteractTarget =
    | { kind: 'vehicle'; vehicle: VehicleInstance; prompt: string }
    | { kind: 'train'; carIndex: number; prompt: string };

  const tmpInteractLocal = new THREE.Vector3();
  const tmpInteractInvQ = new THREE.Quaternion();
  const findNearestInteractable = (pos: THREE.Vector3): InteractTarget | null => {
    const veh = vehicleManager.findNearestVehicle(pos);
    const carIdx = railway.findNearestCar(pos);
    if (!veh && carIdx < 0) return null;
    if (veh && carIdx < 0) {
      return { kind: 'vehicle', vehicle: veh, prompt: vehicleManager.getInteractPrompt(veh) };
    }
    if (!veh && carIdx >= 0) {
      return { kind: 'train', carIndex: carIdx, prompt: 'Press E to Board Train' };
    }
    const vt = veh!.body.translation();
    const footprint = Math.max(veh!.spec.halfExtents[0], veh!.spec.halfExtents[2]);
    const vehEdgeDist = Math.max(0, Math.hypot(pos.x - vt.x, pos.y - vt.y, pos.z - vt.z) - footprint);
    const car = railway.cars[carIdx];
    tmpInteractInvQ.copy(car.currentQuat).invert();
    tmpInteractLocal.copy(pos).sub(car.currentPos).applyQuaternion(tmpInteractInvQ);
    const cdx = Math.max(0, Math.abs(tmpInteractLocal.x) - car.width * 0.5);
    const cdy = Math.max(0, Math.abs(tmpInteractLocal.y) - car.roofYOffset);
    const cdz = Math.max(0, Math.abs(tmpInteractLocal.z) - car.length * 0.5);
    const carEdgeDist = Math.hypot(cdx, cdy, cdz);
    if (carEdgeDist + 0.25 < vehEdgeDist) {
      return { kind: 'train', carIndex: carIdx, prompt: 'Press E to Board Train' };
    }
    return { kind: 'vehicle', vehicle: veh!, prompt: vehicleManager.getInteractPrompt(veh!) };
  };

  // Expose Phase 3 Sandbox hook for QA/testing
  (window as unknown as Record<string, unknown>).__PHASE3__ = {
    player,
    weaponSystem,
    weaponWheel,
    godMode,
    spawnVehicle: (id: RosterVehicleId) => spawnVehicleInFront(id),
    getSpawnedVehicles: () =>
      vehicleManager.vehicles.map((v) => ({ id: v.id, isBoat: v.spec.domain === 'boat' })),
    setFlyCam: (enabled: boolean) => setFlyCamMode(enabled),
    setGodMode: (patch: Partial<GodModeState>) => {
      Object.assign(godMode, patch);
      hud.syncGodModeControls(godMode);
    },
  };

  // Expose Phase 4 Vehicle System hook for QA/testing
  (window as unknown as Record<string, unknown>).__PHASE4__ = {
    manager: vehicleManager,
    spawnVehicle: (id: RosterVehicleId, pos?: [number, number, number], yaw?: number) => {
      if (pos) {
        return vehicleManager.spawnVehicle(id, new THREE.Vector3(pos[0], pos[1], pos[2]), yaw);
      }
      return spawnVehicleInFront(id);
    },
    enterNearest: (maxDist = 8) => {
      const p = player.getPosition(new THREE.Vector3());
      const v = vehicleManager.findNearestVehicle(p, maxDist);
      if (!v) return null;
      enterVehicleSafe(v);
      return v;
    },
    exitVehicle: () => {
      const exited = vehicleManager.exitVehicle(player);
      clearPendingVehicleInputs();
      return exited;
    },
    getVehicles: () =>
      vehicleManager.vehicles.map((v) => {
        const t = v.body.translation();
        return {
          uid: v.uid,
          id: v.id,
          name: v.spec.name,
          domain: v.spec.domain,
          active: v === vehicleManager.activeVehicle,
          speedKmh: Math.round(v.speedKmh),
          damageStage: v.damageStage,
          isDestroyed: v.isDestroyed,
          occupied: v.npcDriver !== null,
          bulletHoles: v.hasBulletHoles,
          intactWindows: v.windows.filter((w) => !w.shattered).length,
          pos: {
            x: Number(t.x.toFixed(2)),
            y: Number(t.y.toFixed(2)),
            z: Number(t.z.toFixed(2)),
          },
        };
      }),
    getActiveVehicle: () => vehicleManager.getHudSnapshot(),
    cycleCamera: () => {
      const mode = vehicleManager.cycleCameraMode();
      hud.showToast(`Camera: ${mode.toUpperCase()}`);
      return mode;
    },
  };

  // Expose Phase 4.5 debug & quota verification hook
  (window as unknown as Record<string, unknown>).__PHASE45__ = {
    buildingStats: () => city.getBuildingStats(),
    storeStats: () => walkInStores.getStats(),
    treeStats: () => treeLibrary.getStats(),
    countrysideStats: () => countryside.getStats(),
    militaryStats: () => hubs.militaryBase.getStats(),
    bankHumansDeployed: bankHumans.length,
  };

  // Expose lightweight Phase 1 QA hook for automated verification
  (window as unknown as Record<string, unknown>).__PHASE1__ = {
    getErrors: () => [...runtimeErrors],
    getStats: () => ({
      fps: Math.round(smoothedFps),
      drawCalls: renderer.info.render.calls,
      triangles: renderer.info.render.triangles,
      geometries: renderer.info.memory.geometries,
      textures: renderer.info.memory.textures,
      env: { ...env },
      gfx: { ...gfx },
      godMode: { ...godMode },
      flyCamMode,
      player: player.getSnapshot(),
      weapon: weaponSystem.currentId,
      spawnedVehicles: vehicleManager.vehicles.length,
      inVehicle: vehicleManager.activeVehicle !== null,
      activeVehicle: vehicleManager.activeVehicle?.id ?? null,
      camera: {
        x: Number(camera.position.x.toFixed(2)),
        y: Number(camera.position.y.toFixed(2)),
        z: Number(camera.position.z.toFixed(2)),
      },
      props: destructibles.getCounts(),
      ocean: ocean.getStats(),
      train: railway.getStats(),
      hubs: hubs.hubSummary,
      colliders: physics.world.colliders.len(),
      bodies: physics.world.bodies.len(),
      ridingTrain,
      trainView,
    }),
    startExplore: () => hud.start(),
    setPanelOpen: (open: boolean) => hud.togglePanel(open),
    setTime: (h: number, freeze = true) => {
      env.freezeTime = freeze;
      env.timeOfDay = ((h % 24) + 24) % 24;
      sky.update(0, env, camera.position, true);
      post.update(env, sky);
      hud.syncEnvControls(env);
    },
    setWeather: (w: WeatherType) => {
      env.autoWeather = false;
      weather.applyPresetInstant(env, w);
      sky.update(0, env, camera.position, true);
      post.update(env, sky);
      hud.syncEnvControls(env);
    },
    setGraphicsPreset: (preset: GraphicsPreset) => applyGraphicsPreset(preset),
    setGraphics: (patch: Partial<GraphicsSettings>) => applyGraphicsAll(patch),
    flyToPreset: (id: string, instant = true) => {
      const p = CAMERA_PRESETS.find((x) => x.id === id);
      if (p) {
        if (ridingTrain) exitTrain(true);
        flyCam.orbitDemo = false;
        setFlyCamMode(true, true);
        flyCam.flyTo(p, instant);
      }
    },
    setCameraPose: (pos: [number, number, number], lookAt: [number, number, number]) => {
      if (ridingTrain) exitTrain(true);
      flyCam.orbitDemo = false;
      setFlyCamMode(true, true);
      flyCam.setLookAt(new THREE.Vector3(...pos), new THREE.Vector3(...lookAt));
    },
    setRideTrain: (ride: boolean, view?: 'roof' | 'interior') => {
      if (ride) boardTrain(trainCarIndex, view ?? trainView);
      else exitTrain(true);
    },
    checkCollisions: () => {
      const down = new THREE.Vector3(0, -1, 0);
      const probe = (x: number, y: number, z: number, maxD = 80, excludeSensors = false) => {
        const hit = physics.castRay(new THREE.Vector3(x, y, z), down, maxD, undefined, undefined, excludeSensors);
        return hit ? { hit: true, id: hit.tag?.id ?? 'unknown', y: Number(hit.point.y.toFixed(2)), mat: hit.tag?.material } : { hit: false };
      };
      const fwdProbe = (x: number, y: number, z: number, dx: number, dz: number, maxD = 16) => {
        const hit = physics.castRay(new THREE.Vector3(x, y, z), new THREE.Vector3(dx, 0, dz).normalize(), maxD, undefined, undefined, true);
        return hit ? { hit: true, id: hit.tag?.id ?? 'unknown', dist: Number(hit.distance.toFixed(2)) } : { hit: false };
      };
      const lead = railway.cars[0].currentPos;
      return {
        goldenGateMidspan: probe(0, 60, -664, 80, true),
        nobHillSlope: probe(-115, 70, -205, 90, true),
        sfoRunway: probe(-750, 20, 868, 80, true),
        sfoHangarOpenFront: fwdProbe(-980, 3.0, 678, 0, -1, 14),
        sfoCauseway: probe(-288, 12, 487, 80, true),
        portWestPier: probe(420, 12, 760, 80, true),
        portEastPier: probe(680, 12, 760, 80, true),
        portBoatRampWest: probe(312, 12, 678, 80, true),
        militaryRunway: probe(60, 50, -1245, 80, true),
        militaryPlateau: probe(0, 50, -1014, 80, true),
        stationPlatform: probe(0, 12, 401.3, 80, true),
        oceanBuoyancySensor: probe(-620, 10, 0, 80, false),
        trainLeadDeck: probe(lead.x, lead.y + 8, lead.z, 20, true),
      };
    },
    smashNearby: () => smashNearestShowcase(),
    smashByKind: (kind: DestructibleKind) => {
      let best: DestructibleProp | null = null;
      let bestD2 = Infinity;
      for (const p of destructibles.props) {
        if (p.kind !== kind || p.destroyed) continue;
        const d2 = p.mesh.position.distanceToSquared(camera.position);
        if (d2 < bestD2) {
          bestD2 = d2;
          best = p;
        }
      }
      if (!best) return false;
      const dir = best.mesh.position.clone().sub(camera.position).normalize();
      destructibles.destroyProp(best, best.mesh.position.clone(), dir, 1000);
      return true;
    },
  };

  setLoading(100, 'Ready.');
  const loadingEl = document.getElementById('loading-screen');
  if (loadingEl) loadingEl.classList.add('hidden');

  // Main fixed-timestep physics + variable render loop
  let lastTime = performance.now();
  let accumulator = 0;
  let smoothedFps = 60;
  let hudAccum = 0;
  let lastRecoilKick = 0;
  let wheelLastMouseX = input.mouseX;
  let wheelLastMouseY = input.mouseY;
  const shakeOffset = new THREE.Vector3();
  const muzzleWorldPos = new THREE.Vector3();
  const tmpCamOffset = new THREE.Vector3();
  const tmpPlayerPos = new THREE.Vector3();
  const frameLook = { dx: 0, dy: 0 };

  const tick = (now: number) => {
    requestAnimationFrame(tick);
    const rawDt = (now - lastTime) / 1000;
    lastTime = now;
    const dt = Math.min(WORLD.MAX_FRAME_DT, Math.max(0.0001, rawDt));

    if (rawDt > 0.001) {
      const instFps = Math.min(240, 1 / rawDt);
      smoothedFps = smoothedFps * 0.9 + instFps * 0.1;
    }

    if (stickyDetonateCooldown > 0) {
      stickyDetonateCooldown = Math.max(0, stickyDetonateCooldown - dt);
    }

    // F1 toggles the Sandbox & 32-Vehicle Spawner panel cleanly (releases pointer lock when opened)
    if (input.wasPressedRaw('F1') && hud.isStarted()) {
      if (weaponWheel.isOpen) weaponWheel.close();
      hud.togglePanel();
      if (hud.isPanelOpen()) {
        input.exitPointerLock();
        clearPendingVehicleInputs();
      }
    }
    if (input.wasPressedRaw('Escape') && hud.isPanelOpen()) {
      hud.togglePanel(false);
    }

    // Block gameplay controls while title screen or F1 panel is open
    input.uiBlocking = !hud.isStarted() || hud.isPanelOpen();

    // Tab hold opens radial WeaponWheel (on-foot / fly-cam only)
    const wantsWheel =
      hud.isStarted() &&
      !hud.isPanelOpen() &&
      !vehicleManager.activeVehicle &&
      !ridingTrain &&
      input.isDownRaw('Tab');
    if (wantsWheel && !weaponWheel.isOpen) {
      weaponWheel.open(weaponSystem.currentId);
      wheelLastMouseX = input.mouseX;
      wheelLastMouseY = input.mouseY;
      input.consumeLook();
    } else if (!wantsWheel && weaponWheel.isOpen) {
      weaponWheel.close();
    }

    if (weaponWheel.isOpen) {
      const look = input.consumeLook();
      if (look.dx !== 0 || look.dy !== 0) {
        weaponWheel.handleMouseMove(look.dx, look.dy);
      } else if (!input.pointerLocked) {
        const mdx = input.mouseX - wheelLastMouseX;
        const mdy = input.mouseY - wheelLastMouseY;
        if (mdx !== 0 || mdy !== 0) {
          weaponWheel.handleMouseMove(mdx, mdy);
        }
      }
      wheelLastMouseX = input.mouseX;
      wheelLastMouseY = input.mouseY;
    }

    const canGameplayAct = hud.isStarted() && !hud.isPanelOpen() && !weaponWheel.isOpen;

    // KeyE: seamless enter/exit vehicle or board/dismount looping train
    if (canGameplayAct && !flyCamMode && input.wasPressed('KeyE')) {
      if (ridingTrain) {
        exitTrain();
      } else if (vehicleManager.activeVehicle) {
        const exited = vehicleManager.exitVehicle(player);
        clearPendingVehicleInputs();
        const exitInfo = vehicleManager.lastExitInfo;
        if (exitInfo?.bailedOut) {
          const dmgText =
            exitInfo.damage > 0
              ? `-${exitInfo.damage} HP`
              : godMode.enabled && godMode.infiniteHealth
                ? 'God Mode protected'
                : '0 dmg';
          hud.showToast(`Bailed out at ${exitInfo.speedKmh} km/h · ${dmgText}`);
        } else {
          hud.showToast(`Exited ${exited?.spec.name ?? 'vehicle'}`);
        }
      } else {
        player.getPosition(tmpPlayerPos);
        const target = findNearestInteractable(tmpPlayerPos);
        if (target?.kind === 'vehicle') {
          enterVehicleSafe(target.vehicle);
        } else if (target?.kind === 'train') {
          boardTrain(target.carIndex, trainView);
        }
      }
    }

    // KeyT: instant teleport-to-train toggle
    if (canGameplayAct && input.wasPressed('KeyT')) {
      if (ridingTrain) exitTrain();
      else boardTrain(0, trainView);
    }

    // KeyV: toggle train view (roof / interior) or cycle vehicle camera (chase / hood / orbit)
    if (canGameplayAct && input.wasPressed('KeyV')) {
      if (ridingTrain) {
        trainView = trainView === 'roof' ? 'interior' : 'roof';
        hud.showToast(`Train View: ${trainView === 'interior' ? 'INTERIOR' : 'ROOF'}`);
      } else if (vehicleManager.activeVehicle && !flyCamMode) {
        const mode = vehicleManager.cycleCameraMode();
        hud.showToast(`Camera: ${mode.toUpperCase()}`);
      }
    }

    const activeVeh = vehicleManager.activeVehicle;
    const inVehicle = activeVeh !== null;
    const drivingActive = inVehicle && canGameplayAct && !flyCamMode && !ridingTrain;

    // KeyL: toggle vehicle headlights
    if (drivingActive && input.wasPressed('KeyL')) {
      const on = vehicleManager.toggleHeadlights();
      hud.showToast(on ? 'Headlights: ON' : 'Headlights: OFF');
    }

    // KeyH (or KeyQ on emergency ground vehicles): toggle siren / VTOL hover
    if (drivingActive) {
      const qSiren =
        activeVeh.spec.domain === 'ground' &&
        Boolean(activeVeh.spec.hasSiren) &&
        input.wasPressed('KeyQ');
      if (input.wasPressed('KeyH') || qSiren) {
        pendingToggleSirenOrVtol = true;
        if (activeVeh.spec.hasSiren) {
          hud.showToast(activeVeh.sirenOn ? 'Siren: OFF' : 'Siren: ON');
        } else if (activeVeh.spec.isVtol) {
          hud.showToast(activeVeh.vtolMode ? 'VTOL: OFF (Jet Flight)' : 'VTOL: ON (Hover)');
        }
      }
    }

    // KeyG: retract/extend landing gear when airborne in aircraft (altitudeM > 4),
    // otherwise detonate active stickies or toggle God Mode
    if (canGameplayAct && input.wasPressed('KeyG')) {
      if (drivingActive && activeVeh.spec.domain === 'aircraft' && activeVeh.altitudeM > 4) {
        pendingToggleGear = true;
        if (!activeVeh.spec.isHelicopter) {
          hud.showToast(activeVeh.gearDown ? 'Landing Gear: RETRACTING' : 'Landing Gear: EXTENDING');
        }
      } else if (weaponSystem.currentId === 'sticky' && weaponSystem.activeStickiesCount > 0) {
        const count = weaponSystem.detonateStickies();
        stickyDetonateCooldown = Math.max(stickyDetonateCooldown, count * 0.08 + 0.5);
        hud.showToast(`Detonated ${count} Sticky Bomb${count > 1 ? 's' : ''}!`);
      } else {
        godMode.enabled = !godMode.enabled;
        hud.syncGodModeControls(godMode);
        hud.showToast(
          godMode.enabled
            ? 'GOD MODE ENABLED (Infinite HP/Stamina/Ammo + Super-Jump)'
            : 'God Mode Disabled'
        );
      }
    }

    // KeyR: trigger ragdoll test on foot (Space or auto-recovery restores upright)
    if (canGameplayAct && !flyCamMode && !ridingTrain && !inVehicle && input.wasPressed('KeyR')) {
      if (player.isRagdoll) {
        player.recoverRagdoll();
        hud.showToast('Recovered upright from ragdoll');
      } else {
        player.triggerRagdoll();
        hud.showToast('Ragdoll Physics Test · Press Space to recover');
      }
    }

    // Advance smooth day/night cycle
    if (!env.freezeTime) {
      env.timeOfDay = (env.timeOfDay + (dt / 60) * env.timeScale) % 24;
    }

    // Consume mouse look at most ONCE per frame across all controller modes
    frameLook.dx = 0;
    frameLook.dy = 0;
    if (drivingActive) {
      const look = input.consumeLook();
      frameLook.dx = look.dx;
      frameLook.dy = look.dy;
      pendingAimDX += look.dx;
      pendingAimDY += look.dy;
    } else if (ridingTrain && canGameplayAct) {
      // Discard stale look delta while riding train so camera doesn't snap on dismount
      input.consumeLook();
    }

    const canUseWeapons = canGameplayAct && !ridingTrain && !inVehicle && (flyCamMode || !player.isRagdoll);
    const stickyRmbDetonate =
      weaponSystem.currentId === 'sticky' && weaponSystem.activeStickiesCount > 0;
    const aiming = canUseWeapons && input.isMouseDown(2) && !stickyRmbDetonate;

    // Update non-vehicle controller (on-foot player or fly-cam / title orbit)
    if (!ridingTrain) {
      if (!hud.isStarted() || flyCamMode) {
        flyCam.update(dt, input);
      } else if (!inVehicle) {
        player.update(dt, input, camera, ocean, godMode, aiming, lastRecoilKick, true);
      }
    }

    // Disable on-foot weapons while driving (only advance active/detonating stickies in the background)
    if (!inVehicle) {
      if (!flyCamMode && hud.isStarted() && !ridingTrain) {
        player.getWeaponMuzzleWorld(muzzleWorldPos);
      } else {
        tmpCamOffset.set(0.25, -0.2, -0.6).applyQuaternion(camera.quaternion);
        muzzleWorldPos.copy(camera.position).add(tmpCamOffset);
      }
      lastWeaponState = weaponSystem.update(
        dt,
        input,
        camera,
        muzzleWorldPos,
        godMode,
        canUseWeapons,
        aiming
      );
      lastRecoilKick = lastWeaponState.recoilKick;
    } else {
      if (weaponSystem.activeStickiesCount > 0 || stickyDetonateCooldown > 0) {
        const prevFov = camera.fov;
        lastWeaponState = weaponSystem.update(
          dt,
          input,
          camera,
          camera.position,
          godMode,
          false,
          false
        );
        if (prevFov >= 50 && camera.fov !== prevFov) {
          camera.fov = prevFov;
          camera.updateProjectionMatrix();
        }
      }
      lastWeaponState.scoped = false;
      lastWeaponState.hitmarkerAlpha = 0;
      lastRecoilKick = 0;
    }

    // Fixed-timestep Rapier3D physics capped per GraphicsPreset (prevents spiral of death on low-tier GPUs)
    const maxSteps = getMaxPhysicsSubStepsForPreset(gfx.preset);
    accumulator += dt;
    const expectedSteps = Math.min(maxSteps, Math.floor(accumulator / WORLD.FIXED_DT));

    let activeStepInput: VehicleControlInput | null = null;
    if (drivingActive) {
      const isAircraft = activeVeh.spec.domain === 'aircraft';
      const stepDiv = Math.max(1, expectedSteps);
      const mousePitch = isAircraft
        ? THREE.MathUtils.clamp((pendingAimDY / stepDiv) * 0.04, -1, 1)
        : 0;
      const mouseRoll = isAircraft
        ? THREE.MathUtils.clamp((-pendingAimDX / stepDiv) * 0.04, -1, 1)
        : 0;

      vehicleInput.throttle = (input.isDown('KeyW') ? 1 : 0) - (input.isDown('KeyS') ? 1 : 0);
      vehicleInput.steer = (input.isDown('KeyA') ? 1 : 0) - (input.isDown('KeyD') ? 1 : 0);
      vehicleInput.pitch = THREE.MathUtils.clamp(
        (input.isDown('ArrowDown') ? 1 : 0) - (input.isDown('ArrowUp') ? 1 : 0) + mousePitch,
        -1,
        1
      );
      vehicleInput.roll = THREE.MathUtils.clamp(
        (input.isDown('ArrowLeft') ? 1 : 0) - (input.isDown('ArrowRight') ? 1 : 0) + mouseRoll,
        -1,
        1
      );
      vehicleInput.handbrake = input.isDown('Space');
      vehicleInput.boost = input.isDown('ShiftLeft') || input.isDown('ShiftRight');
      vehicleInput.firePrimary = input.isMouseDown(0);
      vehicleInput.fireSecondary = input.isMouseDown(2);
      // Only expose edge toggles & accumulated aim deltas on frames that actually run a physics step
      vehicleInput.aimDeltaX = expectedSteps > 0 ? pendingAimDX : 0;
      vehicleInput.aimDeltaY = expectedSteps > 0 ? pendingAimDY : 0;
      vehicleInput.toggleSirenOrVtol = expectedSteps > 0 ? pendingToggleSirenOrVtol : false;
      vehicleInput.toggleGear = expectedSteps > 0 ? pendingToggleGear : false;
      activeStepInput = vehicleInput;
    } else if (inVehicle) {
      clearPendingVehicleInputs();
    }

    let steps = 0;
    while (accumulator >= WORLD.FIXED_DT && steps < maxSteps) {
      ocean.stepPhysics(WORLD.FIXED_DT);
      railway.stepPhysics(WORLD.FIXED_DT);
      if (ridingTrain) syncPlayerToTrain();
      vehicleManager.stepPhysics(WORLD.FIXED_DT, activeStepInput);
      physics.step(WORLD.FIXED_DT);
      accumulator -= WORLD.FIXED_DT;
      steps++;
    }
    if (steps === maxSteps && accumulator > WORLD.FIXED_DT) {
      accumulator = WORLD.FIXED_DT;
    }
    if (steps > 0) {
      pendingToggleSirenOrVtol = false;
      pendingToggleGear = false;
      pendingAimDX = 0;
      pendingAimDY = 0;
    }

    // Update train camera cleanly after physics step
    if (ridingTrain) {
      const pose = railway.getRidePose(trainCarIndex, trainView);
      flyCam.setLookAt(pose.pos, pose.lookAt);
      syncPlayerToTrain();
    }

    // Sync vehicle visuals, projectiles & vehicle chase/hood/orbit camera (passing pre-consumed lookDelta)
    const updateVehicleCamera = inVehicle && hud.isStarted() && !flyCamMode && !ridingTrain;
    vehicleManager.update(dt, camera, input, player, sky.nightFactor, updateVehicleCamera, frameLook);

    // Crosshair hover label when aiming at a destructible prop on foot or in fly-cam
    let hoverLabel = '';
    if (canUseWeapons && !lastWeaponState.scoped) {
      const aimed = findAimedProp();
      if (aimed) {
        hoverLabel = aimed.prop.label ?? PROP_LABELS[aimed.prop.kind];
      }
    }

    // Subtle explosion / crash / cannon camera shake (removed right after post.render)
    if (shakeIntensity > 0.005) {
      shakeOffset.set(
        (Math.random() - 0.5) * shakeIntensity,
        (Math.random() - 0.5) * shakeIntensity,
        (Math.random() - 0.5) * shakeIntensity
      );
      camera.position.add(shakeOffset);
      shakeIntensity = Math.max(0, shakeIntensity - dt * 2.2);
    } else {
      shakeOffset.set(0, 0, 0);
    }

    // Update world systems & per-district atmospheric mood
    const activeDistrict = getDistrictAt(camera.position.x, camera.position.z);
    sky.applyDistrictMood(activeDistrict.fogTint, activeDistrict.nightMoodHex, dt);
    signals.update(dt);
    weather.update(dt, env, camera.position, sky, audio);
    sky.update(dt, env, camera.position, false);
    ocean.update(dt, sky, env.rainIntensity);
    city.update(dt, sky, vfx, camera.position);
    walkInStores.setNightFactor(sky.nightFactor);
    walkInStores.update(camera.position);
    treeLibrary.update(dt);
    countryside.update(dt);
    bridge.update(dt, sky);
    hubs.update(dt, sky);
    railway.update(dt, sky, camera.position);
    destructibles.update(dt, sky.nightFactor, signals, camera.position);
    vfx.update(dt, camera);
    post.update(env, sky);

    // Subtle idle breathing / head-turn animation for articulated humans inside both banks
    if (bankHumans.length > 0) {
      const tSec = now * 0.001;
      for (let i = 0; i < bankHumans.length; i++) {
        const h = bankHumans[i];
        if (camera.position.distanceToSquared(h.basePos) > 95 * 95) continue;
        const p = tSec + h.phase;
        h.asset.joints.spine.rotation.x = Math.sin(p * 1.45) * 0.022;
        h.asset.joints.head.rotation.y = Math.sin(p * 0.55) * (h.role === 'guard' ? 0.28 : 0.16);
        h.asset.joints.armL.rotation.x = Math.sin(p * 1.1) * 0.035;
        h.asset.joints.armR.rotation.x = -Math.sin(p * 1.1) * 0.035;
      }
    }

    // Continuous vehicle engine/skid/nitro/siren + ambient ocean/rain/city audio
    const oceanProx = THREE.MathUtils.clamp(1 - (camera.position.x + 190) / 140, 0, 1);
    const vehAudio = vehicleManager.getAudioParams();
    audio.updateContinuous(dt, {
      inVehicle: vehAudio.inVehicle,
      vehicleType: vehAudio.vehicleType,
      rpm: vehAudio.rpm,
      throttle: vehAudio.throttle,
      skid: vehAudio.skid,
      nitro: vehAudio.nitro,
      sirenLevel: vehAudio.sirenLevel,
      rainIntensity: env.rainIntensity,
      wetness: env.wetness,
      oceanProximity: oceanProx,
    });

    // Render post-processed frame (reset info counters manually so draw calls reflect full scene)
    renderer.info.reset();
    post.render();

    // Remove temporary camera shake offset so position doesn't drift
    if (shakeOffset.lengthSq() > 0) {
      camera.position.sub(shakeOffset);
    }

    // Update HUD at ~20 Hz so telemetry, sniper scope & hitmarker feel crisp without DOM churn
    hudAccum += dt;
    if (hudAccum >= 0.05) {
      const hudDt = hudAccum;
      hudAccum = 0;
      if (hud.isStarted()) {
        hud.setDistrict(activeDistrict);
      }
      const counts = destructibles.getCounts();
      const pSnap = player.getSnapshot();
      const vehSnap = vehicleManager.getHudSnapshot();

      let pos: THREE.Vector3;
      let speed: number;
      if (vehSnap.inVehicle && activeVeh) {
        const vt = activeVeh.body.translation();
        pos = tmpPlayerPos.set(vt.x, vt.y, vt.z);
        speed = activeVeh.speedMs;
      } else if (ridingTrain) {
        pos = camera.position;
        speed = railway.trainSpeed;
      } else if (flyCamMode || !hud.isStarted()) {
        pos = camera.position;
        speed = flyCam.currentSpeed;
      } else {
        pos = player.getPosition(tmpPlayerPos);
        speed = pSnap.speed;
      }

      let interactPrompt = '';
      if (hud.isStarted() && !hud.isPanelOpen() && !flyCamMode && !inVehicle && !ridingTrain) {
        interactPrompt = findNearestInteractable(player.getPosition(tmpPlayerPos))?.prompt ?? '';
      }

      hud.update(hudDt, {
        env,
        fps: smoothedFps,
        drawCalls: renderer.info.render.calls,
        triangles: renderer.info.render.triangles,
        pos,
        speed,
        destroyed: counts.destroyed,
        totalProps: counts.total,
        hoverLabel,
        health: pSnap.health,
        maxHealth: pSnap.maxHealth,
        stamina: pSnap.stamina,
        godMode,
        weapon: lastWeaponState.weapon,
        activeStickies: lastWeaponState.activeStickies,
        scoped: lastWeaponState.scoped,
        hitmarkerAlpha: lastWeaponState.hitmarkerAlpha,
        isRagdoll: pSnap.isRagdoll,
        isSwimming: pSnap.isSwimming,
        flyCamMode,
        vehicle: vehSnap,
        interactPrompt,
        ridingTrain,
        trainView,
      });
    }

    input.endFrame();
  };

  requestAnimationFrame(tick);
}

bootstrap().catch((err) => {
  console.error('Bootstrap failed:', err);
  setLoading(100, `Initialization error: ${String(err)}`);
});
