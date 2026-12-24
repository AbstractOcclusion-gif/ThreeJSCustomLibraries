# E56.0 · Flight Deck

Open `/bench/demo-earth/` on the development server. For the private tablet build, run
`node scripts/build-earth.mjs --living` with the local fleet present. Open
`dist/Earth-E56.0-Flight-Deck.html` in a WebGL 2 browser. Keep the fleet and private build out of Git.

## Flight guide

| Where | What to try | Scenery |
| --- | --- | --- |
| Flights → Cessna | Take the stick over the Thoré valley. Pause and compare Speed with Classic. | Embedded IGN survey |
| Flights → F-14 | Start at 6,100 m and 1,800 km/h. Free Flight and Assisted remain available. | Offline high flight, with any locally cached tiles |
| Flights → Helicopter | Look past the pad to the street on the right. Pause, open Settings and switch Roads off and on. | Collioure, Harbour 01, passing shower |
| Flights → Landings | Choose a vertical aircraft for rooftops or a plane for Runway 36. For dry streets choose Harbour 01 · Clear. | Local practice, with an extra mapped roof option during a compatible world flight |
| Flights → Aircraft | Fly the bay, switch aircraft or select an eligible aircraft for Fly World. | Local practice or world departure |
| Flights → Fly World | Check Cached only before departure. More routes includes the Spanish crossing. | Online providers or saved tiles |
| Flights → Fast travel | Pick a region and an aircraft. | Online |
| Explore | Living Coast, guided flights, storms, atmospheric views, local maps and survey packs | Embedded scenes with optional imports |
| Lab | Terrain engines and grid, A/B timing, forest comparison, cloud diagnostics, weather editor and impact tests | Bench tools |
| Settings | Quality and FPS cap, camera, trees, sky, sound, roads, mist and ocean | Applies to supported views |

The Collioure HUD keeps the aircraft picker and local Settings close to the pilot.
Local timing and impact tests are under Settings → Lab. Fly World keeps its connection,
cache and timed runs together below the map. The Earth A/B test moves its existing
progress and Stop controls out of the closed drawer until the run ends.

## Streets and coverage

The stored IGN field covers an 8 km square at 3.90625 metres per texel.
The original Harbour camera looked toward apartment façades. A narrow street could
also wash out as the filtered road mask blended with pale photography.
The opening Harbour view now looks down across the water-side junction. The camera
can still orbit freely. The other roofs use a steeper initial view as well.

At close range the Collioure shader extends the signed asphalt edge by up to 0.72 m
per side and adds contrast to the pavement and shoulders. The adjustment fades out
between 1.6 and 5 metres per pixel. It changes appearance only. It adds no texture,
draw call or terrain displacement. The existing bridge geometry retains its own switch.

Roads and rivers share state between local flight, coast inspection, valley and world
controls. Each view retains its own coverage. The offline field includes roads near
Harbour 01 and Hillside 02. Ridge 03 has no road texel in the immediate 80 m around
the pad. Embedded valley photography and streamed vector overlays use their own
materials. Live roads require available map tiles. Switching a layer off leaves the
original imagery and topography intact.

## Verification

Run `node --test tests/demo-earth/*.test.js tests/isolation/isolation.test.js`.
For a standalone browser regression, run `python scripts/earth/check_world.py` with
the HTML path and CHROMIUM set to a compatible executable. For a tablet comparison,
use the same weather, camera and quality, and alternate the road switch while paused.
Resume before comparing frame rates.
