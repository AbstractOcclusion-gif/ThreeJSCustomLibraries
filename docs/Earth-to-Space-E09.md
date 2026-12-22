# Earth to Space · E09 · Cloud banks

Download Earth-to-Space-E09.html and open it locally in a WebGL2 browser. The terrain worker, images and June weather data are embedded. Both Cube and NASA 3DTilesRendererJS use the same atmosphere. The previous checkpoint is E08.1 at 43f6910.

## Tablet flight

1. Open Views and select **Banks · 225 km**. Follow the open water between the groups. Descend using the altitude slider or the minus button. **Azores · 88 km** gives a closer vertical view of the same location and bearing.
2. Select **Above the banks** to look obliquely from 15 km. Check the contours, gaps and changing height inside each formation. **Stratosphere** still starts at 20 km, looking closer to the horizon.
3. At any of those views, open Settings and switch **Cloud banks** off and on. Leave **3D cumulus** enabled. This compares the earlier distribution with grouped clouds without moving the camera. The switch is recorded in each guided flight sample. The separate Run A/B tool measures terrain only.
4. Fly **Cloud run** to dip to 2.26 km, pause, or steer. For the separate Flyby storm, use **Storm · 13 km**, then Dive. Its local encounter and rain are still authored around Collioure.

## What the references actually do

The useful distinction is between the map that decides where a cloud can grow and the fine volume that gives a cloud its shape.

| Reference | Implementation | Decision for this experiment |
| --- | --- | --- |
| [Takram three-geospatial shader](https://github.com/takram-design-engineering/three-geospatial/blob/b012ad06d858fc035d88aacfd73f092f93c994e4/packages/clouds/src/shaders/clouds.glsl) and [documentation](https://github.com/takram-design-engineering/three-geospatial/blob/b012ad06d858fc035d88aacfd73f092f93c994e4/packages/clouds/README.md) | Cube-sphere coordinates address a repeating local weather map. Four coverage channels can control four layers. The shader shapes them by height before applying volumetric shape, detail and turbulence. Its globe mapping still flags seams for future work. | Keep the June cube data and height profiles. A larger repeating local texture alone would still reproduce the same banks. |
| [Tailfin density shader](https://github.com/felixpy/tailfin/blob/7d5bdb3247928b423546cb9fff3300280b3b66c0/src/atmosphere/clouds/cloud-density-shader.ts) and [constants](https://github.com/felixpy/tailfin/blob/7d5bdb3247928b423546cb9fff3300280b3b66c0/src/atmosphere/atmosphere-uniforms.ts) | A 256² map covers 64 km. The second sample is rotated 37 degrees and scaled by the reciprocal golden ratio. A third, rotated about −58 degrees and scaled by 2.15, affects cluster placement and uplift. Multiplication preserves gaps. | Give formations and embedded crowns separate controls. Preserve clear water between banks. |
| [Tailfin volume](https://github.com/felixpy/tailfin/blob/7d5bdb3247928b423546cb9fff3300280b3b66c0/src/atmosphere/clouds/cloud-volume.ts) and [window](https://github.com/felixpy/tailfin/blob/7d5bdb3247928b423546cb9fff3300280b3b66c0/src/atmosphere/clouds/cloud-window.ts) | Nearby and distant WebGPU grids cache density and light. The cache wraps in memory as the aircraft moves. The retained region keeps its world position. | Preserve world anchoring using existing WebGL2 passes. No compute shaders or new 3D cache. |
| [CesiumJS CloudCollection](https://cesium.com/learn/cesiumjs/ref-doc/CloudCollection.html) | Places individual cumulus clouds and provides noise controls. | Useful for authored clouds. Our orbital groups need a continuous field. |

NASA and Hello Worlds remain terrain references. Bruneton supplies the scattering reference. These are separate concerns from the low cloud distribution. No new external code or assets were bundled.

## How the groups work

- **Regional weather** comes from the same 21 June 2020 archive. The six faces have 193 × 193 coverage points each. These samples describe broad cover. Fine geometry is procedural. The E08.1 profile keeps the upper ice thin.
- **Parent banks** occupy a new 193 × 193 RGBA8 slice. At startup a deterministic generator stamps two independent sets of 110 soft footprints, each with 6–15 overlapping lobes. Each pair of channels represents an envelope and its crowns. The nominal lengths of 20–60 km are in the projected chart. Actual dimensions change with latitude, overlap and domain deformation.
- **Individual clouds** still use the Flyby density volume. A slower independent field selects and blends the banks. This changes the local threshold and vertical extent, so one group can have an almost continuous core, smaller surrounding towers and clear space between it and its neighbours. Shadows use the same horizontal coordinates.
- **At distance** the projection estimates opacity from the same bank threshold. The parent shape dominates as the individual towers get smaller. The shader estimates a sun-facing slope from the projected heights and gradually gives way to regional cover at very large footprints. The wind clock is shared across the near and far representations. Switching grouping invalidates temporal history.
- **Cost** is one additional RGBA8 layer of 148,996 bytes on the GPU and its CPU copy, plus temporary startup allocations. There is one extra filtered bank lookup per ordinary low cloud step. No new render pass or sampler unit. The 25–41 step budget and seven resolution tiers are unchanged.

The source volume, noise and the two 367 km bank fields are finite. Similar forms can still recur. The transition from individual volumes to aggregate columns is approximate, particularly near the horizon and the equatorial chart blend. Grouping applies to the planetary low deck. The local storm keeps its own Flyby seed. The archive supplies broad historical cover. Individual cloud positions and shapes are simulated.

## Build and verification

Run npm ci once, then node scripts/build-earth.mjs. Use npm run dev for /bench/demo-earth/. Run node --test tests/demo-earth/*.test.js tests/demo-flyby/waterline.test.js for the focused suite. The bank tests check repeatability, texture size, concentration of crowns inside parent areas, edge continuity and matching viewpoints.

The full suite passed 491 tests, including 47 in the focused run. The production Vite build completed with bundle size and external module warnings. Chromium software WebGL2 with touch emulation exercised /bench/demo-earth/ with Cube, the 225 km bank view, Settings off/on, Above the banks, NASA, Cloud run, Pause, Storm · 13 km and Flyby sea level. The last view reported rain at 1.6 m. The network-disabled HTML showed different distributions at the same 88 km pose with the switch off and on. No WebGL errors were detected at the sample points.

In the 800 × 500 Azores views, the large gap stayed visible between 225, 145 and 88 km. For a rough alignment check, the two higher views were cropped to the footprint at 88 km assuming a 2 km cloud height. Grayscale correlation against the 88 km frame after smoothing with an 18 pixel Gaussian was 0.987 and 0.993 respectively. This checks large shapes at one site and hour. It does not measure small-scale tiling or prove individual tower continuity.

Physical SM-X115 frame pacing, memory pressure, thermal stability, audio and long flights across other weather zones remain to be tested.
