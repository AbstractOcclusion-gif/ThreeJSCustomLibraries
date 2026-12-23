import {DataTexture, LinearFilter, LinearMipmapLinearFilter} from 'three';
import {waySize, wayBorder, wayAtlasSize} from './ways.js';
import {id} from './grid.js';
import {overlayKey} from './overlays.js';

const half = waySize / 2;
const inner = [5, 6, 9, 10];

// One quarter of an IGN or OpenFreeMap tile, clipped to this atlas and
// its four-texel border. The same source bytes meet at every mip level.
function region(x, y, i) {
  const dx = (i & 3) - 1, dy = (i >> 2) - 1;
  const left = wayBorder + dx * half, top = wayBorder + dy * half;
  return {
    key: id(15, x * 2 + dx, y * 2 + dy),
    world: overlayKey(x + (dx >> 1), y + (dy >> 1)),
    x: Math.max(0, left), y: Math.max(0, top),
    w: dx < 0 || dx > 1 ? wayBorder : half,
    h: dy < 0 || dy > 1 ? wayBorder : half,
    sx: Math.max(0, -left), sy: Math.max(0, -top),
    quadrant: (dx & 1) + 2 * (dy & 1),
    owner: 5 + Math.min(1, Math.max(0, dx)) + 4 * Math.min(1, Math.max(0, dy)),
  };
}

function copyRegion(data, r, bytes) {
  const world = bytes.length === waySize * waySize * 4;
  const stride = world ? waySize : half;
  const x = r.sx + (world ? half * (r.quadrant & 1) : 0);
  const y = r.sy + (world ? half * (r.quadrant >> 1) : 0);
  for (let j = 0; j < r.h; j++) {
    const start = 4 * ((y + j) * stride + x);
    data.set(bytes.subarray(start, start + r.w * 4), 4 * ((r.y + j) * wayAtlasSize + r.x));
  }
}

// Never schedule a separate upload for the border. On a neighbour
// change the owning texture refreshes within the usual one-upload limit.
export function updateWays(pages, parent, canUpload) {
  const {x, y, view} = parent;
  const regions = (view.regions ??= Array.from({length: 16}, (_, i) => region(x, y, i)));
  const next = (view.incomingWays ??= Array(16));
  const current = (view.residentWays ??= Array(16));
  let any = false, changed = false;
  for (const i of inner) {
    const r = regions[i];
    next[i] = pages.get(r.key)?.map?.ways ?? pages.get(r.world)?.map?.ways;
    if (next[i]) any = true;
  }
  if (!any && !view.ways) return false;
  for (let i = 0; i < regions.length; i++) {
    const r = regions[i];
    if (r.owner !== i)
      next[i] = next[r.owner] ? pages.get(r.key)?.map?.ways ?? pages.get(r.world)?.map?.ways : undefined;
    if (next[i] !== current[i]) changed = true;
  }
  if (!changed || (any && !canUpload)) return false;
  const tiles = (view.quarters ??= Array(4));
  for (let i = 0; i < 4; i++) tiles[i] = next[inner[i]];
  if (!any) {
    view.ways.dispose();
    view.ways = null;
    current.fill(undefined);
    return false;
  }
  if (!view.ways) {
    const tex = (view.ways = new DataTexture(new Uint8Array(wayAtlasSize ** 2 * 4), wayAtlasSize, wayAtlasSize));
    tex.magFilter = LinearFilter;
    tex.minFilter = LinearMipmapLinearFilter;
    tex.generateMipmaps = true;
  }
  const data = view.ways.image.data;
  data.fill(255);
  for (let i = 0; i < regions.length; i++) {
    current[i] = next[i];
    if (next[i]) copyRegion(data, regions[i], next[i]);
  }
  view.ways.needsUpdate = true;
  return true;
}

// A z16 child lies entirely within one of the four uploaded z15
// quarters. An absent quarter has zero coverage, even along its edges.
export function residentWays(view, z, x, y) {
  if (z === 16 && !view?.quarters?.[((x & 2) >> 1) + (y & 2)]) return null;
  return view?.ways;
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
  // Cache the 4x4 neighbourhood of the four map quarters. A world
  // overlay fills all four, IGN quarters can arrive independently.
  const keys = (view.adjacentWays ??= Array.from({length: 16}, (_, k) => {
    const dx = (k & 3) - 1, dy = (k >> 2) - 1;
    return id(14, x + (dx >> 1), y + (dy >> 1));
  }));
  const edges = (view.wayEdges ??= new Float32Array(16));
  const corners = (view.wayCorners ??= new Float32Array(16));
  const halo = (view.wayHalo ??= new Float32Array(16));
  for (let k = 0; k < halo.length; k++) {
    const dx = (k & 3) - 1, dy = (k >> 2) - 1;
    const other = (dx >> 1) || (dy >> 1) ? pages.get(keys[k])?.view : view;
    halo[k] = other?.wayFade?.[(dx & 1) + 2 * (dy & 1)] || 0;
  }
  for (let i = 0; i < 4; i++) {
    const center = 5 + (i & 1) + 4 * (i >> 1);
    for (let j = 0; j < 4; j++) {
      const row = i * 4 + j, h = (j & 1) ? 1 : -1;
      edges[row] = Math.min(view.wayFade[i], halo[center + (j < 2 ? h : 4 * h)]);
      corners[row] = halo[center + h + (j < 2 ? -4 : 4)];
    }
  }
}
