import {MathUtils, Vector2, Vector3} from 'three';
import {cube} from '../terrain/projection.js';
import {eastAt, northAt} from '../navigation.js';
import {chartVector} from './formations.js';

// Which arrangement of low cloud the archived weather favours. ERA5 cells are
// about 50 km across here, far wider than a street, so the data sets the
// conditions and formations.js supplies the pattern inside them.
const {smoothstep, clamp} = MathUtils;
const between = (x, a, b, c, d) => smoothstep(x, a, b) * (1 - smoothstep(x, c, d));

// Rolls need wind and some shear, cells form over the sea with little shear.
// Rain opens closed cells. The depth of the cloud comes from the archive.
export const RULES = {
  streetWind: [5, 8, 17, 23], // m/s, mean of 10 m and 850 hPa
  streetShear: [1.5, 3.5], // m/s between them
  streetCover: [0.05, 0.15, 0.6, 0.8],
  cellShear: [5, 10], // m/s, above which cells are torn into rows
  closedCover: [0.55, 0.75],
  openCover: [0.12, 0.25, 0.8, 0.95],
  drizzle: [0.03, 0.15], // mm/h
  frontRain: [0.4, 1.5], // mm/h, deep cloud without either pattern
  sheetCover: [0.8, 0.97],
  // Over land the sun drives the towers: sine of its elevation.
  landHeating: [0.05, 0.35],
  // Ground mist: clear, dry and nearly calm nights over land, until the sun is up.
  mistWind: [1, 2.8], // m/s at 10 m
  mistCover: [0.4, 0.8],
  mistDusk: [-0.35, -0.05],
  mistDawn: [0.12, 0.4],
  mistSpread: [1, 4], // °C between the air and its dew point: only moist air condenses
  // Cloud that reaches the ground is fog, on land or at sea.
  fogBase: [60, 220], // m
  fogCover: [0.3, 0.8],
  snow: [0, 2.5], // °C at 2 m, all snow below, all rain above
  realDepth: true,
};

// Shared by the June panel and the replay file validator. Only the first two thresholds are editable.
export const RULE_CONTROLS = [
  ['streetWind', 'Street wind · m/s', 25, 0.5],
  ['streetShear', 'Street shear · m/s', 10, 0.1],
  ['closedCover', 'Closed cells cover', 1, 0.01],
  ['openCover', 'Open cells cover', 1, 0.01],
  ['drizzle', 'Drizzle · mm/h', 1, 0.01],
  ['frontRain', 'Rain band · mm/h', 5, 0.05],
  ['mistWind', 'Mist wind · m/s', 10, 0.1],
  ['mistSpread', 'Mist dryness · °C', 10, 0.1],
  ['fogBase', 'Fog base · m', 500, 10],
  ['snow', 'Snow · °C', 5, 0.1],
];

const NIGHT_FLATTENING = 0.6,
  GUESSED_THINNING = 0.52,
  MIST_SHARE = 0.45, // of Flyby's full fog
  LAYER = 2304, // m, Flyby's tower layer
  NO_CLOUD = 100, // m
  THINNEST = 0.25; // of the layer. Thinner sheets fall between the steps of the distant march

// Cover 0–1, rain in mm/h, winds in m/s as [east, north].
export function classify({low, rain, surface, aloft, sea, depth = 0, sun = 1}) {
  const r = RULES;
  const mean = [0.5 * (surface[0] + aloft[0]), 0.5 * (surface[1] + aloft[1])],
    wind = Math.hypot(...mean),
    shear = Math.hypot(aloft[0] - surface[0], aloft[1] - surface[1]);
  const heating = sea ? 1 : smoothstep(sun, ...r.landHeating);
  const front = smoothstep(rain, ...r.frontRain),
    calm = (1 - smoothstep(shear, ...r.cellShear)) * (sea ? 1 : 0),
    wet = smoothstep(rain, ...r.drizzle);
  const closed = smoothstep(low, ...r.closedCover) * calm * (1 - wet) * (1 - front);
  const open = between(low, ...r.openCover) * calm * wet * (1 - front);
  const streets =
    heating *
    between(wind, ...r.streetWind) *
    smoothstep(shear, ...r.streetShear) *
    between(low, ...r.streetCover) *
    (1 - front) *
    (1 - Math.max(closed, open));
  // Without an archived depth: a full, dry deck is shallow, and so is what is left
  // of the day's cumulus over land at night. Rain needs depth.
  const guess =
    GUESSED_THINNING *
    Math.max(closed, smoothstep(low, ...r.sheetCover), NIGHT_FLATTENING * (1 - heating)) *
    (1 - Math.max(wet, front));
  const flat = r.realDepth && depth > NO_CLOUD ? 1 - clamp(depth / LAYER, THINNEST, 1) : guess;
  return {streets, cells: closed - open, flat, front, wind, shear, mean};
}

// The archive counts deep showers apart from low cloud, which would let rain fall
// from an open sky. Rain in mm/h brings at least this much low cloud.
const RAIN_COVER = 0.6,
  RAIN_FROM = [0.2, 2];
export const coverForRain = (rain) => RAIN_COVER * smoothstep(rain, ...RAIN_FROM);

// Fog is the archived cloud that touches the ground.
export const groundFog = ({low, above = Infinity}) =>
  (1 - smoothstep(above, ...RULES.fogBase)) * smoothstep(low, ...RULES.fogCover);
// Thinner mist, which the model cannot resolve, needs moist air over a cold ground.
export function mistChance(c, sun, morning) {
  const {sea, low, rain, surface, spread = 0} = c,
    fog = groundFog(c),
    r = RULES;
  if (sea) return fog;
  const cold = morning ? 1 - smoothstep(sun, ...r.mistDawn) : 1 - smoothstep(sun, ...r.mistDusk);
  const mist =
    MIST_SHARE *
    cold *
    (1 - smoothstep(spread, ...r.mistSpread)) *
    (1 - smoothstep(Math.hypot(...surface), ...r.mistWind)) *
    (1 - smoothstep(low, ...r.mistCover)) *
    (1 - smoothstep(rain, ...r.drizzle));
  return Math.max(fog, mist);
}

export const snowShare = (temperature) => 1 - smoothstep(temperature, ...RULES.snow);

export function nameRegime(c) {
  if (c.fog > 0.5) return 'Fog';
  if (c.front > 0.5) return 'Rain band';
  if (c.cells > 0.35) return 'Closed cells';
  if (c.cells < -0.35) return 'Open cells';
  if (c.streets > 0.35) return 'Cloud streets';
  if (c.flat > 0.5 && c.low > 0.6) return 'Low deck';
  return 'Scattered cumulus';
}

// Four signed bytes per cell. The street axis is stored as a doubled angle
// scaled by its weight: opposite winds give the same street, and neighbouring
// cells interpolate without a jump.
export function encodeRegime(c, up) {
  const v = eastAt(up).multiplyScalar(c.mean[0]).addScaledVector(northAt(up), c.mean[1]);
  const heading = chartVector(up, v, new Vector2()),
    angle = 2 * Math.atan2(heading.y, heading.x);
  return [c.streets * Math.cos(angle), c.streets * Math.sin(angle), c.cells, c.flat].map((x) =>
    Math.round(128 + 127 * clamp(x, -1, 1)),
  );
}

export function bakeRegimes(size, slots, read, write) {
  const p = new Vector3();
  for (let slot = 0; slot < slots; slot++)
    for (let face = 0; face < 6; face++)
      for (let j = 0; j < size; j++)
        for (let i = 0; i < size; i++) {
          cube(p, face, (2 * i) / (size - 1) - 1, (2 * j) / (size - 1) - 1).normalize();
          write(slot, face, i, j, encodeRegime(classify(read(p, slot)), p));
        }
}
