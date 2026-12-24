# E57.2 · Living Atlantic

## Try the front

From Flights → Lab → Living Atlantic, choose Atlantic · orbit and press Play 09–15 UTC. The camera looks straight down from 3,500 km west of Ireland. Watch the curved inner edge of the bank as the opening widens. Pause, select Above or Below, then resume. Both local views face 110° at 49.75° N, 18.25° W. The sea camera stays 350 m above the North Atlantic. Full Earth uses the 12,100 km home view. The ordinary startup camera stays centred on the valley.

Play restarts 21 June 2020 at 09 UTC and stops at 15 UTC. A 180 s day gives 480 simulated seconds per simulation step of one second. Six hours take 45 s of simulation at that rate. Frame throttling or backgrounding can extend the wall time. Time acceleration also speeds up the small features around the low camera. Use the UTC clock for a longer day. The normal launch remains paused with a 1,800 s day. Fast wind stays off. Wind-driven banks switches the simulated envelope back to the original archive blend at the same time. It does not release the reserved texture storage.

Under Settings → Ocean & light, FXAA toggles the existing Flight post pass. The same setting appears in the Weather editor's FX controls. It starts off. Compare edges at the same time and quality setting. Test the limb of Earth and the shoreline. The pass is shared with Collioure. Direct rendering during the short join between scenes, post bypass, and geometry or overlays drawn after the post pass do not receive this filter.

## What moves

The source is the existing June cube archive. Attribution remains in bench/demo-earth/maps/CREDITS.md. The new field is simulated. It is not a recorded satellite sequence. There is no new data download.

- weather/atlantic.js uses a 193 × 193 orthographic grid, 20 km spacing, centred on 55° N, 26° W. The full weight radius is 1,520 km in the chart. The outer 400 km fade to the ordinary field. The antipode is excluded. June archive hours 08–09 and 15–16 fade at the time boundaries. Other archive dates, storms, the Flyby comparison and the terrain benchmark keep the existing sampling.
- At startup, weather/june.js builds 33 quarter-hour fields into extra slices of the existing array. The initial cover envelope uses the ranked growth and rim channels of makeFormations. Each of three decks traces the flow back to the prior field using a midpoint step in the projected east/north wind and bounded cubic sampling. Winds interpolate between the existing 06, 09, 12 and 18 UTC slots. They already turn around the low. There is no injected rotation or speed multiplier.
- Eight percent relaxation per step toward the interpolated archive and a bounded response to convergence allow growth and decay. The low layer retains a minimum contribution from archived rain. These choices are visual approximations. The precipitation and thermodynamic fields retain their archive sampling. Detail below the chart scale still comes from the existing cloud renderers.
- The CPU and GLSL share projection constants, edge fade, time bracket and texture data. The same coverage enters explain, coverage, tracedLow and blendCloud for the orbital, volume, flight probe and solar paths. Regional orbital texture contrast is reduced as features become unresolved. Outside this footprint the ordinary globe continues its two-ended traces.
- The fixed low cameras integrate the time-interpolated wind at the maritime site, in metres for Flyby and km for the upper detail. Pausing or seeking reproduces the transport offset independently of the camera path. The orbital shader keeps E57.1a's bounded grain motion, avoiding a second six-hour displacement of the texture origin. The local phase integration is limited to these Lab views. This does not implement a global system history or change the weather replay file format.

## Checks and cost

The four rows in the contact sheet use the private offline HTML, Cube, Eco, FXAA on, 960 × 600 CSS pixels. Captures are taken at 09, 11, 13 and 15 UTC. The movie uses the normal Vite entry and a fixed 3,500 km camera, sampled every six simulated minutes. All captures use Chromium software WebGL 2.

| UTC | Low cover | Middle cover | High cover |
| --- | ---: | ---: | ---: |
| 09 | 0.646 | 0.130 | 0.000 |
| 11 | 0.792 | 0.604 | 0.270 |
| 13 | 0.859 | 0.939 | 0.359 |
| 15 | 0.820 | 0.904 | 0.282 |

These numbers are shared column inputs at the lower viewpoints. They are neither screen opacity nor a cloud classification. Integrating the three wind vectors at the site for six hours gives displacement magnitudes of 382, 630 and 1,133 km. Those are fixed-site estimates. An individual parcel would sample different winds as it travels.

The transport check compares the simulated 09:15 field against the 09:00 field at 1,845 points, first at fixed coordinates and then traced 900 s upstream on a sphere. Mean absolute fractional cover errors change from 0.01134 to 0.00494 for low, 0.01814 to 0.00571 for middle and 0.01703 to 0.00545 for high clouds. This is a consistency check against the wind used by the model. Validation against independent observations remains open.

The private HTML grew by 13,833 bytes over E57.1a. The simulation runs once during initialization. Extra resident array storage is 4,916,868 CPU bytes plus approximately 6,538,620 GPU bytes including mip levels, before driver overhead. No new sampler or weather draw pass is required. The FXAA changes adapt main 1a825d6, preserving the aircraft periphery filter. While enabled FXAA adds one screen pass and an RGBA8 target of four bytes per drawing-buffer pixel. Once allocated the buffer remains until resize or disposal.

Run npm run test:earth and node --test tests/demo-flyby/post.test.js. For the private build use node scripts/build-earth.mjs --flight PACK_DIRECTORY --living with the same local-only inputs as E57.1a. Run scripts/earth/check_atlantic.py, check_one_sky.py and check_world.py with the resulting HTML and CHROMIUM set to the browser executable. The regular entry is /bench/demo-earth/.

Tablet performance is unmeasured. On the SM-X115, compare the ordinary descent first, then the moving bank. Warm both Eco and Auto. Use the same camera, density and cap for three 60 s runs with FXAA off and on. Check startup time, p95 against 33.3 ms, missed frames, adaptive resolution, and a sustained thermal run. A switch comparison measures shader work. Use the previous HTML to compare startup and memory.
