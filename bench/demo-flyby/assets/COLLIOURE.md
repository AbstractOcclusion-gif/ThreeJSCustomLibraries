# Flight 11 · Côte Vermeille

The 32 km square is centred at Lambert-93 (707000, 6159000) m. Positive X runs east, positive Z south. A second 8 km square centred 1 km south gives the bay more detail. The outer 2.3 km grades into the open ocean. This is a finite scenery region for a flight demo. Its modified borders, coastline, obstacles and simulated weather make it unsuitable for navigation.

## Sources and adaptations

- [IGN Géoplateforme](https://data.geopf.fr/wms-r?SERVICE=WMS&REQUEST=GetCapabilities) RGE ALTI high-resolution elevation and BD ORTHO aerial photography, accessed 21 December 2026 via WMS-r. [Licence Ouverte 2.0](https://www.etalab.gouv.fr/licence-ouverte-open-licence/). Elevations resampled and filtered with TerraSketch, imagery colour-adjusted and compressed. Gaps in the southern imagery use synthetic ground colour.
- [Mapzen terrain tiles](https://registry.opendata.aws/terrain-tiles/) N42E002 and N42E003 fill missing southern border elevations. European relief uses Copernicus data and information funded by the European Union (EU-DEM). Global GMTED2010 and SRTM courtesy of USGS, ETOPO1 from NOAA. [Source credits](https://github.com/tilezen/joerd/blob/master/docs/attribution.md).
- Offshore depths are synthetic. Red-tile clusters in the photo suggest village locations. Houses and night illumination are illustrative. Aircraft contact uses the terrain and wave surfaces. Buildings are visual only.

## Rebuilding the regional pack

The offline HTML and the gallery use the four checked-in files directly. The optional Python bake uses [TerraSketch](https://github.com/AbstractOcclusion-gif/TerraSketch) at d733b881ad791e0eb986f5368fce46e169ae9bf1 on PYTHONPATH. Run scripts/bake-flyby.py by absolute path in an empty scratch directory with Python 3.12, numpy, scipy, pyproj, rasterio, scikit-image and Pillow 11.3.0. It caches the source rasters and TerraSketch PNGs there and writes the four derived files in this folder. Live map services can change between bakes.

The region and bay photos are 2048 and 3072 pixels wide. Each 1024² terrain grid in collioure.gz contains little-endian 16-bit delta-coded heights (reset at each row, 32 steps/m, offset −64 m), then a byte per cell for 0–320 m offshore distance. This yields about 31 m and 8 m between height samples. The two grids use north-first rows and blend across the outer 480 m of the bay map. Roof positions in roofs.bin are pairs of signed little-endian 16-bit X and Z metres.
