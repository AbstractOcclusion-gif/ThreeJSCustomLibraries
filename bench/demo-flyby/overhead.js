import * as T from 'three';
import supports from './assets/supports.json' with {type: 'json'};
import lines from './assets/overhead.json' with {type: 'json'};
import {createStripMesh} from './strip-mesh.js';

// ODbL support records include building connections. Keep only observed
// nodes on reasonably straight aerial routes. Never invent infill poles.
const MATCH = 1.5,
  MIN = 6,
  MAX = 120,
  SEGMENTS = 6,
  RADIUS = 315;
const point = ([x, z]) => ({x: x / 10, z: z / 10});
const posts = supports.map(point);
function match({x, z}) {
  let best = MATCH * MATCH,
    found;
  for (const p of posts) {
    const d = (p.x - x) ** 2 + (p.z - z) ** 2;
    if (d < best) {
      best = d;
      found = p;
    }
  }
  return found;
}

function segments() {
  const result = [],
    seen = new Set();
  for (const kind of ['hta', 'bt'])
    for (const line of lines[kind]) {
      const points = line.map(point);
      let a, first;
      for (let i = 0; i < points.length; i++) {
        const b = match(points[i]);
        if (!b) continue;
        if (a && a !== b) {
          const dx = b.x - a.x,
            dz = b.z - a.z,
            length = Math.hypot(dx, dz);
          const key = [posts.indexOf(a), posts.indexOf(b)].sort((u, v) => u - v).join('/');
          if (
            length >= MIN &&
            length <= MAX &&
            !seen.has(key) &&
            points.slice(first, i + 1).every((p) => Math.abs((p.x - a.x) * dz - (p.z - a.z) * dx) < MATCH * length)
          ) {
            result.push({a, b, length, kind});
            seen.add(key);
          }
        }
        a = b;
        first = i;
      }
    }
  return result;
}
const surveyed = segments();
export function fitOverhead(height, buildings) {
  const nodes = new Map();
  function fit(p, kind) {
    const y = height(p.x, p.z);
    if (y < 0.6 || buildings?.surface(p.x, p.z)) return;
    if (!nodes.has(p)) nodes.set(p, {...p, y, top: y + (kind === 'hta' ? 10.8 : 8.1)});
    return nodes.get(p);
  }
  const spans = [],
    used = new Set();
  for (const {a, b, length, kind} of surveyed) {
    const start = fit(a, kind),
      end = fit(b, kind);
    if (!start || !end) continue;
    const at = (t) => ({
      x: a.x + (b.x - a.x) * t,
      z: a.z + (b.z - a.z) * t,
      y: start.top + (end.top - start.top) * t - 4 * t * (1 - t) * Math.min(2.4, 0.022 * length),
    });
    let clear = true;
    const checks = Math.ceil(length / 2);
    for (let j = 1; j < checks; j++) {
      const {x, y, z} = at(j / checks);
      if (height(x, z) + 3 > y || (buildings?.surface(x, z)?.y ?? -Infinity) + 0.8 > y) {
        clear = false;
        break;
      }
    }
    if (!clear) continue;
    for (const p of [start, end]) {
      p.dx ??= (b.x - a.x) / length;
      p.dz ??= (b.z - a.z) / length;
      used.add(p);
    }
    spans.push({start, end, kind, points: Array.from({length: SEGMENTS + 1}, (_, i) => at(i / SEGMENTS))});
  }
  return {posts: [...used], spans};
}

// Two static batches. Update their index lists after a 24 m move only.
function batch(scene, name, shared, light, items, emit) {
  const {slab, finish} = createStripMesh(name, shared, light);
  for (const item of items) emit(slab, item);
  const strip = finish(),
    g = strip.mesh.geometry;
  scene.add(strip.mesh);
  const count = g.attributes.position.count;
  const active = new T.BufferAttribute(new Uint32Array(count), 1).setUsage(T.DynamicDrawUsage);
  g.setIndex(active);
  const width = items.length ? count / items.length : 0;
  const prev = new T.Vector3(Infinity, 0, 0);
  return {
    update(camera, on) {
      const p = camera.position;
      strip.mesh.visible = on;
      if (!on || prev.distanceToSquared(p) < 24 ** 2) return;
      prev.copy(p);
      let k = 0;
      for (let i = 0; i < items.length; i++) {
        const a = items[i].start ?? items[i];
        if ((a.x - p.x) ** 2 + (a.top - p.y) ** 2 + (a.z - p.z) ** 2 > (RADIUS + (items[i].start ? MAX : 0)) ** 2)
          continue;
        for (let j = 0; j < width; j++) active.array[k++] = i * width + j;
      }
      g.setDrawRange(0, k);
      if (k) {
        active.clearUpdateRanges();
        active.addUpdateRange(0, k);
        active.needsUpdate = true;
      }
    },
    dispose: strip.dispose,
  };
}
export function createOverhead(scene, shared, lighting, ground, buildings, options) {
  let poles, cables;
  const dispose = () => {
    poles?.dispose();
    cables?.dispose();
  };
  function refresh() {
    dispose();
    const field = fitOverhead(ground, buildings);
    poles = batch(scene, 'Enedis supports', shared, lighting, field.posts, (slab, p) => {
      const at = (d) => ({x: p.x + p.dz * d, z: p.z - p.dx * d});
      slab(at(-0.12), at(0.12), 0, 0.12, [p.y - 1, p.y - 1], [p.top, p.top], [0.29, 0.245, 0.18]);
      slab(
        at(-0.73),
        at(0.73),
        0,
        0.082,
        [p.top - 0.24, p.top - 0.24],
        [p.top - 0.06, p.top - 0.06],
        [0.102, 0.115, 0.12],
      );
      slab(at(-0.09), at(0.09), 0, 0.092, [p.top, p.top], [p.top + 0.15, p.top + 0.15], [0.095, 0.135, 0.14]);
    });
    cables = batch(scene, 'Enedis aerial spans', shared, lighting, field.spans, (slab, {points}) => {
      for (let i = 1; i < points.length; i++) {
        const a = points[i - 1],
          b = points[i];
        slab(a, b, 0, 0.037, [a.y - 0.035, b.y - 0.035], [a.y + 0.035, b.y + 0.035], [0.035, 0.04, 0.045], {
          open: true,
        });
      }
    });
  }
  let previous;
  return {
    update(camera, changed, footprints) {
      if (previous !== footprints || changed) {
        previous = footprints;
        refresh();
      }
      poles.update(camera, options.powerPoles);
      cables.update(camera, options.overheadLines);
    },
    dispose,
  };
}

export function saveSupports() {
  const info = {
    source: 'https://opendata.enedis.fr/datasets/position-geographique-des-poteaux-hta-et-bt',
    credit: 'Enedis, December 2026. Extract, projected and rounded to decimetres.',
    license: 'https://opendatacommons.org/licenses/odbl/1-0/',
    coordinates: 'Lambert-93 metres (EPSG:2154)',
    points: supports.map(([x, z]) => [707000 + x / 10, 6159000 - z / 10]),
  };
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([JSON.stringify(info)], {type: 'application/json'}));
  a.download = 'Collioure-Enedis-supports-ODbL.json';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}
