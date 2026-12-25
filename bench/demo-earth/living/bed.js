import {liveBed} from '../coast/shelf.js';
import {GRID, SIDE, RAD} from '../france/grid.js';
import {freshMetres} from '../coast/atlas.js';
import {PAGE} from '../horizon/format.js';
const MAX_CHANNEL_DEPTH = 4, BANK_SLOPE = .41, OPEN_SEA_DEPTH = 2;
const COAST_LEVELS = [16, 14];

function mappedDepth(stream, lat, lon) {
  const [page, u, v] = stream.point(lat, lon, 14);
  const image = page?.view?.ways?.image;
  if (!image) return 0;
  // Match bankWater's slope. The level already includes the river profile.
  return Math.min(MAX_CHANNEL_DEPTH, Math.max(0, freshMetres(image, u, v)) * BANK_SLOPE);
}

// Ground is the visible surface. Only the bed used by the collision patch
// is lowered. A lake or the Thoré can be hundreds of metres above sea level.
export function channelDepth(stream, core, basis, x, z) {
  if (stream) {
    const n = basis.normal(x, z);
    return mappedDepth(stream, Math.asin(n.z) / RAD, Math.atan2(n.y, n.x) / RAD);
  }
  const page = core.at(x, z);
  if (!page?.mask) return 0;
  const i = Math.floor((x / PAGE - page.x) * 256) + 12,
    j = Math.floor((z / PAGE - page.z) * 256) + 12;
  const wet = page.mask[4 * (280 * j + i)];
  return wet >= 128 ? wet / 150 : 0;
}

export function bedAt(ground, stream, core, basis) {
  return (x, z) => {
    const h = ground(x, z);
    if (!stream) return h <= 0 ? Math.min(h, -OPEN_SEA_DEPTH) : h - channelDepth(null, core, basis, x, z);
    const n = basis.normal(x, z);
    const lat = Math.asin(n.z) / RAD, lon = Math.atan2(n.y, n.x) / RAD;
    const depth = mappedDepth(stream, lat, lon);
    if (depth > 0) return Math.max(0, h) - depth;
    for (const zoom of COAST_LEVELS) {
      const [p, u, v] = stream.point(lat, lon, zoom);
      if (!p?.view?.group?.visible || p.view.uniforms?.morph?.value < 1) continue;
      // Real views have an upload slot. Headless samplers can provide
      // the decoded shelf directly without a GPU or a publication delay.
      const shelf = p.view.shelf ?? (!p.view.uniforms ? p.shelf : null);
      if (shelf) {
        const bed = liveBed(shelf, u, v);
        return bed > 0 ? -bed : Math.max(0, h);
      }
      const cell = Math.round(v * GRID) * SIDE + Math.round(u * GRID);
      if (p.ocean && !p.ocean[cell]) return Math.max(0, h);
      if (h > 0) return h;
    }
    return h > 0 ? h : Math.min(h, -OPEN_SEA_DEPTH);
  };
}
