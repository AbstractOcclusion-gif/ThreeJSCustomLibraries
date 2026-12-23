# Earth to Space E39 · Shared Shores

Use `experiment/earth-to-space-unified` for current Earth flights. E38 brought Living Coast and E37 imagery together and restored manual contact in Fly World and the Thoré corridor. E39 shares rendering and contact logic between those routes and the offline surveys. Older branches remain checkpoints.

## Tablet checks

- Choose **Living Coast → Swash**. Watch the water run up the beach at Argelès and leave a damp strip as it recedes. Try **Photo**, **Seabed**, **E35** and **Water** without moving the camera. **Fly here** leaves inspection mode.
- Choose **Roads** and flip the road switch at the roundabout. Compare the bridge on **D914** and the channel at **La Massane**. The ground keeps its grade when paint is off.
- In **Fly World**, choose Argelès, Saint-Pons or Lac d’Annecy. Let the nearby tiles settle. Use **Manual departure**, move the stick or tap **Auto** to fly into contact. Automatic flight has terrain assist. Missing terrain can delay contact. Retry returns to the departure. The 30 FPS cap is available in flight.
- The private single file includes the bay and Thoré scenery. New world tiles require network access. World detail depends on imagery, elevation and available mapping. Keep overlays enabled and fly slowly at low altitude for the closest view. Data saver and automatic jet detail can suppress fine features.

## Where the detail comes from

- The bay retains the TerraSketch cut, independent bridge decks and simulated seabed described in [Living Coast](Earth-to-Space-E36.md). Wet sand and foam use a signed shore distance and local slope. The comparison view keeps its original material.
- Streamed terrain paints roads with shoulders and markings where width allows. It uses existing mapped lines and water polygons. A bounded distance transform preserves islands and avoids artificial beaches at tile edges. Aerial colours suggest shallow sea shelves. River phase follows mapped lines. The collision sampler lowers the bed beneath mapped water and distinguishes surface height from sea level.
- The offline valley and corridor use the baked network masks. They recover eligible nearby lots from building geometry and use the same frontage selection and Flyby architecture as mapped towns. Balconies and solar panels are illustrative. Missing footprints, irregular lots and distant buildings may have no trim.
- The globe keeps the distant ocean. Detailed road paint, channel animation and close architecture depend on scale and data. Only the bay pack has the full local coastal relief bake. Simulated depths are for play.

## Implementation references

[WateryJS](https://github.com/maxliebscher/WateryJS/tree/3218d932d4525248f0940272cbab082c363b7e18) informed the use of distance to shore, wetting history and foam drift. [Swash](https://github.com/Zicore/Swash/tree/339d120f44c268ef43c3d9b30b94b7cc63fcadc8) informed the advancing foam front and residual damp sand. The shared WebGL2 code in `src/water/ocean/bank.js` estimates wetting from the current and preceding wave. It needs no persistent simulation texture. This is a visual approximation. No external solver runs in the demo.

## Build and regression checks

Run `npm ci`, then `node scripts/build-earth.mjs` for the public build. The optional `--living` build needs the four locally licensed aircraft under `private-assets/flyby`. Keep private assets and generated HTML out of Git.

Run `npm test` for the full suite. For the flight and terrain subset run `node --test tests/demo-earth/*.test.js tests/demo-flyby/*.test.js`. The shared shores tests cover islands, tile boundaries, high-altitude water, crossing roads, eviction and real Lacabarède lots. Browser checks used the bundled surveys and controlled world tile fixtures. They do not measure Galaxy Tab A9 performance or live network coverage.
