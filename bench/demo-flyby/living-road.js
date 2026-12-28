// The same indexed triangles feed the road material, vertical probes and
// Jolt. Coordinates are in local metres. The two directions share a crown.
import profile from './assets/drive-profile.json' with {type: 'json'};
import {MathUtils} from 'three';
import {itinerary, barrier, profile as tour} from './vermeille.js';
import {SPAN} from './bridges.js';

const {main, arm} = profile;
const {smoothstep, lerp} = MathUtils;
export const roadBounds = {minX: 96, maxX: 630, minZ: 590, maxZ: 810};
export const westEnd = main.at(-1)[0] + 4;
export const bridgeStart = {x: 177, z: 790.62, heading: Math.atan2(-16, 0.6)};
export const housesStart = {x: 230.84, z: 739, heading: 0.035};
const crown = 0.016,
  kerb = 0.105,
  bucket = 6;
const key = (i, j) => i * 2048 + j;
const bin = (x, z) => key(Math.floor(x / bucket), Math.floor(z / bucket));
function rows(points, side, join) {
  let s = 0;
  return points.map(([x, z, y, w], i) => {
    const a = points[Math.max(0, i - 1)],
      b = points[Math.min(points.length - 1, i + 1)];
    const d = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (i) s += Math.hypot(x - a[0], z - a[1]);
    const neck = side ? 0 : smoothstep(w, 2.24, 2.7);
    const mouth = side ? arm.length - i : Math.abs(i - join);
    return {
      x,
      z,
      y,
      w,
      s,
      nx: (a[1] - b[1]) / d,
      nz: (b[0] - a[0]) / d,
      lines: neck * smoothstep(mouth, 3, 6),
      side,
      i,
    };
  });
}
const point = (r, u, dy = 0) => [r.x + u * r.nx, r.y + dy, r.z + u * r.nz];
const edge = (r, k) => point(r, k * r.w, -crown * r.w * Math.abs(k));
function makeBed(chains, offset) {
  // Precompute the small affected portion of the two finest terrain rings.
  // Leave the unmodified sampler alone everywhere else, including flight.
  const table = new Map(),
    cell = 1.5;
  for (const rows of chains)
    for (let i = rows[0].side ? 1 : offset + 1; i < rows.length; i++) {
      const a = rows[i - 1],
        b = rows[i],
        dx = b.x - a.x,
        dz = b.z - a.z;
      const u = Math.round(a.x / cell),
        v = Math.round(a.z / cell);
      for (let j = u - 6; j <= u + 6; j++)
        for (let k = v - 6; k <= v + 6; k++) {
          const x = j * cell - a.x,
            z = k * cell - a.z;
          const t = MathUtils.clamp((x * dx + z * dz) / (dx * dx + dz * dz), 0, 1);
          const rim = Math.hypot(x - t * dx, z - t * dz) - lerp(a.w, b.w, t);
          if (rim > 4.5) continue;
          const id = key(j, k),
            prev = table.get(id);
          const h = lerp(a.y, b.y, t) - 0.17 - (a.side && i > rows.length - 6 ? 0.14 : 0);
          if (!prev || (rim < 0.9 && prev.rim < 0.9 ? h < prev.h : rim < prev.rim))
            table.set(id, {rim, h, blend: 1 - smoothstep(rim, 1, 4.5)});
        }
    }
  return (original) => (x, z, spacing) => {
    if (
      !spacing ||
      spacing > 3 ||
      x < roadBounds.minX ||
      x > roadBounds.maxX ||
      z < roadBounds.minZ ||
      z > roadBounds.maxZ
    )
      return original(x, z, spacing);
    const p = table.get(key(Math.round(x / cell), Math.round(z / cell)));
    if (!p) return original(x, z, spacing);
    return p.blend === 1 ? p.h : lerp(original(x, z, spacing), p.h, p.blend);
  };
}
export function createRoadLayer(trip = false) {
  const {main, join, entry, exit, offset = 0} = trip ? tour : profile;
  const routes = [rows(main, false, join), rows(arm, true, join)];
  const highway = routes[0],
    branch = routes[1];
  const dock = trip ? rows(tour.quay, true, 0) : null;
  if (trip) {
    routes.push(dock);
    for (const p of dock) p.dock = true;
    for (let j = -3; j <= 3; j++) highway[tour.fork + j].lines = 0;
  }
  const network = trip ? itinerary(highway, branch, dock) : null;
  const positions = [],
    coordinates = [],
    indices = [],
    sections = [],
    bins = new Map(),
    rails = [];
  let group;
  function vertex(p, r, u, kind) {
    const id = positions.length;
    positions.push(p.map(Math.fround));
    coordinates.push(u, r.s, r.w, r.lines, kind);
    return id;
  }
  function triangle(i, j, k) {
    const a = positions[i],
      b = positions[j],
      c = positions[k];
    const det = (b[0] - a[0]) * (c[2] - a[2]) - (c[0] - a[0]) * (b[2] - a[2]);
    if (Math.abs(det) < 1e-8) return;
    const offset = indices.length;
    if (det > 0) indices.push(i, k, j);
    else indices.push(i, j, k);
    const u = Math.floor(Math.min(a[0], b[0], c[0]) / bucket),
      v = Math.floor(Math.min(a[2], b[2], c[2]) / bucket);
    for (let x = u; x <= Math.floor(Math.max(a[0], b[0], c[0]) / bucket); x++)
      for (let z = v; z <= Math.floor(Math.max(a[2], b[2], c[2]) / bucket); z++) {
        const id = key(x, z);
        if (!bins.has(id)) bins.set(id, []);
        bins.get(id).push(offset);
      }
  }
  function quad(a, b, c, d) {
    triangle(a, b, c);
    triangle(b, d, c);
  }
  function row(r) {
    return [-1, 0, 1].map((k) => vertex(edge(r, k), r, k * r.w, 0));
  }
  function verge(r, k) {
    const bridge = !r.side && r.i >= entry && r.i <= exit;
    const throat = r.dock
      ? dock.length - 1 - r.i
      : trip && !r.side && k === 1
        ? Math.abs(r.i - tour.fork) - 3
        : r.side
          ? arm.length - 1 - r.i
          : k === -1
            ? Math.abs(r.i - join) - 2
            : 10;
    const room = smoothstep(throat, 0, 3);
    const town = r.side
      ? 0.32
      : r.i < offset
        ? r.z > 4660 || (r.x > 1400 && r.z < 1970)
          ? 1
          : 0
        : smoothstep(r.i - offset, 210, 226);
    const rise = kerb * town * room * (bridge ? 0.48 : 1);
    const width = bridge ? 0.16 : lerp(0.42, 0.88, town) * room;
    const base = -crown * r.w;
    const rim = Math.min(0.09, width * 0.4);
    return [
      [0, 0],
      [rim, rise],
      [width, rise - 0.014 * room],
      [width + 0.12 * room, -0.25],
    ].map(([u, h]) => vertex(point(r, k * (r.w + u), base + h), r, k * (r.w + u), 1));
  }
  function start(r) {
    group = {
      page: r.dock
        ? Math.floor((offset - tour.fork) / 80)
        : !r.side && r.i < offset
          ? Math.floor((offset - 1 - r.i) / 80)
          : -1,
      x: r.x,
      z: r.z,
      offset: indices.length,
      count: 0,
    };
    sections.push(group);
  }
  for (const route of routes) {
    for (let i = 1; i < route.length; i++) {
      const p = route[i - 1],
        q = route[i];
      start(p);
      if (group.page >= 0) group.barriers = barrier(p, q);
      const a = row(p),
        b = row(q);
      for (let j = 0; j < 2; j++) quad(a[j], a[j + 1], b[j], b[j + 1]);
      for (const k of [-1, 1]) {
        if (trip && !p.side && k === 1 && p.i >= tour.fork - 3 && p.i < tour.fork + 3) continue;
        if (!p.side && k === -1 && p.i >= join - 2 && p.i < join + 2) continue;
        const l = verge(p, k),
          r = verge(q, k);
        for (let j = 0; j < 3; j++) quad(l[j], l[j + 1], r[j], r[j + 1]);
      }
      group.count = indices.length - group.offset;
    }
  }
  // Terminate the branch exactly on four existing main-road edges. No
  // overlapping coplanar ribbons, duplicate deck or centre stripe at the fork.
  function connect(chain, at, side) {
    const last = chain.at(-1);
    start(last);
    const a = row(last);
    const reach = last.dock ? 3 : 2;
    const mouth = Array.from({length: 2 * reach + 1}, (_, n) => {
      const j = reach - n;
      const p = edge(highway[at - side * j], side);
      return vertex(p, {...last, s: last.s + (last.dock ? 4.6 : 3.1)}, (-j * last.w) / reach, 0);
    });
    for (let n = 0; n < 2; n++) {
      const m = reach * n;
      if (!last.dock) {
        triangle(a[n], mouth[m], mouth[m + 1]);
        triangle(a[n], mouth[m + 1], a[n + 1]);
        triangle(a[n + 1], mouth[m + 1], mouth[m + 2]);
        continue;
      }
      // Fan toward the centre seam, closing on the outer two corners.
      for (let j = m; j < m + reach; j++) triangle(a[1], mouth[j], mouth[j + 1]);
      triangle(a[1], a[n * 2], mouth[n * reach * 2]);
    }
    group.count = indices.length - group.offset;
  }
  connect(branch, join, -1);
  if (trip) connect(dock, tour.fork, 1);
  // The existing bridge batch draws the parapets. Give Jolt only their
  // inward faces. Never feed an aircraft obstacle box to the car.
  for (let i = entry; i < exit; i++)
    for (const k of [-1, 1]) {
      const radius = k * (profile.width / 2 + SPAN.kerb - 2 * SPAN.parapetHalf);
      const lo = (r) => point(r, radius, -0.17),
        hi = (r) => point(r, radius, SPAN.parapet.road - 0.087);
      const p = highway[i],
        q = highway[i + 1];
      const l = lo(p),
        r = lo(q),
        h = hi(p),
        t = hi(q);
      rails.push(
        ...(k < 0
          ? [
              [l, r, h],
              [h, r, t],
            ]
          : [
              [l, h, r],
              [h, t, r],
            ]),
      );
    }
  // Query the actual triangles for debugging, grounding and recovery.
  function query(x, z, out) {
    const list = bins.get(bin(x, z));
    if (!list) return false;
    let top = -Infinity;
    for (const offset of list) {
      const i = indices[offset],
        j = indices[offset + 1],
        k = indices[offset + 2];
      const a = positions[i],
        b = positions[j],
        c = positions[k];
      const dx = x - a[0],
        dz = z - a[2],
        bx = b[0] - a[0],
        bz = b[2] - a[2],
        cx = c[0] - a[0],
        cz = c[2] - a[2];
      const det = bx * cz - bz * cx;
      const u = (dx * cz - dz * cx) / det,
        v = (dz * bx - dx * bz) / det;
      if (u < -1e-6 || v < -1e-6 || u + v > 1.000001) continue;
      const w = 1 - u - v,
        y = w * a[1] + u * b[1] + v * c[1];
      if (y <= top) continue;
      top = out.y = y;
      out.half = w * coordinates[i * 5 + 2] + u * coordinates[j * 5 + 2] + v * coordinates[k * 5 + 2];
      out.distance = Math.abs(w * coordinates[i * 5] + u * coordinates[j * 5] + v * coordinates[k * 5]);
      out.level = coordinates[i * 5 + 4] ? 0.25 : 1;
      out.rail = false;
    }
    return top > -Infinity;
  }
  const hit = {};
  const filter = makeBed([highway, branch], offset);
  return {
    positions,
    coordinates,
    indices,
    sections,
    rails,
    query,
    westEnd,
    network,
    filter: network ? (ground) => network.bed(filter(ground)) : filter,
    surface(ground) {
      return (x, z) => (query(x, z, hit) ? hit.y : ground(x, z));
    },
  };
}
