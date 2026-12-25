// The magnets of the Sun: charges buried a few hundredths of its radius under the surface (docs/Sun-study.md). They place
// the spots and comb the surface round them. Each gives a field B0 (depth / r)^2, straight away from it.
// In radii, from the middle of the Sun.
import {Vector3} from 'three';
import {direction, eastAt, northAt} from '../demo-earth/navigation.js';

export const MOST_CHARGES = 36;
// Active regions, as the real belts have them: 8 to 30 degrees from the equator. wide: radii from one spot to the other;
// depth: of the leading charge, which sets how wide its spot is; strength: of the field right over it.
const REGIONS = [
  {lat: 15, lon: 17, wide: .13, depth: .036, strength: 1},
  {lat: -17, lon: -24, wide: .085, depth: .022, strength: .95},
  {lat: 22, lon: -38, wide: .07, depth: .017, strength: .85},
  {lat: -11, lon: 41, wide: .075, depth: .019, strength: .9},
  {lat: 11, lon: 118, wide: .11, depth: .03, strength: 1},
  {lat: -24, lon: 160, wide: .08, depth: .021, strength: .9},
  {lat: 19, lon: -125, wide: .09, depth: .024, strength: .95},
  {lat: -9, lon: -88, wide: .06, depth: .016, strength: .85},
  {lat: 27, lon: 52, wide: .075, depth: .019, strength: .9},
  {lat: -26, lon: 12, wide: .06, depth: .015, strength: .85},
  {lat: 9, lon: -68, wide: .08, depth: .021, strength: .9},
  {lat: -19, lon: 88, wide: .1, depth: .027, strength: 1},
];
const TILT = .5;            // of the latitude: how much a pair leans, its leading spot nearer to the equator (Joy's law)
// The trailing side is looser: two charges, each this share of the leading one's strength and depth, this far apart (share of `wide`).
const TRAILING = {strength: .82, depth: .78, apart: .42};

// Returns [{at: Vector3, depth, strength, leading}]. strength below 0: the field goes in. The leading spots of the north
// are the opposite of those of the south (Hale's law).
export function createCharges(regions = REGIONS) {
  const charges = regions.flatMap(({lat, lon, wide, depth, strength}) => {
    const up = direction(lat, lon), east = eastAt(up), north = northAt(up), tilt = TILT * lat * Math.PI / 180, sign = Math.sign(lat);
    // The Sun turns to the west of its sky, our east: the leading spot is on that side.
    const along = east.clone().multiplyScalar(Math.cos(tilt)).addScaledVector(north, -Math.sin(tilt)), across = new Vector3().crossVectors(up, along);
    const put = (x, y, deep, power, leading = false) => ({at: up.clone().addScaledVector(along, x).addScaledVector(across, y).normalize().multiplyScalar(1 - deep), depth: deep, strength: power, leading});
    const deep = depth * TRAILING.depth, apart = wide * TRAILING.apart;
    // As much field goes in as comes out: charge = strength x depth^2.
    const back = -sign * strength * (depth / deep) ** 2 / 2, most = strength * TRAILING.strength;
    return [put(wide / 2, 0, depth, sign * strength, true), put(-wide / 2, apart / 2, deep, Math.sign(back) * Math.min(Math.abs(back), most)), put(-wide / 2 - apart * .3, -apart / 2, deep, Math.sign(back) * Math.min(Math.abs(back), most))];
  });
  if (charges.length > MOST_CHARGES) throw new RangeError(`The Sun takes ${MOST_CHARGES} charges, not ${charges.length}`);
  return charges;
}
const apart = new Vector3();
// The field at a place, into `out`.
export function fieldAt(charges, p, out) {
  out.setScalar(0);
  for (const {at, depth, strength} of charges) {
    const r = apart.subVectors(p, at).length();
    out.addScaledVector(apart, strength * depth * depth / r ** 3);
  }
  return out;
}
// Follows the field from a place on the ground until it comes down again. Returns `points` places evenly spread along the way,
// or null when the line goes on past `highest` radii or takes too long: that one is open.
const TRACE = {step: .0025, most: 1200, highest: 1.32};
export function traceArch(charges, from, points) {
  const p = from.clone().normalize(), field = new Vector3(), half = new Vector3(), way = [p.clone()], sign = Math.sign(fieldAt(charges, p, field).dot(p));
  for (let i = 0; i < TRACE.most; i++) {
    // Half a step first, then the whole one with the field found there.
    fieldAt(charges, p, field).setLength(sign * TRACE.step / 2);
    fieldAt(charges, half.copy(p).add(field), field).setLength(sign * TRACE.step);
    p.add(field);
    const r = p.length();
    if (r > TRACE.highest) return null;
    way.push(p.clone());
    if (r < 1) {
      p.setLength(1);
      way[way.length - 1].copy(p);
      return Array.from({length: points}, (_, k) => { const at = k / (points - 1) * (way.length - 1), j = Math.min(Math.floor(at), way.length - 2); return way[j].clone().lerp(way[j + 1], at - j); });
    }
  }
  return null;
}
// The same in a shader. uCharges: place and depth; uStrengths.
export const FIELD_GLSL = /* glsl */`
uniform vec4 uCharges[${MOST_CHARGES}];
uniform float uStrengths[${MOST_CHARGES}];
uniform int uChargeCount;
vec3 fieldAt(vec3 p) {
  vec3 sum = vec3(0.0);
  for (int i = 0; i < uChargeCount; i++) {
    vec3 away = p - uCharges[i].xyz;
    float r2 = dot(away, away);
    sum += away * (uStrengths[i] * uCharges[i].w * uCharges[i].w / (r2 * sqrt(r2)));
  }
  return sum;
}`;
