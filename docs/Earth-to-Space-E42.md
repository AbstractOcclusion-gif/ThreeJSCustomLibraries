# E42 · Inland Waters

## Tablet checks

Build with `node scripts/build-earth.mjs` or use `node scripts/build-earth.mjs --living` for the private single-file edition with local aircraft. Both use the same Fly World terrain engine.

Open **Fly World**. Keep the 30 FPS cap and disable Data saver for close mapping. New areas need a connection. With a matching saved pack, choose **Open pack**, wait for the entry count, enable **Cached only** and disable **Extended terrain**. The IGN cache lasts seven days from capture.

- **Lacabarède** — fly the Cessna west at 270° with 260 m clearance. Watch the bends of the Thoré below the village and the roads alongside. Compare **Roads** and **Rivers & lakes** independently. The switches also update the valley and coast controls.
- **Lac d’Annecy · lake** — use 320° and 150 m. Follow the glints over open water toward the west bank. The water should stay continuous across mapped tile borders. A short cached pass ends when terrain coverage runs out.
- **Swap engine** changes the planetary traversal. Mapped features, imagery and aircraft contact stay shared. At low altitude the aircraft can touch water at the mapped terrain elevation. These are visual approximations and the shore mask can differ from the photograph.

## Startup

E40.1 built the parent heights twice on some close tiles and could prepare an entire backlog during a descent. E42 builds one pending view per frame. It keeps global fallback samples through changes of parent and uses a coarser grid only inside the temporary backdrop on zoom 14 and 16. The exact perimeter and incoming elevation data stay intact.

A sequential replay of 29 IGN elevation tiles at the Fly World Lacabarède departure used 19,421 backdrop queries, down from 150,184. This counts calls in the terrain preparation path. It does not measure GPU time or device FPS. The tablet benchmark exports tile creation times at the 50th, 95th and 99th percentiles alongside terrain CPU and image upload timing.

## Water and roads

The existing worker reserves part of its raster budget for water on busy street tiles. IGN schematic centre lines apply directional phase only within mapped flowing polygons. They never widen the river or add a new stream across a reservoir. Seasonal features marked intermittent are omitted from this permanent layer. The offline bay retains its own seasonal mask. Streamed tree placement avoids roads and water margins. Ground paint excludes bridges and tunnels, and existing independent bridge meshes stay in the local survey.

The existing atlas carries distance and phase. A shared shader handles gravel banks, surface reflections and road shoulders. Shallow streams have directional riffles. Lakes skip river motion and deep pixels skip the shoreline calculation. The surface follows the available DEM. Flow and reflection are procedural, with no simulation or additional render pass. Detailed coverage depends on the map supplier and level of detail.

Run `node --test tests/demo-earth/*.test.js tests/demo-flyby/*.test.js` for the affected suites and `npm test` for the repository.
