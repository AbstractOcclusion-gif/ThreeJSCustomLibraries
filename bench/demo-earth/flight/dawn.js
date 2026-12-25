import {MathUtils} from 'three';
import {RADIUS} from '../navigation.js';
import {positionView} from './atlantic.js';

// Camera study, not a Cessna autopilot. The terrain guard can raise this path.
// Positions are absolute so a different rendering tier cannot alter the turn.
export const DAWN = Object.freeze({
  utc: Date.UTC(2020, 5, 21, 5, 45),
  seconds: 60, phaseSeconds: 20, speedKmS: .085,
  // latitude, longitude, km MSL, tilt from nadir, bearing
  start: Object.freeze([43.23, 2.49, .141617088, 103, 67]),
});
export function dawnFlight(s, seconds) {
  const t = MathUtils.clamp(seconds, 0, DAWN.seconds);
  const ramp = (start, end) => MathUtils.smootherstep(t, start, end);
  const away = ramp(13, 23), back = ramp(28, 38);
  const climb = ramp(36, 51), exit = ramp(51, 60);
  s.dawnCamera = t < DAWN.seconds;
  positionView(s, DAWN.start);
  const travel = Math.max(0, t - 4);
  s.move(0, DAWN.speedKmS * travel / RADIUS);
  s.km += .475 * ramp(4, 13) + climb + .6 * exit;
  s.tilt -= MathUtils.degToRad(13 * ramp(7, 17) + 10 * climb + 10 * exit);
  s.roll = MathUtils.degToRad(29) * (Math.sin(Math.PI * away) - Math.sin(Math.PI * back));
  s.east.applyAxisAngle(s.up, -Math.PI * (away - back));
  s.north.crossVectors(s.up, s.east).normalize();
}

// Keep the Lab camera above the globe DEM, like the ground view in Year.
// The last leg rises above the normal 2 km exploration floor before release.
const CLEARANCE_M = 25;
export function dawnFloor(s, terrain) {
  if (!s.dawnCamera || !s.guided || s.plane) return null;
  return (Math.max(0, terrain.ground(s.up)) + CLEARANCE_M) / 1000;
}
