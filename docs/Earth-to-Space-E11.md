# Earth to Space · E11 · Moving light and shadow

Open Earth-to-Space-E11.html in a WebGL2 browser with the network disconnected. At the normal development entry `/bench/demo-earth/`, the same controls apply. The experiment branches from E10 at `8a2e320`. Cube and NASA 3DTilesRendererJS share the same lighting code.

## Tablet flight

1. Choose **Views → Shadow flight · 36 s**. Cross 26 km of the Brittany coast on June 21 at 10:36 UTC. The camera descends from 19 to 9 km, looking towards the solar reflection. Pause near 18 seconds or use **Brittany coast** for the same view at 14 km. Steer to take control.
2. Keep the camera still. Toggle **Settings → Cloud shadows**. Look for an irregular interruption in the reflection and cooler patches on land. The shapes change as the wind moves. The Sun stays fixed in these presets until you advance the clock.
3. Try **Land shadows** over Brittany and **Atlantic glint** over the Azores. **Low cloud drift ×30** accelerates the planet's low cloud detail and its shadows. Switch it off for normal wind speeds. It leaves the astronomy, simulated Flyby storm, ocean and upper layers on their usual clocks. Pausing the guided camera leaves the weather running.
4. **Sunlit gaps** and **Sunrise · 36 s** show the view from near the cloud tops. Compare **Volumetric sunlight** independently of **Cloud shadows**. Keep 3D cumulus and the low layer enabled for the detailed light grid.
5. Switch engines and repeat. On the SM-X115, compare FPS, quality tier and render size at the same viewpoint after streaming settles. The terrain-only Run A/B benchmark disables weather. Use the normal scene to assess the lighting cost.

## How the paths meet

The planetary camera, cloud pass and ground receivers share a 72 km solar transmission map. The map stores four heights through the 0.62–4.1 km low band. A sample on a mountain projects to a different position and height in this map from one on the ocean. The same field attenuates incident light in the atmosphere, softens the transition into shadow and lights gaps between towers. Backlit thin edges brighten and distant towers lose contrast.

The surface calculation attenuates the direct solar term, including water glint. Skylight and city emission are separate. Mesh normals shade direct terrain light before cloud compositing. Outside the local grid the effect blends into a displaced column estimate, then coarse coverage at orbital scales. The upper decks use a simpler opacity approximation. The grid fades out by 27 km, near the equator and near sunset. This is an approximation to scattering and shadow transport. It does not solve multiple scattering.

The planetary shader occupies 16 fragment texture slots. The storm atlas and local transmission map are mutually exclusive and share one binding. E11 reuses E10's 152–256 square RGBA8 allocation and adds lookups during atmospheric integration. Collioure uses Flyby 17's own directional visibility cache on land and water. The integration connects the same shadow switch there and retains storm ambient darkening, mist, waves and lightning. No shared Flyby files or assets changed.

The June archive has very little low cover near Collioure at 09 UTC. Brittany and the Azores were selected for visible broken cloud. At these scales the global and regional surface maps look soft. Only the existing survey areas have fine detail.

## Verification and recovery

Build with `node scripts/build-earth.mjs`. Run `node --test tests/demo-earth/*.test.js tests/demo-flyby/waterline.test.js` and `npm test`. The new tests exercise the sampler count, flight path, local material bindings, cache reuse, wind refresh and restoration of the storm slot. Chromium testing uses WebGL2 software rendering. Tablet frame rate, sustained heating and battery use still need hardware testing.

## Proposed next steps

Keep the two terrain engines, the SM-X115 performance target and an offline build at each milestone. Preserve main and Flyby until validation.

| Step | First playable check |
| --- | --- |
| E12 · Living weather | Follow one evolving cell from orbit through growth, anvil, rain curtain, internal lightning and decay. Keep the June observations as the background weather. Distinguish simulated evolution from observations. |
| E13 · Worldwide terrain | Stream elevation and biome detail away from surveyed sites. Compare parent fallback, memory and flight continuity in France and abroad. |
| E14 · Planetary water | Connect offshore wind and currents to regional wave spectra. Check coastline, rivers and inland water against the terrain. |
| E15 · Continuous detail | Revisit orbital-to-ground transitions, surface detail, roads and infrastructure without abrupt changes or repeating textures. |
| E16 · Spacecraft | Integrate the selected craft, handling, cockpit and atmospheric re-entry. |
| E17 · Beyond Earth | Start with a continuous Earth–Moon flight, astronomical lighting and lunar terrain. |
