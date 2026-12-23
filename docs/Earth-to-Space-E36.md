# E36 · Living Coast

## Tablet route

Open Earth-E36-Living-Coast.html in landscape and tap **Living Coast** on the globe. Drag to orbit and use Range to approach the coast. The aircraft is held during inspection. Pause holds the water too.

- Start at **Collioure**. Compare **Photo**, **Seabed**, **Water** and **E35** at the same camera. Photo projects the colour-adjusted IGN source onto the terrain with buildings still present. E35 switches back to the original water shading. Seabed removes the water in the local patch and draws contours at 5 m intervals. The depths are simulated for play.
- Select **Le Racou** and **Argelès**. Check the transition from sand to deeper water, then change Clarity. Look sideways and check how the reflected sky takes over at a grazing angle.
- **La Massane** shows the riverbed, **D914** the bridge deck and **Roads** a roundabout. Toggle the road paint to compare it with the original aerial image. The underlying grading remains in place. Bridges have a separate switch.
- **Fly here** places a helicopter above the selected point in the private edition. Retry restores that departure. Earth returns to the globe. The 30 FPS cap is shared by the inspection and flight.
- Fly World uses the existing streaming settings. Leave world overlays enabled for OpenFreeMap. The offline flight covers the included region. Travelling elsewhere can require network access.

## What scales

The globe and live terrain share the existing E34 ocean shader. Colour in pixels already classified as sea can suggest shoals. This global effect is visual only. It samples no additional map. Detailed shoreline distance, actual modified seabed elevations and the refracted material are limited to the 8 km by 8 km Flyby bay pack.

The existing building renderer draws balconies and roof equipment on eligible nearby lots in Collioure and on the nearest visible mapped town tile. The latter requires a four-corner rectangular footprint, plausible dimensions and a clear wall. A landing target reserves clearance. The choice of roof equipment is illustrative. The survey does not confirm individual panels.

## Roads and rivers

The Collioure bake at scripts/earth/bake_site.py already runs TerraSketch. The pack holds 2,565 road records, 61 permanent and 107 seasonal channel records and 54 bridges. Its combined terrain cut changes 48,546 samples. Paint follows the two signed edge distances in networks.gz. Ripples and streaks move along the stored channel phase. Flow is a surface animation. The bake grades the ground, while supported bridges retain an independent higher surface.

The worker now reads IGN BD TOPO lines and available OpenMapTiles transportation and waterway layers. It excludes marked bridges, tunnels, imaginary links and unsupported classes. The same shader applies narrow paint on the terrain, following its curvature and LOD. Live paint changes no collision heights. It cannot reconstruct an elevated crossing without a deck. Missing line data leaves the aerial image intact. Existing inland masks also receive stronger close road contrast.

Each worker job is bounded by the line and pixel budgets in france/ways.js. Busy tiles can lose the last minor lines. A ground tile at zoom 14 owns one 512² RGBA atlas only where coverage exists. French zoom 15 vectors fill quadrants, and finer zoom 16 ground borrows from the same texture. One atlas is about 1.33 MiB on the GPU with mipmaps. At most one atlas updates on a frame without a new photo upload. No extra vector server calls or road mesh draws were added.

## From aerial colour to relief

Run `python3 scripts/earth/coastal_relief.py` from the repository root to reproduce the included field. The script uses NumPy, SciPy and ImageMagick with the existing north-first IGN bay.webp and surf.gz. It rejects dry cells, white no-data, clipped highlights and unreliable colours. It filters green intensity and a relative blue/green log ratio, then limits their influence using distance and neighbourhood support. Clearer, brighter patches can raise the bottom from the original synthetic shelf. Darker areas retain more of the prior depth. Material variation is generated separately.

The field contains 388,354 wet cells. 49,044 have a confidence byte above 64 and 52,260 diverge from the prior by over one metre before runtime blending. The 1024² texture stores depth, sediment, local contrast and confidence. The flight sampler preserves dry terrain, the immediate waterline and the outer boundary. The existing surface pass takes a refracted sample, uses the library's Open ocean II attenuation coefficients and mixes in the existing reflected sky and breaking waves. This approximates transparency without a second full-scene colour capture. It cannot show arbitrary submerged meshes through the surface.

A colour-adjusted aerial photo lacks a calibrated relationship to depth. Dark vegetation, bottom material, haze and cloud shadows can mimic deep water. Do not use the generated depth for navigation. A future regional bake should fit against local soundings and hold out separate check points before representing elevations as measured. See the [IHO Satellite-Derived Bathymetry Best Practice Guide, section 2.3.5](https://iho.int/uploads/user/pubs/bathy/B_13_Ed100_032024.pdf#page=29).

## Reference review

- [TerraSketch road grading](https://github.com/AbstractOcclusion-gif/TerraSketch/blob/d733b881ad791e0eb986f5368fce46e169ae9bf1/terrasketch/transform/road_carve.py), [road masks](https://github.com/AbstractOcclusion-gif/TerraSketch/blob/d733b881ad791e0eb986f5368fce46e169ae9bf1/terrasketch/transform/road_mask.py) and [river carving](https://github.com/AbstractOcclusion-gif/TerraSketch/blob/d733b881ad791e0eb986f5368fce46e169ae9bf1/terrasketch/transform/river_carve.py) separate grading, coverage and a downstream bowl profile. The existing offline bake handles the south-up conversion.
- [Tailfin ocean shader](https://github.com/felixpy/tailfin/blob/c9e70a3bd53fd0f06afbad8f0e4ed0d7c41c0b9d/src/world/terrain/ocean-shader.ts) informed the use of confidence and a depth-dependent colour transition.
- Max Liebscher's [WateryJS shore field](https://github.com/maxliebscher/WateryJS/blob/3218d932d4525248f0940272cbab082c363b7e18/src/shore-field.js), [foam drift](https://github.com/maxliebscher/WateryJS/blob/3218d932d4525248f0940272cbab082c363b7e18/src/foam-drift.js) and [depth resolve](https://github.com/maxliebscher/WateryJS/blob/3218d932d4525248f0940272cbab082c363b7e18/src/depth-resolve.js) provided comparisons for shore distance, advected foam and the cost of another pass.
- Local Flyby 17 owns wave displacement, shoreline attenuation and surf. The library owns the clipmap and extinction presets. No external shader source was imported. IGN, OpenFreeMap, OpenMapTiles and OpenStreetMap credits are in bench/demo-earth/maps/CREDITS.md and bench/demo-flyby/assets/COLLIOURE.md.
