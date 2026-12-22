# Earth to Space E15 · From Home to the Horizon

**One public route, two terrain traversals, one survey.** See E15-Tablet.md for controls, E15-Tests.md for results and RESTORE.md in the recovery archive for commands. This is a flight simulation. Heights and apparent clearances are unsuitable for navigation.

## Where the flight goes

The geographic reference is Lambert-93, easting then northing. Local x increases east, z south. Lacabarède at 43.469600 N, 2.581650 E projects to 666133.61 E, 6263479.17 N. Retain the rounded E14 origin (666134, 6263479) and its local angular basis. The [SNCF station control](https://www.garesetconnexions.sncf/fr/mazamet) projects to 649408.43 E, 6266722.47 N, inside IGN building BATIMENT0000000339158274. The approach leaves the river toward the railway. The station is about 17.03 km away in a straight line. The approach follows the valley for 18.082 km.

| Event | Seconds | Track km | MSL m | Bearing, approximately |
|---|---:|---:|---:|---:|
| East meadow departure | 0 | 0 | 414 | 292° |
| D52 view | 7 | 0.274 | 415 | 289° |
| E14 apron begins | 26.5 | 1.139 | 416 | 281° |
| Old 2 km floor and detail edge | 31–32.5 | 1.40–1.49 | 414–413 | 277° |
| Saint-Amans D53 | 145 | 8.059 | 377 | 285° |
| Old regional western side | about 233 | 13.23 | 356 | 267° |
| Mazamet station | 323 | 18.082 | 398 | 270° |
| End of 540° station turn | 413 | 21.00 | 398 | 90° |
| D52 view on return | 726 | 39.246 | 415 | 289° |
| Last low pass | 732 | 39.46 | 415 | 275° |
| 2 km crossing | about 755 | 40.189 | 2,000 | climbing |
| Orbital view | 794 | — | 12,100,000 | nadir |

The 310 m station arc includes a complete circle and another half turn. The inbound line explores the southern side. In checks/flight.csv the bearing is signed, in degrees. Add 360 to negative values. Distances accumulate sampled horizontal travel. The profile samples the route every half second until ascent passes 2 km. Checks use finer steps. See E15-Flight-Map.png for the real river, D612, two parents, 500 m grid, clearance profile and residency inset. A north-up tangent-square boundary bends slightly in Lambert-93. The station is roughly 5 km beyond the old west side in its own frame. Comparing against a corner longitude alone understates this.

## Survey

A 2 km strip would leave little space after a kilometre of lead and a 310 m turn. Use ten 2 × 3 km strips with north offsets of 3000, 3000, 2500, 2500, 2000, 1500, 500, 500, 500 and 0 m, west to east. Their x extents run from −19 to +1 km. The flight stays at least 537 m from the outside at the sampled positions. The included 12 km² covers the eastern two strips. The complete pack covers 60 km². The new 21.45 km square parent is centred at 658000 E, 6265000 N. The detailed union sits over nine co-resident terrain roots. Original E14 retains its own 24 km parent.

The baker uses [Géoplateforme](https://data.geopf.fr/) WMS and WFS. See maps/CREDITS.md and ledger for IGN attribution, request dates, dimensions, order, digests and URLs. The service observations are from 21 December 2026. Individual acquisition years are unknown. Source rasters are mosaics. Sampling intervals below refer to delivered or reconstructed grids. Requests use a shared throttle, retries, bounded extents and a cache. WFS responses are ordered by cleabs in pages of 2,500 and verified against numberMatched. The optional snapshot keeps original WMS files and useful WFS fields with full geometry. It omits unrelated attributes and raw WFS response envelopes.

Each strip uses 2304 × 3840 grids with 125 m east/west and 375 m north/south buffer. North is row zero. The archived central 2048² MNT and MNH both match exactly. Ground comes from LiDAR HD MNT, filtered within mapped natural water and before decimation. MNH feeds canopy and obstacle height. Photo comes from BD ORTHO. Ground nodes are between source pixel centres. Heights use 1/32 m codes. Source and local ground are treated as IGN69. The 27 km parent request samples RGE ALTI and ortho at 13.18 m. Its filtered tangent DEM and fine RGB are 27.93 and 13.96 m respectively. The 25 invalid southern input samples fall beyond the working crop and filter kernel. No missing detail page was filled.

The Earth experiment's E05 network, Flyby coast, weather and E14 shared projection, controls, scene and footprint code remain in use. The new inputs use the IGN pipeline directly. TerraSketch conventions inform georeferencing and 16-bit surfaces. No external terrain generator or InvestorsJourney runtime is required. The older Copernicus regional DSM is a comparison surface. It may include canopy and buildings. At 428 low-relief bare controls its difference from LiDAR ground in metres has p10 −0.804, median −0.355 and p90 +0.830. This includes sampling error. No constant geoid correction was fitted. The fixed local frame approximates the map projection away from the origin. Curvature is applied to the projected scene, separate from the clearance heights.

| IGN layer | Unique returned | Intersects selected pages | Used in the scene |
|---|---:|---:|---|
| Buildings | 24,941 | 19,970 | 19,707 whole parts plus church tower |
| Roads | 7,586 | 4,854 | Road mask and 270 deck pieces from 122 IDs |
| Hydro lines | 1,386 | 700 | Course and direction audit |
| Hydro surfaces | 187 | 97 | Bank and reflection masks |
| Vegetation | 3,690 | 2,152 | Peak selection and 153,918 crown records |
| Pylons | 144 | 101 | 101 supports |
| Power lines | 8 | 4 | 102 modelled spans |

Intersections include features crossing the outside edge. Mesh counts reflect filtering and centroid or midpoint ownership. Source IDs seed roof choices. Whole mesh batches and tree variation replay from the same page. IDs are used during baking and auditing. Per-feature address labels are absent. Geometry includes inferred roofs, wall colours, windows, canopy forms and cable sag. Wire corridors reserve at least 45 m above sampled ground, or the higher sampled support estimate plus 8 m. The river follows mapped water polygons. All 162 named Thoré source segments in the fetch report direct digitized flow, with 148 ending farther west. The reflective shader does not solve river hydraulics or model seasonal changes.

## Streaming and guard

The application still enters through makeFlight, makeShore, surveys and makeProvider. Native Cube and NASA 3DTilesRendererJS choose, refine and replace their own meshes. A common survey supplies the planetary atlas, height deltas and a near-field pass. The mesh worker receives only changed 257² height arrays after initial regional activation. Existing generated parent tiles can remain coarser until refreshed. The close pass takes over below 1.78 km with shared sunlight and cloud time. Settings, Views, weather, the clock and recorder use the existing lifecycle. On loss of the graphics context the frame loop pauses, cached CPU data survives and the active render resources are rebound.

The ETS2 extension has a reviewed, hashed header and per-page SHA-256. The index names the source revision, grid, units, levels, layout, byte ranges, counts, limits and credits. The current layer set travels together for consistent safety. The cache is scoped to the pack, with half-open signed x,z cell keys independent of engine tile IDs. Reviewed headers admit only the two supplied versions. Regional CRCs and bounded blocks retain the old format. One gzip block and one WebP per page. The 259² row-delta reconstruction yields 257² usable nodes and shared slopes. The 280² mask includes a 12-texel buffer. Colour has two gutter pixels each side. Each 500 m page feeds four 250 m draw cells with 16, 32, 64 or 128 subdivisions. Skirts, neighbour fades and filtered samples reduce cracks. Different simplification levels can still show a change of slope.

Request priority combines proximity, screen error, altitude, direction, turning, descent, retained pages and a six-second route sample when guided. Lead in metres starts at 315, adds speed times recent queue-to-activation p95 plus 1.4 seconds of manoeuvring, then yaw and descent terms. The cap is 1,050 m. Demand keeps up to 20 pages plus a retirement slot. One worker services one block at a time. A page activates after three texture submissions, one per frame. A submission over 3 ms defers the next job. This cannot preempt a running driver call. The embedded preview uses 49 separately decoded strings including the directory and parent. The full ZIP uses stored Blob slices, avoiding another large base64 payload. Both use the same validated page reader. Page cache accounting excludes the HTML, browser, WebGL driver, atmosphere, regional textures, draw scaffolding and recording.

Safety uses a single conservative 128² maximum grid per page, independent of layer visibility. It includes dilated ground-plus-MNH, structures and uncertain wires. It scans the resident union at 3 m or shorter intervals across the entire movement, including long frames, plus 0.72 seconds ahead capped at 50 m. The scan extends 12 m laterally in both grid axes. Minimum altitude is the greater of ground plus 22 m and the swept maximum plus 14 m. Missing cells stop motion before loss of support. Explicit relocations stage separately. Unload climbs before release. This design keeps the guard simple at the cost of retaining the entire visual page. A separate multilevel safety pyramid could further decouple slow imagery from coverage.

## Next experiments

Start with the paired tablet recordings and sustained town passes. Priorities are less near-field overdraw, shared draw buffers, smoother mixed-LOD silhouettes and independent coarse obstacle residency. Then separate reusable country-specific ingestion from the tile contract, try contrasting relief in a second country, and test worldwide range delivery. Planetary water, continuous ground detail, spacecraft and lunar flight remain future work.
