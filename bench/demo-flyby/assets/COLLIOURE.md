# Flight 12 · Côte Vermeille

The 32 km square is centred at Lambert-93 (707000, 6159000) m. Positive X runs east, positive Z south. A second 8 km square centred 1 km south gives the bay more detail. A variable border around 2.4 km wide grades into the open ocean. This is a finite scenery region for a flight demo. Its modified borders, coastline, obstacles and simulated weather make it unsuitable for navigation.

## Sources and adaptations

- [IGN Géoplateforme](https://data.geopf.fr/wms-r?SERVICE=WMS&REQUEST=GetCapabilities) RGE ALTI high-resolution elevation and BD ORTHO aerial photography, accessed 21 December 2026 via WMS-r. [Licence Ouverte 2.0](https://www.etalab.gouv.fr/licence-ouverte-open-licence/). Elevations resampled and filtered with TerraSketch, imagery colour-adjusted and compressed. Gaps in the southern imagery use synthetic ground colour.
- [Mapzen terrain tiles](https://registry.opendata.aws/terrain-tiles/) N42E002 and N42E003 fill missing southern border elevations. European relief uses Copernicus data and information funded by the European Union (EU-DEM). Global GMTED2010 and SRTM courtesy of USGS, ETOPO1 from NOAA. [Source credits](https://github.com/tilezen/joerd/blob/master/docs/attribution.md).
- IGN BD TOPO buildings, accessed 21 December 2026 via Géoplateforme WFS under the same Licence Ouverte 2.0. TerraSketch resolves the footprints and estimates missing heights and roof pitches. The bay pack uses 6,548 oriented house approximations and 36 more detailed footprints. Façades, roofs, tower, battlements and window lighting are illustrative.
- Tree density combines the TerraSketch forest channel with aerial colour and excludes water and the bay building footprints. Individual trees are procedural. Aircraft contact uses terrain and waves. Trees and buildings are visual only.
- Offshore depths are synthetic. The library's Ocean Shore bake supplies distance, direction and slope to the surf shader. Only the detailed bay grid supports individual breakers. Their foam fades with pixel footprint and range. The regional layer provides shoal colour at greater distances.

## Rebuilding the regional pack

The offline HTML and the gallery use the checked-in assets directly. The optional Python bake uses [TerraSketch](https://github.com/AbstractOcclusion-gif/TerraSketch) at d733b881ad791e0eb986f5368fce46e169ae9bf1 on PYTHONPATH. Run scripts/bake-flyby.py by absolute path in an empty scratch directory with Python 3.12, numpy, scipy, pyproj, rasterio, scikit-image, scikit-learn, requests and Pillow 11.3.0. It caches the source rasters, the five WFS responses and TerraSketch PNGs there. Live data can change between bakes. Then run `node scripts/bake-flyby-shore.mjs` from the library root after `npm ci`. Regenerate the shore whenever the heights or grid blending change.

- The region and bay photos are 2048 and 3072 pixels wide. The two north-first 1024² grids in collioure.gz each contain little-endian 16-bit delta-coded heights (reset at each row, 32 steps/m, offset −64 m), then one byte per cell for canopy density. Height spacing is about 31 m and 8 m. The outer 480 m of the bay blends into the regional grid.
- buildings.bin uses eight signed little-endian 16-bit fields per record. X and Z are in quarter metres, then length, width, eave height and roof rise in decimetres, yaw in 0.0001 radians and foundation elevation in decimetres. landmarks.json stores X/Z outlines and wall heights in metres.
- surf.gz stores two matching RGBA8 grids. Decode signed distance in metres with `(R - 32) / 0.75` and direction towards shore with `(GB - 128) / 127`. A encodes the clamped slope times 255.
