import {Euler, MathUtils, Quaternion, Vector3} from 'three';
import {STEP} from '../../demo-flyby/physics.mjs';
const {clamp, damp} = MathUtils;
const gravity = 9.81,
  rollRate = 2.45,
  stickToPower = 0.32;
const angles = new Euler(0, 0, 0, 'YXZ');
const delta = new Quaternion(),
  up = new Vector3(),
  right = new Vector3();

export function direct(f) {
  return !!f.freeFlight && !f.auto && !f.hover;
}
function lever(f, input, min, max) {
  if (f.lever == null) f.lever = f.jet ? (f.sim.speed - min) / (max - min) : f.sim.rpm;
  f.lever = clamp(f.lever + (input.throttle || 0) * stickToPower * STEP, 0, 1);
  return f.lever;
}
function readAttitude(f) {
  angles.setFromQuaternion(f.sim.q);
  f.pitch = angles.x;
  f.heading = -angles.y;
  f.bank = -angles.z;
}
// Set neutral elevator once at handover. Biplane owns surface lag, slip,
// stall, propwash and all aerodynamic moments.
export function freeProp(f, stick) {
  const c = f.controls;
  if (f.lever == null) {
    const speed = f.sim.speed;
    const pressure = 0.5 * 1.225 * Math.exp(-f.sim.pos.y / 8900) * 17 * speed * speed;
    const alpha = ((1250 * gravity) / Math.max(pressure, 1) - 0.166) / 4.75;
    const travel =
      0.204 +
      0.22 * (1 - MathUtils.smoothstep(speed, 30, 78)) +
      0.24 * (1 - MathUtils.smoothstep(speed, 31, 48));
    f.neutralPitch = clamp(alpha / travel, -0.08, 0.28);
  }
  c.roll = clamp(stick.x, -1, 1);
  const pitch = clamp(stick.y, -1, 1);
  c.pitch = pitch + f.neutralPitch * (1 - Math.abs(pitch));
  c.yaw = stick.yaw || 0;
  c.power = lever(f, stick);
  c.shear = f.air.shear;
  f.sim.advance(STEP, c, f.air.vel);
  readAttitude(f);
  f.time += STEP;
}
// Integrate the Tomcat in its body frame so crossing vertical never
// reverses elevator or wraps the angular velocity.
export function freeJet(f, stick, limits) {
  const s = f.sim;
  const min = f.contactEnabled ? limits.approach : limits.min;
  if (f.lever == null) {
    s.q.setFromEuler(angles.set(f.path, -f.heading, -f.bank));
    s.elevator = s.aileron = 0;
  }
  const power = lever(f, stick, min, limits.max);
  const fraction = (s.speed - min) / (limits.max - min);
  const thrust = clamp(2 * (power - fraction), -1, 1);
  s.burn = damp(s.burn, MathUtils.smoothstep(power, 0.65, 1), 4.2, STEP);
  s.rpm = damp(s.rpm, 0.24 + 0.76 * power, 3, STEP);
  const accel = thrust * (thrust < 0 ? limits.brake : limits.acceleration) - gravity * Math.sin(f.path);
  s.speed = clamp(s.speed + STEP * accel, min, limits.max);
  s.aileron = damp(s.aileron, clamp(stick.x, -1, 1), 12, STEP);
  s.elevator = damp(s.elevator, clamp(stick.y, -1, 1), 9, STEP);
  up.set(0, 1, 0).applyQuaternion(s.q);
  right.set(1, 0, 0).applyQuaternion(s.q);
  const pitchRate = Math.min(1.05, 165 / s.speed);
  const pull = s.elevator * pitchRate * (s.elevator < 0 ? 0.65 : 1);
  const load = gravity + pull * s.speed;
  s.g = load / gravity;
  const gust = f.air.vel;
  const rate = s.rate;
  rate.x = damp(rate.x, (load - gravity * up.y + 2.2 * gust.dot(up)) / s.speed, 9, STEP);
  const yaw = (stick.yaw || 0) * Math.min(0.32, 38 / s.speed);
  rate.y = damp(rate.y, yaw + (gravity * right.y - 1.7 * gust.dot(right)) / s.speed, 9, STEP);
  rate.z = damp(rate.z, -rollRate * s.aileron - 0.64 * f.air.shear, 10, STEP);
  const w = rate.length();
  if (w > 1e-10) {
    const half = w * STEP * 0.5;
    const k = Math.sin(half) / w;
    s.q.multiply(delta.set(rate.x * k, rate.y * k, rate.z * k, Math.cos(half))).normalize();
  }
  readAttitude(f);
  f.path = f.pitch;
  s.vel.set(0, 0, -s.speed).applyQuaternion(s.q);
  s.pos.addScaledVector(s.vel, STEP);
  f.time += STEP;
}
export function releaseLever(f, min, max) {
  if (f.lever == null) return;
  if (!f.auto) f.aim = clamp(f.sim.speed, min, max);
  f.lever = null;
  if (f.jet) {
    f.sim.rate.x = f.sim.rate.y = 0;
    f.sim.aileron = f.sim.elevator = 0;
  }
}
