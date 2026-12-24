// Bench-only: touch a ball in an orbit view. A tap reports where it was hit. A drag that starts on the ball holds on to
// it instead of turning the camera, and reports the spot under the finger until it is let go.
import {Raycaster, Sphere, Vector3} from 'three';
import {aimRay, bindSceneTap} from './input.js';

export function bindBallTouch({element, camera, orbit, radius, onTap, onHold = () => {}}) {
  const ray = new Raycaster(), ball = new Sphere(new Vector3(), radius), hit = new Vector3();
  const at = event => aimRay(ray, event, element, camera).ray.intersectSphere(ball, hit);
  let held = null;
  const down = event => {
    if (held !== null || !event.isPrimary || !at(event)) return;
    held = event.pointerId;
    orbit.enabled = false;
  };
  const move = event => { if (event.pointerId === held && at(event)) onHold(hit); };
  const up = event => {
    if (event.pointerId !== held) return;
    held = null;
    orbit.enabled = true;
    onHold(null);
  };
  const listeners = {pointerdown: down, pointermove: move, pointerup: up, pointercancel: up};
  // Before the orbit controls hear of it.
  for (const [type, listener] of Object.entries(listeners)) element.addEventListener(type, listener, {capture: true});
  const unbindTap = bindSceneTap(element, event => { if (at(event)) onTap(hit); });
  return () => {
    unbindTap?.();
    for (const [type, listener] of Object.entries(listeners)) element.removeEventListener(type, listener, {capture: true});
  };
}
