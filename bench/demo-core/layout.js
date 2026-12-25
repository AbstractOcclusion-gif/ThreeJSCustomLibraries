// The inside of the hollow Moon as plain numbers (docs/Hollow-Moon.md): where its beams, strings, towers and craters are.
// One unit is the radius of the metal core, 330 km. y points to the Moon's north pole, x to the middle of the near side.
import {Euler, Quaternion, Vector3} from 'three';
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
// The same place in the two worlds of the Moon page. Outside (bench/demo-moon): kilometres, z to the north pole.
// Inside: units, y to the north pole. A quarter turn about x and a scale, nothing mirrored. turn...: a direction or
// a speed, which keeps its length; to...: a place.
export const turnInside = (way, out) => out.set(way.x, way.z, -way.y);
export const turnOutside = (way, out) => out.set(way.x, -way.z, way.y);
export const toInside = (km, out) => turnInside(km, out).multiplyScalar(1 / UNIT_KM);
export const toOutside = (units, out) => turnOutside(units, out).multiplyScalar(UNIT_KM);
// Tycho's shaft, in km: its radius and the crater's flat floor from the mean sphere (read from the relief, within 150 m).
// It is open from end to end. Under that floor, counted down from it, is where the lift between the two worlds (ride.js)
// takes a craft that comes down, and where it takes one that comes up: the inside's own roof, though nothing is there. The lift goes the way between the two.
export const SHAFT_KM = Object.freeze({radius: 15, floor: -3.3, lift: 1.6, roof: 22});
// How a craft goes up and down the shaft: m/s at most and at least; the steady brake (m/s2) before the lift, and
// the share of the way left (per second) that ends it softly; how fast the pilot's wish becomes speed (fleet.js, per second).
export const DIVE = Object.freeze({most: 7000, least: 20, brake: 8000, ease: 3, response: 12});
// m/s, with this many metres left.
export const diveSpeed = left => Math.max(DIVE.least, Math.min(DIVE.most, Math.sqrt(2 * DIVE.brake * Math.max(0, left)), DIVE.ease * left));
export const CLEARANCE_KM = .42;   // under the roof, where a craft in the shaft comes to rest
export const MOUTH = (MOON_KM + SHAFT_KM.floor) / UNIT_KM;   // units from the centre: where the shaft opens on the surface
export const ROOF = MOUTH - SHAFT_KM.roof / UNIT_KM;         // and where its roof is
// The holes, with their radius on the inner face. Tycho is the foot of a real shaft (shaft.js), the others are still shut or dark.
export const CRATERS = Object.freeze({
  tycho: {direction: moonDirection(-43.3, -11.4), radius: SHAFT_KM.radius / UNIT_KM},
  linne: {direction: moonDirection(27.7, 11.8), radius: .02},
  shackleton: {direction: moonDirection(-89.7, 129), radius: .055},
  tsiolkovskiy: {direction: moonDirection(-20.4, 129.1), radius: .11},
});

// From the axes of the inside to the shaft's own: up is y. The other world turns its axes to the inside's first (AXES_INSIDE,
// the same turn as turnInside), so that every plate has one place.
export const TO_SHAFT = new Quaternion().setFromUnitVectors(CRATERS.tycho.direction, new Vector3(0, 1, 0));
export const AXES_INSIDE = new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), -Math.PI / 2);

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
// How far a point is from the nearest beam, string, ring, hull or metal, for a pilot. nearest(p, out) also gives that
// place, and in nearest.hit what it is: the index of a rod, or one of HIT. Of a rod and a ring the place is on its axis;
// of the others on their face, and a distance below 0 means behind it.
// rings: {axis (Vector3, live), radius, half}: hoops round the origin, half as thick as `half`.
// opening(p, out): where the hull is open, how far the point is from what stands there instead, and that place; null
// where the hull is whole.
export const HIT = Object.freeze({hull: -1, metal: -2, opening: -3, ring: -4});
export function createNearest(rods, opening = null, rings = []) {
  const data = new Float64Array(rods.flatMap(({a, b, radius}) => [...a, ...b.clone().sub(a), radius])), SIZE = 7;
  const flat = new Vector3(), hoop = new Vector3();
  const nearest = (p, out) => {
    const r = p.length(), open = opening ? opening(p, out) : null;
    let gap = open ?? HULL - r, from = open === null ? HIT.hull : HIT.opening, along = 0;
    if (r - 1 < gap) { gap = r - 1; from = HIT.metal; }
    for (const {axis, radius, half} of rings) {
      const high = p.dot(axis);
      flat.copy(p).addScaledVector(axis, -high);
      const wide = flat.length(), distance = Math.hypot(wide - radius, high) - half;
      if (distance < gap) { gap = distance; from = HIT.ring; hoop.copy(flat).multiplyScalar(radius / Math.max(wide, 1e-9)); }
    }
    for (let i = 0; i < data.length; i += SIZE) {
      const x = p.x - data[i], y = p.y - data[i + 1], z = p.z - data[i + 2], dx = data[i + 3], dy = data[i + 4], dz = data[i + 5];
      const t = Math.max(0, Math.min(1, (x * dx + y * dy + z * dz) / (dx * dx + dy * dy + dz * dz)));
      const distance = Math.hypot(x - dx * t, y - dy * t, z - dz * t) - data[i + 6];
      if (distance < gap) { gap = distance; from = i; along = t; }
    }
    if (from === HIT.hull) out.copy(p).setLength(HULL);
    else if (from === HIT.metal) out.copy(p).setLength(1);
    else if (from === HIT.ring) out.copy(hoop);
    else if (from >= 0) out.set(data[from] + data[from + 3] * along, data[from + 1] + data[from + 4] * along, data[from + 2] + data[from + 5] * along);
    nearest.hit = from < 0 ? from : from / SIZE;
    return gap;
  };
  nearest.hit = HIT.hull;
  return nearest;
}
