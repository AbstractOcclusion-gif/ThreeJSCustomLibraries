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

// Beams, in units: the main ribs follow the edges of an icosahedron, a finer net fills its faces.
const RIB = {outer: HULL - .1, depth: .46, spread: .17, steps: 14, chord: .015, web: .006};
const NET = {steps: 8, beam: .0085};
const TOWER = {length: 1.05, foot: .17, head: .035, levels: 8, leg: .009, web: .0045};
export const CRADLE = {radius: 2.5, beam: .014};            // the still cage round the rings, where the strings end
const STRING = {count: 7, foot: .44, end: .05, radius: .013};
export const TOWER_TIP = HULL - TOWER.length;
// Turned so that no tower or rib stands in the way of a crater.
const TURN = new Euler(.38, .259, .021);

const GOLDEN = (1 + Math.sqrt(5)) / 2;
export const ANCHORS = [];
for (const a of [-1, 1]) for (const b of [-GOLDEN, GOLDEN]) for (const at of [[0, a, b], [a, b, 0], [b, 0, a]]) ANCHORS.push(new Vector3(...at).normalize().applyEuler(TURN));
const NEIGHBOURS = 1.2;   // rad: anchors nearer than this share an edge
export const EDGES = ANCHORS.flatMap((a, i) => ANCHORS.flatMap((b, j) => (j > i && a.angleTo(b) < NEIGHBOURS ? [[i, j]] : [])));
const FACES = EDGES.flatMap(([i, j]) => ANCHORS.flatMap((_, k) => (k > j && ANCHORS[i].angleTo(ANCHORS[k]) < NEIGHBOURS && ANCHORS[j].angleTo(ANCHORS[k]) < NEIGHBOURS ? [[i, j, k]] : [])));

// Kinds of beam, for their colour and lamps.
export const KIND = Object.freeze({chord: 0, net: 1, web: 2, cradle: 3});
const arc = (a, b, t) => a.clone().lerp(b, t).normalize();
function sideways(up) {
  const one = new Vector3().crossVectors(up, Math.abs(up.y) < .9 ? new Vector3(0, 1, 0) : new Vector3(1, 0, 0)).normalize();
  return [one, new Vector3().crossVectors(up, one)];
}
// Every beam as {a, b, radius, kind}.
export function createBeams() {
  const beams = [], add = (a, b, radius, kind) => beams.push({a, b, radius, kind});
  // A main rib is a truss with one chord by the hull and two below it.
  for (const [i, j] of EDGES) {
    const side = new Vector3().crossVectors(ANCHORS[i], ANCHORS[j]).normalize();
    const stations = Array.from({length: RIB.steps + 1}, (_, k) => {
      const up = arc(ANCHORS[i], ANCHORS[j], k / RIB.steps), low = up.clone().multiplyScalar(RIB.outer - RIB.depth);
      return [up.clone().multiplyScalar(RIB.outer), low.clone().addScaledVector(side, RIB.spread), low.addScaledVector(side, -RIB.spread)];
    });
    stations.forEach((here, k) => {
      for (const [m, n] of [[0, 1], [1, 2], [2, 0]]) add(here[m], here[n], RIB.web, KIND.web);
      const next = stations[k + 1];
      if (!next) return;
      here.forEach((p, m) => add(p, next[m], RIB.chord, KIND.chord));
      for (const [m, n] of [[0, 1], [0, 2], [1, 2]]) k % 2 ? add(here[m], next[n], RIB.web, KIND.web) : add(here[n], next[m], RIB.web, KIND.web);
    });
  }
  // The net: each face cut into small triangles. Edges between faces already carry a rib.
  for (const face of FACES) {
    const [a, b, c] = face.map(i => ANCHORS[i]), n = NET.steps;
    const at = (i, j) => new Vector3().addScaledVector(a, n - i - j).addScaledVector(b, i).addScaledVector(c, j).normalize().multiplyScalar(RIB.outer);
    for (let i = 0; i < n; i++) for (let j = 0; i + j < n; j++) {
      const p = at(i, j), q = at(i + 1, j), r = at(i, j + 1);
      if (j) add(p, q, NET.beam, KIND.net);
      if (i) add(p, r, NET.beam, KIND.net);
      if (i + j + 1 < n) add(q, r, NET.beam, KIND.net);
    }
  }
  // The towers hang from the hull under each anchor and point at the core.
  for (const up of ANCHORS) {
    const [one, two] = sideways(up);
    const ring = level => {
      const t = level / TOWER.levels, half = TOWER.foot + (TOWER.head - TOWER.foot) * t ** .7;
      return [[1, 1], [-1, 1], [-1, -1], [1, -1]].map(([x, y]) => up.clone().multiplyScalar(HULL - TOWER.length * t).addScaledVector(one, x * half).addScaledVector(two, y * half));
    };
    for (let level = 0; level < TOWER.levels; level++) {
      const here = ring(level), next = ring(level + 1);
      here.forEach((p, m) => {
        add(p, next[m], TOWER.leg, KIND.chord);
        add(p, next[(m + 1) % 4], TOWER.web, KIND.web);
        add(next[m], next[(m + 1) % 4], TOWER.web, KIND.web);
      });
    }
  }
  for (const [i, j] of EDGES) add(ANCHORS[i].clone().multiplyScalar(CRADLE.radius), ANCHORS[j].clone().multiplyScalar(CRADLE.radius), CRADLE.beam, KIND.cradle);
  return beams;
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
