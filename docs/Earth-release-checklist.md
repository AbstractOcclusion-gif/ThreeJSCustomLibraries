# Earth to Space release checklist

## Standing rule for E43 and every later Earth change

**Always harmonize worldwide.** Carry these rules verbatim into subsequent Earth study prompts and include them in the release checklist.

1. Implement each feature and fix once in the shared Earth engine. Apply it worldwide wherever the source data supports it. A named location is a regression case. Never gate a fix by a town name, hand-drawn box or special departure. Derive local variation from terrain, climate, time, materials and declared source capabilities.
2. Keep the Cube and NASA renderers, Fly World, local surveys, imported packs, flight practice, guided routes and orbital views on the same rules. Drive all aircraft from the same world state. Preserve the same behavior in source and offline builds when inputs are equivalent. Keep asset availability explicit.
3. Put provider-specific conversions at ingestion. Normalize units, timestamps, altitude references, coordinate systems, masks and confidence. Give matching data the same meaning worldwide. Retain regional detail, real geographic differences and the known limits of each source.
4. Every fix must survive tile borders, four-way corners, parent and child transitions, provider changes, the date line, moving origins, delayed or evicted neighbours and cache-only replay. Preserve the last valid coarser layer during refinement. A missing measurement must never silently become zero rain, clear sky, ocean or bare ground.
5. Keep one set of settings, defaults and quality tiers across entry points. Avoid branch-specific copies. Check the unified branch before work, identify divergent implementations and record the migration path. Keep historical snapshots reproducible. Do not overwrite another branch to achieve parity.
6. Before closing a change, reproduce the original issue, then test another country, a different climate and a location with sparse data. Exercise both renderers and at least one offline flight. Report coverage by feature and source, including unavailable and untested cases. A single showcase flight cannot establish worldwide coverage.
7. Apply this policy to existing features too. Keep buildings, balconies, solar panels, trees, roads, tracks, trails, bridges, rivers, lakes, seabeds, coast carving, swash, clouds, lighting, sound and contact consistent with the shared data. Keep rendering, flight and collision in agreement. Document intentional differences such as baked geometry versus streamed surface paint.

## Before a release

- [ ] Record the unified branch tip, divergence, affected owners and rollback commits. Check the relevant AGENTS.md before changing shared tools.
- [ ] Capture the fault or reference output. Test that exact case, an unrelated country and climate, a sparse location and cache-only replay. Record the provider and whether each case uses measurements or fixtures.
- [ ] Replay the same poses on Cube and NASA. Check roads, water and contact at a diagonal, after eviction, on return, and with a provider change. Sweep the controlled clock while paused and while running.
- [ ] Fly once with monitoring off. Check steering, release, ground contact, shore transfer, retry, audio continuity, return to orbit and stream disposal. Run the separate benchmark with monitoring on.
- [ ] Compare three alternating 60-second runs per version where feasible, fixed quality first. Keep 30 FPS available. Record the SM-X115 result separately from desktop and software rendering. Report frame percentiles, holds, coverage and memory alongside load and upload costs.
- [ ] From the root run both Git whitespace checks, npm run test:earth, node --test tests/demo-flyby/*.test.js, npm test and npm run build:earth. With the authorized local aircraft run node scripts/build-earth.mjs --living. Inspect payloads and revision labels.
- [ ] Open the normal bench and the offline HTML with networking disabled. Import a valid pack. Use scripts/earth/check_world.py with the standalone file for panel and draw-counter checks. Keep private models, personal packs, precise traces and playable HTML outside public Git.
- [ ] State remaining risks and release decision. Verify the remote tip after any authorized push.

## Carry forward into every Earth task

Before closing any change, answer these five questions.

1. Which shared rule changed, and where is its single owner?
2. Which independent location, data source, renderer and offline case verified it?
3. What did a normal flight reveal that the automated benchmark could miss?
4. What changed in frame time, memory, coverage and appearance under matched conditions?
5. Which test prevents the drift from returning, and which commit safely reverses the change?
