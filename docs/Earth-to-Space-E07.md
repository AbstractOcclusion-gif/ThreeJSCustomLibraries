# Earth to Space · E07 · 21 June 2020

Launch Earth-to-Space-E07.html in a WebGL2 browser with hardware acceleration. Save the whole file before opening it. The page includes both terrain engines, the patch worker, all weather and map data, shaders and sound. No keys or connection are needed. Landscape is convenient for flight. Portrait works for the maps.

## First flight

1. Open Views (the framing icon) and choose **Atlantic low**. It starts at 58° N, 24.5° W with 10 m winds. At the centre the reduced grid gives about 976 hPa. Look at the direction around the low. Drag to move the globe.
2. Open the **wind icon** and switch from 10 m to 850, 500 or 250 hPa. The arrows point downstream. Their size and animated speed are illustrative, with separate scales for air and sea. The numeric speed is in metres per second. The readout samples below the craft, even when looking sideways.
3. Compare **Southern winter** with the North Atlantic. Tap **Coriolis** in each view. Grey shows the starting direction and coral shows the free parcel after the displayed interval. The comparison repeats six hours in 30 seconds. Tap **Off** to remove the arrows. They hide below 10 km.
4. Choose **Gulf current** for the three-hourly regional ocean field. The cloud opacity falls while the current map is active so the coastline is easier to see. Use the UTC slider to compare hours. A missing ocean vector can mean land or no valid sample.
5. Choose **Cube seam**. Gold marks the boundary between two cube faces, cyan the subdivisions. The separate Grid button shows the terrain patches. Try hiding individual low, middle and ice layers with the wind panel.
6. Choose **June descent** for an automatic flight from 12,100 km to Collioure. Tap Pause to hover, Orbit to reverse or use the stick to take control. **High ice** starts at 14.67 km above the local ice layer. The clock normally advances one day in 1,800 seconds. Weather views reset to 09 UTC and pause the clock except for June descent. The UTC panel can restart it.
7. For thunderclouds, use **Storm from orbit** in the separate simulated storm section, then Dive. Lightning and audio are optional in Settings. June descent restores all three layers and removes the simulated storm.

After a guided flight, open Views and scroll to **Save flight report**. The report includes the engine, measured frame intervals, render sizes, cloud layers, UTC and storm state. Compare Cube and NASA on the same flight. The separate terrain A/B test disables the weather layers and flow map to isolate streaming.

## What the archive tells us

The archive represents one day of atmospheric and ocean model analyses. At the closest ERA5 grid point to Collioure (42.5° N, 3° E) the 09 UTC sample has 65.9% high cloud, zero low or middle cover, zero sampled precipitation, a 4.51 m/s surface wind and 1021.34 hPa pressure. It has almost no high cover by midday. Gaps between samples can hide events. Fine cloud geometry and weather effects are artistic reconstructions. The E06 storm is a separate synthetic encounter.

| Input | Samples used | Rendering |
| --- | --- | --- |
| ERA5 via ARCO | 0.25° low, medium and high cover, total precipitation, 10 m wind and mean sea level pressure at 00, 06, 09, 12, 18 and next 00 UTC | Cloud masks, weather probe, surface air and Flyby wind. The precipitation channel is reserved for later work. |
| NOAA PSL NCEP/NCAR Reanalysis 1 | East and north velocities at 850, 500 and 250 hPa every six hours at 2.5°, with 09 interpolated | Per-layer transport and wind arrows |
| HYCOM GOFS 3.1 | Global 09 UTC surface snapshot subsampled every 2° from 80° S, plus 1.6–5.2° E, 41–44° N on the 0.08° × 0.04° grid every three hours | Sea arrows and short-wave texture drift at the bay |

The Sun, Moon and stars follow the selected UTC date. The daily weather replay repeats by UTC hour even if the astronomy date changes. The next midnight sample closes the last interpolation interval, then playback resets to the first sample. Discontinuity at the daily reset is possible. There is no seasonal extrapolation or forecasting.

## Implementation and limits

- Both NASA 3DTilesRendererJS and the native cube quadtree share the same six weather faces, independently of terrain tile residency. A face has 193 × 193 cloud samples and 96 × 96 wind and pressure samples. The 16 × 16 visible subdivisions on each face are guides to a continuous field. Every boundary sample is shared, including corners. Weather is not simulated independently inside individual boxes.
- The cube data occupies one 193 × 193 × 73 RGBA8 WebGL2 array texture (10.4 MiB plus the CPU copy). The pressure and wind fields share slices. This leaves texture units for terrain, maps, optics and the existing storm. The optional flow canvas is capped at 20 Hz and uses about a thousand arrows at most on tablet screens.
- Global clouds use curved shells with separate projected heights. The globe shader traces each layer toward both surrounding sample times on the sphere using tangent-plane winds. Above the horizon at low altitude a cheaper outward shell lookup supplies the sky. Layer altitudes are rendering choices. Pressure levels are wind proxies and actual cloud bases and tops are unknown.
- The Collioure flight volume uses Flyby for low cloud, ocean, mist, shafts and film effects. The upper layers use depth samples at 4.65–6.40 km and 9.35–11.80 km with separate velocities. Fine motion continues at a minimum of real time when the UTC clock is held. Speed is capped for large time steps. The high-detail Flyby area remains local. The rest of the world uses the planetary renderer.
- The optional Coriolis view uses f = 2 Ω sin(latitude) for an unforced horizontal velocity in the local tangent plane. The archived winds and currents already reflect rotation. No additional force is added to those data. The comparison omits pressure gradients, friction and transport between latitudes.
- Ocean motion uses the nearby wet grid point 3.20° E, 42.52° N for the local texture and foam drift. At 09 UTC its components are −0.032 east and −0.268 north m/s. This leaves the original displaced wave geometry, shoreline mask and camera clearance in agreement. The currents do not drive a full ocean or coupled climate solver.

## Rebuild

Run npm ci once, then node scripts/build-earth.mjs. The source entry under npm run dev is /bench/demo-earth/. The baked inputs are committed and sufficient. To regenerate from public services, run python scripts/earth/bake_june.py /path/to/cache with curl, numpy, scipy and numcodecs available. Keep the download cache outside the project. See bench/demo-earth/maps/CREDITS.md for sources, attribution and processing. The HTML embeds these credits.

## Checks

- The repository suite passed 479 tests. The production Vite build completed with bundle-size and browser externalization warnings. The focused Earth and waterline suite passed 35 tests after the final ice adjustments.
- New checks cover face orientation, identical bytes along all cube edges for every time slot, UTC bracketing, the Atlantic low, water masks, the dateline, Gulf interpolation and the sign and magnitude of the inertial rotation in each hemisphere.
- Chromium with software WebGL2 and touch emulation ran /bench/demo-earth/ with Cube, including the Atlantic low, Gulf current, cube seam, winter view, Coriolis, high ice and simulated storm. The existing /bench/demo-flyby/ loaded Flyby 17 and its mist toggle responded without a GL error.
- With networking disabled, the NASA flight reached 1.6 m at Collioure, exported a flight report and returned to orbit. No GL errors were recorded at the sampled checkpoints. Subsequent visual refinements were checked in the standalone page, including the reduced cloud opacity for the current overlay and the ice layer. The Cube weather maps, layer switches and rain preset also ran offline.
- Physical Samsung Galaxy Tab A9 SM-X115 frame pacing, memory limits, touch feel, audio and sustained thermal performance still need a device playtest. Software WebGL2 timing does not predict mobile hardware FPS. The default is adaptive with 30 FPS pacing. Disable pacing in Settings to try 60 FPS.
