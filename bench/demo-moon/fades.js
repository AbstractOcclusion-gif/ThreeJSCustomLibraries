import {Vector3} from 'three';
import {cube} from '../demo-earth/terrain/projection.js';

const FADE_MS = 420,
  TRAVEL_FADE_MS = 100, // finish the nested blends during automatic descent
  LOST = 2; // frames out of sight after which a corner no longer fades but simply shows what is there

// Which data each tile shows while finer data arrives. The share of the finer data belongs to the corners, which
// neighbours have in common. So they always agree along their edge, however unevenly the data comes in.
export function createFades() {
  const nodes = new Map(),
    corners = new Map(),
    p = new Vector3(),
    levels = [],
    moving = [];
  let frame = 0,
    last = 0;
  function node(tile) {
    let found = nodes.get(tile.key);
    if (found) return found;
    const {f, z, x, y} = tile;
    const own = [0, 1, 2, 3].map((k) => {
      cube(p, f, (2 * (x + (k & 1))) / 2 ** z - 1, (2 * (y + (k >> 1))) / 2 ** z - 1);
      const id = [z, ...p.toArray().map((c) => Math.round(((c + 1) / 2) * 2 ** z))].join('_');
      if (!corners.has(id)) corners.set(id, {share: 0, frame: -1e9, whole: false, fresh: false});
      return corners.get(id);
    });
    nodes.set(tile.key, (found = {tile, z, corners: own, frame: -1, parent: z > 1 ? node(tile.parent) : null}));
    return found;
  }
  const settled = (n) => !n || (n.corners[0].share === 1 && n.corners[1].share === 1 && n.corners[2].share === 1 && n.corners[3].share === 1);
  // Step existing corners before the pilot samples the ground. The draw at
  // the same timestamp may add neighbours, but never advances the fade twice.
  function advance(now, travelling = false) {
    const step = Math.max(0, now - last) / (travelling ? TRAVEL_FADE_MS : FADE_MS);
    last = now;
    for (const c of moving) c.share = Math.min(1, c.share + step);
    moving.length = 0;
  }
  return {
    advance,
    active(key) {
      const current = nodes.get(key);
      return current?.frame === frame ? this.level(current.tile) : null;
    },
    // drawn: tiles of the picture. resident: keys on the GPU.
    update(drawn, now, resident) {
      frame++;
      advance(now);
      for (const list of levels) if (list) list.length = 0;
      for (const {data} of drawn)
        for (let n = data.z ? node(data) : null; n && n.frame !== frame; n = n.parent) {
          n.frame = frame;
          (levels[n.z] ??= []).push(n);
        }
      // Coarse to fine: a level only comes in where the one before it is complete.
      for (const list of levels) {
        if (!list) continue;
        for (const n of list) {
          const here = resident.has(n.tile.key) && settled(n.parent);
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
            if (!c.whole) c.share = 0;
            else if (c.fresh) c.share = 1;
            else if (c.share < 1) moving.push(c);
          }
      }
    },
    // The finest stored tile that may show, and the corners that hold its share.
    level({data}) {
      if (!data.z) return {tile: data, corners: null};
      let found = node(data);
      for (let n = found.parent; n; n = n.parent) if (!settled(n)) found = n;
      return found;
    },
  };
}
