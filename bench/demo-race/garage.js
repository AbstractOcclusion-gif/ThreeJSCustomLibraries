// The cars of a race: each one the vehicle page's SUV on the vehicle tool, set up as settings.js says, on the host's
// Jolt world. A car knows nothing of the road or the race: it is put somewhere, given the vehicle tool's input each
// step, and read back for drawing. Its engine, tyres and suspension are the vehicle tool's and Jolt's.
import * as THREE from 'three';
import {createVehicle} from '../../src/vehicle/index.js';
import {loadSuv} from '../vehicle/suv.js';
import {CAR} from './settings.js';

const PARK = 6;   // m between two cars before they are placed, so they are not made inside one another

// waterLevelAt(x, z): optional, the water a car can wade into (the vehicle tool's hook).
export async function createCars({J, host, scene, count, waterLevelAt}) {
 const suvs = await Promise.all(Array.from({length: count}, () => loadSuv()));
 const force = new J.Vec3(0, 0, 0), up = new THREE.Vector3(), forward = new THREE.Vector3();
 const {chassis, suspension} = CAR;
 const cars = suvs.map((suv, index) => {
  const body = host.addBox({halfExtents: [suv.size.x / 2, chassis.halfHeight, suv.size.z / 2], position: [index * PARK, 0, 0], mass: chassis.mass});
  const vehicle = createVehicle({J, jolt: host.jolt, body, layer: host.layers.moving, waterLevelAt, ...suv.layout,
   suspensionMount: suspension.mount, suspensionMin: suspension.min, suspensionMax: suspension.max, ...CAR.drive, transmission: CAR.transmission});
  // The model stands on y = 0 at its own origin: it hangs under the chassis centre so its arches meet the wheels.
  const group = new THREE.Group(), tint = new THREE.Color(CAR.tints[index % CAR.tints.length]);
  suv.body.position.set(0, suspension.mount - suspension.rest - suv.layout.wheelRadius, -suv.centreZ);
  group.add(suv.body);
  scene.add(group, ...suv.wheels);
  for (const part of [suv.body, ...suv.wheels]) part.traverse(node => { if (node.isMesh) for (const material of [].concat(node.material)) material.color.multiply(tint); });
  const car = {
   index, vehicle, group, position: group.position,
   heading: 0,   // rad about Y, 0 = +Z, positive toward +X
   get speed() { return vehicle.speed; },
   // Sets the car down on a place of the road: {x, y, z, heading}.
   place({x, y, z, heading}) { vehicle.teleport(x, y + CAR.drop, z, heading); car.read(); },
   // One physics step's input: the vehicle tool's, and the air pressing the car on the road as it goes faster.
   drive(input) {
    vehicle.update(input);
    if (!vehicle.wheels.some(wheel => wheel.grounded)) return;
    const press = -CAR.downforce * vehicle.speed * vehicle.speed;
    up.set(0, 1, 0).applyQuaternion(group.quaternion);
    force.Set(up.x * press, up.y * press, up.z * press);
    host.bodies.AddForce(body.GetID(), force, J.EActivation_Activate);
   },
   // After the physics step: where the car and its wheels are now.
   read() {
    host.readPose(body, group.position, group.quaternion);
    vehicle.readWheels().forEach((wheel, i) => { suv.wheels[i].position.copy(wheel.position); suv.wheels[i].quaternion.copy(wheel.quaternion); });
    forward.set(0, 0, 1).applyQuaternion(group.quaternion);
    car.heading = Math.atan2(forward.x, forward.z);
   },
   dispose() { vehicle.dispose(); host.remove(body); scene.remove(group, ...suv.wheels); suv.dispose(); },
  };
  return car;
 });
 return {cars, dispose() { for (const car of cars) car.dispose(); J.destroy(force); }};
}
