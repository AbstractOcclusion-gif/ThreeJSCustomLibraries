import {coverage} from '../survey/demand.js';
import {MathUtils, Vector3} from 'three';
import {REGION_CENTER, HOME, ORBIT, eastAt, northAt} from '../navigation.js';
const east = eastAt(REGION_CENTER),
  north = northAt(REGION_CENTER);
const RX = 6387900,
  RZ = 6364200;
export const SKIM = 0.0016;
export const BASE = 4.75,
  TOP = 8.6;
export function localPoint(state, out = new Vector3()) {
  return out.set(state.up.dot(east) * RX, state.km * 1000, -state.up.dot(north) * RZ);
}
export function localVector(v, out = new Vector3()) {
  return out.set(v.dot(east), v.dot(REGION_CENTER), -v.dot(north));
}
export function zone(s) {
  if (s.up.dot(REGION_CENTER) < 0.99998) return 0;
  const {x, z} = localPoint(s);
  return Math.max(
    1 - MathUtils.smoothstep(Math.hypot(x, z), 6400, 10000),
    // Portbou lies inside the retained 32 km Flyby height and shore grids.
    (s.portZone || 0) * coverage((x - 1000) / 8000, (z - 4800) / 8000),
    (s.surveyZone || 0) * coverage((x - 1000) / 8000, (z - 2000) / 8000),
  );
}
export function weight(s) {
  // A Journey must draw its own pages, including directly over the bay.
  // Local practice explicitly selects the shore pass in the bridge.
  if (s.plane?.stream) return 0;
  return zone(s) * (1 - MathUtils.smoothstep(s.km, BASE, TOP));
}
export function atSite(s, x, z, km, tilt, heading) {
  const a = x / RX,
    b = -z / RZ;
  s.up
    .copy(REGION_CENTER)
    .multiplyScalar(Math.sqrt(1 - a * a - b * b))
    .addScaledVector(east, a)
    .addScaledVector(north, b);
  s.east.copy(eastAt(s.up)).applyAxisAngle(s.up, -heading);
  s.north.crossVectors(s.up, s.east).normalize();
  s.km = km;
  s.tilt = tilt;
  s.magnification = 1;
}
// Seconds, km, east and south in metres, tilt from nadir and bearing in degrees.
// Monotone cubic segments preserve velocity at the keys. Height interpolates in log space.
const start = localPoint({up: HOME, km: ORBIT});
const route = [
  [0, ORBIT, start.x, start.z, 0, 0],
  [5, 2450, 950, -240, 0, -4],
  [9, 640, 2000, -1050, 3, -17],
  [13, 118, 2860, -1240, 7, -54],
  [17, 12, 3480, -1470, 16, -91],
  [20, 4.5, 3110, -1230, 30, -109],
  [24, 2.25, 1740, -440, 51, -117],
  [27, 1.06, 1350, -270, 61, -118],
  [30, 0.49, 1000, 30, 65, -116],
  [33, 0.115, 580, 286, 75, -103],
  [36, 0.022, 420, 386, 83, -91],
  [39, 0.004, 330, 415, 88, -83],
  [41, SKIM, 302, 420, 89, -78],
];
export const LENGTH = route.at(-1)[0];
export const track = makeTrack(route);
export function makeTrack(points, place = atSite) {
  const keys = points.map(([time, h, x, z, p, b]) => [
    time,
    Math.log(h),
    x,
    z,
    MathUtils.degToRad(p),
    MathUtils.degToRad(b),
  ]);

  function channel(i, t, k) {
    const a = keys[i],
      b = keys[i + 1],
      h = b[0] - a[0];
    function rate(j) {
      if (j === 0 || j === keys.length - 1) return 0;
      const l = keys[j - 1],
        m = keys[j],
        r = keys[j + 1];
      const p = (m[k] - l[k]) / (m[0] - l[0]),
        q = (r[k] - m[k]) / (r[0] - m[0]);
      return p * q <= 0 ? 0 : (2 * p * q) / (p + q);
    }
    return MathUtils.lerp(a[k], b[k], t * t * (3 - 2 * t)) + h * t * (1 - t) * ((1 - t) * rate(i) - t * rate(i + 1));
  }
  return function track(s, seconds) {
    let i = 0;
    while (i < keys.length - 2 && seconds > keys[i + 1][0]) i++;
    const t = MathUtils.clamp((seconds - keys[i][0]) / (keys[i + 1][0] - keys[i][0]), 0, 1);
    const v = (k) => channel(i, t, k);
    place(s, v(2), v(3), Math.exp(v(1)), v(4), v(5));
  };
}
function nearestTime(s) {
  let lo = 0,
    hi = LENGTH;
  for (let i = 0; i < 22; i++) {
    const m = (lo + hi) / 2;
    track(probe, m);
    if (probe.km > s.km) lo = m;
    else hi = m;
  }
  return s.km >= ORBIT ? 0 : (lo + hi) / 2;
}
const probe = {up: new Vector3(), east: new Vector3(), north: new Vector3()};
export function pilot(s) {
  let active = 0,
    time = 0,
    join = null,
    elapsed = 0,
    paused = false;
  function cancel() {
    active = 0;
    join = null;
    paused = false;
    s.guided = false;
  }
  function begin(dir) {
    s.goal = null;
    if (active) {
      paused = active === dir ? !paused : false;
      active = dir;
      return;
    }
    time = nearestTime(s);
    active = dir;
    paused = false;
    s.guided = true;
    const p = localPoint(s);
    const bearing = Math.atan2(s.north.dot(eastAt(s.up)), s.north.dot(northAt(s.up)));
    track(probe, time);
    const initial = Math.atan2(probe.north.dot(eastAt(probe.up)), probe.north.dot(northAt(probe.up)));
    const unwrapped = initial + Math.atan2(Math.sin(bearing - initial), Math.cos(bearing - initial));
    join = {x: p.x, z: p.z, h: s.km, p: s.tilt, b: unwrapped, time};
    elapsed = 0;
  }
  function advance(dt) {
    if (!active || paused) return;
    elapsed += dt;
    time = MathUtils.clamp(time + dt * active, 0, LENGTH);
    track(s, time);
    if (join) {
      const f = MathUtils.smoothstep(elapsed, 0, 2.4);
      const pos = localPoint(s);
      const delta = Math.atan2(s.north.dot(eastAt(s.up)), s.north.dot(northAt(s.up))) - join.b;
      track(probe, join.time);
      const km = s.km * Math.pow(join.h / probe.km, 1 - f);
      atSite(
        s,
        MathUtils.lerp(join.x, pos.x, f),
        MathUtils.lerp(join.z, pos.z, f),
        km,
        MathUtils.lerp(join.p, s.tilt, f),
        join.b + f * delta,
      );
      if (f === 1) join = null;
    }
    if (((active < 0 && time === 0) || (active > 0 && time === LENGTH)) && !join) cancel();
  }
  return {
    begin,
    advance,
    cancel,
    get active() {
      return active;
    },
    get paused() {
      return paused;
    },
  };
}
