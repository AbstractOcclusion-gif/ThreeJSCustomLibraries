# E57.0 · One sky

Experimental Lab flight against E56.0 Flight Deck at 9b1d97784071b7661826f702dac3015d9597d518 on experiment/earth-to-space-unified. Keep E56.0 as the reference. No new map, cloud library, shared flight control, or external weather service is required.

## Try it

Open the offline HTML or /bench/demo-earth/. Choose Flights → Lab → One sky · Mediterranean. Select **Same flight · still sky** first. Then try **Fly the opening · 72 s**. Both routes follow 11 January 2024 at 15 UTC, starting over 43° N, 5.25° E. One pins the detail clock and the other advances it in flight seconds. Solar and archive UTC stay fixed. The Sun is low to the southwest.

The short route is a guided camera. **Cloud wall**, **Inside**, **Below the bank** and **Look up** hold four points along the moving-detail run. Resume continues from that point. **Sunset · 85 km** switches to 16 UTC for a grazing view. Compare the extended shafts on and off without changing the receiver shadow. Launching a view resets the archive, the cloud layers, real cloud base and hybrid quality path, and enables the three Lab switches. The switches stay selected when leaving the route. Disable them in Lab or reload to return to defaults. Use the original build for a strict E56 comparison.

## What changes

- The CPU function tracedCover in weather/june.js transports a unit direction back and forward to the two archive times. It samples the same channel, velocities, unequal slot lengths and face convention as blendCloud in weather/sampling.js. The opt-in path serves the cover readings, low-layer explanation and Flyby fallback. Its regime description is recalculated from that low cover. The baked regime texture, rain and humidity retain their separate archive inputs.
- Wind-traced cover also selects wind at each shell intercept in weather/globe.js. The new surface and air terms use spherical solar intersections and a fractional estimate for the middle and upper decks. The estimate uses existing extinction factors 0.44 and 0.13. It cannot identify a measured optical depth. The shaft switch changes atmospheric scattering only. At low altitude the original light path remains available.
- Irregular cells in weather/formations.js warps the archived pattern and adds a finer rim sample. The original archive regime chooses streets, cell polarity and flattening. This is procedural structure. The three effects are off on fresh launch.
- flight/mediterranean.js supplies the poses. The guarded open-water camera exception in flight/shore.js retains the planet floor and applies only during the guided route without an aircraft. The lowest shot is 450 m ASL. Normal exploration keeps its original guard.
- During the route, renderer.js and weather/june.js use the route clock. weather/flyby-field.js uses one short regional chart. This removes path integration from this experiment. Wind times elapsed is a short-flight approximation. It does not model six hours of transport.
- The route uses one regional ASL base, as sampled at the anchor. In hybrid mode with the traced switch, weather/puffs.js keeps the existing 72 km solar grid active through 400 km. The visible Flyby pass keeps its own distance limits. weather/sun-columns.js evaluates the grid from the chart origin, including its density cutoff, regime, solar slope and mixture of near and far density. The camera samples the grid with an offset. Visible clouds and instrument readings can still differ from the chart-centre shadow estimate as the plane moves away. The anchored grid ends with the route. Elsewhere the existing distance gates apply.
- No new texture bindings. The grid remains 152 × 152 RGBA8 at Eco by default, about 90 KiB. Keeping it active aloft adds work. Per-pixel shell samples and formation noise are additional GPU costs. Tablet timing is pending.

## Evidence and bounds

The baseline is the existing private offline E56.0. The delivered HTML adapts that bundle directly with guarded edits. The patch expresses those changes on verified source files. A clean full-source rebuild with the private packs, complete Earth and isolation suites and physical tablet runs are still required before promotion. The source delta excludes all private assets.

Chromium WebGL 2 with SwiftShader ran offline in a 960 × 600 CSS viewport. The diagnostic flight uses Eco and Cube. The regression script also switches to NASA. The fixed-clock diagnostic renders poses separately and reads the red channel of the existing solar grid after drawing. It does not use screenshot brightness, which includes sea glint, haze and post effects.

The comparison square spans 20 × 20 km, centred on 43° N, 5.25° E. East and north are positive. Project from the sea to the 2 km reference plane along the Sun, then bilinearly sample the grid every 250 m. Eco texels span 474 m, so adjacent samples are correlated. The clear point is 3.75 km west and 6 km south of the centre. The dark point is the centre. Their positions were chosen on the development grid. They are in-sample checks.

With camera-dependent shadows, mean low-deck transmission fell from 72.64% at 400 km to 51.43% at Look up. Anchoring brought these endpoints to 63.52% and 63.46%. This tests the same solar footprint, including the hybrid transition. It does not establish that every visible tower or the cloud seen by a wing probe persists. At the gap, the coarse upper-deck term is approximately 0.563. Clear low-deck transmission alone cannot imply full sunshine.

The independent field check compares the actual blendCloud shader on a 121 × 65 Mediterranean grid for 11 January and 18 September 2024. The five intervening hours are 03, 07:30, 10:30, 15 and 21 UTC. The other six times are the archive samples. Absolute error uses cover fraction.

| Day | Intermediate p95 before | Intermediate p95 traced | Endpoint max | Endpoint errors over 0.005 |
| --- | ---: | ---: | ---: | ---: |
| 11 January | 0.12619 | 0.00243 | 0.00519 | 14 / 47,190 |
| 18 September | 0.12977 | 0.00212 | 0.00656 | 121 / 47,190 |

Intermediate p95 passes the proposed 0.01 target. The strict endpoint maximum misses 0.005 with or without tracing. At the Sardinia test point, 41.375° N, 8.375° E at 15 UTC, the fixed CPU value was 33.54%, traced CPU 60.68% and SwiftShader 60.54%. The earlier independent Mesa result was 60.20%. Retest precision on hardware.

## Repeat and review

Run node --test tests/demo-earth/living-clouds.test.js. With the project assets installed, use the normal Earth build. The private command is node scripts/build-earth.mjs --flight PACK_DIRECTORY --living where PACK_DIRECTORY contains the Thoré pack. Use Python Playwright with CHROMIUM set to the local executable. Run scripts/earth/check_world.py and scripts/earth/check_one_sky.py with the standalone file as the sole positional argument. The latter advances time in four-second steps during route checks, so it cannot establish smoothness.

On the SM-X115, compare the moving and fixed flights on Eco and Auto, three warmed 60-second windows each at the same density, cap and exposure. Compare median and p95 frame time, missed frames, adaptive resolution, GPU/CPU time and heat. Allow 33.3 ms for the whole frame. Review the cloud edge and glint by eye. Repeat at dawn over the Thoré ridge before expanding the chart. The scripted harbour, fast jet, restoration after context loss, a full midnight replay, moving-feature identity, edge positions, and seasonal expansion remain open. No new seasonal data is included.
