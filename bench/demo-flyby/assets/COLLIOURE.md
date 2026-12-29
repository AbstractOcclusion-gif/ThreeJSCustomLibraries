# Flight 12 · Côte Vermeille

The 32 km square is centred at Lambert-93 (707000, 6159000) m. Positive X runs east, positive Z south. A second 8 km square centred 1 km south gives the bay more detail. A variable border around 2.4 km wide grades into the open ocean. This is a finite scenery region for a flight demo. Its modified borders, coastline, obstacles and simulated weather make it unsuitable for navigation.

## Sources and adaptations

- [IGN Géoplateforme](https://data.geopf.fr/wms-r?SERVICE=WMS&REQUEST=GetCapabilities) RGE ALTI high-resolution elevation and BD ORTHO aerial photography, accessed 21 December 2026 via WMS-r. [Licence Ouverte 2.0](https://www.etalab.gouv.fr/licence-ouverte-open-licence/). Elevations resampled and filtered with TerraSketch, imagery colour-adjusted and compressed. Gaps in the southern imagery use synthetic ground colour.
- [Mapzen terrain tiles](https://registry.opendata.aws/terrain-tiles/) N42E002 and N42E003 fill missing southern border elevations. European relief uses Copernicus data and information funded by the European Union (EU-DEM). Global GMTED2010 and SRTM courtesy of USGS, ETOPO1 from NOAA. [Source credits](https://github.com/tilezen/joerd/blob/master/docs/attribution.md).
- IGN BD TOPO buildings, accessed 21 December 2026 via Géoplateforme WFS under the same Licence Ouverte 2.0. TerraSketch resolves the footprints and estimates missing heights and roof pitches. The bay pack uses 6,548 oriented house approximations and 36 more detailed footprints. Façades, roofs, tower, battlements and window lighting are illustrative.
- Tree density combines the TerraSketch forest channel with aerial colour and excludes water and the bay building footprints. Individual trees are procedural. Flyby 17 has supported aircraft contact with buildings since C03. Trees remain visual only.
- Offshore depths are synthetic. The library's Ocean Shore bake supplies distance, direction and slope to the surf shader. Only the detailed bay grid supports individual breakers. Their foam fades with pixel footprint and range. The regional layer provides shoal colour at greater distances.

## Rebuilding the regional pack

The offline HTML and the gallery use the checked-in assets directly. The optional Python bake uses [TerraSketch](https://github.com/AbstractOcclusion-gif/TerraSketch) at d733b881ad791e0eb986f5368fce46e169ae9bf1 on PYTHONPATH. Run scripts/bake-flyby.py by absolute path in an empty scratch directory with Python 3.12, numpy, scipy, pyproj, rasterio, scikit-image, scikit-learn, requests and Pillow 11.3.0. It caches the source rasters, the five WFS responses and TerraSketch PNGs there. Live data can change between bakes. Then run `node scripts/bake-flyby-shore.mjs` from the library root after `npm ci`. Regenerate the shore whenever the heights or grid blending change.

- The region and bay photos are 2048 and 3072 pixels wide. The two north-first 1024² grids in collioure.gz each contain little-endian 16-bit delta-coded heights (reset at each row, 32 steps/m, offset −64 m), then one byte per cell for canopy density. Height spacing is about 31 m and 8 m. The outer 480 m of the bay blends into the regional grid.
- buildings.bin uses eight signed little-endian 16-bit fields per record. X and Z are in quarter metres, then length, width, eave height and roof rise in decimetres, yaw in 0.0001 radians and foundation elevation in decimetres. landmarks.json stores X/Z outlines and wall heights in metres.
- surf.gz stores two matching RGBA8 grids. Decode signed distance in metres with `(R - 32) / 0.75` and direction towards shore with `(GB - 128) / 127`. A encodes the clamped slope times 255.

## Flyby 17 C04 · True Colours

True Colours supplies the underlying building and ground materials for both views in C05.

The colour bake uses IGN BD ORTHO and BD TOPO, retrieved from Géoplateforme on 22 December 2026 under Licence Ouverte 2.0. It matches the TerraSketch oriented rectangles to source polygons, trims their edges, rejects deep shadow, bright clipping and likely vegetation, then estimates a median roof colour. The 61 occupied tiles were requested at 20 cm per pixel in dense areas and 40 cm elsewhere. Actual detail depends on the underlying imagery. This build matched 6,548 polygons and accepted 6,274 roof samples. The other 274 use stable fallback colours. Colours include a correction for haze and dynamic lighting. Rooftop practice pads retain their own materials.

Wall and shutter combinations are illustrative, inspired by [Collioure's colour chart](https://collioure.fr/wp-content/uploads/2025/04/Nuancier_menuiseries_RAL.pdf) and [heritage study](https://collioure.fr/wp-content/uploads/2025/04/ZPPAUP.pdf#page=91). Material and use fields guide the choice of finish. See [Cerema's material codes](https://doc-datafoncier.cerema.fr/doc/guide/ff/dmatgm-dmatto-materiaux-des-murs-et-des-toits). The bake used 2,994 plausible storey counts and found 3,655 records with specific roof materials. Building outlines and the three fictional helipads remain as in C03.

- `colours.bin` contains 16 bytes per regular lot in the same order as `buildings.bin`. The four groups contain roof RGB and covering, wall RGB and storey count, shutter RGB and finish, then four side occlusion factors.
- `harbour.webp` is a 2048² north-first crop over 1,600 m, from x = −800 to 800 and z = 0 to 1,600. It includes local darkening around the rendered footprints. It fades into the original image toward the edges and at distance.
- Both assets ship in the offline HTML. To rebuild them after a change to the lot layout, run `scripts/bake-flyby-colours.py` by absolute path in a separate empty directory with Python, NumPy, SciPy and Pillow. The working directory caches five WFS replies and 61 aerial tiles. Keep those inputs for a reproducible bake. Live sources may change. The script writes the two derived assets in this repository. Run `node scripts/build-flyby.mjs` to package the HTML.

## Flyby 17 C05 · Living Architecture

With a vertical aircraft available, open Settings → Rooftop 01. Compare Before (C04) and After (C05) while hovering, paused or parked. Façade and Roofs pause at fixed viewpoints. Back restores the flight camera while paused. Fly resumes flight. The Living Architecture checkbox and the B key control the same detail layer from any location.

The C05 layer uses C04 storey counts, window spacing, roof pitch, shutter colours and neighbouring wall coverage. It places balconies, ironwork, flower boxes, awnings, shutters, gutters, chimney pots, ridge tiles, aerials, skylights, solar panels and rooftop equipment procedurally. These features are illustrative. No new survey or colour bake is required.

The renderer groups nearby parts into at most four instanced draws for solids, cutouts, chimney pots and contact shadows. Flight quality adjusts the detail radius and instance budget. The landing zones remain clear, and switching detail levels leaves the underlying building contacts unchanged. Individual fixtures have no collision shapes.

## Flyby N01 · Roads, rail and bridges

The network bake uses IGN BD TOPO road and railway segments (`troncon_de_route`, `troncon_de_voie_ferree`), retrieved from Géoplateforme WFS on 27 December 2026 under Licence Ouverte 2.0. It covers the 8 km bay only. This build holds 4,539 segments on the ground, about 511 km including tracks and footpaths, and 99 elevated spans. The 14 tunnel segments are left out, so the track disappears where it goes underground. Carriageway widths and lane counts are the surveyed ones where BD TOPO has them. Surface colours, painted lines, rails, parapets and piers are illustrative. A deck runs on a straight grade between the terrain heights at its two ends. Spans with less than 3.2 m of clearance in the 8 m terrain grid are drawn solid to the ground.

- `networks.gz` holds two north-first 2048² grids over the bay. The first has four bytes per texel: the two ends of the nearest centreline segment as X and Z offsets from the texel centre, in quarter metres around 128. The second has two bytes per texel: an index into `kinds` in `networks.json`, or 0 where no centreline passes within 14 m, then how far along its road the kept piece starts, in 256ths of the 13 m dash period.
- `networks.json` lists each kind as half width in metres, surface level (0.25 earth, 0.5 gravel, 0.75 asphalt, 1 marked asphalt) and a rail flag, then each elevated span with its kind, width, level and X/Z points in metres, then each wall with its kind and X/Z/top points in metres (a null top where BD TOPO has no altitude).
- To rebuild, run `scripts/bake-flyby-networks.py` by absolute path in an empty directory with Python and NumPy. It caches 32 WFS replies there and writes both assets. Run `node scripts/build-flyby.mjs` to package the HTML.

## Flyby N02 · Carved roads and ground detail

Roads, tracks and the railway are levelled across their width, with a 1 m verge and a 3.5 m shoulder back into the hillside. Their height is read at the centreline from a copy of the relief smoothed over about 11 m, so a road cuts through bumps and fills dips. Footpaths narrower than 2.4 m keep the surveyed ground. The relief is still the 8 m grid, so cuttings and embankments are smooth slopes. Near the aircraft the terrain mesh now has 1.5 m cells in place of 6 m, 96 to a ring, with two more rings to keep the same reach. Only the two finest rings are carved, about 150 m around the aircraft: coarser cells cannot hold a road-wide bench, and beyond them the road is painted on the surveyed relief. Trees keep 1.5 m clear of any road or path.

Below about 0.9 m per pixel the ground, tracks, paths and ballast take their grain from four of the library's CC0 [Poly Haven](https://polyhaven.com) colour maps in `assets/terrain` (`sparse_grass`, `dry_ground_rocks`, `gravelly_sand`, `grass_path_2`). Each is divided by its own average colour, so the aerial photo keeps its hue. The library's anti-tiling runs at full strength, and each layer is multiplied by a wider, turned copy of itself, so no repeat shows on open ground. Asphalt is still procedural, with the gravel map as fine aggregate. No new data was fetched for this batch.

## Flyby N03 · Walls, quays, ruins and dashed lines

The same bake now reads BD TOPO `construction_lineaire`, retrieved from Géoplateforme WFS on 27 December 2026 under Licence Ouverte 2.0: 183 retaining walls (22.7 km), 49 quays (6.9 km), 16 walls and 127 ruins in the bay. The surveyed line is the wall's axis and its altitude the top of the wall. Because the 8 m relief does not hold the terraces behind them, each top is kept between 0.8 and 4 m above the ground for retaining walls, with similar limits for the other kinds. Thicknesses, stone colours and courses are illustrative. Walls are visual only: aircraft pass through them, as with trees.

Marked roads carry a dashed centre line, 3 m in every 13 m, measured along each BD TOPO segment, so the pattern restarts at junctions. Decks keep an unbroken line.

## Flyby T01 · EZ-Tree oaks nearby

The forest's near trees (up to 112, within 100 m of the aircraft) use the library's own EZ-Tree oak, `assets/trees/ez-oak-lod2.glb` (source and licence in `assets/trees/README.md`). `ez-tree.js` scales it to the planted height and crown radius and enlarges its leaf cards so the light LOD2 crown reads as closed; the forest's own shader lights its bark and leaf photos. Farther trees are still the crown cards. The Settings box "EZ-Tree oaks nearby" switches back to the generated tree.

## Flyby 17 N06 · Low passes over Collioure

Based on experiment/flyby-eztree-woods-t01 at e760683d9794aaccfb3d67224d7332517e960854. Only this bench and its own bakes change. Open /bench/demo-flyby/ or build the single offline HTML. Open Settings and choose Roadside, Vineyard, Woodland or Shallows. A view pauses flight. See T01 and See N06 switch all fifteen new effects together. Use Settings for individual switches and Fly to return. The comparison keeps the existing weather, aircraft and earlier settings. The T01 button switches off the new effects in this build. The original executable is unchanged.

### Survey and inference

Added IGN BD TOPO V3, BD Forêt V2, BD ORTHO and LiDAR HD from [Géoplateforme](https://data.geopf.fr/), obtained 28 December 2026, [Licence Ouverte 2.0](https://www.etalab.gouv.fr/licence-ouverte-open-licence/). The geographic frame and north-first orientation are those of the bay above. The bakes use the WFS collections BDTOPO_V3:haie, BDTOPO_V3:zone_de_vegetation, LANDCOVER.FORESTINVENTORY.V2:formation_vegetale and IGNF_LIDAR-HD_METADONNEE:metadata. Only derived data is shipped.

- The 8 km bay query returned 755 hedge lines, 1,503 vegetation features including 557 vineyards, and 214 forest records. Features may intersect an edge. Road, rail, water, building and distance checks can remove individual plants. Hedge axes follow the survey. The geometry along them is illustrative. No fences are inferred from cadastral boundaries.
- The 50 cm MNH measures height above the ground. Fifteen 1 km tiles cover parts of the central bay and one pine hillside. Each 4 m cell stores an upper-quartile height proxy. A separate local-maximum pass found 10,808 treetop candidates in mapped woodland, retaining at most one per 12 m planting cell. Canopy, road and building checks still apply. The model includes objects other than trees, and the surveys can differ in date. Existing tree placement and heights fill gaps. The relief grid, road cuts, buildings and physics are unchanged.
- BD Forêt identifies stands. Pine and conifer zones use four rendered views of the kit's Innerscene pine, with denser sprays. Mixed areas pick pine on a seeded fraction of sites. Evergreen and deciduous oak, chestnut and beech classes vary crown proportions and colour on the existing broadleaf template. These are visual approximations. The pine uses impostors even at close range. Oak impostors follow the T01 near oak setting. Four azimuth views are baked from the actual enlarged EZ-Tree leaf geometry. Tree switches are staggered between 86 and 114 m. The existing far fade ends at 1,140 m. A change of viewing angle or level of detail can still reveal a switch.
- Four 320 m squares of additional BD ORTHO imagery cover Roadside, Vineyard, Woodland and the Treetops start. The requested spacing is 31.25 cm. Edges and distance blend back to the existing imagery. The vineyard reader uses local Fourier peaks in the luminance image to estimate row direction, pitch and phase in 167 mapped 12 m patches. It accepts wavelengths of 1.45 to 3.3 m. Low-confidence areas use the parcel axis. Vines are scaled bush proxies. Individual plants, row endpoints and growth stages are inferred.
- The four Poly Haven maps have independent scale, stochastic sampling and distance fade controls. The fine setting spans 1.04 to 1.48 m per map. Detail fades from 14 to 95 m and with increasing pixel footprint. Planting combines a colour score from the bay orthophoto with IGN land cover. The demo reuses kit meadow blade geometry and the EZ-Tree bush from the tree bench. Instanced grass and woody plants have separate buffers capped at 4,600 and 3,600 clumps. Eco cuts those caps by 40 percent. A world-aligned 256² mask darkens soil under woody plants. Plants have no colliders.

### Design references

[WeedsJS](https://github.com/maxliebscher/WeedsJS/tree/67726ed/src) informed the seeded row layout, site variation and buffer reuse. [WateryJS](https://github.com/maxliebscher/WateryJS/tree/28a1442/src/swash) informed the filtered shallow sunlight bands. The Flyby implementation uses existing wave samples and synthetic shoreline depth. It adds no water pass or water texture. These are independent implementations without a runtime dependency on either repository. The embedded artwork derives from the existing kit assets listed in assets/trees/README.md. No live survey requests are made in flight.

### Rebuild

The supplied derived assets suffice. Use npm ci and node scripts/build-flyby.mjs from the repository root. The output is dist/Flyby-17-Collioure-N06.html. Optional private aircraft are included only when present locally in private-assets/flyby. Keep the private build out of Git.

To refresh data, run scripts/bake-flyby-cover.py and scripts/bake-flyby-insets.py by absolute path in a separate writable cache directory with Python, Pillow, NumPy and SciPy. Then run scripts/bake-flyby-rows.py to refit rows. The first two scripts use the network if source data is absent. Live data can change. To rebake the view atlases, use node scripts/bake-flyby-plants.mjs from the project root with Playwright and Chromium installed. CHROMIUM can specify a browser executable. Run node --test tests/demo-flyby/*.test.js. Tablet pacing, blade aliasing, steep ground, angular tree switches and estimated vineyard alignment need a real-device flight.

## Flyby 17 N07 · Vineyard terraces

Based on the published N06 revision 39646a0348bac0bf32a5898b3e1b91b73d113179. Open /bench/demo-flyby/ and select Terraces, Hillside, Low rows or Grass under Settings. See N06 compares the new layers at the same camera pose. See N07 restores the selection. The T01, N06 and N07 buttons reset the whole Landscape panel to each feature set. Fly resumes the aircraft. The N06 preset uses the new build with the six additions disabled. Use the original build for a memory or frame rate baseline.

### Measured and inferred details

IGN LiDAR HD MNT and BD ORTHO from [Géoplateforme](https://data.geopf.fr/), obtained 28 December 2026 under [Licence Ouverte 2.0](https://www.etalab.gouv.fr/licence-ouverte-open-licence/). The MNT is the bare-earth elevation from the url_mnt field of the metadata collection used for N06. The same 15 one-kilometre tiles are joined before filtering. The two new BD ORTHO insets use the same request scale and extent as the four N06 insets. All data is local in flight.

- LiDAR terrain samples the 50 cm MNT on the existing near mesh at 1.5 m intervals. The height correction is rounded to 5 cm and limited to ±6.35 m. Relief fades near voids, the coast, survey edges, buildings, mapped walls and bridges. The N05 road grade still takes precedence.
- Vineyard terraces restore the difference between the local profile and a smoothed hillside within and immediately beside mapped vine parcels. The signed difference is rounded to 4 cm and limited to ±1.24 m. The two height controls add independently. Turn both on for the closest match. Narrow walls remain rounded at the mesh spacing.
- Stone faces shade likely risers based on local slope contrast in those parcels. Stone type, joints and even the presence of masonry are inferred. This switch changes only the surface.
- Terrace aerial photos add two 320 m squares centred at flight coordinates (-1620, 2080) and (-620, 2420). Photo-guided vine rows can use 27 more local row fits there.
- Fine grass patches use a continuous seeded density field, three intersecting textured planes and six bent blade tips per clump. Varied shrubs and vines use separate procedural silhouettes for low scrub, hedges and vine stocks. Each of the four plant families has eight variants. Individual plants are illustrative. Crossed planes can still show from directly above.
- The near terrain and contact routines share the graded mesh triangles. Far rings progressively lose the corrections. The relief data occupies about 17 MiB decoded. The grass and woody layers still have one instanced draw each and the N06 caps. An individual grass clump uses 24 triangles, down from 27, but denser patches increase instance counts and alpha overdraw. Compare actual pacing on the Galaxy Tab A9.

### Build and checks

Use npm ci, node scripts/build-flyby.mjs and node --test tests/demo-flyby/*.test.js. The playable output is dist/Flyby-17-Collioure-N07.html. Keep the offline build and optional aircraft private. No survey download is needed to build from the tracked assets.

To regenerate, run scripts/bake-flyby-relief.py and scripts/bake-flyby-insets.py by absolute path in an external cache directory with the dependencies described for N06, then scripts/bake-flyby-rows.py. Run node scripts/bake-flyby-sprigs.mjs in the repository with Playwright and Chromium available. Set CHROMIUM to override the executable. The sprig bake draws the original procedural atlas offline.

As a resampling check, two 65 by 65 vertex windows at the new inset centres were compared against the input MNT at the same lattice points before road grading. Mean absolute differences fell from 1.076 m and 0.846 m on the old grid to 0.034 m and 0.032 m with both height layers. These numbers measure reconstruction of the source samples. They do not measure independent survey accuracy, between-vertex detail or wall height.

## Flyby 17 N08 · Collioure and Port-Vendres

Based on the published N07 revision 554a21aafb5a441c1b5706831529a9cc18597608. Open /bench/demo-flyby/ and select Settings. The four new paused views are Old town, Waterfront, Courtyard and Port sheds. See N07 disables just the seven new layers. See N08 restores the selection. Fly returns to the aircraft. Earlier views remain under Landscape views. The four numbered presets reset the entire Landscape panel. C04 True Colours still controls the detailed village materials and C05 fittings.

### What the survey provides

IGN BD TOPO V3 batiment and BD ORTHO from [Géoplateforme](https://data.geopf.fr/), obtained 28 December 2026 under [Licence Ouverte 2.0](https://www.etalab.gouv.fr/licence-ouverte-open-licence/). The bake reads 16 north-first districts in EPSG:2154, deduplicates 8,877 records by cleabs and matches the 6,548 existing house records by oriented envelope centre with an overlap check on ambiguous offsets. No new settlement is extrapolated from unmatched records. The 36 separate landmarks keep their existing treatment. The three practice pads retain their marked roofs and the existing below-sea-level check skips one lot. The counts below refer to the 6,544 remaining buildings.

- Surveyed footprints use the actual outer boundaries and interior rings. Ten buildings retain courtyards or other interior openings. The prior lot orientation supplies the ridge direction. The bake splits the footprint at the ridge and triangulates each side separately. The same geometry drives airborne contacts, rain, debris and ground-cover exclusion.
- IGN roof elevations use 6,061 plausible maximum roof altitudes. Another 385 use a reported height above the local building base. The other 98 retain N07 roof levels. A maximum elevation is rejected if it sits within 1.6 m of the fitted base or differs by 9 m or more from the expected elevation. The estimated pitch fits beneath the chosen crest. The terrain and building surveys can disagree, especially on steep sites where an uphill corner may be buried.
- Reported storeys apply 4,373 positive nombre_d_etages values. Elsewhere the previous estimate remains, with a large retail floor-height rule where appropriate.
- Façades by use and size and Roof profiles by use are independent. Primary and secondary use, floor count, height and area select 4,359 houses, 601 apartment buildings, 368 mixed-use buildings, 232 shops, 19 large retail buildings, 40 halls, 919 annexes and 6 religious buildings. The 2,059 unspecified primary uses fall back to dimensions. These are template counts. Details such as shutters, awnings, roof lights, exact ridges and glazing are illustrations. No street photographs are used.
- District aerial photos add four 320 m squares at 0.625 m per stored pixel. Building contact shade uses the same atlas alpha channel and a blurred footprint mask in those four squares. It is independent of the photo switch. It approximates ambient shade and does not track the sun.

### Performance and verification

One indexed draw handles visible near buildings, sharing a small four-texel table per building. The near range is 480 m plus the lot half-length, or 280 m plus half-length on the two lowest quality tiers. Outside this range the existing instanced rectangles retain the chosen heights and surface palette. A change of silhouette can be visible at the transition. Geometry and index buffers are reused while flying. Changing settings can incur a one-time rebuild of the local detail list and spatial index. The N07 preset keeps N08 data resident. Use the original build to compare memory use.

On a local 720-position synthetic pass from the waterfront toward the old town, the largest near batch contained 15,054 triangles. This counts only the survey mesh. Browser checks used Chromium with software rendering and touch emulation. The Galaxy Tab A9 still needs a hardware flight, particularly during close banked turns in the old town.

### Rebuild

Use npm ci, node scripts/build-flyby.mjs and node --test tests/demo-flyby/*.test.js. The playable output is dist/Flyby-17-Collioure-N08.html. The baked assets suffice for an offline flight. The playable HTML and local private aircraft are excluded from Git.

Optional regeneration uses Python 3, NumPy, Pillow, SciPy and Shapely 2.1 or later with GEOS 3.10 or later. Run scripts/bake-flyby-buildings.py then scripts/bake-flyby-insets.py by absolute path in an external writable cache. Preserve the N07 buildings.bin order. The bake fails on truncated districts, new multipart geometry or a non-unique match. Live source changes can require a fresh matching pass.

## N08.1 · Ground materials and distance scaling

Open `/bench/demo-flyby/` or build with `node scripts/build-flyby.mjs` for `dist/Flyby-17-Collioure-N08.1.html`. Use Flight settings → Hillside soil or Vineyard soil. Drag Height from 2 to 240 m above the reference terrain. See N08 temporarily disables the eight new switches. Use See N08.1 to restore them at the same camera height. The N08.1 preset resets both controls to their defaults. Vineyard edge and Port edge frame the 320 m inset boundaries.

- Survey material map uses the 8 km bay photo, the north-first terrain grid and the N06 BD TOPO vegetation and photo cover bake. An 8 m cell records preference for grass, rocky ground and gravel over a shared soil base. A fourth channel controls pigment strength. The shader interpolates weights, then uses soil and one companion material, fading to soil where two competitors tie. The classification is an estimate. A pale quay can read as beach gravel. Vegetation still uses its original finer 2 m data.
- Blend by surface height and Ground normals & roughness use four packed 512² slices of existing Poly Haven CC0 textures. The shader aligns their offsets with the colour samples and stops reading these slices by 19 m. Roughness moderates normal strength in the existing lighting. Neither shading nor the inspection slider moves the relief, road geometry or aircraft.
- Scale grain by distance crossfades world-anchored repeats at 1×, √6× and 6×. At the default 160 m reach, changes span roughly 10–27 m and 42–85 m, with a fade to the photograph over 93–160 m. Oblique views can switch sooner based on metres per pixel. Detail reach adjusts the ranges and Far texture size adjusts the two larger repeats. Road aggregate keeps its own close range.
- Soft ground grain eases contrast across tile joins. Soft photo edges rounds and widens the inset transition. Match photo colours compensates for local colour differences using coarse image mips. Scale photo coverage contracts only the visible inset core and feather with distance. IGN pixels retain their coordinates.
- Four 1K colour slices share one texture unit. The weight map and surface array use two more, saving one unit versus four separate colour maps. Added GPU storage is about 9.2 MiB including surface mips. These textures stay resident in both presets. No extra terrain draws, live tile service or terrain mesh changes are needed. Compare memory or startup against the original build separately.

Regenerate both new assets with `python3 scripts/bake-flyby-materials.py` from the repository root using NumPy, Pillow and SciPy. No downloads are required for the bake. Verify with `node --test tests/demo-flyby/*.test.js`.

## N09 · Shore, canal and power lines

Open `/bench/demo-flyby/` and use Flight settings → Beach foam, Rocky shore, Canal façades or Power lines. The two water views play automatically. Pause weather to compare the same instant. See N08.1 switches off just the eight N09 effects. See N09 restores the selection. Fly returns to the aircraft.

### Shoreline

The [WebGPUWater shoreline](https://github.com/AbstractOcclusion-gif/unity6-webgpu-interactive-water/tree/4c04b99/Packages/com.abstractocclusion.webgpuwater/Runtime/Shaders) in WaterSurfWaves and WaterSurfaceFragStages has a Three.js port in src/water/ocean. Flyby reuses its analytic wave fronts, run-up, drying level and eroding deposit. The sea and ground materials share the same beat, swell, wind, shore field and lace texture.

- Stronger shore foam brings out the crest and discontinuous whitewater in light weather. Whitecaps at zero suppresses foam. Calm suppresses the run-up too.
- Foam follows coastline shifts the near pattern along each local shore normal, with wind and eddies along the tangent.
- Beach run-up & wet sand shades a thin wash and a darker drying margin on low, sandy cells. The mask uses the baked sand weight even if the ground material treatment is hidden. It fades out between 210 and 360 m. The 8 m survey and synthetic offshore slope limit placement accuracy.
- Receding wash adds a broken seaward front and, on wet sand, foam that dissolves during withdrawal.

These are shading effects. They do not displace terrain, change the aircraft collision surface or require a simulation buffer, extra render pass or live imagery. Beach shading shares the sea texture in one additional ground sampler. Time and frame rate on the Galaxy Tab A9 still need a device check.

### Façades

Doors & bays by use fits a frontage pattern to the measured wall width and the N08 building class. Doors favour a broad, exposed face. Canal photo observations overrides five sections on three current lots. Each override checks a lot index and an edge midpoint. Review the matches after a new building bake.

Observations from photographs by Đuro Jiří, 15 February 2026 on Panoramax, [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). The observations are shared under that licence. The photos are linked for checking and are absent from the flight.

- Lot 2012, [corner](https://panoramax.openstreetmap.fr/#pic=352b46b5-67ac-44fc-a63e-0bf324ca6d20) and [reverse view](https://panoramax.openstreetmap.fr/#pic=cbf1b078-cbb0-42d0-af4f-191da1721185). Four columns across two canal-facing sections (one and three), two on the return. Four main levels interpreted below the attic.
- Lot 1999, [canal](https://panoramax.openstreetmap.fr/#pic=283831e0-2398-4aad-820d-80050099de07). Four columns and dark blue shutters.
- Lot 2440, [market gable](https://panoramax.openstreetmap.fr/#pic=cbf1b078-cbb0-42d0-af4f-191da1721185). One upper opening. The gate is inferred.
- Lot 2214, [street front](https://panoramax.openstreetmap.fr/#pic=6636fbc6-dbc0-4c2b-b6dd-b4bc010e946f) and [closer view](https://panoramax.openstreetmap.fr/#pic=d11564ba-eb85-489a-81ce-808cac9df7ca). Three columns, two levels, yellow render, dark blue joinery. Added in N18.
- Lot 2212, [garden front](https://panoramax.openstreetmap.fr/#pic=6636fbc6-dbc0-4c2b-b6dd-b4bc010e946f). Three columns, four levels, cream render, pale green shutters. One photo, matched by position and height. Added in N18.

Counts refer to visible vertical groups of openings. The matches and colours are visual interpretations. Entrances, occluded floors, exact dimensions and other façades remain estimates. No automatic inventory or Google imagery is used.

### Enedis

The December 2026 extract uses 863 distinct mapped support locations and 670 low-voltage plus 32 medium-voltage aerial route sections. Files use decimetres in local X and Z. Convert to Lambert-93 metres as E = 707000 + X/10 and N = 6159000 − Z/10.

- [Enedis support positions](https://opendata.enedis.fr/datasets/position-geographique-des-poteaux-hta-et-bt) in supports.json, clipped, projected, rounded and deduplicated. This adapted database is available under [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/). Use N09 sources → Save support data for the Lambert-93 extract.
- [Enedis BT](https://opendata.enedis.fr/datasets/reseau-bt) and [Enedis HTA](https://opendata.enedis.fr/datasets/reseau-hta) in overhead.json, clipped, projected and rounded under [Licence Ouverte 2.0](https://www.etalab.gouv.fr/licence-ouverte-open-licence).

Mapped power poles and Overhead spans have independent switches. Straight runs require two mapped endpoints within 1.5 m of route vertices, 6–120 m apart. The demo screens the span against terrain and buildings. Only retained endpoints become visible poles. Heights of 8.1 and 10.8 m, sag and crossarms are illustrative. Two nearby batches update their visibility lists after 24 m of camera motion. Lines have no flight collisions. This scenery is unsuitable for navigation.

### Build

Use `npm ci`, `node --test tests/demo-flyby/*.test.js` and `node scripts/build-flyby.mjs` to produce `dist/Flyby-17-Collioure-N09.html`. The usual local aircraft files belong in private-assets/flyby and are excluded from the patch. No network is needed for the flight. Optional data refresh uses Python 3 and pyproj. Run `python3 /absolute/path/to/scripts/bake-flyby-utilities.py` from an empty writable cache directory. It fetches the Enedis extracts, caches each page and writes both assets in the checkout. Reusing the cache repeats the same bake. A fresh download may give updated survey records.

## N10 · Clear water and moorings

Open Flight settings → Clear water. The Seabed view uses the same camera and removes the water within 410 m, with a light contour every 5 m. Use the height control in both views. The open-water view resumes automatically when leaving this inspection. Moorings shows the largest sailboat close up. Harbour overview looks across the fleet. See N09 disables just the five N10 switches and See N10 restores their custom selection. In Seabed this comparison shows the old depth profile in the same cutaway. Select Fly to return to the aircraft.

### Depth and colour

- Carved seabed applies a depth correction to fully submerged terrain samples within the detailed 8 km bay. It protects shoreline cells and fades back to the original relief towards the survey boundary. Aircraft contact still checks the moving ocean. The same correction limits foam in deeper water.
- Clear shallows computes how much light reaches the surface from a textured bottom. The existing daylight, storm shading, reflections and foam still apply. The kit's Open ocean II extinction coefficients attenuate each colour channel separately. Depth clarity ranges from 0.20 to 3.00 with 1.55 selected initially.
- Wave refraction bends the bottom lookup using the animated water normal. Turn it off to compare a vertical lookup. Transparency is a shading approximation inside the original ocean pass. It does not reveal arbitrary submerged objects.

The north-first 1024² RGBA8 map in seabed.gz stores estimated depth, sediment weight, local tonal contrast and original depth. The depth channels span 0–42 m. It adds 4 MiB of GPU texture storage, one sea sampler and no extra render target. Land and open water keep the existing scenery. The source is the same IGN BD ORTHO and terrain pack credited above, Licence Ouverte 2.0. The bake excludes bright foam, white gaps and boat highlights from the colour estimate. Where colour is missing, distance from shore and the height of the adjacent bank supply the estimate. These depths are synthetic and unsuitable for navigation. The coast concepts follow the earlier Earth flight experiments. The data and code here are specific to Flyby.

### Moorings

Moored boats draws five skiffs, five sloops and three cabin boats at approximate centres, axes and lengths read from isolated bright hulls in the existing IGN harbour image. This is a fixed snapshot. Vessel class, colours, equipment and orientation along the observed axis are artistic choices. The models include fenders, bow lines and pickup floats. They do not have collision shapes or independent buoy physics.

Three instanced batches total 6,253 triangles and switch off outside 1,250 m of the anchorage or in Seabed. Each visible hull follows the wave height at its centre. Boat pitch & roll adds four height samples per hull within 550 m of the anchorage. The new views and switches have been checked in software WebGL. Performance on the Galaxy Tab A9 is pending.

### Rebuild

Use Node 22 or later. Run `npm ci`, `node --test tests/demo-flyby/*.test.js` and `node scripts/build-flyby.mjs` to produce `dist/Flyby-17-Collioure-N10.html`. The usual optional aircraft belong in private-assets/flyby and are excluded from the patch. All new data is included. To reproduce the offline map from the existing local assets, use Python 3, NumPy, Pillow and SciPy and run `python3 scripts/bake-flyby-seabed.py`. No new downloads are needed for this bake or during flight.

## N11 · Launches, wakes and the quay

Open Flight settings → Follow launch to follow the red launch around the bay. At the quay looks along the inside of the breakwater. Adjust Height, use Pause weather to stop traffic and waves, then See N10 and See N11 to compare at the same position. The comparison saves the individual N11 switches and leaves earlier controls and the wake opacity in place. Fly resumes the aircraft. Selecting a full preset resets the sliders.

### Scenery and controls

- Moving launches runs two illustrative loops, one in the bay and one farther out. The 10.4 m and 8.1 m boats cruise at 5.2 and 7.7 m/s. They share N10's wave sampling and Boat pitch & roll switch. The camera follows the same path even when the boats are hidden. The loops are authored for scenery. They do not represent tracked vessels, navigation guidance or simulated avoidance.
- Textured wakes uses the kit's FoamTrail and createOceanSheets with a shared generated 256 × 128 RGBA texture. The wake follows stern positions for about 11 seconds, spreading with speed and fading with age. The ocean foam pattern breaks up the wash. Wake opacity can be set separately from sea foam. Switching off traffic also hides the wakes. A short history of the same route is reconstructed on return to prevent a streak across the water.
- Quay decks follows two existing IGN BD TOPO lines in networks.json for about 145 m. Deck width, stone work, fixture positions and the 16 tied skiffs are inferred scenery. Breakwater rocks, Bollards, Tyre fenders, Boarding ladders, Life rings and Tied skiffs each have a switch. The skiffs sit at a fixed sheltered water level. Seabed inspection hides boats and wakes. There are no new flight colliders. See the existing IGN attribution above. No new data downloads are required.

### Rendering and checks

The launches share a single instanced draw out to 1,250 m. Each uses one height probe, plus four for motion inside 550 m. Each active wake uses one transparent draw, four strips across, a maximum of 192 node pairs and the sea's 16 wave bands. Wake opacity falls from 600 to 870 m, then history updates stop. There is no new render target. The seven static quay batches total 19,966 triangles at full detail. Ladders drop out at 220 m, bollards and fenders at 260 m, rings at 320 m, skiffs at 550 m, rocks at 600 m and deck at 950 m from the quay area.

The route test checks 2,048 samples per loop against the baked coast, moorings and the other loop. Further tests cover pause, wake regeneration, distance culling, independent controls and disposal. Both inspection views, touch controls and the return to flight were checked in software WebGL. The Galaxy Tab A9 frame rate still needs a device test.

Use Node 22 or later. Run `npm ci`, `node --test tests/demo-flyby/*.test.js` and `node scripts/build-flyby.mjs` to produce `dist/Flyby-17-Collioure-N11.html`. The usual optional aircraft belong in private-assets/flyby and are excluded from the source patch.

## N12 · Shadows and the Universe night sky

### Try it

- Select Clear in Weather, Daylight in Weather → Time and Harbour shadows in Flight settings. Compare See N11 and See N12 with the same wave state. Look for the moving boundary between the castle shadow and the bright water beside it as you scrub Time. Fly low between streets and look at the wet ground after a shower.
- Flight settings has separate Terrain shadows, Building shadows, Earth cloud shadows, Shade wet highlights and Cloud reflections switches. See N11 disables just these five and See N12 restores the previous combination. The sky has its own switch under Weather → Time.
- Choose Orion at night or North sky in Flight settings. Both set a clear sky at 22:00 UTC on 28 December 2026 and pause automatic time and weather changes. The observer sits above the bay. North sky highlights all figures. In Weather → Time, choose one constellation, check its central azimuth clockwise from north and altitude, then use Look at selection. A negative altitude puts that centre below the local horizontal plane. Hills, clouds and daylight can still hide a figure above the plane.
- Run Auto time to see the stars drift across the fixed view. Try increasing cloud cover. Turn off Constellation lines, adjust Star brightness or hide the Milky Way. Fly keeps the sky settings. Turn off Universe sky · UTC to return to the original flight clock at the current hour.

### Local lighting

The shared kit stays unchanged. Two 768² depth tiles from createSunShadows use nearby relief rings, landmarks and the village roof and wall geometry including off-camera lots. The depth batches borrow the survey buffers. They refresh after 52 m of horizontal travel, a light direction change of about 0.15°, or a change to the caster selection or relief. A camera rotation alone costs no new depth passes. Beyond 345 m the receivers use a cheaper lookup. Local shadows fade over 800–1,150 m and switch off above 1,650 m altitude. Very distant peaks, vegetation, moving objects and small trim are outside the caster set. Grazing angles and fine objects can show map bias or a step during refresh.

The Earth cloud filter uses four bilinear samples to reconstruct a smooth projected shadow from Flyby's existing periodic cloud grid. The three cached light directions remain an approximation at intermediate angles. Wet surfaces, sea glitter, shallow caustics and foam use direct visibility. Ambient sky reflection remains in shade. The separate reflected ray samples the cloud layer for nearby water. There is no new full-screen or reflection render pass.

### Astronomy and data

The default N11 clock is retained until Universe sky is selected. The astronomical mode uses Collioure at 42.526° N, 3.085° E, UTC dates and local sidereal rotation. The Sun and Moon follow the low-precision Universe Earth elements, with lunar parallax at sea level, apparent radius, phase and the direction of illumination. The sky uses fixed J2000 directions, without precession, proper motion or atmospheric refraction. Star brightness, colour, extinction and the glow of the Milky Way are display approximations. The time controls are for visual exploration.

The offline pack has 8,920 stars through magnitude 6.5 and 743 segments for 88 constellations. Serpens has two selectable parts. The points use one draw, the guides one optional draw. The dome samples the Milky Way map. Daylight hides the points and guides. The normal terrain and cloud composite occludes the sky. See SKY.md for sources, changes and licences. The baked data are included. To refresh them locally, run node scripts/bake-flyby-sky.mjs /path/to/Universe/bench/demo-sky/maps from the project root.

### Checks

All 141 Flyby tests passed. Additional checks compared the local solar and lunar directions, phase and radius with Universe Earth's skyAt at 120 UTC instants, and exercised date rollover and switching back to the original clock. Software WebGL ran the ordinary bench/demo-flyby/ page with touch input at 820 × 464 and the standalone build with network access disabled. The checks covered landscape presets, switching the harbour comparison, clear and overcast night skies, selecting Cassiopeia, hiding guide lines and returning to flight. A layout check at 360 and 820 pixels wide confirmed date entry. Tablet frame time and the shadow transitions at flight speed still need an on-device playtest.

## N13 · Street lamps, sea cliffs and the Universe sky

### Try it

In Flight settings, choose Night approach to see the town from the bay, then Street lamps to look down a road. Both set the clock to 22:00. Raise the Height slider to see the light budgets change. Switch off Volumetric lamps to leave light on the street without the beams. Switch off Street lighting to see what the points and local scattering contribute alone. Lamp posts and Distant lights have separate switches too.

Sea cliffs and Waterline rocks switch to Daylight and start the waves. Sea cliffs, Shore boulders and Rock texture can be compared separately. In an inspection view, See N12 disables the seven N13 scenery switches together. See N13 restores your previous selection. The UTC sky is independent of the scenery presets. Fly returns to the aircraft.

Weather → Time now opens with Universe sky · UTC enabled throughout the demo. Flight starts at computed sunrise on 28 December 2026 over Collioure. Daylight selects 12:00 UTC. Change the date and hour, or use Orion at night or North sky for a clear winter evening. Adjust Star brightness, Star size, Milky Way brightness and Line strength independently. Reset sky appearance restores 1× and the Milky Way, leaving the observer time and selected figure alone. The older clock remains available by unchecking Universe sky · UTC. Settings apply to this flight session.

### Lighting

The offline street bake selects 3,589 plausible lamp positions on the verges of paved IGN BD TOPO streets near buildings. It checks clearance from mapped footprints, railway tracks, junctions and water. Fixture placement, height and colour are estimates. One depth-tested point batch fades out by 3.65 km. A single instanced fixture batch covers the nearest 235 m. Daylight suppresses the lighting, leaving the posts.

The kit light rig drives at most 12 real spotlights within 158 m. Surface lighting uses the same positions, cone attenuation and inverse-square falloff as the air. At most four beams scatter within 55 m, fading from 28 m. The two lowest quality tiers cap these budgets at six spots and two beams. Transitions at the selection limit are feathered. The lights have no individual shadow maps, so a thin wall can leak light within a cone. Buildings and land occlude the distant points and bound the visible air along the view ray.

The lighting reference is AbstractOcclusion-gif/Luminex-Volumetric-Lights. Its local-air, light culling and quality ideas fit the kit's existing createLightRig and createVolumetricLight. Flyby shares the depth, history and low-resolution air pass used for sun shafts. With only street lighting active, the pass integrates local cones with three to five samples and skips long-range sunlight. No separate Unity compute pipeline or new full-screen render target is required.

### Coast

The offline bake locates 200 steep coastal sections along the zero crossing of the heightfield. It checks offshore depth, inland heights, roads and buildings, then records slope direction and available rise up to 48 m inland. The scene uses the kit's seeded coast cliff and boulder hulls. Tilted plates rise from the waterline into the slope. The large plates participate in the terrain shadow cache. The smaller blocks have a shorter viewing distance. The rock batches contain 108,028 triangles across all 30 spatial groups before culling. Colour and normal detail use triplanar projections of the kit's Poly Haven Aerial Rocks 02 and Rock Wall 02 maps, CC0. The waterline darkens with a band of wet stone.

The lamp and rock meshes are visual scenery. Flight collision, navigation, waves and the coastline field still follow the underlying survey. Individual cliff faces and loose rocks are procedural. The shared kit and the permanent Flyby 17 reference are unchanged. No live map or sky requests are needed. Rebuild the placement data with node scripts/bake-flyby-streets.mjs if the underlying survey changes. The packaged streets.json already contains it.

### Checks

All 145 Flyby tests passed. Repeating the placement bake produced identical bytes. On the normal bench/demo-flyby/ entry at 720 × 420 in software WebGL, the touch check covered all ten scenery presets, the street view, comparison, setting all four sky sliders to 1.6× and resetting them, the sea cliff view and the return to flight with Universe sky still enabled. Offline checks at 820 × 464 included the lamp comparison, town approach, cliff and waterline views and Orion with adjusted controls. Frame rate and transitions at flight speed on the Galaxy Tab A9 remain to be tested.

## N14 · City light under clouds

In Flight settings, open Collioure glow or Port-Vendres glow. Both pause the view at 22:00 with 84% cloud cover. Toggle Glow off and Glow on for the same view. Tap Watch to see clouds cross the light, then Fly to return to the aircraft. Weather → Light has a separate City glow on clouds switch and a 5–250% strength slider. Turning off the glow remembers its strength. The effect starts enabled at 100% in normal flight. Street lamp switches control the visible fixtures and their local light independently.

### Light sources

The offline bake combines 3,589 inferred street lamp sites with size-weighted contributions from 6,548 building records. The result estimates upward light emission. It does not measure local brightness, model changing occupancy or account for terrain between each lamp and the clouds. Run `node scripts/bake-flyby-glow.mjs` after rebuilding the lamp or building data. The checked-in uplight.gz is sufficient for ordinary builds.

The 8 km Collioure survey uses a north-first 128 × 128 RG8 field with 62.5 m cells. The channels store light spread at two scales, using Gaussian kernels with standard deviations of 250 and 720 m. The field fades out at the survey boundary. It occupies 32 KiB uncompressed.

### Rendering and performance

Flyby reconstructs a world position from the cloud pass's accumulated depth and opacity, following the Earth demo's approach. The field stays fixed as the weather moves. After marching, a cloudy night pixel needs at most one extra filtered lookup. Light fades with daylight and cloud height, and is weaker inside and above the cloud layer. Separated banks along a single ray can share one approximate position. The effect adds no draw call or render target.

A 235 m grid now limits nearby lamp selection to nine cells per search. At Street lamps, 201 candidate distance checks replace the previous 3,589. Terrain changes still refresh the full set of elevations. Only populated instance ranges are marked for upload. The quality levels, frame cap, shared kit and permanent reference are unchanged.

### Checks

All 149 Flyby tests passed. Repeating the bake produced identical bytes. On the normal bench/demo-flyby/ entry at 720 × 420 in software WebGL, the touch check opened Port-Vendres glow, switched the comparison off and on, set strength to 145%, disabled and restored the effect, started Watch and returned to flight with Universe sky enabled. In the 820 × 464 offline build the warm reflection appeared on the cloud bank above Collioure at 84% cover. The same view with glow disabled retained the street lights. At 0% cover the stars remained visible without the amber bank. The Galaxy Tab A9 still needs an in-flight check for frame times and appearance in motion.

## D01 · First drive

Free flight opens as usual. In Flight settings choose Drive Collioure. The left pad steers. Keep the finger down and slide beyond the rim. Use another finger on Go or Brake / REV. Release Brake at zero to stop or keep holding it to back up. Hold Handbrake to stay on a slope. Drag open scenery to look around. The camera button swaps chase and low bonnet views. Recover returns to the most recent good road position. Fly resumes the aircraft. Keyboard controls are A/D or ←/→, W/S or ↑/↓, Space for handbrake, C for camera, R for recovery and F for flight.

Open settings during a drive for four stationary starts, lighting presets and Wheel contact. Time, weather and façade selection carry across the mode change. The normal Weather panel still works. Blue hour advances 25 minutes past the selected date's sunset preset. Turning on Wheel contact shows grounded status, estimated suspension length from the wheel pose, the vertical ray error against the near terrain triangle, surface normal, physics time and mesh budget. The ray is under the wheel centre. It does not measure the swept tyre's exact contact point.

| Start | X east, Z south (m) | Ground (m) | Heading from north | What to try |
| --- | --- | --- | --- | --- |
| Coast | 609, 755 | 20.97 | 345.6° | Start at 15–25 km/h. Ease left uphill. Follow the marked road around the headland and through the S bends. Bear right at the side road. |
| Junction | 396, 740 | 22.94 | 7.6° | Descend the narrow paved branch slowly. Turn left at the join near 388, 710. Follow the marked road west. |
| Houses | 229, 739 | 10.37 | 180° | Use 10–15 km/h. Keep slightly left of the centre dashes on the tight right bend past the projecting corners. |
| Harbour | 173, 791 | 4.32 | 273.4° | Stop here, before the bridge. Rotate the chase view toward the bay. Try Blue hour and Night from the same spot. |

The marked road in the eastern bay is about 668 m from Coast to Harbour. The junction start gives a 326 m drive. These paths are test references and bounds. Steering has no centreline assist. The IGN network bake stores widths and surface classes. Marked segments represent at least two lanes, 5 m minimum width and importance 1–4 at bake time. The primary run samples 5.5 m asphalt. The short approach is 3 m unmarked asphalt. No new linework was inferred from the aerial photo. The field does not retain legal access, traffic direction, vehicle restrictions or source IDs. This is a simulation.

A half-metre audit of the main path found the nearest mapped wall axis at 5.79 m, the nearest line segment of the fitted power network at 4.29 m horizontally, and a building corner only 1.31 m away at lot 841. Painted edges can run under façades. Across the road, the nearest sample at or below sea level was 22 m away in one-metre steps. No parked vehicles are simulated. Vegetation, lamp posts and trim remain visual. The 5.5 m span starts near 160.9, 791.2, over 12 m beyond the finish. The western bound at X 167 prevents driving onto it. No bridge or underpass is validated. The canal alternative narrows to 3 m near the reviewed lots. Several crossings there are 1.2 m paths and the 4 m crossing farther west requires deck collision. Use Canal survey instead.

The launch builds one static Jolt mesh and one dynamic chassis. The mesh contains the final 1.5 m clipmap triangles, nearby footprint walls and the N14 wall triangles. It never uses the flight bridge boxes. A temporary smooth grade replaces a jump at the narrow branch in both physics and rendering. The heights are still approximations. The branch is steep. Driving beyond roughly 10 m from the test paths automatically recovers. Terrain near the car stays on the finest ring. The simulator restores the previous terrain filter on exit.

SUV from [Kenney Car Kit 3.1](https://kenney.nl/assets/car-kit), CC0. The kit loader scales it to 3.9 m and separates the wheels. D01 tints the pale glass swatch and uses a synthetic engine loop on the existing mixer. Jolt Physics and JoltPhysics.js use the MIT licence. The offline build includes the compatibility module's embedded WASM. Run `npm ci`, `node --test tests/demo-flyby/*.test.js`, `npm test`, `BASE_PATH=/ThreeJSCustomLibraries/ npm run build` and `node scripts/build-flyby.mjs`. Keep `dist/Flyby-17-Collioure-D01.html` private and move it out of dist before distributing the gallery. Optional aircraft are excluded from Git and normal builds.

## F01 · Canal survey

Flight settings → Canal survey places the camera at (−45, 12, 499) looking at (−48, 9, 469). Toggle Survey only and N14 interpretation without moving the camera. The N09 Canal façades viewpoint still gives an oblique look at the return. Select Daylight or Night for a repeatable comparison. The observations and CC BY-SA 4.0 attribution in the N09 section above apply. D01 reuses those reviewed observations. The live photographs could not be rechecked in this session.

- Lot 2012 has two front sections (one and three groups) and a return (two). Lot 1999 has four groups with dark blue shutters. The colour is recorded without assigning a shutter to a particular floor. Each dot stands for one group.
- Lot 2440 has one high opening, represented by an outline square. Lot 2439 occludes the lower elevation from this direction. The gate is inferred and excluded from Survey only.
- Marker spacing, height and size are schematic. Plain plaster means unresolved. Approximate roofs, estimated heights, scenery, street lamps and city glow remain contextual. Both wall shaders omit invented detail and window glow. The distant oriented boxes have no evidence marks. The nearby decorative instances are hidden.

### Reviewing another wall offline

1. Recover both ends of the wall and the corner from the district geometry. Check them against more than one view where possible. Record the photo ID, date, author, licence and permitted adaptations. Retain the source building key if present. The current pack has only lot indices. Keep photographs outside the build.
2. Add a reviewed record in `frontage-evidence.js` using directed world endpoints in metres. Only enter resolved attributes. Record obstructions, unknowns and uncertainty. Use separate provenance for any new author or licence. The pilot marker codes cover counts 1–4 and one upper opening. Extend the encoding and tests before importing other types.
3. Run `node --test tests/demo-flyby/drive.test.js` after every rebake. The fingerprint includes both oriented endpoints at centimetre precision. A stale record loses its marker and the coverage test fails. Check adjacent and party walls, both cameras, the distant transition, day and night. Correct the match by hand using the sources, never by relaxing the tolerance.

## D01.1 · Ground lighting

Open Drive Collioure → Junction → Night. Look beyond the lamp post on the right, below the house. D01 converted warm aerial colours into orange emission independently of any fixture. D01.1 passes zero terrain emission to the existing lighting function. This applies to every terrain ring in flight and on the road. Lamp pools, windows, distant points, lightning, moonlight and cloud glow retain their original paths. No geometry, light placements or textures changed.

To isolate the light, turn off Street lighting, Volumetric lamps, Distant lights and Lamp posts in the landscape settings before entering Drive. The road and slope should both darken. The windows remain lit. The absence of a building needs separate evidence. The original bake skips footprints under 16 m² and the later district pass matches existing lots only.

The current offline export is `dist/Flyby-17-Collioure-D01.1.html`. As with D01, keep it private.

## D02 · Living Roads

Use the sliders icon at the top right of the flight screen. Leave Living Roads on and press Drive Collioure. The enhanced mesh is active in Drive. For the D01.1 comparison, press Fly, open the sliders, turn off Living Roads and re-enter Drive. The flight renderer always uses its existing terrain paint. Façade interpretation remains on by default and Survey only remains available. The road experiments do not populate the street with other vehicles or pedestrians.

| Start | Local X, Z (m) | Test |
| --- | --- | --- |
| Coast | 609, 755 | Ease left, stay on the main road, keep right at the fork. Aim for 15–25 km/h. The tested route is about 725 m. |
| Junction | 396, 740 | Descend the 3 m side street slowly and bear left onto the westbound road. About 383 m to the test finish. |
| Houses | 230.84, 739 | Use 10–15 km/h. Follow the unmarked right bend between the buildings. Try the bonnet camera. |
| Harbour | 173, 791 | Look out over the bay at blue hour. The deck is now open ahead. |
| Bridge | 177, 790.62 | Face the 15.3 m crossing directly. Continue across and stop when prompted. Beyond the far landing the survey limit recovers the SUV. |

Controls remain as in D01. Steer on the left, use Go or Brake / REV on the right, and hold Handbrake on a slope. Open the sliders for stops, Daylight, Blue hour, Night or Wheel contact. Use the weather panel for Rain or Storm. Drag scenery to look around. The camera button swaps views. Keyboard controls are A/D and W/S or the arrows, Space for handbrake, C for camera, R for recovery and F for flight.

### Geometry and materials

Run `node scripts/bake-flyby-drive.mjs` to regenerate `assets/drive-profile.json`. The source is the existing IGN BD TOPO field, bridge span and elevation data described above. No service access or TerraSketch change is required. The selected path disambiguates forks. It does not reconstruct the full road graph. A new field bake should trigger review of the fitted station offsets, junction, wall clearances and endpoints. The script checks surface class and width, the bridge anchor and two alignment anchors.

The profile stores local X, Z, fitted crown elevation and half width in metres. The main road is nominally 5.5 m wide, tapering to 3.92 m through the houses. The displacement of up to 1.85 m and the narrowing are local design choices to clear the existing walls. The 1.6% crossfall, smoothing, 10.5 cm maximum kerb rise, paving, grates, wear and repairs are illustrative. Sidewalks can meet or intersect façade details. Decorative parts, vegetation and lamp poles are visual. The driving mesh has physical building walls, kerbs, deck and both inside parapet faces. The old flight boxes remain isolated. The low span has insufficient clearance for an underpass. Car operation is limited to this corridor.

The two finest terrain rings use a lowered bed while driving. The branch joins four consecutive edges on the main mesh and shares their exact vertex positions. The deck follows the profile used by the existing bridge batch with a fitted wearing surface. The tyres, camera and vertical probes query the same road geometry. Lamp bases follow the kerb and return to their original pose in flight. One local material uses distance along the road and distance from the crown for surface detail, paint and wear. It reuses the scene lighting and adds one 256 × 256 mipmapped texture. Rain and Storm change the road finish and lower the shared corridor body friction from 1 to 0.76 at full strength. This is a global driving approximation. Localised shower wetness is visual. There is no fluid simulation.

### Budgets and regression checks

The render index buffer is reused and refreshed after 10 m of displacement. Surface geometry sinks into the distant road paint between 80 and 101 m, with a 122 m selection radius. The sampled route sweep submitted at most 3,538 triangles in one road draw. The full bounded Jolt corridor remains resident during Drive. With the landmarks loaded, it has 31,912 triangles against 31,410 in D01.1. The physics scene has one static mesh and the dynamic vehicle. Fly disposes of the layer and restores the terrain and lighting. Frame time on a Galaxy Tab A9 SM-X115 has not been measured.

Run `node --test tests/demo-flyby/*.test.js`, `npm test`, `BASE_PATH=/ThreeJSCustomLibraries/ npm run build` and `node scripts/build-flyby.mjs`. Keep the optional local aircraft private and move `dist/Flyby-17-Collioure-D02.html` out of dist before serving the public gallery.

## D03 · Living Streets

Open the sliders and leave both road options enabled. Select Drive Collioure to start facing east across the bridge. Use the radar button for a north-up map with 50 m rings. Drag the steering pad with the left thumb and hold Go with the right. Brake slows, then reverses. The camera button swaps chase and bonnet. Recover returns to the last stable stretch. Fly restores the previous flight and its weather radar.

The main mesh covers 9.304 km including the short runouts before and after the playable stops. Stay on the marked itinerary at junctions. Keep to about 10–15 km/h on the tight streets. The game caps powered speed at about 40 km/h. Other roads visible in the landscape remain flight scenery. The car recovers if it leaves the supported corridor.

| Sliders stop | Local X, Z (m) | What to try |
| --- | --- | --- |
| Collioure | 139.35, 791.88 | Cross the bridge. Bear left through the narrow street and follow the coast. |
| Port-Vendres | 1856.24, 1268.77 | Follow the waterfront and try the crossing at blue hour. |
| Quai | 2006.37, 1516.05 | Drive west along the 376 m branch and turn left at the square toward Banyuls. |
| Corniche | 2576.95, 2218.40 | Look for the vineyard slopes, barriers and chevrons. |
| Paulilles | 2960.50, 2866.21 | Follow the road across low ground, then climb south. |
| Banyuls | 3392.06, 4673.97 | Pass the town sign, negotiate the bends and stop at the survey limit. |
| Return | 3652.82, 4970.39 | Face northbound. Try the drive back in rain. |

To compare from flight, disable Côte Vermeille for D02 or Living Roads for D01.1. The original D02 stops still face their original directions.

### Sources and limits

The existing IGN BD TOPO field (27 December 2026) and IGN RGE ALTI terrain (21 December 2026) described above supply the geometry. Run `node scripts/bake-vermeille.mjs` to fit the main route and east quay. Retain the supplied D02 profile or first regenerate it with `node scripts/bake-flyby-drive.mjs`. No new remote data or TerraSketch changes are required.

The guide points choose a route through forks and elevated sections. Smoothing fits turns and gradients to the simulation. The small traffic islands and ramps are simplified. The detailed road field stops at the northern approach to Banyuls. Regional terrain continues beyond it. Building coverage thins out to the south. The new route has road, kerb and guard collisions. The extension relies on corridor recovery outside the edges. Its individual signposts, town bollards and buildings are scenery. The original D02 building and wall contacts remain in Collioure.

The original canvas atlas uses French sign families from the [Arrêté du 24 novembre 1967](https://www.legifrance.gouv.fr/loda/id/JORFTEXT000000829916/). It contains 18 designs including town entries and exits, bends, chevrons, speed limits, priority, crossings and directions. The 45 placements, three crossings, distances, limits, fonts, steelwork and street details are illustrative. No sign inventory is inferred. This scene is unsuitable for navigation.

### Performance and checks

The mesh uses a moving index window, with a second batch for the signs and street furniture. The 1024 × 512 RGBA8 atlas uses about 2.67 MiB with mipmaps. The extension pages Jolt collision in groups of 80 segments, about 304 m each. At most three pages are live. The original Collioure collision set stays resident. The additional page count peaked at 5,832 triangles on the tested drives. The pavement sweep peaked at 3,538 submitted triangles.

The test driver steers the same Jolt SUV with fixed physics steps. The test only uses the line to choose control inputs. Southbound, rainy northbound and the quay turn all completed without recovery or a missed wheel contact at 60 Hz. The largest sampled vertical ray difference was under 0.03 mm. This measures renderer and collider agreement, not geographic accuracy. Software WebGL does not establish tablet FPS.

Run `node --test tests/demo-flyby/vermeille.test.js`, `npm test`, `BASE_PATH=/ThreeJSCustomLibraries/ npm run build` and `node scripts/build-flyby.mjs`. Keep the standalone HTML with private aircraft outside the public distribution.

## D04 · Opel GT private test

The private standalone builder checks for `private-assets/flyby/opel-gt.glb`. With this file in place, run `node scripts/build-flyby.mjs` and move `dist/Flyby-17-Collioure-D04.html` out of the public distribution. The normal bench and a build without the model use the Kenney SUV. Keep the GLB and the embedded HTML private.

[Opel GT Retopo](https://sketchfab.com/3d-models/opel-gt-retopo-badcab3c8a3d42359c8416db8a7427fe) by [systmh](https://sketchfab.com/systmh) is supplied under [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/). The model adaptations use the same licence. They include scaling, aligning the axles, recentering and resizing the wheels, batching meshes, adjusting glass and paint, and sampling only the headlamp tracks from the animation.

Select Drive Collioure in the sliders panel. Before entering Drive, clear Opel GT to compare with the SUV. In the GT, cycle the camera through chase, bonnet and the driver's seat. Drag to look around. The headlamps turn over automatically at dusk. Open headlights forces them up during the day. The pools of light affect the Living Roads surface only.

The demo uses an approximate 4.10 m shell, 1,050 kg chassis, rear drive, 215 N·m engine and the existing 40 km/h powered speed cap. Vehicle dimensions and controls are gameplay choices. The wheelbase comes from the scaled model. Rolling radius is shared by the four physics contacts. The front and rear tyre widths remain visually distinct. The road surface, collisions, recovery, engine audio and sign set are shared with the SUV.

Use `FLYBY_TEST_OPEL=1 node --test tests/demo-flyby/vermeille.test.js` for the private rig and both directions of the road test. Omit the variable to exercise the SUV. The exterior uses 14 meshes including the four wheels. In the cabin, the added speedometer uses a static 256 px canvas and a separate needle driven by chassis speed. Its 0–60 km/h scale was chosen for this route. The road shader computes both beams in its existing pass. Measure frame rate on the target device.

## D05 · Living Vehicle

The final driving experiment builds on D04. It adds no road traffic. Start Drive Collioure from Options. Clear Living Vehicle before driving to compare the D04 setup. Select the GT in the private build or use the SUV in the normal bench.

### Driver controls

- Hold Go, then drag down to ease off. Brake works the same way. Hold Brake for 0.45 seconds at rest to reverse. Overlapping pedals engage the handbrake. The left pad has a fine steering zone near centre. W/A/S/D, arrows and Space also work.
- Tap AUTO or press M to use manual gears with automatic clutch. Use − and + or comma and period to shift. The gear, engine note and rev strip follow Jolt. The transmission rejects direction changes at speed and excessive downshifts from an engaged gear. Select Town, Coast or Sport in Options to taper engine power near 20, 40 or 60 km/h. A downhill car can roll faster. Slow to 10–15 km/h on the tight streets.
- Use the arrows above the steering pad or Q and E for indicators. Steer back to centre after turning to cancel. The triangle or H toggles hazards. On the Opel the lenses also flash on the car. The SUV has the dashboard controls only.
- In the GT, tap the camera twice for the driver's seat. Select Rain and try the Port-Vendres stop at night. V cycles Auto, Fast and Off. The switch is also in Options during a GT drive. Auto uses the weather mix. Rain on glass uses local precipitation. Blades park at the base when switched off. The windscreen and blade sweep are fitted approximations. The engine is synthesized. The original model and D05 lighting and blade adaptations retain the D04 credits and licence.
- R or Recover returns to a safe point. F or Fly restores flight. Stops, route limits, private build instructions and the SUV comparison are documented above.

### Ownership and tests

The vehicle module owns the optional Jolt transmission settings, service brake input, gear selection and drivetrain readback. The demo owns pedal shaping, stopping behaviour, road tuning, animation, controls and audio. The cockpit reuses the bounded glass-rain pool. Both blades share a 48-triangle mesh. Lamp colours change in the existing paint shader. No extra light, reflection view or shadow map is needed.

Run the shared tests with `node --test tests/vehicle/vehicle.test.js`. Run the route and controls with `node --test tests/demo-flyby/{vermeille,living-vehicle,aircraft}.test.js` in Bash. Set `FLYBY_TEST_OPEL=1` for the supplied private GT. Set `FLYBY_D04=1` for the previous vehicle tuning. Set `FLYBY_PROFILE=1` for 30 Hz control samples and physics update timing instead of the standard 60 Hz route checks. All use the existing fixed physics step. The standalone filename is `Flyby-17-Collioure-D05.html`.
