# Scatter library workflow · B02

Open **Scatter Studio → Baker** or visit `/bench/scatter/?family=baker`.
For a single offline file run `node scripts/build-scatter.mjs --baker` and open
`dist/Scatter-Baker-B02.html` in a WebGL 2 browser. No asset server is required.

## Make a reusable specimen

1. Start in Plants, Shrubs or Rocks. Choose a species or mineral, seed and form. Select
   **Bake asset**. The Baker also offers direct access to every catalogue.
2. Use **Field** for scatter and **Fine** to inspect a hero specimen. Bake each required
   level independently. A stone group contributes its mineral and seed. Preserve the
   actual pile poses separately using **Save** in Rocks. A hedge contributes one shrub.
3. Inspect with **Raking**, **Backlight**, **Relief**, **Breeze** or rock **Wetness**.
   **Batch** previews the same asset at different rotations and scales in a single draw.
   The preview caps its square grid at 100 specimens and 160,000 triangles. Very large
   meshes only offer Single. The batch arrangement is a preview and consumes no file space.
4. Use **Save** to keep an editable recipe and **Export asset** to keep the runtime file.
   Use **Load** with either file. A loaded mesh displays **Loaded**. Changing its generator,
   form, seed or mesh quality builds a new template. Light, wind, wetness, orientation,
   preview count and Relief leave the baked maps intact.
5. Keep the two files together under a stable key such as
   `plants/dandelion/41/bloom/field/`. Use a separate key for the seed head, clipped shrubs,
   or another mesh level. Keep the generator revision with the recipe for repeatable builds.

| File | Contents | Use |
| --- | --- | --- |
| Scatter JSON | Family, settings, seed and Studio look | Regenerate and edit in the current Studio |
| .3kit v1 | One triangle mesh, two RGBA8 maps and recipe metadata | Load a finished specimen offline without generators |

The .3kit format belongs to this study. It requires the kit reader. Each file contains one
mesh level. Wind and direct light are evaluated at runtime. The seed head supports sway.
Use the live Plants study for individual seeds in flight.

## Host integration

Import the reader independently of the editor. It uses Three.js, the kit's light slots,
WeedsJS optics and the existing wind and surface helpers. It has no renderer, input loop,
scene, physics world or environment of its own.

```js
import {readAsset} from './bench/scatter/baker/file.js';

export function mountTile(scene, buffer, matrices) {
  const {asset, preset} = readAsset(buffer);
  const batch = asset.createBatch(matrices.length);
  matrices.forEach((matrix, i) => batch.setMatrixAt(i, matrix));
  batch.instanceMatrix.needsUpdate = true;
  batch.computeBoundingSphere();
  asset.configure(true, preset.recipe.wet / 100);
  scene.add(batch);
  return {
    update(environment, seconds) {
      asset.setWind(environment.wind, seconds);
    },
    dispose() {
      asset.dispose();
    }
  };
}
```

Pass an ArrayBuffer from a selected file or the host's own asset cache. Use positive uniform
scales, yaw and translations in metres. The pivot stays in the source coordinate system.
For a flat site, place the base at the host height minus the local bounding box minimum Y
times scale. The host chooses LOD, placements, collisions and visibility. Recompute instance
bounds after moving a batch. For several tiles, cache the decoded asset once per prototype,
call `createBatch` for each tile and update wind once per asset. Remove and dispose an
individual batch when its tile leaves. Call `asset.dispose()` at final eviction. That releases
all remaining batches, materials, geometry and textures. The runtime shares uniforms across
batches of one asset. The depth material follows the same bend when shadows refresh.

For on-demand generation use `bakeTemplate(renderer, recipe)` from `index.js` here with a
validated Baker recipe. The result exposes the same asset API. Use
`await writeAsset(renderer, asset, preset)` from `file.js` to obtain a Blob on explicit export.
Use the renderer that owns the render targets. The header uses a versioned Scatter preset.
The reader checks dimensions, length and numeric attributes before rendering. Keep the raw
.3kit file or its recipe for reloading after context loss.

## Costs and visual tradeoffs

The baker rasterises two maps at once with the host's renderer. The first carries square-root
encoded linear colour and roughness. The second carries local height and transmitted light
colour attenuated by leaf veins, or local mineral gradients and height. Directional lighting,
surface relief, rock wetness and wind remain adjustable. The live shader can retain finer
veins and small-scale grain. The material uses a shared wetness control on the finished stone.

The two maps together use 0.5 MiB at 256², 2 MiB at 512² or 8 MiB at 1024².
The counter excludes the unindexed triangle list, driver allocations and the 4 KiB header.
Triangle islands have padding and no mip chain. Each stored vertex uses 32 bytes for position,
normal and UV. Atlas seams can increase vertex traffic substantially. Keep the live templates
where they perform better. Baking is an authoring and reuse option, with no universal FPS gain.

Terrain starts in **Hybrid**. It caches the soil while continuing to shade plants and stones
live. Previously saved recipes retain their chosen mode. For the Galaxy Tab A9 target use
**Terrain → Scene → Compare**, repeat at the same camera and resolution, and check the p95
against 33.3 ms. Also check the first bake and load separately. The T01 tablet measurements
predate the two-map baker and cannot establish B02 frame times.
