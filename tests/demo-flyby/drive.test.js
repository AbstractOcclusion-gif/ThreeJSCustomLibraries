import {test, after} from 'node:test';
import assert from 'node:assert/strict';
import initJolt from 'jolt-physics';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {createDrivePhysics} from '../../bench/demo-flyby/drive-physics.js';
import {coastRoad, sideRoad, starts, approachHeight} from '../../bench/demo-flyby/drive-road.js';
import {driveInput} from '../../bench/demo-flyby/drive-input.js';
import {decodeCoast} from '../../bench/demo-flyby/coast.js';
import {decodeRelief} from '../../bench/demo-flyby/relief.js';
import {createRoadSampler} from '../../bench/demo-flyby/networks.js';
import {gradeRoads} from '../../bench/demo-flyby/road-grade.js';
import {rootHeight} from '../../bench/demo-flyby/cover.js';
import {decodeDistrict} from '../../bench/demo-flyby/district.js';
import {createVillage} from '../../bench/demo-flyby/village.js';
import {createBuildings} from '../../bench/demo-flyby/buildings.js';
import {createWalls} from '../../bench/demo-flyby/walls.js';
import {observations, matchWall} from '../../bench/demo-flyby/frontage-evidence.js';
import {PerspectiveCamera} from 'three';
const asset = (name) =>
  Uint8Array.from(readFileSync(new URL('../../bench/demo-flyby/assets/' + name, import.meta.url)));
const packed = (name) => Uint8Array.from(gunzipSync(asset(name + '.gz'))).buffer;
const world = decodeCoast(packed('collioure')),
  sample = createRoadSampler(packed('networks'));
gradeRoads(world, sample);
const lots = new Int16Array(asset('buildings.bin').buffer),
  buildings = createBuildings();
const district = decodeDistrict(packed('district')),
  surveyOnly = {value: false};
const village = createVillage(lots, world, {surveyOnly}, '', buildings, {
  district,
  data: asset('colours.bin'),
  architecture: {enabled: true, budget: {level: 4}},
});
const strips = createWalls(JSON.parse(new TextDecoder().decode(asset('networks.json'))).walls, world, {}, '');
world.relief = decodeRelief(packed('relief'));
world.heightAt = approachHeight(world.heightAt);
const height = (x, z) => rootHeight(world, x, z, 1.5);
const J = await initJolt();
// Bench Kenney mesh measurements after loadSuv's 3.9 m normalization.
const suv = {
  size: {x: 2.166667, z: 3.9},
  layout: {
    halfTrack: 0.613889,
    frontAxle: 1.097778,
    rearAxle: -0.808889,
    wheelRadius: 0.433333,
    wheelWidth: 0.505556,
  },
};
const create = () =>
  createDrivePhysics(J, suv, {height, sample, buildings, walls: strips.mesh.geometry.attributes.position});
after(() => {
  village.dispose();
  strips.dispose();
});
test('input release cancels simultaneous pedals, steering, keyboard and handbrake', () => {
  const input = driveInput();
  input.held.set(5, 'go');
  input.axis(-2);
  assert.deepEqual(input.read(), {steer: -1, throttle: 1, handBrake: false});
  input.held.set('Space', 'park');
  assert.equal(input.read().handBrake, true);
  input.clear();
  assert.deepEqual(input.read(), {steer: 0, throttle: 0, handBrake: false});
});
test('all five oriented sections resolve, no stale lot or party wall inherits an opening', () => {
  const [far, near, parts] = village.mesh.children;
  let matches = 0;
  for (const id of [2012, 1999, 2440]) {
    const x = lots[id * 8] / 4,
      z = lots[id * 8 + 1] / 4;
    const lot = buildings.near(x, z).find((b) => b.x === x && b.z === z);
    for (const edge of lot.hull.edges) {
      const w = matchWall(id, edge);
      if (!w) {
        for (const i of edge.quads ?? []) assert.equal(near.geometry.attributes.observation.getX(i), 0);
        continue;
      }
      matches++;
      assert.equal(matchWall(id + 1, edge), undefined);
      assert.equal(matchWall(id, {...edge, span: edge.span + 0.1}), undefined);
      assert.equal(matchWall(id, {...edge, c: -edge.c, s: -edge.s}), undefined);
      assert.ok(w.unknown.includes('entrance'));
      assert.equal(near.geometry.attributes.observation.getX(edge.quads[0]), id === 2440 ? 5 : w.observed.groups);
    }
  }
  assert.equal(matches, observations.length);
  const camera = new PerspectiveCamera(60, 1.7, 0.65, 22000);
  surveyOnly.value = true;
  for (const m of [near, far]) {
    assert.equal(m.material.uniforms.surveyOnly, surveyOnly);
    assert.ok(
      m.material.fragmentShader.indexOf('if(surveyOnly') < m.material.fragmentShader.indexOf('if(trueColours)'),
    );
  }
  for (const z of [494, 1100, 494]) {
    camera.position.set(-32, 12, z);
    camera.lookAt(-60, 9, 469);
    village.update(camera);
    assert.equal(parts.visible, false);
  }
  surveyOnly.value = false;
  village.update(camera);
  assert.equal(parts.visible, true);
});
const idle = {steer: 0, throttle: 0, handBrake: false};
function run(car, frames, throttle = 0, steer = 0, handBrake = false) {
  for (let f = 0; f < frames; f++) car.step(1 / 60, {steer, throttle, handBrake});
}
test('repeat creation and disposal, idle hold, steering, stop, reverse and recovery', () => {
  for (let cycle = 0; cycle < 3; cycle++) {
    const car = create();
    try {
      run(car, 120);
      assert.ok(car.vehicle.wheels.every((w) => w.grounded));
      assert.ok(Math.abs(car.vehicle.speed) < 0.08);
      const h = car.heading;
      run(car, 68, 1);
      run(car, 18, 1, -0.28);
      assert.ok(Math.abs(car.heading - h) > 0.02);
      run(car, 120, 0, 0, true);
      assert.ok(Math.abs(car.vehicle.speed) < 0.1);
      run(car, 100, -1);
      assert.ok(car.vehicle.speed < -0.5);
      car.recover();
      assert.ok(car.vehicle.wheels.every((w) => w.grounded));
      const {x, z} = car.position;
      car.vehicle.teleport(50, 5, 50);
      assert.equal(car.step(1 / 60, idle), false);
      assert.ok(Math.hypot(car.position.x - x, car.position.z - z) < 0.15);
    } finally {
      car.dispose();
    }
  }
});
// A virtual test driver only. Never imported into Flyby.
function traverse(route, start) {
  const path = [];
  let dist = 0,
    maxGrade = 0,
    minWidth = Infinity;
  for (let i = 1; i < route.length; i++) {
    const [a, b] = route[i - 1],
      dx = route[i][0] - a,
      dz = route[i][1] - b,
      L = Math.hypot(dx, dz);
    for (let t = 0; t < L; t += 0.5) {
      const x = a + (dx * t) / L,
        z = b + (dz * t) / L,
        h = height(x, z),
        r = {};
      if (path.length)
        maxGrade = Math.max(
          maxGrade,
          Math.abs(path.at(-1).h - h) / Math.hypot(path.at(-1).x - x, path.at(-1).z - z),
        );
      assert.ok(sample(x, z, r) && r.level >= 0.75 && !r.rail && r.distance < r.half, `pavement ${x},${z}`);
      minWidth = Math.min(minWidth, 2 * r.half);
      path.push({x, z, h});
    }
    dist += L;
  }
  const car = create();
  try {
    car.recover(start);
    let i = 0,
      maxOffset = 0,
      miss = 0,
      error = 0,
      frames = 0;
    for (let n = 0; n < 8500; n++) {
      const {x, z} = car.position;
      const d = (j) => Math.hypot(x - path[j].x, z - path[j].z);
      while (i < path.length - 1 && d(i + 1) <= d(i)) i++;
      if (i >= path.length - 5) break;
      const p = path[Math.min(i + 9, path.length - 1)],
        a = Math.atan2(p.x - x, p.z - z) - car.heading;
      const steer = Math.max(-1, Math.min(1, -2.35 * Math.atan2(Math.sin(a), Math.cos(a))));
      const throttle = car.vehicle.speed < 5.7 ? 0.65 : 0;
      assert.ok(car.step(1 / 60, {steer, throttle, handBrake: false}), 'no automatic recovery');
      maxOffset = Math.max(maxOffset, d(i));
      frames++;
      if (!car.vehicle.wheels.every((w) => w.grounded)) miss++;
      if (n % 12 === 0)
        for (const {
          position: {x, z},
        } of car.vehicle.wheels) {
          const h = height(x, z);
          const hit = car.host.raycast({x, y: h + 0.14, z}, {x, y: h - 0.15, z});
          assert.ok(hit);
          error = Math.max(error, Math.abs(hit.point.y - h));
        }
    }
    console.log({dist, maxGrade, minWidth, maxOffset, miss, frames, error, end: car.position.toArray()});
    assert.ok(i >= path.length - 5, 'reach harbour');
    assert.ok(error < 0.01 && miss / frames < 0.05);
  } finally {
    car.dispose();
  }
}
test('coast road wheel tracks against graded clipmap triangles', () => traverse(coastRoad.slice(1), starts.coast));
test('turn from the side road at the junction', () =>
  traverse([...sideRoad, ...coastRoad.slice(21)], starts.junction));
test('lot 838 physically stops the chassis and camera at the inside of the bend', () => {
  const car = create();
  try {
    // North-facing, into the surveyed south elevation.
    car.recover({x: 195, z: 790, heading: Math.PI});
    const hit = car.host.raycast({x: 195, y: 7, z: 790}, {x: 195, y: 7, z: 782});
    assert.ok(hit && hit.distance > 2 && hit.distance < 4);
    run(car, 180, 1);
    assert.ok(car.position.z > 788 && car.position.z < 789.6);
    assert.ok(Math.abs(car.vehicle.speed) < 0.2);
  } finally {
    car.dispose();
  }
});
test('handbrake holds on a descent', () => {
  const car = create();
  try {
    car.recover({x: 270, z: 698, heading: -1.6});
    const p = car.position.clone();
    run(car, 300, 0, 0, true);
    assert.ok(car.position.distanceTo(p) < 0.2);
  } finally {
    car.dispose();
  }
});

test('all four road stops settle on paved ground before the span', () => {
  const car = create();
  try {
    for (const spot of Object.values(starts)) {
      car.recover(spot);
      run(car, 120);
      const r = {};
      assert.ok(sample(spot.x, spot.z, r) && !r.rail && r.level >= 0.75 && r.distance < 0.6);
      assert.ok(car.vehicle.wheels.every((w) => w.grounded));
      assert.ok(Math.abs(car.vehicle.speed) < 0.1);
    }
  } finally {
    car.dispose();
  }
});
