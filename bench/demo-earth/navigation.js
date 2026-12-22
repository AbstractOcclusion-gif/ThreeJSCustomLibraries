import {Vector3, MathUtils} from 'three';
export const RADIUS = 6371,
  MIN_KM = 2,
  MAX_KM = 65000,
  ORBIT = 12100;
const rad = Math.PI / 180;
export function direction(lat, lon) {
  const phi = lat * rad,
    lambda = lon * rad;
  return new Vector3(Math.cos(phi) * Math.cos(lambda), Math.cos(phi) * Math.sin(lambda), Math.sin(phi));
}
export const REGION_CENTER = direction(42.53075413376, 3.08508081656);
export const HOME = direction(42.5256, 3.0848);
export const eastAt = (n) => new Vector3(-n.y, n.x, 0).normalize();
export const northAt = (n) => new Vector3().crossVectors(n, eastAt(n));
export function nav() {
  const up = HOME.clone(),
    east = eastAt(up),
    north = northAt(up);
  const target = new Vector3(),
    axis = new Vector3();
  const state = {up, east, north, km: ORBIT, tilt: 0, goal: null};
  // Rotate the tangent basis along with the pilot so the poles have no singular controls.
  function rotate(angle) {
    up.applyAxisAngle(axis, angle).normalize();
    east.applyAxisAngle(axis, angle).normalize();
    north.crossVectors(up, east).normalize();
  }
  function move(x, y) {
    const arc = Math.hypot(x, y);
    if (!arc) return;
    target.copy(east).multiplyScalar(x).addScaledVector(north, y);
    axis.crossVectors(up, target).normalize();
    rotate(arc);
  }
  function aim(point) {
    const tangent = point.clone().addScaledVector(up, -point.dot(up));
    if (tangent.lengthSq() > 1e-12) {
      north.copy(tangent.normalize());
      east.crossVectors(north, up).normalize();
    }
    state.tilt = Math.acos(MathUtils.clamp(-up.dot(point), -1, 1));
  }
  function fly(km) {
    state.goal = {km, centered: false};
  }
  function advance(dt) {
    const goal = state.goal;
    if (!goal) return;
    const arc = up.angleTo(HOME);
    if (arc > 1e-6) {
      axis.crossVectors(up, HOME);
      if (axis.lengthSq() < 1e-15) axis.copy(east);
      axis.normalize();
      rotate(Math.min(arc, dt * 1.25));
    } else {
      // Preserve the transported roll when returning from another meridian.
      up.copy(HOME);
      north.crossVectors(up, east).normalize();
      east.crossVectors(north, up);
      goal.centered = true;
    }
    state.tilt = Math.max(0, state.tilt - dt * 1.8);
    const destination = !goal.centered ? ORBIT : goal.km;
    const delta = Math.log(destination / state.km);
    state.km *= Math.exp(MathUtils.clamp(delta, -1.02 * dt, 1.02 * dt));
    if (goal.centered && !state.tilt && Math.abs(delta) < 1e-6) state.goal = null;
  }
  return Object.assign(state, {move, advance, fly, aim});
}
export function cameraFrame(state, aspect) {
  const {tilt, up, north, east} = state;
  const forward = north.clone().multiplyScalar(Math.sin(tilt)).addScaledVector(up, -Math.cos(tilt));
  const top = north.clone().multiplyScalar(Math.cos(tilt)).addScaledVector(up, Math.sin(tilt));
  const half = Math.tan(25 * rad) / Math.min(1, aspect) / (state.magnification || 1);
  if (state.roll) {
    top.applyAxisAngle(forward, state.roll);
    return {forward, right: east.clone().applyAxisAngle(forward, state.roll), top, half};
  }
  return {forward, right: east, top, half};
}
export function projectHome(state, frame, aspect) {
  if (state.up.dot(HOME) <= RADIUS / (RADIUS + state.km)) return null;
  const delta = HOME.clone().sub(state.up).multiplyScalar(RADIUS).addScaledVector(state.up, -state.km);
  const z = delta.dot(frame.forward);
  if (z <= 0) return null;
  return [
    0.5 + (0.5 * delta.dot(frame.right)) / (z * frame.half * aspect),
    0.5 - (0.5 * delta.dot(frame.top)) / (z * frame.half),
  ];
}
