import {waySize} from '../france/ways.js';
import {RAD} from '../france/grid.js';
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
    const edge = image.data[4 * (j * waySize + i) + 1] / 17 - 10;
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
    if (h <= 0) return Math.min(h, -2);
    return h - channelDepth(stream, core, basis, x, z);
  };
}
