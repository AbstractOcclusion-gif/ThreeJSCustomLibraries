import {MathUtils} from 'three';
import {RADIUS, direction, eastAt, northAt} from '../navigation.js';

export const vistas = {
  shoreLight: [48.38, -4.59, 14, 26, 131, 10.6],
  landLight: [48.38, -4.59, 12, 35, 38, 10.6],
  oceanLight: [39, -26, 9, 47, 91, 10],
  sunEdge: [39.045, -25.84, 2.2, 93, 70, 7.27],
  morningLight: [38.99, -25.9, 2.04, 89, 74, 7.18],
  brightGaps: [39.01, -25.86, 2.22, 87, 74, 7.12],
  rayDeck: [39, -26, 9.2, 73, 78, 7.85],
  tileCheck: [39, -26, 1800, 0, 45, 9],
  bankOrbit: [39, -26, 225, 0, 45, 9],
  bankLook: [39, -26, 15, 54, 45, 9],
  wideClouds: [39, -26, 88, 0, 45, 9],
  strato: [39, -26, 20, 76, 75, 9],
  puffTop: [39, -26, 5.6, 67, 45, 9],
  horizon8: [40, -37, 430, 59, 258, 9],
  bank8: [41, -42, 340, 62, 136, 9, -14],
  peaks8: [18.8, 84, 3450, 15, 7, 2.1],
};

export function positionView(s, [lat, lon, height, angle, heading, , roll = 0]) {
  s.up.copy(direction(lat, lon));
  s.east.copy(eastAt(s.up)).applyAxisAngle(s.up, -MathUtils.degToRad(heading));
  s.north.crossVectors(s.up, s.east).normalize();
  s.km = height;
  s.tilt = MathUtils.degToRad(angle);
  s.roll = MathUtils.degToRad(roll);
}

export const DURATION = 36;
// The camera follows a great circle in the transported navigation basis.
// Use absolute flight time, so that pausing or changing quality never changes the path.
export function alongClouds(s, time) {
  const f = MathUtils.clamp(time / DURATION, 0, 1);
  positionView(s, vistas.puffTop);
  const amount = MathUtils.smoothstep(f, 0, 0.62) - MathUtils.smoothstep(f, 0.62, 1);
  s.move(0, (42 * f) / RADIUS);
  s.km = 2.26 + 17.74 * (1 - amount) ** 1.85;
  s.tilt = MathUtils.degToRad(75 + 11 * amount - 7 * Math.sin(f * Math.PI * 2));
  s.roll = 0.12 * Math.sin(f * Math.PI * 2);
}

// Begin above the archived Atlantic bank. Follow the same bearing into
// its lit edge, then bank over the top. Absolute time makes replay exact.
export function orbitToBank(s, seconds) {
  const approach = MathUtils.smoothstep(seconds, 0, 38);
  const exit = MathUtils.smoothstep(seconds, 43, 60);
  positionView(s, vistas.morningLight);
  s.km *= Math.exp(Math.log(670 / s.km) * (1 - approach) + Math.log(3.2) * exit);
  s.move(0, ((seconds - 38) * 0.26) / RADIUS);
  s.tilt *= MathUtils.smoothstep(seconds, 9, 39) * (1 - 0.37 * exit);
  s.roll = 0.29 * Math.sin(Math.PI * exit);
}

// A horizontal transect across the edge of the archived Silver lining bank.
// Use the transported tangent at the original vantage, in km.
export function cloudCrossing(s, seconds) {
  positionView(s, vistas.sunEdge);
  s.move(0.72 / RADIUS, (0.16 * seconds - 0.38) / RADIUS);
  s.tilt = MathUtils.degToRad(92 - 7 * MathUtils.smoothstep(seconds, 26, 36));
  s.roll = 0.12 * Math.sin((seconds * Math.PI) / 18);
}

// Flyby's core sits at x=z=0. Approach it heading north, exactly as
// in the reference preset, while the independent Earth sun stays live.
export function flybyPass(s, seconds) {
  positionView(s, [39, -26, 2, 88, 0]);
  s.move(0, (0.16 * seconds - 3.06) / RADIUS);
  s.flybyPass = true;
}

export function alongSun(s, time) {
  const f = MathUtils.clamp(time / DURATION, 0, 1);
  const low = 0.57;
  const u = f < low ? 1 - f / low : (f - low) / (1 - low);
  const climb = MathUtils.smoothstep(u, 0, 1);
  const view = vistas.morningLight;
  positionView(s, view);
  s.move(0, (24 * (f - low)) / RADIUS);
  s.km += (f < low ? 14 : 7) * climb * climb;
  s.tilt -= MathUtils.degToRad(17 * climb);
  s.roll = 0.09 * Math.sin((f - low) * Math.PI * 2);
}

export function alongShadows(s, time) {
  const f = MathUtils.clamp(time / DURATION, 0, 1);
  // Cross the Brittany coast towards the reflection, then bank over the sea.
  positionView(s, vistas.shoreLight);
  s.move(0, ((f - 0.5) * 26) / RADIUS);
  s.km += 5 * Math.cos(f * Math.PI);
  s.tilt += MathUtils.degToRad(23 * (f - 0.5));
  s.roll = 0.09 * Math.sin(f * 2 * Math.PI);
}

export function cloudRun(s) {
  let path = alongClouds,
    duration = DURATION,
    active = false,
    paused = false,
    t = 0;
  return {
    get active() {
      return active;
    },
    get paused() {
      return paused;
    },
    start(route = alongClouds, seconds = DURATION) {
      duration = seconds;
      path = route;
      t = 0;
      paused = false;
      s.guided = active = true;
      path(s, t);
    },
    toggle() {
      paused = !paused;
    },
    stop() {
      active = paused = false;
      s.guided = false;
    },
    advance(dt) {
      if (!active || paused) return;
      t += dt;
      path(s, t);
      if (t >= duration) this.stop();
    },
  };
}

// Pick an opening from space, descend into it, turn back and find it again.
// The clouds move with the wind, so the target moves by the same amount.
export const VISIT = {seconds: 64, descent: 28, turnFrom: 42, turnTo: 52, from: 60, to: 1.75, speed: 0.16, cover: 0.55};
export function visitOpening(up, [east, north]) {
  const speed = Math.hypot(east, north);
  return (s, seconds) => {
    s.up.copy(up);
    s.north.copy(eastAt(up)).multiplyScalar(east).addScaledVector(northAt(up), north);
    if (speed < 0.01) s.north.copy(northAt(up));
    s.north.normalize();
    s.east.crossVectors(s.north, s.up).normalize();
    const f = MathUtils.smootherstep(seconds, 0, VISIT.descent),
      turn = MathUtils.smootherstep(seconds, VISIT.turnFrom, VISIT.turnTo);
    // Out along the wind, then back through the same air.
    const out = Math.max(0, Math.min(seconds, VISIT.turnFrom) - VISIT.descent),
      back = Math.max(0, seconds - VISIT.turnTo);
    s.move(0, (seconds * speed * 0.001 + VISIT.speed * (out - back)) / RADIUS);
    s.km = VISIT.from * Math.pow(VISIT.to / VISIT.from, f);
    s.tilt = MathUtils.degToRad(88 * MathUtils.smootherstep(seconds, 0.45 * VISIT.descent, VISIT.descent + 2));
    s.roll = 0.35 * Math.sin(Math.PI * turn);
    s.east.applyAxisAngle(s.up, Math.PI * turn);
    s.north.crossVectors(s.up, s.east).normalize();
  };
}
