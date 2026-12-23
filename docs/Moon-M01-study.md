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
| Frame, 30 FPS | 33 ms | 20 FPS reported on the tablet before the performance pass below. Not measured since. |
| Triangles | 500,000 | Confirmed: 143,000 at most in the views checked after the performance pass (1000 × 625), 418,000 before. |
| Tile textures | 96 MB | Confirmed: 79 MB for 150 tiles. Colour adds about 34 MB. |
| Uploads | 1 tile per frame | Confirmed |
| Standalone file | 40 MB | Confirmed: 33.8 MB |

## Reuse

| Existing code | Decision |
|---|---|
| `terrain/projection.js` | `cube` as is. Addresses and level choice are lunar: Earth's import its radius and 2 km cells. |
| `terrain/native.js`, `morph.js`, `patch.js` | Idea kept (parent stays until children arrive, eased levels, skirts). New code, because the mesh is now built on the GPU. |
| `navigation.js` | `nav`, `cameraFrame` and directions as is. `flight.js` adds height above ground and trips. |
| `sky.js` | `skyAt` as is. `body.js` adds the IAU lunar orientation. |
| `demo-flyby/performance.js`, `kit/touch-controls.js` | As is |
| `survey/*` | Not used: Earth pack format |
| `craters.js`, `footsteps.js`, `cascades.js` | Not used yet. They belong to landing and walking. |

## Light and surface

The relief is unchanged. All of this comes from existing tools:

- **Post effects:** the frame is drawn in linear HDR and goes through Flyby's `post.js` (bloom, sun rays, film curve). `Options → Look` lists its looks, plus one for the Moon.
- **Ground:** `gravelly_sand` and `rocky_terrain_02` from `assets/terrain`, repeated at 3, 13, 26 and 212 m. Invented detail: `Real data only` removes it. Each repeat fades out before it shows as a pattern.
- **Reflections:** `reflection-probe.js` takes the real ground and sky around the UFO, at most every 2.5 seconds. The soft light in that picture is invented, because a black sky leaves metal black.
- **Lamps:** a beam and two headlights in the library's light rig. The ground shader, the hull, the whale and the lit dust (`volumetric.js`) read the same rig. The lit dust is left out on the four lower quality steps.
- **Shadows:** filled with far more light than the Moon has, so that they can be read. `Light in shadows` changes it.
- **Earth and Sun:** true directions, 2.6 times true size as stand-ins. The switch in Options brings back the true size.

## Tile borders

- Neighbours come from separate lossy files. Their shared edge differed by about 7 m on average and 69 m at worst. `joins.js` now blends both files over a margin of three samples, so both sides compute the same height and slope. The files are unchanged.
- While finer data arrives, `fades.js` gives its share to tile corners, which neighbours have in common.
- `LEAST_SPLIT` in `tiles.js` is the lowest mesh detail at which neighbours still fit.
- Invented detail fades out over 350 m at the edges of the six cube faces, where its pattern cannot continue.

## Performance pass

Low hover over Tycho, 520,000 pixels, lowest quality step, software renderer: 455 ms before, 179 ms after. Script: 2.5 ms before, about 1.7 ms after. Only the ratio means anything, a tablet divides its time differently.

- Four lower quality steps: no multisampling, edges softened by the existing filter of Flyby's `post.js`. This was the largest cost.
- Mesh: 16 squares per tile and one level less. At the finest level one square is now exactly one relief sample.
- Picture buffer: 32 bits per pixel in place of 64, with a little noise against banding.
- Order: UFO, near ground, far ground, sky, dust. Hidden ground is no longer shaded. Shadow map and reflections are drawn before the picture.
- Invented ground: noise from a texture, two octaves less.
- Reflections: 64 pixels, every 2.5 seconds at most.

## Rejected

- **Lossless relief:** over 90 MB at this resolution. AVIF differences between levels are about five times smaller.
- **Horizon in 8 directions:** 512 KB per tile. The direction of the sun alone needs 65 KB.
- **8K colour beyond 50° of latitude:** it contains sunlight. Replaced by its local average, so colour is soft near the poles.

## UFO, dust and whale

- **UFO:** Flyby's hover pilot and vehicle on a Moon-sized sphere. Faster with height, follows the ground when low, lands. `node scripts/build-moon.mjs` embeds `private-assets/flyby/bob_lazar_ufo.glb` when it is there, and uses a plain saucer of the same size otherwise.
- **Dust:** the standard soft puffs of `src/particles`, thrown outwards below 48 m and falling back at 1.62 m/s². No drag, no wind.
- **Whale:** six cannon-es bodies on cone joints, 1.8 times true size. It falls 36 m when the UFO comes near its spot in Mare Serenitatis. The downwash and the hull move it.
- Below 300 m the ground is drawn in two depth ranges, split at 2 km. Mesh levels go to 9, distances are taken from the local ground height.

## Not done

Height below 474 m, walking, boulders, full Hapke reference, comparison with reference photographs, Earth's light casting shadows. NASA's servers were not reachable: the lunar files come from a public copy, see `bench/demo-moon/maps/CREDITS.md`.

## Towards Space Earth

`MOON` and `moonSky` in `body.js` describe the body, and everything is drawn relative to the camera. For the merge: raise Earth's 65,000 km travel limit, hand over from the sprite to `createView`, and release Earth's tiles while the Moon is close.
