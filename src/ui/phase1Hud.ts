import { CAMERA_PRESETS, type CameraPreset } from '../camera/flyCamera';
import type {
  AircraftId,
  GroundVehicleId,
  MilitaryBoatId,
  RosterVehicleId,
} from '../assets/types';
import type {
  EnvironmentState,
  GodModeState,
  GraphicsPreset,
  GraphicsSettings,
  WeaponSpec,
  WeatherType,
} from '../core/types';
import type { DistrictRegionInfo } from '../world/cityLayout';
import type { VehicleHudSnapshot } from '../vehicles/vehicleTypes';

export interface HudCallbacks {
  onStartExplore: () => void;
  onSetTime: (h: number) => void;
  onToggleFreezeTime: (freeze: boolean) => void;
  onSetWeather: (w: WeatherType) => void;
  onToggleAutoWeather: (auto: boolean) => void;
  onSetGraphicsPreset: (preset: GraphicsPreset) => void;
  onUpdateGraphics: (patch: Partial<GraphicsSettings>) => void;
  onFlyTo: (preset: CameraPreset) => void;
  onToggleMute: () => void;
  onTriggerDemoSmash: () => void;
  onToggleRideTrain: () => void;
  onUpdateGodMode: (patch: Partial<GodModeState>) => void;
  onToggleFlyCam: (enabled: boolean) => void;
  onSpawnVehicle: (id: RosterVehicleId) => void;
  onTriggerRagdoll: () => void;
}

export interface HudUpdateData {
  env: EnvironmentState;
  fps: number;
  drawCalls: number;
  triangles: number;
  pos: { x: number; y: number; z: number };
  speed: number;
  destroyed: number;
  totalProps: number;
  hoverLabel: string;
  health?: number;
  maxHealth?: number;
  stamina?: number;
  godMode?: GodModeState;
  weapon?: WeaponSpec;
  activeStickies?: number;
  scoped?: boolean;
  hitmarkerAlpha?: number;
  isRagdoll?: boolean;
  isSwimming?: boolean;
  flyCamMode?: boolean;
  vehicle?: VehicleHudSnapshot;
  interactPrompt?: string;
  ridingTrain?: boolean;
  trainView?: 'roof' | 'interior';
}

type SpawnerCategory = 'ground' | 'aircraft' | 'military' | 'boats';

interface SpawnerEntry<T extends RosterVehicleId = RosterVehicleId> {
  id: T;
  name: string;
}

const GROUND_VEHICLES: SpawnerEntry<GroundVehicleId>[] = [
  { id: 'hypercar', name: 'Apex Hypercar' },
  { id: 'supercar_v12', name: 'V12 Supercar' },
  { id: 'muscle_1969', name: '1969 Classic Muscle' },
  { id: 'pony_v8', name: 'V8 Pony Coupe' },
  { id: 'jdm_tuner', name: 'Widebody JDM Tuner' },
  { id: 'luxury_sedan', name: 'Luxury Sedan' },
  { id: 'hatchback', name: 'Hot Hatchback' },
  { id: 'sf_taxi', name: 'San Solis Taxi' },
  { id: 'luxury_suv', name: 'Luxury SUV' },
  { id: 'offroad_pickup', name: 'Lifted 4x4 Pickup' },
  { id: 'retro_van', name: 'Retro Surf Van' },
  { id: 'box_truck', name: 'Box Truck' },
  { id: 'semi_truck', name: 'Heavy Semi Tractor' },
  { id: 'city_bus', name: 'Transit Bus' },
  { id: 'sf_cable_car', name: 'SF Cable Car' },
  { id: 'police_cruiser', name: 'SFPD Cruiser' },
  { id: 'swat_van', name: 'Armored SWAT Van' },
  { id: 'fire_truck', name: 'SFFD Fire Truck' },
  { id: 'ambulance', name: 'EMS Ambulance' },
  { id: 'superbike', name: '1000cc Superbike' },
];

const AIRCRAFT_VEHICLES: SpawnerEntry<AircraftId>[] = [
  { id: 'stealth_fighter', name: 'Stealth Fighter' },
  { id: 'vtol_jumpjet', name: 'VTOL Jump Jet' },
  { id: 'carrier_fighter', name: 'Carrier Fighter' },
  { id: 'airliner', name: 'Commercial Airliner' },
  { id: 'business_jet', name: 'Luxury Business Jet' },
  { id: 'stunt_plane', name: 'Aerobatic Stunt Plane' },
  { id: 'cargo_turboprop', name: 'Cargo Turboprop' },
  { id: 'attack_heli', name: 'Attack Helicopter' },
];

const MILITARY_VEHICLES: SpawnerEntry<Extract<MilitaryBoatId, 'main_battle_tank' | 'military_humvee'>>[] = [
  { id: 'main_battle_tank', name: 'Main Battle Tank' },
  { id: 'military_humvee', name: 'Armored Humvee' },
];

const BOAT_VEHICLES: SpawnerEntry<Extract<MilitaryBoatId, 'powerboat' | 'luxury_yacht'>>[] = [
  { id: 'powerboat', name: 'Racing Powerboat' },
  { id: 'luxury_yacht', name: 'Luxury Motor Yacht' },
];

const SPAWNER_CATEGORIES: { id: SpawnerCategory; label: string; items: SpawnerEntry[] }[] = [
  { id: 'ground', label: `Ground (${GROUND_VEHICLES.length})`, items: GROUND_VEHICLES },
  { id: 'aircraft', label: `Aircraft (${AIRCRAFT_VEHICLES.length})`, items: AIRCRAFT_VEHICLES },
  { id: 'military', label: `Military (${MILITARY_VEHICLES.length})`, items: MILITARY_VEHICLES },
  { id: 'boats', label: `Boats (${BOAT_VEHICLES.length})`, items: BOAT_VEHICLES },
];

export function formatClock(hours: number): string {
  const hNorm = ((hours % 24) + 24) % 24;
  const h = Math.floor(hNorm);
  const m = Math.floor((hNorm - h) * 60);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export class Phase1Hud {
  private hudRoot: HTMLElement;
  private menuRoot: HTMLElement;
  private panelOpen = false;
  private started = false;

  private elClock!: HTMLElement;
  private elWeather!: HTMLElement;
  private elFps!: HTMLElement;
  private elStats!: HTMLElement;
  private elCoords!: HTMLElement;
  private elProps!: HTMLElement;
  private elCrosshair!: HTMLElement;
  private elCrosshairLabel!: HTMLElement;
  private elHitmarker!: HTMLElement;
  private elSniperScope!: HTMLElement;
  private elToast!: HTMLElement;
  private elPanel!: HTMLElement;
  private elTimeSlider!: HTMLInputElement;
  private elTimeReadout!: HTMLElement;
  private elFreeze!: HTMLInputElement;
  private elAutoWeather!: HTMLInputElement;
  private elMuteBtn!: HTMLButtonElement;
  private weatherBtns = new Map<WeatherType, HTMLButtonElement>();
  private presetBtns = new Map<GraphicsPreset, HTMLButtonElement>();
  private gfxChecks = new Map<string, HTMLInputElement>();
  private godChecks = new Map<keyof GodModeState, HTMLInputElement>();
  private elFlyCamToggle!: HTMLInputElement;
  private spawnerTabBtns = new Map<SpawnerCategory, HTMLButtonElement>();
  private elSpawnerGrid!: HTMLElement;
  private activeSpawnerCat: SpawnerCategory = 'ground';

  // Phase 3 Player HUD elements
  private elHealthFill!: HTMLElement;
  private elHealthText!: HTMLElement;
  private elStaminaFill!: HTMLElement;
  private elGodPill!: HTMLElement;
  private elStatePill!: HTMLElement;
  private elWeaponName!: HTMLElement;
  private elWeaponCat!: HTMLElement;
  private elWeaponAmmo!: HTMLElement;
  private elStickyCount!: HTMLElement;
  private elWeaponPill!: HTMLElement;
  private elControlsBar!: HTMLElement;

  // Phase 4 Vehicle Telemetry & Interact Prompt elements
  private elInteractPrompt!: HTMLElement;
  private elInteractPrefix!: HTMLElement;
  private elInteractKey!: HTMLElement;
  private elInteractText!: HTMLElement;
  private elVehicleHud!: HTMLElement;
  private elVehName!: HTMLElement;
  private elVehCam!: HTMLElement;
  private elVehSpeed!: HTMLElement;
  private elVehGear!: HTMLElement;
  private elVehRpmFill!: HTMLElement;
  private elVehNitroLabel!: HTMLElement;
  private elVehNitroFill!: HTMLElement;
  private elVehHpFill!: HTMLElement;
  private elVehHpText!: HTMLElement;
  private elVehDamageAlert!: HTMLElement;
  private elVehChipSiren!: HTMLElement;
  private elVehChipVtol!: HTMLElement;
  private elVehChipGear!: HTMLElement;
  private elVehChipAbs!: HTMLElement;
  private elVehChipDrift!: HTMLElement;
  private elVehChipAlt!: HTMLElement;
  private elVehChipThr!: HTMLElement;
  private elVehChipArmed!: HTMLElement;
  private lastControlsMode = '';
  private lastInteractPrompt = '';

  private elGfxDetail!: HTMLElement;
  private elDistrictBadge!: HTMLElement;
  private elDistrictName!: HTMLElement;
  private elDistrictSub!: HTMLElement;
  private lastDistrictId = '';
  private districtTimer = 0;
  private toastTimer = 0;

  constructor(
    private cb: HudCallbacks,
    env: EnvironmentState,
    gfx: GraphicsSettings,
    godMode: GodModeState
  ) {
    this.hudRoot = document.getElementById('hud-root')!;
    this.menuRoot = document.getElementById('menu-root')!;
    this.renderMarkup(env, gfx, godMode);
    this.bindEvents();
  }

  private renderMarkup(env: EnvironmentState, gfx: GraphicsSettings, godMode: GodModeState): void {
    const weathers: { id: WeatherType; label: string }[] = [
      { id: 'clear', label: 'Clear' },
      { id: 'overcast', label: 'Overcast' },
      { id: 'rain', label: 'Rain' },
      { id: 'storm', label: 'Storm' },
      { id: 'wet', label: 'Wet Roads' },
    ];

    this.hudRoot.innerHTML = `
      <div class="hud-top-left">
        <div class="brand-pill">
          <span class="brand-dot"></span>
          <span class="brand-name">SAN SOLIS</span>
          <span class="brand-tag">PHASE 4 · ALL VEHICLES</span>
        </div>
        <div class="toast-banner" id="hud-toast"></div>
      </div>

      <div class="hud-top-right">
        <div class="status-strip">
          <span id="hud-clock">${formatClock(env.timeOfDay)}</span>
          <span class="sep">•</span>
          <span id="hud-weather">${env.weather.toUpperCase()}</span>
          <span class="sep">•</span>
          <span id="hud-fps">-- FPS</span>
        </div>
        <div class="top-actions">
          <button class="icon-btn" id="btn-mute" title="Toggle Audio">🔊</button>
          <button class="pill-btn" id="btn-toggle-panel">Sandbox &amp; FX [F1]</button>
        </div>

        <div class="env-panel" id="env-panel">
          <div class="panel-section">
            <div class="section-head">
              <span>GOD MODE &amp; PLAYER</span>
              <span class="god-head-tag" id="god-head-status">${godMode.enabled ? 'ACTIVE' : 'OFF'}</span>
            </div>
            <label class="toggle-row god-master-row">
              <input type="checkbox" data-god="enabled" ${godMode.enabled ? 'checked' : ''} />
              <span><strong>God Mode [G]</strong></span>
            </label>
            <label class="toggle-row">
              <input type="checkbox" data-god="infiniteHealth" ${godMode.infiniteHealth ? 'checked' : ''} />
              <span>Infinite Health</span>
            </label>
            <label class="toggle-row">
              <input type="checkbox" data-god="infiniteStamina" ${godMode.infiniteStamina ? 'checked' : ''} />
              <span>Infinite Stamina</span>
            </label>
            <label class="toggle-row">
              <input type="checkbox" data-god="infiniteAmmo" ${godMode.infiniteAmmo ? 'checked' : ''} />
              <span>Infinite Ammo (No Reload)</span>
            </label>
            <label class="toggle-row">
              <input type="checkbox" data-god="superJump" ${godMode.superJump ? 'checked' : ''} />
              <span>Super-Jump</span>
            </label>
            <label class="toggle-row">
              <input type="checkbox" data-god="vehicleInvulnerability" ${godMode.vehicleInvulnerability ? 'checked' : ''} />
              <span>Vehicle Invulnerability</span>
            </label>
            <label class="toggle-row">
              <input type="checkbox" id="chk-flycam" />
              <span>Free-Roam Fly-Cam</span>
            </label>
            <button class="accent-btn ragdoll-btn" id="btn-ragdoll">Test Ragdoll [R]</button>
          </div>

          <div class="panel-section">
            <div class="section-head">
              <span>VEHICLE SPAWNER (32)</span>
              <span>INSTANT DROP</span>
            </div>
            <div class="spawner-tabs">
              ${SPAWNER_CATEGORIES.map(
                (cat) =>
                  `<button class="spawner-tab ${cat.id === this.activeSpawnerCat ? 'active' : ''}" data-spawner-tab="${cat.id}">${cat.label}</button>`
              ).join('')}
            </div>
            <div class="spawner-grid" id="spawner-grid"></div>
          </div>

          <div class="panel-section">
            <div class="section-head">
              <span>TIME OF DAY</span>
              <span id="time-readout">${formatClock(env.timeOfDay)}</span>
            </div>
            <input type="range" id="time-slider" min="0" max="24" step="0.05" value="${env.timeOfDay}" />
            <div class="btn-row">
              <button class="chip-btn" data-time="6.2">Dawn</button>
              <button class="chip-btn" data-time="14.5">Day</button>
              <button class="chip-btn" data-time="17.5">Sunset</button>
              <button class="chip-btn" data-time="22.5">Night</button>
            </div>
            <label class="toggle-row">
              <input type="checkbox" id="chk-freeze" ${env.freezeTime ? 'checked' : ''} />
              <span>Freeze Day/Night Cycle</span>
            </label>
          </div>

          <div class="panel-section">
            <div class="section-head"><span>WEATHER &amp; WET ROADS</span></div>
            <div class="btn-grid">
              ${weathers.map((w) => `<button class="chip-btn" data-weather="${w.id}">${w.label}</button>`).join('')}
            </div>
            <label class="toggle-row">
              <input type="checkbox" id="chk-auto-weather" ${env.autoWeather ? 'checked' : ''} />
              <span>Dynamic Rain Showers</span>
            </label>
          </div>

          <div class="panel-section">
            <div class="section-head"><span>DISTRICTS (QUICK FLY)</span></div>
            <div class="btn-grid">
              ${CAMERA_PRESETS.map((p) => `<button class="chip-btn" data-preset="${p.id}">${p.label}</button>`).join('')}
            </div>
          </div>

          <div class="panel-section">
            <div class="section-head">
              <span>GRAPHICS PRESET (M4 MAX / MAC)</span>
              <span id="gfx-detail">${gfx.shadowMapSize}px · ${gfx.anisotropy}x AF</span>
            </div>
            <div class="btn-row">
              <button class="chip-btn" data-gfx-preset="low">Low</button>
              <button class="chip-btn" data-gfx-preset="medium">Med</button>
              <button class="chip-btn" data-gfx-preset="high">High</button>
              <button class="chip-btn" data-gfx-preset="ultra">Ultra</button>
            </div>
            <label class="toggle-row"><input type="checkbox" data-gfx="ssao" ${gfx.ssao ? 'checked' : ''} /><span>SSAO Ambient Occlusion</span></label>
            <label class="toggle-row"><input type="checkbox" data-gfx="bloom" ${gfx.bloom ? 'checked' : ''} /><span>Unreal Bloom</span></label>
            <label class="toggle-row"><input type="checkbox" data-gfx="volumetricFog" ${gfx.volumetricFog ? 'checked' : ''} /><span>Volumetric Height Fog</span></label>
            <label class="toggle-row"><input type="checkbox" data-gfx="shadows" ${gfx.shadows ? 'checked' : ''} /><span>PCF Soft Shadows</span></label>
          </div>

          <div class="panel-section">
            <div class="section-head">
              <span>DESTRUCTIBLE PROPS</span>
              <span id="hud-props">0 / 0</span>
            </div>
            <button class="accent-btn" id="btn-ride-train">Ride Looping Train [T]</button>
            <button class="accent-btn" id="btn-demo-smash">Test Nearby Props (Smash)</button>
            <div class="mini-stats" id="hud-stats">Draw calls: -- · Tris: --</div>
          </div>
        </div>
      </div>

      <div class="sniper-scope" id="sniper-scope">
        <div class="scope-vignette"></div>
        <div class="scope-ring">
          <div class="scope-line-h"></div>
          <div class="scope-line-v"></div>
          <div class="scope-mil-h">
            <span></span><span></span><span></span><span></span>
            <span></span><span></span><span></span><span></span>
          </div>
          <div class="scope-mil-v">
            <span></span><span></span><span></span><span></span>
            <span></span><span></span><span></span><span></span>
          </div>
          <div class="scope-center-dot"></div>
        </div>
        <div class="scope-readout">.50 BMG · 4.0× OPTIC</div>
      </div>

      <div class="crosshair" id="hud-crosshair">
        <div class="ch-dot"></div>
        <div class="ch-ring"></div>
        <div class="ch-hitmarker" id="hud-hitmarker">
          <span class="hm-arm hm-tl"></span>
          <span class="hm-arm hm-tr"></span>
          <span class="hm-arm hm-bl"></span>
          <span class="hm-arm hm-br"></span>
        </div>
        <div class="ch-label" id="hud-crosshair-label"></div>
      </div>

      <div class="player-hud" id="player-hud">
        <div class="player-pills-row">
          <span class="god-mode-pill ${godMode.enabled ? 'active' : ''}" id="hud-god-pill">GOD MODE</span>
          <span class="player-state-pill" id="hud-state-pill"></span>
        </div>
        <div class="vitals-card">
          <div class="vital-row">
            <span class="vital-label">HP</span>
            <div class="vital-track"><div class="vital-fill health" id="hud-health-fill" style="width:100%"></div></div>
            <span class="vital-num" id="hud-health-text">100</span>
          </div>
          <div class="vital-row">
            <span class="vital-label">ST</span>
            <div class="vital-track"><div class="vital-fill stamina" id="hud-stamina-fill" style="width:100%"></div></div>
          </div>
        </div>
        <div class="weapon-pill" id="hud-weapon-pill">
          <div class="weapon-pill-top">
            <span class="weapon-pill-cat" id="hud-weapon-cat">HANDGUN</span>
            <span class="weapon-pill-sticky" id="hud-sticky-count"></span>
          </div>
          <div class="weapon-pill-bottom">
            <span class="weapon-pill-name" id="hud-weapon-name">Heavy Pistol</span>
            <span class="weapon-pill-ammo" id="hud-weapon-ammo">∞</span>
          </div>
        </div>
      </div>

      <div class="interact-prompt" id="hud-interact-prompt">
        <span class="interact-prefix" id="hud-interact-prefix">Press</span>
        <kbd class="interact-key" id="hud-interact-key">E</kbd>
        <span class="interact-text" id="hud-interact-text"></span>
      </div>

      <div class="vehicle-hud" id="vehicle-hud">
        <div class="veh-head">
          <span class="veh-name" id="veh-name">APEX HYPERCAR</span>
          <span class="veh-cam-tag" id="veh-cam">CHASE</span>
        </div>
        <div class="veh-speed-row">
          <div class="veh-speed-block">
            <span class="veh-speed-num" id="veh-speed">0</span>
            <span class="veh-speed-unit">KM/H</span>
          </div>
          <div class="veh-gear-badge" id="veh-gear">N</div>
        </div>
        <div class="veh-bars">
          <div class="veh-bar-row">
            <span class="veh-bar-label">RPM</span>
            <div class="veh-bar-track"><div class="veh-bar-fill rpm" id="veh-rpm-fill" style="width:12%"></div></div>
          </div>
          <div class="veh-bar-row">
            <span class="veh-bar-label" id="veh-nitro-label">NOS</span>
            <div class="veh-bar-track"><div class="veh-bar-fill nitro" id="veh-nitro-fill" style="width:100%"></div></div>
          </div>
          <div class="veh-bar-row">
            <span class="veh-bar-label">HULL</span>
            <div class="veh-bar-track"><div class="veh-bar-fill hull" id="veh-hp-fill" style="width:100%"></div></div>
            <span class="veh-bar-val" id="veh-hp-text">100%</span>
          </div>
        </div>
        <div class="veh-damage-alert" id="veh-damage-alert"></div>
        <div class="veh-chips">
          <span class="veh-chip chip-siren" id="veh-chip-siren">SIREN</span>
          <span class="veh-chip chip-vtol" id="veh-chip-vtol">VTOL</span>
          <span class="veh-chip chip-gear" id="veh-chip-gear">GEAR DN</span>
          <span class="veh-chip chip-alt" id="veh-chip-alt">ALT 0m</span>
          <span class="veh-chip chip-thr" id="veh-chip-thr">THR 0%</span>
          <span class="veh-chip chip-abs" id="veh-chip-abs">ABS</span>
          <span class="veh-chip chip-drift" id="veh-chip-drift">DRIFT</span>
          <span class="veh-chip chip-armed" id="veh-chip-armed">ARMED</span>
        </div>
      </div>

      <div class="district-badge" id="hud-district-badge">
        <div class="district-name" id="hud-district-name">FINANCIAL DISTRICT</div>
        <div class="district-sub" id="hud-district-sub">Downtown Skyline · Market St</div>
      </div>

      <div class="hud-bottom">
        <div class="controls-bar" id="hud-controls-bar">
          <span><kbd>WASD</kbd> Move</span>
          <span><kbd>Shift</kbd> Sprint</span>
          <span><kbd>Space</kbd> Jump</span>
          <span><kbd>E</kbd> Enter</span>
          <span><kbd>Tab</kbd> Weapons</span>
          <span><kbd>LMB</kbd>/<kbd>RMB</kbd> Fire/Aim</span>
          <span><kbd>G</kbd> God Mode</span>
          <span><kbd>T</kbd> Train</span>
          <span><kbd>F1</kbd> Sandbox</span>
        </div>
        <div class="coords-pill" id="hud-coords">X 0 · Y 0 · Z 0</div>
      </div>
    `;

    this.menuRoot.innerHTML = `
      <div class="title-overlay" id="title-overlay">
        <div class="title-card">
          <div class="title-kicker">THREE.JS · RAPIER3D · PHASE 4 ALL VEHICLES</div>
          <h1 class="title-heading">SAN SOLIS</h1>
          <p class="title-sub">
            Open-world San Francisco coastal metropolis with 32 drivable &amp; flyable vehicles
            (ground cars, supersonic jets, VTOL, attack heli, tank, Humvee &amp; boats),
            rideable looping train, 8-weapon radial arsenal, and God Mode sandbox.
          </p>
          <div class="title-districts">
            <span>Golden Gate Bridge</span>
            <span>Financial District</span>
            <span>Market St Storefronts</span>
            <span>Chinatown &amp; Alleys</span>
            <span>Painted Ladies Hills</span>
            <span>SFO Intl Airport</span>
            <span>Container Port</span>
            <span>Fort Solis Air Base</span>
            <span>Marin &amp; Wine Country</span>
          </div>
          <button class="play-btn" id="btn-play">ENTER SANDBOX</button>
          <div class="title-hint">WASD to move · Press E to enter vehicles or train · Tab for Weapons · F1 for 32-Vehicle Spawner</div>
        </div>
      </div>
    `;

    this.elClock = document.getElementById('hud-clock')!;
    this.elWeather = document.getElementById('hud-weather')!;
    this.elFps = document.getElementById('hud-fps')!;
    this.elStats = document.getElementById('hud-stats')!;
    this.elCoords = document.getElementById('hud-coords')!;
    this.elProps = document.getElementById('hud-props')!;
    this.elCrosshair = document.getElementById('hud-crosshair')!;
    this.elCrosshairLabel = document.getElementById('hud-crosshair-label')!;
    this.elHitmarker = document.getElementById('hud-hitmarker')!;
    this.elSniperScope = document.getElementById('sniper-scope')!;
    this.elToast = document.getElementById('hud-toast')!;
    this.elPanel = document.getElementById('env-panel')!;
    this.elTimeSlider = document.getElementById('time-slider') as HTMLInputElement;
    this.elTimeReadout = document.getElementById('time-readout')!;
    this.elFreeze = document.getElementById('chk-freeze') as HTMLInputElement;
    this.elAutoWeather = document.getElementById('chk-auto-weather') as HTMLInputElement;
    this.elMuteBtn = document.getElementById('btn-mute') as HTMLButtonElement;
    this.elGfxDetail = document.getElementById('gfx-detail')!;
    this.elDistrictBadge = document.getElementById('hud-district-badge')!;
    this.elDistrictName = document.getElementById('hud-district-name')!;
    this.elDistrictSub = document.getElementById('hud-district-sub')!;
    this.elFlyCamToggle = document.getElementById('chk-flycam') as HTMLInputElement;
    this.elSpawnerGrid = document.getElementById('spawner-grid')!;

    this.elHealthFill = document.getElementById('hud-health-fill')!;
    this.elHealthText = document.getElementById('hud-health-text')!;
    this.elStaminaFill = document.getElementById('hud-stamina-fill')!;
    this.elGodPill = document.getElementById('hud-god-pill')!;
    this.elStatePill = document.getElementById('hud-state-pill')!;
    this.elWeaponName = document.getElementById('hud-weapon-name')!;
    this.elWeaponCat = document.getElementById('hud-weapon-cat')!;
    this.elWeaponAmmo = document.getElementById('hud-weapon-ammo')!;
    this.elStickyCount = document.getElementById('hud-sticky-count')!;
    this.elWeaponPill = document.getElementById('hud-weapon-pill')!;
    this.elControlsBar = document.getElementById('hud-controls-bar')!;

    this.elInteractPrompt = document.getElementById('hud-interact-prompt')!;
    this.elInteractPrefix = document.getElementById('hud-interact-prefix')!;
    this.elInteractKey = document.getElementById('hud-interact-key')!;
    this.elInteractText = document.getElementById('hud-interact-text')!;
    this.elVehicleHud = document.getElementById('vehicle-hud')!;
    this.elVehName = document.getElementById('veh-name')!;
    this.elVehCam = document.getElementById('veh-cam')!;
    this.elVehSpeed = document.getElementById('veh-speed')!;
    this.elVehGear = document.getElementById('veh-gear')!;
    this.elVehRpmFill = document.getElementById('veh-rpm-fill')!;
    this.elVehNitroLabel = document.getElementById('veh-nitro-label')!;
    this.elVehNitroFill = document.getElementById('veh-nitro-fill')!;
    this.elVehHpFill = document.getElementById('veh-hp-fill')!;
    this.elVehHpText = document.getElementById('veh-hp-text')!;
    this.elVehDamageAlert = document.getElementById('veh-damage-alert')!;
    this.elVehChipSiren = document.getElementById('veh-chip-siren')!;
    this.elVehChipVtol = document.getElementById('veh-chip-vtol')!;
    this.elVehChipGear = document.getElementById('veh-chip-gear')!;
    this.elVehChipAbs = document.getElementById('veh-chip-abs')!;
    this.elVehChipDrift = document.getElementById('veh-chip-drift')!;
    this.elVehChipAlt = document.getElementById('veh-chip-alt')!;
    this.elVehChipThr = document.getElementById('veh-chip-thr')!;
    this.elVehChipArmed = document.getElementById('veh-chip-armed')!;

    this.hudRoot.querySelectorAll<HTMLButtonElement>('[data-weather]').forEach((btn) => {
      this.weatherBtns.set(btn.dataset.weather as WeatherType, btn);
    });
    this.hudRoot.querySelectorAll<HTMLButtonElement>('[data-gfx-preset]').forEach((btn) => {
      this.presetBtns.set(btn.dataset.gfxPreset as GraphicsPreset, btn);
    });
    this.hudRoot.querySelectorAll<HTMLInputElement>('[data-gfx]').forEach((chk) => {
      this.gfxChecks.set(chk.dataset.gfx!, chk);
    });
    this.hudRoot.querySelectorAll<HTMLInputElement>('[data-god]').forEach((chk) => {
      this.godChecks.set(chk.dataset.god as keyof GodModeState, chk);
    });
    this.hudRoot.querySelectorAll<HTMLButtonElement>('[data-spawner-tab]').forEach((btn) => {
      this.spawnerTabBtns.set(btn.dataset.spawnerTab as SpawnerCategory, btn);
    });

    this.renderSpawnerGrid(this.activeSpawnerCat);
    this.syncEnvControls(env);
    this.syncGraphicsControls(gfx);
    this.syncGodModeControls(godMode);
  }

  private renderSpawnerGrid(cat: SpawnerCategory): void {
    this.activeSpawnerCat = cat;
    this.spawnerTabBtns.forEach((btn, id) => {
      btn.classList.toggle('active', id === cat);
    });

    const group = SPAWNER_CATEGORIES.find((c) => c.id === cat) ?? SPAWNER_CATEGORIES[0];
    this.elSpawnerGrid.innerHTML = group.items
      .map(
        (v) =>
          `<button class="chip-btn spawner-item" data-spawn-vehicle="${v.id}" title="Spawn ${v.name}">${v.name}</button>`
      )
      .join('');

    this.elSpawnerGrid.querySelectorAll<HTMLButtonElement>('[data-spawn-vehicle]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.spawnVehicle as RosterVehicleId;
        this.cb.onSpawnVehicle(id);
      });
    });
  }

  private bindEvents(): void {
    document.getElementById('btn-play')?.addEventListener('click', () => {
      this.start();
    });

    document.getElementById('btn-toggle-panel')?.addEventListener('click', () => {
      this.togglePanel();
    });

    this.elMuteBtn.addEventListener('click', () => {
      this.cb.onToggleMute();
    });

    this.elTimeSlider.addEventListener('input', () => {
      const v = parseFloat(this.elTimeSlider.value);
      this.elTimeReadout.textContent = formatClock(v);
      this.cb.onSetTime(v);
    });

    this.elFreeze.addEventListener('change', () => {
      this.cb.onToggleFreezeTime(this.elFreeze.checked);
    });

    this.elAutoWeather.addEventListener('change', () => {
      this.cb.onToggleAutoWeather(this.elAutoWeather.checked);
    });

    this.hudRoot.querySelectorAll<HTMLButtonElement>('[data-time]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const t = parseFloat(btn.dataset.time!);
        this.elTimeSlider.value = String(t);
        this.elTimeReadout.textContent = formatClock(t);
        this.cb.onSetTime(t);
      });
    });

    this.hudRoot.querySelectorAll<HTMLButtonElement>('[data-weather]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.cb.onSetWeather(btn.dataset.weather as WeatherType);
      });
    });

    this.hudRoot.querySelectorAll<HTMLButtonElement>('[data-preset]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const preset = CAMERA_PRESETS.find((p) => p.id === btn.dataset.preset);
        if (preset) this.cb.onFlyTo(preset);
      });
    });

    this.hudRoot.querySelectorAll<HTMLButtonElement>('[data-gfx-preset]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.cb.onSetGraphicsPreset(btn.dataset.gfxPreset as GraphicsPreset);
      });
    });

    this.hudRoot.querySelectorAll<HTMLInputElement>('[data-gfx]').forEach((chk) => {
      chk.addEventListener('change', () => {
        const key = chk.dataset.gfx as keyof GraphicsSettings;
        this.cb.onUpdateGraphics({ [key]: chk.checked });
      });
    });

    this.godChecks.forEach((chk, key) => {
      chk.addEventListener('change', () => {
        this.cb.onUpdateGodMode({ [key]: chk.checked });
      });
    });

    this.elFlyCamToggle.addEventListener('change', () => {
      this.cb.onToggleFlyCam(this.elFlyCamToggle.checked);
    });

    document.getElementById('btn-ragdoll')?.addEventListener('click', () => {
      this.cb.onTriggerRagdoll();
    });

    this.spawnerTabBtns.forEach((btn, cat) => {
      btn.addEventListener('click', () => {
        this.renderSpawnerGrid(cat);
      });
    });

    document.getElementById('btn-demo-smash')?.addEventListener('click', () => {
      this.cb.onTriggerDemoSmash();
    });

    document.getElementById('btn-ride-train')?.addEventListener('click', () => {
      this.cb.onToggleRideTrain();
    });
  }

  public start(): void {
    if (this.started) return;
    this.started = true;
    const overlay = document.getElementById('title-overlay');
    if (overlay) {
      overlay.classList.add('hidden');
    }
    this.elCrosshair.classList.add('visible');
    this.cb.onStartExplore();
  }

  public isStarted(): boolean {
    return this.started;
  }

  public isPanelOpen(): boolean {
    return this.panelOpen;
  }

  public togglePanel(force?: boolean): void {
    this.panelOpen = force !== undefined ? force : !this.panelOpen;
    this.elPanel.classList.toggle('open', this.panelOpen);
  }

  public setMuted(muted: boolean): void {
    this.elMuteBtn.textContent = muted ? '🔇' : '🔊';
  }

  public showToast(msg: string, duration = 2.6): void {
    this.elToast.textContent = msg;
    this.elToast.classList.add('visible');
    this.toastTimer = duration;
  }

  public setDistrict(district: DistrictRegionInfo): void {
    if (district.id === this.lastDistrictId) return;
    this.lastDistrictId = district.id;
    this.elDistrictName.textContent = district.name;
    this.elDistrictSub.textContent = district.subtitle;
    this.elDistrictBadge.style.borderRightColor = district.accentHex;
    this.elDistrictBadge.classList.add('visible');
    this.districtTimer = 3.4;
  }

  public syncEnvControls(env: EnvironmentState): void {
    if (document.activeElement !== this.elTimeSlider) {
      this.elTimeSlider.value = env.timeOfDay.toFixed(2);
    }
    this.elTimeReadout.textContent = formatClock(env.timeOfDay);
    this.elFreeze.checked = env.freezeTime;
    this.elAutoWeather.checked = env.autoWeather;
    this.weatherBtns.forEach((btn, id) => {
      btn.classList.toggle('active', id === env.weather);
    });
  }

  public syncGraphicsControls(gfx: GraphicsSettings): void {
    this.presetBtns.forEach((btn, id) => {
      btn.classList.toggle('active', id === gfx.preset);
    });
    (['ssao', 'bloom', 'volumetricFog', 'shadows'] as const).forEach((k) => {
      const el = this.gfxChecks.get(k);
      if (el) el.checked = gfx[k];
    });
    if (this.elGfxDetail) {
      this.elGfxDetail.textContent = `${gfx.shadowMapSize}px · ${gfx.anisotropy}x AF · ${gfx.pixelRatioCap}x DPR`;
    }
  }

  public syncGodModeControls(godMode: GodModeState): void {
    (
      [
        'enabled',
        'infiniteHealth',
        'infiniteStamina',
        'infiniteAmmo',
        'superJump',
        'vehicleInvulnerability',
      ] as const
    ).forEach((k) => {
      const el = this.godChecks.get(k);
      if (el) el.checked = godMode[k];
    });
    const headStatus = document.getElementById('god-head-status');
    if (headStatus) {
      headStatus.textContent = godMode.enabled ? 'ACTIVE' : 'OFF';
      headStatus.classList.toggle('active', godMode.enabled);
    }
    this.elGodPill.classList.toggle('active', godMode.enabled);
  }

  public syncFlyCamToggle(enabled: boolean): void {
    this.elFlyCamToggle.checked = enabled;
  }

  private updateControlsBar(mode: string): void {
    if (mode === this.lastControlsMode) return;
    this.lastControlsMode = mode;
    let html: string;
    switch (mode) {
      case 'ground_siren':
        html =
          '<span><kbd>WASD</kbd> Drive</span>' +
          '<span><kbd>Space</kbd> Drift</span>' +
          '<span><kbd>Shift</kbd> Nitro</span>' +
          '<span><kbd>H</kbd>/<kbd>Q</kbd> Siren</span>' +
          '<span><kbd>L</kbd> Lights</span>' +
          '<span><kbd>V</kbd> Camera</span>' +
          '<span><kbd>E</kbd> Exit</span>' +
          '<span><kbd>F1</kbd> Sandbox</span>';
        break;
      case 'ground':
        html =
          '<span><kbd>WASD</kbd> Drive</span>' +
          '<span><kbd>Space</kbd> Drift</span>' +
          '<span><kbd>Shift</kbd> Nitro</span>' +
          '<span><kbd>L</kbd> Lights</span>' +
          '<span><kbd>V</kbd> Camera</span>' +
          '<span><kbd>E</kbd> Exit</span>' +
          '<span><kbd>F1</kbd> Sandbox</span>';
        break;
      case 'aircraft_vtol':
        html =
          '<span><kbd>W</kbd>/<kbd>S</kbd> Thr/Lift</span>' +
          '<span><kbd>A</kbd>/<kbd>D</kbd> Yaw</span>' +
          '<span><kbd>Arrows</kbd>/Mouse Pitch &amp; Roll</span>' +
          '<span><kbd>Shift</kbd> Afterburner</span>' +
          '<span><kbd>H</kbd> VTOL</span>' +
          '<span><kbd>G</kbd> Gear</span>' +
          '<span><kbd>LMB</kbd>/<kbd>RMB</kbd> Weapons</span>' +
          '<span><kbd>V</kbd> Cam</span>' +
          '<span><kbd>E</kbd> Exit</span>';
        break;
      case 'aircraft_armed':
        html =
          '<span><kbd>W</kbd>/<kbd>S</kbd> Throttle</span>' +
          '<span><kbd>A</kbd>/<kbd>D</kbd> Yaw</span>' +
          '<span><kbd>Arrows</kbd>/Mouse Pitch &amp; Roll</span>' +
          '<span><kbd>Shift</kbd> Afterburner</span>' +
          '<span><kbd>G</kbd> Gear</span>' +
          '<span><kbd>LMB</kbd>/<kbd>RMB</kbd> Weapons</span>' +
          '<span><kbd>V</kbd> Cam</span>' +
          '<span><kbd>E</kbd> Exit</span>';
        break;
      case 'aircraft':
        html =
          '<span><kbd>W</kbd>/<kbd>S</kbd> Throttle</span>' +
          '<span><kbd>A</kbd>/<kbd>D</kbd> Yaw</span>' +
          '<span><kbd>Arrows</kbd>/Mouse Pitch &amp; Roll</span>' +
          '<span><kbd>Shift</kbd> Boost</span>' +
          '<span><kbd>G</kbd> Gear</span>' +
          '<span><kbd>V</kbd> Camera</span>' +
          '<span><kbd>E</kbd> Exit</span>' +
          '<span><kbd>F1</kbd> Sandbox</span>';
        break;
      case 'military':
        html =
          '<span><kbd>WASD</kbd> Drive</span>' +
          '<span>Mouse Aim Turret</span>' +
          '<span><kbd>LMB</kbd> Fire</span>' +
          '<span><kbd>Shift</kbd> Boost</span>' +
          '<span><kbd>Space</kbd> Brake</span>' +
          '<span><kbd>L</kbd> Lights</span>' +
          '<span><kbd>V</kbd> Camera</span>' +
          '<span><kbd>E</kbd> Exit</span>';
        break;
      case 'boat':
        html =
          '<span><kbd>WASD</kbd> Throttle/Steer</span>' +
          '<span><kbd>Shift</kbd> Boost</span>' +
          '<span><kbd>Space</kbd> Brake</span>' +
          '<span><kbd>L</kbd> Lights</span>' +
          '<span><kbd>V</kbd> Camera</span>' +
          '<span><kbd>E</kbd> Exit</span>' +
          '<span><kbd>F1</kbd> Sandbox</span>';
        break;
      case 'train':
        html =
          '<span><kbd>V</kbd> Roof/Interior View</span>' +
          '<span><kbd>E</kbd>/<kbd>T</kbd> Exit Train</span>' +
          '<span><kbd>F1</kbd> Sandbox</span>';
        break;
      case 'flycam':
        html =
          '<span><kbd>WASD</kbd> Fly</span>' +
          '<span><kbd>E</kbd>/<kbd>Q</kbd> Up/Down</span>' +
          '<span><kbd>Shift</kbd> Turbo</span>' +
          '<span>Scroll Speed</span>' +
          '<span><kbd>LMB</kbd> Fire</span>' +
          '<span><kbd>F1</kbd> Sandbox</span>';
        break;
      default:
        html =
          '<span><kbd>WASD</kbd> Move</span>' +
          '<span><kbd>Shift</kbd> Sprint</span>' +
          '<span><kbd>Space</kbd> Jump</span>' +
          '<span><kbd>E</kbd> Enter</span>' +
          '<span><kbd>Tab</kbd> Weapons</span>' +
          '<span><kbd>LMB</kbd>/<kbd>RMB</kbd> Fire/Aim</span>' +
          '<span><kbd>G</kbd> God Mode</span>' +
          '<span><kbd>T</kbd> Train</span>' +
          '<span><kbd>F1</kbd> Sandbox</span>';
        break;
    }
    this.elControlsBar.innerHTML = html;
  }

  public update(dt: number, data: HudUpdateData): void {
    const veh = data.vehicle;
    const inVehicle = Boolean(veh?.inVehicle);
    const ridingTrain = Boolean(data.ridingTrain);

    this.elClock.textContent = formatClock(data.env.timeOfDay);
    this.elWeather.textContent = data.env.weather === 'wet' ? 'WET ROADS' : data.env.weather.toUpperCase();
    this.elFps.textContent = `${Math.round(data.fps)} FPS`;
    const speedReadout = inVehicle && veh ? `${Math.round(veh.speedKmh)} km/h` : `${Math.round(data.speed)} m/s`;
    this.elCoords.textContent = `X ${Math.round(data.pos.x)} · Y ${Math.round(data.pos.y)} · Z ${Math.round(data.pos.z)} · ${speedReadout}`;
    this.elProps.textContent = `${data.destroyed} / ${data.totalProps}`;
    this.elStats.textContent = `Draw calls: ${data.drawCalls} · Tris: ${(data.triangles / 1000).toFixed(0)}k · Wetness: ${Math.round(data.env.wetness * 100)}%`;

    // Crosshair target label & visibility (keep reticle for armed vehicles, hide for unarmed driving/train)
    if (data.hoverLabel && !inVehicle && !ridingTrain) {
      this.elCrosshair.classList.add('targeted');
      this.elCrosshairLabel.textContent = data.hoverLabel;
    } else {
      this.elCrosshair.classList.remove('targeted');
      this.elCrosshairLabel.textContent = '';
    }
    const hideCrosshair = ridingTrain || (inVehicle && !veh?.hasWeapons);
    this.elCrosshair.classList.toggle('vehicle-hidden', hideCrosshair);

    // Sniper Scope overlay
    const scoped = Boolean(data.scoped) && !inVehicle && !ridingTrain;
    this.elSniperScope.classList.toggle('active', scoped);
    this.elCrosshair.classList.toggle('scoped-hidden', scoped);

    // Hitmarker flash
    const hmAlpha = data.hitmarkerAlpha ?? 0;
    if (hmAlpha > 0.05) {
      this.elHitmarker.style.opacity = String(Math.min(1, hmAlpha));
      this.elHitmarker.classList.add('active');
    } else {
      this.elHitmarker.style.opacity = '0';
      this.elHitmarker.classList.remove('active');
    }

    // Phase 3 Health & Stamina bars
    if (data.health !== undefined) {
      const maxHp = Math.max(1, data.maxHealth ?? 100);
      const pct = Math.max(0, Math.min(100, (data.health / maxHp) * 100));
      this.elHealthFill.style.width = `${pct.toFixed(1)}%`;
      this.elHealthText.textContent = `${Math.round(data.health)}`;
    }
    if (data.stamina !== undefined) {
      const stPct = Math.max(0, Math.min(100, data.stamina));
      this.elStaminaFill.style.width = `${stPct.toFixed(1)}%`;
    }

    // God mode & state pills
    if (data.godMode) {
      this.elGodPill.classList.toggle('active', data.godMode.enabled);
    }

    let stateLabel = '';
    if (data.flyCamMode) stateLabel = 'FLY-CAM';
    else if (ridingTrain) stateLabel = data.trainView === 'interior' ? 'TRAIN · INTERIOR' : 'TRAIN · ROOF';
    else if (inVehicle && veh) stateLabel = veh.domain === 'aircraft' ? 'IN FLIGHT' : veh.domain === 'boat' ? 'AT HELM' : 'DRIVING';
    else if (data.isRagdoll) stateLabel = 'RAGDOLL';
    else if (data.isSwimming) stateLabel = 'SWIMMING';
    if (stateLabel) {
      this.elStatePill.textContent = stateLabel;
      this.elStatePill.classList.add('visible');
    } else {
      this.elStatePill.classList.remove('visible');
    }

    // Active Weapon pill (hidden while piloting/driving a vehicle or riding train)
    this.elWeaponPill.classList.toggle('hidden-in-vehicle', inVehicle || ridingTrain);
    if (data.weapon) {
      this.elWeaponName.textContent = data.weapon.name;
      this.elWeaponCat.textContent = data.weapon.category;
      this.elWeaponAmmo.textContent = '∞';
    }
    const stickies = data.activeStickies ?? 0;
    if (stickies > 0) {
      this.elStickyCount.textContent = `C4 ×${stickies} [RMB]`;
      this.elStickyCount.classList.add('visible');
    } else {
      this.elStickyCount.textContent = '';
      this.elStickyCount.classList.remove('visible');
    }

    // Phase 4 Interact Prompt pill
    const prompt = this.started && !this.panelOpen ? (data.interactPrompt ?? '') : '';
    if (prompt !== this.lastInteractPrompt) {
      this.lastInteractPrompt = prompt;
      if (prompt) {
        const pressMatch = /^Press\s+([A-Z0-9]+)\s+(.*)$/i.exec(prompt);
        const bracketMatch = /^\[([A-Z0-9]+)\]\s+(.*)$/i.exec(prompt);
        if (pressMatch) {
          this.elInteractPrefix.textContent = 'Press';
          this.elInteractPrefix.style.display = '';
          this.elInteractKey.textContent = pressMatch[1].toUpperCase();
          this.elInteractKey.style.display = '';
          this.elInteractText.textContent = pressMatch[2];
        } else if (bracketMatch) {
          this.elInteractPrefix.style.display = 'none';
          this.elInteractKey.textContent = bracketMatch[1].toUpperCase();
          this.elInteractKey.style.display = '';
          this.elInteractText.textContent = bracketMatch[2];
        } else {
          this.elInteractPrefix.style.display = 'none';
          this.elInteractKey.style.display = 'none';
          this.elInteractText.textContent = prompt;
        }
        this.elInteractPrompt.classList.add('visible');
      } else {
        this.elInteractPrompt.classList.remove('visible');
      }
    }

    // Phase 4 Vehicle Telemetry Cluster (bottom-right)
    this.elVehicleHud.classList.toggle('visible', inVehicle);
    this.elDistrictBadge.classList.toggle('vehicle-active', inVehicle);
    if (inVehicle && veh) {
      this.elVehName.textContent = veh.name.toUpperCase();
      this.elVehCam.textContent = veh.cameraMode.toUpperCase();
      this.elVehSpeed.textContent = String(Math.round(Math.max(0, veh.speedKmh)));
      this.elVehGear.textContent = veh.gear;
      this.elVehGear.classList.toggle('reverse', veh.gear === 'R');

      const rpmPct = Math.max(0, Math.min(100, veh.rpm * 100));
      this.elVehRpmFill.style.width = `${rpmPct.toFixed(1)}%`;
      this.elVehRpmFill.classList.toggle('redline', veh.rpm >= 0.85);

      const isAir = veh.domain === 'aircraft';
      this.elVehNitroLabel.textContent = isAir ? 'AB' : 'NOS';
      const nitroPct = Math.max(0, Math.min(100, veh.nitro * 100));
      this.elVehNitroFill.style.width = `${nitroPct.toFixed(1)}%`;
      this.elVehNitroFill.classList.toggle('boosting', veh.isBoosting);

      const hpPct = Math.max(0, Math.min(100, veh.healthPct));
      this.elVehHpFill.style.width = `${hpPct.toFixed(0)}%`;
      this.elVehHpFill.classList.toggle('warn', !veh.isDestroyed && hpPct <= 60 && hpPct > 30);
      this.elVehHpFill.classList.toggle('low', veh.isDestroyed || hpPct <= 30);
      this.elVehHpText.textContent = veh.isDestroyed ? '0%' : `${Math.round(hpPct)}%`;

      const stage = veh.isDestroyed ? 'wreck' : veh.damageStage;
      if (stage === 'wreck') {
        this.elVehDamageAlert.textContent = 'WRECKED';
        this.elVehDamageAlert.className = 'veh-damage-alert visible stage-wreck';
      } else if (stage === 'fire') {
        this.elVehDamageAlert.textContent = 'ON FIRE — BAIL OUT!';
        this.elVehDamageAlert.className = 'veh-damage-alert visible stage-fire';
      } else if (stage === 'smoke') {
        this.elVehDamageAlert.textContent = 'ENGINE SMOKING';
        this.elVehDamageAlert.className = 'veh-damage-alert visible stage-smoke';
      } else {
        this.elVehDamageAlert.textContent = '';
        this.elVehDamageAlert.className = 'veh-damage-alert';
      }
      this.elVehicleHud.classList.toggle('stage-fire-border', stage === 'fire');
      this.elVehicleHud.classList.toggle('stage-wreck-border', stage === 'wreck');

      this.elVehChipSiren.classList.toggle('shown', veh.hasSiren);
      this.elVehChipSiren.classList.toggle('active', veh.hasSiren && veh.sirenOn);

      this.elVehChipVtol.classList.toggle('shown', veh.isVtol);
      this.elVehChipVtol.classList.toggle('active', veh.isVtol && veh.vtolMode);

      this.elVehChipGear.classList.toggle('shown', isAir);
      if (isAir) {
        this.elVehChipGear.textContent = veh.gearDown ? 'GEAR DN' : 'GEAR UP';
        this.elVehChipGear.classList.toggle('active', !veh.gearDown);
      }

      this.elVehChipAlt.classList.toggle('shown', isAir);
      if (isAir) this.elVehChipAlt.textContent = `ALT ${Math.round(Math.max(0, veh.altitudeM))}m`;

      this.elVehChipThr.classList.toggle('shown', isAir);
      if (isAir) this.elVehChipThr.textContent = `THR ${Math.round(Math.max(0, Math.min(1, veh.airThrottle)) * 100)}%`;

      this.elVehChipAbs.classList.toggle('shown', veh.isAbs);
      this.elVehChipAbs.classList.toggle('active', veh.isAbs);

      this.elVehChipDrift.classList.toggle('shown', veh.isDrifting);
      this.elVehChipDrift.classList.toggle('active', veh.isDrifting);

      this.elVehChipArmed.classList.toggle('shown', veh.hasWeapons);
      this.elVehChipArmed.classList.toggle('active', veh.hasWeapons);
    }

    // Dynamic bottom controls bar
    let ctrlMode = 'foot';
    if (data.flyCamMode) ctrlMode = 'flycam';
    else if (ridingTrain) ctrlMode = 'train';
    else if (inVehicle && veh) {
      if (veh.domain === 'aircraft') {
        ctrlMode = veh.isVtol ? 'aircraft_vtol' : veh.hasWeapons ? 'aircraft_armed' : 'aircraft';
      } else if (veh.domain === 'military') {
        ctrlMode = 'military';
      } else if (veh.domain === 'boat') {
        ctrlMode = 'boat';
      } else {
        ctrlMode = veh.hasSiren ? 'ground_siren' : 'ground';
      }
    }
    this.updateControlsBar(ctrlMode);

    if (this.toastTimer > 0) {
      this.toastTimer -= dt;
      if (this.toastTimer <= 0) {
        this.elToast.classList.remove('visible');
      }
    }

    if (this.districtTimer > 0) {
      this.districtTimer -= dt;
      if (this.districtTimer <= 0) {
        this.elDistrictBadge.classList.remove('visible');
      }
    }
  }
}
