import test from 'node:test';
import assert from 'node:assert/strict';
import {createLighting} from '../../src/core/lighting.js';
import {proceduralSky} from '../../src/water/index.js';
import {createRiver, createRiverCurrent, cutFalls, runDownhill, RIVER_DEFAULTS, RIVER_FIELDS} from '../../src/water/river/index.js';

const falls = levels => levels.every((y, k) => !k || y <= levels[k - 1] + 1e-9);
const land = (x, z) => 40 - x * .06 + .02 * z * z + 3 * Math.exp(-((x - 40) ** 2) / 9);
const make = options => createRiver({
  points: [[0, 0], [30, 4], [60, -3], [90, 0]], heightAt: land, textures: {}, lighting: createLighting(), sky: proceduralSky(), ...options,
});

test('a stream never climbs: it stands level before a rise and cuts through it', () => {
  assert.deepEqual(runDownhill([5, 4, 3]), [5, 4, 3]);
  const levels = runDownhill([10, 8, 12, 9, 7]);
  assert.ok(falls(levels) && levels[1] === levels[2] && levels[2] === levels[3]);
  assert.throws(() => runDownhill([1, NaN]), /finite/);
});

test('steep water falls in steps with pools between, and never stands above the slope', () => {
  for (const slope of [.03, .15, .6]) {
    const levels = Array.from({length: 41}, (_, k) => 100 - slope * k), cut = cutFalls(levels, 1);
    assert.ok(falls(cut.levels) && cut.stations.every((s, k) => cut.levels[k] <= 100 - slope * s + 1e-9));
    assert.equal(cut.stations.length > 11, slope > .08);
    assert.equal(cut.stations.at(-1), 40);
  }
});

test('the current runs down the middle, keeps to its bed and goes around a rock', () => {
  const rows = 60, current = createRiverCurrent({
    halves: Array(rows).fill(3), levels: Array.from({length: rows}, (_, k) => 5 - k * .02), land: () => 1,
    rocks: [{row: 30, side: 0, size: 1}], supply: 2, seconds: 60, seed: 3,
  });
  const {data, width, height} = current.texture.image, speed = (row, column) => data[((row + 32) * width + column) * 4] / 255 * 8 - 4;
  assert.equal(data.length, width * height * 4);
  assert.ok(speed(15, 24) > .3 && Math.abs(speed(30, 24)) < .05 && speed(30, 28) > .3);
  assert.ok(current.depthAt(15, 0) > .2 && current.depthAt(15, 6) < 0 && Number.isNaN(current.depthAt(-5, 0)));
  current.texture.dispose();
});

test('a river carves a way down through the ground of its host and leaves the rest alone', () => {
  const river = make(), carved = river.carve(land);
  let last = Infinity;
  for (let x = 2; x < 88; x += 2) { const y = river.levelAt(x, 4 * Math.sin(x / 90 * 6.28)); assert.ok(y <= last + .05, `${x}`); last = y; }
  assert.equal(carved(40, 30), land(40, 30));
  assert.ok(carved(40, 2) < land(40, 2) - 1);
  assert.equal(river.group.children.length, 4);
  river.update(.1, {position: {x: 0, y: 40, z: 0, distanceTo: () => 0}});
  assert.throws(() => river.update(-1), /dt/);
  river.dispose();
  assert.equal(river.group.children.length, 0);
});

test('bad settings are named', () => {
  for (const name of Object.keys(RIVER_FIELDS)) assert.ok(name in RIVER_DEFAULTS);
  assert.throws(() => make({width: 60}), /river width/);
  assert.throws(() => make({depth: 1}), /Unknown river setting: depth/);
  assert.throws(() => make({points: [[0, 0]]}), /two or more/);
  assert.throws(() => make({points: [[0, 0], [2, 0]]}), /at least/);
});
