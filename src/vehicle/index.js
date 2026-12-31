// Wheeled vehicle on Jolt's VehicleConstraint: suspension, tyres, engine, gearbox and differentials come from Jolt; this
// sets up a four-wheeled layout, turns throttle / steer / handbrake into driver input and reads the wheels back for
// drawing. No model, camera or input device. The host owns the chassis body (any Jolt rigid body whose local +Z is
// forward and +Y is up) and steps the physics system; call update(input) before each step.
// Hooks, so the vehicle needs no other module: subscribe(listener) hears what the wheels do to the ground
// ('vehicle:track'), for a host that has ground to mark, grass to bend or water to splash; waterLevelAt(x, z), when
// the host has water, makes the vehicle wade: drag on the body and an engine that drowns. Without them it just drives.
// How it is driven is in the files beside this one: steering.js (the stick's curve, its rate, and the lock a speed
// allows), aids.js (yaw assist, downforce, drag) and pedals.js (a driver's feet: progressive throttle, reverse, hill
// hold). The settings of those are live: vehicle.set(name, value). VEHICLE_PRESETS holds whole set-ups.
import {FIXED_STEP_DEFAULTS} from '../core/fixed-step.js';
import {createSteering} from './steering.js';
import {createAids} from './aids.js';

export {createPedals, PEDAL_DEFAULTS} from './pedals.js';
export const VEHICLE_DEFAULTS = Object.freeze({
  halfTrack: .9,          // m, wheel centre to the chassis centreline
  frontAxle: 1.3,         // m, front axle ahead of the chassis centre
  rearAxle: -1.3,         // m, rear axle (negative = behind the centre)
  suspensionMount: -.1,   // m, height of the suspension mounts relative to the chassis centre
  suspensionMin: .2,      // m, suspension length fully compressed
  suspensionMax: .5,      // m, suspension length fully extended
  suspensionFrequency: 1.5, // Hz, spring stiffness (higher = stiffer)
  suspensionDamping: .5,  // 0..1, how fast the body stops bouncing
  wheelRadius: .4,        // m
  wheelWidth: .3,         // m
  maxSteerDegrees: 32,    // front wheels at full lock
  steerFadeSpeed: 12,     // m/s at which full steer input gives half lock: keeps it from spinning out at speed; 0 = off
  cornerGrip: 0,          // m/s2 sideways the tyres hold in a curve: lock at speed is limited to it, in place of the fade above; 0 = off
  steerCurve: 1,          // power applied to the steer input: 1 = straight, more = finer around the centre
  steerRate: 0,           // 1/s: full lock per second the wheels turn away from the centre; 0 = at once
  steerReturn: 0,         // 1/s: and back toward it; 0 = at once
  yawAssist: 0,           // 1/s: how fast the car's turn rate is drawn to what its wheels ask (the handbrake releases it); 0 = off
  downforce: 0,           // N per (m/s)^2 pressing the car on the road while a wheel touches it
  drag: 0,                // N per (m/s)^2 of air against it: with the engine, its top speed
  engineTorque: 500,      // N m at the crank
  brakeTorque: 2500,      // N m per wheel
  coastBrake: .12,        // share of the brakes applied with the throttle released: the car slows and stops by itself
  grip: 1,                // tyre friction against Jolt's road-tyre curves (1): higher slides and drifts less
  rearGrip: 1,            // the rear tyres' grip against the front ones': over 1 the tail stays behind (understeer)
  handBrakeTorque: 5000,  // N m on each rear wheel
  antiRollStiffness: 2000, // N/m, resists body roll in turns; 0 = no anti-roll bars
  maxRollDegrees: 55,     // the body is not allowed to pitch or roll further: keeps it on its wheels
  fourWheelDrive: 1,      // 1 = all four wheels driven, 0 = rear wheels only
  trackSpacing: .25,      // m a wheel rolls on the ground between two 'vehicle:track' events
  landGap: 1,             // m of ground a wheel must miss for its next contact to count as a landing, not a bounce
  wadeDraft: 1.2,         // m of water over the wheel bottoms at which the body takes the full drag
  wadeDrag: 2600,         // N per (m/s)^2 at full draft: full throttle then holds about 2 m/s
  floodFrom: 1,           // m of water over the wheel bottoms where the engine starts to drown
  floodTo: 1.5,           // m where it has died
});
// The settings a host may change while it drives, with their ranges, for vehicle.set() and for a panel.
const field = (label, min, max, step) => Object.freeze({label, min, max, step});
export const VEHICLE_FIELDS = Object.freeze({
  steerFadeSpeed: field('Lock fades by · m/s', 0, 60, .5), cornerGrip: field('Lock limited to · m/s2', 0, 40, .5),
  steerCurve: field('Stick curve', 1, 3, .05), steerRate: field('Steering speed · 1/s', 0, 20, .1), steerReturn: field('Steering return · 1/s', 0, 20, .1),
  yawAssist: field('Yaw assist · 1/s', 0, 30, .5), downforce: field('Downforce · N per (m/s)2', 0, 20, .1), drag: field('Drag · N per (m/s)2', 0, 5, .01),
  engineTorque: field('Engine torque · N m', 50, 3000, 10), coastBrake: field('Coasting brake', 0, 1, .01),
});
// Whole set-ups, to spread into createVehicle's options. offRoad is the tool's defaults: the 4x4 of the vehicle page.
// road: a light rear-driven road car with a driver's aids. race: a car for a circuit, quick, planted and forgiving.
export const VEHICLE_PRESETS = Object.freeze({
  offRoad: Object.freeze({}),
  road: Object.freeze({fourWheelDrive: 0, engineTorque: 320, grip: 1.5, rearGrip: 1.1, cornerGrip: 8, steerCurve: 1.5, steerRate: 2.5, steerReturn: 5,
    yawAssist: 4, suspensionFrequency: 1.65, suspensionDamping: .75, antiRollStiffness: 2800, coastBrake: .055, brakeTorque: 1750, drag: .5}),
  race: Object.freeze({fourWheelDrive: 0, engineTorque: 820, grip: 2.2, rearGrip: 1.15, cornerGrip: 15, maxSteerDegrees: 30, steerCurve: 1.7, steerRate: 2.6,
    steerReturn: 6, yawAssist: 8, downforce: 2.4, drag: .62, suspensionFrequency: 2.6, suspensionDamping: .8, antiRollStiffness: 12000, coastBrake: .03,
    brakeTorque: 3800, handBrakeTorque: 6000}),
});
// m/s. Rolling faster than this against the requested direction means brake first, then change direction.
const DIRECTION_CHANGE_SPEED = .5;
// Share of the wheel width rounded off in the ground sweep, so a tyre rolls over small edges instead of catching them.
const TYRE_ROUNDING = .05;
const WHEELS = Object.freeze(['frontLeft', 'frontRight', 'rearLeft', 'rearRight']);
// Jolt's default tyre curves as [slip, friction] points: along the wheel (slip ratio) and across it (slip angle, degrees).
const TYRE = Object.freeze({along: [[0, 0], [.06, 1.2], [.2, 1]], across: [[0, 0], [3, 1.2], [20, 1]]});

const smoothstep = (value, from, to) => { const t = Math.min(1, Math.max(0, (value - from) / (to - from))); return t * t * (3 - 2 * t); };

export function createVehicle({J, jolt, body, layer, waterLevelAt, transmission, ...options} = {}) {
  if (!J || !jolt || !body || !Number.isInteger(layer)) throw Error('Vehicle needs J (the Jolt module), jolt (its JoltInterface), body (the chassis Jolt body) and the object layer its wheels collide as');
  const unknown = Object.keys(options).filter(key => !(key in VEHICLE_DEFAULTS));
  if (unknown.length) throw Error('Unknown vehicle option: ' + unknown.join(', '));
  const o = {...VEHICLE_DEFAULTS, ...options};
  for (const [key, value] of Object.entries(o)) if (!Number.isFinite(value)) throw Error(`Vehicle ${key} must be finite`);
  if (!(o.suspensionMax > o.suspensionMin && o.suspensionMin > 0 && o.wheelRadius > 0 && o.wheelWidth > 0 && o.frontAxle > o.rearAxle)) throw Error('Vehicle suspension, wheel or axle sizes are inconsistent');

  if (transmission) {
    const {upRPM, downRPM, switchTime} = transmission;
    if (![upRPM, downRPM, switchTime].every(Number.isFinite) || !(upRPM > downRPM && downRPM > 0 && switchTime >= 0))
      throw Error('Invalid transmission shift settings');
  }
  const system = jolt.GetPhysicsSystem(), bodies = system.GetBodyInterface(), vector = new J.Vec3(0, 0, 0);
  const place = new J.RVec3(0, 0, 0), facing = new J.Quat(0, 0, 0, 1);
  const settings = new J.VehicleConstraintSettings();
  settings.mMaxPitchRollAngle = o.maxRollDegrees * Math.PI / 180;
  settings.mWheels.clear();
  // +X is the vehicle's left when it faces +Z with +Y up.
  for (const [x, z, steers] of [[o.halfTrack, o.frontAxle, true], [-o.halfTrack, o.frontAxle, true], [o.halfTrack, o.rearAxle, false], [-o.halfTrack, o.rearAxle, false]]) {
    const wheel = new J.WheelSettingsWV();
    vector.Set(x, o.suspensionMount, z);
    wheel.mPosition = vector;
    wheel.mRadius = o.wheelRadius;
    wheel.mWidth = o.wheelWidth;
    wheel.mSuspensionMinLength = o.suspensionMin;
    wheel.mSuspensionMaxLength = o.suspensionMax;
    wheel.mSuspensionSpring.mFrequency = o.suspensionFrequency;
    wheel.mSuspensionSpring.mDamping = o.suspensionDamping;
    wheel.mMaxSteerAngle = steers ? o.maxSteerDegrees * Math.PI / 180 : 0;
    wheel.mMaxBrakeTorque = o.brakeTorque;
    for (const [curve, points] of [[wheel.mLongitudinalFriction, TYRE.along], [wheel.mLateralFriction, TYRE.across]]) {
      curve.Clear();
      for (const [slip, friction] of points) curve.AddPoint(slip, friction * o.grip * (steers ? 1 : o.rearGrip));
    }
    wheel.mMaxHandBrakeTorque = steers ? 0 : o.handBrakeTorque;
    settings.mWheels.push_back(wheel);
  }
  const control = new J.WheeledVehicleControllerSettings();
  control.mEngine.mMaxTorque = o.engineTorque;
  if (transmission) {
    const box = control.mTransmission;
    box.mShiftUpRPM = transmission.upRPM;
    box.mShiftDownRPM = transmission.downRPM;
    box.mSwitchTime = transmission.switchTime;
  }
  control.mDifferentials.clear();
  const axles = o.fourWheelDrive ? [[0, 1], [2, 3]] : [[2, 3]];
  for (const [left, right] of axles) {
    const differential = new J.VehicleDifferentialSettings();
    differential.mLeftWheel = left;
    differential.mRightWheel = right;
    differential.mEngineTorqueRatio = 1 / axles.length;
    control.mDifferentials.push_back(differential);
    J.destroy(differential);
  }
  settings.mController = control;
  settings.mAntiRollBars.clear();
  if (o.antiRollStiffness > 0) for (const [left, right] of [[0, 1], [2, 3]]) {
    const bar = new J.VehicleAntiRollBar();
    bar.mLeftWheel = left;
    bar.mRightWheel = right;
    bar.mStiffness = o.antiRollStiffness;
    settings.mAntiRollBars.push_back(bar);
    J.destroy(bar);
  }

  const constraint = new J.VehicleConstraint(body, settings);
  J.destroy(settings);
  constraint.SetVehicleCollisionTester(new J.VehicleCollisionTesterCastCylinder(layer, TYRE_ROUNDING));
  system.AddConstraint(constraint);
  const listener = new J.VehicleConstraintStepListener(constraint);
  system.AddStepListener(listener);
  const controller = J.castObject(constraint.GetController(), J.WheeledVehicleController);
  // Borrowed from the controller. Only sample at the host's presentation rate.
  const motor = controller.GetEngine(), gearbox = controller.GetTransmission();
  // Wheel poses are given for a wheel model whose axle is its local X and whose up is its local Y.
  const axle = new J.Vec3(1, 0, 0), up = new J.Vec3(0, 1, 0);
  const listeners = new Set(), drag = new J.Vec3(0, 0, 0);
  const wheelbase = o.frontAxle - o.rearAxle, steering = createSteering(o, wheelbase), aids = createAids({J, bodies, body, settings: o, wheelbase});
  // Per wheel: where its last 'vehicle:track' event ended, and whether it was on the ground then.
  const trails = WHEELS.map(() => ({x: 0, y: 0, z: 0, down: false, fresh: true}));
  let disposed = false, sinking = 0;   // sinking: m/s the body was coming down at on the last step
  function readPoses() {
    state.wheels.forEach((wheel, i) => {
      const pose = constraint.GetWheelWorldTransform(i, axle, up), at = pose.GetTranslation();
      wheel.position.x = at.GetX(); wheel.position.y = at.GetY(); wheel.position.z = at.GetZ();
      const turn = pose.GetQuaternion();
      wheel.quaternion.x = turn.GetX(); wheel.quaternion.y = turn.GetY(); wheel.quaternion.z = turn.GetZ(); wheel.quaternion.w = turn.GetW();
      const tyre = J.castObject(constraint.GetWheel(i), J.WheelWV);
      wheel.grounded = tyre.HasContact();
      // How far each tyre is from rolling true: along it (spin or lock, as a ratio) and across it (rad). For smoke and sound.
      wheel.slip.along = wheel.grounded ? tyre.mLongitudinalSlip : 0; wheel.slip.across = wheel.grounded ? tyre.mLateralSlip : 0;
    });
  }
  // m of water over the lowest wheel bottom; 0 or less when dry or when the host has no water.
  function wading() {
    if (!waterLevelAt) return 0;
    let deepest = -Infinity;
    for (const wheel of state.wheels) deepest = Math.max(deepest, (waterLevelAt(wheel.position.x, wheel.position.z) ?? -Infinity) - (wheel.position.y - o.wheelRadius));
    return deepest;
  }

  const state = {
    speed: 0,        // m/s along the chassis, negative in reverse
    submersion: 0,   // m of water over the wheel bottoms (0 or less = dry)
    engine: 1,       // share of the throttle the engine answers: 1 dry, 0 drowned
    steer: 0,        // share of full lock the front wheels have now, -1 (left) .. 1 (right)
    settings: o,     // as it is set up now; change the live ones (VEHICLE_FIELDS) through set()
    wheels: WHEELS.map(name => ({name, position: {x: 0, y: 0, z: 0}, quaternion: {x: 0, y: 0, z: 0, w: 1}, grounded: false, slip: {along: 0, across: 0}})),
    // Changes a live setting (VEHICLE_FIELDS) while it drives.
    set(name, value) {
      const range = VEHICLE_FIELDS[name];
      if (!range) throw Error('Not a live vehicle setting: ' + name);
      if (!Number.isFinite(value) || value < range.min || value > range.max) throw RangeError(`Vehicle ${name} must be within ${range.min} and ${range.max}`);
      o[name] = value;
      if (name === 'engineTorque') motor.mMaxTorque = value;
      return state;
    },
    // listener(event) hears 'vehicle:track': a wheel covered ground. {wheel, from, to (contact points {x, y, z}), width,
    // speed (m/s), landed (the wheel just came down), impact (m/s it came down at, 0 unless landed), water (m of water
    // over the contact, 0 when dry)}. Returns unsubscribe.
    subscribe(listener) { listeners.add(listener); return () => listeners.delete(listener); },
    readDrivetrain(out = {}) {
      if (disposed) throw Error('Vehicle was disposed');
      out.rpm = motor.GetCurrentRPM();
      out.gear = gearbox.GetCurrentGear();
      out.shifting = gearbox.IsSwitchingGear();
      out.manual = gearbox.mMode === J.ETransmissionMode_Manual;
      out.throttle = controller.GetForwardInput();
      out.brake = controller.GetBrakeInput();
      return out;
    },
    // null returns control to Jolt. Manual gears are signed, with 0 for neutral.
    // Reject changes of direction at speed and downshifts beyond the rev limit.
    selectGear(gear = null) {
      if (disposed) throw Error('Vehicle was disposed');
      if (gear === null) {
        gearbox.mMode = J.ETransmissionMode_Auto;
        return true;
      }
      if (!Number.isInteger(gear) || gear > gearbox.mGearRatios.size() || gear < -gearbox.mReverseGearRatios.size())
        return false;
      if (gear * state.speed < 0 && Math.abs(state.speed) > DIRECTION_CHANGE_SPEED) return false;
      if (gear && gearbox.GetCurrentRatio()) {
        const ratios = gear > 0 ? gearbox.mGearRatios : gearbox.mReverseGearRatios;
        const rpm = Math.abs(controller.GetWheelSpeedAtClutch() * ratios.at(Math.abs(gear) - 1) / gearbox.GetCurrentRatio());
        if (rpm > motor.mMaxRPM) return false;
      }
      gearbox.mMode = J.ETransmissionMode_Manual;
      gearbox.Set(gear, 1);
      bodies.ActivateBody(body.GetID());
      return true;
    },
    // throttle: -1 (reverse) .. 1 (forward). steer: -1 (left) .. 1 (right). handBrake: locks the rear wheels.
    // dt: s of the physics step that follows, for the steering's rate and the yaw assist.
    update({throttle = 0, steer = 0, handBrake = false, brake: pedal = 0} = {}, dt = FIXED_STEP_DEFAULTS.step) {
      if (disposed) throw Error('Vehicle was disposed');
      const velocity = body.GetLinearVelocity(), vx = velocity.GetX(), vy = velocity.GetY(), vz = velocity.GetZ();
      const q = body.GetRotation(), qx = q.GetX(), qy = q.GetY(), qz = q.GetZ(), qw = q.GetW();
      // Chassis forward (+Z turned by its rotation) dotted with its velocity.
      state.speed = vx * 2 * (qx * qz + qw * qy) + vy * 2 * (qy * qz - qw * qx) + vz * (1 - 2 * (qx * qx + qy * qy));
      const against = throttle * state.speed < 0 && Math.abs(state.speed) > DIRECTION_CHANGE_SPEED;
      const brake = against ? 1 : pedal > 0 ? Math.min(1, pedal) : throttle ? 0 : o.coastBrake;
      sinking = Math.max(0, -vy);
      // Water: drag against the velocity, and an engine that answers less as the water climbs over it.
      readPoses();
      state.submersion = wading();
      const draft = Math.min(1, Math.max(0, state.submersion / o.wadeDraft)), resistance = o.wadeDrag * draft * draft * Math.hypot(vx, vy, vz);
      state.engine = 1 - smoothstep(state.submersion, o.floodFrom, o.floodTo);
      if (resistance > 0) { drag.Set(-vx * resistance, -vy * resistance, -vz * resistance); bodies.AddForce(body.GetID(), drag, J.EActivation_Activate); }
      state.steer = steering.update(steer, state.speed, dt);
      let grounded = 0;
      for (const wheel of state.wheels) if (wheel.grounded) grounded++;
      aids.apply({steerAngle: state.steer * o.maxSteerDegrees * Math.PI / 180, grounded, speed: state.speed, handBrake, dt});
      controller.SetDriverInput(against || pedal > 0 ? 0 : throttle * state.engine, state.steer, brake, handBrake ? 1 : 0);
      if (throttle || steer || handBrake || pedal > 0) bodies.ActivateBody(body.GetID());
      return state;
    },
    // Call after the physics step: fills `wheels` with world poses for drawing, and tells the subscribers what ground
    // the wheels covered.
    readWheels() {
      readPoses();
      if (listeners.size) state.wheels.forEach((wheel, i) => {
        const trail = trails[i];
        if (!wheel.grounded) { trail.down = false; return; }
        const contact = constraint.GetWheel(i).GetContactPosition(), x = contact.GetX(), y = contact.GetY(), z = contact.GetZ();
        const gap = Math.hypot(x - trail.x, z - trail.z), landed = trail.fresh || (!trail.down && gap > o.landGap);
        trail.down = true;
        if (!landed && gap < o.trackSpacing) return;
        const from = landed ? {x, y, z} : {x: trail.x, y: trail.y, z: trail.z};
        const event = Object.freeze({type: 'vehicle:track', wheel: wheel.name, from, to: {x, y, z}, width: o.wheelWidth,
          speed: Math.abs(state.speed), landed, impact: landed ? sinking : 0, water: Math.max(0, (waterLevelAt?.(x, z) ?? -Infinity) - y)});
        trail.x = x; trail.y = y; trail.z = z; trail.fresh = false;
        for (const listener of listeners) listener(event);
      });
      return state.wheels;
    },
    // Puts the chassis at a point, level, facing `heading` (rad about Y, 0 = +Z, positive toward +X), at rest.
    teleport(x, y, z, heading = 0) {
      place.Set(x, y, z);
      facing.Set(0, Math.sin(heading / 2), 0, Math.cos(heading / 2));
      bodies.SetPositionAndRotation(body.GetID(), place, facing, J.EActivation_Activate);
      vector.Set(0, 0, 0);
      bodies.SetLinearAndAngularVelocity(body.GetID(), vector, vector);
      state.speed = 0;
      steering.reset(); state.steer = 0;
      for (const trail of trails) { trail.down = false; trail.fresh = true; }
    },
    // Must run before the host removes the chassis body.
    dispose() {
      if (disposed) return;
      disposed = true;
      system.RemoveStepListener(listener);
      system.RemoveConstraint(constraint);
      listeners.clear();
      aids.dispose();
      for (const object of [listener, vector, place, facing, axle, up, drag]) J.destroy(object);
    },
  };
  return state;
}
