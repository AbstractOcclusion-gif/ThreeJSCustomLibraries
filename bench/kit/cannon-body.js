// Bench-only: a Cannon body as the body the water module's Buoyancy pushes (ocean/buoyancy.js), whose forces are
// accelerations (WebAquarium's interface). Shared by the pages that float a Cannon body.
import * as THREE from 'three';
import {Vec3} from 'cannon-es';

export function cannonBody(body) {
 const force = new Vec3(), point = new Vec3(), result = new Vec3();
 const rotation = new THREE.Quaternion(), inverse = new THREE.Quaternion();
 const angular = new THREE.Vector3();
 return {
  velocity: body.velocity,
  angularVelocity: body.angularVelocity,
  localToWorldPoint(local, out) {
   body.pointToWorldFrame(point.copy(local), result);
   return out.copy(result);
  },
  localToWorldDirection(local, out) { return out.copy(local).applyQuaternion(rotation.copy(body.quaternion)); },
  worldToLocalDirection(world, out) { return out.copy(world).applyQuaternion(inverse.copy(body.quaternion).invert()); },
  getPointVelocity(world, out) {
   body.getVelocityAtWorldPoint(point.copy(world), result);
   return out.copy(result);
  },
  addForce(acceleration) { body.applyForce(force.copy(acceleration).scale(body.mass, force)); },
  addForceAtPosition(acceleration, position) {
   point.set(position.x - body.position.x, position.y - body.position.y, position.z - body.position.z);
   body.applyForce(force.copy(acceleration).scale(body.mass, force), point);
  },
  addTorque(acceleration) {
   rotation.copy(body.quaternion);
   inverse.copy(rotation).invert();
   angular.copy(acceleration).applyQuaternion(inverse).multiply(body.inertia).applyQuaternion(rotation);
   body.applyTorque(force.copy(angular));
  },
 };
}
