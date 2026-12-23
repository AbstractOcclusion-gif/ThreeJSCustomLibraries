import {DataTexture, LinearFilter, LinearMipmapLinearFilter} from 'three';
import {waySize} from './ways.js';
import {id} from './grid.js';
import {overlayKey} from './overlays.js';

// One atlas per z14, borrowed by finer terrain. Rebuild only on an overlay
// arrival/eviction and at most one per frame alongside the image upload budget.
export function updateWays(pages, parent, canUpload) {
  const view = parent.view;
  const {x, y} = parent;
  const keys = (view.roadKeys ??= Array.from({length: 4}, (_, i) => id(15, x * 2 + (i & 1), y * 2 + (i >> 1))));
  const source = pages.get((view.worldKey ??= overlayKey(x, y)))?.map?.ways;
  let changed = view.source !== source,
    any = !!source;
  const tiles = (view.quarters ??= Array(4));
  for (let i = 0; i < 4; i++) {
    const q = pages.get(keys[i])?.map?.ways;
    if (q !== tiles[i]) changed = true;
    if (q) any = true;
  }
  if (!changed || (any && !canUpload)) return false;
  const n = waySize,
    half = n / 2;
  if (any && !view.ways) {
    const tex = (view.ways = new DataTexture(new Uint8Array(n * n * 4), n, n));
    tex.magFilter = LinearFilter;
    tex.minFilter = LinearMipmapLinearFilter;
    tex.generateMipmaps = true;
  }
  view.source = source;
  const data = view.ways?.image.data;
  if (source) data.set(source);
  else if (data) data.fill(255);
  for (let i = 0; i < 4; i++) {
    const q = (tiles[i] = pages.get(keys[i])?.map?.ways);
    if (q)
      for (let j = 0; j < half; j++) {
        data.set(q.subarray(j * half * 4, (j + 1) * half * 4), 4 * ((j + (i >> 1) * half) * n + (i & 1) * half));
      }
  }
  if (!any) {
    view.ways?.dispose();
    view.ways = null;
  } else view.ways.needsUpdate = true;
  return any;
}
