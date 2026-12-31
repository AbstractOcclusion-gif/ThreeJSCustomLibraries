// The race demo's two roads, driven without a page: the rivals' drivers take the demo's car, on the demo's settings,
// round the cloud circuit and down the valley stage, on the core Jolt host, and stay on the road.
import test from 'node:test';
import assert from 'node:assert/strict';
import initJolt from 'jolt-physics';
import {createJoltHost} from '../../src/core/index.js';
import {createVehicle} from '../../src/vehicle/index.js';
import {createRace, createRibbon, createRoadSections, createRoute, createTrackDriver} from '../../src/track/index.js';
import {CAR, RIVALS, RIVAL_CAR} from '../../bench/demo-race/settings.js';
import {CLOUD_CIRCUIT, cloudCircuitPoints} from '../../bench/demo-race/levels/clouds-route.js';
import {createValleyStage, VALLEY_STAGE} from '../../bench/demo-race/levels/valley-route.js';

const J = await initJolt();
const STEP = 1 / 60, LIMIT = 200;   // s, of a step and of a race
// The SUV's size and wheels, as its model measures (bench/vehicle/suv.js): the page loads them, a test has no model.
const SUV = {halfExtents: [.95, CAR.chassis.halfHeight, 1.95], layout: {halfTrack: .8, frontAxle: 1.2, rearAxle: -1.2, wheelRadius: .33, wheelWidth: .25}};

// One lap or one stage with a driver alone on the road. Returns {racer, widest (m from the centre), lowest (m over the road)}.
function drive({route, sections, colliders = [], heightAt, race: raceSettings, car: onThisRoad}) {
  const host = createJoltHost(J), force = new J.Vec3(0, 0, 0), position = {}, quaternion = {};
  for (const mesh of [createRibbon(route, {section: sections.collider, heightAt}), ...colliders]) host.addMesh(mesh);
  const race = createRace({route, laps: 1, halfWidth: sections.half, ...raceSettings}), racer = race.add('rival'), slot = race.gridSlot(racer);
  const body = host.addBox({halfExtents: SUV.halfExtents, position: [slot.x, slot.y + CAR.drop, slot.z], mass: CAR.chassis.mass});
  const vehicle = createVehicle({J, jolt: host.jolt, body, layer: host.layers.moving, ...SUV.layout,
    suspensionMount: CAR.suspension.mount, suspensionMin: CAR.suspension.min, suspensionMax: CAR.suspension.max, ...CAR.drive, transmission: CAR.transmission});
  vehicle.teleport(slot.x, slot.y + CAR.drop, slot.z, slot.heading);
  const driver = createTrackDriver({route, ...RIVAL_CAR, ...onThisRoad, pace: RIVALS[0].pace});
  for (let t = 0; t < 1; t += STEP) { vehicle.update({handBrake: true}); host.step(STEP); }
  race.start();
  let widest = 0, lowest = Infinity;
  for (let t = 0; t < LIMIT && !racer.finished; t += STEP) {
    host.readPose(body, position, quaternion);
    const {x, y, z, w} = quaternion;
    race.track(racer, position.x, position.y, position.z);
    vehicle.update(driver.drive({x: position.x, z: position.z, heading: Math.atan2(2 * (x * z + w * y), 1 - 2 * (x * x + y * y)), speed: vehicle.speed}, racer.distance));
    // The demo's downforce (garage.js): along the car's own up.
    if (vehicle.wheels.some(wheel => wheel.grounded)) {
      const press = -CAR.downforce * vehicle.speed * vehicle.speed;
      force.Set(2 * (x * y - w * z) * press, (1 - 2 * (x * x + z * z)) * press, 2 * (y * z + w * x) * press);
      host.bodies.AddForce(body.GetID(), force, J.EActivation_Activate);
    }
    host.step(STEP);
    race.update(STEP);
    widest = Math.max(widest, Math.abs(racer.lateral)); lowest = Math.min(lowest, racer.height);
  }
  vehicle.dispose(); host.dispose(); J.destroy(force);
  return {racer, widest, lowest};
}

test('a rival laps the cloud circuit between its walls', () => {
  const route = createRoute(cloudCircuitPoints(), CLOUD_CIRCUIT.route), sections = createRoadSections(CLOUD_CIRCUIT.road);
  const {racer, widest, lowest} = drive({route, sections});
  assert.ok(racer.finished, `finished the lap (${racer.progress.toFixed(0)} of ${route.length.toFixed(0)} m)`);
  assert.ok(racer.time < 80, `lap time ${racer.time.toFixed(1)} s`);
  assert.ok(widest < sections.half && lowest > 0, `on the road: ${widest.toFixed(1)} m from the centre, ${lowest.toFixed(2)} m over it`);
});

test('the valley road lies clear of its ground, and a rival drives the stage on the asphalt', () => {
  const stage = createValleyStage(), heightAt = stage.land.heightAt;
  const route = createRoute(stage.points, VALLEY_STAGE.route), sections = createRoadSections(VALLEY_STAGE.road);
  for (let distance = 0; distance < route.length; distance += route.spacing) {
    const {position} = route.frame(distance);
    assert.ok(position.y > heightAt(position.x, position.z), `the ground comes through the road at ${distance.toFixed(0)} m`);
    assert.ok(position.y > stage.land.waterLevel, 'the road is above the river');
    assert.ok(stage.keepClear(position.x, position.z, 0), 'the road is kept clear');
  }
  const {racer, widest} = drive({route, sections, heightAt, colliders: [createRibbon(route, {section: stage.verge, heightAt})], race: {offMargin: 30, gridLane: 1.9}, car: {cornerGrip: 13, braking: 8.5}});
  assert.ok(racer.finished, `finished the stage (${racer.progress.toFixed(0)} m)`);
  assert.ok(widest < sections.half, `stayed on the asphalt: ${widest.toFixed(1)} m from the centre`);
});
