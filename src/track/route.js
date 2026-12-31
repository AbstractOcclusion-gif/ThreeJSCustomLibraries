// A route: the centre line of a road, through the points the host gives, cut into even samples that each carry a
// frame (where it is, which way it goes, its left and its up). A circuit closes on itself; a stage runs from its
// first point to its last. Curves bank by themselves for the speed the road is built for. No Three, no physics.
// Axes as the vehicle tool: +Y up, and +X is the left of something that faces +Z. Lateral offsets are positive to
// the left; a positive curvature or bank is a left turn.
export const ROUTE_DEFAULTS = Object.freeze({
  spacing: 2,          // m between two samples
  closed: true,        // a circuit; false: a stage with two ends
  bankSpeed: 0,        // m/s a curve is banked for; 0 leaves the road level
  maxBank: .5,         // rad, the steepest bank
  bankSmoothing: 24,   // m over which a bank comes in and goes out
  gravity: 9.82,       // m/s2, what a bank is weighed against
});
const FINE = 6;             // steps of the curve walked per sample when its length is measured
const SMOOTHING_PASSES = 3; // box filters run over the bank: three give a soft start and end
const LOCATE_WINDOW = 40;   // m searched each way around the place a car was last found

const finite = (...values) => values.every(Number.isFinite);
// Catmull-Rom through b and c, a and d giving the directions at the ends.
const spline = (a, b, c, d, t) => .5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);

// points: [{x, y, z}] or [[x, y, z]], three or more. Returns the route:
// {length (m), closed, count (samples), spacing (m, the real one), frame(distance, out), locate(x, y, z, near),
//  curvatureAt(distance), wrap(distance)}.
export function createRoute(points, options = {}) {
  const unknown = Object.keys(options).filter(key => !(key in ROUTE_DEFAULTS));
  if (unknown.length) throw Error('Unknown route option: ' + unknown.join(', '));
  const o = {...ROUTE_DEFAULTS, ...options};
  if (!finite(o.spacing, o.bankSpeed, o.maxBank, o.bankSmoothing, o.gravity) || !(o.spacing > 0 && o.bankSpeed >= 0 && o.maxBank >= 0 && o.bankSmoothing >= 0 && o.gravity > 0))
    throw RangeError('Invalid route settings');
  const knots = (points ?? []).map(point => Array.isArray(point) ? point : [point?.x, point?.y, point?.z]);
  if (knots.length < 3 || !knots.every(knot => finite(...knot))) throw RangeError('A route needs three or more points {x, y, z}');
  const closed = Boolean(o.closed), spans = closed ? knots.length : knots.length - 1;
  const knot = index => closed ? knots[(index % knots.length + knots.length) % knots.length] : knots[Math.max(0, Math.min(knots.length - 1, index))];
  function curve(u, out) {
    const span = Math.min(spans - 1, Math.floor(u)), t = u - span;
    const a = knot(span - 1), b = knot(span), c = knot(span + 1), d = knot(span + 2);
    for (let axis = 0; axis < 3; axis++) out[axis] = spline(a[axis], b[axis], c[axis], d[axis], t);
    return out;
  }
  // The curve walked finely, so samples can be laid at even distances along it.
  let chords = 0;
  for (let span = 0; span < spans; span++) chords += Math.hypot(...knot(span + 1).map((value, axis) => value - knot(span)[axis]));
  const walked = Math.max(spans * FINE, Math.ceil(chords / o.spacing * FINE)), along = new Float64Array(walked + 1), fine = new Float64Array((walked + 1) * 3);
  const at = [0, 0, 0];
  for (let i = 0; i <= walked; i++) {
    curve(i / walked * spans, at);
    fine.set(at, i * 3);
    if (i) along[i] = along[i - 1] + Math.hypot(at[0] - fine[i * 3 - 3], at[1] - fine[i * 3 - 2], at[2] - fine[i * 3 - 1]);
  }
  const length = along[walked], steps = Math.max(3, Math.round(length / o.spacing)), spacing = length / steps;
  const count = closed ? steps : steps + 1;
  const position = new Float32Array(count * 3), tangent = new Float32Array(count * 3), left = new Float32Array(count * 3), up = new Float32Array(count * 3);
  const curvature = new Float32Array(count), bank = new Float32Array(count);
  for (let i = 0, j = 0; i < count; i++) {
    const distance = i * spacing;
    while (j < walked - 1 && along[j + 1] < distance) j++;
    const share = along[j + 1] > along[j] ? Math.min(1, (distance - along[j]) / (along[j + 1] - along[j])) : 0;
    for (let axis = 0; axis < 3; axis++) position[i * 3 + axis] = fine[j * 3 + axis] + (fine[j * 3 + 3 + axis] - fine[j * 3 + axis]) * share;
  }
  const sample = index => closed ? (index % count + count) % count : Math.max(0, Math.min(count - 1, index));
  for (let i = 0; i < count; i++) {
    const before = sample(i - 1) * 3, after = sample(i + 1) * 3;
    const dx = position[after] - position[before], dy = position[after + 1] - position[before + 1], dz = position[after + 2] - position[before + 2];
    const size = Math.hypot(dx, dy, dz) || 1;
    tangent[i * 3] = dx / size; tangent[i * 3 + 1] = dy / size; tangent[i * 3 + 2] = dz / size;
  }
  // Curvature seen from above: how fast the heading turns to the left, per metre.
  const heading = index => Math.atan2(tangent[index * 3], tangent[index * 3 + 2]);
  for (let i = 0; i < count; i++) {
    const before = sample(i - 1), after = sample(i + 1);
    if (before === after) continue;
    const turn = ((heading(after) - heading(before)) % (Math.PI * 2) + Math.PI * 3) % (Math.PI * 2) - Math.PI;
    curvature[i] = turn / (((after - before + count) % count || count) * spacing);
  }
  // The bank that holds a car at bankSpeed with no side grip, limited and smoothed along the road.
  for (let i = 0; i < count; i++) bank[i] = Math.max(-o.maxBank, Math.min(o.maxBank, Math.atan(o.bankSpeed * o.bankSpeed * curvature[i] / o.gravity)));
  const reach = Math.round(o.bankSmoothing / spacing / 2);
  for (let pass = 0; reach > 0 && pass < SMOOTHING_PASSES; pass++) {
    const source = Float32Array.from(bank);
    for (let i = 0; i < count; i++) {
      let sum = 0;
      for (let k = -reach; k <= reach; k++) sum += source[sample(i + k)];
      bank[i] = sum / (reach * 2 + 1);
    }
  }
  for (let i = 0; i < count; i++) {
    const tx = tangent[i * 3], ty = tangent[i * 3 + 1], tz = tangent[i * 3 + 2];
    // Level left: up x forward. Its own up: forward x left.
    const flat = Math.hypot(tz, tx) || 1, lx = tz / flat, lz = -tx / flat;
    const ux = ty * lz, uy = tz * lx - tx * lz, uz = -ty * lx;
    // A left turn lowers the left side.
    const cos = Math.cos(bank[i]), sin = Math.sin(bank[i]);
    const bx = lx * cos - ux * sin, by = -uy * sin, bz = lz * cos - uz * sin;
    left[i * 3] = bx; left[i * 3 + 1] = by; left[i * 3 + 2] = bz;
    up[i * 3] = ty * bz - tz * by; up[i * 3 + 1] = tz * bx - tx * bz; up[i * 3 + 2] = tx * by - ty * bx;
  }

  const wrap = distance => closed ? (distance % length + length) % length : Math.max(0, Math.min(length, distance));
  const blend = (field, index, next, share, axis) => field[index * 3 + axis] + (field[next * 3 + axis] - field[index * 3 + axis]) * share;
  const AXES = ['x', 'y', 'z'];
  const route = {
    length, closed, count, spacing, wrap,
    // The road's frame at a distance along it: {position, tangent, left, up (each {x, y, z}), bank, curvature, distance}.
    frame(distance, out = {position: {}, tangent: {}, left: {}, up: {}}) {
      const d = wrap(distance), index = Math.min(count - 1, Math.floor(d / spacing)), next = sample(index + 1), share = d / spacing - index;
      for (const [field, target] of [[position, out.position], [tangent, out.tangent], [left, out.left], [up, out.up]])
        AXES.forEach((name, axis) => { target[name] = blend(field, index, next, share, axis); });
      out.bank = bank[index] + (bank[next] - bank[index]) * share;
      out.curvature = curvature[index] + (curvature[next] - curvature[index]) * share;
      out.distance = d;
      return out;
    },
    curvatureAt(distance) { const d = wrap(distance), index = Math.min(count - 1, Math.floor(d / spacing)); return curvature[index]; },
    // Where a point lies against the road: {distance (m along it), lateral (m to the left of its centre), height (m
    // above its surface)}. near: the distance it was last found at, searched around; left out, the whole route is.
    locate(x, y, z, near, out = {}) {
      const window = Number.isFinite(near) ? Math.ceil(LOCATE_WINDOW / spacing) : Math.ceil(count / 2);
      const centre = Number.isFinite(near) ? Math.round(wrap(near) / spacing) : Math.floor(count / 2);
      let best = 0, closest = Infinity;
      for (let k = -window; k <= window; k++) {
        const index = sample(centre + k), dx = x - position[index * 3], dy = y - position[index * 3 + 1], dz = z - position[index * 3 + 2];
        const gap = dx * dx + dy * dy + dz * dz;
        if (gap < closest) { closest = gap; best = index; }
      }
      const dx = x - position[best * 3], dy = y - position[best * 3 + 1], dz = z - position[best * 3 + 2];
      // Along the road, only as far as the nearest sample reaches: a point far off the road stays at that sample.
      const ahead = Math.max(-spacing, Math.min(spacing, dx * tangent[best * 3] + dy * tangent[best * 3 + 1] + dz * tangent[best * 3 + 2]));
      out.distance = wrap(best * spacing + ahead);
      out.lateral = dx * left[best * 3] + dy * left[best * 3 + 1] + dz * left[best * 3 + 2];
      out.height = dx * up[best * 3] + dy * up[best * 3 + 1] + dz * up[best * 3 + 2];
      return out;
    },
    // The heading of the road (rad about Y, 0 = +Z, positive toward +X), as the vehicle tool's teleport takes it.
    headingAt(distance) { const d = wrap(distance), index = Math.min(count - 1, Math.floor(d / spacing)); return heading(index); },
  };
  return Object.freeze(route);
}
