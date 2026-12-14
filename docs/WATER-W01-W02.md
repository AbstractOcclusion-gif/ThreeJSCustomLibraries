# W01–W02 — water audit and architecture choice (2026-12-14)

Branch `feature/water-conservation`, from `feature/worldkit-creator` @ `3b254f5adc4afc65b96f835be81fac47d128ed80`.
Wormer `experiment/worldkit-integration` @ `c02e1d3757bbd5c05f3110690866814cd058b2e4`; its pin (`tools/character-lab/worldkit-pin.mjs`) is `3b254f5`, the kit head above.
This batch adds this record and `tests/worldkit/water-baseline.test.js`. No source module is changed.

## What was read

In full: `src/water-section/*`, `src/worldkit/{document,runtime,environment,ice-policy,surface-contacts}.js`, `src/water/ocean/buoyancy.js`, `bench/water-section/{critter,probes}.js`, `src/worldkit/three/{section-view,flood-view,fall,presentation}.js`, `docs/WORLDKIT-WK01.md`, both `AGENTS.md`.
Headers and exports only: the rest of `src/water` (pond, channel, flow bake, freeze, ice, ocean), Wormer `world/{aquatic-model,aquatic-anatomy,worldkit-aquatic,worldkit-media,worldkit-water-contact}.mjs`, Wormer research records W01, WK10, NEXT, CAPABILITIES.
Not read: `src/terrain` (the 3D field), `src/weather` precipitation, `bench/world-creator` editor, Wormer controller and session internals. They matter for displacement, the water cycle and the Creator views, not for the conservation and topology choice below.

## Authoritative modules and their consumers

| Concern | Owner | Consumers |
|---|---|---|
| Water volumes, links, ledger | `src/water-section/index.js` (`createWaterSection`) | `worldkit/runtime.js`, `bench/water-section` |
| Terrain | `src/water-section/soil.js` (`createSoil`, `createBedProfile`) | runtime, `worldkit/surface-contacts.js`, `worldkit/three/ground.js` |
| Water through dug ground | `src/water-section/flood.js`, `cavity-capacity.js` | runtime, `worldkit/three/flood-view.js` |
| Authored world | `src/worldkit/document.js` (schema 1) | runtime, World Creator, Wormer |
| Queries | `runtime.sample`, `surfaceAt`, `queryEnvironment` | Wormer (`sample`, `surfaceAt`, `queryEnvironment`, `dig`, `step`, `water.{volume,ledger,balance}`, `bed.bedAt`), bench probes |
| Drawing | `src/worldkit/three/presentation.js` → `section-view`, `flood-view`, `fall` | World Creator, Wormer |
| Buoyancy | `src/water/ocean/buoyancy.js` (kit), `world/aquatic-model.mjs` (Wormer) | bench critter; Wormer aquatic locomotion |

Wormer touches the water only through the runtime calls listed above, so a solver that keeps them can stay opt-in.

## How it works today

- **Units.** A section is the play plane (x along, y up) with a `thickness` across it; areas times thickness are m³. WorldKit's default thickness is 3 m, cell 0.1 m.
- **Basin.** One level over a bed profile of 64 samples across an authored span. `volume` is the state; the level is found from it by bisection. The span's ends are walls.
- **Links.** Spill: broad-crest weir, with the falling water held in a delay line (`inFlight`) until it lands. Pipe: Torricelli through a bore, capped by the volume that evens two levels. Reach: one depth along a slope, Chezy speed. Sea: fixed level, counts what it takes and gives.
- **Boundaries.** Source and sink with `rate`, `open`, `total`, `actualRate`. A sink takes no more than the basin holds. A source has no finite supply.
- **Dug ground.** From each basin, the dug cells under its level are flood-filled. Meeting another basin's water makes the two communicating vessels (Torricelli through a fixed `bore`, 0.15 m²). Opening into the air over a basin within `reach` makes a pour. Tunnels carry no volume, except a dead-end cavity owned by one basin when `storeCavities` is on (WorldKit turns it on).
- **Ledger.** `balance = stored − initial − poured + drained`, seas counted as outside.
- **Terrain.** A node grid of approximate signed distance (m, positive inside the ground). Dig is a min with a disc, fill a max; the outline is the zero contour. It carries a `version`, no dirty region.
- **Pressure.** Not stored. Head differences drive pipes and joined basins; there is no trapped air.
- **Bodies.** The kit `Buoyancy` lifts by a ratio of weight times the submerged share of a probe lattice. Wormer's `aquatic-model` uses ρ g V on disjoint anatomy volumes. Neither changes a water level.
- **Ice, weather.** A frozen basin is a slab and collision bodies over unchanged water. Rain, snowmelt, absorption and evaporation do not reach the ledger.
- **Other inland water in the kit** (`src/water` pond, channel, flow bake): surfaces, ripples and a baked flow field for looks. No volume is accounted there.

## Baseline, measured on the real modules

Fixtures: `tests/worldkit/water-baseline.test.js` (documents, step and step count are in the file).

| Fixture | Result |
|---|---|
| Default world, 60 s at 30 / 60 / 120 Hz | stored 21.167426 m³ at each rate; largest residual 7.8e-13 / 1.3e-12 / 1.4e-12 m³ |
| Pond dug through to an authored empty basin | pond ends on the passage floor (0.600 m), pool at 0.0866 m at each rate; settles in about 46 s; pond level after 5 s agrees to 2.4e-4 m between 60 and 120 Hz |
| Pond dug through to a hollow with no basin | 0 m³ moves; 7.68 m³ is drawn in the passage and is in no ledger entry |
| Spring into a pond with 2 m banks | level reaches 4.05 m; nothing overflows |
| Wall filled across a pond | both sides keep one level and rise together |

Cost on the build server (not a phone): 0.035 ms for a steady step, 1.8 ms for a step that follows a dig, on 240 × 90 cells. The dig cost is the whole-grid reflood: skyline, cell kinds and cavity assignment are all redone.

## Gaps against the W requirements

1. Water exists only in authored spans: no pool forms where water arrives, so a dug channel to dry ground carries nothing (W04, W06).
2. Flooded passages are drawn but not stored; what is seen is more than what is counted (conservation of what the player sees).
3. Basin ends are walls: no overflow over the land (W04).
4. Basins never merge or split; a divided basin keeps one level (W04).
5. Two capacity measures: 64 bed samples per basin, cell centres for cavities. Neither follows the smooth contour (W03).
6. Pours through dug ground land in the same step; only authored spills have a fall time (W06, W07).
7. The opening of a dug passage is a fixed bore, whatever was dug (W06, W07).
8. No displacement by bodies (W08). No finite emitter, no pump (W05). No water-cycle compartments (W10).
9. No dirty region: every dig costs a whole-grid pass (W03).

## W02 — architectures compared

| | Volume conservation | Dynamic terrain, caves | Communicating vessels | Streams, falls | Cost on Android | Keeps the renderer |
|---|---|---|---|---|---|---|
| 1. Basin and hydraulic network (today) | exact | caves only as conduits | yes, by head | authored only | negligible | yes |
| 2. Finite-volume shallow water | exact in flux form | no caves: one depth per column | no | yes | low | partly |
| 3. Heightfield water | exact if in flux form | as 2 | no | weak | low | partly |
| 4. Cell or staggered grid in the section | exact in flux form | yes | needs a pressure solve or a compression trick | yes, blocky | moderate | no: levels become per cell |
| 5. SPH, position-based | mass yes, level noisy | yes | slow to settle | yes | high | no |
| 6. Reservoirs + channels + hydraulic links | exact | yes | yes | yes | low | yes |

**Choice: 6, built by extending 1.** The network is already exact and cheap, and the renderer is built on one level per body of water. What it lacks is where its reservoirs come from, and a place to hold water on the move:

- **Pools from the terrain.** Derive the bodies of standing water from the soil's open space with the minimax flood `cavity-capacity.js` already uses: each hollow gets its capacity against level, its spill height and what it spills into. Pools then appear where water arrives, overflow at their real rim, merge when their levels meet and split when a wall divides them. Authored basins become starting fills; schema 1 documents load unchanged.
- **Runs for water on the move.** A slope holds no pool, so water crossing one is held in a run: the existing reach cut into cells along the floor, upwind flux, a wet front, and the spill's fall delay where the floor drops away. Its volume is a ledger entry.
- **Submerged passages** keep today's head-driven exchange, with the opening taken from the narrowest dug section. Two pools joined at different levels stay two until they are level, so nothing teleports.
- **Pressure** at a point is ρ g (pool level − y); trapped air stays a separate study.

Known cost: `section-view` builds its ribbons once for a fixed list of basins, so derived pools need it to rebuild when the topology changes.

## Sequence

Each batch is opt-in beside the legacy path and tested before the next.

1. This record and the baseline fixtures.
2. One capacity source from the soil field, storage in flooded passages, a dirty region for digs (gaps 2, 5, 9).
3. Derived pools: appear, overflow, merge, split (gaps 1, 3, 4).
4. Runs: stream, fall time, measured openings (gaps 6, 7).
5. Displacement and buoyancy on the existing kit and Wormer tools (gap 8).
6. Boundaries (finite supply, pump), water-cycle compartments, Creator views, the W12 laboratory.

## Acceptance targets

- Closed section: residual at most 1e-9 m³ over 10 min at 30, 60 and 120 Hz.
- Open section: stored = initial + inflows − outflows to the same bound, every compartment counted.
- Drawn water and ledger water agree to within one cell row over the wet width.
- A topology change (dig, fill, merge, split) leaves the total volume unchanged to 1e-9 m³.
- Levels at a given time agree within 1 % between 60 and 120 Hz.
- Legacy documents and the fixtures above give the same numbers with the new solver off.
- Simulation cost on the target phone: to be set after a first device measurement; none exists yet.

## Validation gaps

No browser or device run in this batch. Timings are from the build server. The 3D terrain field, the weather module, the Creator editor and Wormer's controller were not audited (see "What was read").

## Batch 2 — passage storage (2026-12-14)

Opt-in, beside the legacy path: `setSoil(soil, {storePassages: true})` in the water section, `createWorldRuntime(document, {storePassages: true})` in WorldKit (a host policy, never written to the document), and the "Water solver" selector in World Creator. Off by default everywhere.

- **What it does.** Every dug cell a basin's water can reach is part of a basin's capacity, from the level that first reaches it: dead ends, tunnels open to the air and tunnels between basins alike. It reuses the bucketed minimax flood of `cavity-capacity.js`, run from each basin's own mouths. A cell several basins reach belongs to one of them at a time, the one that fills it most; when it passes to another, the water in it passes with it, so the cell is counted once and no level moves (`createPassageCapacity`).
- **Edit journal.** `soil.changedSince(version)` gives the columns the last edits touched. The flood keeps its cell kinds and reads only those columns again. This part is on in the legacy path too.
- **Not done here.** The basin's own water is still measured on its 64 bed samples, the passages on whole cells: one cut-cell measure for both belongs with the derived pools of batch 3, where the bed profile goes away.

Measured (scratch runs on the real modules, and `tests/water-section` + `tests/worldkit/water-baseline`):

| Check | Result |
|---|---|
| Legacy path, 3600 steps with 600 digs and 80 fills, against `3b254f5` | every level, volume and flood version bit-identical |
| Dry-hollow fixture, passages on | 5.59 m³ stored for 5.76 m³ drawn; the pond drops from 1.50 to 1.18 m; residual 0 |
| Pond to empty basin, passages on | same end levels as legacy (0.600 / 0.0866 m); pond after 5 s agrees to 4e-4 m between 30 and 120 Hz |
| 600 random digs in the default world, passages on | residual 5.4e-12 m³; drawn cells and stored cells are the same set |
| Level continuity between digs | at most 0.09 m/s, the same at 30, 60 and 120 Hz |
| Step that follows a dig, build server | 0.36 ms with passages, 1.08 ms legacy (1.13 ms before this batch) |
| Offline World Creator in headless Chrome | existing browser gate passes; a tunnel dug between the two ponds shows Cavities 0 in the original mode, 7.1 m³ with passages, ledger error 0.000 mL in both |

Limits that remain:

- A tunnel is filled the moment it is dug: its water leaves the basin in one step. Transit time comes with the runs of batch 4.
- A pocket behind a sill fills while the level crosses the one row of the sill, and is drawn full from the middle of that row. In a heavily dug world this put drawn and stored water up to 5.5 m³ apart for a moment; the "one cell row" target is met only outside that case.
- Water still stops at a mouth that opens over ground with no authored basin (gap 1), and basins still do not overflow, merge or split (gaps 3, 4).
- Phone cost is not measured.

## Batch 3a — pools from the terrain (2026-12-14)

Opt-in, with passage storage: `createWorldRuntime(document, {derivePools: true})`, and "Pools from the terrain" in World Creator's "Water solver". A host policy, never written to the document.

- **What it does.** The bed between the seas is cut at its crests into hollows (`findHollows`; a crest lower than 0.1 m above the hollows it parts is unevenness, not a rim). Every hollow is a basin, empty or filled to the level of the authored basin that wets it, and keeps the authored id. Each pair of neighbours gets a spill either way over the pass between them (`findPass`), and the passes follow the bed as it is dug (`spill.moveTo`). All of it is the section's own basins and spills (`src/worldkit/pools.js`).
- **What follows from it.** Water dug or spilled toward dry ground gathers in the hollow under it (gap 1). A basin leaves over its real rim by the weir law (gap 3). Two hollows standing above their pass are evened by the spill between them, and part again when the level falls under it.
- **Not done here (3b).** The hollows are found once, when the runtime is made. A wall filled across a pond, or a pit dug into a slope, does not yet become a pool of its own (gap 4): that needs basins that change span and a water view that is rebuilt when the set of pools changes.

Measured:

| Check | Result |
|---|---|
| Default world, legacy against derived, 60 s | start 19.6674 and 19.6672 m³; pond and pool levels within 1e-3 m afterwards; residual 1.4e-12 m³ |
| Pond dug through to a dry hollow | pond ends on the passage floor (0.600 m), the hollow holds 16.39 m³ at 0.085 m; residual 1.4e-13 |
| Spring of 0.2 m³/s into a pond with 2 m banks | overflows; the level stays under 2.15 m; the next hollow fills |
| Channel dug through the rim | the pass drops from 2.0 to 1.12 m and the pond follows it down to 1.13 m |
| 600 random digs, derived | residual 3.1e-12 m³, no non-finite level |
| Legacy path against `3b254f5` | still bit-identical |
| Cost, build server | 0.10 ms a steady step (four hollows, eight rim spills), 0.73 ms a step after a dig |
| Offline World Creator, headless Chrome | a channel dug across the ridge lowers the pond and raises the pool in derived mode, not in the original; no console error |

Limits:

- Water crossing a pass is thrown from it as a fall sheet and lands after its fall time; it is not yet a stream on the ground (batch 4).
- A dug-out rim releases the pond at the weir rate of its whole head: a dam break.
- With more than three bodies of water the Creator draws them through one shared light projection (`SECTION_OPTICS.maxSeparate`), so derived worlds use the shared look.
- Frozen basins, Explore buoyancy and Wormer were not tried in derived mode.
