# E20 · Tomcat flight lab

Open **Fly World**. The F-14 starts at 540 km/h by default. Choose a speed before launching, hold + or − during flight (E or Q on a keyboard), or tap the top-left status, select a preset and tap **Apply speed**. Changing aircraft requires a new departure. The original Cessna remains selectable, and the offline Thoré survey still uses the Cessna. The HTML embeds both aircraft. Streaming new locations needs an internet connection.

## Flights to try

* **From Cerbère** takes you over the border in seconds. Use 540 km/h, Auto detail and a warm connection. In the first seconds of a cold launch, terrain can arrive before photography.
* **From Lacabarède** is the long route via Perpignan to Barcelona. In guided tests with level terrain it took about 31 minutes at 540 km/h, 19 minutes at 900 and 9½ minutes at 1,800. Turns get wider at high speed. Real flight times depend on coverage and loading.
* Choose **Kyoto** or **Girona**, then **Fly here**. Leave **World buildings + woods** on and Data saver off. Try the Cessna or a slower jet speed for a closer view.
* Drag the sky to inspect the aircraft. **Nose** switches to an unobstructed forward view. Return to **Chase** to see the exhaust. Moving the stick takes over steering. **Rejoin** returns to the route.

The jet uses an assisted 120 Hz coordinated-turn model with speed-dependent turn radius, roll and climb limits, a moving tangent frame, terrain assist and throttle-linked twin plumes. Speed limits of 324–1,800 km/h are experimental controls. The model omits detailed aerodynamics, fuel, Mach limits, engine performance curves and cockpit instrumentation. Do not use for navigation.

## Measure your own ceiling

Wait for the first photos and a steady speed. Open the status pill and press **60 s speed test**. Fly straight, leave the app visible and reopen the pill after the countdown. Read achieved ground speed, FPS, hold seconds and the share of time with any photo and with fine z16 imagery. Export the JSON in **Connection, saved tiles & tablet tests**. Keep precise trace off unless you want to share your route.

A suggested test for the Galaxy Tab A9 is at least 29 mean FPS, no terrain holds, at least 95% photo time and achieved speed within 5% of the target. For a fine-detail test, aim for ≥95% fine imagery over France or inland Spain. Elsewhere only regional photos are expected. Repeat along a fresh stretch at 540, 720 and 900 km/h. Inspect the slower 10-second windows in the report. Terrain complexity, battery temperature and network load matter. A single run cannot establish a universal top speed.

**Auto detail** switches to regional terrain and imagery above 918 km/h and restores close layers below 846 km/h. **Keep detail** continues requesting fine coverage at all speeds. Data saver and high fallback override these settings. Missing terrain may hold the flight. Real-world services can return gaps or delay imagery. The jet keeps the E19 four-request ceiling, peak start rate of eight requests per second and progressive GPU uploads.

## Controlled streaming experiment

Run `node scripts/earth/speed.mjs` after installing dependencies. The script runs the production tile selection, cancellation, queue and commit logic with a virtual clock. It substitutes a fixed delivery time per request. Each flight follows a straight 163° bearing from Lacabarède, with 20 seconds of warmup and 180 measured seconds at 30 simulated frames/s. The table shows how often a complete z16 image and its terrain chain were ready beneath the plane in Keep detail mode.

| Speed | 300 ms | 800 ms | 1,500 ms |
|---|---:|---:|---:|
| 360 km/h | 100% | 100% | 100% |
| 540 km/h | 100% | 100% | 99.6% |
| 720 km/h | 100% | 100% | 84.1% |
| 900 km/h | 100% | 100% | 49.9% |
| 1,200 km/h | 100% | 98.8% | 1.1% |
| 1,800 km/h | 100% | 35.5% | 0% |

At 1,800 km/h with 1,500 ms simulated latency, Auto detail retained regional imagery for 100% of the measured frames. Keep detail retained some imagery for 84.5% and spent 3.4 seconds waiting for the root elevation tile. The experiment excludes actual networking, variable tile sizes, service failures, decoding, GPU cost, turns and the terrain look-ahead guard. It measures queue capacity only. Tablet FPS and sustained real-world performance are unverified.

## International scenery

E19 national imagery and elevation selection is unchanged. Up to three additional z14 OpenFreeMap tiles can supply mapped footprints and woodlands outside France. The worker splits grouped polygon features, applies a stable selection and bounds generated geometry. Simplified roof heights use the available rendering attribute or a fallback. Individual tree positions and sizes are synthetic inside mapped woodland. Both are incomplete, particularly in dense cities. Vector data can arrive later than imagery. Disabling **World buildings + woods** removes these international overlays. They are held in memory only, excluded from saved packs and disabled in cached-only mode. The E19 tile cache remains bounded.

In a browser check, a live Kyoto tile generated 722 buildings and 580 tree crowns. A separate Girona-area vector decode generated 456 buildings and 215 crowns. Counts depend on the map version and renderer budgets. Neither check measures inventory completeness. See [credits](../bench/demo-earth/maps/CREDITS.md).

## Build

Use Node 24, `npm ci`, `npm run dev` and the normal `/bench/demo-earth/` entry. Run `npm test`, `npm run build`, then `npm run build:earth` to produce `dist/Earth-to-Space-E20.html`. The [E19 flight card](Earth-to-Space-E19.md) covers cache formats, the route and provider setup. Also allow HTTPS connections to tiles.openfreemap.org for optional scenery. The source delta includes the full E19 and E20 changes since the E18.1 merge.
