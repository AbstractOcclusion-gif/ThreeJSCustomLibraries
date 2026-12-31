// A driver's feet, between a pedal command and the vehicle: the throttle comes on progressively, the brake pedal stops
// the car before it selects reverse (a deliberate hold at rest), a stopped car is held on a slope, and the car is kept
// under a top speed. Taken from the road driver of Flyby's drive mode (bench/demo-flyby/drive-train.js), where the
// engine and the clutch stay Jolt's. Manual gears go through the vehicle's own selectGear.
export const PEDAL_DEFAULTS = Object.freeze({
  response: 8,           // 1/s: how fast the throttle follows the pedal
  restSpeed: .35,        // m/s under which the car counts as stopped
  reverseHold: .45,      // s the brake pedal is held at rest before reverse is selected
  holdSpeed: .45,        // m/s under which a car with no pedal pressed is held
  holdBrake: .62,        // brake that holds it (0..1)
  shiftCut: .15,         // s without throttle after a manual gear change
  topSpeed: Infinity,    // m/s forward
  reverseSpeed: 4,       // m/s in reverse
  limitBand: 1.3,        // m/s under a limit over which the throttle is eased off
  gears: 5,              // forward gears a manual driver can select
});

export function createPedals(vehicle, options = {}) {
  const unknown = Object.keys(options).filter(key => !(key in PEDAL_DEFAULTS));
  if (unknown.length) throw Error('Unknown pedal option: ' + unknown.join(', '));
  const settings = {...PEDAL_DEFAULTS, ...options}, data = vehicle.readDrivetrain(), input = {throttle: 0, steer: 0, brake: 0, handBrake: false};
  let reverseDelay = 0, pedal = 0, cut = 0, manual = false, selected = 1;
  function select(gear) {
    if (!vehicle.selectGear(gear)) return false;
    selected = gear;
    cut = settings.shiftCut;
    return true;
  }
  return {
    settings,   // live
    data,       // the drivetrain as last read: {rpm, gear, shifting, manual, throttle, brake}
    reset() {
      reverseDelay = pedal = cut = 0;
      selected = 1;
      if (manual) vehicle.selectGear(1);
      vehicle.readDrivetrain(data);
    },
    // Manual gears on or off; false when the gearbox refuses.
    manual(on) {
      if (on) { if (!select(vehicle.speed < -settings.restSpeed ? -1 : Math.max(1, data.gear))) return false; }
      else vehicle.selectGear(null);
      manual = on;
      vehicle.readDrivetrain(data);
      return true;
    },
    // One gear up (1) or down (-1), in manual.
    shift(direction) {
      if (!manual || selected < 1 || cut > 0) return false;
      const gear = selected + direction;
      return gear > 0 && gear <= settings.gears && select(gear);
    },
    // command: {throttle (-1 brake and reverse .. 1), steer, handBrake}. dt: s. Returns the vehicle's input.
    apply(command, dt) {
      const {speed} = vehicle, o = settings;
      let throttle = command.handBrake ? 0 : command.throttle;
      const back = throttle < 0;
      // A deliberate hold at rest distinguishes a stop from selecting reverse.
      if (!back || speed > o.restSpeed) reverseDelay = 0;
      else if (speed < -o.restSpeed) reverseDelay = o.reverseHold;
      else reverseDelay += dt;
      const stopping = (back && (speed > o.restSpeed || reverseDelay < o.reverseHold)) || (throttle > 0 && speed < -o.restSpeed);
      // Hold a stopped car on an incline, including with the manual clutch engaged.
      const holding = !throttle && Math.abs(speed) < o.holdSpeed;
      input.brake = stopping ? Math.abs(throttle) : holding ? o.holdBrake : 0;
      if (stopping) throttle = 0;
      if (manual && throttle && Math.sign(selected) !== Math.sign(throttle)) select(back ? -1 : 1);
      cut = Math.max(0, cut - dt);
      if (!throttle || cut > 0) pedal = 0;
      else pedal += (throttle - pedal) * (1 - Math.exp(-o.response * dt));
      const most = back ? o.reverseSpeed : o.topSpeed;
      input.throttle = pedal * Math.max(0, Math.min(1, (most - speed * Math.sign(pedal)) / o.limitBand));
      input.steer = command.steer ?? 0;
      input.handBrake = Boolean(command.handBrake);
      return input;
    },
    read() { return vehicle.readDrivetrain(data); },
  };
}
