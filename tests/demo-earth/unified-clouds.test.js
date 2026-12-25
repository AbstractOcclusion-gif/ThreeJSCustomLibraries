import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Scene, Vector2} from 'three';
import {nav} from '../../bench/demo-earth/navigation.js';
import {puffPass} from '../../bench/demo-earth/weather/puffs.js';
import {orbitToBank, cloudCrossing} from '../../bench/demo-earth/flight/atlantic.js';
import {detailShare, nearSteps, nearShare, coreSettings} from '../../bench/demo-earth/weather/near-flight.js';
import {flightTarget} from '../../bench/demo-earth/weather/resolve-flight.js';
import {HalfFloatType, UnsignedByteType, RedFormat} from 'three';
import {steps22} from '../../bench/demo-earth/weather/volume.js';
import {cloudMeter} from '../../bench/demo-earth/weather/meter.js';

test('Orbit to bank is an absolute-time replay and enters the low shell', () => {
  const a = nav(),
    b = nav();
  orbitToBank(a, 0);
  assert.ok(a.km > 600);
  for (let i = 1; i <= 38 * 30; i++) orbitToBank(a, i / 30);
  orbitToBank(b, 38);
  assert.deepEqual(a.up, b.up);
  assert.deepEqual(a.east, b.east);
  assert.equal(a.km, 2.04);
  orbitToBank(a, 60);
  assert.ok(a.km > 6);
});

function controls(t) {
  const old = globalThis.document;
  const nodes = {cloud22: {value: 'unified'}, depth21: {checked: true}, puffs: {checked: true}};
  globalThis.document = {getElementById: (key) => (nodes[key] ??= {}), addEventListener() {}};
  t.after(() => {
    globalThis.document = old;
  });
  return nodes;
}

test('Switch on a frozen ray, reject incompatible frames and release optional MRT', (t) => {
  const nodes = controls(t);
  const s = nav();
  Object.assign(s, {homeWeather: 1, weatherUTC: 0, km: 1.55, plane: {shifts: 0, cabin: false}});
  const values = {
    cloudAmount: 1,
    decks: {x: 1},
    grouped: true,
    stormOn: 0,
    clockSeconds: 15,
    weatherTime: {w: 1},
    gulf: {},
    cloudLift: 0,
    homeCover: 0.56,
    vertical: s.up,
    sun: s.up.clone(),
    forward: s.north.clone(),
    right: s.east.clone(),
    topDir: s.up.clone(),
    lens: new Vector2(0.8, 0.5),
  };
  const u = Object.fromEntries(Object.entries(values).map(([k, value]) => [k, {value}]));
  const pass = puffPass(u, {atlas: {vector: () => [0, 0]}, field: {region: {}}, volume: {uniforms: {}}});
  t.after(() => pass.dispose());
  const world = new Scene();
  const original = {};
  let target = original,
    extra = 0,
    phase = 0;
  const renderer = {
    getClearAlpha: () => 1,
    getClearColor() {},
    setClearColor() {},
    getRenderTarget: () => target,
    setRenderTarget(o) {
      target = o;
    },
    render(scene) {
      if (scene === world) return;
      if (target.textures.length === 2) extra++;
      if (scene.children[0].material.uniforms.marchCount)
        phase = scene.children[0].material.uniforms.sequence.value;
    },
  };
  const draw = (level = 0) => {
    pass.draw(renderer, s, 432, 243, level, world);
    assert.equal(target, original);
    assert.equal(u.clockSeconds.value, 15);
    // Only the float pipeline of E23.2 converges over moving phases.
    const moving = s.cloudPass?.model === 'E23.2' && s.cloudPass.pipeline === 'fp16' && s.cloudHistory > 0;
    assert.equal(phase > 0, moving);
    return s.cloudHistory;
  };
  assert.deepEqual([draw(), draw()], [0, 0.5]);
  assert.deepEqual([s.cloudPass.width, s.cloudPass.height, s.cloudPass.steps], [255, 144, 34]);
  nodes.cloud22.value = 'legacy';
  assert.equal(draw(), 0);
  assert.equal(s.cloudPass.steps, 25);
  nodes.cloud22.value = 'unified';
  assert.equal(draw(), 0);
  assert.equal(draw(), 0.5);
  s.plane.shifts++;
  assert.equal(draw(), 0);
  s.plane.cabin = true;
  assert.equal(draw(), 0);
  s.homeWeather = 3;
  assert.equal(draw(), 0);
  assert.equal(extra, 0);
  nodes.depthHistory22.checked = true;
  assert.deepEqual([draw(), draw()], [0, 0.5]);
  assert.equal(extra, 2);
  assert.equal(draw(6), 0);
  assert.equal(s.cloudPass.steps, steps22.at(-1));
  assert.equal(extra, 3);
  nodes.depthHistory22.checked = false;
  assert.equal(draw(), 0);
  assert.equal(extra, 3);
  nodes.cloud22.value = 'near';
  assert.deepEqual([draw(), draw()], [0, 0.5]);
  assert.equal(s.cloudPass.pipeline, 'packed');
  assert.equal(s.cloudPass.model, 'E23');
  nodes.cloud22.value = 'hybrid';
  assert.equal(draw(), 0);
  assert.equal(s.cloudPass.model, 'E23.2');
  assert.equal(u.fly17.value, false);
  nodes.cloud22.value = 'near';
  assert.equal(u.nearField.value, true);
  assert.equal(nodes.depthHistory22.disabled, true);
  renderer.extensions = {has: (name) => name === 'EXT_color_buffer_float'};
  assert.equal(draw(), 0);
  assert.equal(s.cloudPass.pipeline, 'fp16');
  assert.deepEqual([s.cloudPass.width, s.cloudPass.height, s.cloudPass.steps], [182, 103, 46]);
  for (let i = 0; i < 6; i++) draw();
  assert.equal(s.cloudHistory, coreSettings.history);
  nodes.cloud22.value = 'steady';
  assert.deepEqual([draw(), draw()], [0, 0.5]);
  assert.equal(s.cloudPass.model, 'E23.1');
  nodes.cloud22.value = 'detail';
  assert.deepEqual([draw(), draw()], [0, 0.5]);
  assert.equal(s.cloudPass.model, 'E23.2');
  assert.equal(s.cloudPass.clock, 15);
  assert.equal(nodes.depthHistory22.disabled, true);
  assert.equal(draw(6), 0);
  assert.deepEqual([s.cloudPass.width, s.cloudPass.height, s.cloudPass.steps], [363, 205, 64]);
  nodes.cloud22.value = 'steady';
  assert.deepEqual([draw(), draw()], [0, 0.5]);
  assert.equal(s.cloudPass.pipeline, 'fp16');
  assert.deepEqual([s.cloudPass.width, s.cloudPass.height, s.cloudPass.steps], [182, 103, 46]);
  // A continuous turn may move more than 16 pixels at the screen edge.
  u.forward.value.applyAxisAngle(s.up, 0.12);
  u.right.value.applyAxisAngle(s.up, 0.12);
  assert.ok(draw() > 0.5);
  u.forward.value.applyAxisAngle(s.up, 0.25);
  u.right.value.applyAxisAngle(s.up, 0.25);
  assert.deepEqual([draw(), draw()], [0, 0.5]);
  nodes.cloud22.value = 'near';
  assert.deepEqual([draw(), draw()], [0, 0.5]);
  nodes.cloud22.value = 'steady';
  assert.deepEqual([draw(), draw()], [0, 0.5]);
  s.plane.shifts++;
  assert.equal(draw(), 0);
  assert.equal(draw(), 0.5);
  nodes.depth21.checked = false;
  assert.equal(draw(), 0);
  assert.equal(draw(), 0.5);
  s.cloudReplay = 1;
  assert.equal(draw(), 0);
  assert.equal(draw(6), 0);
  nodes.cloud22.value = 'unified';
  assert.equal(draw(), 0);
  assert.equal(s.cloudPass.pipeline, 'standard');
  assert.equal(u.nearField.value, false);
  pass.resetContext();
  assert.equal(draw(), 0);
  nodes.puffs.checked = false;
  draw();
  assert.equal(s.cloudPass, null);
  assert.equal(u.puffSize.value.x, 0);
});

test('Elapsed frame statistics and holds stay distinct without GPU timers', (t) => {
  const nodes = controls(t),
    state = {plane: {holds: 5}};
  const meter = cloudMeter(
    {getContext: () => ({getExtension: () => null})},
    state,
    new AbortController().signal,
  );
  nodes.measure22.onclick();
  assert.equal(nodes.export22.hidden, true);
  for (let i = 1; i <= 1801; i++) {
    meter.begin();
    meter.end();
    if (i === 90) state.plane.holds += 2;
    state.columnRefresh = i % 2 === 0;
    if (i === 900) state.cloudPass = {model: 'E24', width: 320, height: 180, steps: 22};
    meter.tick((i * 1000) / 30, {mode: 'eco'});
  }
  assert.ok(Math.abs(state.cloudReport.medianFPS - 30) < 0.001);
  assert.equal(nodes.export22.hidden, false);
  assert.equal(state.cloudReport.transitions, 1);
  assert.equal(state.cloudReport.intervalsMs.over50, 0);
  assert.ok(Math.abs(state.cloudReport.intervalsMs.p99 - 1000/30) < .001);
  assert.deepEqual(state.cloudReport.columns, {refreshes: 900, projected: 1800});
  assert.equal(state.cloudReport.holds, 2);
  assert.equal(state.cloudReport.stalls, 0);
  assert.equal(state.cloudReport.gpuMedian, null);
});

test('Near field stores cloud range separately on float and portable targets', () => {
  for (const half of [true, false]) {
    const target = flightTarget(half);
    assert.equal(target.textures.length, 2);
    assert.equal(target.textures[1].format, RedFormat);
    assert.equal(target.depthBuffer, false);
    for (const texture of target.textures)
      assert.equal(texture.type, half ? HalfFloatType : UnsignedByteType);
    target.dispose();
  }
});
test('The three frozen viewpoints reproduce the moving crossing', () => {
  const a = nav(),
    b = nav();
  for (const t of [5, 18, 30]) {
    for (let i = 0; i <= 30 * t; i++) cloudCrossing(a, i / 30);
    cloudCrossing(b, t);
    assert.ok(a.up.distanceTo(b.up) < 1e-10);
    assert.deepEqual(a.east, b.east);
    assert.equal(a.km, 2.2);
    assert.equal(a.tilt, b.tilt);
    assert.equal(a.roll, b.roll);
  }
  cloudCrossing(a, 0);
  cloudCrossing(b, 36);
  assert.ok(Math.abs(a.up.angleTo(b.up) * 6371 - 5.76) < 0.001);
});
test('E23 spends fewer potential ray samples per display pixel at every tier', () => {
  const old = [0.59, 0.62, 0.65, 0.69, 0.74, 0.79, 0.87];
  assert.equal(nearShare.length, steps22.length);
  for (const [level, share] of nearShare.entries()) {
    assert.ok(nearSteps[level] >= steps22[level] && nearSteps[level] <= 64);
    assert.ok(share * share * nearSteps[level] < old[level] * old[level] * steps22[level]);
  }
});

test('Detail keeps the Eco grid and adds resolution progressively with available headroom', () => {
  assert.equal(detailShare.length, nearShare.length);
  assert.equal(detailShare[0], nearShare[0]);
  for (let i = 1; i < detailShare.length; i++) {
    assert.ok(detailShare[i] > nearShare[i]);
    assert.ok(detailShare[i] > detailShare[i - 1] && detailShare[i] <= 1);
  }
});
