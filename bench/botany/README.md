# Meadow P03

This study now opens in [Scatter Studio](../scatter/README.md). The measurements below describe the original study.

Open [Botanical study](./index.html) on the bench. This standalone viewer uses the kit's existing
ground kinds, random stream, light slots and WeedsJS leaf optics. The detailed models load only here.
Run `node --test tests/vegetation/botany.test.js` from the repository root to check the generators.

## Geometry

Use the species buttons, choose Original, Field or Close-up and select a view. Drag to turn the model. Pinch or use the wheel to zoom. The seed number advances all generators deterministically. Try clover seed 047. Dandelion includes a seed head with Blow seeds and Restore. PBR detail switches the extra effects on or off while preserving the viewpoint. Original uses standard shading without the fine tissue attributes.

The model factory in catalogue.js calls the actual GROUND_KINDS for Original. The two higher levels preserve the ground-kind position, color and sway contract in metres. Additional surface coordinates carry local width, length and tissue class. Grid adjacency allows the specimen viewer to reuse vertices across faces without welding separate petals. The clock keeps unindexed ranges for animating each tuft. The viewer uses one mesh with a shared standard material, the kit light slot and leaf optics. The shadow map has its own render pass, updated when lighting or geometry changes. No plant images or external models are needed. The species names describe artistic references.

| Seed 041 | Original triangles | Field | Close-up |
| --- | ---: | ---: | ---: |
| Daisy | 22 | 614 | 8662 |
| White clover | 35 | 460 | 13388 |
| Wood fern | 12 | 1178 | 32702 |
| Seed stalk | 3 | 348 | 7924 |
| Leaf litter | 8 | 184 | 4864 |
| Dandelion bloom | 25 | 274 | 4002 |
| Dandelion seed head | — | 1188 | 10326 |

Field is a lower-detail study for selected nearby plants. Its cost still exceeds today's mass scatter. Keep Original at distance and test a small visible budget for upgrades before production integration. The live scatter shader currently consumes position, color and sway and would need to forward tissue coordinates for the extra material effects. Test on hardware before assigning a performance budget.
