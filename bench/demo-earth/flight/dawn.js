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

// Both night views use the same preset, UTC, pitch and scripted climb.
// The rural control is in the Cévennes, well away from Toulouse.
export function nightClimb(lat,lon) {
  return (s,seconds)=>{
    const t=MathUtils.clamp(seconds,0,DAWN.seconds);
    const ramp=(a,b)=>MathUtils.smootherstep(t,a,b);
    s.dawnCamera=t<DAWN.seconds;
    const rise=ramp(12,39),high=ramp(36,60);
    positionView(s,[lat,lon,1.02+3.45*rise+11.1*high,108-84*rise-23*high,46+36*ramp(2,22)]);
    s.move(0,.039*t/RADIUS);
  };
}
export function ridgeFlight(s,seconds) {
  const t=MathUtils.clamp(seconds,0,DAWN.seconds);
  const ramp=(a,b)=>MathUtils.smootherstep(t,a,b);
  s.dawnCamera=t<DAWN.seconds;
  positionView(s,[43.468,2.699,.56-.17*ramp(0,18)+.36*ramp(30,48)+1.55*ramp(48,60),
    81+11*ramp(1,20)-27*ramp(30,60),68-92*ramp(20,41)]);
  s.move(0,.069*t/RADIUS);
}
