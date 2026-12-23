import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Scene, Vector2, WebGLRenderTarget} from 'three';
import {nav} from '../../bench/demo-earth/navigation.js';
import {puffPass} from '../../bench/demo-earth/weather/puffs.js';

function setup(t) {
  const old = globalThis.document,
    nodes = {cloud22: {value: 'hybrid'}, depth21: {checked: true}, puffs: {checked: true}};
  globalThis.document = {getElementById: (key) => (nodes[key] ??= {}), addEventListener() {}};
  t.after(() => (globalThis.document = old));
  const s = Object.assign(nav(), {homeWeather: 1, weatherUTC: 0, km: 1.5, plane: {shifts: 0, cabin: false}});
  const values = {
    cloudAmount: 1, decks: {x: 1}, grouped: true, stormOn: 0, clockSeconds: 15, weatherTime: {w: 1}, gulf: {},
    cloudLift: 0, homeCover: 0.56, amount: 0.4, vertical: s.up, sun: s.up.clone(), forward: s.north.clone(),
    right: s.east.clone(), topDir: s.up.clone(), lens: new Vector2(0.8, 0.5),
  };
  const u = Object.fromEntries(Object.entries(values).map(([k, value]) => [k, {value}])),
    world = new Scene(),
    atlas = {};
  const shore = {
    atlas: {vector: () => [0, 0]},
    field: {region: {}},
    flyby: {uniforms: {}},
    volume: {uniforms: {}, budget: {tier: {steps: 34, share: 0.4}}},
  };
  const pass = puffPass(u, shore);
  t.after(() => pass.dispose());
  // Only the order of the passes matters here.
  Object.assign(pass.bridge, {prepare() {}, draw: () => atlas});
  const drawn = [];
  let target = null;
  const renderer = {
    extensions: {has: () => true},
    getClearAlpha: () => 1,
    getClearColor() {},
    setClearColor() {},
    getRenderTarget: () => target,
    setRenderTarget: (next) => (target = next),
    render: (scene) => drawn.push(scene === world ? 'ground' : 'clouds'),
  };
  const draw = (after) => {
    drawn.length = 0;
    return pass.draw(renderer, s, 432, 243, 0, world, {}, 0, after);
  };
  return {s, u, atlas, drawn, renderer, draw};
}

test('with the finished ground to come, the march waits and the ground is not drawn twice', (t) => {
  const {u, atlas, drawn, renderer, draw} = setup(t);
  const march = draw(true);
  assert.equal(typeof march, 'function');
  assert.ok(!drawn.includes('ground'));
  // The ground already casts and receives as if the clouds were there.
  assert.equal(u.cloudsAfter.value, true);
  assert.equal(u.clipWeather.value, true);
  assert.equal(u.puffSize.value.x, 432);
  const depth = new WebGLRenderTarget(1, 1),
    sizes = [];
  drawn.length = 0;
  march((r, w, h) => {
    assert.equal(r, renderer);
    sizes.push(w, h);
    return depth.texture;
  });
  assert.deepEqual(sizes, [147, 83]);
  assert.ok(drawn.includes('clouds') && !drawn.includes('ground'));
  assert.equal(u.puffImage.value, atlas);
});

test('the old order stays the default, and the only one from high up', (t) => {
  const {s, u, drawn, draw} = setup(t);
  assert.equal(draw(false), undefined);
  assert.equal(u.cloudsAfter.value, false);
  assert.equal(drawn.filter((what) => what === 'ground').length, 1);
  assert.ok(drawn.includes('clouds'));
  s.km = 16;
  assert.equal(draw(true), undefined);
  assert.equal(u.cloudsAfter.value, false);
  assert.ok(drawn.includes('clouds'));
});
