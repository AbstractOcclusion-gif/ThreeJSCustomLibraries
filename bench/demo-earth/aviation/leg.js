import {direct, freeProp, releaseLever} from './free-flight.js';
import {rollInput} from './handling.js';
import {FlightAir} from './turbulence.js';
import {Euler, MathUtils, Vector3} from 'three';
import {Biplane, STEP} from '../../demo-flyby/physics.mjs';
import {routes} from '../horizon/route.js';
import {nav} from '../navigation.js';
import {surveyBasis} from '../horizon/basis.js';
import {frame} from '../inland/field.js';
const {clamp, lerp} = MathUtils;
export const basis = frame(surveyBasis);
const speed = 56,
  track = [],
  endX = 275;
const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const state = nav();
function station(x, z, alt) {
  const prev = track.at(-1),
    p = {x, z, alt};
  p.d = prev ? prev.d + distance(prev, p) : 0;
  track.push(p);
}
// Follow the surveyed south bank, then cross the D52 deck eastbound.
for (let t = 413; t <= 673; t += 2) {
  routes.returnValley[0](state, t);
  const {x, z} = basis.point(state.up);
  station(x, z, state.km * 1000 + 12);
}
station(-751, -144, 428);
station(-4, -162, 422);
station(endX, -54, 423);
export const length = track.at(-1).d;
function atX(x) {
  let a = 0,
    b = track.length - 1;
  while (a + 1 < b) {
    const m = (a + b) >> 1;
    if (track[m].x > x) b = m;
    else a = m;
  }
  const p = track[a],
    q = track[b],
    t = clamp((x - p.x) / (q.x - p.x), 0, 1);
  return {x, z: lerp(p.z, q.z, t), alt: lerp(p.alt, q.alt, t), d: lerp(p.d, q.d, t)};
}
const wind = new Vector3();
const angle = new Euler(0, 0, 0, 'YXZ');
export const stepProp = (f, stick) => f.step(stick);
export class Leg {
  constructor(full = true) {
    this.sim = new Biplane();
    this.air = new FlightAir();
    this.controls = {pitch: 0, roll: 0, yaw: 0, power: 0.28, shear: 0};
    this.start = full ? track[0].x : -2330;
    this.aim = speed;
    this.auto = true;
    this.bank = this.heading = this.pitch = this.time = this.lag = 0;
    this.reset(this.start);
  }
  reset(x) {
    const p = atX(x),
      sim = this.sim;
    const a = atX(x + 300);
    this.heading = Math.atan2(a.x - x, p.z - a.z);
    this.bank = 0;
    this.pitch = 0.045;
    this.climb = 0;
    this.air.clear();
    sim.reset(new Vector3(x, p.alt, p.z), wind, this.aim);
    sim.vel.set(Math.sin(this.heading) * this.aim, 0, -Math.cos(this.heading) * this.aim);
    sim.q.setFromEuler(angle.set(this.pitch, -this.heading, 0));
    sim.rpm = 0.28;
    sim.elevator = 0.145;
    this.block = '';
    this.auto = true;
    this.lag = 0;
    this.lever = this.flybyRig = null;
    this.arrived = false;
    this.read();
  }
  read() {
    const p = this.sim.pos,
      near = atX(p.x);
    this.remaining = length - near.d;
    this.cross = p.z - near.z;
    this.course = Math.atan2(320, p.z - atX(p.x + 320).z);
    this.alt = near.alt;
  }
  get contactEnabled() {
    return (
      !!this.contact &&
      !this.auto &&
      !this.monitor &&
      !this.high &&
      !this.aboveTerrain &&
      !this.orbit &&
      !this.orbitTarget
    );
  }
  integrate(dt, stick, floor, step) {
    // The survey envelope includes obstacles ahead. Use it for broad phase only
    // in manual flight. Stop on the first physical hit, even on a long frame.
    const near = this.contactEnabled && this.sim.pos.y <= floor + this.sim.speed * dt + 16;
    if (near && !this.contact.prepare(this)) {
      this.block = 'Surface loading · Hold';
      this.lag = 0;
      return false;
    }
    this.lag += dt;
    while (this.lag + 1e-8 >= STEP) {
      step(this, stick);
      this.lag -= STEP;
      if (near && this.contact.check(this)) {
        this.lag = 0;
        break;
      }
    }
    return true;
  }
  step(stick) {
    const sim = this.sim,
      p = sim.pos,
      c = this.controls;
    this.air.step(sim, STEP, this.time);
    if (direct(this)) return freeProp(this, stick);
    releaseLever(this, 45, 68);
    angle.setFromQuaternion(sim.q, 'YXZ');
    this.bank = -angle.z;
    this.pitch = angle.x;
    this.heading = -angle.y;
    const forward = Math.atan2(sim.vel.x, -sim.vel.z);
    const ahead = this.stream ? null : atX(p.x + 315);
    const bearing = this.stream ? this.course : Math.atan2(315, p.z - ahead.z);
    const targetBank = this.auto ? clamp(wrap(bearing - forward) * 1.95, -0.62, 0.62) : stick.x * 0.82;
    const target = this.stream ? this.alt : atX(p.x + 90).alt;
    let vert = this.auto ? clamp((target - p.y) * 0.48, -6, 6) : stick.y * 10;
    if (this.stream && !this.contactEnabled)
      vert = Math.max(vert, clamp((this.floor + 18 - p.y) * 0.45, -10, 7));
    // Match the Flyby lift curve and induced drag, accounting for air density and bank.
    const dynamic = 0.5 * 1.225 * Math.exp(-p.y / 8900) * 17 * sim.speed ** 2;
    const free = this.auto ? 0 : rollInput(stick.x);
    const liftFactor = lerp(Math.max(0.55, Math.cos(this.bank)), 1, free);
    const cl = (1250 * 9.81) / Math.max(1, dynamic * liftFactor);
    const trim = (cl - 0.166) / 4.75;
    const climb = Math.atan2(sim.vel.y, Math.hypot(sim.vel.x, sim.vel.z));
    const desired = clamp(trim + 0.029 * (vert - sim.vel.y) + climb, -0.16, 0.27);
    c.roll = clamp(2.35 * wrap(targetBank - this.bank) + 0.44 * sim.rate.z, -1, 1);
    c.pitch = clamp(trim * 3.1 + 2.35 * (desired - this.pitch) - 0.39 * sim.rate.x, -0.8, 0.88);
    c.yaw = clamp(-0.08 * this.bank, -0.25, 0.25);
    c.power = clamp(
      ((dynamic * (0.033 + 0.062 * cl * cl) + 1250 * 9.81 * Math.sin(climb)) * Math.hypot(sim.speed, 34)) /
        390000 +
        0.085 * (this.aim - sim.speed),
      0.08,
      0.94,
    );
    const acro = Math.max(free, MathUtils.smoothstep(Math.abs(this.bank), 1.1, 1.55));
    c.roll = lerp(c.roll, clamp(stick.x * 1.15, -1, 1), free);
    const elevator = (this.auto ? 0 : stick.y) + clamp(trim * 3.1, 0, 0.4) * Math.cos(this.bank);
    c.pitch = lerp(c.pitch, clamp(elevator, -1, 1), acro);
    c.yaw *= 1 - acro;
    c.shear = this.air.shear;
    sim.advance(STEP, c, this.air.vel);
    this.time += STEP;
  }
  advance(dt, stick, core) {
    if (this.arrived || this.contact?.pending) return;
    if (Math.abs(stick.x) + Math.abs(stick.y) + Math.abs(stick.yaw || 0) > 0.03) this.auto = false;
    if (!direct(this)) this.aim = clamp(this.aim + stick.throttle * dt * 9, 45, 68);
    const sim = this.sim,
      p = sim.pos;
    const ahead = core.maximum(p.x + sim.vel.x * 0.8, p.z + sim.vel.z * 0.8, 24);
    const under = core.maximum(p.x, p.z, 24);
    if (!Number.isFinite(under + ahead)) {
      this.block = 'Coverage';
      this.lag = 0;
      return;
    }
    this.block = '';
    const bottom = Math.max(under, ahead) + 30;
    if (!this.integrate(Math.min(0.25, dt), stick, bottom, stepProp)) return;
    if (this.contact?.pending) return;
    if (!this.contactEnabled && p.y < bottom) {
      p.y = bottom;
      sim.vel.y = Math.max(0, sim.vel.y);
      this.block = 'Terrain';
    }
    if (p.y > 1350) {
      p.y = 1350;
      sim.vel.y = Math.min(0, sim.vel.y);
      this.block = 'Ceiling';
    }
    this.read();
    if (p.x >= endX && Math.abs(this.cross) < 300) this.arrived = true;
  }
  rejoin() {
    const x = clamp(this.sim.pos.x, this.start, endX - 550);
    this.reset(x);
  }
}
