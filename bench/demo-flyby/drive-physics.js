import {createJoltHost, createFixedStep} from '../../src/core/index.js';
import {createVehicle} from '../../src/vehicle/index.js';
import {Vector3, Quaternion, MathUtils} from 'three';
import {roadPages, roadMesh, starts, inBounds, distanceToRoad} from './drive-road.js';

import {createRoadDriver, roadTune} from './drive-train.js';

export const suspension = {mount: 0.15, min: 0.15, max: 0.4, rest: 0.33};
export function createDrivePhysics(J, suv, surface) {
  const host = createJoltHost(J);
  const stepper = createFixedStep(),
    position = new Vector3(),
    rotation = new Quaternion(),
    nose = new Vector3();
  const {height, sample, layer} = surface;
  let road, body, vehicle, pages;
  function dispose() {
    vehicle?.dispose();
    pages?.dispose();
    if (body) host.remove(body);
    if (road) host.remove(road.body);
    host.dispose();
  }
  try {
    road = roadMesh(host, surface);
    if (layer?.network) pages = roadPages(host, layer);
    body = host.addBox({
      halfExtents: [suv.size.x / 2, 0.25, suv.size.z / 2],
      position: [609, 27, 755],
      mass: suv.mass ?? 1500,
    });
    vehicle = createVehicle({
      J,
      jolt: host.jolt,
      body,
      layer: host.layers.moving,
      ...suv.layout,
      suspensionMount: suspension.mount,
      suspensionMin: suspension.min,
      suspensionMax: suspension.max,
      suspensionFrequency: 1.55,
      suspensionDamping: 0.74,
      coastBrake: 0.21,
      engineTorque: 340,
      maxSteerDegrees: 37,
      ...suv.tune,
      ...(surface.living ? roadTune : {}),
    });
  } catch (error) {
    dispose();
    throw error;
  }
  const driver = surface.living ? createRoadDriver(vehicle) : null;
  const input = {steer: 0, throttle: 0, handBrake: false},
    r = {};
  let safe = {...starts.coast},
    heading,
    elapsed = 0;
  function read() {
    host.readPose(body, position, rotation);
    nose.set(0, 0, 1).applyQuaternion(rotation);
    heading = Math.atan2(nose.x, nose.z);
    vehicle.readWheels();
    driver?.read();
  }
  function recover(start) {
    if (start) safe = {...start};
    const {x, z, heading: h} = safe;
    pages?.update(x, z);
    vehicle.teleport(x, height(x, z) + suv.layout.wheelRadius + 0.49, z, h);
    stepper.reset();
    input.steer = input.throttle = elapsed = 0;
    driver?.reset();
    input.brake = driver ? 1 : 0;
    input.handBrake = true;
    for (let i = 0; i < 72; i++) {
      vehicle.update(input);
      host.step(stepper.step);
    }
    read();
  }
  recover(layer?.network?.starts.departure ?? starts.coast);
  let wetness = 0;
  function step(dt, controls, rain = 0) {
    // One static material for the bounded corridor. Quantize changes to
    // avoid a JS/WASM call on every substep during a weather transition.
    const film = Math.round(MathUtils.clamp(rain, 0, 1) * 32) / 32;
    if (layer && wetness !== film) {
      wetness = film;
      road.body.SetFriction(1 - 0.24 * wetness);
      pages?.setFriction(1 - 0.24 * wetness);
    }
    const {steer, throttle, handBrake} = controls;
    input.handBrake = handBrake;
    input.steer = MathUtils.damp(input.steer, steer, steer ? 7 : 11, dt);
    if (driver) driver.apply(input, controls, dt);
    else {
      const limit = throttle < 0 ? 4 : 11.2;
      input.throttle = handBrake
        ? 0
        : throttle * MathUtils.clamp((limit - vehicle.speed * Math.sign(throttle)) / 1.6, 0, 1);
    }
    pages?.update(position.x, position.z);
    stepper.advance(dt, advance);
    read();
    const {x, y, z} = position;
    if (!inBounds(x, z, layer) || y < height(x, z) - 0.1 || !Number.isFinite(y)) {
      recover();
      return false;
    }
    elapsed += dt;
    if (
      elapsed > 0.5 &&
      Math.abs(vehicle.speed) > 1 &&
      (layer ? x > layer.westEnd + 4 : distanceToRoad(x, z) < 3 && x > 172) &&
      sample(x, z, r) &&
      !r.rail &&
      r.level >= 0.75 &&
      r.distance < r.half - 1.08 &&
      vehicle.wheels.every(
        (w) =>
          w.grounded &&
          sample(w.position.x, w.position.z, r) &&
          !r.rail &&
          r.level >= 0.75 &&
          r.distance < r.half,
      )
    ) {
      safe = {x, z, heading};
      elapsed = 0;
    }
    return true;
  }
  function advance(t) {
    vehicle.update(input);
    host.step(t);
  }
  return {
    host,
    road,
    pages,
    vehicle,
    driver,
    position,
    rotation,
    nose,
    get steering() {
      return input.steer;
    },
    get heading() {
      return heading;
    },
    step,
    recover,
    dispose,
  };
}
