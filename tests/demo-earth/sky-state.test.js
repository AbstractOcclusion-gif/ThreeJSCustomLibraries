import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Vector3} from 'three';
import {DEFAULT_WEATHER_STATES} from '../../src/weather/index.js';
import {COVER_BY_STATE} from '../../bench/demo-flyby/weather-panel.js';
import {FORMATIONS} from '../../bench/demo-earth/weather/formations.js';
import {classify, coverForRain, mistChance} from '../../bench/demo-earth/weather/regime.js';
import {FORMATION_OF, JUNE, createSkyState, juneWeights} from '../../bench/demo-earth/weather/sky-state.js';

const states = [
  ...DEFAULT_WEATHER_STATES.map((s) => ({...s})),
  {...DEFAULT_WEATHER_STATES[1], name: 'snowy', snow: 1, rain: 0, next: {clear: 1}},
];
const night = {sea: false, low: 0.1, rain: 0, surface: [1, 0], aloft: [2, 0], sun: -0.4};
const make = (conditions = night) => {
  const local = [];
  const sky = createSkyState({explain: () => conditions}, states, {transitionTo: (n) => local.push(n)});
  return {sky, local, s: {up: new Vector3(1, 0, 0)}, sun: new Vector3(-1, 0, 0)};
};

test('every library preset has a cloud amount and a formation', () => {
  for (const {name} of states) {
    assert.ok(COVER_BY_STATE[name] >= 0, name);
    assert.ok(FORMATIONS[FORMATION_OF[name]], name);
  }
});

test('a preset replaces the archive, blends to the next one and gives the archive back', () => {
  const {sky, local, s, sun} = make();
  sky.update(s, 0.1, sun);
  assert.equal(sky.amount, null);
  assert.equal(sky.formation, 'weather');
  sky.choose('rainy');
  sky.update(s, 0.1, sun);
  assert.ok(Math.abs(sky.amount - 0.87) < 1e-9);
  assert.ok(sky.rain > 0.5 && sky.front.x > 0.5);
  sky.choose('clear');
  sky.update(s, 3, sun);
  assert.ok(sky.amount > 0.1 && sky.amount < 0.8);
  sky.update(s, 4, sun);
  assert.equal(sky.amount, 0);
  sky.choose(JUNE);
  sky.update(s, 0.1, sun);
  assert.equal(sky.amount, null);
  assert.equal(local.at(-1), 'cloudy 2');
  assert.throws(() => sky.choose('hail'));
});

test('the panel can set the cloud amount and scale the rain of either source', () => {
  const {sky, s, sun} = make({...night, rain: 3});
  Object.assign(sky.tweaks, {manual: true, cover: 25, rain: 0});
  sky.update(s, 0.1, sun);
  assert.equal(sky.amount, 0.25);
  assert.equal(sky.rain, 0);
});

test('June weights never exceed one sky, and mist needs a cold calm clear land', () => {
  for (const rain of [0, 0.5, 3, 12])
    for (const low of [0, 0.6, 1]) {
      const w = juneWeights({...night, rain, low}, -0.4, false);
      assert.ok(w.rainy + w.stormy + w.overcast + w['cloudy 3'] <= 1 + 1e-9);
    }
  assert.ok(mistChance(night, -0.4, false) > 0.3);
  assert.equal(mistChance({...night, sea: true}, -0.4, false), 0);
  assert.equal(mistChance({...night, surface: [8, 0]}, -0.4, false), 0);
  assert.equal(mistChance(night, 0.6, true), 0);
});

test('cumulus over land flattens after sunset while the sea keeps its pattern', () => {
  const c = {low: 0.35, rain: 0, surface: [8, 0], aloft: [13, 0]};
  assert.ok(classify({...c, sea: false, sun: 0.8}).streets > 0.35);
  assert.equal(classify({...c, sea: false, sun: -0.2}).streets, 0);
  assert.ok(classify({...c, sea: false, sun: -0.2}).flat > 0.5);
  assert.ok(classify({...c, sea: true, sun: -0.2}).streets > 0.35);
});

test('rain never falls from an open sky', () => {
  assert.equal(coverForRain(0), 0);
  assert.ok(coverForRain(3) >= 0.6);
});
