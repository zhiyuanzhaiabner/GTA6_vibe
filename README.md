# SAN SOLIS — GTA 6 Clone

GTA 6 SF version
based on San Fransisco bay area
utilized agents:
chatGPT astra 6.3
gemini 4 neon
gemini 4 carbon
gemini 4 hydrogen
Claude Opus 5.5
Directed over 30 subagents over a course of 2 weeks to build this, also using around 350 dollars of tokens

---

## Current Capabilities (Phases 1 – 3)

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
- `WASD` / Arrow keys — Move (or Fly in Free-Roam Fly-Cam mode)
- `Shift` — Sprint (or Turbo Fly) · `Space` — Jump / Super-Jump (or Recover from Ragdoll)
- `Mouse` (Pointer Lock) — Orbit camera & aim
- `Left Click` — Fire active weapon
- `Right Click` — Aim / Sniper Scope / Detonate Sticky Bombs
- `Tab` (Hold) — Open 8-Weapon Radial Wheel · `Scroll` — Cycle weapons
- `G` — Detonate Sticky Bombs (when equipped & placed) or Toggle God Mode
- `R` — Trigger Ragdoll test · `T` — Ride looping metro/freight train
- `F1` — Toggle Sandbox, God Mode, 32-Vehicle Spawner, Graphics Presets & Environment panel
