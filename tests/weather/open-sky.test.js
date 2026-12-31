import test from 'node:test';
import assert from 'node:assert/strict';
import {createPatterns, PATTERNS} from '../../src/weather/three/cloud-patterns.js';
import {Color} from 'three';
import {createWeatherSystem, DEFAULT_WEATHER_STATES} from '../../src/weather/index.js';
import {COVER_BY_STATE, createCloudCover, loadOpenSky, openSkyStates} from '../../src/weather/three/cloud-cover.js';
import {createOpenSky} from '../../src/weather/three/open-sky.js';
import {createSkyDome} from '../../src/core/sky.js';

const form = {};
// Threshold and tops over 60 km or more, at the base of the layer.
function survey(patterns, reach = 30000) {
  const cuts = [],
    tops = [];
  for (let z = -reach; z < reach; z += reach / 40)
    for (let x = -reach; x < reach; x += reach / 40) {
      patterns.cutAt(0, x, z, 0, form);
      cuts.push(form.cut);
      tops.push(form.top);
    }
  const mean = cuts.reduce((a, b) => a + b, 0) / cuts.length;
  return {mean, spread: Math.max(...cuts) - Math.min(...cuts), lowest: Math.min(...tops), highest: Math.max(...tops)};
}

test('every weather brings a pattern, and changing it glides unless the flight is paused', () => {
  const patterns = createPatterns(),
    {pattern} = patterns.uniforms;
  for (const state of Object.keys(COVER_BY_STATE)) {
    patterns.update({[state]: 1}, 0, true);
    assert.ok(pattern.value.toArray().every(Number.isFinite), state);
  }
  patterns.name = 'streets';
  patterns.update({clear: 1}, 0, true);
  assert.equal(pattern.value.x, 1);
  patterns.name = 'closed';
  patterns.update({clear: 1}, 0.1, false);
  assert.ok(pattern.value.x > 0.9 && pattern.value.x < 1);
  patterns.dispose();
});

test('streets and cells move cloud about, a deck fills its gaps and keeps its tops low', () => {
  const patterns = createPatterns();
  const at = (name, reach = 235000) => {
    patterns.name = name;
    patterns.update({}, 0, true);
    return survey(patterns, reach);
  };
  // The banks leave the starts alone, and gather the clouds further out.
  assert.equal(at('scattered', 6000).spread, 0);
  assert.ok(at('scattered').spread > 400);
  for (const name of ['streets', 'open', 'closed']) {
    const {spread, mean, lowest} = at(name);
    assert.ok(spread > 400, name);
    // The amount of cloud stays near that of the weather.
    assert.ok(Math.abs(mean) < 90, name + ' ' + mean);
    assert.ok(lowest >= 1);
  }
  const deck = at('sea');
  assert.ok(deck.mean < -350 && deck.lowest >= 1 + PATTERNS.sea.weights[3]);
  // The ray ends no lower than the highest top.
  assert.ok(patterns.uniforms.patternFrame.value.w >= 1 / deck.lowest - 1e-9);
  patterns.dispose();
});

test('an island gathers clouds, and a sky without one has none of it', () => {
  const cutAt = (island) => {
    const patterns = createPatterns({island});
    patterns.name = 'scattered';
    patterns.update({}, 0, true);
    patterns.drift({x: 0, y: 0});
    const {cut} = patterns.cutAt(0, 2000, -1000, 0, {});
    patterns.dispose();
    return cut;
  };
  assert.ok(cutAt({x: 2000, z: -1000}) < cutAt() - 300);
});

test('the open sky finds every hook of the march, follows the weather and lets one set the cover', async () => {
  const sizes = {ranks: 224 * 224 * 72 * 4, flow: 48 ** 3 * 4, shadows: 112 * 112 * 36 * 4};
  const volume = await loadOpenSky({
    fetch: async (url) => ({ok: true, arrayBuffer: async () => new ArrayBuffer(sizes[Object.keys(sizes).find((k) => url.includes(k))])}),
  });
  const dome = createSkyDome({uHorizonHaze: {value: new Color()}}, {radius: 1});
  const view = {group: {children: [dome]}, sky: {cloudUniforms: {uCloudBottom: {value: 520}, uCloudThickness: {value: 2304}}}};
  const sky = createOpenSky(volume, view, 20),
    cover = createCloudCover(volume);
  const system = createWeatherSystem({weather: {states: openSkyStates(DEFAULT_WEATHER_STATES), initial: 'cloudy 2'}});
  cover.update(system);
  assert.equal(cover.percent, COVER_BY_STATE['cloudy 2']);
  const before = volume.uniforms.cut.value;
  cover.manual = 80;
  cover.update(system);
  assert.equal(volume.uniforms.amount.value, 0.8);
  assert.ok(volume.uniforms.cut.value < before);
  assert.ok([...volume.uniforms.front.value.toArray(), ...volume.uniforms.flightLight.value.toArray()].every(Number.isFinite));
  assert.ok(volume.settleFar && volume.fragmentShader.includes('farStretches'));
  sky.dispose();
  volume.dispose();
});
