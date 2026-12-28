// The D02 profile runs west. Prepending the southbound survey in reverse
// preserves the topology, bridge and branch of the original Collioure drive.
import coast from './assets/vermeille.json' with {type: 'json'};
import quay from './assets/quay.json' with {type: 'json'};
import town from './assets/drive-profile.json' with {type: 'json'};
import {MathUtils} from 'three';
export const corridor = {minX: 96, maxX: 3740, minZ: 590, maxZ: 5020};
export const profile = {
  ...town,
  main: [...coast].reverse().concat(town.main),
  fork: coast.length - 1 - quay.fork,
  quay: quay.points,
  offset: coast.length,
  join: town.join + coast.length,
  entry: town.entry + coast.length,
  exit: town.exit + coast.length,
};
export const stops = {
  departure: [140, 791],
  port: [1857, 1270],
  ridge: [2574, 2220],
  paulilles: [2962, 2865],
  banyuls: [3393, 4672],
  return: [3652, 4970],
};
// Metres along the selected itinerary. Projection is used for the HUD,
// terrain and collision paging only. Steering is always the player's.
export function itinerary(rows, arm, dock) {
  const points = [...rows].reverse();
  const length = points[0].s;
  const segments = new Map();
  const key = (x, z) => Math.floor(x / 16) * 4096 + Math.floor(z / 16);
  const spur = [...dock, {...rows[profile.fork], s: dock.at(-1).s + 7}];
  for (const chain of [points, spur])
    for (let i = 1; i < chain.length; i++) {
      const a = chain[i - 1],
        b = chain[i];
      const dx = b.x - a.x,
        dz = b.z - a.z;
      const line = {a, b, dx, dz, inv: 1 / (dx * dx + dz * dz)};
      for (
        let x = Math.floor((Math.min(a.x, b.x) - 14) / 16);
        x <= Math.floor((Math.max(a.x, b.x) + 14) / 16);
        x++
      )
        for (
          let z = Math.floor((Math.min(a.z, b.z) - 14) / 16);
          z <= Math.floor((Math.max(a.z, b.z) + 14) / 16);
          z++
        ) {
          const id = x * 4096 + z;
          if (!segments.has(id)) segments.set(id, []);
          segments.get(id).push(line);
        }
    }
  function project(x, z, out) {
    const lines = segments.get(key(x, z));
    if (!lines) return false;
    let best = 14 * 14;
    for (const {a, b, dx, dz, inv} of lines) {
      const u = x - a.x,
        v = z - a.z,
        t = MathUtils.clamp((u * dx + v * dz) * inv, 0, 1);
      const d = (u - t * dx) ** 2 + (v - t * dz) ** 2;
      if (d >= best) continue;
      best = d;
      out.dock = a.side;
      out.i = a.side ? profile.fork : a.i;
      out.s = length - MathUtils.lerp(a.s, b.s, t);
      out.w = MathUtils.lerp(a.w, b.w, t);
      out.h = MathUtils.lerp(a.y, b.y, t);
      out.dx = dx;
      out.dz = dz;
    }
    if (best >= 196) return false;
    out.r = Math.sqrt(best);
    return true;
  }
  function nearest(x, z) {
    let p = points[0],
      best = Infinity;
    for (const q of points) {
      const d = (q.x - x) ** 2 + (q.z - z) ** 2;
      if (d < best) {
        best = d;
        p = q;
      }
    }
    return p;
  }
  const starts = {};
  for (const [name, [x, z]] of Object.entries(stops)) {
    const p = nearest(x, z);
    starts[name] = {x: p.x, z: p.z, heading: Math.atan2(-p.nz, p.nx) + (name === 'return' ? Math.PI : 0)};
  }
  const depot = dock[4];
  starts.quay = {x: depot.x, z: depot.z, heading: Math.atan2(depot.nz, -depot.nx)};
  const probe = {};
  function bed(original) {
    return (x, z, spacing) => {
      if (!spacing || spacing > 3 || x < 598 || !project(x, z, probe)) return original(x, z, spacing);
      const rim = probe.r - probe.w;
      const extent = spacing === 3 ? 3.5 : 2.4;
      const level = probe.h - (Math.abs(x - 1714) < 9 && Math.abs(z - 1632) < 11 ? 0.9 : 0.21);
      if (rim <= extent) return level;
      return MathUtils.lerp(level, original(x, z, spacing), MathUtils.smoothstep(rim, extent, 11));
    };
  }
  function sample(x, z, out) {
    if (!project(x, z, probe) || probe.r > probe.w + 1.5) return false;
    out.distance = probe.r;
    out.half = probe.w;
    return true;
  }
  return {length, points, arm, dock, project, nearest, starts, bed, sample};
}

// An open guard on the valley side of the corniche. The same contact
// plane is used by the wheels and chassis and by the rendered steel beam.
export function guard(p) {
  if (p.z < 2120 || p.z > 4660 || p.y < 11) return 0;
  return p.z < 2700 || p.z > 3400 ? 1 : 0;
}
export function railPoint(p, side, h) {
  const offset = side * (p.w + 0.36);
  return [p.x + offset * p.nx, p.y + h, p.z + offset * p.nz];
}
export function barrier(p, q) {
  const k = guard(p);
  if (!k || k !== guard(q)) return;
  const a = railPoint(p, k, -0.09),
    b = railPoint(q, k, -0.09),
    c = railPoint(p, k, 0.72),
    d = railPoint(q, k, 0.72);
  return k > 0
    ? [
        [a, c, b],
        [b, c, d],
      ]
    : [
        [a, b, c],
        [b, d, c],
      ];
}

// A small north-up road map replaces the 8,464 density samples of the
// weather scope only while driving the itinerary.
export function drawItinerary(ctx, net, x, z, heading) {
  const scale = 3.5;
  ctx.save();
  ctx.fillStyle = '#102f39';
  ctx.fillRect(0, 0, 92, 92);
  ctx.translate(46, 46);
  for (const r of [50, 100, 150]) {
    ctx.beginPath();
    ctx.arc(0, 0, r / scale, 0, Math.PI * 2);
    ctx.strokeStyle = '#c2edff33';
    ctx.lineWidth = 0.6;
    ctx.stroke();
  }
  ctx.beginPath();
  for (const path of [net.points, net.arm, net.dock]) {
    let move = true;
    for (const p of path) {
      const u = (p.x - x) / scale,
        v = (p.z - z) / scale;
      if (Math.max(Math.abs(u), Math.abs(v)) > 50) {
        move = true;
        continue;
      }
      if (move) ctx.moveTo(u, v);
      else ctx.lineTo(u, v);
      move = false;
    }
  }
  ctx.lineJoin = 'round';
  ctx.strokeStyle = '#2c747b';
  ctx.lineWidth = 6;
  ctx.stroke();
  ctx.strokeStyle = '#b9f1e2';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.rotate(-heading);
  ctx.beginPath();
  ctx.moveTo(0, -7);
  ctx.lineTo(5, 5);
  ctx.lineTo(0, 3);
  ctx.lineTo(-5, 5);
  ctx.closePath();
  ctx.strokeStyle = '#0a2939';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.fillStyle = '#ffcb6b';
  ctx.fill();
  ctx.restore();
}
