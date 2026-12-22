import {MathUtils} from 'three';
import {STEP} from '../../demo-flyby/physics.mjs';
const {clamp, damp, smoothstep} = MathUtils;
export const wrapAngle = (a) => Math.atan2(Math.sin(a), Math.cos(a));

// Leave the inner travel for aiming at a landmark. The outer travel
// commands body roll rate, including past knife-edge and inverted.
export const rollInput = (x) => smoothstep(Math.abs(x), 0.48, 0.68);
const rollSpeed = 2.45;
const g = 9.81;
const maxPath = 1.24;
export function jetAttitude(f, stick, bankLimit, pitchRate, protect) {
  const {sim, air} = f;
  const x = clamp(stick.x, -1, 1);
  const y = clamp(stick.y, -1, 1);
  const free = f.auto ? 0 : rollInput(x);
  const target = f.auto
    ? clamp(2.65 * wrapAngle(f.course - f.heading), -bankLimit, bankLimit)
    : x * bankLimit;
  const error = wrapAngle(target - f.bank);
  if (f.auto && Math.abs(f.bank) <= bankLimit + 1e-6) {
    // Preserve the tuned turn radius and arrival timing on guided routes.
    sim.rate.z = 0;
    f.bank = clamp(damp(f.bank, target, 3.8, STEP) + STEP * 0.64 * air.shear, -bankLimit, bankLimit);
  } else {
    const held = clamp(error * 3.8, -rollSpeed, rollSpeed);
    const request = held * (1 - free) + Math.sign(x) * free * rollSpeed;
    sim.rate.z = damp(sim.rate.z, -request - 0.64 * air.shear, 10, STEP);
    f.bank = wrapAngle(f.bank - sim.rate.z * STEP);
  }
  // Resolve lift along the banked wing normal. Never evaluate tan(bank)
  // at knife-edge. A pull through a roll bends the actual flight path.
  const cos = Math.cos(f.bank),
    sin = Math.sin(f.bank);
  const normal = Math.max(Math.cos(bankLimit), cos);
  const autoLift = g / normal;
  const acro = Math.max(free, smoothstep(Math.abs(f.bank), bankLimit, 1.55));
  const lift = (1 - acro) * autoLift + acro * (g + y * (y > 0 ? 62 : 34));
  const slope = Math.asin(clamp(Math.max(pitchRate, protect) / sim.speed, -0.72, 0.72));
  const assisted = clamp((slope - f.path) * sim.speed * 2.65, -26, 40);
  const pull = assisted * (1 - acro) + acro * (lift * cos - g * Math.cos(f.path));
  const climb = acro ? Math.max(pull, clamp((protect - sim.vel.y) * 2.65, -85, 40)) : pull;
  f.path = clamp(f.path + (STEP * (climb + 2.2 * air.vel.y)) / sim.speed, -maxPath, maxPath);
  const horizontal = sim.speed * Math.cos(f.path);
  const side = air.vel.x * Math.cos(f.heading) + air.vel.z * Math.sin(f.heading);
  f.heading = wrapAngle(f.heading + (STEP * (lift * sin + 1.7 * side)) / horizontal);
  sim.g = lift / g;
  f.pitch = f.path + 0.02 + 0.013 * (sim.g - 1) + air.vel.y * 0.004;
  return horizontal;
}
