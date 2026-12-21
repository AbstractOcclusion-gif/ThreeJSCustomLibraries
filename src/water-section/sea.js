// A sea: the end of a section's water. Its level is set from outside (a tide) and no amount changes it: it takes all
// that reaches it and gives all that is drawn from it, so it links as a basin does (pipes, spills, dug ground). Its
// surface carries a swell, two waves running to its shore that die out as the water gets shallow.
export const SEA_DEFAULTS = Object.freeze({
  swell: .12,    // m from the mean level to a crest of the main wave
  length: 6,     // m between two crests
  period: 4,     // s between two crests at one place
  shoal: .8,     // m of depth under which the swell fades to nothing
});
// The second wave, against the main one: shorter, quicker and lower, so the swell does not repeat itself.
const CHOP = Object.freeze({height: .4, length: .37, period: .61});
const WIDE = 1e6;   // m: the surface width a sea stands for where a link asks (a basin beside it does not move it)

// x: [from, to] (m). bedAt(x) -> bed height (m). level: m. The shore is the end where the bed stands higher.
// Returns {id, x, bedAt, settings (live), level (get/set), taken (m3 it took, less what it gave), moving,
// surfaceAt(x), surfaceWidth, volumeAbove(height), add(volume), step(dt)}.
export function createSea({id, x, bedAt, level, thickness, ...overrides}) {
  if (!Array.isArray(x) || x.length !== 2 || !x.every(Number.isFinite) || !(x[1] > x[0])) throw new RangeError(`Sea ${id}: x is [from, to] with to above from`);
  if (typeof bedAt !== 'function') throw new TypeError(`Sea ${id}: bedAt(x) is a function`);
  if (!Number.isFinite(level)) throw new RangeError(`Sea ${id}: level is finite`);
  const unknown = Object.keys(overrides).filter(key => !(key in SEA_DEFAULTS));
  if (unknown.length) throw new Error(`Sea ${id}: unknown setting: ${unknown.join(', ')}`);
  const settings = {...SEA_DEFAULTS, ...overrides}, toShore = bedAt(x[0]) > bedAt(x[1]) ? -1 : 1;
  let time = 0, taken = 0, given = 0, received = 0;
  const wave = (at, length, period) => Math.sin(2 * Math.PI * (toShore * at / length - time / period));
  return {
    id, x: Object.freeze([...x]), bedAt, settings,
    get level() { return level; },
    set level(height) { if (!Number.isFinite(height)) throw new RangeError(`Sea ${id}: level is finite`); level = height; },
    get taken() { return taken; },
    get given() { return given; },
    get received() { return received; },
    get moving() { return settings.swell > 0; },
    surfaceWidth: WIDE,
    surfaceAt(at) {
      const depth = level - bedAt(at);
      if (!(settings.swell > 0) || depth <= 0) return level;
      const shoaling = Math.min(1, depth / settings.shoal);
      return level + settings.swell * shoaling * (wave(at, settings.length, settings.period) + CHOP.height * wave(at, settings.length * CHOP.length, settings.period * CHOP.period)) / (1 + CHOP.height);
    },
    volumeAbove: height => Math.max(level - height, 0) * WIDE * thickness,
    add(amount) { if (!Number.isFinite(amount)) throw new RangeError('Sea transfer must be finite'); taken += amount; if (amount < 0) given -= amount; else received += amount; return amount; },
    step(dt) { time += dt; },
  };
}
