import {shelfDepth} from '../coast/shelf.js';
import {GRID, SIDE, RAD} from '../france/grid.js';
import {waySize} from '../france/ways.js';
import {PAGE} from '../horizon/format.js';
// Ground is the visible surface. Only the bed used by the collision patch
// is lowered. A lake or the Thoré can be hundreds of metres above sea level.
export function channelDepth(stream, core, basis, x, z) {
  if (stream) {
    const n = basis.normal(x, z);
    const [page, u, v] = stream.point(Math.asin(n.z) / RAD, Math.atan2(n.y, n.x) / RAD, 14);
    const image = page?.view?.ways?.image;
    if (!image) return 0;
    const i = Math.floor(u * waySize),
      j = Math.floor(v * waySize);
    const stride = image.width ?? waySize, pad = (stride - waySize) / 2;
    const edge = image.data[4 * ((j + pad) * stride + i + pad) + 1] / 17 - 10;
    return edge < 0 ? Math.min(4, -edge * 0.41 + 0.14) : 0;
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
    if (h <= 0) {
      if (stream) {
        const n = basis.normal(x, z);
        const lat = Math.asin(n.z) / RAD,
          lon = Math.atan2(n.y, n.x) / RAD;
        for (const zoom of [16, 14]) {
          const [p, u, v] = stream.point(lat, lon, zoom);
          if (!p?.view?.group.visible) continue;
          const cell = Math.round(v * GRID) * SIDE + Math.round(u * GRID);
          if (p.view.shelf?.distance[cell] < 0 || (p.ocean && !p.ocean[cell])) return 0;
          if (!p.shelf) continue;
          const depth = shelfDepth(p.shelf.data, SIDE, u * GRID, v * GRID);
          if (depth > 0) return -depth;
        }
      }
      return Math.min(h, -2);
    }
    return h - channelDepth(stream, core, basis, x, z);
  };
}
