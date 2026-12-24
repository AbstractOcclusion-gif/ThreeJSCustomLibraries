# E54.3 · Satellite Grove

## Integration

The source on `experiment/earth-to-space-e54-vegetation` starts at E53.1 (`910ba97`). It reconstructs the tested E54.3 offline build from the saved HTML and the E54 recovery kits. The Earth integration branch was at E52 (`41c9e41`). The merge includes the [E53 calendar and seasonal weather](Earth-to-Space-E53.md). For a forest-only rollback, revert the E54.3 source commit. Reverting the entire merge with parent 1 also removes the E53 work.

## Flight settings

In Settings → Forest Lab, EZ Global starts with leafy trees, 70% density and 70% satellite colour. These are independent controls. Select 100% density to retain every eligible tree. Jet streaming still starts on Auto detail. The SM-X115 pilot reported about 30 FPS in dense forest with Keep detail and 100% density. This is a flight observation. We have no matched tablet frame time or peak memory trace for the rebuilt source.

- Classic restores the faceted geometry. Bare branches is a manual broadleaf preview. Pines stay green. The cards use one of 49 baked views per model. The closest passes can reveal angle changes and flat silhouettes.
- The same material and depth silhouette apply to the two survey paths and streamed tree records. Coverage depends on the loaded map layer. Photographs alone do not generate trees. Colour sampling uses the resident parent photograph at a nominal 10 m footprint. Missing imagery leaves the species palette in place. The shader reduces the influence of water, roofs, gaps and glare before seasonal colour and snow.
- The shared selector groups records into 96 m cells. It preserves draw order and performs individual tests at boundaries. The same coordinate hash selects subsets at every density, leaving the input records intact.
- Compare colour FPS repeats original, tinted, tinted and original with leafy trees. Compare forest types runs Classic, Leafy, Bare and then the reverse order. Starting ends a flight, freezes the comparison clock and moves to Thoré. Each pass warms up for 16 frames and measures 144 poses on pinned pages at uncapped Eco quality. Check that the counts match before comparing performance. Stopping restores the previous quality, cap and forest choices.

## Rebuilding

Run `npm ci`, `npm run test:earth` and `npm run build:earth` from the repository root. The optional private build uses `node scripts/build-earth.mjs --living` with local aircraft. Keep private media, personal flight traces and generated HTML outside Git.

The checked-in PNG and alpha bounds support offline builds. For a new atlas, copy the three files under `scripts/earth/forest` to an empty working directory. Check out [Daniel Greenheck’s EZ Tree](https://github.com/dgreenheck/ez-tree/tree/dcf309bd86bd521083d9c70f01f2de45fdc7c457) as `ezt` there. See the [MIT license](../bench/demo-earth/forest/EZ-Tree-LICENSE.txt). Install Three.js 0.180.0, esbuild 0.25.12 and Python Playwright with Chromium in that workspace.

```sh
node_modules/.bin/esbuild bake.js --bundle --outfile=bake.out.js
python3 bake.py
node bounds.mjs
```

Review the resulting Oak Large, Ash Large, Pine Large and leafless Oak Large views. Copy `atlas.png` as `canopy.png` and the matching `bounds.json` into `bench/demo-earth/forest`. Browser rasterization can vary by device.

## Verification

The rebuilt private edition retains the exact canopy image, all 65 previously embedded media assets and all 49 Horizon blocks. The atlas now lives in the shared media table. The HTML packaging differs from the original tablet file.

The offline world check covers Cube and NASA layer switches, cache-only flight and draw counters. The browser fixture checks the colour shader and alpha-tested depth, density changes, frustum cuts, return and disposal with synthetic pages positioned in France, Australia and Canada. These fixtures exercise missing imagery and page transforms. Live provider coverage and sustained performance on another tablet remain unverified. Regression tests in `tests/demo-earth/e54-forest.test.js` cover ordered selection, angle bounds, Classic switching, missing and inherited imagery, and the complete comparison sequences across flight and replay states.

## E55 camera idea

Keep this release as the reference. Try a chase camera that eases farther back with speed while narrowing the field of view enough to hold the aircraft at a consistent screen size. Compare distance alone, distance plus lens change, and a final option with subtle peripheral blur. Keep the aircraft, horizon centre and instruments sharp. Compare the same low pass and high-altitude run with Flyby controls and measure frame time on the tablet before choosing defaults.
