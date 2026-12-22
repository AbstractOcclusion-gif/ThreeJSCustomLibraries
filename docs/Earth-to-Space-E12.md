# Earth to Space · E12 · Storm chase

Start with `Earth-to-Space-E12.html` in a WebGL2 browser, or use the normal Vite entry at `/bench/demo-earth/`. The standalone file contains the weather data, maps, sound and workers. Both the Cube quadtree and NASA 3DTilesRendererJS remain available. E11 is preserved at `26c08d6`.

## Flight card

Choose **Views → Storm chase · 60 s**. The camera starts 340 km over the Gulf of Lion and finishes about four metres above sea level at Collioure. The Sun is held at 08:30 UTC on June 21, 2020. The sequence uses simulation time and may take longer on a slow device.

| Flight time | What to watch |
| --- | --- |
| 0–14 s | The gulf front resolves into a growing cell as the camera descends. |
| 14–23 s | Secondary towers rise beside the main updraft. |
| 23–35 s | The anvil spreads eastward. The camera climbs towards its top and turns into the southern flank. |
| 35–46 s | The flight enters cloud, crosses the rain shaft and descends into the Flyby ocean scene. |
| 46–60 s | Rain eases and the cell dissipates over the harbour. |

Pause and resume with the bottom flight button. Steer to take control while the storm continues. Open Views again and drag **Storm age** to leave the guided route and inspect the same cell at a fixed camera position. **Animate storm** restarts the simulation from the selected age. At 60 seconds it starts over.

- **Watch it grow** holds the viewpoint while the storm develops.
- **Anvil**, **Rain curtain** and **Orbital view** hold the storm at specific ages.
- **Twilight** moves the Sun to 19:04:48 UTC. Enable **Lightning** in Settings to see the internal glow. Turn it off to suppress flashes. Sound has its own switch.
- **Clearing** starts at 24 metres during decay. The original **Storm · 13 km**, E11 shadow flight, ordinary June flights and their controls remain available.

## Model and boundaries

This is one simulated thunderstorm. The June archive supplies the background and bay wind. The geography is fixed, the cell moves with an accelerated horizontal wind and the eastward anvil shear is authored. The storm age, growth, simulated rain and charge releases do not reconstruct an observed event. The anvil and tower heights are separate during decay. The main tower reaches approximately 10.75 km. The earlier ordinary low-cloud band stays at 0.62–4.1 km.

A deterministic 112³ single-channel volume stores the shape of the updraft and side towers. It occupies 1,404,928 bytes before driver overhead. Both renderers use the same growing body, ice cap, wind displacement, light probes and three-scale turbulence. The near volume uses the existing adaptive cloud pass, with a maximum of 56 samples per ray. At orbital distances it fades to a cheaper regional estimate. The main planet shader keeps its 16 sampler budget. The extra 3D texture belongs to the cloud passes.

Flyby retains the sea, terrain, fog, rain particles, ground bolts, sound and scene-depth handling. A shared rain footprint drives the visible curtains and the local rain probe. Particle streak detail, local surface shadows and bolt placement are approximations. The time slider controls cell development. Waves, background weather and already playing effects have independent clocks. Internal light and local bolt effects obey the existing Lightning control.

## Verification and performance

Run `node scripts/build-earth.mjs`, `node --test tests/demo-earth/*.test.js tests/demo-flyby/waterline.test.js`, `npm test` and `npm run build`. The tests cover the age envelopes, repeatable volume, pause and seek, route, local rain overlap, shader integration and restoration of the ordinary weather state. Test both engines with the ordinary Views controls. The terrain-only Run A/B benchmark disables weather.

Chromium software WebGL2 checks exercise the normal scene and the network-disabled HTML. They do not measure Galaxy Tab A9 performance. Compare frame rate and adaptive quality at the anvil, under the rain curtain and at the sea. Watch for flicker during the camera handoff. The guided flight report includes cell age.

## Next experiment · E13 loadable Earth patches

Try a second survey immediately south of Collioure around Port-Vendres and Banyuls. Reuse TerraSketch georeferencing, height data, coast and infrastructure masks. Define one local pack format for both engines. First prove an offline file picker can load a pack on the tablet while the parent terrain stays visible. Then fly across the seam both ways, unload it, and verify memory recovery, identical weather coordinates and continuous water levels. Preserve the E11 roadmap for E14–E17.
