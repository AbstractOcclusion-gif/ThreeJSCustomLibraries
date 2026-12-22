# E21 · Ridge visibility and high cruise

Open Earth-to-Space-E21.html or /bench/demo-earth/. Choose Fly World, F-14 Tomcat, From Lacabarède. Start at 540 km/h. The trip requests imagery and terrain over the network. The original Thoré Cessna survey is included for offline comparison.

## Two views to compare

1. Open the in-flight status at upper left. Select **Jump to 16 km**. It moves the jet immediately, levels it and engages automatic steering. Wait for the outer tile count to settle. Try **Swap engine**. Select **Descend to terrain** to follow the route back down. If DEM coverage is missing the descent can hold. The experimental jet ceiling is now 18 km. Cessna limits are unchanged.
2. On the lower slopes try **Broken cumulus** and **Morning mist** under Simulated sky. Use **Terrain-aware clouds** in Settings to switch the scene-depth pass on and off. Look at the top of a ridge while turning. A cloud behind a ridge should disappear. The portions of a cloud in front of it should remain visible. Changing this option does not revert the new air scattering or the mist calculation.

The **Extended terrain · Wi-Fi** switch in Fly World controls two optional 3×3 windows. Data saver disables both. Turn it off first if bandwidth is scarce. Disable Terrain-aware clouds to isolate the cost of the extra geometry pass. With Auto detail, fine imagery and vectors step back in cruise above 6.5 km or at sustained high speed. Keep detail retains the earlier override.

## Scope and limits

- The planet and the streamed meshes use the same camera. A reduced-resolution depth pass reuses the active vertex shaders, morph factors and tile masks. It writes logarithmic ray distance, which bounds the low cumulus and sun-shaft sampling. Reconstruction weights four neighbours against the receiving surface and rejects history on depth changes. The aircraft is still drawn separately.
- The pass runs in Fly World and the inland survey with 3D cumulus on below 32 km. The separate coastal Flyby renderer, dedicated storm cell and upper atmospheric decks keep their existing paths. Very thin objects can fall between samples. Distant crests and rapidly changing weather can still show noise.
- Air scattering uses the existing Earth model on streamed land. Mist and rain use the same local coordinates across the live tile boundaries. The fog in front of a cloud is estimated to cloud base. It is an approximation.
- At Lacabarède, z10 and z8 cover roughly 85 and 340 km across, respectively. They use Mapzen Terrarium heights and EOX imagery. See bench/demo-earth/maps/CREDITS.md. Extent scales with latitude. These are coarse rolling squares, with a different forward reach at each position. The original z12, z14 and z16 grid remains responsible for close ground and flight assistance. Distant elevations never certify clearance.
- The outer layer may add up to 36 raster requests to a cold view. The four concurrent requests, eight starts per second and 96 MiB persistent cache limits remain. Incomplete coverage, imagery seams and temporary changes of colour can occur as tiles arrive. A cached route must contain the relevant data to work offline.

## Verification

Run npm run test:earth, npm run build:earth, and npm run build. Run node scripts/earth/speed.mjs for the extended queue model or add --local for the original footprint. The virtual clock measures queue behaviour only. The 60 s speed test in the status panel measures real frames and holds. Test both switches on the Galaxy Tab A9 using the same speed, route, weather and cache state. Tablet frame rate is unverified.
