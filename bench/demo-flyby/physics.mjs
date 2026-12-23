import {Vector3 as V, Quaternion as Q, MathUtils as M} from 'three';
const {clamp, smoothstep, damp} = M;
const MASS = 1250,
  AREA = 17,
  G = 9.81,
  POWER = 390000,
  CD0 = 0.033,
  CL0 = 0.166,
  SLOPE = 4.75;
const inertia = new V(2350, 3700, 1950);
const X = new V(1, 0, 0),
  Y = new V(0, 1, 0),
  Z = new V(0, 0, 1);
export const STEP = 1 / 120;
// Right-handed body frame: +X starboard, +Y up, -Z forward.
// Forces in N, torques in Nm, body angular rates in radians/s.
export class Biplane {
  constructor() {
    this.q = new Q();
    this.pos = new V();
    this.vel = new V();
    this.rate = new V();
    this.stepQ = new Q();
    this.inv = new Q();
    this.air = new V();
    this.force = new V();
    this.torque = new V();
    this.momentum = new V();
    this.gyro = new V();
    this.reset(new V(0, 1460, 3060), new V());
  }
  reset(start, wind, speed = 92) {
    this.q.identity();
    this.pos.copy(start);
    this.vel.set(0, 0, -speed).add(wind);
    this.rate.set(0, 0, 0);
    this.speed = speed;
    this.g = 1;
    this.alpha = 0;
    this.slip = 0;
    this.stall = false;
    this.loss = 0;
    this.buffet = 0;
    this.time = 0;
    this.aileron = this.elevator = this.rudder = 0;
    this.rpm = 0.65;
  }
  advance(dt, input, wind) {
    this.time += dt;
    const v = this.air.copy(this.vel).sub(wind).applyQuaternion(this.inv.copy(this.q).invert());
    const speed = (this.speed = Math.max(0.01, v.length()));
    const rho = 1.225 * Math.exp(-Math.max(0, this.pos.y) / 8900);
    const qs = 0.5 * rho * speed * speed * AREA;
    const alpha = (this.alpha = Math.atan2(-v.y, -v.z));
    const beta = (this.slip = Math.asin(clamp(v.x / speed, -1, 1)));
    const abs = Math.abs(alpha);
    const critical = alpha >= 0 ? 0.276 : 0.3;
    this.stall = abs > critical - (this.stall ? 0.045 : 0);
    this.loss = damp(this.loss, this.stall ? 1 : 0, this.stall ? 8 : 3.2, dt);
    const separated = Math.max(this.loss, smoothstep(abs, critical, critical + 0.095));
    this.buffet = smoothstep(abs, critical - 0.08, critical + 0.03);
    this.elevator = damp(this.elevator, input.pitch, 9, dt);
    this.aileron = damp(this.aileron, input.roll, 12, dt);
    this.rudder = damp(this.rudder, input.yaw, 8, dt);
    this.rpm = damp(this.rpm, input.power, 2.4, dt);
    const thrust =
      ((input.jet ? POWER * 3.4 : POWER) * this.rpm * Math.exp(-Math.max(0, this.pos.y - 1460) / 14000)) /
      Math.hypot(speed, 34);
    const liftCoefficient = M.lerp(CL0 + SLOPE * clamp(alpha, -0.31, 0.284), 0.67 * Math.sin(2 * alpha), separated);
    const cl = liftCoefficient * (1 - 0.65 * Math.sin(beta) ** 2);
    const cd =
      CD0 +
      0.062 * cl * cl +
      0.36 * Math.sin(beta) ** 2 +
      separated * (0.15 + 1.05 * Math.sin(alpha) ** 2) +
      0.016 * Math.abs(this.aileron);
    const lift = cl * qs,
      drag = cd * qs,
      planeSpeed = Math.max(0.01, Math.hypot(v.y, v.z));
    const F = this.force.copy(v).multiplyScalar(-drag / speed);
    F.x -= qs * 0.69 * Math.sin(beta);
    F.y -= (lift * v.z) / planeSpeed;
    F.z += (lift * v.y) / planeSpeed - thrust;
    this.g = F.y / (MASS * G);
    F.applyQuaternion(this.q);
    F.y -= MASS * G;
    this.vel.addScaledVector(F, dt / MASS);
    this.pos.addScaledVector(this.vel, dt);
    // Static stability, control derivatives, dynamic pressure, rate damping and propwash.
    const omega = this.rate,
      authority = qs + thrust * 0.92;
    const speedRatio = speed / 92;
    const damping = Math.max(0.12, speedRatio) + 0.05 * this.rpm;
    const elevatorTravel = 0.204 + 0.22 * (1 - smoothstep(speed, 30, 78)) + 0.24 * (1 - smoothstep(speed, 31, 48));
    const pitchInput = this.elevator * elevatorTravel;
    const flow = 1 - 0.5 * separated;
    const dive = clamp(alpha, -0.8, 0.8);
    const buffet = this.buffet;
    const noseDrop = 0.092 * separated * Math.sign(alpha);
    const pitchMoment =
      1.65 * (authority * pitchInput * flow - qs * (dive + noseDrop)) - inertia.x * 5.25 * damping * omega.x;
    const yawMoment =
      qs * (-1.16 * beta + 0.024 * this.aileron) + authority * 0.17 * this.rudder - inertia.y * 3.4 * damping * omega.y;
    const rollMoment =
      authority * (-0.382 * this.aileron * flow) +
      qs * (0.29 * beta + input.shear * 0.048 + buffet * 0.045 * Math.sin(this.time * 9.1) + this.loss * 0.085) -
      inertia.z * 6.4 * damping * omega.z;
    this.torque.set(pitchMoment, yawMoment, rollMoment);
    this.gyro.crossVectors(omega, this.momentum.copy(omega).multiply(inertia));
    this.torque.sub(this.gyro).divide(inertia);
    omega.addScaledVector(this.torque, dt);
    const angle = omega.length() * dt;
    if (angle > 1e-10) {
      const scale = (Math.sin(angle / 2) * dt) / angle;
      this.q
        .multiply(this.stepQ.set(omega.x * scale, omega.y * scale, omega.z * scale, Math.cos(angle / 2)))
        .normalize();
    }
  }
}
