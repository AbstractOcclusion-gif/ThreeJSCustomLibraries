import {Euler, Vector3, Quaternion} from 'three';
import {REGION_CENTER, eastAt, northAt} from '../navigation.js';
import {atSite, localPoint} from '../flight/track.js';

// Preserve the aircraft's body frame across the curved Earth / shore join.
// Hysteresis keeps a shallow turn near the sector edge from toggling controllers.
const east = eastAt(REGION_CENTER),
  south = northAt(REGION_CENTER).negate();
const enterRadius = 5100,
  exitRadius = 5900,
  ceiling = 3700;
const UP = new Vector3(0, 1, 0);
function rotation(frame, basis) {
  const turn = Math.atan2(frame.east.dot(basis?.south ?? south), frame.east.dot(basis?.east ?? east));
  return new Quaternion().setFromAxisAngle(UP, -turn);
}
export function localPose(f) {
  const p = f.sim.pos,
    up = f.frame.normal(p.x, p.z);
  if (up.dot(REGION_CENTER) < 0.99999) return null;
  return localPoint({up, km: p.y * 0.001});
}
export function inside(p) {
  return p && Math.hypot(p.x, p.z) < enterRadius && p.y < ceiling;
}
export function outside(p) {
  return !p || Math.hypot(p.x, p.z) > exitRadius || p.y > ceiling + 500;
}
export function copy(dst, src, turn) {
  dst.q.copy(src.q).premultiply(turn);
  dst.vel.copy(src.vel).applyQuaternion(turn);
  dst.rate.copy(src.rate);
  for (const key of ['speed', 'rpm', 'elevator', 'aileron', 'rudder', 'time', 'burn', 'jet']) dst[key] = src[key];
}
export function takeControl(sim, f) {
  sim.pos.copy(localPose(f));
  copy(sim, f.sim, rotation(f.frame));
}
export function resumeJourney(f, sim, basis) {
  const p = sim.pos;
  if (f.stream) {
    const site = {up: new Vector3(), east: new Vector3(), north: new Vector3()};
    if (basis) site.up = basis.normal(p.x, p.z);
    else atSite(site, p.x, p.z, p.y * 0.001, 0, 0);
    const local = f.frame.point(site.up);
    f.sim.pos.set(local.x, p.y, local.z);
    copy(f.sim, sim, rotation(f.frame, basis).invert());
    f.locate();
  } else {
    f.sim.pos.copy(p);
    copy(f.sim, sim, new Quaternion());
    f.read();
  }
  const attitude = new Euler().setFromQuaternion(f.sim.q, 'YXZ');
  f.heading = -attitude.y;
  f.pitch = attitude.x;
  f.bank = -attitude.z;
  f.path = Math.atan2(f.sim.vel.y, Math.hypot(f.sim.vel.x, f.sim.vel.z));
  f.lag = 0;
  f.hover?.align(f.sim);
  f.nextScan = 0;
  f.stream?.update(f);
}
