import {Vector3} from 'three';
import {cube} from '../demo-earth/terrain/projection.js';
import {keyOf} from './tiles.js';

const FADE_MS = 420,
  LOST = 2; // frames out of sight after which a corner no longer fades but simply shows what is there

// Which data each tile shows while finer data arrives. The share of the finer data belongs to the corners, which
// neighbours have in common. So they always agree along their edge, however unevenly the data comes in.
export function createFades() {
  const nodes = new Map(),
    corners = new Map(),
    p = new Vector3(),
    levels = [];
  let frame = 0,
    last = 0;
  function node(f, z, x, y) {
    const key = keyOf(f, z, x, y);
    let found = nodes.get(key);
    if (found) return found;
    const own = [0, 1, 2, 3].map((k) => {
      cube(p, f, (2 * (x + (k & 1))) / 2 ** z - 1, (2 * (y + (k >> 1))) / 2 ** z - 1);
      const id = [z, ...p.toArray().map((c) => Math.round(((c + 1) / 2) * 2 ** z))].join('_');
      if (!corners.has(id)) corners.set(id, {share: 0, frame: -1e9, whole: false, fresh: false});
      return corners.get(id);
    });
    nodes.set(key, (found = {key, z, corners: own, frame: -1, parent: z > 1 ? node(f, z - 1, x >> 1, y >> 1) : null}));
    return found;
  }
  const settled = (n) => !n || n.corners.every((c) => c.share === 1);
  return {
    // wanted: data addresses [f, z, x, y] of the picture. has(key): is it on the GPU?
    update(wanted, now, has) {
      frame++;
      const step = Math.max(0, now - last) / FADE_MS;
      last = now;
      for (const list of levels) if (list) list.length = 0;
      for (const at of wanted)
        for (let n = at[1] ? node(...at) : null; n && n.frame !== frame; n = n.parent) {
          n.frame = frame;
          (levels[n.z] ??= []).push(n);
        }
      // Coarse to fine: a level only comes in where the one before it is complete.
      for (const list of levels) {
        if (!list) continue;
        for (const n of list) {
          const here = has(n.key) && settled(n.parent);
          for (const c of n.corners) {
            if (c.frame !== frame) {
              c.fresh = c.frame < frame - LOST;
              c.frame = frame;
              c.whole = true;
            }
            c.whole &&= here;
          }
        }
        for (const n of list)
          for (const c of n.corners) {
            if (c.frame !== frame || c.stepped === frame) continue;
            c.stepped = frame;
            c.share = c.whole ? (c.fresh ? 1 : Math.min(1, c.share + step)) : 0;
          }
      }
    },
    // The finest level that may show, and the share of it at the four corners of its tile.
    level(at) {
      let found = at[1] ? node(...at) : null;
      if (!found) return {z: 0, shares: null};
      for (let n = found.parent; n; n = n.parent) if (!settled(n)) found = n;
      return {z: found.z, shares: found.corners};
    },
  };
}
