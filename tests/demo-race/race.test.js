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
const STEP = 1 / 120, LIMIT = 200;   // s, of a step (the fixed step's own) and of a race
// The sports car's size and wheels, as its model measures (bench/demo-race/sportscar.js): the page loads them, a test has no model.
const BODY = {halfExtents: [.97, CAR.chassis.halfHeight, 2.25], layout: {halfTrack: .83, frontAxle: 1.33, rearAxle: -1.32, wheelRadius: .36, wheelWidth: .3}};

// One lap or one stage with a driver alone on the road. Returns {racer, widest (m from the centre), lowest (m over the road)}.
function drive({route, sections, colliders = [], heightAt, race: raceSettings, car: onThisRoad}) {
  const host = createJoltHost(J), position = {}, quaternion = {};
  for (const mesh of [createRibbon(route, {section: sections.collider, heightAt}), ...colliders]) host.addMesh(mesh);
  const race = createRace({route, laps: 1, halfWidth: sections.half, ...raceSettings}), racer = race.add('rival'), slot = race.gridSlot(racer);
  const body = host.addBox({halfExtents: BODY.halfExtents, position: [slot.x, slot.y + CAR.drop, slot.z], mass: CAR.mass});
  const vehicle = createVehicle({J, jolt: host.jolt, body, layer: host.layers.moving, ...BODY.layout,
    suspensionMount: CAR.suspension.mount, suspensionMin: CAR.suspension.min, suspensionMax: CAR.suspension.max, ...CAR.setup, ...CAR.rival, transmission: CAR.transmission});
  vehicle.teleport(slot.x, slot.y + CAR.drop, slot.z, slot.heading);
  const driver = createTrackDriver({route, ...RIVAL_CAR, ...onThisRoad, pace: RIVALS[0].pace});
  for (let t = 0; t < 1; t += STEP) { vehicle.update({handBrake: true}, STEP); host.step(STEP); }
  race.start();
  let widest = 0, lowest = Infinity;
  for (let t = 0; t < LIMIT && !racer.finished; t += STEP) {
    host.readPose(body, position, quaternion);
    const {x, y, z, w} = quaternion;
    race.track(racer, position.x, position.y, position.z);
    vehicle.update(driver.drive({x: position.x, z: position.z, heading: Math.atan2(2 * (x * z + w * y), 1 - 2 * (x * x + y * y)), speed: vehicle.speed}, racer.distance), STEP);
    host.step(STEP);
    race.update(STEP);
    widest = Math.max(widest, Math.abs(racer.lateral)); lowest = Math.min(lowest, racer.height);
  }
  vehicle.dispose(); host.dispose();
  return {racer, widest, lowest, time: racer.time};
}

test('a rival laps the cloud circuit between its walls', () => {
  const route = createRoute(cloudCircuitPoints(), CLOUD_CIRCUIT.route), sections = createRoadSections(CLOUD_CIRCUIT.road);
  const {racer, widest, lowest} = drive({route, sections});
  console.log('cloud lap', racer.time?.toFixed(1), 'widest', widest.toFixed(1));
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
  const {racer, widest} = drive({route, sections, heightAt, colliders: [createRibbon(route, {section: stage.verge, heightAt})], race: {offMargin: 30, gridLane: 1.9}, car: VALLEY_STAGE.rivalCar});
  console.log('valley stage', racer.time?.toFixed(1), 'widest', widest.toFixed(1));
  assert.ok(racer.finished, `finished the stage (${racer.progress.toFixed(0)} m)`);
  assert.ok(widest < sections.half, `stayed on the asphalt: ${widest.toFixed(1)} m from the centre`);
});
