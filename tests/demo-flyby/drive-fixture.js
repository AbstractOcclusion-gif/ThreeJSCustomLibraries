import {after} from 'node:test';
import assert from 'node:assert/strict';
import initJolt from 'jolt-physics';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {createDrivePhysics} from '../../bench/demo-flyby/drive-physics.js';
import {approachHeight} from '../../bench/demo-flyby/drive-road.js';
import {decodeCoast} from '../../bench/demo-flyby/coast.js';
import {decodeRelief} from '../../bench/demo-flyby/relief.js';
import {createRoadSampler} from '../../bench/demo-flyby/networks.js';
import {gradeRoads} from '../../bench/demo-flyby/road-grade.js';
import {rootHeight} from '../../bench/demo-flyby/cover.js';
import {decodeDistrict} from '../../bench/demo-flyby/district.js';
import {createVillage} from '../../bench/demo-flyby/village.js';
import {createBuildings} from '../../bench/demo-flyby/buildings.js';
import {createWalls} from '../../bench/demo-flyby/walls.js';
import {createLandmarks} from '../../bench/demo-flyby/landmarks.js';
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
const landmarks = createLandmarks(world, {surveyOnly}, '', buildings);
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
  landmarks.dispose();
  village.dispose();
  strips.dispose();
});
const idle = {steer: 0, throttle: 0, handBrake: false};
function run(car, frames, throttle = 0, steer = 0, handBrake = false) {
  for (let f = 0; f < frames; f++) car.step(1 / 60, {steer, throttle, handBrake});
}
// A virtual test driver only. Never imported into Flyby.
export function traverse(route, start, {height, sample, create, rain = 0}) {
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
      assert.ok(car.step(1 / 60, {steer, throttle, handBrake: false}, rain), 'no automatic recovery');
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
    assert.ok(i >= path.length - 5, 'finish the selected route');
    assert.ok(error < 0.01 && miss / frames < 0.05);
    return {miss, frames, error, dist, maxOffset};
  } finally {
    car.dispose();
  }
}

export {create, run, idle, height, sample, world, lots, buildings, village, surveyOnly, strips, suv, J};
