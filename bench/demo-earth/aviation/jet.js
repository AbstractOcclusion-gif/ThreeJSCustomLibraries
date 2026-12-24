import {direct, freeJet, releaseLever} from './free-flight.js';
import {jetAttitude} from './handling.js';
import {Euler, MathUtils} from 'three';
import {STEP} from '../../demo-flyby/physics.mjs';
const {clamp, damp, smoothstep} = MathUtils;
const attitude = new Euler(0, 0, 0, 'YXZ');
export const limits = {
  min: 90,
  approach: 75, // manual final, below the 88 m/s landing gear limit
  max: 500,
  initial: 150,
  ceiling: 18000,
  cruise: 16000,
  throttle: 65,
  acceleration: 28,
  brake: 34,
};
const bankLimit = 1.32;

// An assisted, coordinated-turn flight model for scenery streaming studies.
// Keep the host's moving frame, terrain guard and fixed-step state contract.
export function stepJet(f, stick) {
  const sim = f.sim;
  f.air.step(sim, STEP, f.time);
  if (direct(f)) return freeJet(f, stick, limits);
  releaseLever(f, f.contactEnabled ? limits.approach : limits.min, limits.max);
  const error = f.aim - sim.speed;
  const boost = Math.max(smoothstep(f.aim, 235, 425), smoothstep(error, 6, 40));
  sim.burn = damp(sim.burn, boost, 4.2, STEP);
  const acceleration = clamp(error * 1.35, -limits.brake, limits.acceleration * (0.56 + 0.44 * sim.burn));
  sim.speed = clamp(
    sim.speed + acceleration * STEP,
    f.contactEnabled ? limits.approach : limits.min,
    limits.max,
  );
  sim.rpm = damp(
    sim.rpm,
    clamp(0.24 + (0.54 * sim.speed) / limits.max + (0.4 * acceleration) / limits.acceleration, 0.15, 1),
    3,
    STEP,
  );
  const pitchRate = f.auto ? clamp(0.65 * (f.alt - sim.pos.y), -65, 90) : stick.y * sim.speed * 0.66;
  const protect = f.contactEnabled ? -sim.speed : clamp((f.floor + 35 - sim.pos.y) * 1.25, -sim.speed, 90);
  const horizontal = jetAttitude(f, stick, bankLimit, pitchRate, protect);
  sim.vel.set(
    horizontal * Math.sin(f.heading),
    sim.speed * Math.sin(f.path),
    -horizontal * Math.cos(f.heading),
  );
  sim.pos.addScaledVector(sim.vel, STEP);
  sim.q.setFromEuler(attitude.set(f.pitch, -f.heading, -f.bank));
  f.time += STEP;
}
