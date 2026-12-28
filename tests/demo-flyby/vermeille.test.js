import {test, after} from 'node:test';
import assert from 'node:assert/strict';
import {Box3, Scene, Vector3} from 'three';
import {world, buildings, strips, suv, J} from './drive-fixture.js';
import {createRoadLayer} from '../../bench/demo-flyby/living-road.js';
import {createDrivePhysics} from '../../bench/demo-flyby/drive-physics.js';
import {rootHeight} from '../../bench/demo-flyby/cover.js';
import {streetPlan, showStreets} from '../../bench/demo-flyby/living-streets.js';
import {showRoad} from '../../bench/demo-flyby/road-finish.js';

const gt = process.env.FLYBY_TEST_OPEL === '1' ? await (await import('./opel-fixture.js')).testOpel() : null;
if (gt) {
  after(() => gt.dispose());
  test('GT hubs, body batches and independent lamps', () => {
    let draws = 0;
    for (const part of [gt.body, ...gt.wheels])
      part.traverse((n) => {
        if (n.isMesh) {
          draws++;
          assert.notEqual(n.material.name, 'shadow');
        }
      });
    assert.ok(draws <= 18);
    for (const w of gt.wheels) {
      const b = new Box3().setFromObject(w, true);
      assert.ok(b.getCenter(new Vector3()).length() < 0.002);
      assert.ok(Math.abs(b.max.y - gt.layout.wheelRadius) < 0.002);
    }
    const lamp = gt.body.getObjectByName('lHeadlight');
    assert.equal(gt.animate(0, false, 0, false, false), 0);
    const closed = lamp.quaternion.clone();
    assert.equal(gt.animate(0.6, true, 1, false, true), 1);
    assert.ok(closed.angleTo(lamp.quaternion) > 2);
    assert.equal(gt.animate(0.6, false, 0, true, false), 0);
    assert.ok(closed.angleTo(lamp.quaternion) < 0.002);
  });
}
const layer = createRoadLayer(true);
const net = layer.network;
const cut = {heightAt: layer.filter(world.heightAt)};
const bed = (x, z) => rootHeight(cut, x, z, 1.5);
const height = layer.surface(bed);
function create() {
  return createDrivePhysics(J, gt ?? suv, {
    height,
    living: process.env.FLYBY_D04 !== '1',
    layer,
    bed,
    sample: layer.query,
    buildings,
    walls: strips.mesh.geometry.attributes.position,
  });
}
test('Vermeille signs, asphalt, roadbed and draw budget', () => {
  const plan = streetPlan(net);
  assert.equal(plan.walks.length, 3);
  assert.ok(plan.faces.length > 30);
  assert.ok(net.length > 9200 && net.length < 9400);
  const scene = new Scene(),
    road = showRoad(layer, scene, {shared: {}, illumination: ''}, plan.walks);
  const r = {},
    v = new Vector3();
  let peak = 0;
  for (const chain of [net.points, net.dock]) {
    for (const p of chain.slice(1, -1)) {
      road.update(v.set(p.x, p.y, p.z), 0);
      peak = Math.max(peak, road.mesh.geometry.drawRange.count / 3);
      for (const offset of [-0.93, 0, 0.93]) {
        const x = p.x + p.nx * p.w * offset,
          z = p.z + p.nz * p.w * offset;
        assert.ok(layer.query(x, z, r) && r.y > bed(x, z), 'Road above terrain at ' + x + ',' + z);
      }
    }
  }
  console.log('Vermeille', net.length, net.dock.at(-1).s, plan.faces.length, peak);
  assert.ok(peak < 4700);
  road.dispose();
  assert.equal(scene.children.length, 0);
});
test('new starts load the correct Jolt pages before settling, including jumps in rain', () => {
  const car = create();
  try {
    for (const start of Object.values(net.starts)) {
      car.recover(start);
      assert.ok(car.step(1 / 60, {steer: 0, throttle: 0, handBrake: true}, 1));
      assert.ok(car.vehicle.wheels.every((w) => w.grounded));
      assert.ok(car.pages.size <= 3);
    }
    car.vehicle.teleport(3709, 9, 5064);
    assert.equal(car.step(1 / 60, {steer: 0, throttle: 0, handBrake: true}), false);
    assert.ok(Math.abs(car.position.x - net.starts.quay.x) < 0.2);
  } finally {
    car.dispose();
  }
  assert.equal(car.pages.size, 0);
});

// Automated test driver only. A 60 Hz check with the same 120 Hz physics
// as touch play. The index starts at the selected stop on each path.
function drive(path, start, rain, target) {
  const car = create();
  const profile = process.env.FLYBY_PROFILE === '1';
  const times = [];
  const hz = profile ? 30 : 60;
  try {
    car.recover(start);
    let i = 0,
      miss = 0,
      peak = 0,
      error = 0,
      n = 0;
    for (; n < 110000; n++) {
      const {x, z} = car.position;
      const distance = (j) => Math.hypot(x - path[j].x, z - path[j].z);
      while (i < path.length - 1 && distance(i + 1) <= distance(i)) i++;
      if (i >= path.length - 4) break;
      const p = path[i + (distance(i + 1) < 4.4 ? 2 : 1)];
      const a = Math.atan2(p.x - x, p.z - z) - car.heading;
      const steer = Math.max(-1, Math.min(1, -2.45 * Math.atan2(Math.sin(a), Math.cos(a))));
      const t0 = profile ? performance.now() : 0;
      assert.ok(
        car.step(1 / hz, {steer, throttle: car.vehicle.speed < target ? 0.65 : 0, handBrake: false}, rain),
        'Recovery at ' + x + ',' + z,
      );
      if (profile) times.push(performance.now() - t0);
      peak = Math.max(peak, car.pages.count);
      if (!car.vehicle.wheels.every((w) => w.grounded)) miss++;
      if (n % 12 === 0)
        for (const {
          position: {x, z},
        } of car.vehicle.wheels) {
          const h = height(x, z),
            r = car.host.raycast({x, y: h + 0.15, z}, {x, y: h - 0.15, z});
          assert.ok(r, 'Missing wheel probe at ' + x + ',' + z);
          error = Math.max(error, Math.abs(h - r.point.y));
        }
    }
    if (profile) {
      times.sort((a, b) => a - b);
      const percentile = (p) => times[Math.floor(times.length * p)].toFixed(3);
      console.log('30 Hz physics update ms', {
        median: percentile(0.5),
        p95: percentile(0.95),
        p99: percentile(0.99),
        over33ms: times.filter((x) => x > 1000 / 30).length,
      });
    }
    console.log('Vermeille drive', {n, i, peak, miss, error});
    assert.ok(i >= path.length - 4);
    assert.ok(peak <= 6000 && miss < n * 0.002 && error < 0.002);
  } finally {
    car.dispose();
  }
}
test('Collioure through Port-Vendres and Paulilles to Banyuls', () =>
  drive(net.points, net.starts.departure, 0, 6));
test('Banyuls to Collioure in rain', () => drive([...net.points].reverse(), net.starts.return, 1, 6));
test('quay rejoins the southbound road at the square', () => {
  const j = net.points.indexOf(net.nearest(1710, 1633));
  drive(
    [
      ...net.dock.slice(0, -2),
      {x: 1717, z: 1633},
      {x: 1714, z: 1634},
      {x: 1712, z: 1636},
      ...net.points.slice(j + 2, j + 130),
    ],
    net.starts.quay,
    0,
    3.6,
  );
});

test('every sign triangle carries complete atlas coordinates, including its second half', () => {
  const scene = new Scene(),
    plan = streetPlan(net);
  // A drawing sink lets Node inspect the atlas layout without a browser.
  const context = new Proxy({}, {get: () => () => {}});
  const original = globalThis.document;
  let streets;
  try {
    globalThis.document = {createElement: () => ({getContext: () => context})};
    streets = showStreets(net, plan, scene, {shared: {}, illumination: ''});
  } finally {
    if (original === undefined) delete globalThis.document;
    else globalThis.document = original;
  }
  const geometry = streets.mesh.geometry;
  try {
    const {uv, position} = geometry.attributes;
    assert.equal(uv.count, position.count);
    let visible = 0,
      panels = 0;
    for (let i = 0; i < uv.count; i += 6) {
      if (uv.getX(i) < 0) continue;
      panels++;
      assert.equal(uv.getX(i + 5), uv.getX(i));
      assert.equal(uv.getY(i + 5), uv.getY(i + 2));
      assert.ok(uv.getX(i + 1) > uv.getX(i) && uv.getY(i + 2) > uv.getY(i));
    }
    for (const p of net.points) {
      streets.update(p);
      visible = Math.max(visible, geometry.drawRange.count / 3);
    }
    console.log('Street furniture peak', visible);
    assert.equal(panels, 45);
    assert.ok(visible > 0 && visible < 2800);
  } finally {
    streets.dispose();
  }
  assert.equal(scene.children.length, 0);
});
