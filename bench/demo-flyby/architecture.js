import {Vector3} from 'three';
import {detailBatches} from './architecture-batch.js';
import {roof, frontage, OVERHANG} from './architecture-parts.js';
import {STYLE_BYTES, TYPES, typeOf} from './true-colours.js';

const cell = 64;
const key = (x, z) => 4096 * x + z;
const nearest = (a, b) => a.distance - b.distance;
const fade = (range, d) => Math.min(1, Math.max(0, (range - d) / 15));

const PROBE = 2; // m, between two looks at the road along a wall
// Whether anything standing out from a wall would hang over a carriageway. x, z: middle of the wall; span: half its
// length; c, s: its direction, so that (s, c) points out of the house.
function hangsOverRoad(roadGap, {x, z, c, s, span}) {
  const steps = Math.max(1, Math.ceil(span / PROBE));
  for (let i = 0; i <= steps; i++) {
    const along = span * ((2 * i + 1) / (steps + 1) - 1);
    if (roadGap(x + along * c + OVERHANG * s, z - along * s + OVERHANG * c) < 0) return true;
  }
  return false;
}

function district(lots, length, indices, data, pads, entries, roadGap) {
  // Some footprints sit inside a larger building. Don't let their antennas
  // or chimneys come through any part of a marked roof.
  function overlapsPad(x, z, w, d) {
    const radius = Math.hypot(w, d) + 1.4;
    return pads.some((p) => {
      const dx = x - p.x,
        dz = z - p.z;
      const u = Math.max(0, Math.abs(dx * p.cos - dz * p.sin) - p.w);
      const v = Math.max(0, Math.abs(dx * p.sin + dz * p.cos) - p.d);
      return u * u + v * v < radius * radius;
    });
  }
  const grid = new Map();
  for (let i = 0; i < length; i += 8) {
    const [x, top, z, angle, w, d, height, rise] = lots.subarray(i, i + 8);
    const entry = entries?.[i / 8];
    if ((rise || entry?.b.hull) && overlapsPad(x, z, w, d)) continue;
    const j = indices[i / 8] * STYLE_BYTES;
    const r = x * 0.03138 + z * 0.1627;
    const id = key(Math.floor(x / cell), Math.floor(z / cell));
    if (!grid.has(id)) grid.set(id, []);
    const c = Math.cos(angle),
      s = Math.sin(angle);
    if (roadGap) for (const edge of entry?.b.hull?.facades ?? []) edge.overRoad = hangsOverRoad(roadGap, edge);
    grid.get(id).push({
      x,
      top,
      hull: entry?.b.hull,
      z,
      w,
      d,
      height,
      rise,
      c,
      s,
      // The four walls of a plain box, in the order of frontage().
      overRoad:
        roadGap &&
        !entry?.b.hull &&
        [
          {x: x + d * s, z: z + d * c, c, s, span: w},
          {x: x + w * c, z: z - w * s, c: -s, s: c, span: d},
          {x: x - d * s, z: z - d * c, c: -c, s: -s, span: w},
          {x: x - w * c, z: z + w * s, c: s, s: -c, span: d},
        ].map((wall) => hangsOverRoad(roadGap, wall)),
      seed: r - Math.floor(r),
      levels: Math.max(1, data[j + 7]),
      wood: (data[j + 8] << 16) | (data[j + 9] << 8) | data[j + 10],
      wall: (data[j + 4] << 16) | (data[j + 5] << 8) | data[j + 6],
      clay: data[j + 3] === 1,
      shop: data[j + 11] === 2 || data[j + 11] === 6,
      type: typeOf(data[j + 11]),
      factory: [3, 4, TYPES.shed.finish].includes(data[j + 11]),
      cover: data.subarray(j + 12, j + 16),
      distance: 0,
      fade: 0,
    });
  }
  return grid;
}

export function createArchitecture(lots, length, indices, colours, shared, lighting, pads = [], entries, roadGap) {
  const build = () => district(lots, length, indices, colours.data, pads, entries, roadGap);
  let grid = build();
  const options = colours.architecture;
  const a = detailBatches(shared, lighting);
  const [boxes, panels, round] = a.batches;
  const previous = new Vector3(Infinity, 0, 0),
    look = new Vector3(),
    visible = [];
  let lastLevel, lastCone, limit;
  const full = () => boxes.count + 12 > limit || panels.count + 7 > panels.capacity;
  function update(p, forward, cone) {
    a.group.visible = options.enabled;
    if (!options.enabled) return;
    const level = options.budget.level;
    if (lastLevel === level && lastCone === cone && previous.distanceToSquared(p) < 9 && look.dot(forward) > 0.995)
      return;
    lastCone = cone;
    lastLevel = level;
    previous.copy(p);
    look.copy(forward);
    const reach = 158 + level * 14,
      walls = 82 + level * 9,
      fine = 45 + level * 4;
    visible.length = 0;
    for (let i = Math.floor((p.x - reach) / cell); i <= Math.floor((p.x + reach) / cell); i++) {
      for (let j = Math.floor((p.z - reach) / cell); j <= Math.floor((p.z + reach) / cell); j++) {
        const block = grid.get(key(i, j));
        if (!block) continue;
        for (const b of block) {
          const x = b.x - p.x,
            y = b.top - p.y,
            z = b.z - p.z;
          const sq = x * x + y * y + z * z;
          if (sq >= reach * reach) continue;
          const d = Math.sqrt(sq);
          if (x * forward.x + y * forward.y + z * forward.z < cone * d - b.w - b.height - 6) continue;
          b.distance = d;
          visible.push(b);
        }
      }
    }
    visible.sort(nearest);
    a.reset();
    // Reserve room for the skyline even when hovering between apartment blocks.
    limit = 1500 + level * 380;
    const roofShare = limit * 0.39;
    for (const b of visible) {
      if (boxes.count + 34 > roofShare) break;
      b.fade = fade(reach, b.distance);
      roof(a, b, b.distance < walls && round.count + 12 <= round.capacity);
    }
    for (const b of visible) {
      if (b.distance >= walls || full()) break;
      b.fade = fade(walls, b.distance);
      if (b.hull) {
        for (const edge of b.hull.facades) {
          if (full()) break;
          frontage(a, b, edge.side, p, b.distance < fine, full, edge);
        }
      } else for (let side = 0; side < 4 && !full(); side++) frontage(a, b, side, p, b.distance < fine, full);
    }
    a.upload();
  }
  return {
    group: a.group,
    refresh() {
      grid = build();
      lastLevel = undefined;
    },
    get drains() {
      return options.enabled ? a.drains : null;
    },
    update,
    dispose: a.dispose,
  };
}
