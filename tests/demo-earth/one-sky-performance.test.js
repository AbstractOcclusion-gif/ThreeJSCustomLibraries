import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Vector2, Vector4} from 'three';
import {marinePose} from '../../bench/demo-earth/flight/mediterranean.js';
import {direction} from '../../bench/demo-earth/navigation.js';
import {lightCache} from '../../bench/demo-earth/weather/light-cache.js';
import {cloudMeter} from '../../bench/demo-earth/weather/meter.js';

function column(tracked) {
  const cache = lightCache(new Vector2());
  const u = {
    vertical: {value: direction(43, 5.25)}, sun: {value: direction(43, 5.25)},
    weatherTime: {value: new Vector4(3, 4, .5, 54000)}, heightKm: {value: 400},
    clockSeconds: {value: 0}, unified22: {value: true}, grouped: {value: true},
    followColumn: {value: tracked}, fly17: {value: false}, cloudLift: {value: .954},
  };
  return {u, cache, draw: (replay = 1) => cache.refresh(u, 152, replay, 1/30)};
}

test('A descent above a fixed origin reuses anchored light but keeps camera-relative shadows live', () => {
  function count(tracked, moving) {
    const {draw, u} = column(tracked);
    let updates = 0;
    for (let i = 0; i < 19 * 30; i++) {
      u.heightKm.value = marinePose(i/30)[2];
      if (moving) u.clockSeconds.value = i/30;
      if (draw()) updates++;
    }
    return updates;
  }
  assert.equal(count(true, true), 114);
  assert.equal(count(true, false), 1);
  assert.equal(count(false, false), 570);
});

test('Frozen sunlight still invalidates for replay, time, Sun, position and explicit resets', () => {
  const {draw, u, cache} = column(true);
  assert.equal(draw(), true);
  assert.equal(draw(), false);
  assert.equal(draw(2), true);
  assert.equal(draw(2), false);
  u.clockSeconds.value = -1;
  assert.equal(draw(2), true);
  u.sun.value = direction(43, 6);
  assert.equal(draw(2), true);
  u.vertical.value = direction(43.1, 5.25);
  assert.equal(draw(2), true);
  u.weatherTime.value.w += 60;
  assert.equal(draw(2), true);
  assert.equal(draw(2), false);
  cache.invalidate();
  assert.equal(draw(2), true);
});

test('The dive meter reports all altitude bands without a GPU timer and rejects interrupted runs', () => {
  const elements = {};
  const old = globalThis.document;
  const controller = new AbortController();
  globalThis.document = {
    getElementById: id => elements[id] ??= {},
    addEventListener() {},
  };
  try {
    const state = {marine57: true};
    const meter = cloudMeter({getContext: () => ({getExtension: () => null})}, state, controller.signal);
    meter.startRoute();
    for (let i = 0; i <= 1800; i++) {
      state.km = marinePose(i/30)[2];
      state.columnRefresh = i % 5 === 0;
      meter.tick(100 + (1000*i)/30, {});
    }
    const result = state.cloudReport;
    assert.equal(result.samples, 1800);
    assert.ok(Math.abs(result.medianFPS - 30) < .001);
    assert.equal(result.gpuMedian, null);
    assert.deepEqual(result.columns, {refreshes: 360, projected: 1800});
    assert.equal(Object.values(result.bands).reduce((n, band) => n + band.frames, 0), 1800);
    assert.match(elements.routeResult57.textContent, /Orbit.*Approach.*Hybrid.*Low/);
    meter.startRoute();
    state.marine57 = false;
    meter.tick(65000, {});
    assert.equal(state.cloudReport, null);
    assert.match(elements.routeResult57.textContent, /interrupt/);
  } finally {
    controller.abort();
    if (old === undefined) delete globalThis.document;
    else globalThis.document = old;
  }
});
