# E40 · World Shores

Use the shared `experiment/earth-to-space-unified` branch. Run `npm ci` and `node scripts/build-earth.mjs` to build the public demo. With the four private aircraft installed locally, `node scripts/build-earth.mjs --living` creates the single-file tablet edition in dist.

## Try it

1. On the globe open **Living Coast → Swash**. Compare **Water**, **Seabed** and **Photo** in Argelès. This is the bundled reference and works offline.
2. Open **Fly World**. Choose the Cessna, 150–300 m clearance and a shore such as Argelès, Brittany, Corsica, Malé or Bora Bora. Follow the coast and allow the nearby elevation and imagery tiles to finish. New locations need a connection. With **Remember tiles** enabled, the existing cache can support a return flight using **Cached only** while those tiles remain available.
3. Tap the flight status to see active coast tiles and samples with colour support. Try **Coast clarity** and **Inspect seabed**. Contours are 5 m apart. Inspection exposes the submerged mesh but leaves aircraft impacts at water level. Turn it off to resume the normal water view.
4. Use **Swap engine** to compare Cube and NASA on the same shoreline. The ocean, worker and tile cache stay shared. **Whitecaps** and **Waves and reflections** in the Ocean controls affect the visible swash. The same clarity setting is used in the Living Coast inspector.
5. On tablet leave the 30 FPS cap on. For a sustained test use the Fly World speed test at 360 km/h, compare a first pass and a cached pass, and inspect the saved frame times, stalls, shelf read and generation times, memory estimates and coast counts. Worker timings are not frame times.

## What runs where

- Both terrain engines render the same Fly World tiles. The existing worker combines valid elevation, available negative Terrarium heights and a signed shoreline field at zoom 14 and 16. Optional mapped ocean polygons can preserve islands on flat sea-level tiles. A halo of resident neighbours crosses longitude wrap. Empty tile borders never seed surf. Neighbours are reconsidered when elevation arrives.
- Near the waterline the worker filters green and blue samples, rejects white gaps and estimates relative shoals and sediment. Colour has less influence when depth samples exist. A four-cell taper returns to the distance prior at joins. Water depth is bounded to 42 m for these near-shore effects. This field is for visual simulation and gameplay. It is unsuitable for navigation.
- The bay uses its precomputed TerraSketch field. It shares the packed depth format, sampling, floor materials, attenuation, wet sand and run-up shader with the streamed path. Fly World refracts using the filtered Flyby wave normal. The shader estimates transparency in the existing surface pass. It cannot reveal arbitrary submerged objects.
- Low legacy survey views use the same swash when a signed coastline exists. The globe at distance keeps its lower-cost ocean. Sparse or missing terrain, coarse maps, haze, quays, tidal flats and clouds can reduce accuracy. Neither dry terrain nor positive elevations are carved by the shelf. River, road and lake rendering remains on the E39 path.

## Performance and verification

The shelf reuses already requested images. The worker downsamples during image decode, before upload. A maximum of one additional shelf job competes with the normal decode queue. A 129 × 129 RGBA field costs 66,564 bytes on the GPU. The CPU retains distances and up to twelve recent results per flight. Shelf and imagery uploads share a frame budget. No extra scene pass or full-screen render target is needed.

Run `npm test` or `node --test tests/demo-earth/world-shelf.test.js`. Coverage includes real Argelès bay mask data, synthetic imagery, invalid cells, sea-level islands, native depth continuity, late joins across the date line, stale results and sampler limits. The browser check uses bundled scenery plus controlled cached elevation and JPEG tiles outside France. It does not certify third-party service availability or frame rate on a physical tablet.

## E40.1 · Flat coasts

**Fly World → Lloret de Mar · beach** starts close to the test area. Choose the Cessna, 063° and 150 m clearance. Compare the foam line with **Inspect seabed** after the fine tiles arrive. The earlier **Lloret de Mar** point is still the inland stop on the Barcelona route.

In this region, the close-up tiles inherit regional heights. Even a few centimetres of interpolation error can break the sea into rectangles. The worker now passes the regional ocean outline down to the close-up grid. It considers cells near sea level and follows connected, water-coloured samples for up to about 55 m, with a 5 m height ceiling. Where available, a mapped land cell blocks that growth. Warm, bright beach pixels stay dry even if the ocean polygon extends into them. Negative noise below a quarter metre no longer produces bright shoals.

Only low sand close to the water gets an artificial profile. The profile rises to 65 cm and tapers back to the original ground by 38 m inland. The mesh, ground probes and aircraft use the same corrected surface. Source heights stay available for subsequent refinements. This remains an approximation. Rocks, shadows, brown water and stale photography can all affect classification.

The regression suite in `tests/demo-earth/flat-coast.test.js` covers late ocean masks, child joins, mixed dry sand and noisy water, raised surfaces, isolated pools and sub-metre noise. The browser test uses cached PNOA images and Terrarium terrain at Lloret de Mar. The vector overlay is optional and is fetched separately when online.
