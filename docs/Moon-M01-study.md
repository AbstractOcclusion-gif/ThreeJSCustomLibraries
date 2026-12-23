# Moon M01 · first study build

Open `bench/demo-moon/`. Create the current offline tablet file with `node scripts/build-moon.mjs` and open `dist/Moon-M04.1.html`. Run `node --test tests/demo-moon/*.test.js`. See M04.1 at the end for the low-flight changes.

Scope chosen by Bert: about 500 m of real relief over the whole Moon is fine detail enough. Experiments A, B and C are done, D is done for mountains, E as shading only.

## Answers

| Question | Answer |
|---|---|
| Data | LROC GLD100 relief at 474 m, pole to pole, in six levels, 20.1 MB. NASA 8K colour, 2.1 MB. Everything travels in the file, nothing is streamed. |
| Tessellation | GPU quadtree, one 16 × 16 grid drawn per tile, height read in the vertex shader. Mesh levels depend on distance. Data fades share tile corners. |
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
- **Shadows:** see M04 below. `Light in shadows` scales the fill and the returned light.
- **Earth and Sun:** true directions, 2.6 times true size as stand-ins in Readable. The switch in Options, or Real, brings back the true size.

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

## M04 · light, steps A to C

Build: `node scripts/build-moon.mjs` → `dist/Moon-M04.html` (34.1 MB). Steps D to H are not done yet.

All light is on one scale in `light.js`: sunlight on level ground with the sun overhead is 1. `Light → Readable / Real` switches between two sets of named values; the code is the same.

| Light | Real | Readable | Source |
|---|---|---|---|
| Sun on level ground, overhead | 1 | 1 | Definition |
| Earth, full, overhead | 0.000055 | × 160 | Glenar et al. 2019, Icarus 321: 0.15 W/m², half of it visible, against 1361 W/m² |
| Earth by phase | matt ball, 1/π at half Earth | same | Lambert phase law. Earth's distance is not applied (± 12%) |
| Light returned by the ground | soil colour × what the place sees of sunlit ground, typically 0.001 to 0.01 | × 4 | Traced per tile, see below |
| Fill in shadows | 0 | 0.2 from the side of the sun | Invented, Readable only |
| Brightest stars | 0.00042 | same, and they gain on the ground as the eye opens | Set by hand, see below |
| Milky Way | 7% of the stars | same | Lifted: its true value is near 0.00000001 |
| Soft light in the craft's reflections | 0 | 0.5 | Invented, Readable only |
| UFO lamps | set for the picture | same | Not on the scale yet |
| Zodiacal light | not drawn yet | | Step F. About 0.00000004 at 30° from the sun, derived from 2.4e-5 W m⁻² sr⁻¹ µm⁻¹ at 550 nm (review arXiv:2005.07480) |

**The eye** (`eye.js`). One pixel holds the brightness of the ground in the picture, the middle counting most. It is read back with the library's `RowReadback` (pixel buffers and fences, two or three frames late, never waiting). Sky is not counted, so neither the sun's disc nor Earth closes the eye; lamps are capped. It closes in 0.5 s and opens in 5 s, by 80% of what full adaptation would need, between 0.4 and 60 times daylight exposure (Readable) or 6000 times (Real). Above 200 km the lit disc keeps it closed, so a crescent does not burn out. A tablet that cannot draw into a float pixel keeps the old estimate from the height of the sun.

**Stars.** The library's `stars.png` holds 8,978 stars, about what a naked eye sees, and `galaxy.png`. Both are drawn, not measured: no real constellation is in them. They turn with the Moon's IAU axes and do not twinkle. They are on the light scale, so nothing switches them: beside sunlit ground the film curve shows them black, and they appear once the eye has opened about six times. Their brightness is set by hand; a magnitude 1 star spread over one pixel would be near 0.00002. In Readable they gain on the ground by the square of the eye's opening, which is invented. Below about 3 pixels per star-map texel the library draws them filtered, so on the lowest quality steps some are short dashes.

**Light returned by the ground** (`bounce` in `relief-math.js`). For 33 × 33 places per tile and 8 headings, the worker walks out to 120 km. Ground that rises above what lies before it is seen from the place; its slope and a short ray towards the sun say how brightly it is lit. Stored: what a level patch receives, and a vector for what a patch gains by leaning. Traced with the shadows, only when the sun moves. 0.65 MB for 150 tiles. It adds about a quarter to the worker's time per tile (Node: 142 ms beside 619 ms for the shadows). Same scan as `src/core/sky-visibility.js`, which cannot be used as is: it returns one number, and each heading has to be weighted by its sunlight.

Reuse: `RowReadback` and the star points of `src/core/sky.js` as is (the star code is now also exported on its own as `STAR_POINTS_GLSL`; `SKY_GLSL` is unchanged, checked character by character). `src/lighting/probes.js` not used: a flat grid round one point.

Measured: 18 tests pass. New ones: earthlight against the published value and zero on the far side; limits of the eye; stars hidden in sunlight; the bounce map identical on tile borders and cube faces; a crater wall receives more than four times the average.

Seen in a software renderer only, 800 × 500: Tycho, Taurus-Littrow, Shackleton, night under a full Earth, far side at night, whole Moon (unchanged), low hover by day and by night. Low hover over Tycho, 520,000 pixels: 228 ms against 254 ms for 86b3a50 on the lowest quality step, 517 against 543 on the richest. Only the ratio means anything, and it says no extra cost.

Guesses: the star brightness, the Milky Way, the Readable lifts, and every tablet frame rate. Not checked: a tablet without float pixels, a lost context, the picture against an Apollo photograph. `Relief tile cannot be decoded` appeared once while a test hopped across the Moon fifteen times in a row, and not again.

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

## M04.1 · Low flight and crater light

Start from M04 A–C at `1be7bda`. Use `node scripts/build-moon.mjs` to produce `dist/Moon-M04.1.html`. The UFO model is optional and remains private. Run `node --test tests/demo-moon/*.test.js`.

**Why the ground moved.** A turn changes the set of visible data tiles. When a missing neighbour joined that set, its shared corner could fall to zero. That prevented the children from using a whole level and the loss propagated down the tree. At Taurus–Littrow, a fixed eye with first-view data loaded and further loading paused could go from level 5 to an effective 1.16 during one turn. Meanwhile the pilot was already using the finest resident height on a bilinear surface. The actual grid uses two triangles per cell.

**What stays fixed.** Below 18 km, the view requests the data for the ground under the eye, its shared corners, and the parents those corners need, regardless of heading. The protected region overlaps borders. Reflections can use resident data without competing for the flight queue. This adds work on arrival but draws no extra triangles. The 150 layers and one upload per frame stay in place. The pilot and whale use the same fade, sample grid and triangle diagonal as the close mesh. This approximates the curved triangle in local face coordinates. It does not reconstruct the more distant simplified mesh.

**Light.** Simulated crater bowls block low sunlight using an approximate rim horizon. They still add no geometry or collisions. The soil noise is repeatable and the filter uses both screen directions together. The stronger, narrower opposition peak is an artistic fit to the M04 target. The calibrated 60° reference is unchanged. The UFO and whale block direct sunlight while the remaining illumination follows the selected mode.

**Replay.** Visit Taurus–Littrow in the UFO, hover around 60 m and turn the chase camera through a full circle. Compare a distant ridge with the nearer crater rims. Repeat with Options → Real data only, then with Light → Real. The first arrival can still refine and distant terrain still changes detail. On the tablet, compare Speed test and a low hover separately. The speed test ends 4 km above the ground.

**Checks against 1be7bda.** All 22 Moon tests passed. A frozen-cache sweep of 36 headings held the finest ground at all 12 preset coordinates and a cube corner. In Chromium software WebGL at 800 × 480, the same 59 m Taurus–Littrow hover and full camera turn changed the mean absolute RGB difference between start and return from 21.52 to 1.02 out of 255. This compares the middle 315 rows with exposure fixed, including the craft. It is an image consistency check, not a height measurement. The craft drifted about 10 cm vertically in each run. The first view used 117 resident tiles instead of 88. Both drew 195 tiles. Median time over 13 synchronised frames in Real mode was 231 ms versus 280 ms in the original. This short software run includes test readback overhead and cannot establish tablet performance.

## M04.2 · First arrival at Tycho

Build with `node scripts/build-moon.mjs` to produce `dist/Moon-M04.2.html`. Run `node --test tests/demo-moon/*.test.js`.

**Cause.** The 52 km Tycho bookmark was above the 18 km protection threshold. During a cold approach the worker also finished an entire shadow and bounce pass for each tile before returning its heights. In a Chromium replay of M04.1 the first frame at the bookmark still had 76 requests outstanding. Ground below that point was about 7.35 m above its final height.

**Arrival.** The destination and its surrounding ridges get priority in both the worker queue and the upload queue. Trips to places up to 100 km above ground can slow while data loads. Manual control can interrupt a trip, and waiting is limited to 15 extra simulation seconds if data is unavailable. Shared corners blend over 100 ms per level while travelling and 420 ms in free flight. The cache keeps 150 layers and the view uploads one new terrain tile per frame. The worker now reports evictions so the page can request missing groups before it needs their shared edges.

**Lighting.** New tiles have full heights and slopes. They initially use a sparse pass of the same horizon and bounce calculations. Once terrain requests clear, visible tiles get the full trace one at a time. Shadows can sharpen after arrival. There is no additional texture array.

**Replay.** Reload the offline file, choose Places → Tycho immediately and turn the camera left and back as soon as the trip ends. Reload again, select UFO and then Tycho. In software WebGL at 800 × 480 with the real worker, the test sampled ten fixed points per approach from 30 km south to 120 km north of each destination. Ground readings matched arrival to the nearest millimetre across six snapshots per approach. The test stepped the simulation at 30 Hz, rendering snapshots only. It measures the terrain samples used for contact. Distant mesh simplification, moving shadows, interrupted descents and device frame times need separate visual checks.
