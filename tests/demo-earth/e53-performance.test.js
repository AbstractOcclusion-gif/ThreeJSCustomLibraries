import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {Matrix4, PerspectiveCamera, Sphere, Vector3} from 'three';
import {crowns} from '../../bench/demo-earth/inland/display.js';
import {surveyCrowns} from '../../bench/demo-earth/inland/crown-buffer.js';
import {pageVisibility, selectTrees} from '../../bench/demo-earth/france/visibility.js';
import {createSeason, SEASON_ZOOM} from '../../bench/demo-earth/france/season.js';
import {unpackBake} from '../../bench/demo-earth/france/colour-bake.js';
import {createHarmony, NODES} from '../../bench/demo-earth/france/harmony.js';
import {photoTones} from '../../bench/demo-earth/france/photo-tone.js';
import {xy} from '../../bench/demo-earth/france/grid.js';

test('packed surveys only dirty changed floats, including delayed uploads and restored crowns', () => {
  const r = new Int16Array([3, 5, 6, 470, 160, -32, 99, 2, 77, 371, 48, 29]);
  const mesh = {geometry: crowns(r, 1)}, batch = mesh.geometry.attributes.tree.data;
  const buffer = surveyCrowns(mesh);
  const add = (i, fade) => buffer.append(r, i, r[i] / 32, r[i + 1] / 32, r[i + 2] / 32, fade);
  add(0, .33);
  add(6, 1);
  assert.equal(buffer.finish(), 2);
  assert.deepEqual(batch.updateRanges, [{start: 0, count: 12}]);
  batch.clearUpdateRanges();
  const version = batch.version;
  add(0, .33);
  assert.equal(buffer.finish(), 1);
  assert.equal(buffer.finish(), 0);
  assert.equal(mesh.visible, false);
  add(0, .33);
  add(6, 1);
  buffer.finish();
  assert.equal(mesh.visible, true);
  assert.equal(batch.version, version);
  add(0, .25);
  buffer.finish();
  assert.deepEqual(batch.updateRanges, [{start: 3, count: 1}]);
  add(0, .25);
  add(6, .5);
  buffer.finish();
  assert.deepEqual(batch.updateRanges, [{start: 3, count: 7}]);
  assert.equal(batch.array[9], Math.fround(371 / 32 * .5));
});

test('page culling matches per-crown selection and order through turns and a page replacement', () => {
  const camera = new PerspectiveCamera(65, 1.6, .001, 8);
  const vis = pageVisibility(camera), page = new Matrix4().makeScale(.001,.001,.001).setPosition(0,-.1,-.82);
  const records = Float32Array.from({length: 6 * 160}, (_, i) =>
    [195 * Math.sin(i * 37), 100, 208 * Math.cos(i * 13), 14, 4, 1][i % 6]);
  const g = crowns(records, 0), batch = g.attributes.tree.data, sphere = new Sphere();
  const stats = {treePages: 0, treeTests: 0, treeMarkedBytes: 0};
  for (let angle = 0; angle <= 360; angle += 2) {
    camera.rotation.y = angle * Math.PI / 180;
    camera.updateMatrixWorld();
    vis.begin();
    const frustum = vis.page(page), visible = [];
    for (let i = 0; i < records.length; i += 6) {
      sphere.center.set(records[i], records[i + 1] + .65 * records[i + 3], records[i + 2]);
      sphere.radius = Math.max(.38 * records[i + 3], 1.5 * records[i + 4]) + 1;
      if (frustum.intersectsSphere(sphere)) visible.push(...records.subarray(i, i + 6));
    }
    assert.equal(selectTrees(g, records, frustum, stats), visible.length / 6);
    assert.deepEqual(batch.array.slice(0, visible.length), new Float32Array(visible));
    batch.clearUpdateRanges();
  }
  assert.ok(stats.treeTests > 0 && stats.treeTests < stats.treePages * 160);
  const replacement = records.slice();
  for (let i = 2; i < records.length; i += 6) replacement[i] += 2000;
  assert.equal(selectTrees(g, replacement, vis.page(page)), 0);
});

const bake = (name, zoom) => unpackBake(gunzipSync(readFileSync('bench/demo-earth/maps/' + name + '.gz')), zoom);
const grid = () => ({value: Array.from({length: NODES ** 2}, () => new Vector3(1,1,1))});
const photo = (z, x, y) => ({
  z, x, y, texture: {}, origins: {rgb: 'IGN'}, view: {uniforms: {gains: grid(), parentGains: grid()}},
});

test('a borrowed photograph retains the displayed parent tone across dates, scales and late replacements', () => {
  const harmony = createHarmony(), season = createSeason(), tones = photoTones(harmony, season);
  harmony.load(bake('colour', 14));
  season.load(bake('season', SEASON_ZOOM));
  const child = photo(12, ...xy(43.4696, 2.55, 12).map(Math.floor));
  for (const scale of [4, 16]) {
    const parent = photo(12 - Math.log2(scale), Math.floor(child.x / scale), Math.floor(child.y / scale));
    const dst = child.view.uniforms.parentGains.value;
    for (const day of [172, 11, 270, 11, 172]) {
      season.tweaks.day = day;
      tones.update(parent, season.revision);
      tones.borrow(child, parent, scale);
      assert.ok(child.view.parentMatched);
      const src = parent.view.uniforms.gains.value;
      for (let j = 0; j < NODES; j++) for (let i = 0; i < NODES; i++) {
        const x = (child.x % scale + i / 4) * 4 / scale;
        const y = (child.y % scale + j / 4) * 4 / scale;
        const a = Math.min(3, Math.floor(x)), b = Math.min(3, Math.floor(y));
        const k = a + b * NODES;
        const north = src[k].clone().lerp(src[k+1], x-a);
        const south = src[k+NODES].clone().lerp(src[k+NODES+1], x-a);
        assert.ok(dst[j * NODES + i].distanceTo(north.lerp(south, y-b)) < 1e-12);
      }
      const writes = harmony.counters.writes;
      tones.update(parent, season.revision);
      assert.equal(harmony.counters.writes, writes);
    }
    parent.origins.rgb = 'EOX';
    tones.update(parent, season.revision);
    tones.borrow(child, parent, scale);
    assert.equal(child.view.parentMatched, false);
  }
});

test('season nodes invalidate on strength change and return to the same precise colour', () => {
  const s = createSeason(), p = photo(14, ...xy(43.7, 1.2, 14).map(Math.floor));
  const data = bake('season', SEASON_ZOOM);
  s.load(data);
  s.tweaks.day = 11;
  function paint(strength) {
    s.tweaks.strength = strength;
    const out = grid().value;
    s.revision;
    s.apply(out, p);
    return out;
  }
  const winter = paint(1);
  assert.notDeepEqual(winter, paint(.5));
  assert.deepEqual(winter, paint(1));
  data.sets['01'].bytes.fill(0);
  s.load(data);
  assert.deepEqual(paint(1), grid().value);
});
