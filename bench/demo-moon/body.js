import {Vector3} from 'three';
import {direction} from '../demo-earth/navigation.js';
import {skyAt} from '../demo-earth/sky.js';

// What a renderer needs to know about this body. Lengths in kilometres, heights above the mean sphere.
export const MOON = Object.freeze({name: 'Moon', radius: 1737.4, lowest: -9.2, highest: 10.9});
export const EARTH_RADIUS = 6371;
const DAY = 86400000,
  J2000 = Date.UTC(2000, 0, 1, 12),
  rad = Math.PI / 180;
const sin = (x) => Math.sin(x * rad),
  cos = (x) => Math.cos(x * rad);

// IAU/IAG 2009 orientation of the Moon: pole and prime meridian in degrees, larger periodic terms only.
export function moonAxes(ms) {
  const d = (ms - J2000) / DAY,
    T = d / 36525;
  const e1 = 125.045 - 0.0529921 * d,
    e2 = 250.089 - 0.1059842 * d,
    e3 = 260.008 + 13.0120009 * d,
    e4 = 176.625 + 13.3407154 * d,
    e5 = 357.529 + 0.9856003 * d,
    e6 = 311.589 + 26.4057084 * d;
  const ra = 269.9949 + 0.0031 * T - 3.8787 * sin(e1) - 0.1204 * sin(e2) + 0.07 * sin(e3) - 0.0172 * sin(e4) + 0.0072 * sin(e6);
  const dec = 66.5392 + 0.013 * T + 1.5419 * cos(e1) + 0.0239 * cos(e2) - 0.0278 * cos(e3) + 0.0068 * cos(e4) - 0.0029 * cos(e6);
  const w =
    38.3213 + 13.17635815 * d - 1.4e-12 * d * d + 3.561 * sin(e1) + 0.1208 * sin(e2) - 0.0642 * sin(e3) + 0.0158 * sin(e4) + 0.0252 * sin(e5) - 0.0066 * sin(e6);
  const z = new Vector3(cos(dec) * cos(ra), cos(dec) * sin(ra), sin(dec)),
    node = new Vector3(-sin(ra), cos(ra), 0),
    side = new Vector3().crossVectors(z, node);
  const x = node.clone().multiplyScalar(cos(w)).addScaledVector(side, sin(w));
  return {x, y: new Vector3().crossVectors(z, x), z};
}

// Sun and Earth as seen from the Moon's centre, in Moon-fixed axes: x to 0° longitude, z to the north pole.
export function moonSky(ms) {
  const centre = skyAt(ms, new Vector3(0, 0, 1), -EARTH_RADIUS);
  const axes = moonAxes(ms),
    g = centre.sidereal;
  // Earth-fixed to inertial, then to the Moon's axes.
  const fixed = (v) => {
    const p = new Vector3(v.x * Math.cos(g) - v.y * Math.sin(g), v.x * Math.sin(g) + v.y * Math.cos(g), v.z);
    return new Vector3(p.dot(axes.x), p.dot(axes.y), p.dot(axes.z));
  };
  const distance = MOON.radius / centre.moonSize;
  const earth = fixed(centre.moon).negate();
  // Earth's own axes, so the right continents face the Moon.
  const earthAxes = ['x', 'y', 'z'].map((k) => fixed(new Vector3(+(k === 'x'), +(k === 'y'), +(k === 'z'))));
  // axes: the Moon's own axes among the stars, which turns the star map as the Moon turns.
  return {sun: fixed(centre.sun).normalize(), earth: earth.normalize(), distance, earthAxes, axes};
}
// Part of the disc that is lit, seen from Earth.
export const litFraction = ({sun, earth}) => (1 + sun.dot(earth)) / 2;

export const latLon = (n) => [Math.asin(n.z) / rad, Math.atan2(n.y, n.x) / rad];
export const sunHeight = (ms, up) => Math.asin(moonSky(ms).sun.dot(up)) / rad;

// Next time the sun stands at this height over a place. Near the poles it may never get there: keep the closest.
export function whenSunAt(up, degrees, rising, from) {
  const STEP = DAY / 12,
    LUNATION = 30 * DAY;
  let best = from,
    miss = Infinity,
    last = sunHeight(from, up);
  for (let t = from + STEP; t < from + LUNATION; t += STEP) {
    const height = sunHeight(t, up);
    if (height > last === rising && Math.abs(height - degrees) < miss) {
      miss = Math.abs(height - degrees);
      best = t;
    }
    last = height;
  }
  return best;
}

const place = (name, lat, lon, km, tilt, heading, note, extra) => ({name, up: direction(lat, lon), km, tilt: tilt * rad, heading: heading * rad, note, ...extra});
// km is the height above the ground.
export const PLACES = [
  place('Whole Moon', 0, 0, 6200, 0, 0, 'The side that faces Earth', {date: Date.UTC(2020, 6, 5, 4, 44)}),
  place('Tycho', -46.6, -11.3, 52, 60, 0, '85 km wide, 4.7 km deep, bright rays'),
  place('Copernicus', 6.4, -20.1, 52, 60, 0, '93 km wide, terraced walls'),
  place('Mare Orientale', -19.5, -92.8, 1150, 0, 0, 'Three rings, 930 km across'),
  place('Tsiolkovskiy', -23.2, 128.9, 75, 62, 0, 'Far side, dark lava floor'),
  place('Hadley Rille', 24.9, 3.2, 17, 66, 12, 'Apollo 15'),
  place('Taurus-Littrow', 19.75, 30.2, 9, 70, 48, 'Apollo 17, landing-day light', {date: Date.UTC(1972, 11, 11, 19, 55)}),
  place('Shackleton', -88.2, 0, 26, 66, 0, 'South pole, permanent shadow', {date: Date.UTC(2021, 1, 20, 12)}),
  place('Aristarchus', 22.6, -48.4, 32, 62, 10, 'Brightest crater, next to a winding valley'),
  place('Alpine Valley', 47.4, 0.2, 40, 60, 45, '166 km cut through the Alps'),
  place('Straight Wall', -22.6, -8.6, 22, 64, 20, '110 km fault'),
  place('Earthrise', 2, 84, 60, 82, 270, 'Earth over the eastern limb'),
];
export {direction};
