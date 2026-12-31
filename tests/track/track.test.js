// The track tool: a route cut into frames, ribbons swept along it, the rules of a race, and a driver that takes the
// vehicle tool's car round a banked circuit laid as a mesh on the core Jolt host.
import test from 'node:test';
import assert from 'node:assert/strict';
import initJolt from 'jolt-physics';
import {createJoltHost} from '../../src/core/index.js';
import {createVehicle} from '../../src/vehicle/index.js';
import {createRace, createRibbon, createRoadPosts, createRoadSections, createRoute, createTrackDriver} from '../../src/track/index.js';

// An oval with two rises, run so that every curve is a left turn.
const OVAL = {radiusX: 70, radiusZ: 120, rise: 4, points: 16};
const ovalPoints = () => Array.from({length: OVAL.points}, (_, i) => {
  const angle = i / OVAL.points * Math.PI * 2;
  return {x: -OVAL.radiusX * Math.cos(angle), y: OVAL.rise * Math.sin(angle * 2), z: OVAL.radiusZ * Math.sin(angle)};
});
const length = v => Math.hypot(v.x, v.y, v.z), dot = (a, b) => a.x * b.x + a.y * b.y + a.z * b.z;
const WALLED = {barrier: 1};   // a plain wall on each side

test('a circuit is cut into even, orthonormal frames that turn and bank to the left', () => {
  const route = createRoute(ovalPoints(), {bankSpeed: 25});
  assert.ok(route.closed && route.length > 550 && route.length < 650, `length ${route.length}`);
  assert.ok(Math.abs(route.spacing - 2) < .05);
  for (let d = 0; d < route.length; d += 37) {
    const {tangent, left, up, bank, curvature} = route.frame(d);
    for (const axis of [tangent, left, up]) assert.ok(Math.abs(length(axis) - 1) < 1e-3);
    assert.ok(Math.abs(dot(tangent, left)) < 1e-3 && Math.abs(dot(left, up)) < 1e-3);
    assert.ok(up.y > .8, 'the road faces up');
    assert.ok(curvature > 0 && bank > 0 && left.y < 0, 'a left turn: the left edge is the low one');
  }
  // At the first point it runs toward +Z: its left is +X.
  const start = route.frame(0);
  assert.ok(start.tangent.z > .95 && start.left.x > .9);
  assert.ok(Math.abs(route.headingAt(0)) < .1);
});

test('a point is found against the road, and the route wraps', () => {
  const route = createRoute(ovalPoints());
  const frame = route.frame(200), p = frame.position, l = frame.left;
  const found = route.locate(p.x + l.x * 3, p.y + l.y * 3 + .5, p.z + l.z * 3);
  assert.ok(Math.abs(found.distance - 200) < .5 && Math.abs(found.lateral - 3) < .1 && Math.abs(found.height - .5) < .1, JSON.stringify(found));
  assert.ok(Math.abs(route.locate(p.x, p.y, p.z, 190).distance - 200) < .5, 'found from a nearby hint');
  assert.equal(route.wrap(route.length + 5), 5);
  const stage = createRoute(ovalPoints(), {closed: false});
  assert.equal(stage.wrap(stage.length + 5), stage.length);
  assert.throws(() => createRoute([{x: 0, y: 0, z: 0}]), /three or more/);
  assert.throws(() => createRoute(ovalPoints(), {width: 3}), /Unknown route option/);
});

test('a ribbon faces up, closes on itself and can lie on a ground', () => {
  const route = createRoute(ovalPoints()), sections = createRoadSections();
  const {positions, indices, rows, columns, uvs} = createRibbon(route, {section: sections.surface});
  assert.equal(positions.length, rows * columns * 3);
  for (let k = 0; k < indices.length; k += 3) {
    const [a, b, c] = [0, 1, 2].map(n => indices[k + n] * 3);
    const ux = positions[b] - positions[a], uz = positions[b + 2] - positions[a + 2], vx = positions[c] - positions[a], vz = positions[c + 2] - positions[a + 2];
    assert.ok(uz * vx - ux * vz > 0, 'triangle faces up');
  }
  const last = (rows - 1) * columns * 3;
  for (let n = 0; n < columns * 3; n++) assert.ok(Math.abs(positions[n] - positions[last + n]) < 1e-3, 'last row meets the first');
  assert.ok(Math.abs(uvs[uvs.length - 1] - route.length) < 1e-3, 'v runs in metres');
  const ground = createRibbon(route, {section: [{offset: 20, height: 0, ground: true}, {offset: 10, height: 0, ground: true}], heightAt: () => 42});
  assert.equal(ground.positions[1], 42);
  assert.throws(() => createRibbon(route, {section: [{offset: 1, height: 0, ground: true}, {offset: 0, height: 0}]}), /heightAt/);
  // Open, the collider runs kerb, asphalt, kerb; with walls or rails it has a wall on each guarded side.
  assert.equal(sections.collider.length, 4);
  assert.equal(createRoadSections({kerb: 0, deck: 0}).collider.length, 2);
  assert.equal(createRoadSections(WALLED).collider.length, 8);
  const guarded = createRoadSections({rail: .75, fence: 2.4, sides: -1});
  assert.equal(guarded.rails.length, 1); assert.equal(guarded.fences.length, 1); assert.equal(guarded.posts.rail.length, 1);
  assert.equal(guarded.collider.at(-1).height, 2.4, 'the guarded side is walled as high as its fence');
  assert.ok(guarded.collider[0].offset > 0 && guarded.collider[0].height < 1, 'the other side is open');
  const posts = createRoadPosts(route, guarded.posts.fence[0], guarded.posts.every);
  assert.equal(posts.matrices.length, posts.count * 16);
  assert.ok(posts.count > 100 && Math.abs(posts.matrices[5] - (2.4 + .5)) < 1e-3, 'a post every few metres, as tall as the fence and its foot');
  // A road on the ground: its banks end on the host's ground, and say so.
  const banked = createRoadSections({deck: 0, shoulder: 3});
  assert.ok(banked.shoulders[0][0].ground && banked.collider[0].ground && banked.collider.at(-1).ground);
  assert.throws(() => createRibbon(route, {section: banked.shoulders[0]}), /heightAt/);
});

test('a race counts laps, sectors and places, and ends when all have finished', () => {
  const route = createRoute(ovalPoints()), race = createRace({route, laps: 2, sectors: 2});
  const fast = race.add('fast'), slow = race.add('slow'), events = [];
  race.subscribe(event => events.push(event));
  const slot = race.gridSlot(slow);
  assert.ok(slot.distance > route.length - 20, 'the grid stands behind the line');
  race.start();
  const frame = {position: {}, tangent: {}, left: {}, up: {}}, STEP = 1 / 60;
  const run = (racer, speed, t) => { const {position: p} = route.frame(-8 + speed * t, frame); race.track(racer, p.x, p.y, p.z); };
  for (let t = 0; race.state !== 'finished' && t < 200; t += STEP) { run(fast, 40, t); run(slow, 25, t); race.update(STEP); }
  assert.equal(race.state, 'finished');
  assert.equal(fast.place, 1); assert.equal(slow.place, 2);
  assert.equal(fast.lapTimes.length, 2);
  assert.ok(Math.abs(fast.lapTimes[1] - route.length / 40) < .1, `lap time ${fast.lapTimes[1]}`);
  assert.equal(events.filter(event => event.type === 'track:lap' && event.racer === fast).length, 2);
  assert.equal(events.filter(event => event.type === 'track:sector' && event.racer === fast).length, 2);
  assert.equal(events.filter(event => event.type === 'track:finish').length, 2);
  race.reset();
  assert.equal(race.state, 'grid'); assert.equal(fast.lapTimes.length, 0);
});

test('a racer that leaves the road, or runs it backwards, is told; a stage ends at the end of the road', () => {
  const route = createRoute(ovalPoints(), {closed: false}), race = createRace({route}), racer = race.add('one'), events = [];
  race.subscribe(event => events.push(event.type));
  race.start();
  const frame = {position: {}, tangent: {}, left: {}, up: {}}, STEP = 1 / 60;
  const at = (distance, lateral = 0) => { const {position: p, left: l} = route.frame(distance, frame); race.track(racer, p.x + l.x * lateral, p.y, p.z + l.z * lateral); race.update(STEP); };
  for (let t = 0; t < 2; t += STEP) at(40, 15);
  assert.ok(racer.off && events.includes('track:off'));
  const back = race.rescue(racer);
  assert.ok(Number.isFinite(back.x) && Number.isFinite(back.heading));
  for (let t = 0; t < 2; t += STEP) at(60 - t * 10);
  assert.ok(racer.wrongWay);
  for (let d = 40; d <= route.length && !racer.finished; d += .5) at(d);
  assert.ok(racer.finished && race.state === 'finished');
});

const J = await initJolt();
test('a driver takes the vehicle round a banked mesh circuit without leaving it', () => {
  const STEP = 1 / 60, CHASSIS = {halfExtents: [.9, .25, 2.1], mass: 1500, drop: 1};
  const route = createRoute(ovalPoints(), {bankSpeed: 22}), sections = createRoadSections(WALLED);
  const host = createJoltHost(J);
  host.addMesh(createRibbon(route, {section: sections.collider}));
  const race = createRace({route, laps: 1}), racer = race.add('car'), slot = race.gridSlot(racer);
  const body = host.addBox({halfExtents: CHASSIS.halfExtents, position: [slot.x, slot.y + CHASSIS.drop, slot.z], mass: CHASSIS.mass});
  const vehicle = createVehicle({J, jolt: host.jolt, body, layer: host.layers.moving});
  vehicle.teleport(slot.x, slot.y + CHASSIS.drop, slot.z, slot.heading);
  const driver = createTrackDriver({route}), position = {}, quaternion = {};
  for (let t = 0; t < 1; t += STEP) { vehicle.update({}); host.step(STEP); }
  race.start();
  let widest = 0, lowest = Infinity, fastest = 0;
  for (let t = 0; t < 120 && !racer.finished; t += STEP) {
    host.readPose(body, position, quaternion);
    const {x, y, z, w} = quaternion, heading = Math.atan2(2 * (x * z + w * y), 1 - 2 * (x * x + y * y));
    race.track(racer, position.x, position.y, position.z);
    vehicle.update(driver.drive({x: position.x, z: position.z, heading, speed: vehicle.speed}, racer.distance));
    host.step(STEP);
    race.update(STEP);
    widest = Math.max(widest, Math.abs(racer.lateral)); lowest = Math.min(lowest, racer.height); fastest = Math.max(fastest, vehicle.speed);
  }
  assert.ok(racer.finished, `finished the lap (progress ${racer.progress.toFixed(0)} of ${route.length.toFixed(0)} m)`);
  assert.ok(widest < sections.half, `stayed between the kerbs: ${widest.toFixed(2)} m from the centre`);
  assert.ok(lowest > 0, `stayed on the road: ${lowest.toFixed(2)} m`);
  assert.ok(fastest > 15, `drove: ${fastest.toFixed(1)} m/s at most`);
  assert.throws(() => host.addMesh({positions: [0, 0, 0], indices: [0, 0, 0]}), /mesh needs/);
  vehicle.dispose(); host.dispose();
});
