# LOS SOLIS — Open-World 3D Sandbox (Phase 1.5)

Photorealistic web-based 3D open-world coastal metropolis built with **Vite**, **TypeScript**, **Three.js**, **Rapier3D**, and the **Web Audio API**.

## Phase 1.5 Additions
- **Ocean Water & Buoyancy Physics (`oceanBuoyancy.ts`)**: Upgraded dynamic coastal ocean shader with shared CPU/GLSL wave height sampling, coastal turquoise shallows, subsurface crest scattering, surf foam, a Rapier3D buoyancy sensor plane + seabed floor, multi-point Archimedes `BuoyancyController` ready for swimming and boats, and live floating maritime buoys and harbor speedboats.
- **Solis International Airport (`hubsBuilder.ts`)**: Two long marked asphalt runways (`09R/27L`, `09L/27R`), instanced emissive edge/threshold/taxiway lights, sequenced flashing ocean approach lights, taxiways, curved-roof glass terminal with 5 jet bridges and parked airliners, 48 m glass ATC tower with rotating beacon, 3 genuinely open walk-in/fly-in vaulted hangars, perimeter fencing, and 4 breakable perimeter gates connected to the city via Airport Blvd and causeway.
- **Expanded Container Shipping Port (`hubsBuilder.ts`)**: Deep-water east/west finger piers, 6 total ship-to-shore gantry cranes, expanded instanced multi-color container yards, 2 moored cargo ships at berths, port access boulevards, and 2 sloped concrete boat launch ramps with matching angled Rapier3D colliders and floating jetties.
- **Central Train Station & Looping Railway (`railwaySystem.ts`)**: `Solis Central` vaulted glass-and-steel station with twin platforms, `Oceanfront` elevated station, a hybrid elevated/ground-level railway loop circling all city districts (with instanced rails, sleepers, ballast, and viaduct piers), 4 animated grade crossings with flashing red lights, motorized gate arms, and procedural Web Audio crossing bells, plus an animated 5-car metro/freight train backed by kinematic Rapier3D bodies so players can jump onto or ride it (`T` to ride).
- **Fort Solis Military Base (`hubsBuilder.ts`)**: Fenced east outskirts airfield connected directly beneath the elevated highway along `Z = 0`, featuring a reinforced runway with tactical lighting, 4 open hardened fighter jet hangars with parked delta-wing jets, 3 concrete bunkers, 6 watchtowers with sweeping night spotlight cones, 3 rotating radar dishes + geodesic radome, covered tank bays with 4 parked MBTs, ops HQ, helipad, and 2 breakable heavy security gates.

## Phase 1 Highlights
- **Photorealism & Post-Processing**: `ACESFilmicToneMapping`, `PCFSoftShadowMap` (texel-snapped directional sun/moon shadows), `SSAOPass`, `UnrealBloomPass`, custom depth-reconstructed volumetric height fog with Mie sun scattering, and dynamically updated `PMREMGenerator` environment maps.
- **Dynamic Sky & Weather**: Custom GLSL Rayleigh/Mie atmosphere shader with sun disc, moon, twinkling stars, drifting self-shadowed procedural clouds, smooth day/night cycle, dynamic rain showers, storm lightning/thunder, and clearcoat wet-road puddle reflections (dynamically baked roughness map + clearcoat response) that persist and dry gradually after rain.
- **Multi-District Coastal Metropolis**:
  - **Downtown**: Glass curtain-wall skyscrapers with tiered setbacks, glowing lobbies, rooftop HVAC, helipads, blinking aviation beacons, architectural LED crowns, animated dusk/night window lighting, and a central fountain plaza.
  - **Palm-Lined Beachfront**: Ocean Drive boardwalk, sloping golden sand beach, animated custom-shader Pacific ocean with Fresnel reflections, turquoise shallows, surf foam, lifeguard towers, umbrellas, beachfront helipad, and wooden pier with a rotating illuminated Ferris wheel.
  - **Coastal Highway**: Elevated 4-lane viaduct with concrete T-piers, barriers, overhead sign gantries, lamps, and smooth sloped driveable on/off ramps.
  - **Industrial Docks**: Concrete quay apron, 3 gantry cranes, instanced stacked corrugated shipping containers, cylindrical fuel storage tanks, warehouses, and a moored cargo ship.
  - **Solis Hills**: Rolling vertex-colored procedural terrain with a matching Rapier3D trimesh collider, instanced cypress/pine groves, modern cantilevered illuminated hillside villas, and the giant illuminated `LOS SOLIS` landmark sign.
- **Destructible Street Props (Rapier3D)**:
  - Fire hydrants that snap off dynamically and spray continuous water particle fountains
  - Shattering glass bus-stop shelters with shard bursts and Web Audio shatter effects
  - Toppling streetlamps (with pooled dynamic night lights & volumetric cones) and cycling traffic lights (Red/Yellow/Green)
  - Chain-reacting explosive red fuel barrels and wooden crates
- **Free-Roam Fly Camera & Inspector HUD**: Damped 6-DOF fly camera, quick-fly district presets, time-of-day slider & presets, weather presets, post-processing toggles, live FPS/draw-call readout, and left-click prop smashing.
- **Asset Pipeline Ready**: Local Draco decoder (`/public/draco/`) and manifest (`/public/models/manifest.json`) are pre-wired for Phase 2 Blender 3.6 `.glb` models.

## Running Locally

```bash
npm install
npm run dev
```

Open `http://127.0.0.1:5173`.

### Controls
- `WASD` / Arrow keys — Fly horizontally
- `E` / `Space` — Ascend · `Q` / `C` — Descend
- `Shift` — Turbo speed · `Ctrl` — Slow cinematic glide · `Scroll` — Adjust base fly speed
- `Mouse` (Pointer Lock or right-drag) — Look around
- `Left Click` — Smash / detonate destructible prop under crosshair
- `F1` — Toggle Environment & FX inspector panel
