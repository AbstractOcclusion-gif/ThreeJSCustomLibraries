import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {SURF_GLSL} from '../../src/water/ocean/surf-waves.js';
import {createWaveBank, waveCount, createRipples, createFlowBake, createChannel, createFoamTexture, createLaceTexture, createOceanSurface, createChannelSurface, CHANNEL_OBSTACLE_COUNT, proceduralSky, customSky} from '../../src/water/index.js';

test('wave bank normalises to the requested significant height and caches by parameters', () => {
 const bank = createWaveBank();
 bank.update(.4, 1.2, 0, .5);
 const variance = bank.amplitudes.reduce((sum, wave) => sum + wave.x ** 2, 0);
 assert.ok(Math.abs(Math.sqrt(8 * variance) - .4) < 1e-9);
 assert.equal(bank.carriers.length, waveCount);
 const before = bank.amplitudes[0].x;
 bank.update(.4, 1.2, 0, .5);
 assert.equal(bank.amplitudes[0].x, before);
});

test('ripples honour the grid options, mask through a callback and settle after a splash', () => {
 const ripples = createRipples({origin: [-5, -5], size: [32, 32], cell: .5});
 assert.deepEqual(ripples.bounds.toArray(), [-5, -5, 16, 16]);
 ripples.mask((x, z) => Math.hypot(x, z) < 6);
 assert.equal(ripples.active, false);
 ripples.splash(0, 0, 1);
 assert.equal(ripples.active, true);
 ripples.update(1 / 30);
 const energy = ripples.texture.image.data.reduce((sum, h) => sum + Math.abs(h), 0);
 assert.ok(energy > 0);
 for (let i = 0; i < 10; i++) ripples.update(1);
 assert.equal(ripples.active, false);
 assert.equal(ripples.texture.image.data.reduce((sum, h) => sum + Math.abs(h), 0), 0);
 ripples.dispose();
});

test('channel exposes sections, samples along the flow and reports null outside its reach', () => {
 const channel = createChannel({width: 1, depth: 1, drop: 3});
 assert.equal(channel.sectionAt(-100), null);
 const section = channel.sectionAt(0);
 assert.ok(section.width > 0 && section.speed > 0);
 const out = new THREE.Vector3();
 channel.sample(1, 0, out);
 assert.ok(Number.isFinite(out.x) && Number.isFinite(out.z));
 assert.ok(channel.surface.attributes.flow && channel.bed.attributes.color);
 const custom = createChannel({sections: [[-10, 0, 2, .5, 2], [0, 0, 2, .5, 2], [10, 0, 2, .5, 2]]});
 assert.ok(Math.abs(custom.sectionAt(5).centre) < 1e-9);
});

test('flow bake reduces divergence and samples velocity inside the wet grid', () => {
 const channel = createChannel({});
 const flow = createFlowBake({origin: [-34, -28.6], size: [56, 44], cell: 1.3});
 assert.equal(flow.ready, false);
 const {before, after} = flow.bake(channel, [new THREE.Vector4(0, 7, .9, 0)], 40);
 assert.ok(flow.ready && after < before);
 const velocity = new THREE.Vector2();
 const section = channel.sectionAt(5);
 assert.equal(flow.sample(5, section.centre, velocity), true);
 assert.ok(velocity.x > 0);
 assert.equal(flow.sample(500, 500, velocity), false);
 flow.invalidate();
 assert.equal(flow.ready, false);
 flow.dispose();
});

test('generated foam and lace tiles are valid repeat textures', () => {
 for (const texture of [createFoamTexture(32), createLaceTexture(32)]) {
  assert.equal(texture.image.width, 32);
  assert.equal(texture.wrapS, THREE.RepeatWrapping);
  assert.ok(texture.image.data.some(v => v > 0));
  texture.dispose();
 }
});

test('the ocean foam tile keeps the whitecap lace in rg and matches the surf lace to the dissolve law', () => {
 const texture = createLaceTexture(64), {data} = texture.image, count = data.length / 4;
 let sum = 0, squares = 0;
 for (let i = 0; i < count; i++) {
  assert.equal(data[i * 4], data[i * 4 + 1]);
  const surf = data[i * 4 + 2] / 255;
  sum += surf; squares += surf * surf;
 }
 const mean = sum / count, deviation = Math.sqrt(squares / count - mean * mean);
 assert.ok(Math.abs(mean - .501) < .02 && Math.abs(deviation - .189) < .02, `mean ${mean}, deviation ${deviation}`);
 texture.dispose();
});

test('surf settings need a shore first', () => {
 const ocean = createOceanSurface();
 assert.throws(() => ocean.setSurf({foamStrength: 1}), /setShore/);
 ocean.dispose();
});

test('pond offscreen passes share material inputs and restore the host state after drawing or throwing', () => {
 const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera();
 const hostTarget = new THREE.WebGLRenderTarget();
 const ripples = createRipples(), flow = createFlowBake();
 const draws = [];
 let target = hostTarget, scissorTest = true, fail = false;
 const renderer = {
  getDrawingBufferSize: size => size.set(801, 601),
  getRenderTarget: () => target, setRenderTarget: value => { target = value; },
  getActiveCubeFace: () => 0, getActiveMipmapLevel: () => 0,
  getViewport: out => out.set(0, 0, 801, 601), setViewport() {},
  getScissor: out => out.set(5, 10, 200, 100), setScissor() {},
  getScissorTest: () => scissorTest, setScissorTest: value => { scissorTest = value; },
  render(passScene) {
   assert.equal(pond.surface.visible, false);
   assert.equal(scissorTest, false);
   draws.push({scene: passScene, target});
   if (fail) throw Error('draw failed');
  },
 };
 const sky = proceduralSky();
 sky.uniforms.uSkySun.value.set(0, 1, 0);
 const obstacles = Array.from({length: CHANNEL_OBSTACLE_COUNT}, () => new THREE.Vector4());
 const pond = createChannelSurface({renderer, scene, camera, sky, ripples, flow, obstacles, pondOptics: true, bedCaustics: 'material'});
 const bed = new THREE.MeshStandardMaterial(), originalCompile = bed.onBeforeCompile;
 pond.lighting.bindBedMaterial(bed);
 assert.notEqual(bed.onBeforeCompile, originalCompile);
 try {
  assert.ok(pond.material.fragmentShader.includes(`uniform vec4 rocks[${CHANNEL_OBSTACLE_COUNT}];`));
  pond.render(0, {caustics: 1, godRays: 1});
  assert.equal(draws.length, 3);
  assert.equal(draws[0].target.texture, pond.lighting.uniforms.causticMap.value);
  assert.equal(draws[1].scene, scene);
  assert.equal(draws[1].target.depthTexture, pond.depthTexture);
  const shafts = draws[2].scene.children[0].material;
  assert.equal(shafts.fragmentShader, pond.material.fragmentShader);
  assert.equal(shafts.uniforms, pond.uniforms);
  assert.equal(draws[2].target.width, 400);
  assert.equal(pond.uniforms.pondGodHalf.value, true);
  assert.equal(target, hostTarget);
  assert.equal(scissorTest, true);
  fail = true;
  assert.throws(() => pond.render(1, {caustics: 1}), /draw failed/);
  assert.equal(pond.surface.visible, true);
  assert.equal(target, hostTarget);
  assert.equal(scissorTest, true);
 } finally {
  pond.dispose();
  ripples.dispose();
  flow.dispose();
  bed.dispose();
  hostTarget.dispose();
 }
 assert.equal(bed.onBeforeCompile, originalCompile);
});

test('ocean surface builds on the procedural sky, applies presets and rejects an incomplete custom sky', () => {
 const ocean = createOceanSurface({settings: {swell: 1.4}});
 assert.equal(ocean.uniforms.swell.value, 1.4);
 assert.ok(ocean.uniforms.uSkySun && ocean.uniforms.uSunCol && ocean.uniforms.uDaylight);
 ocean.apply({heading: 90});
 assert.ok(Math.abs(ocean.uniforms.heading.value - Math.PI / 2) < 1e-9);
 ocean.update(.5);
 assert.equal(ocean.uniforms.clock.value, .5);
 ocean.dispose();
 const sky = proceduralSky();
 sky.setSun(new THREE.Vector3(0, 1, 0));
 assert.equal(sky.uniforms.uSkySun.value.y, 1);
 assert.equal(sky.uniforms.uSkySunDir, sky.uniforms.uSkySun);
 assert.equal(sky.uniforms.uSunDir, sky.uniforms.uSkySun);
 assert.throws(() => customSky({glsl: '', uniforms: {}}), /uSkySun/);
});

test('two shore waves meet without a step or a crease between their cells', () => {
 const define = name => Number(SURF_GLSL.match(new RegExp(`#define ${name} ([\\d.]+)`))[1]);
 const join = define('SURF_CELL_JOIN'), back = define('SURF_BACK_FRACTION'), face = define('SURF_FACE_FRACTION'), bore = define('SURF_BORE_WIDTH_FACTOR');
 // The eased distance and the fade of surfComputeFrontTerms, over one spacing.
 const at = f => {
  const across = f - .5, toEdge = Math.max(0, (Math.abs(across) - .5 + join) / join), fade = 1 - toEdge * toEdge * (3 - 2 * toEdge);
  const d = across - Math.sign(across) * .5 * join * toEdge * toEdge;
  return [Math.cosh(d / (d < 0 ? face : back)) ** -2 * fade, 1 / Math.cosh(d / (back * bore))];
 };
 const step = 1e-4;
 for (const shape of [0, 1]) {
  const before = at(1 - step)[shape], after = at(step)[shape];
  assert.ok(Math.abs(before - after) < 1e-3, 'no step');
  assert.ok(Math.abs((before - at(1 - 2 * step)[shape]) / step) < .02 && Math.abs((at(2 * step)[shape] - after) / step) < .02, 'no crease');
 }
});
