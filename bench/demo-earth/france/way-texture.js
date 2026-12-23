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

// Only fade a boundary while the neighbouring quarter is absent or
// arriving. Read the actual uploaded atlas, never the download queue.
export function stepWays(view, dt) {
  const fade = (view.wayFade ??= new Float32Array(4));
  for (let i = 0; i < 4; i++) {
    fade[i] = view.source || view.quarters?.[i] ? Math.min(1, fade[i] + dt * 2) : 0;
  }
}
export function joinWays(pages, parent) {
  const {x, y, view} = parent;
  const keys = (view.adjacentWays ??= [
    id(14, x - 1, y), id(14, x + 1, y), id(14, x, y - 1), id(14, x, y + 1),
  ]);
  const edges = (view.wayEdges ??= new Float32Array(16));
  for (let i = 0; i < 4; i++) {
    const row = i * 4;
    for (let j = 0; j < 4; j++) {
      const bit = j < 2 ? 1 : 2;
      const outside = !!(i & bit) === !!(j & 1);
      const neighbor = outside ? pages.get(keys[j])?.view : view;
      edges[row + j] = Math.min(view.wayFade[i], neighbor?.wayFade?.[i ^ bit] || 0);
    }
  }
}
