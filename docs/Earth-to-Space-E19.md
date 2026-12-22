# E19 · Across the Pyrenees

Choose **Fly World → From Cerbère** to approach Spain almost immediately. **From Lacabarède** flies the complete route via Perpignan, Collioure, Cerbère, Portbou, Colera, Figueres, Girona, Lloret de Mar and Mataró. Auto circles on arrival in Barcelona. In a controlled run the complete route measured 281.6 km and took about 84 simulated minutes. Network holds can add time. The short and full routes use Auto even if Manual departure is selected for custom flights.

Moving the stick takes control. Tap Auto to resume. The compass shows true heading, with the nearest indexed place within 15 km. The flight deck shows the active waypoint. To pick another destination, tap the status pill, select a town or coordinates, then choose **Fly to selection** to steer there or **Relocate** for a fresh flight. The **World map** switches the picker between the coast route and a global overview. Coordinates offer finer control.

## Streaming

Use Wi-Fi. Online mode requests tiles for the viewed area from IGN France, Spain's IGN, AWS and EOX. No GPS is used. Use a browser that permits WebGL 2, inline workers, HTTPS fetches and local file scripts. If an Android viewer blocks these features, use a static HTTPS origin. No server API or key is needed. See [credits](../bench/demo-earth/maps/CREDITS.md). This is a noncommercial simulation for play only. Do not use for navigation.

* The same Flyby physics, aircraft, compass, moving origin, worker, 4-request ceiling and per-frame upload budget serve NASA and Cube. The streaming window is independent of route length. The two regional levels cover up to 18 terrain tiles, with up to 11 additional close tiles over France or Spain and up to 7 French vector tiles. Data saver skips both close layers.
* France prefers IGN terrain, imagery, buildings and trees. Spain uses PNOA photography over Mapzen elevations. Fine Spanish meshes interpolate a quarter-width region of their z14 parent. Added detail is photographic. No Spanish building or tree geometry is generated. The rest of the world uses Mapzen elevation and the 2016 EOX satellite layer where available. Dates, colours and sharpness vary. Terrain heights below sea level are flattened in the global source.
* Regional requests that straddle the sampled boundary use a shared backdrop. If a national regional request fails, its global counterpart is eligible. Fine photography inherits the closest available coarser imagery until it loads. Natural Earth outlines are approximate. A sampled Cerbère commune edge improves the coast crossing. The source change follows tile boundaries. Expect occasional seams, particularly at water and country boundaries.
* Departures are limited to ±84° latitude. The global mode is experimental. Extreme mountains, polar regions, small islands, ocean tiles and service outages may have missing imagery or terrain. The existing 6,100 m high fallback cannot clear every summit. Unknown terrain can hold the flight. Retry, use cached tiles or relocate. English and local place labels can differ. The GeoNames extract is selective.
* **Remember tiles** uses the same combined 96 MiB / 1,600-entry / seven-day local cache, with separate keys by provider and URL. Saving a mixed cache writes a .e19 pack. France-only legacy records can still use .e18. Import only trusted files. Caches and exports reveal visited locations. **Cached only** stops live streaming. It cannot supply any missing tiles. The original Thoré offline flight remains available without the network.

## Rebuild and verify

Start with ThreeJSCustomLibraries at 521577d19c305521039add41cd53551921b412f2 and the E19 change set. Use Node 24, `npm ci`, `npm run dev` and `/bench/demo-earth/`. Run `npm test`, then `npm run build` before `npm run build:earth`. The latter produces `dist/Earth-to-Space-E19.html` with the small offline survey. The optional extended offline survey still uses the [E18 input](Earth-to-Space-E18.md) with `npm run build:earth -- --flight ../terrain`. Generated files under dist stay out of Git.

To regenerate the included local indexes, place the following inputs in a temporary directory, install Shapely and run `python scripts/earth/world_index.py DIRECTORY`. Data releases can change results.

* [countries.json](https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_10m_admin_0_countries.geojson)
* [cerbere.json](https://geo.api.gouv.fr/communes?nom=Cerb%C3%A8re&fields=nom,code,contour&format=geojson&geometry=contour)
* [cities.zip](https://download.geonames.org/export/dump/cities15000.zip) and [ES.zip](https://download.geonames.org/export/dump/ES.zip)

The route regression uses a constant elevation surface to exercise guidance, geographic rebasing and arrival. Separate Chromium checks exercised the standalone Cerbère crossing with live terrain and images, switching engine in Spain, plus a Kyoto departure at the normal development entry. These checks do not measure Galaxy Tab A9 performance or verify every tile. On the tablet, open the status pill after warm-up, then **Connection, saved tiles & tablet tests** to time a 1-minute or 20-minute run on each renderer.
