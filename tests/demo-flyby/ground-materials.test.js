import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {LinearFilter, RepeatWrapping} from 'three';
import {decodeMaterials} from '../../bench/demo-flyby/ground-materials.js';
import {bindLandscape, landscapeViews} from '../../bench/demo-flyby/landscape-panel.js';

const asset = (name) =>
  Uint8Array.from(
    gunzipSync(readFileSync(new URL('../../bench/demo-flyby/assets/' + name + '.gz', import.meta.url))),
  ).buffer;

test('ground map uses north-first survey coordinates and four registered surface slices', () => {
  const weights = asset('materials'),
    surfaces = asset('ground-surface'),
    bare = asset('bare-ground');
  assert.throws(() => decodeMaterials(weights.slice(4), surfaces, bare), /Invalid/);
  assert.throws(() => decodeMaterials(weights, surfaces.slice(4), bare), /Invalid/);
  assert.throws(() => decodeMaterials(weights, surfaces, bare.slice(4)), /Invalid/);
  const {groundWeights, groundSurfaces} = decodeMaterials(weights, surfaces, bare);
  assert.equal(groundWeights.flipY, false);
  assert.equal(groundWeights.magFilter, LinearFilter);
  const at = ([x, z]) => {
    const i = 4 * (Math.floor((z + 3000) / 8) * 1000 + Math.floor((x + 4000) / 8));
    return groundWeights.image.data.slice(i, i + 4);
  };
  const green = at(landscapeViews.verge),
    steep = at(landscapeViews.soil),
    shore = at([194, 774]);
  assert.ok(green[0] > green[1] && green[3] > 160);
  assert.ok(steep[1] > steep[0] && steep[3] > 160);
  assert.ok(shore[2] > shore[1] && shore[2] > shore[0]);
  assert.equal(at([2000, -1500])[3], 0);
  assert.equal(groundSurfaces.image.depth, 5);
  assert.deepEqual(groundSurfaces.image.data.slice(-bare.byteLength), new Uint8Array(bare));
  assert.equal(groundSurfaces.wrapS, RepeatWrapping);
  assert.ok(groundSurfaces.generateMipmaps);
  for (let layer = 0; layer < 4; layer++) {
    const data = groundSurfaces.image.data.subarray(layer * 512 * 512 * 4, (layer + 1) * 512 * 512 * 4);
    let sum = 0;
    for (let i = 3; i < data.length; i += 4) sum += data[i];
    assert.ok(Math.abs(sum / (512 * 512) - 128) < 5);
  }
  groundWeights.dispose();
  groundSurfaces.dispose();
});

test('inspection height, slider values and custom toggles survive a round trip to N12', () => {
  const nodes = new Map();
  const scenery13 = [
    'lampPosts',
    'lampPoints',
    'lampPools',
    'lampAir',
    'seaCliffs',
    'shoreRocks',
    'rockDetail',
  ];
  const lighting = ['terrainShadows', 'buildingShadows', 'earthClouds', 'guardGlints', 'cloudReflections'];
  const added = [
    'traffic',
    'wakes',
    'quayDecks',
    'breakwater',
    'bollards',
    'fenders',
    'ladders',
    'lifeRings',
    'tenders',
  ];
  const coast = ['carvedBed', 'clearWater', 'bentLight', 'boats', 'boatMotion'];
  const $ = (id) => {
    if (!nodes.has(id))
      nodes.set(id, {
        id,
        checked: true,
        hasAttribute: (attr) =>
          attr ===
          (scenery13.includes(id)
            ? 'data-n13'
            : lighting.includes(id)
              ? 'data-n12'
              : added.includes(id)
                ? 'data-n11'
                : coast.includes(id)
                  ? 'data-n10'
                  : ['brightSurf', 'returnFlow', 'beachWash', 'coastDrift'].includes(id)
                    ? 'data-n09'
                    : 'data-blend'),
        classList: {toggle() {}},
        get valueAsNumber() {
          return Number(this.value);
        },
      });
    return nodes.get(id);
  };
  const inputs = [
    'distanceScale',
    'materialMap',
    'photoScale',
    'brightSurf',
    'returnFlow',
    'beachWash',
    'coastDrift',
    ...coast,
    ...added,
    ...lighting,
    ...scenery13,
  ].map($);
  $('landPanel').querySelectorAll = () => inputs;
  const uniforms = {
    grainReach: {value: 160},
    farScale: {value: 6},
    distanceScale: {value: true},
    materialMap: {value: true},
  };
  let selected;
  const surfControls = {
    brightSurf: {value: true},
    returnFlow: {value: true},
    beachWash: {value: true},
    coastDrift: {value: true},
  };
  const lightingOptions = Object.fromEntries([...lighting, ...scenery13].map((id) => [id, {value: true}]));
  const harbourOptions = Object.fromEntries(added.map((id) => [id, {value: true}]));
  harbourOptions.wakeOpacity = {value: 0.95};
  const seabed = Object.fromEntries(coast.map((id) => [id, {value: true}]));
  seabed.depthClarity = {value: 1.55};
  const height = bindLandscape(
    $,
    {uniforms, relief: {set() {}}, cover: {}},
    {surfControls, seabed, harbourOptions, lightingOptions},
    (v) => (selected = v),
    () => {},
  );
  $('soilView').onclick();
  assert.equal(selected, 'soil');
  assert.equal(height(), 8);
  $('viewLift').value = '1000';
  $('viewLift').oninput();
  assert.equal(height(), 240);
  $('n12').onclick();
  assert.ok(lighting.every((id) => lightingOptions[id].value));
  assert.ok(scenery13.every((id) => !lightingOptions[id].value));
  $('n13').onclick();
  $('lampAir').checked = false;
  $('farScale').value = '3.5';
  $('farScale').oninput();
  $('materialMap').checked = false;
  $('returnFlow').checked = false;
  $('bentLight').checked = false;
  $('cloudReflections').checked = false;
  $('lifeRings').checked = false;
  $('wakeOpacity').value = '0.65';
  $('wakeOpacity').oninput();
  $('depthClarity').value = '2.25';
  $('depthClarity').oninput();
  $('swapLand').onclick();
  assert.ok(!$('grainReach').disabled && uniforms.distanceScale.value);
  assert.ok(scenery13.every((id) => !lightingOptions[id].value));
  assert.ok(lightingOptions.terrainShadows.value);
  assert.ok(harbourOptions.wakes.value && !harbourOptions.lifeRings.value);
  assert.equal($('swapLand').textContent, 'See N13');
  assert.ok(!$('wakeOpacity').disabled && !$('depthClarity').disabled);
  assert.ok(seabed.clearWater.value && !seabed.bentLight.value && seabed.boats.value);
  assert.ok(surfControls.brightSurf.value && !surfControls.returnFlow.value);
  $('swapLand').onclick();
  assert.ok(!$('grainReach').disabled && uniforms.distanceScale.value);
  assert.ok(surfControls.brightSurf.value && !surfControls.returnFlow.value);
  assert.ok(seabed.clearWater.value && !seabed.bentLight.value && seabed.boats.value);
  assert.ok(harbourOptions.wakes.value && !harbourOptions.lifeRings.value && !$('wakeOpacity').disabled);
  assert.ok(lightingOptions.terrainShadows.value && !lightingOptions.cloudReflections.value);
  assert.ok(lightingOptions.lampPools.value && !lightingOptions.lampAir.value);
  assert.equal(harbourOptions.wakeOpacity.value, 0.65);
  assert.equal(seabed.depthClarity.value, 2.25);
  assert.ok(!$('depthClarity').disabled);
  assert.ok(surfControls.beachWash.value && surfControls.coastDrift.value);
  assert.equal(uniforms.materialMap.value, false);
  assert.equal(uniforms.farScale.value, 3.5);
  assert.equal(height(), 240);
  $('n08').onclick();
  assert.ok($('grainReach').disabled && !uniforms.distanceScale.value);
  $('blend').onclick();
  assert.equal(uniforms.farScale.value, 6);
  assert.ok(uniforms.materialMap.value);
  $('viewLift').value = '0';
  $('viewLift').oninput();
  assert.equal(height(), 2);
});
