import {test} from 'node:test';
import assert from 'node:assert/strict';
import {gunzipSync} from 'node:zlib';
import {readFileSync} from 'node:fs';
import {decodeCoast} from '../../bench/demo-flyby/coast.js';
import {shoreGain, shoreDistance} from '../../bench/demo-flyby/waterline.js';
import {bindWaves} from '../../bench/demo-flyby/waves.js';
import {seaTargets, advanceSea} from '../../bench/demo-flyby/sea-state.js';

test('rough waves stay offshore at the Collioure leak and remain unchanged in deep water', () => {
  const read = (name) => gunzipSync(readFileSync('bench/demo-flyby/assets/' + name + '.gz'));
  const coast = decodeCoast(read('collioure').buffer),
    raw = read('surf');
  const layer = (i) => ({value: {image: {data: raw.subarray((i * raw.length) / 2), width: 1024}}});
  const uniforms = {heading: {value: 0.35}, clock: {value: 0}, choppiness: {value: 0.73}};
  const field = bindWaves({vertexShader: '', uniforms}),
    sea = {},
    heights = {};
  seaTargets('rough', 9, sea);
  advanceSea(heights, sea, 1, true);
  field.sync(heights);
  const land = {x: 2230.46875, z: 1183.59375, y: 2},
    water = {x: 3200, z: -1000, y: 2};
  const open = field.height(water);
  assert.ok(field.height(land) > coast.heightAt(land.x, land.z));
  Object.assign(uniforms, {wideShelf: layer(0), bayShelf: layer(1)});
  assert.ok(shoreDistance(uniforms, land.x, land.z) < -10);
  assert.equal(shoreGain(uniforms, water.x, water.z), 1);
  assert.equal(field.height(water), open);
  for (let t = 0; t < 45; t++) {
    uniforms.clock.value = t;
    field.sync(heights);
    assert.equal(field.height(land), 0);
  }
});
