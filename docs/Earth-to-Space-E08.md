# Earth to Space · E08 · Sculpting the Sky

Open Earth-to-Space-E08.html in a WebGL2 browser after downloading the complete file. Try landscape on the Galaxy Tab A9. The offline build includes all maps, weather, the terrain worker and both engines. No credentials or downloads are needed at launch.

## Tablet flight card

Open **Views** using the framing icon beside the wind icon.

| View | What to look for |
| --- | --- |
| Cloud run · 36 s | A 42 km pass across the Azores cloud field, descending from 20 km to 2.26 km and climbing back. Pause, resume or steer to take over. |
| Stratosphere | At 20 km, look for isolated white towers, shaded faces, ocean glint and blue haze. |
| Cumulus tops | At 7.8 km, hold minus to approach cloud height. Tilt by dragging. |
| Banked orbit | A 14° bank from 340 km, with a bright limb and clouds against the Atlantic. |
| Blue horizon | At 430 km, compare the large cloud groups against clear water. |
| 4K · Himalayas | A clear-sky relief comparison at 02:06 UTC. Toggle Terrain normals in Settings without moving the camera. |
| June descent | The original automatic route to Collioure, with the historical high cloud. |
| Storm from orbit | The optional synthetic Mediterranean storm. Tap Dive to reach the original Flyby ocean and harbour. |

Cloud run uses flight time. It can take longer on a slow renderer. Outside the tour, Dive still takes you to Collioure. The low layer, the global Clouds switch and 3D cumulus must all be enabled for the nearby volume. The wind icon controls the three layers independently. Use Settings to compare 3D cumulus with the cheaper projected clouds, to change quality or to hide controls. Tap the scene to restore controls. The 4K preset hides clouds and the June and Azores flight presets restore them.

After Cloud run, open Views and scroll to Save flight report. The timing bands in this report are altitude buckets inherited from the Collioure flight. Over the Azores the craft stays in the planetary renderer for the entire tour. A/B compares the two terrain streamers with the cloud pass disabled. Use actual flight reports to compare cloud cost.

## Changes

- E08 keeps the 21 June 2020 archive, Cube and NASA 3DTilesRendererJS. Read Earth-to-Space-E07.md for the weather data and its limits. The cloud types and their exact geometry are synthetic. The Azores view uses an area with substantial analysed low cover at 09 UTC. Collioure has almost none at that time.
- The near pass in bench/demo-earth/weather/puffs.js uses Flyby’s existing 224 × 224 × 72 ranked field and flow volume. A curved ray interval, displacement, weather-dependent density, transmittance and two sunward density samples give the low deck thickness. A shifted column lookup approximates surface shadows. Fixed camera poses accumulate different sample phases. Changing the camera or jumping the clock resets the history.
- At altitude, overlapping stereographic charts avoid the long streaks of the former planar projection. Larger clusters and a second detail scale use the optical columns generated from Flyby’s density. A short transition near the equator uses projected columns while the near pass switches charts. The projected and 3D clouds share broad coverage. Individual silhouettes can change during the transition. The middle and ice layers keep their altitude-specific rendering, with less directional stretching for ice.
- Only nearby low clouds are ray marched in the planetary pass. The pass fades with distance and skips above 205 km. Cloud detail renders at 59–87% linear resolution with 25–41 samples according to the existing quality tiers. Near the horizon the interval is shortened to concentrate samples on visible cells. Two reusable RGBA8 targets accumulate when stationary. At low quality, movement can still reveal grain, soft edges and some bands. The volumes do not collide with distant mountain terrain.
- The day and packed relief maps now retain 4096 × 2048 pixels on capable devices. The previous caps were 3584 and 2560. terrain/normal.js derives tangent east/north slopes from the corresponding bump map at startup, using wrapped longitude, latitude-aware spacing and a sixfold visual exaggeration before normalization. The packed channels are height, roughness, normal east and normal north. The night map remains at 2048. The 2K global height grid and the dedicated local terrain packs keep their separate roles. These existing textures are approximate global imagery, with no new survey detail at low altitude.
- The larger two RGBA8 mip chains add about 36 MiB over the former caps. The CPU keeps a packed copy of the relief texture for graphics restoration. The city atlas and Collioure bay imagery now use one mutually exclusive sampler to leave room for the new cloud pass within 16 fragment texture units.
- The supplied photos guided the framing, depth and colour. The experiment contains no copied photograph. Sources and licences are embedded in the HTML and in bench/demo-earth/maps/CREDITS.md.

## Validation

The full repository suite passed 484 tests. The production Vite build completed with bundle size and external module warnings. The focused Earth and waterline suite passed 40 tests after the final adjustments, including normals at the longitude wrap, worker height conversion, camera banking and a pause/resume test of the 42 km path.

Chromium software WebGL2 with touch emulation exercised /bench/demo-earth/ with Cube, Cloud run, pause, bank, the Collioure flight, sea level and the 3D toggle. Offline tests covered NASA and Cube, the storm, cities, weather and normal comparisons. A network-disabled NASA run returned to 20 km and exported its report. The sampled checkpoints reported no GL errors. After that run, the near cloud composition and sampling were refined and checked again at cloud height. The unchanged /bench/demo-flyby/ entry was also checked.

Still to verify on a physical SM-X115 are frame pacing, sustained heat, memory pressure with both 4K maps, motion quality, audio and touch feel. The software renderer cannot establish a 30 or 60 FPS device result.

## Build

Run npm ci once, then node scripts/build-earth.mjs. Open dist/Earth-to-Space-E08.html or use npm run dev and /bench/demo-earth/. The baked archive from E07 is included. No raw weather download or image conversion is required.
