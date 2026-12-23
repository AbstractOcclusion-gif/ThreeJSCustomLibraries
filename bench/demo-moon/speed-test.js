import {MathUtils} from 'three';
import {MOON, PLACES} from './body.js';

// The same 40 seconds every time: a fall from orbit to Copernicus, then low and fast across its rays.
const SECONDS = 40,
  FALL = 24,
  FROM_KM = 5000,
  LOW_KM = 4,
  SPEED = 2.2; // km per second at the end
export function createSpeedTest(flight, view) {
  const goal = PLACES.find((p) => p.name === 'Copernicus');
  let run = null;
  return {
    get active() {
      return !!run;
    },
    start(done) {
      flight.put({...goal, km: FROM_KM, tilt: 0});
      run = {time: 0, frames: [], peak: {tiles: 0, triangles: 0, resident: 0}, waiting: 0, uploads: view.relief.stats.uploads, done, last: null};
    },
    stop() {
      run = null;
    },
    step(dt, now) {
      if (run.last !== null) run.frames.push(now - run.last);
      run.last = now;
      run.time += dt;
      const fall = MathUtils.smootherstep(run.time, 0, FALL);
      flight.clearance = Math.exp(MathUtils.lerp(Math.log(FROM_KM), Math.log(LOW_KM), fall));
      flight.tilt = goal.tilt * MathUtils.smoothstep(run.time, 6, FALL) * 1.1;
      flight.settle();
      if (run.time > FALL - 4) flight.move(0, (SPEED * dt) / MOON.radius);
    },
    record(stats) {
      for (const k in run.peak) run.peak[k] = Math.max(run.peak[k], stats[k]);
      if (stats.queue) run.waiting++;
      if (run.time < SECONDS) return;
      const t = run.frames.sort((a, b) => a - b),
        at = (p) => t[Math.min(t.length - 1, Math.floor(p * t.length))];
      const {done} = run;
      const result = {
        fps: (1000 * t.length) / t.reduce((a, b) => a + b, 0),
        p95: at(0.95),
        worst: t.at(-1),
        stalls: t.filter((ms) => ms > 50).length,
        frames: t.length,
        loading: run.waiting / t.length,
        uploads: view.relief.stats.uploads - run.uploads,
        ...run.peak,
      };
      run = null;
      done(result);
    },
  };
}
