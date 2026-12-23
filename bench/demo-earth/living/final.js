import {Euler, MathUtils} from 'three';
import {strip} from '../../demo-flyby/airfield.js';

const {clamp, smoothstep} = MathUtils;
const threshold = strip.z + strip.length / 2;
const glide = 0.052,
  flareHeight = 3.5,
  approachSeconds = 5;
// Fly a short final using only the ordinary control surfaces and throttle.
// The wheels must still meet the contact solver's sink, drift and bank limits.
export function shortFinal(sim, landing, jet) {
  const speed = jet ? 58 : 42,
    sink = speed * glide;
  const angles = new Euler(0, 0, 0, 'YXZ');
  const idle = jet ? 0.035 : 0.09;
  const incidence = (v) => clamp((1180 / (v * v) - 0.166) / 4.75, -0.025, 0.16);
  const controlRange = (v) => 0.204 + 0.22 * (1 - smoothstep(v, 30, 78)) + 0.24 * (1 - smoothstep(v, 31, 48));
  sim.pos.set(strip.x, strip.y + landing.height + sink * approachSeconds, threshold - 35);
  sim.q.setFromEuler(angles.set(incidence(speed) - glide, 0, 0));
  sim.vel.set(0, -sink, -speed);
  sim.speed = speed;
  sim.elevator = incidence(speed) / controlRange(speed);
  sim.rpm = idle;
  return (input) => {
    angles.setFromQuaternion(sim.q, 'YXZ');
    const height = landing.gap(),
      v = Math.max(sim.speed, 30);
    const target = -MathUtils.lerp(1.05, sink, smoothstep(height, 0, flareHeight));
    const trim = incidence(v);
    const desired = trim + target / v + 0.027 * (target - sim.vel.y);
    input.pitch = clamp(trim / controlRange(v) + 2.25 * (desired - angles.x) - 0.4 * sim.rate.x, -0.52, 0.68);
    const bank = clamp(0.015 * (sim.pos.x - strip.x) + 0.05 * sim.vel.x, -0.19, 0.19) * smoothstep(height, 1, 5);
    input.roll = clamp(1.5 * (angles.z - bank) + 0.26 * sim.rate.z, -0.55, 0.55);
    input.yaw = clamp(angles.y * 0.4 + 0.16 * sim.rate.y, -0.32, 0.32);
    input.power = clamp(idle + 0.042 * (speed - v), 0, 0.34) * smoothstep(height, 0.5, flareHeight);
  };
}
