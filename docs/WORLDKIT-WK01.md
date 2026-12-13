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
