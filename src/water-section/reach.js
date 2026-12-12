// A reach: running water on a sloping bed (a stream, a chute). It takes water at its upper end and gives it to the
// basin at its lower end. Held as one depth along its length: the water runs at the speed that depth and the slope
// give it (uniform flow, Chezy's law), so more flow stands deeper and runs faster.
export const REACH_DEFAULTS = Object.freeze({run: 1.5});   // Chezy's factor over the root of g: lower is a rougher bed, slower and deeper

// x: [upper end, lower end] (m), either way round. bedAt(x) -> bed height (m). to: the basin at its lower end.
// Returns {id, x (ascending), direction (-1 or 1 along x), to, volume, depth, speed (m/s), level (its highest
// surface), surfaceAt(x), rate (m3/s out in the last step), add(volume), step(dt)}.
export function createReach({id, x, bedAt, to, thickness, gravity, run = REACH_DEFAULTS.run}) {
  if (!Array.isArray(x) || x.length !== 2 || !x.every(Number.isFinite) || x[0] === x[1]) throw new RangeError(`Reach ${id}: x is [upper end, lower end]`);
  if (typeof bedAt !== 'function') throw new TypeError(`Reach ${id}: bedAt(x) is a function`);
  if (!to?.add) throw new TypeError(`Reach ${id}: to is a basin`);
  if (!(run > 0)) throw new RangeError(`Reach ${id}: run is above 0`);
  const [upper, lower] = x, length = Math.abs(lower - upper);
  let volume = 0, rate = 0;
  const depth = () => volume / (length * thickness);
  // The bed is read again each time: it may be dug. A bed that does not fall holds its water still.
  const speed = () => run * Math.sqrt(gravity * Math.max((bedAt(upper) - bedAt(lower)) / length, 0) * depth());
  return {
    id, to, x: Object.freeze([Math.min(upper, lower), Math.max(upper, lower)]), direction: Math.sign(lower - upper), bedAt,
    get volume() { return volume; },
    get depth() { return depth(); },
    get speed() { return speed(); },
    get level() { return bedAt(upper) + depth(); },
    get rate() { return rate; },
    surfaceAt: at => bedAt(at) + depth(),
    // Adds (or with a negative amount takes) water; returns what was really added or taken.
    add(amount) { const before = volume; volume = Math.max(0, volume + amount); return volume - before; },
    step(dt) {
      const out = Math.min(thickness * depth() * speed() * dt, volume);
      volume -= out;
      to.add(out);
      rate = out / dt;
    },
  };
}
