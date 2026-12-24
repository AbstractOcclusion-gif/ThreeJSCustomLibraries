import {loadPacked} from '../../demo-flyby/coast.js';

// ERA5, 21 June 2020, baked by scripts/earth/bake_air.py on the six cube faces.
const SIDE = 193,
  SLOTS = 6;
// Bytes to units, in the order of the bake.
const FIELDS = {
  above: [20, 0], // cloud base, metres above the ground of the model
  depth: [30, 0], // metres of cloud above that base, 0 without low cloud
  temperature: [0.5, -75], // °C at 2 m
  spread: [0.2, 0], // °C down to the dew point
  water: [0.2, -5], // °C, sea surface. On land, that of the nearest sea
  ground: [25, -100], // metres above the sea, averaged over 30 km
};
const NAMES = Object.keys(FIELDS);

export const loadAir = async () =>
  readAir(new Uint8Array(await loadPacked(new URL('../maps/air.gz', import.meta.url))));

export function readAir(data, side = SIDE) {
  const PLANE = SLOTS * 6 * side * side;
  if (data.length !== NAMES.length * PLANE) throw Error('Air payload dimensions');
  // Position on a face as given by faceUV.
  return function air([face, u, v], slot) {
    const x = (u + 1) * 0.5 * (side - 1),
      y = (v + 1) * 0.5 * (side - 1),
      a = Math.min(Math.floor(x), side - 2),
      b = Math.min(Math.floor(y), side - 2),
      dx = x - a,
      dy = y - b,
      start = ((slot * 6 + face) * side + b) * side + a;
    const out = {};
    NAMES.forEach((name, k) => {
      const i = start + k * PLANE,
        [step, low] = FIELDS[name];
      out[name] =
        low +
        step *
          ((data[i] * (1 - dx) + data[i + 1] * dx) * (1 - dy) +
            (data[i + side] * (1 - dx) + data[i + side + 1] * dx) * dy);
    });
    return out;
  };
}
