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

## E42.1 · Tile joins

Replay the Annecy departure above with a cold cache or the E42 pack. The takeoff is near the corner of four regional tiles. Compare the first seconds of water ahead with the same view after map coverage arrives. Use **Rivers & lakes** to separate the overlay from the photograph. Repeat over the Thoré with **Roads**. Keep the 30 FPS cap on.

The old fade looked at four sides independently. A missing diagonal and the loss of both fine and parent imagery together could expose globe colour along a sharp corner. The same four-way blend now covers elevation, borrowed imagery, roads and inland water. Zoom 16 can sample the resident zoom 12 photo when zoom 14 and close imagery both fade out. Nearby regional joins get earlier requests without increasing the tile count.

The map textures now borrow four texels on each side, including diagonal neighbours. This keeps both sides of a boundary on identical samples through mip level 2. The map UV is separate from the shared ground coordinates used for wave and pavement detail. Unavailable data fades out. This cannot reconstruct a feature missing in a source map or guarantee that separately mapped vectors connect.

The atlas grows from 512 to 520 pixels per side, about 3.15% additional atlas storage. It still shares one upload slot with the other terrain work. No extra render pass is needed. The regional fallback uses one additional sampler. Contact reads skip the padding.

Checks include the real Annecy departure and a 27-edge data comparison using IGN around Annecy and Lacabarède and OpenFreeMap around London, Zürich and Sydney. The comparison checks the eight-texel overlap in all four channels. It does not measure rendered frame time. Run `node --test tests/demo-earth/joins.test.js` for repeatable mixed-provider, date-line, eviction, corner, request count and water contact checks.

## E42.2 · Valley Flight

In the private build use **Aircraft → Helicopter → Fly World · Helicopter**, or the aircraft selector in Fly World. Choose **Lacabarède**, 270°, 160 m and **Fly here**. The Original Thoré button starts the historical Cessna tour. Open the E42 pack for cached departures and disable Data saver to see close map detail.

- Auto follows the route at a nominal 30 m/s. Moving the stick or holding a lift button takes manual control. Push forward or pull back to travel, steer left or right to turn, and hold + or − for lift. Release to hover. The last 24 m of a low-speed vertical approach ease the descent for tablet users. Contact still tests skids, slope, rotor clearance, buildings and water. Tap Manual to rejoin Auto.
- The helicopter borrows the loaded Flyby model and controller, keeps the normal Journey flight, contact and camera path and carries its orientation across terrain rebases. The forward view hides the model. There is no separate streaming renderer.
- Music · Minor Ostinato uses the Flyby recording from sboubyfoulaire. The private HTML includes it once. Music is opt-in, independent of engine sounds, and shares its playhead and gain across the world and practice screens. The public standalone build omits the track and private aircraft.
- Roads includes footpaths, tracks and minor roads from available IGN and OpenFreeMap layers. Following TerraSketch's road mask classes, the streamed material separates earth and gravel from pavement. This is a visual footprint with a narrow-line visibility adjustment. It leaves DEM and collision unchanged. Ground-level coverage excludes mapped bridges and tunnels. Dense tiles draw streets before paths and reserve river work within the existing budget.
- In the seven cached Thoré vector tiles the road distance mask below zero grew from 7,657 to 15,280 samples with unchanged water distance bytes. This counts painted texels including width changes, not road length. All 27 E42.1 border checks still matched. Missing vectors, canopy and level of detail limit visibility.

Run `node --test tests/demo-earth/{coast,world-contact,joins}.test.js` in Bash. Recheck touch control, music, cockpit changes and recovery in the browser. Confirm performance on the physical tablet.
