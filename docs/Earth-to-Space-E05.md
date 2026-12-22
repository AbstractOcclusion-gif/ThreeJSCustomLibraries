# Earth to Space · E05

Experimental branch `experiment/earth-to-space-e05` follows E04 `cb46f1e`. The two terrain selectors, NASA 3DTilesRendererJS and Cube, use the same height source. Both hand off to Flyby 17 near Collioure. The comparison measures planetary tile selection and streaming. It cannot rank two different local oceans.

## Tablet flight

Download Earth-to-Space-E05.html and open the saved file in a WebGL2 browser in landscape. All runtime assets, shaders and workers are embedded. For the development build use `npm run dev` and open `/bench/demo-earth/`. To rebuild the offline page use `node scripts/build-earth.mjs` after installing the locked Node dependencies.

1. For a baseline, select NASA and tap **Dive**. Let the guide reach sea level. **Views** is the viewfinder beside the UTC clock. Save the flight report from that panel and tap **Orbit**. Repeat with Cube. Steering interrupts the guide.
2. Open **Views → Rough coast**. Watch the narrow strip between the waves and the road through several deep troughs. Switch back to a quieter sea in Settings. The survey shortcuts freeze time in daylight and hide clouds for inspection. Re-enable Clouds and Advance time to restore motion, or reload for defaults.
3. Try **Ravaner** for the D114 crossing, **La Massane** for broad channel banks, **D914 viaduct** for deck clearance and **63 kV line** for lattice pylons and sagging conductors. Use **Coastal roads** for a wider view. The joystick steers and the altitude controls change height.
4. Open **Settings → Collioure · Ground features**. Toggle roads, rivers, bridges and power. **Fill seasonal streams** wets otherwise dry channels. The original photograph and graded terrain stay in place when overlays are hidden.
5. For international terrain, try Porto, San Francisco, Kyoto and Cape Town from Views. Compare NASA and Cube after the pending count settles. Return to Collioure using a local view.

## Shoreline

A rough-sea sample at local east 2230.47 m and south 1183.59 m exceeded the 0.88 m terrain despite lying about 12 m inland. The water vertex shader and CPU camera query now use the same signed coastal distance in Flyby's existing surf atlas. Wave displacement fades over the first 34 m offshore. The fragment shader rejects land after horizontal displacement. Submerged fragments of the terrain photograph are excluded on the sea side so deep troughs cannot expose a second, static surface. Raster resolution still limits narrow inlets and shoreline detail. There is no flood or run-up simulation.

## Local data and approximations

The offline 8 × 8 km bay square uses Lambert-93 bounds (703000, 6154000) to (711000, 6162000). Its origin is (707000, 6159000) with positive Z south. See [data credits](../bench/demo-earth/maps/CREDITS.md). The region fades into the original Flyby coverage at its edges.

- IGN BD TOPO supplies 2,565 road sections, 61 permanent and 107 selected seasonal watercourse sections, two river surface polygons, 54 elevated road sections matched to mapped bridges and one 63 kV line with eight supports. Sections are individual features, not a count of distinct roads or structures.
- TerraSketch grades in-bounds road profiles and carves eligible permanent channels. A signed 1024² height delta at 1/32 m precision is bounded to −2 to +1.5 m. Original elevations below 2 m and the outer ten cells stay unchanged. The worker, pilot and clipmap read the same heights.
- InvestorsJourney's RoadField and watercourse projection inform a single 2048² RGBA8 mask with signed road and bank distances plus channel phase. Flow on the terrain is a visual effect. Widths can be inferred from road class or river width bins. Seasonal flow is manual. Bridge ramps, piers, conductor sag and tower silhouettes are approximations. Three absent pylon heights use 26 m. Deck clearance follows visible decks. Wires and trees have no collision model.
- InvestorsJourney's BridgeLayer and PowerNetwork supply adapted geometry, deck queries, projection of cable ribbons and support frames. Decks and piers share one batch. The lattice and wires each use another. The ground mask takes about 21.3 MiB including mipmaps. The city atlas can use up to another 21.3 MiB. The four elevation grids total about 516 KiB before duplication for the worker.

## International test

Each of the four 5.1 km squares contains a 1024² map styled from real OpenFreeMap/OpenStreetMap transport, buildings, water and land cover, plus a 257² resampled Mapzen height grid. These are cartographic previews with relief. The global 2 km minimum altitude remains outside the Flyby region. There is no worldwide high-resolution download, 3D street scene or international electrical survey in this build. Extra grid samples do not increase the resolution of the original elevations. Unsuitable for navigation.

## Optional data regeneration

The included assets suffice to build and fly. For a data refresh use an empty working directory outside the repository. Set ROOT to this checkout and put the directory containing the TerraSketch package at revision d733b881ad791e0eb986f5368fce46e169ae9bf1 on PYTHONPATH. Install requests, numpy, scipy, shapely 2, Pillow and mapbox-vector-tile plus TerraSketch dependencies. The InvestorsJourney reference revision is 42f6671a12a1412485f752d8a1178b5d75750e60. The adapted runtime code lives under `bench/demo-earth/networks/`.

```sh
python "$ROOT/scripts/earth/fetch_collioure.py"
python "$ROOT/scripts/earth/bake_site.py"
node "$ROOT/scripts/earth/bake-fields.mjs"
python "$ROOT/scripts/earth/banks.py"
python "$ROOT/scripts/earth/global_fetch.py"
python "$ROOT/scripts/earth/bake_world.py"
```

The fetchers cache source responses. Reusing an input directory preserves its snapshot. A fresh download can change surveyed features, tile versions and regression fixtures. Review counts and attribution before replacing committed packs.

## Verification

- The full Node suite passed 471 tests. E05 checks cover the shoreline, deck queries, line clearance, road and channel registration, unchanged sea elevations and international DEM selection. The Vite production build and offline build completed. Regenerating all five new map assets from cached inputs yielded byte-identical files.
- At `/bench/demo-earth/`, simulated touch toggled the D914 deck off and on, toggled the remaining ground controls and switched engines. Ravaner, San Francisco, Porto, Cape Town and the rough coast rendered in the same session, including a change to portrait. At `/bench/demo-flyby/`, the original Flyby 17 loaded and the Mist switch changed state without a WebGL error.
- Chromium WebGL2 with network access disabled reached the 1.6 m endpoint in both engines. The NASA descent used the first coastal fix. The Cube descent and the rough-sea checks also include the final submerged photo mask. Automated captures use software graphics. These timings cannot establish whether the Galaxy Tab A9 SM-X115 meets the 30 FPS target. Test sustained flight, peak memory and the 60 FPS stretch goal on hardware.
