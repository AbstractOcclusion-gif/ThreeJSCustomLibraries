# Earth to Space · E08.1 · Cloud altitude and spacing

Download Earth-to-Space-E08.1.html, open the local file in a WebGL2 browser and use landscape on the Galaxy Tab A9. The frame icon opens Views. Leave Clouds and 3D cumulus on for the following checks.

| View | What to check |
| --- | --- |
| Storm · 13 km | Look down at the Gulf of Lion. You should see cloud shapes and gaps. Tap Dive to follow the same formation through the upper ice and into the storm. Tap Pause to hover. |
| Cloud tops | Start just above the local towers at about 4.96 km. |
| Inside the storm | Check the intentionally dense core at 2.25 km. Follow with Rain over the bay and Sea level. |
| Azores · 88 km | Look straight down. Sweep altitude in both directions. Check for repeating clusters and seams as the volume gives way to orbital columns. |
| Stratosphere and Cumulus tops | Compare the side view at 20 km and 5.6 km. Cloud run flies down to 2.26 km. |
| High ice | Inspect the historical ice alone above Collioure. The wind panel can isolate each layer. |

## What changed

The optional storm had forced middle and high cloud coverage toward 97% at its centre. Viewed from 13 km, the two overlaid layers obscured the low field. At the Collioure sample for 21 June 2020, 09 UTC, the archive gives zero middle cover and about 66% high cover. The preset now leaves both values alone. Local high ice opacity is limited to 20% and middle cloud to 56% even along long paths. The cap applies separately to each layer. Cloud cover and optical opacity describe different properties.

The height envelopes below are rendering choices in kilometres above sea level. The archive supplies fractional cover. It cannot provide the measured altitude or exact outline of an individual cloud.

| Layer | Base | Upper bound |
| --- | ---: | ---: |
| Planetary cumulus | 0.62 | 4.10 |
| Simulated Collioure storm | 0.52 | 4.36 |
| Middle cloud | 4.50 | 5.85 |
| High ice | 8.20 | 9.95 |

The shared profile uses the Flyby probe bounds for the storm. The guided display now reserves IN CLOUD for a positive local density reading in that range. The ice label reports altitude only. Actual entry depends on the path through the field.

The near and distant passes use the same sheared coordinates for small cloud cells. Regional noise changes the local density threshold and tower height. A separately rotated scale modulates the distant clusters. The noise slice filters continuously across its texture boundary. Measured cube faces still sample between their outer texel centres. The local storm keeps the Flyby phase and fades its repeating fine detail toward the regional map sooner.

E08.1 retains both terrain engines, the 4K colour and relief inputs, June archive, and Flyby 17 coast. The seven quality tiers still use 25–41 steps and 59–87% linear resolution for nearby clouds. No new texture asset or render pass was added. The orbital shader uses an additional filtered noise lookup per chart. The near loop reuses its displacement lookup for density and height. The finite source volume still allows similar silhouettes to recur. See Earth-to-Space-E08.md and Earth-to-Space-E07.md for sources and limitations.

## Build and verification

Run npm ci, then node scripts/build-earth.mjs to generate dist/Earth-to-Space-E08.1.html. Use npm run dev for /bench/demo-earth/. All maps and the terrain worker are embedded in the offline build.

Chromium with software WebGL2 and touch emulation exercised /bench/demo-earth/ with Cube, Storm · 13 km, Dive, Pause, Azores · 88 km, NASA, Inside the storm, Rain over the bay and Sea level. The local readout indicated cloud at 2.25 km and rain at 79 m and 1.6 m. The existing /bench/demo-flyby/ opened and its mist switch responded. The offline checks used networking disabled. At 13 km the previous uniform veil gave way to separate cloud tops and gaps. At 88 km the Azores field showed groups of different sizes. Sweeping the full altitude range on the SM-X115, listening to the audio and measuring sustained frame pacing and temperature remain tablet checks.

For one visual regression check, the camera looked straight down at 39° N, 26° W from 88 km, heading 45°, at 09 UTC. At 800 × 500, the peak normalized correlation of fine detail with a shifted copy fell from 0.158 in E08 to 0.127 in E08.1. The check used grayscale frames, a difference of Gaussian filters with standard deviations of 2 and 11 pixels, and offsets 65–210 pixels long with normalization by the energy in the overlap. This is a comparison of two frames. Perspective, wind, level of detail and different locations can change this measure.

The focused Earth and waterline suite passed 43 tests. The full suite passed 487 tests. The production build completed with warnings about large bundles and externalized modules.
