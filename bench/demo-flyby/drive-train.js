// The engine and the clutch live in Jolt. This layer shapes a touch pedal,
// gates reverse and reads the controller once per displayed frame.
import {MathUtils} from 'three';
export const roadTune = {
  transmission: {upRPM: 2600, downRPM: 1320, switchTime: 0.2},
  suspensionFrequency: 1.65,
  suspensionDamping: 0.75,
  antiRollStiffness: 2800,
  coastBrake: 0.055,
  brakeTorque: 1750,
};
export function createRoadDriver(vehicle) {
  const data = vehicle.readDrivetrain();
  let reverseDelay = 0,
    pedal = 0,
    cut = 0,
    manual = false,
    selected = 1;
  function select(gear) {
    if (!vehicle.selectGear(gear)) return false;
    selected = gear;
    cut = 0.15;
    return true;
  }
  function reset() {
    reverseDelay = pedal = cut = 0;
    selected = 1;
    if (manual) vehicle.selectGear(1);
    vehicle.readDrivetrain(data);
  }
  return {
    data,
    reset,
    limit: 40,
    manual(on) {
      if (on) {
        if (!select(vehicle.speed < -0.5 ? -1 : Math.max(1, data.gear))) return false;
      } else vehicle.selectGear(null);
      manual = on;
      vehicle.readDrivetrain(data);
      return true;
    },
    shift(direction) {
      if (!manual || selected < 1 || cut > 0) return false;
      const gear = selected + direction;
      return gear > 0 && gear <= 5 && select(gear);
    },
    apply(input, command, dt) {
      const {speed} = vehicle;
      let throttle = command.handBrake ? 0 : command.throttle;
      const back = throttle < 0;
      // A deliberate hold at rest distinguishes a stop from selecting reverse.
      if (!back || speed > 0.35) reverseDelay = 0;
      else if (speed < -0.35) reverseDelay = 0.5;
      else reverseDelay += dt;
      const stopping = (back && (speed > 0.35 || reverseDelay < 0.45)) || (throttle > 0 && speed < -0.35);
      // Hold a stopped car on an incline, including with the manual clutch engaged.
      const holding = !throttle && Math.abs(speed) < 0.45;
      input.brake = stopping ? Math.abs(throttle) : holding ? 0.62 : 0;
      if (stopping) throttle = 0;
      if (manual && throttle && Math.sign(selected) !== Math.sign(throttle)) select(back ? -1 : 1);
      cut = Math.max(0, cut - dt);
      if (!throttle || cut > 0) pedal = 0;
      else pedal = MathUtils.damp(pedal, throttle, 8, dt);
      const max = back ? 4 : this.limit / 3.6;
      input.throttle = pedal * MathUtils.clamp((max - speed * Math.sign(pedal)) / 1.3, 0, 1);
      input.handBrake = command.handBrake;
    },
    read() {
      vehicle.readDrivetrain(data);
    },
  };
}
