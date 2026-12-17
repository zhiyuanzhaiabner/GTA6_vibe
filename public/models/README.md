# Blender 3.6 `.glb` Asset Pipeline

Drop Draco-compressed `.glb` models exported from Blender 3.6 into this folder to automatically replace the built-in procedural PBR stand-ins. No code edits are required.

## Expected Paths
- `/public/models/city.glb` — Custom coastal metropolis geometry
- `/public/models/player.glb` — Rigged humanoid character (Y-up, facing `-Z`, ~1.78 m tall)
- `/public/models/vehicles/supercar.glb`
- `/public/models/vehicles/muscle.glb`
- `/public/models/vehicles/police.glb`
- `/public/models/vehicles/suv.glb`
- `/public/models/vehicles/motorcycle.glb`
- `/public/models/vehicles/helicopter.glb`

## Blender 3.6 Export Settings (`glTF 2.0`)
- **Format:** `glTF Binary (.glb)`
- **Transform:** `+Y Up` enabled, forward axis `-Z` (default glTF)
- **Geometry:** Apply Modifiers, UVs, Normals, Tangents, Compression (Draco) enabled
- **Scale:** 1 Blender unit = 1 meter (`Ctrl+A` → Apply All Transforms before export)

## Auto-Detected Child Mesh Names
- **Wheels (4-wheel):** `Wheel_FL`, `Wheel_FR`, `Wheel_RL`, `Wheel_RR` (pivot at hub center)
- **Wheels (Motorcycle):** `Wheel_F`, `Wheel_R` (or `Wheel_FL`, `Wheel_RL`)
- **Headlights:** any mesh starting with `Headlight_` (attaches dynamic `SpotLight` + emissive boost)
- **Taillights / Brake lights:** any mesh starting with `Taillight_` (dynamic brake emissive boost)
- **Sirens / Lightbar:** any mesh starting with `Siren_` (alternating red/blue flash)
- **Helicopter Rotors:** `Rotor_Main`, `Rotor_Tail`
- **Deformable Body Panels (optional):** `Chassis`, `Body`, `Hood`, `Bumper_F`, `Bumper_R`
