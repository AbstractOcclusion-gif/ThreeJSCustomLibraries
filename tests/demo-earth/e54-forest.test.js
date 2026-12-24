import test from 'node:test';
import assert from 'node:assert/strict';
import {MathUtils, Vector3, ShaderMaterial, Frustum} from 'three';
import {crowns} from '../../bench/demo-earth/inland/display.js';
import {selectTrees} from '../../bench/demo-earth/france/visibility.js';
import {selectValley, selectInland, buildStands} from '../../bench/demo-earth/forest/stands.js';
import {canopyLab as lab, fittedBounds} from '../../bench/demo-earth/forest/canopy.js';
import {forestComparison} from '../../bench/demo-earth/forest/benchmark.js';
import {nav} from '../../bench/demo-earth/navigation.js';

test('packed surveys preserve the order, fade and detail of individual tree tests', () => {
  const rows = Int16Array.from(
    {length: 6 * 2000},
    (_, i) => [30900 * Math.sin(i * 9), 3200, 31000 * Math.cos(i * 13), 400, 110, 32][i % 6],
  );
  assert.throws(() => buildStands(rows.subarray(1)), RangeError);
  for (const low of [true, false])
    for (const offset of [0, 500, -500])
      for (let turn = 0; turn < 6; turn++) {
        const forward = new Vector3(Math.sin(turn), -0.1, Math.cos(turn)).normalize();
        const limit = low ? 940 : 1250,
          near = low ? 153 : 245,
          coneCos = 0.62;
        const actual = [],
          expected = [],
          buffers = [0, 1].map((k) => ({
            append(r, i, x, y, z, fade) {
              actual.push([k, i, x, y, z, fade]);
            },
          }));
        selectValley(rows, offset, 0, buffers, {x: 0, z: 100, alt: 104, forward, limit, near, coneCos});
        for (let i = 0; i < rows.length; i += 6) {
          const x = rows[i] / 32 + offset,
            y = rows[i + 1] / 32,
            z = rows[i + 2] / 32,
            d = Math.hypot(x, z - 100, y - 104);
          if (d > limit || forward.x * x + forward.z * (z - 100) + forward.y * (y - 104) < d * coneCos - 55)
            continue;
          expected.push([+(d < near), i, x, y, z, MathUtils.smoothstep(limit - d, 0, 230)]);
        }
        assert.deepEqual(actual, expected);
        actual.length = expected.length = 0;
        const outside = (x, y, z, r) => forward.x * x + forward.y * y + forward.z * z < -r;
        selectInland(rows, buffers, outside, offset, 100, 104, low);
        for (let i = 0; i < rows.length; i += 6) {
          const x = rows[i] / 32,
            y = rows[i + 1] / 32,
            z = rows[i + 2] / 32,
            d = Math.sqrt((x - offset) ** 2 + (z - 100) ** 2 + (y - 104) ** 2);
          if (d > (low ? 1150 : 1680) || outside(x - offset, y - 104, z - 100, 38)) continue;
          expected.push([
            +(d < (low ? 165 : 252)),
            i,
            x,
            y,
            z,
            MathUtils.smoothstep((low ? 1150 : 1680) - d, 0, 240),
          ]);
        }
        assert.deepEqual(actual, expected);
      }
});
test('atlas frames include a nonempty fitted rectangle and classic indices survive switching', () => {
  const bounds = fittedBounds();
  assert.equal(bounds.length, 196 * 4);
  for (let i = 0; i < bounds.length; i += 4) {
    assert(
      bounds[i] < bounds[i + 2] &&
        bounds[i + 1] < bounds[i + 3] &&
        bounds[i + 2] <= 112 &&
        bounds[i + 3] <= 112,
    );
  }
  const mesh = {geometry: crowns([], 1)},
    g = mesh.geometry;
  for (const cards of [false, true, false]) {
    lab.cards = cards;
    lab.bind(mesh, 'classic', 'card');
    if (cards) {
      assert.deepEqual([...g.index.array], [0, 1, 2, 2, 3, 0]);
      continue;
    }
    for (const name of ['position', 'normal']) {
      const values = g.attributes[name].array;
      assert.equal(g.index.count * 3, values.length);
      for (let i = 0; i < values.length; i++)
        assert.equal(values[i], values[3 * g.index.array[Math.floor(i / 3)] + (i % 3)]);
    }
  }
  lab.cards = true;
});
test('streamed trees share weather, stable density, depth silhouette and parent imagery', () => {
  const records = Float32Array.from(
    {length: 800 * 6},
    (_, i) => [(i % 500) - 250, 20, i % 800, 12, 4, 1][i % 6],
  );
  const original = records.slice(),
    mesh = {geometry: crowns(records, 0)};
  const source = new ShaderMaterial({uniforms: {localWet: {value: 1}}});
  lab.streamSources.set(mesh, source);
  const frustum = new Frustum();
  for (const plane of frustum.planes) plane.constant = 99999;
  const pass = (density, cards) => {
    lab.cards = cards;
    lab.density = density;
    return lab.stream(mesh, records, frustum, null, null, null, selectTrees);
  };
  assert.equal(pass(100, true), 800);
  const mat = mesh.material,
    u = mat.uniforms;
  assert.equal(u.localWet, source.uniforms.localWet);
  assert.match(mat.userData.depthStart, /readCrown/);
  const photo = {
    texture: {image: {width: 514}},
    view: {
      uniforms: {
        fade: {value: 0.75},
        gains: {needsUpdate: true, value: Array.from({length: 25}, (_, x) => ({x, y: 1, z: 1}))},
      },
    },
  };
  for (let j = 0; j < 2; j++)
    for (let k = 0; k < 2; k++) {
      lab.matchPhoto(mat, {z: 15, x: 100 + j, y: 200 + k, span: 800}, photo);
      const t = u.crownTransform.value;
      assert(
        Math.abs(t.x - ((0.25 + 0.5 * j) * 512 + 1) / 514) < 1e-6 &&
          Math.abs(t.y - ((0.25 + 0.5 * k) * 512 + 1) / 514) < 1e-6,
      );
      assert.equal(u.crownGain.value.x, 6 + 2 * j + 10 * k);
      assert.equal(u.crownGain.value.w, 0.75);
    }
  photo.texture.image.width = 256;
  const page = {z: 14, x: 50, y: 100, span: 1600};
  lab.matchPhoto(mat, page, photo);
  assert.equal(u.crownTransform.value.z, 1 / 1600);
  lab.matchPhoto(mat, page, null);
  assert.equal(u.crownPhoto.value, null);
  assert.equal(u.crownGain.value.w, 0);
  const count = pass(70, true);
  assert(count > 450 && count < 660);
  assert.equal(pass(70, false), count);
  assert.equal(mesh.material, source);
  assert.equal(mesh.geometry.index, null);
  assert.equal(pass(100, false), 800);
  frustum.planes[0].constant = -99999;
  assert.equal(pass(70, true), 0);
  frustum.planes[0].constant = 99999;
  assert.equal(pass(70, true), count);
  assert.equal(mesh.material, mat);
  assert.deepEqual(records, original);
  let disposed = 0;
  mat.addEventListener('dispose', () => disposed++);
  source.dispose();
  assert.equal(disposed, 1);
});
test('Forest Lab repeats every pose and restores quality, tint and canopy after flight or replay', (t) => {
  t.after(() => {
    delete globalThis.window;
    delete globalThis.document;
    lab.tint.value = 0.7;
    lab.cards = true;
    lab.winter.value = 0;
  });
  const events = {addEventListener() {}};
  for (const colour of [true, false])
    for (const living of [true, false])
      for (const plane of [true, false])
        for (const replaying of [true, false])
          for (const missing of [true, false]) {
            const els = {};
            const dom = {
              ...events,
              getElementById(k) {
                return (els[k] ??= {
                  checked: false,
                  classList: {contains: () => true},
                  showModal() {
                    this.open = true;
                  },
                  close() {
                    this.open = false;
                  },
                });
              },
            };
            globalThis.document = dom;
            globalThis.window = events;
            let cancel = 0,
              leave = 0,
              focused = false,
              read = 0;
            const state = {
              ...nav(),
              plane,
              cancelWeatherRead() {
                read++;
              },
              surveyStats: {
                calls: 12,
                triangles: 6000,
                crowns: 2250,
                horizon: {ready: true, pages: 20, active: []},
              },
            };
            const ui = {
              cancel() {
                cancel++;
                state.plane = null;
              },
              advanceUTC() {
                return 1234;
              },
            };
            const view = {
              living: {
                active: living,
                leave() {
                  this.active = false;
                  leave++;
                },
              },
              sky: {replaying},
              survey: {
                destinations: missing ? [] : [{horizon: true}],
                focus() {
                  focused = true;
                },
              },
            };
            const budget = {
              level: 2,
              mode: 'auto',
              limited: true,
              setMode(mode, level) {
                this.mode = mode;
                this.level = level;
              },
              limit(val) {
                this.limited = val;
              },
            };
            lab.winter.value = +replaying;
            lab.cards = plane;
            const order = [];
            const run = forestComparison(state, ui, view, budget, events, null);
            lab.tint.value = missing ? 0 : 0.4;
            els[colour ? 'testColour' : 'forestStart'].onclick();
            assert.equal(run.running, !missing);
            assert.equal(leave, +(living && !missing));
            assert.equal(read, +!missing);
            assert.equal(focused, !missing);
            assert.equal(cancel, +!missing);
            if (missing) continue;
            assert(!state.plane && !view.living.active);
            let k = 0;
            while (run.running && k++ < 1000) {
              const out = run.before(1000 + k * 16);
              if (run.running) {
                if (state.pinForest) {
                  if (colour) {
                    assert.equal(lab.cards, true);
                    assert.equal(lab.winter.value, 0);
                    order.push(lab.tint.value);
                  } else order.push(lab.cards ? 1 + lab.winter.value : 0);
                }
                assert.equal(out.utc, 1234);
                run.after();
              }
            }
            assert.deepEqual(
              order,
              (colour ? [0, 0.4, 0.4, 0] : [0, 1, 2, 2, 1, 0]).flatMap((v) => Array(160).fill(v)),
            );
            assert.equal(lab.winter.value, +replaying);
            assert.equal(lab.cards, plane);
            assert.equal(lab.tint.value, 0.4);
            assert.equal(view.sky.replaying, replaying);
            assert.equal(els.forestResults.open, true);
            assert.equal(budget.level, 2);
            assert.equal(budget.limited, true);
            assert.equal(budget.mode, 'auto');
            assert.equal(state.pinForest, false);
          }
});
