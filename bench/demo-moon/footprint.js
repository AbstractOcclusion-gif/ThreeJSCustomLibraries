import {Vector3} from 'three';
import {cube} from '../demo-earth/terrain/projection.js';
import {around} from './joins.js';
import {DATA_LEVEL, keyOf, locate} from './tiles.js';
import {MOON} from './body.js';

// A shared corner is ready only when its neighbours and their parents are ready.
// Collect exactly that chain around the observer, including what is behind the lens.
// These are data requests, never additional draws or a second mesh.
export const APPROACH_KM = 100;
const MARGIN_KM = 25;
export function createFootprint(tileAt) {
  let anchor, chain = [];
  const count = 2 ** DATA_LEVEL;
  const cell = (t) => Math.min(count - 1, Math.max(0, Math.floor((t + 1) * count / 2)));
  // Snap to half-cells. Within a quarter cell of a border protect both
  // sides, including the other cube face when crossing a seam.
  const point = new Vector3();
  const anchorAt = (t) => Math.round((t + 1) * count);
  function collect(face, x, y) {
    const result = [];
    let parents = new Set();
    for (const dx of [-0.5, 0.5])
      for (const dy of [-0.5, 0.5]) {
        const [f, u, v] = locate(cube(point, face, (x + dx) / count - 1, (y + dy) / count - 1));
        parents.add(tileAt(f, DATA_LEVEL, cell(u), cell(v)));
      }
    // Include adjacent mountain tiles in the area that must fully settle.
    // The following loop adds the neighbours needed by their corners.
    for (const t of [...parents])
      for (const at of around(t.f, t.z, t.x, t.y)) parents.add(tileAt(...at));
    for (let z = DATA_LEVEL; z > 0; z--) {
      const ring = new Set();
      for (const t of parents)
        for (const at of around(t.f, z, t.x, t.y)) ring.add(tileAt(...at));
      result.push(...ring);
      parents = new Set(Array.from(ring, (t) => t.parent));
    }
    return result;
  }
  return (eye, clearance, horizon) => {
    if (clearance > APPROACH_KM) return [];
    const [f, u, v] = locate(eye);
    const x = anchorAt(u), y = anchorAt(v), key = keyOf(f, DATA_LEVEL, x, y);
    if (key !== anchor) {
      anchor = key;
      chain = collect(f, x, y);
    }
    // Same horizon test as the mesh, with a lead for forward motion.
    return chain.filter((t) => t.centre.distanceTo(eye) - t.reach - MOON.highest <= horizon + MARGIN_KM);
  };
}
