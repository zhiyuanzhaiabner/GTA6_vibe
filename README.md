# SAN SOLIS — GTA 6 Clone

GTA 6 SF version based on San Fransisco bay area
utilized agents:
chatGPT luna 6
chatGPT astra 6.3
gemini 4 neon
gemini 4 carbon
gemini 4 hydrogen
gemini 4 helium
Claude Opus 5.5
Directed over 30 subagents over a course of 2 weeks to build this, also using around 350 dollars of tokens

---

## Current Capabilities (Phases 1 – 4)

### Phase 4: All 32 Drivable & Flyable Vehicles, Military, Boats & Train Riding
- **Unified Vehicle Manager & 32-Vehicle Handling Specs (`src/vehicles/vehicleTypes.ts`, `src/vehicles/vehicleManager.ts`)**:
  - Unified runtime axis normalization (`-Z` forward, `+X` right, `+Y` up) across all 32 Phase 2 procedural and hot-swapped `.glb` vehicles, paired with Rapier3D dynamic rigid bodies, tuned `VEHICLE_SPECS`, and smart `[F1]` spawner placement (`9–18 m` ahead, clearing terrain, water, and huge airframes like the Commercial Airliner).
  - Spawns 6 iconic parked showcase vehicles on boot (**Apex Hypercar** & **SFPD Interceptor Cruiser** on Market St right by spawn, **Stealth Fighter** & **Commercial Airliner** on the SFO apron, **Main Battle Tank** at Fort Solis, and **Racing Powerboat** off Fisherman's Wharf).
  - Seamless `E` enter/exit with raycasted side/rear/roof exit placement, non-colliding seated player physics lock, `V` camera cycling (**Chase** with speed-based FOV, turret-following, flight alignment, auto-recenter & collision zoom, **Hood**, and **Orbit**), `L` manual headlights (plus automatic dusk/dawn sync), continuous engine/skid/nitro/siren audio (`SoundEngine.updateContinuous`), `GraphicsPreset`-scaled particle density (`0.35 / 0.65 / 0.9 / 1.0`), and `window.__PHASE4__` inspection hooks.
  - Fixed-timestep Rapier3D sub-steps capped per graphics preset (`low: 2`, `medium: 3`, `high: 4`, `ultra: 4`) and distant idle vehicle sleeping (`> 260 m`) to stay smooth from Intel HD 6000 through Apple Silicon M4 Max.
- **20 Ground Vehicles (`src/vehicles/groundPhysics.ts`)**:
  - Raycast wheel suspension (4-wheel cars, 6-wheel semi-truck, 2-wheel superbike, plus virtual fallback for `.glb`s) with weight transfer, anti-roll bars, speed-sensitive steering, wheel spin/steer & steering-wheel rotation, pulsed **ABS** braking, `Space` handbrake drifting with counter-steer assist, `Shift` nitro boost with exhaust flames, gyro-stabilized leaning for the superbike, and high-torque hill climbing for the Historic SF Cable Car.
  - Pooled skid marks and tire smoke, non-destructive crash deformation & sparks (without mutating `SharedAssetCache`), high-speed destructible prop knockdown, working headlights/brake lights, and `H`/`Q` alternating wig-wag sirens on `police_cruiser`, `swat_van`, `fire_truck`, and `ambulance`.
- **Military Vehicles (`src/vehicles/militaryPhysics.ts`)**:
  - **Main Battle Tank**: 6-point tracked suspension, differential skid-steering, prop & civilian-car crushing on contact, mouse-aimed 360° turret & elevating barrel, and a `Left Click` 120 mm HE main cannon with recoil, tracer, blast shockwave, and scorch decal.
  - **Armored Military Humvee**: High-torque 4×4 raycast suspension, ABS/drift/nitro, and a mouse-aimed 360° roof `.50 cal` MG turret (`Left Click`).
- **8 Aircraft & Rotorcraft (`src/vehicles/aircraftPhysics.ts`)**:
  - Fixed-wing aerodynamics with per-aircraft liftoff speeds, pitch/bank-separated lift, velocity-to-nose alignment, runway drag/braking, and afterburner boost (supersonic **Stealth Fighter** up to ~680+ km/h, **Carrier Strike Fighter**, **Commercial Airliner**, **Luxury Business Jet**, **Aerobatic Stunt Plane**, and **Cargo Turboprop**).
  - Collective/cyclic rotorcraft flight with hover-assist and self-leveling for the **Attack Helicopter**, plus smooth `H` **VTOL Jump Jet** hover ↔ forward-jet transitions with thrust-vectoring nozzles.
  - `G` retractable landing gear when airborne (`altitudeM > 4`, leaving `G` free for sticky detonation / God Mode otherwise), spinning propellers/rotors, flickering afterburner flames, wingtip contrails, and airborne weapons (36-slot pooled missiles/rockets and nose/chin autocannons on `LMB`/`RMB`).
- **2 Watercraft (`src/vehicles/boatPhysics.ts`)**:
  - **Racing Powerboat** & **Luxury Motor Yacht** with 6-point Archimedes buoyancy sampled against the live GLSL ocean waves, planing pitch, rudder yaw & bow-thruster low-speed turning, inward banking on turns, counter-rotating propellers, powerboat boost, and pooled whitewater wake/bow spray.
- **Rideable Looping Train & Vehicle Telemetry HUD (`src/world/railwaySystem.ts`, `src/ui/phase1Hud.ts`, `src/style.css`)**:
  - Proximity `E` boarding/dismounting (via car-local OBB detection) alongside `T` instant teleport-to-train riding, with `V` toggling between **Roof** and **Interior** passenger window views and safe side-ray dismounts.
  - Lower-center `Press [E] to ...` interact prompt pill, bottom-right GTA-style vehicle telemetry cluster (digital `KM/H`, gear badge, `RPM` / `NOS`·`AB` / `HULL` bars, camera tag, and conditional `SIREN`, `VTOL`, `GEAR UP/DN`, `ALT`, `THR`, `ABS`, `DRIFT`, `ARMED` chips), and a dynamic bottom controls bar tailored to on-foot, ground, aircraft, military, boat, train, and fly-cam modes.

### Phase 3: Third-Person Controller, God Mode & Full 8-Weapon Arsenal
- **Articulated Third-Person Character Controller (`src/player/playerController.ts`)**:
  - Spawns the smooth anatomical `civilian_casual` character rig from `AssetLoader` with a Rapier3D dynamic capsule collider, slope projection on steep San Francisco hills, and a damped third-person orbit camera with over-the-shoulder aiming zoom and Rapier3D camera collision zoom.
  - Procedural skeletal joint animations (`Hips`, `Spine`, `Head`, `Arm_L`, `Arm_R`, `Leg_L`, `Leg_R`) for idle breathing, walking, sprinting (`Shift`), jumping & 2.3× Super-Jump (`Space`), ocean/bay swimming with buoyancy (`OceanSystem`), upper-body weapon aiming & recoil, and Rapier3D ragdoll physics (`R` to test, `Space` or 1.6 s God Mode auto-recovery).
- **God Mode on Spawn & Categorized `[F1]` Sandbox Menu (`src/ui/phase1Hud.ts`)**:
  - God Mode enabled by default on spawn (`G` or `[F1]` toggles): infinite health, infinite stamina, infinite ammo / no reload, super-jump, vehicle invulnerability, and a toggleable **Free-Roam Fly-Cam** mode.
  - Categorized `[F1]` **32-Vehicle Spawner** organized into **Ground (20)**, **Aircraft (8)**, **Military (2)**, and **Boats (2)** — spawns any Phase 2 vehicle directly in front of the player with Rapier3D physics (and ocean buoyancy for boats).
- **Full 8-Weapon Radial Wheel & Ballistics (`src/weapons/weaponSystem.ts`, `src/ui/weaponWheel.ts`)**:
  - GTA-style `Tab`-hold radial weapon wheel (plus mouse scroll cycling) with all 8 weapons equipped immediately: **Heavy Pistol**, **Combat PDW**, **Carbine Rifle**, **Heavy Sniper** (with `RMB` full-screen scope), **Pump Shotgun** (8-pellet spread), **Minigun** (spin-up + rotating barrel cluster), **RPG-7** (flying rockets with smoke trails), and **Sticky Bombs** (throwable C4 that sticks to surfaces/bodies and chain-detonates on `RMB` or `G`).
  - Pooled muzzle flash `PointLight`s, brass shell ejection, tracers, bullet impact decals, sparks, and Rapier3D radial explosive shockwaves that launch nearby destructible street props.

### Phase 2: Manifest-Driven Asset Pipeline, 32 Vehicles & Smooth Characters
- **Blender 3.6 `.glb` Hot-Swap Architecture (`src/assets/assetLoader.ts`, `public/models/`)**:
  - Manifest-driven `AssetLoader` (`GLTFLoader` + `DRACOLoader` using `/draco/` and `/models/manifest.json` + `/models/available.json`) that seamlessly overrides procedural stand-ins whenever `.glb` files are dropped into `/public/models/{vehicles,aircraft,military,boats,characters}/`, auto-detecting standardized pivots (`Wheel_FL/FR/RL/RR/F/R`, `Turret`, `Cannon_Barrel`, `Propeller*`, `Rotor_Main`, `Rotor_Tail`, `Afterburner_*`, `Headlight_*`, `Taillight_*`, `SteeringWheel`, `Wake_*`, and character skeletal joints).
- **Shared Material & Geometry Cache (`src/assets/materialCache.ts`)**:
  - Shared PBR materials and cached geometries optimized for Intel HD 6000 up through Apple Silicon M4 Max.
- **32 Distinct Procedural PBR Vehicles + 4 Smooth Human Archetypes**:
  - **20 Ground Vehicles (`src/assets/proceduralGroundVehicles.ts`)**: Hypercar, Italian V12 Supercar, 1969 Muscle Car, Modern V8 Pony Car, JDM Tuner Coupe, Luxury Sedan, Hatchback, SF Yellow Cab Taxi, Luxury SUV, Off-Road 4×4 Pickup, Retro Van, Box Truck, 18-Wheeler Semi-Truck, City Transit Bus, SF Cable Car, Police Interceptor Cruiser, SWAT Armored Van, Fire Truck (with aerial ladder), Ambulance, and Sport Superbike.
  - **8 Aircraft (`src/assets/proceduralAircraft.ts`)**: Stealth Fighter, VTOL Jump Jet, Carrier Strike Fighter, Commercial Airliner, Private Business Jet, Propeller Stunt Plane, Turboprop Cargo Plane, and Military Attack Helicopter.
  - **2 Military & 2 Watercraft (`src/assets/proceduralMilitaryBoats.ts`)**: Main Battle Tank (`Turret` + `Cannon_Barrel`), Military Humvee (HMMWV), High-Speed Powerboat, and Luxury Cruiser Yacht.
  - **4 Smooth Anatomical Characters (`src/assets/proceduralCharacters.ts`)**: `civilian_casual`, `business_suit`, `police_officer`, and `military_soldier` built with smooth `LatheGeometry`, `CapsuleGeometry`, `SphereGeometry`, and tapered `CylinderGeometry` (zero blocky meshes).

### Phases 1 – 1.9: 4–5× San Francisco Metropolis, 6 Districts & Photorealism Engine
- **4–5× San Solis Geography & Golden Gate Bridge (`src/world/cityLayout.ts`, `src/world/goldenGateBridge.ts`)**:
  - 8×8 urban peninsula grid (`768 m × 768 m` core, `~2600 m` bay/hubs footprint) with sculpted San Francisco hills (**Nob Hill, Russian Hill, Pacific Heights, Twin Peaks**), a `560 m` International Orange **Golden Gate Suspension Bridge**, **SFO International Airport**, **Container Shipping Port**, **Fort Solis Military Base** atop the Northern Marin Headlands bluffs, and a `~3200 m` looping hybrid elevated/ground railway (`T` to ride).
- **6 Distinct SF Districts + GTA District HUD (`src/world/cityBuilder.ts`, `src/world/districtDetails.ts`, `src/world/storefronts.ts`)**:
  - **Financial District**: Glass-and-steel skyscrapers, Transamerica-style pyramid, elevated skybridges, plaza fountains, LED streetlights, cool blue-white uplighting.
  - **Chinatown & North Beach**: Brick/stucco buildings, tiered pagoda roofs, Dragon Gate archways, hanging red/gold lantern strings, neon storefronts, steam vents, and graffiti-tagged back alleys with dumpsters and fire escapes.
  - **Painted Ladies & Pacific Heights**: Pastel Victorian row houses with bay windows, gables, and front stoops stepped along steep hills, plus a winding Lombard-style brick switchback street and vintage globe lamps.
  - **Fisherman's Wharf & Embarcadero**: Seaside wooden piers, red-brick cannery warehouses, seafood stalls, docked trawlers/yachts, palm-lined promenade, and Ocean Beach Ferris wheel.
  - **Mission & SoMa Warehouse**: Brick lofts, colorful street-art murals, corrugated metal auto shops, chain-link fences, rooftop water towers, and sodium-vapor orange streetlights.
  - **Golden Gate Park & Marin Headlands**: Lush meadows, reflective ponds with stone arch bridges, cypress/pine groves, and cliffside scenic overlooks.
  - Smooth per-district atmospheric fog/night-mood blending and a GTA-style bottom-right District HUD badge.
- **Photorealism, Procedural PBR Textures & M4 Max Presets (`src/core/textures.ts`, `src/graphics/`)**:
  - `ACESFilmicToneMapping`, `PCFSoftShadowMap`, `SSAOPass`, `UnrealBloomPass`, custom depth-based `VolumetricFogPass`, `PMREMGenerator` environment maps, dynamic GLSL Rayleigh/Mie sky + clouds/stars/moon, dynamic rain/storms + clearcoat wet-road puddle reflections, custom GLSL ocean + Rapier3D buoyancy, and **Low / Med / High / Ultra (M4 Max 4K shadows · 16× AF · 2× DPR)** presets in `[F1]`.

---

## Running Locally

```bash
npm install
npm run dev
```

Open `http://127.0.0.1:5173`.

Build verification:

```bash
npm run build
```

### Controls
**On Foot / General**
- `WASD` — Move (or Fly in Free-Roam Fly-Cam mode)
- `Shift` — Sprint (or Turbo Fly) · `Space` — Jump / Super-Jump (or Recover from Ragdoll)
- `E` — Enter nearest vehicle or board/dismount the looping train (Up in Fly-Cam)
- `Mouse` (Pointer Lock) — Orbit camera & aim
- `Left Click` — Fire active weapon · `Right Click` — Aim / Sniper Scope / Detonate Sticky Bombs
- `Tab` (Hold) — Open 8-Weapon Radial Wheel · `Scroll` — Cycle weapons
- `G` — Detonate Sticky Bombs (when equipped & placed) or Toggle God Mode
- `R` — Trigger Ragdoll test · `T` — Instant teleport to/from the looping train
- `F1` — Toggle Sandbox, God Mode, 32-Vehicle Spawner, Graphics Presets & Environment panel

**Vehicles, Aircraft, Boats & Train**
- `W` / `S` — Throttle / Brake & Reverse (or Fixed-Wing Throttle / Heli & VTOL Collective Lift)
- `A` / `D` — Steer (or Aircraft Rudder / Helicopter Tail-Rotor Yaw)
- `Arrow Keys` / `Mouse` — Aircraft Pitch & Roll · `Mouse` — Aim Tank & Humvee 360° Turret (or Orbit Chase Cam)
- `Space` — Handbrake Drift / Brake · `Shift` — Nitro / Afterburner / Boat Boost
- `Left Click` / `Right Click` — Vehicle Weapons (Tank HE Cannon, Humvee MG, Fighter Autocannon/Missiles, VTOL & Heli Rockets/Cannon)
- `H` — Toggle VTOL hover (Jump Jet) or Emergency Siren (`H` / `Q` on emergency ground vehicles)
- `G` — Retract / Extend Landing Gear (when airborne in aircraft above 4 m)
- `L` — Toggle Headlights · `V` — Cycle Vehicle Camera (`Chase` / `Hood` / `Orbit`) or Train View (`Roof` / `Interior`) · `E` — Exit Vehicle / Train
