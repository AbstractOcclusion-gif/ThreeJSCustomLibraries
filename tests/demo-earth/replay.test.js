import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {makeJune, MIDNIGHT} from '../../bench/demo-earth/weather/june.js';
import {direction} from '../../bench/demo-earth/navigation.js';
import {skyAt} from '../../bench/demo-earth/sky.js';

const noon = Date.UTC(2020, 5, 21, 12);
const winter = Date.UTC(2020, 11, 21, 12);
const end = Date.UTC(2020, 5, 22);
const sample = {up: direction(78, 179.9), km: 1};
const fetchBefore = global.fetch;
global.fetch = async url => new Response(readFileSync(url));
const atlas = await makeJune().finally(() => {global.fetch = fetchBefore});
test.after(() => atlas.dispose());

test('June solar forcing is historical even when the visible sun moves to December', () => {
  for (const [lat, lon, summer, december] of [[78,179.9,.198272,-.579798],[-33.86,151.2,-.886131,-.448713]]) {
    const up = direction(lat, lon);
    atlas.update(noon, 0, sample, true, false);
    const before = atlas.explain(up);
    atlas.update(winter, 0, sample, true, false);
    assert.deepEqual(atlas.explain(up), before);
    assert.ok(Math.abs(before.sun - summer) < 1e-5);
    assert.ok(Math.abs(skyAt(winter, up, 1).sun.dot(up) - december) < 1e-5);
  }
});

test('the weather record names its own UTC, separately from the visible sky', () => {
  atlas.update(winter, 0, sample, true, false);
  assert.equal(atlas.clock.sunUtcMs, winter);
  assert.equal(atlas.clock.validUtcMs, noon);
  assert.equal(atlas.clock.runUtcMs, null);
  assert.equal(atlas.clock.kind, 'reanalysis');
  assert.match(atlas.clock.describe(), /2020-12-21.*\n.*2020-06-21/);
});

test('replay reaches the actual next midnight and holds, June baseline loops deliberately', () => {
  atlas.update(end, 0, sample, true, false);
  assert.equal(atlas.atBay.hour, 0);
  atlas.clock.replay(noon, noon);
  atlas.update(end, 0, sample, true, false);
  assert.equal(atlas.atBay.hour, 24);
  assert.equal(atlas.clock.validUtcMs, end);
  assert.deepEqual(atlas.uniforms.weatherTime.value.toArray().slice(0,3), [4,5,1]);
  atlas.update(end+1, 0, sample, true, false);
  assert.match(atlas.clock.describe(), /held/i);
  atlas.clock.loop();
  atlas.update(end, 0, sample, true, false);
  assert.equal(atlas.clock.validUtcMs, MIDNIGHT);
});
