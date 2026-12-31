// What helps a driver keep a fast car on its line, and what the air does to it. Each is off at 0.
// Yaw assist: the car's turn rate is drawn toward the rate its front wheels ask for at this speed, so it neither
// swings its tail out nor ploughs on: it goes where it is pointed. The handbrake lets go of it, for a drift.
// Downforce presses the car on the road as it goes faster; drag holds its top speed. Both grow with speed squared.
const ASSIST_FROM = 2;        // m/s under which the yaw assist stays out: a car at walking pace turns as its wheels say
const ASSIST_WHEELS = 2;      // wheels that must be on the ground for it

// J: the Jolt module. bodies: the body interface. body: the chassis. settings: the vehicle's live settings.
// wheelbase: m between the axles.
export function createAids({J, bodies, body, settings, wheelbase}) {
  const force = new J.Vec3(0, 0, 0), spin = new J.Vec3(0, 0, 0);
  return {
    // Before a physics step of dt s. steerAngle: rad the front wheels are turned (positive to the right).
    // grounded: wheels on the ground. speed: m/s along the chassis. Returns nothing: it acts on the body.
    apply({steerAngle, grounded, speed, handBrake, dt}) {
      const id = body.GetID(), q = body.GetRotation(), x = q.GetX(), y = q.GetY(), z = q.GetZ(), w = q.GetW();
      // The chassis's up and forward, in the world.
      const ux = 2 * (x * y - w * z), uy = 1 - 2 * (x * x + z * z), uz = 2 * (y * z + w * x);
      if (settings.yawAssist > 0 && grounded >= ASSIST_WHEELS && !handBrake && Math.abs(speed) > ASSIST_FROM) {
        const turn = body.GetAngularVelocity(), tx = turn.GetX(), ty = turn.GetY(), tz = turn.GetZ();
        // About its up, turning left is positive; the wheels steer right with a positive angle.
        let wanted = -speed * Math.tan(steerAngle) / wheelbase;
        // Never more than the tyres can hold at this speed.
        if (settings.cornerGrip > 0) { const most = settings.cornerGrip / Math.abs(speed); wanted = Math.max(-most, Math.min(most, wanted)); }
        const change = (wanted - (tx * ux + ty * uy + tz * uz)) * (1 - Math.exp(-settings.yawAssist * dt));
        spin.Set(tx + ux * change, ty + uy * change, tz + uz * change);
        bodies.SetAngularVelocity(id, spin);
      }
      if (settings.downforce > 0 && grounded > 0) {
        const press = -settings.downforce * speed * speed;
        force.Set(ux * press, uy * press, uz * press);
        bodies.AddForce(id, force, J.EActivation_Activate);
      }
      if (settings.drag > 0) {
        const velocity = body.GetLinearVelocity(), vx = velocity.GetX(), vy = velocity.GetY(), vz = velocity.GetZ(), hold = -settings.drag * Math.hypot(vx, vy, vz);
        force.Set(vx * hold, vy * hold, vz * hold);
        bodies.AddForce(id, force, J.EActivation_Activate);
      }
    },
    dispose() { J.destroy(force); J.destroy(spin); },
  };
}
