import test from 'node:test';
import assert from 'node:assert/strict';
import {createWorldRuntime} from '../../src/worldkit/index.js';
import {WATER_EXPERIMENTS} from '../../bench/world-creator/water-experiments.js';
import {createFluidCaveCourse} from '../../bench/world-creator/fluid-cave-course.js';

const policies = {legacy: {}, passages: {storePassages: true}, pools: {storePassages: true, derivePools: true}};

for (const [mode, policy] of Object.entries(policies)) {
  test('World Creator experiments conserve water with ' + mode, () => {
    for (const [id, experiment] of Object.entries(WATER_EXPERIMENTS)) {
      const doc = experiment.create();
      const original = JSON.stringify(doc);
      const runtime = createWorldRuntime(doc, policy);
      runtime.weather.rain = 10 / 3.6e6;
      for (let frame = 0; frame < 120; frame++) runtime.step(1 / 60);
      assert.ok(Math.abs(runtime.water.ledger.balance) < 1e-8, id);
      assert.equal(JSON.stringify(doc), original, id);
    }
  });
}

test('section solver preferences do not install a second solver on the fluid course', () => {
  const doc = createFluidCaveCourse();
  const runtime = createWorldRuntime(doc, policies.pools);
  assert.equal(runtime.water, runtime.experimentalFluid);
  assert.equal(runtime.drawParts.length, 0);
  assert.equal(runtime.parts.size, 0);
  doc.boundaries[0].supply = 0.1;
  assert.throws(() => createWorldRuntime(doc), /Finite source supply/);
});
