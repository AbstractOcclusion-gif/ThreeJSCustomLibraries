import * as T from 'three';

// Fly-by-wire velocity control. A centred stick and half collective hold
// station. Inertia, gust response, bank and turn rate vary by vehicle.
export function makeHoverPilot() {
  const angles = new T.Euler(0, 0, 0, 'YXZ'),
    target = new T.Vector3(), gust = new T.Vector3();
  const {damp, clamp} = T.MathUtils;
  let heading = 0,
    pitch = 0,
    roll = 0;
  function align(sim) {
    angles.setFromQuaternion(sim.q, 'YXZ');
    heading = angles.y;
    pitch = angles.x;
    roll = angles.z;
  }
  return {
    align,
    reset(sim) {
      align(sim);
      pitch = angles.x;
      roll = angles.z;
      sim.vel.setScalar(0);
      sim.rate.setScalar(0);
      sim.speed = sim.buffet = sim.alpha = sim.loss = 0;
      sim.stall = false;
    },
    advance(sim, dt, input, air, craft, trial) {
      // lift: how quickly the vertical speed follows the stick, per second.
      const {turn, bank, speed, response, climb, drift, lift = response} = craft;
      const axis = input.power * 2 - 1;
      const vertical = Math.abs(axis) < 0.06 ? 0 : (Math.sign(axis) * (Math.abs(axis) - 0.06)) / 0.94;
      const forward = trial ? trial.forward : input.pitch;
      const lateral = input.strafe && !trial ? input.roll * speed * 0.52 : 0;
      const yawRate = (input.yaw - (input.strafe ? 0 : input.roll)) * turn;
      heading += yawRate * dt;
      const tilt = trial?.tilt ?? -forward * bank * 0.65;
      const lean = trial?.lean ?? -input.roll * bank;
      const nextPitch = damp(pitch, tilt, response * 2.2, dt),
        nextRoll = damp(roll, lean, response * 2.2, dt);
      sim.rate.set((nextPitch - pitch) / dt, yawRate, (nextRoll - roll) / dt);
      pitch = nextPitch;
      roll = nextRoll;
      sim.q.setFromEuler(angles.set(pitch, heading, roll, 'YXZ'));
      const scale =
        input.precision && !trial ? 0.13 + 0.87 * Math.pow(Math.max(Math.abs(forward), Math.abs(input.roll)), 3) : 1;
      const horizontal = scale * speed * forward * (forward < 0 ? 0.45 : 1);
      const sin = Math.sin(heading),
        cos = Math.cos(heading);
      target.set(
        -sin * horizontal + cos * lateral * scale,
        trial?.drop ?? vertical * (input.precision ? Math.min(climb, 4.4) : climb),
        -cos * horizontal - sin * lateral * scale,
      );
      if (!trial && !input.precision) target.addScaledVector(gust.subVectors(air.vel, air.mean), drift);
      const oldY = sim.vel.y;
      // A landing trial keeps the single response it was tuned with.
      const follow = 1 - Math.exp(-response * dt),
        rise = trial ? follow : 1 - Math.exp(-lift * dt);
      sim.vel.x += (target.x - sim.vel.x) * follow;
      sim.vel.y += (target.y - sim.vel.y) * rise;
      sim.vel.z += (target.z - sim.vel.z) * follow;
      sim.pos.addScaledVector(sim.vel, dt);
      sim.g = 1 + (sim.vel.y - oldY) / (dt * 9.81);
      sim.rpm = damp(sim.rpm, clamp(0.42 + Math.abs(forward) * 0.3 + Math.max(0, vertical) * 0.27, 0, 1), 3, dt);
      sim.time += dt;
      sim.speed = sim.vel.length();
      sim.alpha = 0;
      sim.buffet = 0;
      sim.stall = false;
    },
  };
}
