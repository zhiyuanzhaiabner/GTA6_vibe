import './style.css';
import * as THREE from 'three';
import { ALL_CHARACTER_ARCHETYPES, ALL_VEHICLE_IDS, AssetLoader } from './assets/assetLoader';
import { sharedAssetCache } from './assets/materialCache';
import type { LoadedVehicleAsset, RosterVehicleId } from './assets/types';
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
import { CityBuilder } from './world/cityBuilder';
import { getDistrictAt, TrafficLightController } from './world/cityLayout';
import { DestructibleManager, type DestructibleKind, type DestructibleProp } from './world/destructibles';
import { GoldenGateBridge } from './world/goldenGateBridge';
import { HubsBuilder } from './world/hubsBuilder';
import { OceanSystem } from './world/oceanBuoyancy';
import { RailwaySystem } from './world/railwaySystem';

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

interface SpawnedVehicle {
  id: RosterVehicleId;
  asset: LoadedVehicleAsset;
  wrapper: THREE.Group;
  body: RAPIER.RigidBody;
  collider: RAPIER.Collider;
  isBoat: boolean;
}

const MAX_SPAWNED_VEHICLES = 24;

function getVehicleMass(id: RosterVehicleId): number {
  switch (id) {
    case 'superbike':
      return 280;
    case 'main_battle_tank':
      return 26000;
    case 'semi_truck':
    case 'city_bus':
    case 'fire_truck':
    case 'sf_cable_car':
      return 7800;
    case 'box_truck':
    case 'swat_van':
    case 'ambulance':
    case 'military_humvee':
      return 4200;
    case 'airliner':
      return 22000;
    case 'cargo_turboprop':
      return 12000;
    case 'stealth_fighter':
    case 'vtol_jumpjet':
    case 'carrier_fighter':
    case 'business_jet':
    case 'attack_heli':
      return 6200;
    case 'stunt_plane':
      return 1400;
    case 'powerboat':
      return 1150;
    case 'luxury_yacht':
      return 9200;
    default:
      return 1650;
  }
}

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
  const camera = new THREE.PerspectiveCamera(62, window.innerWidth / window.innerHeight, 0.3, 5600);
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
  const triggerExplosion = (center: THREE.Vector3, radius: number, force: number) => {
    const dist = camera.position.distanceTo(center);
    audio.playExplosion(dist);
    shakeIntensity = Math.max(shakeIntensity, Math.max(0, 1 - dist / 65) * 0.9);
    physics.applyRadialExplosion(center, radius, force);
    destructibles.explodeRadius(center, radius, force);
  };
  destructibles.setExplosionCallback(triggerExplosion);

  setLoading(72, 'Constructing 4–5× San Solis peninsula, hills & storefronts…');
  const ocean = new OceanSystem(scene, physics, textures);
  const city = new CityBuilder(scene, physics, textures, weather, destructibles);
  city.build();

  setLoading(80, 'Spanning Golden Gate Bridge across the Strait…');
  const bridge = new GoldenGateBridge(scene, physics, textures, weather);
  bridge.build();

  setLoading(86, 'Building SFO Airport, Container Port, Marin Military Bluffs & Railway…');
  const hubs = new HubsBuilder(scene, physics, textures, weather, destructibles);
  hubs.build();
  const railway = new RailwaySystem(scene, physics, textures, audio);
  railway.build();

  let ridingTrain = false;
  let flyCamMode = false;

  setLoading(90, 'Loading Phase 2 AssetLoader, Player & 8-Weapon Arsenal…');
  const assetLoader = new AssetLoader(sharedAssetCache, '/draco/');
  await assetLoader.init();

  // Spawn third-person PlayerController right on Market St beside storefronts & props
  const player = new PlayerController(scene, physics, assetLoader);
  await player.init(new THREE.Vector3(52, 1.5, 16));

  // Instantiate 8-weapon WeaponSystem and attach held weapon rig to player hand mount
  const weaponSystem = new WeaponSystem(scene, physics, vfx, audio, destructibles, triggerExplosion);
  weaponSystem.attachToMount(player.weaponMount);

  setLoading(94, 'Compiling SSAO, volumetric fog & bloom pipeline…');
  const post = new PostProcessPipeline(renderer, scene, camera, gfx);

  // Initial atmosphere & PMREM environment bake
  sky.update(0, env, camera.position, true);
  post.update(env, sky);

  // Lightweight 32-vehicle dynamic spawner with Rapier3D physics & Ocean buoyancy
  const spawnedVehicles: SpawnedVehicle[] = [];
  let spawnCounter = 0;
  const vehicleCollisionMask = makeCollisionGroups(
    COLLISION_GROUPS.VEHICLE,
    COLLISION_GROUPS.WORLD |
      COLLISION_GROUPS.VEHICLE |
      COLLISION_GROUPS.PLAYER |
      COLLISION_GROUPS.DESTRUCTIBLE |
      COLLISION_GROUPS.DEBRIS
  );

  const removeSpawnedVehicle = (sv: SpawnedVehicle) => {
    scene.remove(sv.wrapper);
    if (sv.isBoat) {
      ocean.unregisterBody(sv.body);
    }
    physics.world.removeRigidBody(sv.body);
  };

  const spawnVehicleInFront = async (id: RosterVehicleId): Promise<SpawnedVehicle> => {
    const asset = await assetLoader.loadVehicle(id);

    // Measure local bounding box so Rapier cuboid fits any of the 32 vehicles cleanly
    asset.root.position.set(0, 0, 0);
    asset.root.rotation.set(0, 0, 0);
    asset.root.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(asset.root);
    const size = new THREE.Vector3();
    const center = new THREE.Vector3();
    box.getSize(size);
    box.getCenter(center);

    const hx = Math.max(0.45, size.x * 0.5);
    const hy = Math.max(0.45, size.y * 0.5);
    const hz = Math.max(0.9, size.z * 0.5);

    const wrapper = new THREE.Group();
    wrapper.name = `SpawnedVehicle_${id}`;
    asset.root.position.set(-center.x, -center.y, -center.z);
    wrapper.add(asset.root);

    // Determine spawn origin & forward direction (9m in front of player or fly-cam)
    const origin = new THREE.Vector3();
    const fwd = new THREE.Vector3();
    if (flyCamMode || !hud.isStarted()) {
      origin.copy(camera.position);
      flyCam.getForward(fwd);
      fwd.y = 0;
      if (fwd.lengthSq() < 0.001) fwd.set(0, 0, -1);
      fwd.normalize();
    } else {
      player.getPosition(origin);
      player.getForward(fwd);
    }

    const spawnDist = Math.max(9.0, Math.min(24.0, Math.max(hx, hz) + 4.0));
    const sx = origin.x + fwd.x * spawnDist;
    const sz = origin.z + fwd.z * spawnDist;

    // Probe terrain height and water height so vehicle lands cleanly above terrain/water
    const rayHit = physics.castRay(
      new THREE.Vector3(sx, origin.y + 42, sz),
      new THREE.Vector3(0, -1, 0),
      110,
      undefined,
      undefined,
      true
    );
    const waterY = ocean.sampleWaveHeight(sx, sz);
    const groundY = rayHit ? rayHit.point.y : waterY;
    const isBoat = id === 'powerboat' || id === 'luxury_yacht';
    const baseY = isBoat ? Math.max(groundY, waterY) : Math.max(groundY, waterY);
    const sy = baseY + hy + (isBoat ? 0.35 : 0.65);

    // Orient perpendicular to player's view so the full vehicle profile is immediately visible
    const spawnYaw = Math.atan2(fwd.x, fwd.z) + Math.PI * 0.5;
    const quat = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), spawnYaw);

    wrapper.position.set(sx, sy, sz);
    wrapper.quaternion.copy(quat);
    scene.add(wrapper);

    const mass = getVehicleMass(id);
    const rbDesc = RAPIER.RigidBodyDesc.dynamic()
      .setTranslation(sx, sy, sz)
      .setRotation({ x: quat.x, y: quat.y, z: quat.z, w: quat.w })
      .setLinearDamping(isBoat ? 1.0 : 0.35)
      .setAngularDamping(isBoat ? 1.8 : 0.9);
    const body = physics.world.createRigidBody(rbDesc);

    const colDesc = RAPIER.ColliderDesc.cuboid(hx, hy, hz)
      .setMass(mass)
      .setFriction(isBoat ? 0.25 : 0.72)
      .setRestitution(0.08)
      .setCollisionGroups(vehicleCollisionMask);
    const collider = physics.world.createCollider(colDesc, body);

    spawnCounter++;
    const tagId = `${id}_${spawnCounter}`;
    const sv: SpawnedVehicle = { id, asset, wrapper, body, collider, isBoat };
    const tag = { kind: 'vehicle' as const, id: tagId, object: sv, material: 'metal' as const };
    physics.registerBody(body, tag);
    physics.registerCollider(collider, tag);

    if (isBoat) {
      const px = hx * 0.85;
      const py = -hy * 0.55;
      const pz = hz * 0.78;
      ocean.registerBody({
        body,
        mesh: wrapper,
        samplePoints: [
          new THREE.Vector3(-px, py, -pz),
          new THREE.Vector3(px, py, -pz),
          new THREE.Vector3(-px, py, pz),
          new THREE.Vector3(px, py, pz),
        ],
        buoyancyStrength: id === 'luxury_yacht' ? 2.4 : 2.65,
        linearDrag: 1.85,
        angularDrag: 2.35,
        maxSubmergeDepth: Math.max(1.2, hy * 1.4),
        label: tagId,
      });
    }

    spawnedVehicles.push(sv);
    while (spawnedVehicles.length > MAX_SPAWNED_VEHICLES) {
      const oldest = spawnedVehicles.shift();
      if (oldest) removeSpawnedVehicle(oldest);
    }

    const prettyName = id.replace(/_/g, ' ').toUpperCase();
    hud.showToast(`Spawned ${prettyName} (${asset.source === 'glb' ? 'GLB' : 'Procedural'})`);
    audio.playUiTick(640);
    return sv;
  };

  const applyGraphicsAll = (patch: Partial<GraphicsSettings>) => {
    Object.assign(gfx, patch);
    sky.setShadowMapSize(gfx.shadowMapSize);
    textures.setAnisotropy(gfx.anisotropy);
    city.setPropDrawDistance(gfx.propDrawDist);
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
    flyCamMode = enabled;
    ridingTrain = false;
    flyCam.orbitDemo = false;
    hud.syncFlyCamToggle(flyCamMode);
    if (flyCamMode) {
      const lookDir = new THREE.Vector3();
      camera.getWorldDirection(lookDir);
      flyCam.setLookAt(camera.position.clone(), camera.position.clone().addScaledVector(lookDir, 25));
      if (!silent) hud.showToast('Free-Roam Fly-Cam enabled · Toggle back in [F1]');
    } else {
      player.setVisible(true);
      if (!silent) hud.showToast('Third-Person Character Controller active');
    }
  };

  const hud = new Phase1Hud(
    {
      onStartExplore: () => {
        audio.unlock();
        flyCam.orbitDemo = false;
        flyCamMode = false;
        hud.syncFlyCamToggle(false);
        player.setVisible(true);
        input.requestPointerLock();
        hud.showToast('Sandbox Active · Hold Tab for Weapon Wheel · F1 for God Mode & 32-Vehicle Spawner');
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
        ridingTrain = false;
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
        ridingTrain = !ridingTrain;
        flyCam.orbitDemo = false;
        hud.showToast(ridingTrain ? 'Riding the looping metro/freight train · Press T to exit' : 'Exited train');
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

  // Expose Phase 3 Sandbox hook for QA/testing
  (window as unknown as Record<string, unknown>).__PHASE3__ = {
    player,
    weaponSystem,
    weaponWheel,
    godMode,
    spawnVehicle: (id: RosterVehicleId) => spawnVehicleInFront(id),
    getSpawnedVehicles: () => spawnedVehicles.map((v) => ({ id: v.id, isBoat: v.isBoat })),
    setFlyCam: (enabled: boolean) => setFlyCamMode(enabled),
    setGodMode: (patch: Partial<GodModeState>) => {
      Object.assign(godMode, patch);
      hud.syncGodModeControls(godMode);
    },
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
      spawnedVehicles: spawnedVehicles.length,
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
        ridingTrain = false;
        flyCam.orbitDemo = false;
        setFlyCamMode(true, true);
        flyCam.flyTo(p, instant);
      }
    },
    setCameraPose: (pos: [number, number, number], lookAt: [number, number, number]) => {
      ridingTrain = false;
      flyCam.orbitDemo = false;
      setFlyCamMode(true, true);
      flyCam.setLookAt(new THREE.Vector3(...pos), new THREE.Vector3(...lookAt));
    },
    setRideTrain: (ride: boolean) => {
      ridingTrain = ride;
      flyCam.orbitDemo = false;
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

  let lastWeaponState: WeaponHudState = {
    weapon: WEAPONS[weaponSystem.currentId],
    activeStickies: 0,
    crosshairSpread: 0,
    hitmarkerAlpha: 0,
    scoped: false,
    recoilKick: 0,
  };

  const tick = (now: number) => {
    requestAnimationFrame(tick);
    const rawDt = (now - lastTime) / 1000;
    lastTime = now;
    const dt = Math.min(WORLD.MAX_FRAME_DT, Math.max(0.0001, rawDt));

    if (rawDt > 0.001) {
      const instFps = Math.min(240, 1 / rawDt);
      smoothedFps = smoothedFps * 0.9 + instFps * 0.1;
    }

    // F1 toggles the Sandbox & 32-Vehicle Spawner panel cleanly (releases pointer lock when opened)
    if (input.wasPressedRaw('F1') && hud.isStarted()) {
      if (weaponWheel.isOpen) weaponWheel.close();
      hud.togglePanel();
      if (hud.isPanelOpen()) input.exitPointerLock();
    }
    if (input.wasPressedRaw('Escape') && hud.isPanelOpen()) {
      hud.togglePanel(false);
    }

    // KeyT: toggle riding the looping train
    if (input.wasPressed('KeyT') && hud.isStarted() && !hud.isPanelOpen()) {
      ridingTrain = !ridingTrain;
      flyCam.orbitDemo = false;
      hud.showToast(ridingTrain ? 'Riding the looping metro/freight train · Press T to exit' : 'Exited train');
    }

    // KeyG: detonate stickies if sticky is equipped & stickies > 0, otherwise toggle God Mode
    if (input.wasPressed('KeyG') && hud.isStarted() && !hud.isPanelOpen()) {
      if (weaponSystem.currentId === 'sticky' && weaponSystem.activeStickiesCount > 0) {
        const count = weaponSystem.detonateStickies();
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

    // KeyR: trigger ragdoll test (Space or auto-recovery restores upright)
    if (
      input.wasPressed('KeyR') &&
      hud.isStarted() &&
      !hud.isPanelOpen() &&
      !flyCamMode &&
      !ridingTrain
    ) {
      if (player.isRagdoll) {
        player.recoverRagdoll();
        hud.showToast('Recovered upright from ragdoll');
      } else {
        player.triggerRagdoll();
        hud.showToast('Ragdoll Physics Test · Press Space to recover');
      }
    }

    // Block gameplay controls while title screen or F1 panel is open
    input.uiBlocking = !hud.isStarted() || hud.isPanelOpen();

    // Tab hold opens radial WeaponWheel; releasing Tab closes & equips highlighted weapon
    const wantsWheel = hud.isStarted() && !hud.isPanelOpen() && input.isDownRaw('Tab');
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

    // Advance smooth day/night cycle
    if (!env.freezeTime) {
      env.timeOfDay = (env.timeOfDay + (dt / 60) * env.timeScale) % 24;
    }

    const canUseWeapons =
      hud.isStarted() &&
      !hud.isPanelOpen() &&
      !weaponWheel.isOpen &&
      !ridingTrain &&
      (flyCamMode || !player.isRagdoll);

    const stickyRmbDetonate =
      weaponSystem.currentId === 'sticky' && weaponSystem.activeStickiesCount > 0;
    const aiming = canUseWeapons && input.isMouseDown(2) && !stickyRmbDetonate;

    // Update active controller: Train Ride, Title Orbit/Fly-Cam, or Third-Person PlayerController
    if (ridingTrain) {
      const pose = railway.getRidePose(0);
      flyCam.setLookAt(pose.pos, pose.lookAt);
    } else if (!hud.isStarted() || flyCamMode) {
      flyCam.update(dt, input);
    } else {
      player.update(dt, input, camera, ocean, godMode, aiming, lastRecoilKick, true);
    }

    // Compute world muzzle position & update WeaponSystem (all 8 weapons + projectiles)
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

    // Subtle explosion camera shake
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

    // Crosshair hover label when aiming at a destructible prop
    let hoverLabel = '';
    if (canUseWeapons && !lastWeaponState.scoped) {
      const aimed = findAimedProp();
      if (aimed) {
        hoverLabel = PROP_LABELS[aimed.prop.kind];
      }
    }

    // Fixed-timestep Rapier3D physics (with ocean buoyancy & kinematic train)
    accumulator += dt;
    while (accumulator >= WORLD.FIXED_DT) {
      ocean.stepPhysics(WORLD.FIXED_DT);
      railway.stepPhysics(WORLD.FIXED_DT);
      physics.step(WORLD.FIXED_DT);
      accumulator -= WORLD.FIXED_DT;
    }

    // Sync spawned vehicle transforms & animate propellers/rotors/afterburners
    const pulseTime = now * 0.024;
    for (let i = 0; i < spawnedVehicles.length; i++) {
      const sv = spawnedVehicles[i];
      if (!sv.isBoat) {
        const t = sv.body.translation();
        const r = sv.body.rotation();
        sv.wrapper.position.set(t.x, t.y, t.z);
        sv.wrapper.quaternion.set(r.x, r.y, r.z, r.w);
      }
      const pivots = sv.asset.pivots;
      for (let p = 0; p < pivots.propellers.length; p++) {
        pivots.propellers[p].rotation.z += dt * 16;
      }
      if (pivots.rotorMain) {
        pivots.rotorMain.rotation.y += dt * 14;
      }
      if (pivots.rotorTail) {
        pivots.rotorTail.rotation.x += dt * 22;
      }
      for (let a = 0; a < pivots.afterburners.length; a++) {
        const s = 0.92 + Math.sin(pulseTime + a * 1.7) * 0.14;
        pivots.afterburners[a].scale.set(1, 1, s);
      }
    }

    // Update world systems & per-district atmospheric mood
    const activeDistrict = getDistrictAt(camera.position.x, camera.position.z);
    sky.applyDistrictMood(activeDistrict.fogTint, activeDistrict.nightMoodHex, dt);
    signals.update(dt);
    weather.update(dt, env, camera.position, sky, audio);
    sky.update(dt, env, camera.position, false);
    ocean.update(dt, sky, env.rainIntensity);
    city.update(dt, sky, vfx, camera.position);
    bridge.update(dt, sky);
    hubs.update(dt, sky);
    railway.update(dt, sky, camera.position);
    destructibles.update(dt, sky.nightFactor, signals, camera.position);
    vfx.update(dt, camera);
    post.update(env, sky);

    // Ambient ocean/rain/city audio
    const oceanProx = THREE.MathUtils.clamp(1 - (camera.position.x + 190) / 140, 0, 1);
    audio.updateContinuous(dt, {
      inVehicle: false,
      vehicleType: null,
      rpm: 0,
      throttle: 0,
      skid: 0,
      nitro: false,
      sirenLevel: 0,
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

    // Update HUD at ~20 Hz so sniper scope & hitmarker feel crisp without DOM churn
    hudAccum += dt;
    if (hudAccum >= 0.05) {
      const hudDt = hudAccum;
      hudAccum = 0;
      if (hud.isStarted()) {
        hud.setDistrict(activeDistrict);
      }
      const counts = destructibles.getCounts();
      const pSnap = player.getSnapshot();
      const useCamCoords = flyCamMode || ridingTrain || !hud.isStarted();
      const pos = useCamCoords ? camera.position : player.getPosition(tmpPlayerPos);
      const speed = useCamCoords ? flyCam.currentSpeed : pSnap.speed;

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
