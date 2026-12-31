// A driver for a route: it reads the road ahead and answers with the vehicle tool's input (throttle, steer, brake).
// It aims at a point further down the road and slows for the curves it can see, as far ahead as it needs to brake.
// It knows nothing of the car's physics: the host gives it where the car is, which way it faces and how fast it goes.
export const DRIVER_DEFAULTS = Object.freeze({
  lookAhead: 7,          // m ahead it aims at, standing still
  lookAheadTime: .45,    // s of travel added to that
  fullLock: .45,         // rad off its aim at which it steers fully
  cornerGrip: 9,         // m/s2 sideways it trusts the tyres with in a curve
  braking: 5,            // m/s2 it counts on when it slows for a curve, with grip left over to turn
  topSpeed: 45,          // m/s it never passes
  sight: 160,            // m of road it reads for curves
  throttleBand: 3,       // m/s under its target speed at which it is flat out
  brakeBand: 4,          // m/s over it at which it brakes fully
  lane: 0,               // m to the left of the centre line it drives on
  pace: 1,               // share of the speed it thinks the road allows: under 1 is a slower driver
});
const SIGHT_STEP = 2;   // samples of the route between two readings of the road ahead
const TURN = Math.PI * 2;

export function createTrackDriver({route, ...options} = {}) {
  if (typeof route?.frame !== 'function') throw TypeError('A track driver needs a route');
  const unknown = Object.keys(options).filter(key => !(key in DRIVER_DEFAULTS));
  if (unknown.length) throw Error('Unknown track driver option: ' + unknown.join(', '));
  const settings = {...DRIVER_DEFAULTS, ...options};
  for (const [key, value] of Object.entries(settings)) if (!Number.isFinite(value)) throw RangeError(`Invalid track driver setting: ${key}`);
  const frame = {position: {}, tangent: {}, left: {}, up: {}}, input = {throttle: 0, steer: 0, brake: 0, handBrake: false};
  const step = route.spacing * SIGHT_STEP;
  return {
    settings,   // live: a host may change the lane or the pace while it drives
    // car: {x, z (where it is), heading (rad about Y, 0 = +Z, positive toward +X), speed (m/s)}. distance: m along
    // the route it was located at (route.locate, or a race's racer.distance).
    drive(car, distance) {
      const o = settings, speed = Math.max(0, car.speed);
      route.frame(distance + o.lookAhead + speed * o.lookAheadTime, frame);
      const aim = Math.atan2(frame.position.x + frame.left.x * o.lane - car.x, frame.position.z + frame.left.z * o.lane - car.z);
      const off = ((aim - car.heading) % TURN + TURN * 1.5) % TURN - Math.PI;
      // The vehicle tool steers right with a positive input; headings grow to the left.
      input.steer = Math.max(-1, Math.min(1, -off / o.fullLock));
      // The fastest it may go now and still be slow enough for every curve in sight.
      let allowed = o.topSpeed;
      const end = route.closed ? o.sight : Math.min(o.sight, route.length - distance);
      for (let ahead = 0; ahead <= end; ahead += step) {
        const curve = Math.abs(route.curvatureAt(distance + ahead));
        if (curve > 0) allowed = Math.min(allowed, Math.sqrt(o.cornerGrip / curve + 2 * o.braking * ahead));
      }
      const spare = allowed * o.pace - speed;
      input.throttle = Math.max(0, Math.min(1, spare / o.throttleBand));
      input.brake = Math.max(0, Math.min(1, -spare / o.brakeBand));
      return input;
    },
  };
}
