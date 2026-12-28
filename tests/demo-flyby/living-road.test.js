import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Scene, Vector3, PerspectiveCamera} from 'three';
import {createRoadLayer, housesStart, bridgeStart} from '../../bench/demo-flyby/living-road.js';
import {createStreets} from '../../bench/demo-flyby/street-lights.js';
import {showRoad} from '../../bench/demo-flyby/road-finish.js';
import {createDrivePhysics} from '../../bench/demo-flyby/drive-physics.js';
import profile from '../../bench/demo-flyby/assets/drive-profile.json' with {type: 'json'};
import {starts} from '../../bench/demo-flyby/drive-road.js';
import {rootHeight} from '../../bench/demo-flyby/cover.js';
import {world, buildings, strips, suv, J, traverse, run, idle} from './drive-fixture.js';

const layer = createRoadLayer();
const cut = {heightAt: layer.filter(world.heightAt)};
const bed = (x, z) => rootHeight(cut, x, z, 1.5);
const height = layer.surface(bed);
const sample = layer.query;
const create = () =>
  createDrivePhysics(J, suv, {
    height,
    layer,
    bed,
    sample,
    buildings,
    walls: strips.mesh.geometry.attributes.position,
  });
const track = {height, sample, create};
const {main, arm, join, entry, exit} = profile;
test('coast, narrow street and both bridge landings on one surface', () => {
  const result = traverse(main.slice(12, -5), starts.coast, track);
  assert.ok(result.dist > 720 && result.maxOffset < 0.65 && result.miss / result.frames < 0.002);
});
test('fork has a continuous turning surface, including the wet descent', () => {
  const route = [...arm.slice(4), ...main.slice(join, -5)];
  for (const rain of [0, 1]) {
    const result = traverse(route, starts.junction, {...track, rain});
    assert.ok(result.dist > 380 && result.maxOffset < 1.6 && result.miss / result.frames < 0.01);
  }
});
test('five stops settle and the low bridge has a traversable top with two separate railings', () => {
  const car = create();
  try {
    console.log('Corridor triangles', car.road.count);
    assert.ok(car.road.count < 34000);
    for (const start of [starts.coast, starts.junction, housesStart, starts.bay, bridgeStart]) {
      car.recover(start);
      run(car, 110);
      assert.ok(car.vehicle.wheels.every((w) => w.grounded));
      assert.ok(Math.abs(car.vehicle.speed) < 0.1);
    }
    const [x, z, y] = main[(entry + exit) / 2];
    for (const sign of [-1, 1]) {
      const hit = car.host.raycast({x, y: y + 0.42, z}, {x, y: y + 0.42, z: z + sign * 4});
      assert.ok(hit && hit.distance > 2.8 && hit.distance < 3.1);
      const above = car.host.raycast({x, y: y + 1.5, z}, {x, y: y + 1.5, z: z + sign * 4});
      assert.equal(above, null);
    }
    car.recover({x, z, heading: Math.atan2(-15.3, 0.7)});
    run(car, 100);
    assert.ok(car.vehicle.wheels.every((w) => w.grounded));
    car.step(1 / 60, idle, 1);
    assert.ok(Math.abs(car.road.body.GetFriction() - 0.76) < 1e-5);
    car.step(1 / 60, idle);
    assert.equal(car.road.body.GetFriction(), 1);
    car.vehicle.teleport(100, 4, 791);
    assert.equal(car.step(1 / 60, idle), false);
    assert.ok(Math.abs(car.position.x - x) < 0.25);
  } finally {
    car.dispose();
  }
});
test('sampled asphalt and the junction stay clear of both the bed and overlapping faces', () => {
  const hit = {};
  for (let n = 0; n < layer.indices.length; n += 3) {
    const i = layer.indices[n];
    if (layer.coordinates[i * 5 + 4] !== 0) continue;
    const a = layer.positions[i],
      b = layer.positions[layer.indices[n + 1]],
      c = layer.positions[layer.indices[n + 2]];
    for (let k = 0; k <= 4; k++)
      for (let j = 0; j <= 4 - k; j++) {
        const [x, y, z] = a.map((v, q) => v * (1 - k / 4 - j / 4) + (b[q] * k) / 4 + (c[q] * j) / 4);
        assert.ok(sample(x, z, hit) && Math.abs(hit.y - y) < 0.001);
        assert.ok(y - bed(x, z) > 0.035);
      }
  }
});
test('moving the draw window reuses one buffer and releases the road on exit', () => {
  const scene = new Scene(),
    road = showRoad(layer, scene, {shared: {}, illumination: ''});
  const g = road.mesh.geometry,
    index = g.index;
  let max = 0;
  for (const [x, z, y] of [...main, ...arm]) {
    road.update(new Vector3(x, y, z), 1);
    assert.equal(index, g.index);
    max = Math.max(max, g.drawRange.count / 3);
  }
  console.log('Maximum visible road triangles', max);
  assert.ok(max > 0 && max < 5100);
  assert.equal(scene.children.length, 1);
  road.dispose();
  assert.equal(scene.children.length, 0);
});
test('pole bases follow the fitted kerbs and restore at the same camera', () => {
  const scene = new Scene(),
    camera = new PerspectiveCamera();
  const streets = createStreets(scene, {shared: {}, illumination: '', heightAt: bed}, {version: 0});
  camera.position.set(229, 13, 750);
  const update = () => streets.update(camera, -1, 3, 640);
  update();
  const posts = scene.children.find((m) => m.isInstancedMesh);
  const saved = posts.instanceMatrix.array.slice();
  streets.setRoadLayer(layer);
  update();
  const r = {};
  for (let j = 0; j < posts.count; j++) {
    const [x, , z] = posts.instanceMatrix.array.subarray(j * 16 + 12);
    if (sample(x, z, r)) assert.ok(r.distance >= r.half);
  }
  streets.setRoadLayer(null);
  update();
  assert.deepEqual(posts.instanceMatrix.array, saved);
  streets.dispose();
});
