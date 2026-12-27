// The trip through the inside of a truss, as a shot of the camera director. Drag to look around on the way.
import {MathUtils, PerspectiveCamera, Vector3} from 'three';

const TRIP = {speed: 5.5, ahead: 5, fov: 68, side: .2, down: .1};          // m/s; m; degrees; from the middle line, as shares of the width and height, clear of the diagonals
const LOOK = {speed: .004, yaw: 1.4, pitch: .9, back: .8};                  // rad a pixel; the most; 1/s it returns when let go
export function createTravel(element) {
  const pose = new PerspectiveCamera(), at = new Vector3(), next = new Vector3(), up = new Vector3(), along = new Vector3(), side = new Vector3();
  let shape = null, t = 0, length = 1, yaw = 0, pitch = 0, finger = null;
  const place = (time, out) => {
    const {position, up: lift} = shape.path(shape.loop ? MathUtils.euclideanModulo(time, 1) : time), {width, height} = shape.definition.metadata.truss.module;
    up.set(...lift);
    out.set(...position);
    return {side: TRIP.side * width, down: -TRIP.down * height};
  };
  const down = event => { if (event.isPrimary) finger = {x: event.clientX, y: event.clientY}; };
  const move = event => {
    if (!finger || !event.isPrimary) return;
    yaw = MathUtils.clamp(yaw + (event.clientX - finger.x) * LOOK.speed, -LOOK.yaw, LOOK.yaw);
    pitch = MathUtils.clamp(pitch + (event.clientY - finger.y) * LOOK.speed, -LOOK.pitch, LOOK.pitch);
    finger = {x: event.clientX, y: event.clientY};
  };
  const lift = () => { finger = null; };
  const listeners = {pointerdown: down, pointermove: move, pointerup: lift, pointercancel: lift};
  for (const [name, listener] of Object.entries(listeners)) element.addEventListener(name, listener);
  const rig = ({dt}) => {
    t += TRIP.speed * dt / length;
    if (shape.loop) t = MathUtils.euclideanModulo(t, 1);
    const {side: aside, down: under} = place(t, at);
    place(t + TRIP.ahead / length, next);
    place(t, at);
    along.subVectors(next, at).normalize();
    side.crossVectors(along, up).normalize();
    at.addScaledVector(side, aside).addScaledVector(up, under);
    next.addScaledVector(side, aside).addScaledVector(up, under);
    pose.position.copy(at);
    pose.up.copy(up);
    pose.lookAt(next);
    if (!finger) { const keep = Math.exp(-LOOK.back * dt); yaw *= keep; pitch *= keep; }
    pose.rotateY(yaw);
    pose.rotateX(pitch);
    pose.fov = TRIP.fov;
    return pose;
  };
  return {
    rig,
    start(next_) {
      shape = next_;
      t = shape.from;
      yaw = pitch = 0;
      length = 0;
      const STEPS = 64, a = new Vector3(), b = new Vector3();
      for (let i = 0; i < STEPS; i++) length += a.set(...shape.path(i / STEPS).position).distanceTo(b.set(...shape.path((i + 1) / STEPS).position));
    },
    get done() { return shape !== null && !shape.loop && t >= shape.to; },
    set time(value) { t = value; },
    dispose() { for (const [name, listener] of Object.entries(listeners)) element.removeEventListener(name, listener); },
  };
}
