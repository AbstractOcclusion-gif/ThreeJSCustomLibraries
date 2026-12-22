# E13.1 · A flight across nine survey sheets

Start with [the tablet guide](E13.1-Tablet.md). The [E13 footprints](Earth-to-Space-E13.md) still describe the E05 square, original Flyby grids and parent. E13.1 changes the embedded region and extends the authorization for low flight. For exploration only.

## Coverage

All three regional files cover a 24 km square at ground scale. The table gives approximate enclosing geographic bounds in degrees. The last 800 m of the survey edge fades to the parent. Collioure itself uses the retained Flyby assets north of the new square.

| File | West, south | East, north | Flight |
| --- | --- | --- | --- |
| Costa-Brava.earthpack | 3.097204, 42.278273 | 3.389195, 42.494742 | French coast, Portbou, Llançà, Cap de Creus, Cadaqués |
| Thore.earthpack | 2.432682, 43.361585 | 2.730618, 43.577422 | Lacabarède and the Thoré valley, 2.09–2.95 km tour |
| Pico.earthpack | −28.538046, 38.362001 | −28.261954, 38.577838 | Central Pico, Portugal, 3.31–3.79 km orbit |

The original 6.4 km full-radius Flyby area tapers to zero at 10 km. Only a resident matching root enables the E13 extension at X 1–9, Z 2–10 km. E13.1 also enables X 1–9, Z 4.8–12.8 km. Both rectangles taper over 1.12 km from each edge. X is east, Z is south of the Flyby origin at 42.53075413376 N, 3.08508081656 E. The maximum of these weights sets the local zone. The local minimum is 1.6 m above the waves, 5 m above land or enabled decks and a progressive fraction of the planetary minimum. Planetary clearance is the greater of 2 km MSL and sampled terrain plus 350 m. Flyby blends vertically at 4.75–8.6 km. The flight control ceiling remains 65,000 km.

Spain starts at 13 m, crosses the border and passes Portbou at 465 m, climbs through 2.38 km at 56 s, turns over Cadaqués at about 2.2 km and ends at 21 km. The Portbou fixed view is 600 m, Cap de Creus 2.25 km and Cadaqués 2.14 km. A retained 31.25 m Portbou height and shelf strip repairs a false sill across the harbour and supplies fallback during a five-second withdrawal on unload. The real shore is raster resolution. Fine quays, individual buildings, cuts, rail decks and power lines are outside the new regional layers. The E05 networks remain around Collioure. Inland water above the coastal mask threshold is imagery only.

## Runtime

- Both engines still select and replace their own tiles. The shared provider receives one active regional height field. Up to eight indexed file handles can be listed. Nearest coverage wins with 1 km hysteresis. Within a file the nine joined roots remain resident together. Separate files swap a single atlas and can show a change of source. Distant regions are connected by the existing globe. No worldwide service is deployed.
- A child mesh begins on its inherited parent triangles and blends positions and packed directions over 350 ms with a distance ramp. Ease terrain changes disables this morph for comparison. The normal pyramid differentiates the assembled field at 31.25 and 62.5 m, sharing neighbouring samples. Reconstruct in shader is the four-tap comparison. The 16-fragment-sampler limit and 24 cells, depth 15, 420 tiles, eight requests, 5.75 px and mesh byte limit are unchanged.
- Detail prediction looks up to four seconds or 1.5 cells ahead, with descent, heading, rear margin and hysteresis. A single worker supplies one upload per frame. Twelve detail slots fade up over 420 ms and retire over 240 ms. A rapid turn can recover a retiring page. Equal-resolution neighbours share a gutter. Missing pages soften to the overview. At the Portbou handoff the engine can run up to 42 hidden traversal steps during local flight to prepare the exit. This is a route-specific optimization.
- Geographic time, storm and pilot state are independent of pack changes. Choosing a guided view intentionally changes time and weather. Old ETS1 files still open. Full credits, licenses and synthetic portions are in [CREDITS.md](../bench/demo-earth/maps/CREDITS.md). New elevations are resampled surface heights. Portbou depths, tree placement and legacy border fills are simulated. No artificial hillshade was applied to the new satellite surface.

## Format and baking

ETS2 starts with ASCII ETS2, little-endian uint32 JSON length and CRC32 of the UTF-8 header. The header records the tangent origin, radii, east/south rectangle, WGS84 bounds, metres, datum, quantization, source and output spacing, input digests and credits. Each directory row carries the byte offset relative to payload start, compressed length and CRC32 of the uncompressed chunk. Directory bounds must cover the entire payload. These checks detect corruption and do not authenticate authors.

Nine independently gzipped north-first 256 × 256 roots in row order each hold uint16 LE elevation, uint8 canopy and RGBA overview with shoreline in alpha. Physical height equals code × scale + offset. Code 65535 is rejected. Then 144 gzip RGBA pages in row order hold 128 × 128 colour texels and a one-texel gutter on each side. Optional transport-1 alpha represents neutral at 128, brighter road and darker railway. Overview alpha supplies the water mask. The source is simplified at z12. Tunnels are omitted. Rendered roads are a visual layer. The attributed vector data are not shipped.

Run from the checkout with Python 3.12 and curl. Allow a large free cache for full native source tiles. The optional window reader uses native TIFF byte ranges and records block hashes and ETags. Retain the source cache to reproduce an exact web snapshot.

```sh
python -m pip install numpy scipy pillow tifffile imagecodecs mapbox-vector-tile
python scripts/earth/bake_corridor.py coast --cache ../coast-cache --roads
python scripts/earth/bake_corridor.py pico --cache ../pico-cache --roads --out ../Pico.earthpack
python scripts/earth/bake_corridor.py custom --lat 43.4696 --lon 2.58165 --name 'Lacabarède · Thoré' --cache ../thore-cache --roads --window --out ../Thore.earthpack
```

For another location use custom with a new name. Omit --roads if unavailable. The square must fit inside one elevation object, one RGB object and one land-cover object with valid data. This first baker stops at source-tile seams, unavailable imagery and voids. It needs mosaicking, polar and date-line handling and additional safety data for worldwide low flight. A changed root checksum keeps the planetary safety floor until separately reviewed.

## Optional HTTP streaming

The offline HTML uses Blob slices. To exercise the same parser and decoder with HTTP, place Pico and Thore one directory up from the checkout and run the following after building.

```sh
python scripts/earth/serve_surveys.py dist/Earth-to-Space-E13.1.html bench/demo-earth/maps/Costa-Brava.earthpack ../Pico.earthpack ../Thore.earthpack
```

Open http://127.0.0.1:5185/?stream or tap Stream regions. For a static host add --manifest surveys.json to write the catalogue instead. Put it beside the HTML and named packs on a same-origin HTTPS server that returns exact HTTP 206 ranges. Keep binary responses free of transparent content compression. The embedded coast still ships in the HTML. Versioned range storage targets 48 MiB with oldest entries removed first. Cache availability depends on the browser and storage policy. Unload all releases the mounted surveys. Clear cache separately removes stored ranges. A hosted page still needs its page and catalogue to start. Local file mode never needs either service.

## Repeatable checks · 21 December 2026

Use the repository's Node toolchain. With Python Playwright, Chromium and NumPy installed, run the following. Set CHROMIUM to override the bundled browser. The browser flags in the test harness select software rendering only.

```sh
node --test tests/demo-earth/*.test.js tests/demo-flyby/waterline.test.js
npm test
npm run build
node scripts/build-earth.mjs
python scripts/earth/check_survey.py
python scripts/earth/check_regions.py ..
```

The check_regions argument is the directory containing the two extra packs. Its --dev option also accepts the Vite URL ending in /bench/demo-earth/. The survey comparison saves dist/survey-results.json. The delivery archive includes the raw run. Tests below used the same rendering code before adding the two Thoré view buttons. The initial prototype showed 19 globe-only samples in a NASA cold pass. Preparing the Portbou exit earlier removed them in this run.

SwiftShader, headless Chromium, 320 × 200, Eco, uncapped, three pixel probes read back per sample. The test advances the pose by multiple flight seconds per frame, repeating endpoint poses. Times include scheduling, shader warmup and synchronous readback. A cold pass reloads the regional data in the same browser session. Warm replays immediately. These numbers do not estimate Galaxy Tab A9 performance.

| Route & engine | p50 / p90 / p95 / p99 ms | Root ready ms | First detail ms | Cancelled / evicted | Peak mesh MiB |
| --- | --- | ---: | ---: | ---: | ---: |
| Coast Cube cold | 66.6 / 83.4 / 100.1 / 1035.9 | 470 | 1383 | 7 / 6 | 4.99 |
| Coast Cube warm | 50.0 / 83.3 / 93.3 / 164.1 | resident | 1467 | 7 / 6 | 5.64 |
| Coast NASA cold | 50.1 / 83.4 / 83.4 / 110.7 | 393 | 1283 | 7 / 6 | 5.40 |
| Coast NASA warm | 50.0 / 83.3 / 83.4 / 164.6 | resident | 1350 | 7 / 6 | 6.50 |
| Spain Cube cold | 66.7 / 83.4 / 90.8 / 109.7 | 412 | 1250 | 12 / 14 | 6.79 |
| Spain Cube warm | 66.6 / 83.4 / 90.9 / 187.1 | resident | 1550 | 12 / 14 | 7.44 |
| Spain NASA cold | 66.6 / 83.3 / 83.4 / 136.0 | 448 | 1300 | 12 / 14 | 7.56 |
| Spain NASA warm | 66.6 / 83.4 / 100.0 / 153.2 | resident | 1483 | 12 / 14 | 7.93 |

Root time starts at the decode request. First detail is elapsed time from the first sampled pose to a resident page under the aircraft with positive survey influence, including travel through the original bay. A resident page can still be fading. The worst cold Cube stall warrants device testing. No frame had all three probes black and no planetary sample reported zero visible tiles in 572 samples. A local Flyby frame has no planetary visibility count. The probes cannot exclude a small seam or a brief pop. Spain visited sheets 1, 4, 5, 8 and 9.

The fixed Banyuls comparison used 26 samples per pass. Median frame times were about 50 ms for worker normals, fragment reconstruction and the baseline. Worker p95 was 110.0 then 66.7 ms, reconstruction 66.7 twice and baseline 66.7. There is no measured steady-state winner here. The default retains the worker pyramid for the smaller per-fragment sample count. Terrain normals restores the existing comparison. Check low sun with clouds off and re-enable Clouds and Cloud shadows to inspect changing light.

Survey storage estimates per ETS2 include 9.04 MiB CPU, 6.79 MiB GPU and up to 7.06 MiB for root decoding. One survey job and eight mesh jobs peaked concurrently within their respective queues. After unloading, survey CPU, GPU, temporary, pending, file and tile counters reached zero. Base terrain still owned 8.42 MiB of meshes. These are allocation estimates excluding the embedded file, transient atlas overlap, browser internals, GPU driver, atmosphere, Flyby, framebuffers and HTTP cache. The safety strip remains resident.

Picker checks cover a browser touch chooser offline, malformed selection, independent and multiple files, unload, ETS1 and the return to E12 storm chase. Local HTTP 206 tests loaded the coast, visited Pico, then disabled networking and returned to Banyuls. The return reused 1.77 MiB of decoder ranges without adding downloads. Clear cache removed the stored entries. A physical Android picker, sustained 30 FPS, thermal throttling and uninterrupted worldwide coverage remain unverified.

Next steps are to test on the tablet, mosaic neighbouring source objects, stage adjacent regional atlases under a measured byte budget and stream a larger regional catalogue. Keep planetary water, continuous surface detail, spacecraft and lunar flight on the existing roadmap.
