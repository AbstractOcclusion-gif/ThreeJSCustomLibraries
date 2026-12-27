import {MathUtils, Vector4} from 'three';
const {smoothstep: ramp} = MathUtils;

// An accelerated repeatable pass. Metres in Collioure's X/Z frame, seconds on the demo clock.
// The core crosses the helipad halfway through the track. Dissolve at both ends, even for
// pilots flying along with the shower. The camera never drives the weather.
export const track = Object.freeze({duration: 64, start: 11, radius: 690, east: 43, south: 19, gust: 8});
export function createShower(anchor) {
  // xy = centre, z = reciprocal radius, w = strength. Also read by surface and sky materials.
  const cell = new Vector4(0, 0, 1 / track.radius, 0);
  let time = track.start;
  function place(t, enabled = true) {
    time = t;
    const offset = time - track.duration / 2;
    cell.x = anchor.x + track.east * offset;
    cell.y = anchor.z + track.south * offset;
    cell.w = enabled ? ramp(Math.min(time, track.duration - time), 0, 8) : 0;
  }
  function sample(p, out) {
    const x = (p.x - cell.x) * cell.z,
      z = (p.z - cell.y) * cell.z;
    const r2 = x * x + z * z;
    const low = cell.w * (1 - ramp(p.y, 520, 790));
    out.rain = low * (1 - ramp(r2, 0.05, 1));
    out.shade = low * (1 - ramp(r2, 0.15, 2.25));
    // Outflow precedes the rain. Avoid an impulse at the leading edge.
    const lead = (x - 0.86) ** 2 + (z - 0.38) ** 2;
    out.gust = track.gust * low * (1 - ramp(lead, 0, 0.62)) + 3 * out.rain;
    return out;
  }
  return {
    cell,
    sample,
    place,
    get time() {
      return time;
    },
    advance(dt, enabled) {
      place(enabled && dt ? (time + dt) % track.duration : time, enabled);
    },
  };
}

// Match the low, ragged shelf added to the existing volumetric cloud march.
export function shelfDistance(cell, x, z, y, rank) {
  const dx = (x - cell.x) * cell.z,
    dz = (z - cell.y) * cell.z;
  return 320 * cell.w - 198 - 133 * (dx * dx + dz * dz) - Math.abs(y - 815) * 0.36 + (rank - 0.5) * 140;
}
