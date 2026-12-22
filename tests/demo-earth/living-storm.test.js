import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Vector2} from 'three';
import {nav} from '../../bench/demo-earth/navigation.js';
import {cloudRun} from '../../bench/demo-earth/flight/atlantic.js';
import {track, localPoint, LENGTH, weight} from '../../bench/demo-earth/flight/track.js';
import {cellAt, cellUniforms, LIFE, rainAt, updateCell} from '../../bench/demo-earth/storm/cell.js';
import {chase} from '../../bench/demo-earth/storm/flight.js';
import {cloudMass, SIZE} from '../../bench/demo-earth/storm/volume.js';
import {SEED_X, SEED_Z} from '../../bench/demo-earth/storm/field.js';
import {extendCell} from '../../bench/demo-earth/storm/cloud-shader.js';
import {addZoneMarch} from '../../bench/demo-flyby/zone-shader.js';
import {CUMULUS_MARCH} from '../../src/weather/three/cumulus-march.js';
import {stormPanel} from '../../bench/demo-earth/storm/panel.js';

test('Anvil, rain and light evolve in order and all stop at clearing', () => {
  const early = cellAt(5),
    high = cellAt(31),
    end = cellAt(LIFE);
  assert.ok(early.top < 3 && early.rain === 0 && early.anvil === 0);
  assert.ok(high.top > 10 && high.top < 11);
  assert.ok(high.anvil > 0.9 && high.rain === 1 && high.flash === 1);
  assert.equal(cellAt(31, false).flash, 0);
  assert.ok(cellAt(48).body < high.body && cellAt(48).rain > 0);
  for (const key of ['body', 'anvil', 'rain', 'flash']) assert.equal(end[key], 0);
  assert.deepEqual(cellAt(100), end);
  assert.deepEqual(cellAt(-1), cellAt(0));
});
test('The cell uniform pack supports seeking, steered flight and returning to June', () => {
  const u = cellUniforms(),
    wind = new Vector2(1660, -460);
  updateCell(u, cellAt(31), wind);
  const value = u.cellMotion.value.clone();
  assert.ok(Math.abs(value.x - 1.66) < 1e-12);
  assert.equal(value.w, 1);
  updateCell(u, cellAt(51), wind);
  assert.equal(u.cellMotion.value.z, 51);
  updateCell(u, cellAt(31), wind);
  assert.ok(value.equals(u.cellMotion.value));
  updateCell(u, null, wind);
  assert.equal(u.cellMotion.value.z, -1);
  assert.equal(u.cellShape.value.lengthSq(), 0);
});
test('Storm chase goes through the blend and the rain footprint, then leaves it', () => {
  const s = nav();
  let mixed = false,
    wet = 0;
  for (let i = 0; i <= LIFE * 30; i++) {
    const t = i / 30;
    chase(s, t);
    assert.ok(Number.isFinite(s.tilt) && Math.abs(s.up.length() - 1) < 1e-8);
    assert.ok(s.km > 0);
    mixed ||= weight(s) > 0 && weight(s) < 1;
    const p = localPoint(s),
      q = cellAt(t);
    const rain = rainAt(
      q,
      (p.x - SEED_X - 1.6 * (t - 41) * 12) * 0.001,
      s.km,
      (p.z - SEED_Z - 3.8 * (t - 41) * 12) * 0.001,
    );
    if (t < 37 || t >= 57) assert.equal(rain, 0);
    if (rain > 0.45) wet++;
  }
  assert.ok(mixed && wet > 120);
  assert.ok(Math.abs(s.km - 0.004) < 1e-8);
  assert.equal(rainAt(cellAt(31), 6, 0.1, 0), 0);
  track(s, LENGTH);
  assert.ok(Math.abs(s.km - 0.0016) < 1e-8);
});
test('Storm age and camera pause together and scrubbing releases the guide', (t) => {
  const old = globalThis.document,
    controls = {};
  globalThis.document = {
    getElementById(id) {
      return (controls[id] ??= {});
    },
  };
  t.after(() => {
    if (old) globalThis.document = old;
    else delete globalThis.document;
  });
  const s = nav(),
    tour = cloudRun(s);
  const panel = stormPanel(s, tour, {
    manual() {
      tour.stop();
    },
    show() {},
    june() {
      panel.reset();
    },
    atHour() {},
  });
  controls.chase.onclick();
  s.storm = true;
  function tick(dt) {
    tour.advance(dt);
    panel.step(dt);
  }
  tick(18);
  assert.equal(s.cellTime, 18);
  tour.toggle();
  tick(5);
  assert.equal(s.cellTime, 18);
  tour.toggle();
  tick(22);
  assert.equal(s.cellTime, 40);
  const h = s.km;
  controls.cellTime.valueAsNumber = 28;
  controls.cellTime.oninput();
  tick(1);
  assert.equal(s.cellTime, 28);
  assert.equal(s.km, h);
  assert.ok(!tour.active);
  controls.playCell.checked = true;
  controls.playCell.onchange();
  tick(1);
  assert.equal(s.cellTime, 29);
  s.storm = false;
  tick(1);
  assert.equal(s.cellTime, null);
});
test('Flyby computes the fog ray before integrating the cell and retains scene depth', () => {
  const v = {uniforms: {}, fragmentShader: addZoneMarch(CUMULUS_MARCH)};
  extendCell(v, {uniforms: cellUniforms()});
  const src = v.fragmentShader;
  assert.ok(src.indexOf('vec4 crossCell(') < src.indexOf('void drawHigh()'));
  assert.ok(src.indexOf('lowDir=dir;') < src.indexOf('vec4 layer=crossCell'));
  assert.ok(src.includes('min(45.,length(ray)*.001)'));
});
test('The bounded tower volume is deterministic and fits in 1.4 MiB', () => {
  const a = cloudMass(),
    b = cloudMass();
  assert.ok(a.image.data.byteLength < 1.4 * 1024 * 1024);
  assert.deepEqual(a.image.data, b.image.data);
  const c = SIZE / 2;
  assert.ok(a.image.data[c + SIZE * (c + SIZE * c)] > 128);
  assert.equal(a.image.data[0], 0);
  a.dispose();
  b.dispose();
});
