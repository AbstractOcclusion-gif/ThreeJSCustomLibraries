import {MathUtils} from 'three';
import {bakedGain} from './colour-bake.js';
import {NODES} from './harmony.js';

// The photographs show one summer. NASA's monthly Blue Marble tells how fields, grass and
// woods change colour from there over the year, as gains a few kilometres wide that multiply
// the gains of harmony.js. No texture and no shader of its own. Snow is not included.
export const SEASON_ZOOM = 11; // of a node, see scripts/earth/bake_season.py
const JUNE = 172, // day of the year of the archive, 21 June
  YEAR = 365.25,
  MONTHS = 12,
  FADE = 4, // nodes over which the season ends at the border of the baked area
  DAY_STEP = 0.5; // a smaller move does not repaint the ground
export const SEASON_TWEAKS = Object.freeze({on: true, day: JUNE, strength: 1});
const setName = (m) => String(m + 1).padStart(2, '0');

// The two months around a day and the share of the second. A month stands for its middle.
export function monthsAt(day) {
  const at = ((((day - 0.5) / YEAR) * MONTHS - 0.5) % MONTHS + MONTHS) % MONTHS,
    from = Math.floor(at);
  return [from, (from + 1) % MONTHS, at - from];
}

export function createSeason() {
  const tweaks = {...SEASON_TWEAKS};
  let bake = null,
    revision = 0,
    drawn = '';
  const months = [0, 0, 0];
  let reference = null;
  // One node against the reference day, so that 21 June is exactly the photograph.
  function node(out, x, y) {
    const edge = Math.min(x - bake.x0, y - bake.y0, bake.x0 + bake.w - 1 - x, bake.y0 + bake.h - 1 - y);
    if (edge <= 0) return out.fill(1);
    const read = ([a, b, t], c) =>
      bakedGain(bake, setName(a), x, y)[c] * (1 - t) + bakedGain(bake, setName(b), x, y)[c] * t;
    const share = tweaks.strength * MathUtils.smoothstep(edge, 0, FADE);
    for (let c = 0; c < out.length; c++) out[c] = (read(months, c) / read(reference, c)) ** share;
    return out;
  }
  const corners = [0, 1, 2, 3].map(() => [1, 1, 1]);
  return {
    tweaks,
    load(data) {
      bake = data;
      reference = monthsAt(JUNE);
      drawn = '';
    },
    // Changes when the ground has to be painted again.
    get revision() {
      const day = Math.round(tweaks.day / DAY_STEP) * DAY_STEP,
        key = [!!bake, tweaks.on, tweaks.strength, day].join();
      if (key !== drawn) {
        drawn = key;
        months.splice(0, 3, ...monthsAt(day));
        revision++;
      }
      return revision;
    },
    // Multiplies the gains over the ground of tile p, row by row from the north-west.
    apply(out, p) {
      if (!bake || !tweaks.on || !tweaks.strength || Math.abs(tweaks.day - JUNE) < DAY_STEP) return false;
      const scale = 2 ** (SEASON_ZOOM - p.z),
        west = p.x * scale,
        north = p.y * scale;
      if (west > bake.x0 + bake.w || north > bake.y0 + bake.h || west + scale < bake.x0 || north + scale < bake.y0)
        return false;
      for (let j = 0; j < NODES; j++)
        for (let i = 0; i < NODES; i++) {
          const x = west + (i / (NODES - 1)) * scale,
            y = north + (j / (NODES - 1)) * scale,
            a = Math.floor(x),
            b = Math.floor(y),
            u = x - a,
            v = y - b;
          corners.forEach((corner, k) => node(corner, a + (k & 1), b + (k >> 1)));
          const [nw, ne, sw, se] = corners,
            to = out[j * NODES + i];
          for (let c = 0; c < 3; c++) {
            const gain = (nw[c] * (1 - u) + ne[c] * u) * (1 - v) + (sw[c] * (1 - u) + se[c] * u) * v;
            // Gains multiply a colour before it is squared, as in harmony.js.
            to.setComponent(c, to.getComponent(c) * Math.sqrt(gain));
          }
        }
      return true;
    },
  };
}
