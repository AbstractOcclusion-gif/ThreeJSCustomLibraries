# Moon M01 · first study build

Page: `bench/demo-moon/`. Tablet file: `node scripts/build-moon.mjs` → `dist/Moon-M01.html` (31.8 MB, offline). Tests: `node --test tests/demo-moon/*.test.js`.

Scope chosen by Bert: about 500 m of real relief over the whole Moon is fine detail enough. Experiments A, B and C are done, D is done for mountains, E as shading only.

## Answers

| Question | Answer |
|---|---|
| Data | LROC GLD100 relief at 474 m, pole to pole, in six levels, 20.1 MB. NASA 8K colour, 2.1 MB. Everything travels in the file, nothing is streamed. |
| Tessellation | GPU quadtree, one 24 × 24 grid drawn per tile, height read in the vertex shader. Levels depend on distance only, so late data cannot open a crack or pop. |
| Reflectance | Lunar mix of Lambert and Lommel-Seeliger (McEwen), phase curve fitted to Allen's lunar magnitudes. Lambert and pure Lommel-Seeliger stay as switches. |
| Shadows | Height of the horizon towards the sun, traced per tile in the worker. Soft over the sun's half degree. Traced again when the sun turns more than 1.1°. |
| Below the data | Invented craters under 1.3 km and gentle ground, as shading only. **Real data only** removes them. |

## Measured

| Level | Sample | Groups | MB | Typical error | Slope error |
|---|---|---|---|---|---|
| 1 | 6.8 km | 6 | 0.3 | 25 m | 0.15° |
| 2 | 3.4 km | 24 | 1.0 | 21 m | 0.26° |
| 3 | 1.7 km | 96 | 2.7 | 14 m | 0.35° |
| 4 | 848 m | 384 | 5.9 | 9 m | 0.45° |
| 5 | 424 m | 1,536 | 10.2 | 7 m | 0.59° |

Samples are at the centre of a cube face. Neighbouring tiles differ by 5 m on average along their edge. The largest single error is 1,268 m, on the north face. The cause is not found; both poles look clean from 60 km and 700 km.

Known places: Apollo 11, 12, 14, 15 and 17 are within 90 m of their published heights. Apollo 16 read 280 m higher than the reference used and is unresolved. Tycho, Copernicus and Plato are within 0.13° of their positions. The sun stands 11.0° high at the Apollo 11 landing and 13.6° at Apollo 17.

## Budgets

| Item | Target | State |
|---|---|---|
| Frame, 30 FPS | 33 ms | **Untested.** Only a software renderer here. Use Options → Speed test. |
| Triangles | 500,000 | Confirmed from orbit: 444,000 at most (1040 × 650). At UFO height 390,000 over Mare Serenitatis, not measured again in mountains. |
| Tile textures | 96 MB | Confirmed: 79 MB for 150 tiles. Colour adds about 34 MB. |
| Uploads | 1 tile per frame | Confirmed |
| Standalone file | 40 MB | Confirmed: 31.8 MB |

## Reuse

| Existing code | Decision |
|---|---|
| `terrain/projection.js` | `cube` as is. Addresses and level choice are lunar: Earth's import its radius and 2 km cells. |
| `terrain/native.js`, `morph.js`, `patch.js` | Idea kept (parent stays until children arrive, eased levels, skirts). New code, because the mesh is now built on the GPU. |
| `navigation.js` | `nav`, `cameraFrame` and directions as is. `flight.js` adds height above ground and trips. |
| `sky.js` | `skyAt` as is. `body.js` adds the IAU lunar orientation. |
| `demo-flyby/performance.js`, `kit/touch-controls.js` | As is |
| `survey/*` | Not used: Earth pack format |
| `craters.js`, `footsteps.js`, `cascades.js`, `post.js` | Not used yet. They belong to landing and walking. |

## Rejected

- **Lossless relief:** over 90 MB at this resolution. AVIF differences between levels are about five times smaller.
- **Horizon in 8 directions:** 512 KB per tile. The direction of the sun alone needs 65 KB.
- **8K colour beyond 50° of latitude:** it contains sunlight. Replaced by its local average, so colour is soft near the poles.

## UFO, dust and whale

- **UFO:** Flyby's hover pilot and vehicle on a Moon-sized sphere. Faster with height, follows the ground when low, lands. `node scripts/build-moon.mjs` embeds `private-assets/flyby/bob_lazar_ufo.glb` when it is there, and uses a plain saucer of the same size otherwise.
- **Dust:** starts below 48 m. A thin radial sheet in the ground shader, plus clots from `src/particles` that follow arcs at 1.62 m/s². No drag, no billowing.
- **Whale:** six cannon-es bodies on cone joints, 1.8 times true size. It falls 36 m when the UFO comes near its spot in Mare Serenitatis. The downwash and the hull move it.
- Below 300 m the ground is drawn in two depth ranges, split at 2 km. Mesh levels go to 10, distances are taken from the local ground height.

## Not done

Height below 474 m, walking, boulders, full Hapke reference, comparison with reference photographs, Earth's light casting shadows. NASA's servers were not reachable: the lunar files come from a public copy, see `bench/demo-moon/maps/CREDITS.md`.

## Towards Space Earth

`MOON` and `moonSky` in `body.js` describe the body, and everything is drawn relative to the camera. For the merge: raise Earth's 65,000 km travel limit, hand over from the sprite to `createView`, and release Earth's tiles while the Moon is close.
