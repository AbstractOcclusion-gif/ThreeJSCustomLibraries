// The inside of the hollow Moon as plain numbers (docs/Hollow-Moon.md): where its beams, strings, towers and craters are.
// One unit is the radius of the metal core, 330 km. y points to the Moon's north pole, x to the middle of the near side.
import {Euler, Vector3} from 'three';
import {direction} from '../demo-earth/navigation.js';

export const UNIT_KM = 330;
const MOON_KM = 1737.4, HULL_KM = 35;
export const HULL = (MOON_KM - HULL_KM) / UNIT_KM;        // inner face of the armour
const G = {gm: 4902.8, earth: 9.81e-3};                    // km3/s2 of the Moon, all of it in the core; km/s2
export const pullAt = r => G.gm / (r * UNIT_KM) ** 2 / G.earth;   // in g, outside the core

export function moonDirection(lat, lon) {
  const {x, y, z} = direction(lat, lon);
  return new Vector3(x, z, -y);
}
// The holes, with their radius on the inner face. Tycho is open to the light, the others are still shut or dark.
export const CRATERS = Object.freeze({
  tycho: {direction: moonDirection(-43.3, -11.4), radius: .15},
  linne: {direction: moonDirection(27.7, 11.8), radius: .02},
  shackleton: {direction: moonDirection(-89.7, 129), radius: .055},
  tsiolkovskiy: {direction: moonDirection(-20.4, 129.1), radius: .11},
});

export const TOWER_LENGTH = 1.05;
export const CRADLE = {radius: 2.5};            // the still cage round the rings, where the strings end
const STRING = {count: 7, foot: .44, end: .05, radius: .013};
export const TOWER_TIP = HULL - TOWER_LENGTH;
// Turned so that no tower or rib stands in the way of a crater.
const TURN = new Euler(.38, .259, .021);

const GOLDEN = (1 + Math.sqrt(5)) / 2;
export const ANCHORS = [];
for (const a of [-1, 1]) for (const b of [-GOLDEN, GOLDEN]) for (const at of [[0, a, b], [a, b, 0], [b, 0, a]]) ANCHORS.push(new Vector3(...at).normalize().applyEuler(TURN));
const NEIGHBOURS = 1.2;   // rad: anchors nearer than this share an edge
export const EDGES = ANCHORS.flatMap((a, i) => ANCHORS.flatMap((b, j) => (j > i && a.angleTo(b) < NEIGHBOURS ? [[i, j]] : [])));
export const FACES = EDGES.flatMap(([i, j]) => ANCHORS.flatMap((_, k) => (k > j && ANCHORS[i].angleTo(ANCHORS[k]) < NEIGHBOURS && ANCHORS[j].angleTo(ANCHORS[k]) < NEIGHBOURS ? [[i, j, k]] : [])));

export function sideways(up) {
  const one = new Vector3().crossVectors(up, Math.abs(up.y) < .9 ? new Vector3(0, 1, 0) : new Vector3(1, 0, 0)).normalize();
  return [one, new Vector3().crossVectors(up, one)];
}
// Every string as {a (hull), b (cradle), radius, bundle, seed}.
export function createStrands() {
  return ANCHORS.flatMap((up, bundle) => {
    const [one, two] = sideways(up);
    return Array.from({length: STRING.count}, (_, i) => {
      const angle = (i + .5) / STRING.count * Math.PI * 2, out = one.clone().multiplyScalar(Math.cos(angle)).addScaledVector(two, Math.sin(angle));
      return {a: up.clone().multiplyScalar(HULL).addScaledVector(out, STRING.foot), b: up.clone().multiplyScalar(CRADLE.radius).addScaledVector(out, STRING.end), radius: STRING.radius, bundle, seed: (bundle * STRING.count + i) * .618 % 1};
    });
  });
}
// How far a point is from the nearest beam, string, hull or metal, for a pilot. nearest(p, out) also gives that place.
export function createNearest(rods) {
  const data = new Float64Array(rods.flatMap(({a, b, radius}) => [...a, ...b.clone().sub(a), radius])), SIZE = 7;
  return (p, out) => {
    const r = p.length();
    let gap = HULL - r, from = -1, along = 0;
    if (r - 1 < gap) { gap = r - 1; from = -2; }
    for (let i = 0; i < data.length; i += SIZE) {
      const x = p.x - data[i], y = p.y - data[i + 1], z = p.z - data[i + 2], dx = data[i + 3], dy = data[i + 4], dz = data[i + 5];
      const t = Math.max(0, Math.min(1, (x * dx + y * dy + z * dz) / (dx * dx + dy * dy + dz * dz)));
      const distance = Math.hypot(x - dx * t, y - dy * t, z - dz * t) - data[i + 6];
      if (distance < gap) { gap = distance; from = i; along = t; }
    }
    if (from === -1) out.copy(p).setLength(HULL);
    else if (from === -2) out.copy(p).setLength(1);
    else out.set(data[from] + data[from + 3] * along, data[from + 1] + data[from + 4] * along, data[from + 2] + data[from + 5] * along);
    return gap;
  };
}
