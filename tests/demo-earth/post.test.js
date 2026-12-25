import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Vector3} from 'three';
import {createEarthPost, EARTH_LOOKS, rayBalance} from '../../bench/demo-earth/post.js';
import {GRID_SUN} from '../../bench/demo-earth/weather/transmission.js';
import {ORIGINAL, TONE_MAPS} from '../../bench/demo-flyby/looks.js';

test('materials stay neutral under the shared pass and carry the look without it', () => {
  let bound = null;
  const drawn = [];
  const renderer = {
    toneMappingExposure: 1,
    getRenderTarget: () => bound,
    setRenderTarget: (t) => (bound = t),
  };
  const u = Object.fromEntries(
    ['uMode', 'uExposure', 'uContrast', 'uSaturation', 'uVignette'].map((k) => [k, {value: null}]),
  );
  u.sun = {value: new Vector3(1, 0, 0)};
  const pass = {settings: {...ORIGINAL}, draw: (...a) => drawn.push(a)};
  const post = createEarthPost(renderer, u, pass),
    state = {up: new Vector3(1, 0, 0), km: 1};
  assert.equal(post.settings, pass.settings);
  post.begin(64, 32, true);
  assert.equal(u.uMode.value, 0);
  assert.equal(bound.width, 64);
  post.end({}, state, 0.4);
  assert.equal(drawn.length, 1);
  assert.equal(renderer.toneMappingExposure, 1);
  // Clouds laid over the ground take its place, and the depth stays the ground's.
  const clouded = {};
  bound = null;
  post.begin(64, 32, true);
  post.end({}, state, 0.4, clouded);
  assert.equal(drawn[1][0].color, clouded);
  assert.equal(drawn[1][0].depth, post.target.depthTexture);
  drawn.pop();
  bound = post.target;
  // Already drawing into the band that joins Collioure, or switched off.
  post.begin(64, 32, true);
  post.end({}, state, 0.4);
  assert.equal(drawn.length, 1);
  assert.equal(u.uMode.value, TONE_MAPS.ACES);
  assert.equal(u.uExposure.value, ORIGINAL.exposure);
  post.dispose();
});
test('every look fills every setting', () => {
  for (const look of Object.values(EARTH_LOOKS))
    assert.deepEqual(Object.keys(look).sort(), Object.keys(ORIGINAL).sort());
});
test('screen rays take over from the air shafts as the sun sinks', () => {
  const day = rayBalance(GRID_SUN.full, 0.8);
  assert.equal(rayBalance(0.9, 0.8), day);
  assert.equal(rayBalance(GRID_SUN.gone, 0.8), 0.8);
  assert.equal(rayBalance(-0.05, 0.8), 0.8);
  const between = rayBalance((GRID_SUN.gone + GRID_SUN.full) / 2, 0.8);
  assert.ok(between > day && between < 0.8);
  // Setting the low-sun strength to the daytime balance restores the E43 rays.
  assert.equal(rayBalance(0.05, day), day);
});

test('Context release preserves target identity and final disposal explicitly releases depth', () => {
  const post=createEarthPost({}, {}, {settings:{...ORIGINAL}});
  const target=post.target, depth=target.depthTexture, events=[];
  target.addEventListener('dispose',()=>events.push('target'));
  depth.addEventListener('dispose',()=>events.push('depth'));
  post.release();
  assert.equal(post.target,target);
  assert.equal(post.target.depthTexture,depth);
  assert.deepEqual(events,['target']);
  post.dispose();
  assert.deepEqual(events,['target','target','depth']);
});
