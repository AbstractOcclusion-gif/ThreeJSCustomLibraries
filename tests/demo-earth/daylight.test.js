import test from 'node:test';
import assert from 'node:assert/strict';
import {adaptEV, daylightShare, flightEye} from '../../bench/demo-earth/weather/daylight.js';
import {march22} from '../../bench/demo-earth/weather/volume.js';

test('Sunlit flight fades out for night, orbit and storm and remains continuous through the climb', () => {
  assert.equal(daylightShare(-.1, 0, 0), 0);
  assert.equal(daylightShare(1, 0, 0), 1);
  assert.equal(daylightShare(1, 0, 1), 0);
  assert.equal(daylightShare(1, 400, 0), 0);
  assert.ok(daylightShare(.9, 12, .5) < .5 && daylightShare(.9, 12, .5) > 0);
});

test('Eye in shade opens slowly, recovers faster in glare and holds when paused', () => {
  const close = adaptEV(0, .36, .1), open = adaptEV(0, .09, .1);
  assert.ok(open > 0 && close < -open);
  assert.equal(adaptEV(open, 2, 0), open);
  const run = rate => Array.from({length: rate}).reduce(ev => adaptEV(ev, .06, 1/rate), 0);
  assert.ok(Math.abs(run(30) - run(60)) < 1e-10);
  assert.ok(adaptEV(0, 0, 1) < .4 && adaptEV(0, 500, 1) > -.6);
});

test('A single async HDR reading is shared, respects controls, and cannot survive reset', async () => {
  let target = {}, finish, reads = 0, bound = false;
  const gl = {PIXEL_PACK_BUFFER: 35051, bindBuffer(key, value) {
    assert.equal(key, gl.PIXEL_PACK_BUFFER);
    assert.equal(value, null);
    bound = false;
  }};
  const previous = target;
  const renderer = {
    getContext: () => gl,
    getRenderTarget: () => target,
    setRenderTarget: t => { target = t; },
    render(scene) {
      assert.equal(target.width, 1);
      const u = scene.children[0].material.uniforms;
      assert.equal(u.hasClouds.value, true);
      assert.equal(u.clouds.value, 'clouds');
    },
    readRenderTargetPixelsAsync(t, x, y, w, h, out) {
      assert.equal(target, previous);
      bound = true;
      reads++;
      return new Promise(resolve => { finish = () => { out[0] = 0; resolve(); }; });
    },
  };
  const eye = flightEye(renderer);
  const frame = () => eye.update('scene', 1, .2, 'clouds');
  const first = frame();
  assert.ok(first > 1);
  assert.equal(bound, false);
  assert.equal(frame(), first);
  assert.equal(reads, 1);
  eye.reset();
  finish();
  await new Promise(setImmediate);
  assert.equal(frame(), first);
  assert.equal(reads, 2);
  finish();
  await new Promise(setImmediate);
  assert.ok(frame() > first);
  eye.settings.adapt = false;
  assert.equal(frame(), first);
  eye.settings.enabled = false;
  assert.equal(frame(), 1);
  finish();
  eye.dispose();
});

test('Sparse hybrid clouds decorrelate distant samples without changing other march modes', () => {
  assert.match(march22, /phaseTravel=fly17\?mix\(0\.12,1\.,smoothstep\(0\.17,0\.4,amount\)\):1\./);
  assert.match(march22, /samplePhase=mix\(scramble,temporal,phaseTravel\)/);
});
