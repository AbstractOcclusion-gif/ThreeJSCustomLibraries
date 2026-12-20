import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import * as THREE from 'three';
import {DayCycle} from '../../src/weather/index.js';
import {createFlightBudget, loadCumulus} from '@abstractocclusion/three-kit/weather/cumulus';
import {createCloudUniforms, createCloudLightUniforms} from '../../src/weather/three/cloud-density.js';
import {createCloudFlight} from '../../src/weather/three/cloud-flight.js';

const fetchGrid = async (url) => new Response(await readFile(new URL(url)));

test('auto ignores warm-up, resists isolated stalls and reacts faster to overload than headroom', () => {
  const budget = createFlightBudget();
  const start = budget.tier;
  assert.equal(budget.sample(10), false);
  assert.equal(budget.sample(NaN), false);
  assert.equal(budget.sample(25), false);
  assert.equal(budget.sample(31), false);
  assert.equal(budget.sample(25), false);
  assert.equal(budget.sample(25), true);
  assert.ok(budget.tier.share < start.share);
  assert.ok(budget.tier.steps < start.steps);
  assert.deepEqual(
    [45, 45, 45, 45].map((fps) => budget.sample(fps)),
    [false, false, false, true],
  );
  assert.equal(budget.tier, start);
  assert.deepEqual(
    [10, 10].map((fps) => budget.sample(fps)),
    [false, true],
  );
  for (const [mode, fps] of [
    ['eco', 60],
    ['fine', 12],
  ]) {
    budget.setMode(mode);
    const locked = budget.tier;
    for (let i = 0; i < 10; i++) assert.equal(budget.sample(fps), false);
    assert.equal(budget.tier, locked);
  }
  assert.throws(() => budget.setMode('unknown'), /Unknown flight mode/);
});

test('load the shipped volumes, freeze turbulence and release both textures once', async () => {
  const volume = await loadCumulus({fetch: fetchGrid});
  const {tower, eddy, elapsed} = volume.uniforms;
  let releases = 0;
  for (const [grid, dims, wrap] of [
    [tower.value, [224, 224, 72], THREE.ClampToEdgeWrapping],
    [eddy.value, [48, 48, 48], THREE.RepeatWrapping],
  ]) {
    const {width, height, depth, data} = grid.image;
    assert.deepEqual([width, height, depth], dims);
    assert.equal(data.byteLength, width * height * depth * 4);
    assert.equal(grid.wrapR, wrap);
    grid.addEventListener('dispose', () => releases++);
  }
  volume.update(0.25);
  volume.turbulence = false;
  volume.update(0.25);
  assert.equal(elapsed.value, 0.25);
  volume.dispose();
  volume.dispose();
  assert.equal(releases, 2);
  assert.throws(() => volume.update(1), /disposed/);
});

test('reject invalid grids, missing files and cancelled loads', async () => {
  await assert.rejects(loadCumulus({fetch: async () => new Response('bad')}), /Invalid cloud grid size/);
  await assert.rejects(loadCumulus({fetch: async () => new Response(null, {status: 404})}), /404/);
  await assert.rejects(loadCumulus({signal: AbortSignal.abort()}), {name: 'AbortError'});
});

test('cached flight reuses history only across compatible frames', async () => {
  const cumulus = await loadCumulus({fetch: fetchGrid});
  const flight = createCloudFlight({
    cumulus,
    cloudUniforms: createCloudUniforms(),
    lightUniforms: createCloudLightUniforms(new THREE.Color()),
    skyUniforms: {
      tDynamicSky: {value: null},
      tDynamicSkyPrev: {value: null},
      uDynamicSkyBlend: {value: 1},
      uEnvI: {value: 1},
    },
    sunDirection: new THREE.Vector3(0, 1, 0),
  });
  const kept = [];
  let target;
  const renderer = {
    getDrawingBufferSize: (out) => out.set(1000, 500),
    setRenderTarget(next) {
      target = next;
    },
    render(scene) {
      const uniforms = scene.children[0].material.uniforms;
      if (uniforms.kept) kept.push(uniforms.kept.value);
      else assert.equal(target.textures[1].format, THREE.RedFormat);
    },
  };
  const camera = new THREE.PerspectiveCamera();
  function draw(x) {
    camera.position.x = x;
    camera.updateMatrixWorld();
    flight.draw(renderer, camera, null, {
      sunAbove: 1,
      insideVisibility: 105,
      insideExtinction: 0.026,
      insideSunlight: 0.21,
      smoothing: 0.78,
    });
  }
  draw(0);
  draw(2);
  draw(300);
  draw(301);
  const day = new DayCycle({auto: true});
  cumulus.setLight('sunset', day);
  assert.equal(day.settings.auto, false);
  assert.equal(cumulus.uniforms.dusk.value, 1);
  draw(302);
  draw(303);
  cumulus.budget.setMode('eco');
  draw(304);
  assert.deepEqual(cumulus.size.toArray(), [210, 105]);
  assert.deepEqual(kept, [0, 0.78, 0, 0.78, 0, 0.78, 0]);
  flight.dispose();
  cumulus.dispose();
});
