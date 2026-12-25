import {MathUtils, Vector3} from 'three';
import {eastAt, nav, northAt} from '../demo-earth/navigation.js';
import {MOON} from './body.js';

const {clamp, lerp, smootherstep} = MathUtils;
export const LOWEST = 0.3,
  HIGHEST = 60000;
const CRUISE = 0.85, // ground speed: this share of the height above ground per second
  CLIMB = 0.9,
  LIFT = 5; // how fast rising ground pushes the camera up, per second
const AHEAD = {km: 0.12, tilt: 1.44, most: 0.5};
const TRIP = {base: 2.6, far: 3.4, arch: 0.8, level: 0.85};

// Slow a cold approach while the destination streams. Leave the final
// descent for the shared corner fades. A failed read cannot trap the pilot.
const ARRIVAL = {free: 0.30, descent: 0.68, maxDelay: 15};

// The compass heading of a direction at a place: 0 to the north, a quarter turn to the east. up: unit vector.
export const headingOf = (up, way) => Math.atan2(way.dot(eastAt(up)), way.dot(northAt(up)));

// Earth's pole-safe navigation, with heights measured from the ground below and trips between places.
// body: the ball to fly over: km of its radius, and the lowest and highest flight over its ground.
export function createFlight(ground, coverage = () => 1, {radius, lowest, highest} = {radius: MOON.radius, lowest: LOWEST, highest: HIGHEST}) {
  const state = nav(),
    target = new Vector3(),
    wanted = new Vector3();
  let trip = null;
  state.clearance = 1;
  const settle = () => {
    state.clearance = clamp(state.clearance, lowest, highest);
    state.km = ground(state.up) + state.clearance;
  };
  function face(heading, share) {
    wanted.copy(northAt(state.up)).multiplyScalar(Math.cos(heading)).addScaledVector(eastAt(state.up), Math.sin(heading));
    const angle = Math.atan2(target.crossVectors(state.north, wanted).dot(state.up), state.north.dot(wanted));
    turn(angle * share);
  }
  function turn(angle) {
    state.north.applyAxisAngle(state.up, angle).normalize();
    state.east.crossVectors(state.north, state.up).normalize();
  }
  function put(place) {
    state.up.copy(place.up);
    state.north.copy(northAt(state.up));
    state.east.copy(eastAt(state.up));
    turn(-place.heading);
    state.tilt = place.tilt;
    state.clearance = place.km;
    trip = null;
    settle();
  }
  function advanceTrip(dt) {
    const ready = coverage(trip.to);
    const limit = ready === 1 || trip.delay >= ARRIVAL.maxDelay ? 1 : lerp(ARRIVAL.free, ARRIVAL.descent, ready);
    const next = Math.min(1, trip.t + dt / trip.seconds);
    trip.t = Math.max(trip.t, Math.min(next, limit));
    trip.delay += (next - trip.t) * trip.seconds;
    const s = smootherstep(trip.t, 0, 1),
      arch = Math.sin(Math.PI * s),
      left = state.up.angleTo(trip.to.up),
      step = left - trip.arc * (1 - s);
    if (step > 0 && left > 1e-7) {
      target.copy(trip.to.up).addScaledVector(state.up, -trip.to.up.dot(state.up)).normalize();
      state.move(target.dot(state.east) * step, target.dot(state.north) * step);
    }
    state.clearance = Math.exp(lerp(trip.from, Math.log(trip.to.km), s) + arch * trip.rise);
    state.tilt = lerp(trip.tilt, trip.to.tilt, s) * (1 - arch * trip.flatten);
    face(trip.to.heading, Math.min(1, dt * 3 + s * s * s * 0.2));
    settle();
    if (trip.t === 1) put(trip.to);
  }
  // A getter on the state itself: Object.assign would copy its first value.
  Object.defineProperty(state, 'travelling', {get: () => !!trip});
  Object.defineProperty(state, 'destination', {get: () => trip?.to});
  // The ground ahead in the middle of the picture, as a place to come down to.
  function ahead(from, km, tilt) {
    const view = nav();
    view.up.copy(from.up);
    view.north.copy(from.north);
    view.east.copy(from.east);
    view.move(0, Math.min(AHEAD.most, (Math.tan(Math.min(tilt, AHEAD.tilt)) * km) / radius));
    return {up: view.up, km: AHEAD.km, tilt: AHEAD.tilt, heading: headingOf(view.up, view.north)};
  }
  return Object.assign(state, {
    put,
    ahead(place) {
      if (!place) return ahead(state, state.clearance, state.tilt);
      const north = northAt(place.up).multiplyScalar(Math.cos(place.heading)).addScaledVector(eastAt(place.up), Math.sin(place.heading));
      return ahead({up: place.up, north, east: new Vector3().crossVectors(north, place.up)}, place.km, place.tilt);
    },
    settle,
    turn,
    stop() {
      trip = null;
    },
    travel(place) {
      const arc = state.up.angleTo(place.up),
        from = Math.log(state.clearance),
        middle = (from + Math.log(place.km)) / 2;
      trip = {
        to: place,
        t: 0,
        delay: 0,
        arc,
        from,
        tilt: state.tilt,
        rise: Math.max(0, Math.log(radius * arc * TRIP.arch + 1e-3) - middle),
        flatten: TRIP.level * Math.min(1, arc * 3),
        seconds: TRIP.base + TRIP.far * Math.sqrt(arc / Math.PI),
      };
    },
    // Moves by a fraction of the screen, so the ground stays under the finger.
    drag(x, y, half) {
      const scale = Math.min(1.2, (2 * half * state.clearance) / radius);
      state.move(-x * scale, y * scale);
      hold();
    },
    look(x, y) {
      turn(x);
      state.tilt = clamp(state.tilt + y, 0, Math.PI * 0.72);
    },
    zoom(change) {
      state.clearance *= Math.exp(change);
      settle();
    },
    advance(dt, input) {
      if (trip) return advanceTrip(dt);
      const speed = CRUISE * Math.min(state.clearance, radius) * dt;
      if (input.x || input.y) state.move((input.x * speed) / radius, (input.y * speed) / radius);
      if (input.lift) state.clearance *= Math.exp(input.lift * CLIMB * dt);
      if (input.lift) settle();
      else hold(dt);
    },
  });
  // Level flight: keep the altitude, and let hills lift the camera before it touches them.
  function hold(dt = 1 / 30) {
    const floor = ground(state.up),
      height = state.km - floor;
    state.clearance = height < lowest ? Math.max(lowest * 0.5, height) + (lowest - height) * Math.min(1, LIFT * dt) : height;
    state.km = floor + state.clearance;
  }
}
