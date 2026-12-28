import {test} from 'node:test';
import assert from 'node:assert/strict';
import {PerspectiveCamera} from 'three';
import {driveInput} from '../../bench/demo-flyby/drive-input.js';
import {coastRoad, sideRoad, starts} from '../../bench/demo-flyby/drive-road.js';
import {observations, matchWall} from '../../bench/demo-flyby/frontage-evidence.js';
import {
  create,
  run,
  idle,
  height,
  sample,
  lots,
  buildings,
  village,
  surveyOnly,
  traverse,
} from './drive-fixture.js';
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
test('repeat creation and disposal, idle hold, steering, stop, reverse and recovery', () => {
  for (let cycle = 0; cycle < 3; cycle++) {
    const car = create();
    if (cycle === 0) console.log('D01.1 corridor triangles', car.road.count);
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
test('coast road wheel tracks against graded clipmap triangles', () =>
  traverse(coastRoad.slice(1), starts.coast, {height, sample, create}));
test('turn from the side road at the junction', () =>
  traverse([...sideRoad, ...coastRoad.slice(21)], starts.junction, {height, sample, create}));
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
