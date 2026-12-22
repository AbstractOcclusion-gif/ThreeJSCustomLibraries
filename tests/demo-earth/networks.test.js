import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {decodeCoast} from '../../bench/demo-flyby/coast.js';
import {DeckLookup} from '../../bench/demo-earth/networks/decks.js';
import {conductorSpans} from '../../bench/demo-earth/networks/conductors.js';
import {cities, localRelief} from '../../bench/demo-earth/terrain/cities.js';

function get(name) {
  const bytes = gunzipSync(readFileSync(new URL('../../bench/demo-' + name + '.gz', import.meta.url)));
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
}
const pack = JSON.parse(new TextDecoder().decode(get('earth/maps/structures')));
const coast = () => get('flyby/assets/collioure');
const world = decodeCoast(coast(), get('earth/maps/cuts'));
test('D914 viaduct has an elevated deck and accessible ground beneath it', () => {
  const deck = pack.bridges.find((d) => d.name === 'D914' && Math.abs(d.points.at(-1)[0] - d.points[0][0]) > 200);
  const [x, y, z] = deck.points[Math.floor(deck.points.length / 2)];
  const lookup = new DeckLookup(pack);
  assert.ok(y - world.heightAt(x, z) > 20);
  assert.ok(Math.abs(lookup.surfaceAt(x, z) - y) < 0.01);
  assert.equal(lookup.surfaceAt(0, 0), null);
});
test('Collioure overhead conductors clear the locally carved DEM', () => {
  const spans = conductorSpans(pack.lines[0], world.heightAt);
  assert.equal(spans.length, 28);
  for (const span of spans) for (const [x, y, z] of span.points) assert.ok(y > world.heightAt(x, z));
});
test('La Massane, Ravaner and a sampled road survive field projection', () => {
  const mask = new Uint8Array(get('earth/maps/networks'));
  const pixel = (x, z) => 4 * (Math.floor((x + 4000) * 0.256) + 2048 * Math.floor((z + 3000) * 0.256));
  assert.ok(mask[pixel(-3239, -1954) + 1] < 170);
  assert.ok(mask[pixel(-1474, -258) + 1] < 180);
  assert.ok(mask[pixel(-3133, -1786)] < 180);
});
test('Carving preserves offshore terrain', () => {
  const base = decodeCoast(coast());
  let sea = 0,
    altered = 0;
  for (let i = 0; i < 1024; i += 5)
    for (let j = 0; j < 1024; j += 5) {
      const x = ((i + 0.5) * 8000) / 1024 - 4000,
        z = ((j + 0.5) * 8000) / 1024 - 3000;
      const before = base.heightAt(x, z),
        after = world.heightAt(x, z);
      if (before < 0) {
        assert.equal(before, after);
        sea++;
      }
      if (before !== after) altered++;
    }
  assert.ok(sea > 500 && altered > 10);
});
test('International height samples use the selected site and blend back to global relief', () => {
  const height = localRelief(get('earth/maps/cities'));
  const sf = cities.find((c) => c.key === 'sfo');
  assert.equal(height(sf.up, 88), 0);
  for (const city of cities) {
    assert.ok(height(city.up, -1) >= 0);
    assert.equal(height(city.up.clone().addScaledVector(city.east, 0.001).normalize(), 99), 99);
  }
});
