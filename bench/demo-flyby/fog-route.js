import {Vector3, Quaternion} from 'three';
const axis = new Vector3(0, 1, 0),
  pitchQ = new Quaternion();
// A camera study over the water north of Collioure. A half cosine keeps
// vertical speed continuous on entry and exit. Resume simulation at any time.
export const DURATION = 30;
export function track(seconds) {
  const t = Math.max(0, Math.min(seconds, DURATION));
  const climb = t > 16;
  const phase = climb ? (t - 16) / 14 : Math.min(t / 12, 1);
  const from = climb ? 32 : 306,
    to = climb ? 380 : 32;
  const y = from + (to - from) * (0.5 - 0.5 * Math.cos(Math.PI * phase));
  const vertical = ((to - from) * 0.5 * Math.PI * Math.sin(Math.PI * phase)) / (climb ? 14 : 12);
  return {x: 2010 - 92 * t, y, z: -165, vertical};
}
export function place(sim, time) {
  const {x, y, z, vertical} = track(time);
  sim.pos.set(x, y, z);
  sim.vel.set(-92, vertical, 0);
  sim.speed = sim.vel.length();
  sim.q.setFromAxisAngle(axis, Math.PI / 2);
  const pitch = Math.atan2(vertical, 92) * 0.5;
  sim.q.multiply(pitchQ.set(Math.sin(pitch), 0, 0, Math.cos(pitch)));
  sim.time = time;
}
