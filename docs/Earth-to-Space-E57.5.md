# E57.5 · Wind and cloud water

## Try it

In the Earth demo, open Flights → Lab → A year from orbit. Pause on 1 January. Select Orbit, 15 km and Ground to compare one column over Spain. In Orbit, tap or drag to move the pin. At the two lower heights, drag to aim. The label above the date gives the dominant profile at the centre. Play at 1 day/s for moving weather or select 60 s/day or 180 s/day for day and night. Slow playback starts at local mean noon. The clock then shows local mean solar time. The fast speeds preserve the daylight tour. Exit restores the parked view.

For the wind experiment, open Earth-E57.5-Fluid-Map.html. Toggle Wind and Pressure independently. Switch from Cloud water to Wind only. Follow the moving white dots on the east side of a low north of the equator and then one south of it. Compare the direction around a high. The jet can carry systems eastward in both hemispheres. The map shows the cloud signal before the seasonal and 3D rendering stages. Weather dates match the year slider, independent of the lighting clock.

## What drives the map

- The existing five seasonal templates supply a low and middle cloud fraction proxy for moisture. This is a scripted synthetic year. The archive and its wind fields stay separate.
- A 160 × 80 latitude and longitude grid transports horizontal velocity, vapour and condensate. Prescribed migrating pressure centres drive opposing circulation and weak inward or outward flow. A background wind, seasonal tropical lift and frontal bands supply forcing. Backtracing samples the previous fields every six simulated hours. Convergence and lift lower the saturation threshold. Evaporation returns water to vapour and fallout removes some cloud water.
- Longitude wraps. Zonal distances use a bounded cosine factor. Circulation weakens at the equator and transport fades near the poles. This single horizontal layer omits vertical dynamics, an independent pressure solve and strict mass conservation. It cannot predict weather.
- Overlapping five-day integrations have a two-day warm-up and handoff. This bounds random-seek work and reproduces the same texels at the year boundary. A 51,200-byte RGBA8 texture packs cloud and lift signals for two adjacent steps. The solver and seeds use about 1.27 MiB of typed arrays including that map, excluding the existing atlas, JS overhead and GPU resources. The optional diagnostic adds a separate CPU velocity buffer.
- Orbit borrows the local cloud sampler and removes the old rigid rotation. The CPU and GLSL combine the same simulated values with the three seasonal cloud layers. The two close cameras use the selected column to blend six formation profiles, change cloud bases and darken wet fronts. A second spatial scale bends the repeating tile. This still uses Flyby detail and the existing local wind path, with 180 seconds of detail motion per simulated day. Tiny features can recur or differ across camera cuts. Simulated rain intensity controls shading and haze. This change does not add a precipitation or aircraft dynamics solver.

## Reproduce

From the repository root with its usual dependencies and assets installed, run the following.

```sh
node --test tests/demo-earth/*.test.js tests/demo-flyby/post.test.js
node scripts/earth/build-fluid.mjs
node scripts/build-earth.mjs --living
python scripts/earth/check_year.py http://127.0.0.1:5199/bench/demo-earth/
python scripts/earth/check_year_views.py dist/Earth-E57.5-One-Sky.html
```

The living build uses the existing private flight assets. Start Vite on port 5199 for the URL test. Set CHROMIUM to the local executable if needed. No private assets are included in the source delta.

## Verification

348 Node checks passed. The normal Vite entry and offline WebGL 2 touch route passed on desktop Chromium with software rendering. A pinned comparison matched date, position and cover across all three views. A separate orbital capture checked noon, dusk, midnight and dawn, with city lights visible at midnight and a dark ground view. Over the open Pacific, the existing sparse brightness probe flagged midnight as blank even though the captured limb and star field were visible.

A full-year wind check sampled a ring at four grid cells around each centre at the start of every day. All 5,840 mean tangential velocities had the intended sign. The committed test samples representative dates and handoffs. This verifies the velocity field. It does not imply every rendered cloud traces a complete spiral.

The optional HTML map was opened with networking disabled. Playback, scrubbing, layer selection and both toggles were checked. Tablet frame time, thermal behaviour and the degree of remaining local repetition need device testing.
