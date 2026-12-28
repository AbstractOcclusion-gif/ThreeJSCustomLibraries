import {polygonBody, polygonHit} from './footprint.js';
import {Vector3} from 'three';
import {Body, Box, Vec3} from 'cannon-es';

// Local X is the long axis of the same eight-float record the village
// shader consumes. Cache broad-phase candidates independent of the camera.
const cell = 48,
  reach = 12;
const key = (x, z) => x * 4096 + z;
export const sites = [
  {x: 208.5, z: 811.25, name: 'Harbour', code: '01'},
  {x: -516, z: 215, name: 'Hillside', code: '02'},
  {x: -485, z: -49, name: 'Ridge', code: '03'},
];
export function createBuildings() {
  const grid = new Map(),
    pads = [];
  const all = [];
  let highest = -Infinity,
    version = 0;
  function record(lots, i) {
    const [x, eave, z, angle, w, d, h, rise] = lots.subarray(i, i + 8);
    const site = sites.find((p) => p.x === x && p.z === z);
    const top = site ? eave + rise + 2 : eave;
    const seed = x * 0.03138 + z * 0.1627;
    const b = {
      x,
      z,
      w,
      d,
      angle,
      cos: Math.cos(angle),
      sin: Math.sin(angle),
      top,
      bottom: eave - h - rise - 6,
      rise: site ? 0 : rise,
      inset: (seed - Math.floor(seed) >= 0.49 ? 0.72 : 0.035) * d,
      site,
    };
    if (site) {
      lots[i + 1] = top;
      lots[i + 6] = top - b.bottom - 6;
      lots[i + 7] = 0;
      pads.push(b);
    }
    insert(b);
    return b;
  }
  function block(outline, top, bottom, obstacle = false) {
    const xs = outline.map((p) => p[0]),
      zs = outline.map((p) => p[1]);
    const w = (Math.max(...xs) - Math.min(...xs)) / 2,
      d = (Math.max(...zs) - Math.min(...zs)) / 2;
    insert({
      x: Math.min(...xs) + w,
      z: Math.min(...zs) + d,
      w,
      d,
      top,
      bottom,
      rise: 0,
      cos: 1,
      sin: 0,
      outline,
      obstacle,
    });
  }
  function box(x, z, bottom, width, h, depth, angle) {
    insert({
      x,
      z,
      bottom,
      top: bottom + h,
      w: width / 2,
      d: depth / 2,
      angle,
      sin: Math.sin(angle),
      cos: Math.cos(angle),
      rise: 0,
      inset: 0.01,
      obstacle: true,
    });
  }
  function insert(b) {
    all.push(b);
    index(b);
  }
  function reindex() {
    grid.clear();
    highest = -Infinity;
    for (const b of all) index(b);
    version++;
  }
  function index(b) {
    const {x, z, w, d} = b;
    highest = Math.max(highest, b.top + b.rise);
    const dx = b.outline ? w + reach : Math.abs(b.cos) * w + Math.abs(b.sin) * d + reach,
      dz = b.outline ? d + reach : Math.abs(b.sin) * w + Math.abs(b.cos) * d + reach;
    for (let j = Math.floor((x - dx) / cell); j <= Math.floor((x + dx) / cell); j++)
      for (let k = Math.floor((z - dz) / cell); k <= Math.floor((z + dz) / cell); k++) {
        const index = key(j, k);
        if (!grid.has(index)) grid.set(index, []);
        grid.get(index).push(b);
      }
  }
  const none = [];
  const near = (x, z) => grid.get(key(Math.floor(x / cell), Math.floor(z / cell))) ?? none;
  function surface(x, z) {
    let best = null,
      high = -Infinity;
    for (const b of near(x, z)) {
      if (b.top + b.rise <= high) continue;
      if (b.outline) {
        if (polygonHit(b, x, z)) {
          const y = b.top + (b.hull ? b.rise * b.hull.factor(x, z) : 0);
          if (y > high) {
            high = y;
            best = b;
          }
        }
        continue;
      }
      const dx = x - b.x,
        dz = z - b.z;
      const a = b.w - Math.abs(b.cos * dx - b.sin * dz),
        c = b.d - Math.abs(b.sin * dx + b.cos * dz);
      if (a < 0 || c < 0) continue;
      const y = b.top + b.rise * Math.min(a / b.inset, c / b.d, 1);
      if (y > high) {
        high = y;
        best = b;
      }
    }
    return best ? {building: best, y: high} : null;
  }
  function contact(p, list) {
    let best;
    for (const b of list) {
      if (p.y > b.top + b.rise || p.y < b.bottom) continue;
      if (b.outline) {
        const hit = polygonHit(b, p.x, p.z, p.y);
        if (hit && hit.depth > (best?.depth ?? 0)) best = hit;
        continue;
      }
      const dx = p.x - b.x,
        dz = p.z - b.z;
      const x = b.cos * dx - b.sin * dz,
        z = b.sin * dx + b.cos * dz;
      const a = b.w - Math.abs(x),
        c = b.d - Math.abs(z);
      if (a < 0 || c < 0) continue;
      const alongX = a / b.inset < c / b.d;
      const above = b.top + b.rise * Math.min(a / b.inset, c / b.d) - p.y;
      if (above <= 0) continue;
      const slope = b.rise / (alongX ? b.inset : b.d);
      const roof = above / Math.hypot(slope, 1);
      const depth = Math.min(a, c, roof);
      if (best && depth <= best.depth) continue;
      const wall = depth < roof,
        axis = wall ? a < c : alongX;
      const side = (axis ? Math.sign(x) : Math.sign(z)) * (wall ? 1 : slope);
      const normal = new Vector3(
        axis ? side * b.cos : side * b.sin,
        wall ? 0 : 1,
        axis ? -side * b.sin : side * b.cos,
      ).normalize();
      best = {building: b, wall, depth, normal};
    }
    return best;
  }
  // Only wreckage needs Cannon bodies. Attach boxes to the moving collision
  // patch, approximating sloped caps with three progressively narrower steps.
  function bodies(pos, radius) {
    const found = new Set(),
      result = [];
    for (let i = Math.floor((pos.x - radius) / cell); i <= Math.floor((pos.x + radius) / cell); i++)
      for (let j = Math.floor((pos.z - radius) / cell); j <= Math.floor((pos.z + radius) / cell); j++)
        for (const b of grid.get(key(i, j)) ?? none) {
          if (found.has(b) || Math.hypot(pos.x - b.x, pos.z - b.z) > radius + b.w + b.d) continue;
          found.add(b);
          if (b.outline) {
            result.push(polygonBody(b));
            continue;
          }
          const h = (b.top - b.bottom) / 2;
          const body = new Body({
            mass: 0,
            position: new Vec3(b.x, b.top - h, b.z),
            shape: new Box(new Vec3(b.w, h, b.d)),
          });
          body.quaternion.setFromAxisAngle(new Vec3(0, 1, 0), b.angle);
          if (b.rise)
            for (let k = 0; k < 3; k++) {
              const f = (k + 0.5) / 3;
              body.addShape(
                new Box(new Vec3(b.w - b.inset * f, b.rise / 6, b.d * (1 - f))),
                new Vec3(0, h + f * b.rise, 0),
              );
            }
          result.push(body);
        }
    return result;
  }
  return {
    record,
    reindex,
    get version() {
      return version;
    },
    block,
    box,
    pads,
    surface,
    contact,
    bodies,
    near,
    get highest() {
      return highest;
    },
  };
}
