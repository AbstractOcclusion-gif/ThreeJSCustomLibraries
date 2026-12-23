import {Euler, Vector3} from 'three';

// Short, flyable approaches over an open plain north of Collioure and
// offshore. All continue through the ordinary flight and contact loop.
export const approaches = {
  wingStrike: {pitch: -0.19, bank: 0.97, speed: 57, above: 14},
  noseDive: {pitch: -0.79, bank: -0.09, speed: 90, above: 76},
  seaLanding: {pitch: -0.24, bank: 0.04, speed: 66, above: 21, sea: true},
  wheelTest: {pitch: 0.085, bank: 0, speed: 39, above: 2.05},
};
export function approach(sim, key, scenery, wind) {
  const {pitch, bank, speed, above, sea} = approaches[key];
  const x = sea ? 2400 : -6300,
    z = sea ? -580 : -4980;
  sim.reset(new Vector3(x, above + Math.max(0, scenery.ground(x, z)), z), wind, speed);
  sim.q.setFromEuler(new Euler(pitch, 0, bank, 'YXZ'));
  sim.vel.set(0, 0, -speed).applyQuaternion(sim.q).add(wind);
  if (key === 'wheelTest') sim.vel.y = -1.05;
  sim.rpm = 0.18;
}
