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
