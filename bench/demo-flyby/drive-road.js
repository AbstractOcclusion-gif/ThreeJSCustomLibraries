import {profile} from './vermeille.js';
// D01, local metres east/south. Used to bound physics and check recovery only.
// No steering or vehicle transforms are derived from this polyline during a drive.
export const coastRoad = [
  [614, 775],
  [609, 755],
  [600, 720],
  [592, 700],
  [580, 680],
  [550, 635],
  [540, 620],
  [530, 610],
  [520, 605],
  [510, 603],
  [500, 604],
  [490, 606],
  [460, 618],
  [430, 620],
  [420, 623],
  [410, 630],
  [403, 640],
  [400, 655],
  [398, 680],
  [396, 695],
  [391, 705],
  [381, 715],
  [370, 722],
  [356, 725],
  [345, 725],
  [330, 720],
  [290, 705],
  [270, 698],
  [255, 697],
  [240, 700],
  [234, 705],
  [230, 715],
  [229, 730],
  [230, 750],
  [228.5, 760],
  [226.4, 767],
  [223.6, 772],
  [218.2, 778],
  [214.7, 781],
  [206, 786],
  [201, 788],
  [194, 789.4],
  [190, 790],
  [173, 791],
];
export const sideRoad = [
  [396, 740],
  [398, 725],
  [395, 714],
  [393, 711.5],
  [390, 709.5],
  [387, 710],
];
export const starts = {
  coast: {x: 609, z: 755, heading: Math.atan2(-9, -35)},
  junction: {x: 396, z: 740, heading: Math.atan2(2, -15)},
  lane: {x: 229, z: 739, heading: 0},
  bay: {x: 173, z: 791, heading: Math.atan2(-17, 1)},
};
export function distanceToRoad(x, z) {
  let d = Infinity;
  for (const path of [coastRoad, sideRoad])
    for (let i = 1; i < path.length; i++) {
      const [a, b] = path[i - 1],
        dx = path[i][0] - a,
        dz = path[i][1] - b;
      const t = Math.max(0, Math.min(1, ((x - a) * dx + (z - b) * dz) / (dx * dx + dz * dz)));
      const u = x - a - t * dx,
        v = z - b - t * dz;
      d = Math.min(d, u * u + v * v);
    }
  return Math.sqrt(d);
}
const extension = [
  [173, 791],
  [160.9, 791.2],
  [145.6, 791.9],
  [110, 791.4],
];
const travel = {},
  onDeck = {};
export function inBounds(x, z, layer) {
  if (layer?.network && x >= 614)
    return (
      layer.network.project(x, z, travel) &&
      (travel.r < travel.w + 0.3 || layer.query(x, z, onDeck)) &&
      (travel.dock ? layer.network.length - travel.s > 3 : travel.s < layer.network.length - 3)
    );
  if (layer && x < 173) return x > layer.westEnd && Math.abs(z - 791.6) < 9;
  return x > 167 && distanceToRoad(x, z) < 10;
}
// Use the same triangle diagonal and world-aligned vertices as the finest clipmap ring.
export function roadMesh(host, {height, buildings, walls, layer, bed}) {
  let sides = 0;
  const fixed = staticBody(host, (tri) => {
    const blocks = new Set(),
      cells = new Set(),
      cell = 1.5,
      // At 5 m between guard samples, nine cells cover the 10 m driving
      // envelope plus a wheel beyond the chassis and one row of margin.
      margin = layer ? 9 : 12;
    for (const line of layer ? [coastRoad, sideRoad, extension] : [coastRoad, sideRoad])
      for (let i = 1; i < line.length; i++) {
        const [x, z] = line[i - 1],
          dx = line[i][0] - x,
          dz = line[i][1] - z;
        const n = Math.ceil(Math.hypot(dx, dz) / 5);
        for (let j = 0; j <= n; j++) {
          const u = Math.floor((x + (dx * j) / n) / cell),
            w = Math.floor((z + (dz * j) / n) / cell);
          for (let a = u - margin; a <= u + margin; a++)
            for (let b = w - margin; b <= w + margin; b++) cells.add(a * 1024 + b);
          for (let a = -16; a <= 16; a += 16)
            for (let b = -16; b <= 16; b += 16)
              for (const lot of buildings.near(u * cell + a, w * cell + b))
                if (lot.outline && !lot.obstacle) blocks.add(lot);
        }
      }
    const floor = bed ?? height;
    const vertex = (x, z) => [x, floor(x, z), z];
    if (layer) {
      const {indices, positions, rails} = layer;
      for (const part of layer.sections)
        if (part.page === -1)
          for (let i = part.offset; i < part.offset + part.count; i += 3)
            tri(positions[indices[i]], positions[indices[i + 1]], positions[indices[i + 2]]);
      for (const [a, b, c] of rails) tri(a, b, c);
    }
    const probe = {};
    const paved = (x, z) => layer.query(x, z, probe) && probe.level >= 0.75;
    for (const key of cells) {
      const x = Math.floor(key / 1024) * cell,
        z = (key % 1024) * cell;
      if (layer && paved(x, z) && paved(x + cell, z) && paved(x, z + cell) && paved(x + cell, z + cell))
        continue;
      const a = vertex(x, z),
        b = vertex(x + cell, z),
        c = vertex(x, z + cell),
        d = vertex(x + cell, z + cell);
      tri(a, c, b);
      tri(b, c, d);
    }

    for (const lot of blocks)
      for (const ring of lot.hull?.rings ?? [lot.outline]) {
        for (let i = 0; i < ring.length; i++) {
          const [x, z] = ring[i],
            [u, w] = ring[(i + 1) % ring.length];
          if (!(layer && Math.min(x, u) < 173) && distanceToRoad(x, z) > 22 + Math.hypot(u - x, w - z))
            continue;
          const a = [x, lot.bottom, z],
            b = [u, lot.bottom, w],
            c = [u, lot.top, w],
            d = [x, lot.top, z];
          tri(a, b, c);
          tri(a, c, d);
          sides++;
        }
      }
    // Reuse the actual mitres and heights. Bridge flight boxes never enter this mesh.
    if (walls)
      for (let i = 0; i < walls.count; i += 3) {
        const x = walls.getX(i),
          z = walls.getZ(i);
        if (
          x < (layer ? 80 : 138) ||
          x > 655 ||
          z < 555 ||
          z > 830 ||
          (distanceToRoad(x, z) > 26 && !(layer && x < 173 && Math.abs(z - 792) < 26))
        )
          continue;
        const point = (k) => [walls.getX(k), walls.getY(k), walls.getZ(k)];
        tri(point(i), point(i + 1), point(i + 2));
      }
  });
  return {...fixed, sides};
}
function staticBody(host, fill) {
  const {J, bodies, layers} = host;
  const triangles = new J.TriangleList();
  const v = [0, 1, 2].map(() => new J.Vec3(0, 0, 0));
  const tri = (a, b, c) => {
    v[0].Set(...a);
    v[1].Set(...b);
    v[2].Set(...c);
    const t = new J.Triangle(...v, 0, 0);
    triangles.push_back(t);
    J.destroy(t);
  };
  fill(tri);
  const count = triangles.size();
  const settings = new J.MeshShapeSettings(triangles),
    origin = new J.RVec3(0, 0, 0),
    q = new J.Quat(0, 0, 0, 1);
  const result = settings.Create();
  if (result.HasError()) throw Error('Invalid road triangles');
  const config = new J.BodyCreationSettings(result.Get(), origin, q, J.EMotionType_Static, layers.fixed);
  config.mFriction = 1;
  const body = bodies.CreateBody(config);
  bodies.AddBody(body.GetID(), J.EActivation_DontActivate);
  for (const obj of [...v, triangles, config, result, settings, origin, q]) J.destroy(obj);
  return {body, count};
}

// Filter the discontinuity where the winning road segment flips between
// two heights, before either consumer triangulates this junction.
export const junctionBounds = {minX: 370, maxX: 419, minZ: 683, maxZ: 747};
export function approachHeight(original) {
  return (x, z, cell) => {
    const base = original(x, z, cell);
    const {minX, maxX, minZ, maxZ} = junctionBounds;
    if (!cell || cell > 3 || x < minX || x > maxX || z < minZ || z > maxZ) return base;
    // Fit a common bed to the main curve, then lift the branch over roughly 30 m.
    // This is a local visual grade, not another surveyed elevation.
    const dx = x - 388,
      dz = z - 709;
    const d = Math.hypot((x - 394) / 23, (z - 715) / 31);
    const blend = Math.max(0, Math.min(1, (1 - d) * 2.3));
    const rise = Math.max(0, Math.min(1, (0.5 * dx + 0.8 * dz + 4) / 31));
    const grade = 17.62 + 0.092 * dx - 0.025 * dz + 5.15 * rise * rise * (3 - 2 * rise);
    return base + blend * blend * (3 - 2 * blend) * (grade - base);
  };
}

// Each page spans 80 survey segments, about 304 m. Keep both neighbours
// loaded so the next page is ready well before a wheel crosses the seam.
export function roadPages(host, layer) {
  const {network, sections, positions, indices} = layer;
  const pages = [];
  for (const s of sections) if (s.page >= 0) (pages[s.page] ??= []).push(s);
  const active = new Map(),
    hit = {};
  let current = -2,
    friction = 1;
  function load(n) {
    const result = staticBody(host, (tri) => {
      for (const s of pages[n]) {
        for (let k = s.offset; k < s.offset + s.count; k += 3)
          tri(positions[indices[k]], positions[indices[k + 1]], positions[indices[k + 2]]);
        for (const face of s.barriers ?? []) tri(...face);
      }
    });
    result.body.SetFriction(friction);
    return result;
  }
  return {
    update(x, z) {
      const next =
        x < 590 || !network.project(x, z, hit) ? -1 : Math.max(-1, Math.floor((profile.offset - hit.i) / 80));
      if (next === current) return;
      for (const [i, p] of active)
        if (Math.abs(i - next) > 1) {
          host.remove(p.body);
          active.delete(i);
        }
      for (let i = next - 1; i <= next + 1; i++) if (pages[i] && !active.has(i)) active.set(i, load(i));
      current = next;
    },
    get count() {
      let sum = 0;
      for (const p of active.values()) sum += p.count;
      return sum;
    },
    get size() {
      return active.size;
    },
    setFriction(f) {
      friction = f;
      for (const p of active.values()) p.body.SetFriction(f);
    },
    dispose() {
      for (const p of active.values()) host.remove(p.body);
      active.clear();
    },
  };
}
