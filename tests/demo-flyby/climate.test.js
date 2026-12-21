import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {DayCycle} from '../../src/weather/index.js';
import {CUMULUS_LIGHTS} from '../../src/weather/three/cumulus.js';
import {decodeCoast} from '../../bench/demo-flyby/coast.js';
import {
  bakeValleys,
  newClimate,
  dewPoint,
  updateClimate,
  localMist,
  GRID,
  PITCH,
} from '../../bench/demo-flyby/valley-climate.js';

const weather = {temperature: 16, wind: 7, weightsByName: {'cloudy 1': 1}};
function climate(hour, options = {}, front = weather) {
  const day = new DayCycle({...CUMULUS_LIGHTS.sunset, hour});
  return updateClimate(Object.assign(newClimate(), options), front, day);
}
test('Saturation and user controls keep water content fixed as an air parcel warms', () => {
  assert.ok(Math.abs(dewPoint(16, 100) - 16) < 1e-8);
  assert.ok(Math.abs(dewPoint(16, 82) - 12.94) < 0.12);
  const morning = climate(6.45),
    warm = climate(6.45, {offset: 7});
  assert.ok(morning.possible && !warm.possible);
  assert.equal(morning.dew, warm.dew);
  assert.ok(warm.rh < morning.rh);
  assert.ok(!climate(6.45, {humidity: 40}).possible);
  assert.ok(!climate(6.45, {}, {...weather, wind: 21}).possible);
  assert.ok(climate(12, {}, {temperature: 6, wind: 4, weightsByName: {foggy: 1}}).possible);
  assert.equal(climate(6, {}, {...weather, weightsByName: {clear: 0.5, rainy: 0.5}}).referenceRH, 86.5);
});
test('Clock scrubbing is reversible, with continuous forcing across midnight', () => {
  const midnight = climate(0);
  assert.ok(midnight.forcing.clone().sub(climate(23.999999).forcing).length() < 1e-5);
  const sunrise = climate(6.4);
  assert.ok(!climate(14).possible);
  assert.deepEqual(sunrise, climate(6.4));
});
test('Opposing valley walls provide shelter, a ridge and the distant open sea stay clear', () => {
  let calls = 0;
  const valley = bakeValleys((x) => {
    calls++;
    return Math.abs(x) > 5000 ? -42 : Math.min(218, Math.abs(x) * 0.38);
  });
  assert.equal(calls, GRID * GRID);
  assert.equal(valley.image.data.byteLength, 1024 * 1024);
  const mist = (x, y) => localMist(valley, {x, y, z: 0}, climate(6.45).forcing, 7, 48);
  assert.ok(mist(0, 40) > 0.6);
  assert.equal(mist(3000, 245), 0);
  assert.equal(mist(9000, 25), 0);
  assert.equal(mist(0, 600), 0);
  assert.equal(mist(30000, 25), 0);
  const ridge = bakeValleys((x) => Math.max(0, 218 - Math.abs(x) * 0.38));
  assert.equal(localMist(ridge, {x: 0, y: 230, z: 0}, climate(6.45).forcing, 7, 48), 0);
  assert.equal(calls, GRID * GRID);
});
test('Sunlit pockets thin before equally cold terrain in morning shadow', () => {
  const map = {image: {data: new Uint8Array(GRID * GRID * 4)}};
  const eye = {x: PITCH / 2, z: PITCH / 2, y: 10};
  const k = 4 * ((GRID / 2) * GRID + GRID / 2);
  const sample = () => localMist(map, eye, climate(7).forcing, 7, 48);
  map.image.data.set([170, 65, 0, 0], k);
  const sun = sample();
  map.image.data[k + 2] = 122;
  assert.ok(sample() > sun + 0.1);
});
test('Collioure cools into dense early mist, with patchy remnants after sunrise', () => {
  const raw = gunzipSync(readFileSync(new URL('../../bench/demo-flyby/assets/collioure.gz', import.meta.url)));
  const world = decodeCoast(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length));
  const field = bakeValleys(world.heightAt);
  function covered(hour) {
    const state = climate(hour);
    let count = 0;
    for (let z = -3000; z < 6000; z += 60)
      for (let x = -6000; x < 3000; x += 60) {
        const y = Math.max(0, world.heightAt(x, z)) + 24;
        if (localMist(field, {x, y, z}, state.forcing, 7, 48) > 0.12) count++;
      }
    return count;
  }
  const dawn = covered(6.45);
  assert.ok(dawn > 4000);
  assert.ok(covered(5) < dawn * 0.1);
  assert.ok(covered(7) > 0 && covered(7) < dawn * 0.6);
  assert.equal(covered(9), 0);
});

test('Coastal moisture needs a shoreline and leaves a flat inland plain clear', () => {
  const map = bakeValleys((x) => (x < 0 ? 12 : -9));
  const sample = (x) => localMist(map, {x, y: 25, z: 0}, climate(6.45).forcing, 7, 48);
  assert.equal(sample(-3000), 0);
  assert.ok(sample(-120) > 0.15);
  assert.ok(sample(120) > 0.25);
  assert.equal(sample(3000), 0);
});
