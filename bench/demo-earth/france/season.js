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
  let bake, grid, months, lastDay, lastStrength, lastOn, revision = 0;
  const reference = monthsAt(JUNE);
  // One RGB triple per seasonal node, plus a neutral border sentinel.
  // Compute only visited nodes. Positive gains make zero an unused entry.
  function node(x, y) {
    const i = x - bake.x0, j = y - bake.y0;
    const edge = Math.min(i, j, bake.w - 1 - i, bake.h - 1 - j);
    if (edge <= 0) return 0;
    const at = 3 * (1 + j * bake.w + i);
    if (grid[at]) return at;
    const a = bakedGain(bake, setName(months[0]), x, y);
    const b = bakedGain(bake, setName(months[1]), x, y);
    const r = bakedGain(bake, setName(reference[0]), x, y);
    const s = bakedGain(bake, setName(reference[1]), x, y);
    if (!a || !b || !r || !s) return 0;
    const share = tweaks.strength * MathUtils.smoothstep(edge, 0, FADE);
    for (let c = 0; c < 3; c++) {
      const current = a[c] * (1 - months[2]) + b[c] * months[2];
      const june = r[c] * (1 - reference[2]) + s[c] * reference[2];
      grid[at + c] = (current / june) ** share;
    }
    return at;
  }
  return {
    tweaks,
    load(data) {
      bake = data;
      grid = new Float64Array(3 * (1 + bake.w * bake.h));
      grid.fill(1, 0, 3);
      lastDay = undefined;
    },
    get revision() {
      const day = Math.round(tweaks.day / DAY_STEP) * DAY_STEP;
      if (day !== lastDay || tweaks.strength !== lastStrength || tweaks.on !== lastOn) {
        lastDay = day;
        lastStrength = tweaks.strength;
        lastOn = tweaks.on;
        months = monthsAt(day);
        grid?.fill(0, 3);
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
          const nw = node(a, b), ne = node(a + 1, b), sw = node(a, b + 1), se = node(a + 1, b + 1);
          const to = out[j * NODES + i];
          for (let c = 0; c < 3; c++) {
            const gain = (grid[nw + c] * (1 - u) + grid[ne + c] * u) * (1 - v) + (grid[sw + c] * (1 - u) + grid[se + c] * u) * v;
            // Gains multiply a colour before it is squared, as in harmony.js.
            to.setComponent(c, to.getComponent(c) * Math.sqrt(gain));
          }
        }
      return true;
    },
  };
}
