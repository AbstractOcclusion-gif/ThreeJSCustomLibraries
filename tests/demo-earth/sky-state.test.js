import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Vector3} from 'three';
import {DEFAULT_WEATHER_STATES} from '../../src/weather/index.js';
import {COVER_BY_STATE} from '../../bench/demo-flyby/weather-panel.js';
import {REGION_CENTER} from '../../bench/demo-earth/navigation.js';
import {FORMATIONS} from '../../bench/demo-earth/weather/formations.js';
import {classify, coverForRain, mistChance} from '../../bench/demo-earth/weather/regime.js';
import {FORMATION_OF, JUNE, createSkyState, juneWeights} from '../../bench/demo-earth/weather/sky-state.js';

const states = [
  ...DEFAULT_WEATHER_STATES.map((s) => ({...s})),
  {...DEFAULT_WEATHER_STATES[1], name: 'snowy', snow: 1, rain: 0, next: {clear: 1}},
];
const night = {
  sea: false,
  low: 0.1,
  rain: 0,
  surface: [1, 0],
  aloft: [2, 0],
  sun: -0.4,
  ground: 300,
  above: 900,
};
const uniforms = {cloudLift: {value: 0}, meteo: {value: false}};
const make = (conditions = night) => {
  const local = [];
  const sky = createSkyState({explain: () => conditions, uniforms}, states, {
    transitionTo: (n) => local.push(n),
  });
  return {sky, local, s: {up: new Vector3(1, 0, 0), km: 2}, sun: new Vector3(-1, 0, 0)};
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
  assert.ok(classify({...c, sea: false, sun: -0.2}).flat > 0.25);
  assert.ok(classify({...c, sea: true, sun: -0.2}).streets > 0.35);
});

test('rain never falls from an open sky', () => {
  assert.equal(coverForRain(0), 0);
  assert.ok(coverForRain(3) >= 0.6);
});

test('the cloud base follows the archive, the panel, and Flyby near orbit and Collioure', () => {
  const base = (change, tweaks = {}) => {
    const {sky, s, sun} = make();
    Object.assign(sky.tweaks, tweaks);
    sky.update({...s, ...change}, 0.1, sun);
    return sky.base;
  };
  assert.equal(base({}), 1200);
  assert.equal(base({}, {realBase: false, base: 700}), 700);
  assert.equal(base({km: 400}), 520);
  assert.equal(base({up: REGION_CENTER}), 520);
  assert.equal(base({storm: true}), 520);
});

test('snow replaces rain in the cold, and cloud on the ground is fog', () => {
  const wet = {...night, rain: 2, low: 0.9};
  assert.ok(juneWeights({...wet, temperature: -3}, 0.5, true).snowy > 0.9);
  assert.equal(juneWeights({...wet, temperature: 12}, 0.5, true).snowy, 0);
  const cloud = {...night, sea: true, low: 0.9, sun: 0.8};
  assert.ok(mistChance({...cloud, above: 40}, 0.8, false) > 0.9);
  assert.equal(mistChance({...cloud, above: 600}, 0.8, false), 0);
  assert.equal(mistChance({...night, spread: 8}, -0.4, false), 0);
});

test('an archived depth sets the height of the towers', () => {
  const c = {low: 0.9, rain: 0, surface: [5, 0], aloft: [6, 0], sea: true};
  assert.ok(Math.abs(classify({...c, depth: 1152}).flat - 0.5) < 1e-9);
  assert.equal(classify({...c, depth: 6000}).flat, 0);
  assert.equal(classify({...c, depth: 200}).flat, 0.75);
});

test('A paused UTC edit samples the same archive hour for sky, wind and shader', async (t) => {
  const {readFileSync} = await import('node:fs');
  const {direction} = await import('../../bench/demo-earth/navigation.js');
  const {makeJune, MIDNIGHT} = await import('../../bench/demo-earth/weather/june.js');
  t.mock.method(globalThis, 'fetch', async url => new Response(readFileSync(url)));
  const atlas = await makeJune();
  t.after(() => atlas.dispose());
  atlas.uniforms.meteo = {value: false};
  const sky = createSkyState(atlas, states, {transitionTo() {}});
  const sun = direction(23, 0);
  for (const [lat, lon] of [[43.4696, 2.58165], [-33.86, 151.2], [51.5, 0], [78, 179.9]]) {
    const s = {sky, up: direction(lat, lon), km: 1};
    for (const hour of [9, 18, 18.05, 0]) {
      atlas.update(MIDNIGHT + hour * 3600000, 0, s, true, false, sun);
      const c = atlas.explain(s.up);
      const expected = Math.min(3000, Math.max(200, c.ground + c.above));
      assert.ok(Math.abs(sky.base - expected) < 1e-6, 'cloud base at ' + lat + ', hour ' + hour);
      assert.ok(Math.abs(atlas.uniforms.weatherTime.value.w - hour * 3600) < 1e-6);
      assert.ok(Math.abs(atlas.vector(s.up, 1)[0] - c.aloft[0]) < 1e-6);
      const w = juneWeights(c, sun.dot(s.up), false);
      assert.equal(sky.weights.rainy, w.rainy);
    }
  }
});

test('A selected preset consumes its refresh once and still follows relocations', () => {
  let reads = 0;
  const atlas = {uniforms, explain() { reads++; return night; }};
  const sky = createSkyState(atlas, states, {transitionTo() {}});
  const sun = new Vector3(-1, 0, 0);
  const s = {up: new Vector3(1, 0, 0), km: 1};
  sky.choose('rainy');
  for (let frame = 0; frame < 60; frame++) {
    sky.update(s, 1 / 30, sun);
    assert.equal(sky.amount, 0.87);
    assert.equal(sky.rain, 0.65);
  }
  assert.equal(reads, 8);
  s.up.negate();
  sky.update(s, 0, sun);
  assert.equal(reads, 9);
  sky.choose(JUNE);
  sky.update(s, 0, sun);
  assert.equal(reads, 10);
  assert.equal(sky.amount, null);
});

test('surface wind follows blended presets independently of rain and cloud overrides', () => {
  const {sky, s, sun} = make();
  const speed = (name) => states.find((state) => state.name === name).wind;
  Object.assign(sky.tweaks, {manual: true, cover: 0, rainLock: true, rainValue: 0});
  sky.choose('clear');
  sky.update(s, 0, sun);
  assert.equal(sky.presetWind, speed('clear'));
  sky.choose('stormy');
  sky.update(s, 3, sun);
  assert.ok(sky.presetWind > speed('clear') && sky.presetWind < speed('stormy'));
  sky.update(s, 3, sun);
  assert.equal(sky.presetWind, speed('stormy'));
  sky.choose('squall');
  sky.update(s, 6, sun);
  assert.ok(Math.abs(sky.presetWind - (0.68 * speed('stormy') + 0.32 * speed('rainy'))) < 1e-10);
  sky.choose(JUNE);
  sky.update(s, 0, sun);
  assert.equal(sky.presetWind, null);
});
