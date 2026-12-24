import {Matrix4, Quaternion, Vector3, MathUtils} from 'three';
const sky = new Vector3(0, 1, 0),
  up = new Vector3(),
  right = new Vector3(),
  forward = new Vector3(),
  target = new Vector3(),
  horizon = new Vector3(),
  turn = new Quaternion(),
  look = new Matrix4(),
  radians = Math.PI / 180;
// Transport the chase frame through loops. Restore the horizon only
// in upright flight away from the poles, as in Flyby 17.
export function flybyCamera(f, dt) {
  const s = f.sim;
  forward.set(0, 0, -1).applyQuaternion(s.q);
  up.set(0, 1, 0).applyQuaternion(s.q);
  horizon.copy(sky).addScaledVector(forward, -forward.y);
  const rig = (f.flybyRig ??= {
    previous: forward.clone(),
    vertical: (horizon.lengthSq() > 0.001 ? horizon : up).clone().normalize(),
    roll: 0,
  });
  const {previous, vertical} = rig;
  turn.setFromUnitVectors(previous, forward);
  vertical.applyQuaternion(turn).normalize();
  previous.copy(forward);
  if (horizon.lengthSq() > 0.38 && up.y > 0.35 && Math.abs(s.rate.x) < 0.38) {
    horizon.normalize();
    right.crossVectors(vertical, horizon);
    const diff = Math.atan2(right.dot(forward), vertical.dot(horizon));
    vertical.applyAxisAngle(forward, diff * (1 - Math.exp(-dt * 2)));
  }
  right.crossVectors(forward, vertical).normalize();
  rig.roll = MathUtils.damp(rig.roll, MathUtils.clamp(s.rate.z * 0.075, -0.18, 0.18), 6, dt);
  if (f.cabin) {
    f.rotation.copy(s.q).multiply(turn.setFromAxisAngle(sky, -f.look));
    f.rotation.multiply(turn.setFromAxisAngle(right.set(1, 0, 0), f.lift - (f.jet ? 0.075 : 0.125)));
    return;
  }
  const aspect = innerWidth / innerHeight;
  const arm =
    (f.jet ? Math.max(32, Math.min(64, 20 / aspect)) : Math.max(22.5, 16.5 / aspect)) * f.chase.scale;
  const elevation = 0.19 - f.lift;
  const horizontal = Math.cos(elevation);
  f.offset
    .copy(forward)
    .multiplyScalar(-Math.cos(f.look) * horizontal)
    .addScaledVector(right, -Math.sin(f.look) * horizontal)
    .addScaledVector(vertical, Math.sin(elevation))
    .multiplyScalar(arm);
  const bias = (0.061 * Math.tan((f.fov * radians) / 2)) / Math.tan(26 * radians);
  target.copy(vertical).multiplyScalar(arm * bias);
  look.lookAt(f.offset, target, vertical);
  f.rotation.setFromRotationMatrix(look).multiply(turn.setFromAxisAngle(right.set(0, 0, 1), rig.roll));
}
