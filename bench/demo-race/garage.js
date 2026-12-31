// The cars of a race: each one the race car's model (sportscar.js) on the vehicle tool's race set-up, on the host's
// Jolt world. A car knows nothing of the road or the race: it is put somewhere, given the vehicle tool's input each
// step, and read back for drawing. Its engine, tyres, suspension, steering and aids are the vehicle tool's and Jolt's.
import * as THREE from 'three';
import {createVehicle} from '../../src/vehicle/index.js';
import {JOLT_HOST_DEFAULTS} from '../../src/core/index.js';
import {loadSportsCar} from './sportscar.js';
import {CAR} from './settings.js';

const PARK = 8;   // m between two cars before they are placed, so they are not made inside one another

// count: cars, the player's first. waterLevelAt(x, z): optional, the water a car can wade into (the vehicle tool's hook).
export async function createCars({J, host, scene, count, waterLevelAt}) {
 const models = await Promise.all(Array.from({length: count}, (_, index) => loadSportsCar(CAR.paints[index % CAR.paints.length])));
 const forward = new THREE.Vector3(), {chassis, suspension} = CAR;
 // The length the springs settle at under the car's own weight: their travel less the sag of a spring of this frequency.
 const rest = suspension.max - JOLT_HOST_DEFAULTS.gravity / (2 * Math.PI * CAR.setup.suspensionFrequency) ** 2;
 const cars = models.map((model, index) => {
  const body = host.addBox({halfExtents: [model.size.x / 2, chassis.halfHeight, model.size.z / 2], position: [index * PARK, 0, 0], mass: CAR.mass});
  const vehicle = createVehicle({J, jolt: host.jolt, body, layer: host.layers.moving, waterLevelAt, ...model.layout,
   suspensionMount: suspension.mount, suspensionMin: suspension.min, suspensionMax: suspension.max, ...CAR.setup, ...(index ? CAR.rival : CAR.player), transmission: CAR.transmission});
  // The model stands on y = 0 at its own origin: it hangs under the chassis centre so its arches meet the wheels.
  const group = new THREE.Group();
  model.body.position.set(0, suspension.mount - rest - model.layout.wheelRadius, -model.centreZ);
  group.add(model.body);
  scene.add(group, ...model.wheels);
  const car = {
   index, vehicle, group, position: group.position,
   heading: 0,   // rad about Y, 0 = +Z, positive toward +X
   get speed() { return vehicle.speed; },
   // Sets the car down on a place of the road: {x, y, z, heading}.
   place({x, y, z, heading}) { vehicle.teleport(x, y + CAR.drop, z, heading); car.read(); },
   // One physics step's input, the vehicle tool's. dt: s of the step.
   drive(input, dt) { vehicle.update(input, dt); model.brake(input.brake > 0 || (input.throttle < 0 && vehicle.speed > 1)); },
   // After the physics step: where the car and its wheels are now.
   read() {
    host.readPose(body, group.position, group.quaternion);
    vehicle.readWheels().forEach((wheel, i) => { model.wheels[i].position.copy(wheel.position); model.wheels[i].quaternion.copy(wheel.quaternion); });
    forward.set(0, 0, 1).applyQuaternion(group.quaternion);
    car.heading = Math.atan2(forward.x, forward.z);
   },
   dispose() { vehicle.dispose(); host.remove(body); scene.remove(group, ...model.wheels); model.dispose(); },
  };
  return car;
 });
 return {cars, dispose() { for (const car of cars) car.dispose(); }};
}
