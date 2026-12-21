import test from 'node:test';
import assert from 'node:assert/strict';
import {flightBudget, flightViewport} from '../../bench/demo-flyby/performance.js';

test('quality changes never erase a presented frame, even when requests arrive after drawing', () => {
  const budget = flightBudget(),
    writes = [];
  const renderer = {
    domElement: {style: {}},
    setDrawingBufferSize(...v) {
      writes.push(v);
    },
  };
  let resets = 0;
  const camera = {updateProjectionMatrix() {}};
  const viewport = flightViewport(renderer, camera, budget, () => resets++);
  viewport.begin(1000, 600, 2);
  assert.equal(writes.length, 1);
  budget.setMode('eco');
  viewport.request();
  viewport.request();
  assert.equal(writes.length, 1);
  viewport.begin(1000, 600, 2);
  assert.equal(writes.length, 2);
  assert.ok(writes[1][2] < writes[0][2]);
  viewport.request();
  viewport.begin(1000, 600, 2);
  assert.equal(writes.length, 2);
  viewport.request();
  viewport.begin(0, 0, 2);
  viewport.begin(600, 1000, 1);
  assert.equal(camera.aspect, 0.6);
  assert.equal(resets, 3);
  assert.equal(renderer.domElement.style.width, '600px');
});
