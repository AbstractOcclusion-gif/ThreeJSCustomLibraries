# E15 · What survived the return flight?

**The D52 bridge page was evicted at Mazamet and reloaded on the return.** The offline flight covers the valley on both traversals. The 30 FPS Galaxy Tab A9 target is unverified. These tests used Chromium with SwiftShader on a shared host. There was no physical Android device, hardware GPU timer, power reading, thermal measurement or ten-minute hardware soak. This is a flight simulation.

## Revisit and clearance

The full route takes 794 simulation seconds. The 30 Hz offline profile traversed 40.189 km before climbing through 2 km MSL. It used the whole survey in memory to audit the reference path only. The streaming tests below used the bounded page cache. Before the exit manoeuvre the camera runs between 350 and 459 m MSL and 68.85–225.36 m above local ground. The higher pass is intentional over town. Peak speed was 70.79 m/s. Minimum swept obstacle margin was 36.68 m, with zero required correction. The 3.237 km boundary run and 3.042 km Saint-Amans reversal have minimum swept margins of 51.21 and 51.94 m. East meadow is a separate 354 m inspection pose, about 27.45 m AGL.

The camera at 7 s and 726 s uses local (178, −100) m, 415 m MSL, bearing 289°, tilt 72° from nadir and zero roll. The D52 deck lies in cell (−1, −1), distinct from the camera cell. At the two visits the signature check found the same 319.780 m ground at (−4, −162), 341.906 m nearby maximum, 187 parts, 411 tree instances and 10,515 mesh vertices in the deck page. The decoded blocks are bound to their SHA-256 digests. The swept maxima can differ slightly at the same camera pose because speed and incoming trajectory differ. Compare Cube-first, Cube-return and NASA-return in captures/index.html. Different cloud times and resident fringes make this a test of geometry. Pixel colours need not match.

A separate 10 Hz Node experiment used the actual indexed ranges, digest, gzip, typed arrays, scheduler, fades and disposal with a simulated worker clock, bitmap handle and texture submissions. It warmed the departure and flew three low loops. The D52 signature matched at every visit.

| End of lap | Active | Evictions, cumulative | Reloads, cumulative | Requested MB, cumulative | Pending | CPU / GPU estimate, MiB |
|---|---:|---:|---:|---:|---:|---:|
| 1 | 20 | 404 | 211 | 92.01 | 0 | 35.53 / 39.59 |
| 2 | 20 | 812 | 619 | 180.81 | 0 | 35.53 / 39.59 |
| 3 | 20 | 1,220 | 1,027 | 269.62 | 0 | 35.53 / 39.59 |

The peaks repeated at 44.52 MiB CPU and 48.57 MiB estimated GPU. The limits are 52 MiB each and 21 places. The largest in-flight range was 434,126 bytes. No gap or forced correction occurred. There were 26 cancellations, 1,266 closed mock bitmap handles, one worker termination and zero pages after disposal. The moving window alone requested 92.46 MB on lap one with nine cancellations versus eight with a route sample. Both missed zero required cells. The measured benefit was small. The 10 Hz run has time to serve more side pages than the accelerated browser replay.

## Resolution and cost

E14's 4.3 MB per 4 km² extrapolates to 64.5 MB for this detail footprint. The three 1 km² raster samples at 500 m imply about 46.75 MB before objects and gutters. The actual detail blocks occupy 51,632,821 bytes. With regional terrain, directory and ZIP container the full survey is 59,814,186 bytes. The preview pack uses 18,012,913 bytes. Embedding the complete pack instead of the preview would add roughly 55.7 MB of base64 to the 82 MB tablet file, before parsing or decoding. The preview has 48 independent detail strings. The full ZIP stays on storage and is read in slices. Browser memory still includes the base HTML and embedded assets.

| Side | Blocks / km² | Internal joins | Bridge / town / forest kB per km² | Typical single read kB | Median decode ms, same order | Largest raw raster per block |
|---|---:|---:|---|---|---|---:|
| 250 m | 16 | 24 | 667 / 843 / 881 | 41 / 53 / 55 | 2.4 / 3.6 / 2.3 | 360 KiB |
| 500 m | 4 | 4 | 650 / 830 / 858 | 167 / 210 / 214 | 15.1 / 16.8 / 16.2 | 1,440 KiB |
| 1 km | 1 | 0 | 645 / 838 / 852 | 645 / 838 / 852 | 48.6 / 80.4 / 45.4 | 5,760 KiB |

These are offline Python recompressions of decoded rasters, with object bytes excluded. Raw allocations are lower bounds on transient memory. No alternate object batching or two additional WebGL scene builds were benchmarked. One kilometre would require a 4 MiB image submission. A 250 m grid quadruples the number of blocks and possible per-page object batches. The selected 500 m page keeps a common guard, colour and feature lifetime while letting four terrain cells refine independently. The worst decoded gzip block in the full index is 1,408,616 bytes. The staging metric is an estimate of the prepared page. Decompression scratch, JS heap, driver copies, draw buffers and the parent atlas are extra.

## Matching low views

Short unstepped samples at 320 × 200 with the frame cap disabled. These runs precede the final context cleanup. There are only 9–15 measured intervals per warm case. Compiling shaders, software rendering and concurrent work can dominate an entire sample. The NASA Eco and Auto samples include traversal warmup. FPS is elapsed-wall-time throughput.

| Scene | Cube FPS | NASA FPS |
|---|---:|---:|
| E14 land / buildings / trees / sky / all | 2.62 / 4.58 / 3.32 / 1.85 / 2.56 | 2.81 / 3.51 / 3.81 / 1.33 / 2.01 |
| E15 land / water / buildings / trees / sky / all | 1.92 / 4.12 / 2.29 / 2.40 / 3.21 / 2.75 | 3.42 / 4.39 / 6.28 / 6.59 / 4.39 / 5.87 |
| E14 Eco / Auto / Fine | 11.19 / 1.65 / 2.28 | 8.57 / 1.72 / 1.95 |
| E15 Eco / Auto / Fine | 2.40 / 1.86 / 1.95 | 2.43 / 2.47 / 3.11 |
| E14 moving | 2.39 | 2.00 |
| E15 moving | 3.26 | 6.08 |

The E15 moving clips ran at 0.18× and 0.27× real time. Their p95 intervals were 1,018 and 860 ms. Seven and six intervals exceeded 50 ms respectively, with a longest consecutive run of three each. These are insufficient to establish a speedup. At the combined bridge view Cube grew from 76 draws and 277,005 triangles to 119 and 308,126. NASA grew from 76 and 277,005 to 118 and 305,534. The active parent traversal, geometry and sky remain material costs. The E14 cold Cube run saw a 104.5 ms submission. E15 reduces maximum single detail texture bytes from 16,777,216 to 1,065,024. Initial parent submission and mesh work have separate costs. Auto can reduce the pixel ceiling to 340k then 220k under sustained overload. A six-window recovery avoids rapid toggling. The terrain parameters remain 24 cells, depth 15, 420 tiles, eight jobs, 5.75 px and a 13 MiB mesh budget.

## Full offline replays

Two fresh Chromium file contexts, network disabled, touch chooser, stored ZIP, identical route and broken-cumulus preset. Eco at 288 × 172, approximately a second of simulation per rendered frame after the initial departure. The readback forces synchronization. The cases ran together on the same host. Their wall times measure the test harness and software renderer, with artificial simulation steps. They cannot establish smoothness on a device.

| Recorded quantity | Cube | NASA |
|---|---:|---:|
| D52 cell at 7 / 323 / 726 s | present / absent / present | present / absent / present |
| Detail evictions / reloads | 238 / 111 | 234 / 108 |
| Peak pages / failed jobs / cancelled | 19 / 0 / 0 | 19 / 0 / 0 |
| Frames / samples below 2 km | 779 / 740 | 778 / 739 |
| Blank probes / zero visible terrain | 0 / 0 | 0 / 0 |
| Parent only below 2 km / missing camera cell | 0 / 0 | 0 / 0 |
| Holds / corrective climbs / sampled collisions | 0 / 0 / 0 | 0 / 0 / 0 |
| Minimum nearby / swept margin, m | 36.96 / 36.76 | 36.95 / 36.75 |
| Weather preset changes / cloud clock reversals | 0 / 0 | 0 / 0 |
| Parent activation from survey start, s | 2.29 | 3.03 |
| Initial sample to first observed low flight, s | 20.93 | 19.10 |
| Read with digest / decode p95, ms | 10.66 / 44.38 | 12.47 / 43.20 |
| Demand to activation p95, ms | 7,583 | 7,452 |
| Largest timed texture submission, ms | 52.3 | 21.0 |
| Detail requests, bytes per km | 1,331,443 | 1,316,139 |
| Peak observed one-second request window, bytes | 757,939 | 757,939 |
| Detail CPU / GPU peak, bytes | 36,766,368 / 40,014,056 | 37,133,202 / 40,301,546 |
| Patch-worker copy / staging peak, bytes | 2,509,862 / 5,669,102 | 2,509,862 / 5,669,102 |
| Terrain mesh peak, bytes | 10,887,456 | 10,415,952 |
| Renderer texture / geometry count peak | 109 / 361 | 109 / 342 |
| Last low traversal generated / cached / evicted | 1,324 / 246 / 1,078 | 1,314 / 239 / 1,075 |
| Median calls / triangles | 81 / 231,303 | 77 / 225,801 |
| Traversal CPU median / p95 / max, ms | 0.2 / 1.0 / 24.5 | 0.6 / 1.62 / 51.6 |
| Wall FPS / simulation factor | 3.43 / 3.49× | 3.49 / 3.56× |
| Median / p90 / p95, ms | 266.6 / 371.7 / 500.0 | 266.6 / 400.0 / 516.7 |
| p99 / worst, ms | 828.1 / 4,899.7 | 795.4 / 1,216.6 |
| Over 33.3 / over 50 ms / longest consecutive over 50 ms | 776 / 766 / 765 | 777 / 775 / 767 |

The first low sample includes file selection, regional preparation, shader warmup and the ten-page departure gate. The activation distribution includes less urgent queued pages. A 70 m/s flight with 7.58 s latency budgets about 944 m before yaw or descent terms. The camera gets first priority. The cache keeps an additional manoeuvring allowance, but even this cannot guarantee coverage on arbitrarily slow storage. The request windows measure compressed blocks requested, including repeats. They exclude the outer directory and regional parent and are not physical disk bandwidth. The regional CPU and texture estimates peaked at 9,474,048 and 7,114,752 bytes separately. The memory limits apply to these named pools only.

SwiftShader reported 32 fragment texture units and maximum texture size 8192. Both flights reached 18 renderer programs with zero reported failed links. The planet still uses the shared 16-sampler layout. Actual 16-unit hardware remains to be tested. The recordings include cold work and warmup. There is no separate driver compilation or GPU timer series. Sampling three centre pixels would miss a side hole. The independent resident-cell checks include the ascent up to 2 km, although close geometry fades before 2 km. Neither test classifies every pixel in the view.

## What the camera shows

All 428 adjacent page pairs matched at every border node, including both encoded normal channels. The four edge images cross the old −1 km boundary and Grid repeats the last view. The D52 deck, main road and river bend remain recognizable on the return. The E14 shortcut comparison uses the same pose with slightly different viewport aspect ratios. The D53 capture shows water passing under the deck and the station view shows the railway and denser town. The first and last approach angles and the dawn and look-back views are actual WebGL inspection captures. They were taken during development, before final cable fade and recovery cleanup. The browser replay data in checks/Cube.json and checks/NASA.json is from the standalone build before the last shortcut readiness change.

D52 road TRONROUT0000000052181219 has IGN deck Z from 327.9 to 328.8 m. At its four vertices deck minus MNT ranges from 1.55 to 8.38 m. D53 road TRONROUT0000000052179867 has Z from 265.7 to 268.0 m and deck minus MNT from −1.73 to +5.64 m. The negative difference near a bank is a genuine disagreement. Local grading, approach joins and water at the abutments need more work. The guard takes the higher support surface. Direction checks refer to source lines. The water effect represents ripples and reflected light.

Remaining visible risks include thin stands and floating-looking cables, shifted tree density relative to E14, little façades appearing at the draw radius, milky dawn contrast and a soft or stepped distant hillside during refinement. A few tree and building transitions are easier to see after looking back. Skirts hide gaps without ensuring equal slopes across all mixed resolutions. The moving sky and terrain share time and shading inputs. A pixel-level shadow crossing of every material and two complete reverse under-deck inspections remain unverified.

## Regression record

The normal /bench/demo-earth/ Vite entry started, launched the short route and rendered the bridge. The offline checks used the actual file URL. The two cold and warm coast runs per engine, Spain and Portbou sequences, the normal reconstruction comparisons and unload passed. Regional checks exercised the old Thoré 2.35 km view, Pico, the old pack types, a rejected file and the start of the Collioure chase. The automated test sampled the chase start only. Matched E14 measurements and screenshots are in base. The profile, logs, capture metadata and aggregated percentiles for every timing case are in checks. The early folder retains earlier attempts including warning and error logs.

536 repository tests and 92 focused Earth and waterline tests passed. Vite built with existing large-chunk and Jolt browser externalization warnings. Both offline builders succeeded. Coverage tests include a missing corner, a 320 m stall, safe exit, malformed directories, a corrupt block, stale decode, interrupted texture upload and cleanup. Range tests use mocked responses for 206, incomplete data, ignored ranges, version changes and network loss. A hosted IGN feed was not used. The complete rebake from the separately supplied cache reproduced both indexed packs byte for byte.

## Recovery, controls and retests

The preview ran with an injected 80 ms page delay, Pause and Resume, an engine switch, report export, session mark, recall and clear. The browser restored the forced WebGL context, unloaded low, imported E14, selected the same full ZIP twice and restored the included files. Before the resource fix, old page objects and the cloud history buffers produced WebGL deletion warnings. The isolated retest showed none during these interactions. At the two unload checkpoints the regional CPU, GPU and pending counters reached zero. Base planetary resources survived, as intended. A full application teardown after forced context loss can still involve older Flyby resources. Browser-wide leak freedom is unproven.

The western shortcut check starts near x = −15.2 km, reverses the camera, climbs and descends at that longitude, freezes submissions for six frames during the Saint-Amans pass, switches to NASA and jumps to Return home. An early harness sampled the 2.1 km staging state before clearance existed. The corrected test waits for low flight. That test revealed that a previous town's pages could satisfy the departure count for the next town. The final change rechecks the 85 m envelope and counts ten nearby pages at the requested location. The continuous route, surveys, scheduler and rendering are unchanged. The two full 794 s replays precede this last startup check. The preview and western shortcuts are the focused release retests.

One Chromium process crashed during a heavily concurrent startup test. The isolated run succeeded. That single failure does not establish a cause or an Android stability result. The important remaining test is a cold launch, the one-minute segment on each engine and a sustained trip on the SM-X115. Record real elapsed time alongside both JSON reports. The flight recorder covers guided intervals and excludes pauses, startup and the private session bookmark.
