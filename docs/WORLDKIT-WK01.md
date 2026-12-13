# WK01 — World Creator v0.1
Branch: feature/worldkit-creator (based on feature/water-section).
Run npm ci, then npm run dev -- --host 0.0.0.0, open /bench/world-creator/.
No Actions needed. The bench is not deployed by this branch.
Run npm run test:water-section and npm run test:worldkit.
## Contract
Authoring JSON, terrain scalar field, water simulation, asset registry and Three rendering are separate.
Reuse createSoil/createBedProfile, createWaterSection, createSectionGround/createSectionView, createFloodView, createFall, createRocks, fixed-step and the existing stage/water panels. Authoring changes rebuild runtime; simulation never alters the document. Export/import persists authored state only.
## First interaction
Select Dig brush, tap soil in edit mode, simulate and observe finite basin level and cavity ledger. Change spring and drain rates in the hierarchy. Place a rock or new non-overlapping water body, connect source/sink/pipe/spill. Pan, zoom, undo/redo and export a JSON file.
## Limits
Cavity storage is opt-in in the water tool and enabled in WorldKit. Single-basin enclosed connected cavities only, sampled cells with reversible filling thresholds. Multi-basin tunnels and exterior outlets remain zero-storage conduits; trapped water and air pressure are not modeled. No generic arbitrary terrain contour editor, terrain chunk streaming, collision controller, imported models or Wormer creature yet. Appearance panel is session-only. Asset library supports factories, with procedural rocks first. Editor preview shows actual Three geometry and water, not final game visuals. No browser validation was performed in this connector-only session.

## WK02: sculpting, library and traversal
Ordered additive/subtractive stamps are optional in schema 1; legacy digs still load. The same soil field and contour mesh now support floating islands and overhangs. Asset-specific fields are declared by registry entries. Library includes existing rocks and leaved trees/bushes, plus a decorative wooden bridge (no collision yet). Explore uses the existing Cannon water-section critter, probe and touch input with world-specific bounds and following camera. It is a stand-in, not the Wormer Creature Creator. Cave buoyancy uses environment query where a surface view is absent; the existing surface probes still approximate cavities under a basin. The controller does not yet support creature anatomy, jumping, climbing, or bridge collision. Browser validation remains outstanding.

WK02c: the bridge now exposes a static box collider via the asset adapter (not a deformable or breakable bridge). The existing section critter accepts optional host platforms and jump speed; the original water bench uses unchanged defaults. Explore uses Space or the existing touch-control button, with jump gated by upward contact normals. Other scenery remains decorative. This is diagnostic traversal, not the canonical Wormer controller.

## WK03 — Scene composition
Optional version-1 appearance data controls theme, density, depth, foreground and terrain textures. Reuses three-kit CC0 terrain textures, instanced grass and LeavedTrees with shared atlas; real-depth background silhouettes, fog and sparse foreground. Decoration is nonphysical; grass is generated at rebuild and does not follow live digging yet. Section bench retains its defaults. The look presets are aesthetic only, not snow/mud physical simulation. No browser build performed here.

## WK04 — Portable library
Added procedural mushroom clusters and curved roots, plus optional embedded static GLB models with size budgets and no external dependencies. Import GLB adds it to the current world library; place it using Library asset, then export the world JSON to keep model bytes. Undo/redo retains imported resources in a bounded session cache. Imported meshes, mushrooms and roots are decorative only. Animated/skinned and decoder-dependent compressed GLBs are rejected. No browser validation or production deployment performed.

WK04b: repeated asset placement retains chosen generator settings, duplicate creates a separate authored object, and the placement depth selector supports foreground/play/background. For physical bridges select Gameplay depth. Dragging a sculpt brush records a single undoable stroke (up to 500 stamps; no live preview during drag). Imported IDs use getRandomValues rather than randomUUID for LAN-served mobile browsers.
## WK-C02 — shared renderer ownership
Moved section ground, water view, flood/fall visuals, asset factories, imported-model library and composition to src/worldkit/three. Existing bench entry points re-export or supply layout/texture resolver; no copied implementations. Pond defaults are in src/water/pond-settings.js. Shared renderer uses injected texture URLs instead of Vite glob; package entry remains separate from pure runtime. Water ribbon subdivisions now fit non-grid-aligned authored spans and ripple mask invalidation includes internal dry gaps. No WebGL validation yet.

WK-C02c: createWorldPresentation owns the shared scene assembly, update, terrain refresh, water prepass and idempotent disposal. Editor and Wormer keep their distinct controls and physics. Water medium sampling rejects stale wet cells above current water level. No new physics policies.

## WK-C04 — offline startup correction
The downloaded combined HTML failed before startLab with `Failed to construct 'URL': Invalid URL`: the water barrel pulled glass.js and its import.meta.url asset expressions into the IIFE. Section rendering and falls now import their specific water modules. No physics or water optics changes. Wormer must likewise import proceduralSky from sky-binding.js. Add actual browser startup validation to the offline build; syntax and numerical tests alone cannot detect this failure.

## WK07a — standalone World Creator build entry (2026-12-13)
The Wormer device-tested locomotion checkpoint is Unity-unveil 058661e11cd8d6fed4ae8e021c62a5f6b9f9386c (WK06-E3, body beam weight and bending stiffness). Preserve that code and its pin c0d9f2f while advancing the kit on feature/worldkit-creator. The editor remains the existing bench/world-creator/main.js and shared createWorldPresentation. New command: npm ci; npm run build:world-creator. The intended output is dist/world-creator-offline/World-Creator.html, with styles, scripts and Vite-resolved assets inline. No server, other bench, or deployment required. The cross-bench UI launcher is intentionally omitted only from this standalone output; normal Vite editor and lil-gui panels remain unchanged. Assembly rejects extra chunks and external output assets. Added assembly regression tests. Actual Vite compilation and file:// WebGL/edit/simulate/Explore/import/export checks are still required; no Actions in this batch. Do not repin Wormer until the editor build and shared kit regression gate pass.
