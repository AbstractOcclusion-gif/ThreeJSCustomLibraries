// From the Unveil puzzle (unity-unveil, tools/web-demo/verlet-rope.js), unchanged below this line.
// Verlet rope: particles kept at a fixed spacing by distance constraints, with gravity, damping, soft bending,
// self-collision, a host collision hook with friction (contactSolver) and kinematic pins (a pinned particle follows a
// target the host moves). Engine-agnostic apart from THREE.Vector3; written as a three-kit-style module so it can
// move to the library as-is.
import {Vector3} from 'three';

export const VERLET_ROPE_DEFAULTS = Object.freeze({
  gravity: Object.freeze([0, -18, 0]), // m/s², stronger than real so short ropes read as heavy at game scale
  damping: 0.003,                      // share of velocity lost per substep (air drag: ~30 %/s at 120 Hz)
  iterations: 14,                      // constraint passes per substep (higher = less stretch)
  substepSeconds: 1 / 120,
  maxSubsteps: 8,                      // per step() call, so a slow frame cannot spiral
  bendStiffness: 0.3,                  // 0..1 pull toward straight between every second particle (rope, not chain)
  radius: 0.2,                         // particle radius, for self-collision and for the host's contacts
  selfCollision: true,
  selfSkip: 3,                         // neighbours this close along the rope never self-collide (they touch by design)
  slack: true,                         // links only resist stretching, like a real rope (false = rigid rod links)
});

const up = new Vector3(), tangent = new Vector3(), move = new Vector3();

/**
 * Contact response for collide hooks: pushes a particle out along a unit normal by depth, cancels its velocity along
 * the normal (no rebound: the push-out must not turn into a hop, or friction would only act every other step) and
 * keeps (1 - friction) of the sliding velocity.
 */
export function resolveContact(position, previous, normal, depth, friction) {
  move.subVectors(position, previous);
  tangent.copy(move).addScaledVector(normal, -move.dot(normal));
  position.addScaledVector(normal, depth);
  previous.copy(position).addScaledVector(tangent, -(1 - friction));
}

/**
 * @param points Initial particle positions (the rope's rest shape), at least 2.
 * @param collide Optional (position, previous) => void, called on every free particle once per substep;
 *   use {@link resolveContact} to push it out of solids with friction.
 */
export function createVerletRope({points, collide = null, ...options}) {
  if (!Array.isArray(points) || points.length < 2) throw Error('A Verlet rope needs at least two points');
  const o = {...VERLET_ROPE_DEFAULTS, ...options};
  const gravity = new Vector3(...o.gravity);
  const count = points.length;
  const position = points.map(p => p.clone());
  const previous = points.map(p => p.clone());
  const rest = [];
  for (let i = 0; i + 1 < count; i++) rest.push(position[i].distanceTo(position[i + 1]));
  const bendRest = [];
  for (let i = 0; i + 2 < count; i++) bendRest.push(position[i].distanceTo(position[i + 2]));
  const pins = new Map(); // particle index -> target Vector3 (followed exactly)
  const pinStart = new Map(); // particle index -> its position at the start of the current step() call
  const velocity = new Vector3(), delta = new Vector3();
  const minGap = o.radius * 2;
  let carry = 0;

  // mode: 'both' keeps the distance, 'tension' only stops stretching, 'compression' only stops overlapping.
  function solveDistance(i, j, length, stiffness, mode = 'both') {
    delta.subVectors(position[j], position[i]);
    const current = delta.length();
    if (current < 1e-9 || (mode === 'compression' && current >= length) || (mode === 'tension' && current <= length)) return;
    const pinnedI = pins.has(i), pinnedJ = pins.has(j);
    if (pinnedI && pinnedJ) return;
    const correction = (current - length) / current * stiffness;
    if (pinnedI) position[j].addScaledVector(delta, -correction);
    else if (pinnedJ) position[i].addScaledVector(delta, correction);
    else {
      position[i].addScaledVector(delta, correction / 2);
      position[j].addScaledVector(delta, -correction / 2);
    }
  }

  // fraction: how far through this step() call the substep ends; pinned particles glide from where they were to their
  // target across the substeps, so a particle released mid-motion keeps its true velocity.
  function substep(h, fraction) {
    for (let i = 0; i < count; i++) {
      if (pins.has(i)) {
        previous[i].copy(position[i]);
        position[i].lerpVectors(pinStart.get(i), pins.get(i), fraction);
        continue;
      }
      velocity.subVectors(position[i], previous[i]).multiplyScalar(1 - o.damping);
      previous[i].copy(position[i]);
      position[i].add(velocity).addScaledVector(gravity, h * h);
    }
    for (let pass = 0; pass < o.iterations; pass++) {
      for (let i = 0; i + 1 < count; i++) solveDistance(i, i + 1, rest[i], 1, o.slack ? 'tension' : 'both');
      if (o.bendStiffness > 0) for (let i = 0; i + 2 < count; i++) solveDistance(i, i + 2, bendRest[i], o.bendStiffness);
      if (o.selfCollision)
        for (let i = 0; i < count; i++)
          for (let j = i + o.selfSkip + 1; j < count; j++) solveDistance(i, j, minGap, 1, 'compression');
    }
    // Contacts once per substep, after the rope is solved: friction then acts once per step, not once per pass.
    if (collide) for (let i = 0; i < count; i++) if (!pins.has(i)) collide(position[i], previous[i]);
  }

  return {
    /** Live particle positions (read-only for the host). */
    points: position,
    radius: o.radius,

    /** Pins particle i to a target the host keeps moving; pass null to release it (it keeps its momentum). */
    pin(i, target) {
      if (target) pins.set(i, target);
      else pins.delete(i);
    },

    get pinnedCount() { return pins.size; },

    /** Adds a velocity (units/s) to particle i, e.g. a throw at the moment it is released. */
    impulse(i, velocityToAdd) {
      previous[i].addScaledVector(velocityToAdd, -o.substepSeconds);
    },

    step(dt) {
      carry = Math.min(carry + dt, o.substepSeconds * o.maxSubsteps);
      const substeps = Math.floor(carry / o.substepSeconds);
      for (const i of pins.keys()) pinStart.set(i, (pinStart.get(i) ?? new Vector3()).copy(position[i]));
      for (let k = 1; k <= substeps; k++) substep(o.substepSeconds, k / substeps);
      carry -= substeps * o.substepSeconds;
    },

    /** Puts every particle back on the given shape, at rest (e.g. after a bounce). */
    reset(shape) {
      shape.forEach((p, i) => { position[i].copy(p); previous[i].copy(p); });
      carry = 0;
    },
  };
}

export const UP = Object.freeze(up.set(0, 1, 0).clone());
