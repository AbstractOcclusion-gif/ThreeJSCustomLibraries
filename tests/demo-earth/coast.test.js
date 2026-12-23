import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import Pbf from 'pbf';
import {VectorTile} from '@mapbox/vector-tile';
import {carveShelf} from '../../bench/demo-earth/coast/relief.js';
import {rasterWays, waySize, wayBorder, wayAtlasSize} from '../../bench/demo-earth/france/ways.js';
import {updateWays} from '../../bench/demo-earth/france/way-texture.js';
import {tile} from '../../bench/demo-earth/france/grid.js';
import {decodeCoast} from '../../bench/demo-flyby/coast.js';
const unpack = (path) => new Uint8Array(gunzipSync(readFileSync('bench/demo-' + path + '.gz')));
test('E36 colour cue respects the existing dry mask and preserves the offshore boundary', () => {
  const sea = unpack('flyby/assets/surf'),
    depth = unpack('earth/maps/shallows');
  const raw = decodeCoast(unpack('flyby/assets/collioure').buffer).heightAt;
  const after = carveShelf(raw, depth);
  let usable = 0,
    altered = 0;
  for (let i = 0; i < depth.length; i += 4) {
    if (sea[i + depth.length] <= 32) assert.equal(depth[i] | depth[i + 1] | depth[i + 2] | depth[i + 3], 0);
    if (depth[i + 3] > 64) usable++;
    if (i % 52) continue;
    const x = ((((i / 4) % 1024) + 0.5) * 8000) / 1024 - 4000,
      z = (((i >> 12) + 0.5) * 8000) / 1024 - 3000;
    const a = raw(x, z),
      b = after(x, z);
    assert.ok(Number.isFinite(b));
    if (a >= -0.4) assert.equal(a, b);
    else assert.ok(b < 0);
    if (a + 1 < b) altered++;
  }
  assert.ok(usable > 40000 && altered > 2000);
  assert.equal(after(4100, 0), raw(4100, 0));
  assert.throws(() => carveShelf(raw, new Uint8Array(4)));
});
test('St-Pons IGN tile contains real road and stream paint', () => {
  const t = tile(15, 16635, 11979);
  const bytes = readFileSync('tests/demo-earth/fixtures/st-pons.pbf');
  const data = rasterWays(new VectorTile(new Pbf(bytes)).layers, t.span);
  assert.equal(data.length, waySize ** 2);
  assert.ok(data.filter((v, k) => !(k % 4) && v < 170).length > 2000);
  assert.ok(data.some((v, k) => k % 4 === 1 && v < 170));
});
function row(properties) {
  return {
    length: 1,
    feature() {
      return {
        properties,
        type: 2,
        extent: 4096,
        loadGeometry: () => [
          [
            {x: -90, y: 1024},
            {x: 4210, y: 1024},
          ],
        ],
      };
    },
  };
}
test('World lines are clipped, tunnels, decks, indoor and non-ground IGN features do not paint', () => {
  for (const p of [{class: 'path', indoor: 1}, {class: 'motorway', brunnel: 'bridge'}, {class: 'trunk', brunnel: 'tunnel'}])
    assert.equal(rasterWays({transportation: row(p)}, 1800, true), null);
  for (const flag of ['-1', '1'])
    assert.equal(rasterWays({troncon_de_route: row({position_par_rapport_au_sol: flag})}, 900), null);
  const data = rasterWays({transportation: row({class: 'primary'})}, 1800, true);
  for (const x of [0, 511]) assert.ok(data[4 * (128 * 512 + x)] < 170);
  assert.equal(data[4 * 384 * 512], 255);
  const river = rasterWays({waterway: row({class: 'river'})}, 1800, true);
  assert.ok(river[4 * 128 * 512 + 1] < 170);
});
test('Fine roads share their parent atlas, update on arrival and release on eviction', () => {
  const parent = {x: 7, y: 8, view: {}};
  const pages = new Map([['15/15/16', {map: {ways: new Uint8Array(waySize ** 2).fill(72)}}]]);
  assert.ok(!updateWays(pages, parent, false));
  assert.ok(updateWays(pages, parent, true));
  const tex = parent.view.ways;
  const v = tex.version;
  assert.equal(tex.image.data[0], 255);
  const first = 4 * (wayBorder * wayAtlasSize + wayBorder);
  assert.equal(tex.image.data[first], 255);
  assert.equal(tex.image.data[first + 4 * 256], 72);
  assert.ok(!updateWays(pages, parent, true));
  assert.equal(tex.version, v);
  let disposed = false;
  tex.addEventListener('dispose', () => (disposed = true));
  pages.clear();
  updateWays(pages, parent, false);
  assert.ok(disposed && !parent.view.ways);
});

test('TerraSketch path and track classes survive half-texel offsets in both sources', () => {
  for (const osm of [true, false]) {
    const n = osm ? 512 : 256;
    for (const [nature, kind, blue] of [['Sentier', 'path', 0], ['Chemin', 'track', 52],
      ['Route empierrée', 'track', 52], ['Piste cyclable', 'cycleway', 0]]) {
      const field = osm ? 'transportation' : 'troncon_de_route';
      const properties = osm ? {class: kind} : {nature};
      const data = rasterWays({[field]: row(properties)}, n * 3.5, osm);
      for (const y of [n / 4 - 1, n / 4]) {
        const k = 4 * (y * n + n / 2);
        assert.ok(data[k] < 170);
        assert.deepEqual([...data.slice(k + 1, k + 4)], [255, blue, 128]);
      }
    }
  }
  assert.equal(rasterWays({troncon_de_route: row({nature: 'Chemin', fictif: true})}, 900), null);
  assert.equal(rasterWays({transportation: row({class: 'rail', surface: 'unpaved'})}, 1800, true), null);
});
