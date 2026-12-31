// The steering of a vehicle: what the driver asks (-1 left .. 1 right) turned into the share of full lock the front
// wheels are given. Three things stand between the two, each off at its neutral value. A curve makes the middle of
// the stick fine and its ends coarse. A rate turns the wheels over time instead of at once, faster back to the centre
// than away from it. A limit takes lock away as the car goes faster: either down to what the tyres can hold in a
// curve at this speed (cornerGrip, with the wheelbase: a bicycle turning at v needs tan(angle) = wheelbase x a / v2
// for a sideways acceleration a), so that full stick is the tightest line the car can take and never a spin; or, without
// it, the older plain fade (steerFadeSpeed). No physics, no Three: the vehicle calls it once a step.
export function createSteering(settings, wheelbase) {
  let applied = 0;
  // The share of full lock the car may use at `speed` (m/s).
  function limit(speed) {
    const v = Math.abs(speed);
    if (settings.cornerGrip > 0) {
      const full = Math.tan(settings.maxSteerDegrees * Math.PI / 180);
      return v * v * full > wheelbase * settings.cornerGrip ? Math.atan(wheelbase * settings.cornerGrip / (v * v)) / (settings.maxSteerDegrees * Math.PI / 180) : 1;
    }
    return settings.steerFadeSpeed > 0 ? settings.steerFadeSpeed / (settings.steerFadeSpeed + v) : 1;
  }
  return {
    limit,
    get value() { return applied; },   // -1 .. 1, the share of full lock the wheels have now
    reset() { applied = 0; },
    // asked: -1 .. 1. dt: s of the step. Returns the share of full lock to give the wheels.
    update(asked, speed, dt) {
      const stick = Math.max(-1, Math.min(1, asked)), shaped = Math.sign(stick) * Math.abs(stick) ** settings.steerCurve;
      const wanted = shaped * limit(speed);
      // Toward the centre (or across it) the wheels come back at their return rate.
      const rate = Math.abs(wanted) < Math.abs(applied) || wanted * applied < 0 ? settings.steerReturn : settings.steerRate;
      applied = rate > 0 ? applied + Math.max(-rate * dt, Math.min(rate * dt, wanted - applied)) : wanted;
      return applied;
    },
  };
}
