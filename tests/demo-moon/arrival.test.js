import {test} from 'node:test';
import assert from 'node:assert/strict';
import {MOON, PLACES} from '../../bench/demo-moon/body.js';
import {createFades} from '../../bench/demo-moon/fades.js';
import {DATA_LEVEL, locate, selector} from '../../bench/demo-moon/tiles.js';
import {createFlight} from '../../bench/demo-moon/flight.js';
import {createFootprint} from '../../bench/demo-moon/footprint.js';
import {expandLight, PREVIEW_STEP} from '../../bench/demo-moon/light-preview.js';
import {BOUNCE, SHADE} from '../../bench/demo-moon/relief-math.js';
import {LAYERS} from '../../bench/demo-moon/relief.js';

const tycho = PLACES.find((place) => place.name === 'Tycho');

test('Tycho can be prepared from orbit and a warm return keeps the original travel time', () => {
  let loaded = 0;
  const cold = createFlight(() => 0, (place) => {
    assert.equal(place, tycho);
    return loaded;
  });
  const warm = createFlight(() => 0);
  for (const flight of [cold, warm]) {
    flight.put(PLACES[0]);
    flight.travel(tycho);
    assert.equal(flight.destination, tycho);
  }
  for (let i = 0; i < 150; i++) {
    cold.advance(1 / 30, {});
    warm.advance(1 / 30, {});
  }
  assert.equal(warm.destination, undefined);
  assert.equal(cold.travelling, true);
  assert.ok(cold.clearance > tycho.km);
  loaded = 1;
  for (let i = 0; i < 150 && cold.travelling; i++) cold.advance(1 / 30, {});
  assert.equal(cold.travelling, false);
  assert.deepEqual(cold.up, warm.up);
  assert.equal(cold.clearance, warm.clearance);
});

test('a cold descent can be cancelled, retargeted or completed after a failed read', () => {
  const flight = createFlight(() => 0, () => 0);
  flight.put(PLACES[0]);
  flight.travel(tycho);
  flight.advance(1 / 30, {});
  flight.stop();
  assert.equal(flight.destination, undefined);
  flight.travel(tycho);
  const target = flight.ahead(tycho);
  flight.travel(target);
  assert.equal(flight.destination, target);
  for (let i = 0; i < 30 * 22 && flight.travelling; i++) flight.advance(1 / 30, {});
  assert.equal(flight.travelling, false);
  assert.deepEqual(flight.up, target.up);
});

test('preset approaches fit the GPU cache including parents and the six permanent faces', () => {
  const tiles = selector(), footprint = createFootprint(tiles.tileAt), flight = createFlight(() => 0);
  for (const site of PLACES)
    for (const place of [site, flight.ahead(site)]) {
      const eye = place.up.clone().setLength(MOON.radius + MOON.highest + place.km);
      const support = footprint(eye, place.km, tiles.horizonAt(eye)), keys = new Set();
      for (let t of support) for (; t.z; t = t.parent) keys.add(t.key);
      assert.ok(keys.size + tiles.faces.length <= LAYERS, site.name);
      if (site === tycho) assert.ok(support.length > 0);
    }
});

test('preview light preserves the sampled grid and interpolates each channel through the far edge', () => {
  for (const [side, channels, stride] of [[SHADE, 1, PREVIEW_STEP.horizon], [BOUNCE.side, 4, PREVIEW_STEP.bounce]]) {
    assert.equal((side - 1) % stride, 0);
    const data = new Uint8Array(side * side * channels);
    const value = (x, y, c) => 3 + c + (x + 2 * y) / stride;
    for (let y = 0; y < side; y += stride)
      for (let x = 0; x < side; x += stride)
        for (let c = 0; c < channels; c++) data[(y * side + x) * channels + c] = value(x, y, c);
    assert.equal(expandLight(data, side, channels, stride), data);
    for (let y = 0; y < side; y++)
      for (let x = 0; x < side; x++)
        for (let c = 0; c < channels; c++) {
          const error = Math.abs(data[(y * side + x) * channels + c] - value(x, y, c));
          assert.ok(error <= (x % stride || y % stride ? 1 : 0));
        }
    const copy = data.slice();
    assert.deepEqual(expandLight(data, side, channels, 1), copy);
  }
});

test('cold Tycho summit and rim finish their nested fades before the last second of descent ends', () => {
  const tiles = selector(), fades = createFades(), ready = new Set();
  const eye = tycho.up.clone().setLength(MOON.radius + MOON.highest + tycho.km);
  const support = createFootprint(tiles.tileAt)(eye, tycho.km, tiles.horizonAt(eye));
  fades.update(support, 0, ready);
  for (const tile of support) for (let t = tile; t; t = t.parent) ready.add(t.key);
  for (let i = 1; i <= 20; i++) {
    fades.advance(i * 50, true);
    fades.update(support, i * 50, ready);
  }
  const north = tycho.up.clone().set(0, 0, 1).addScaledVector(tycho.up, -tycho.up.z).normalize();
  const cell = (t) => Math.min(2 ** DATA_LEVEL - 1, Math.floor((t + 1) * 2 ** (DATA_LEVEL - 1)));
  for (const km of [0, 45, 90, 120]) {
    const p = tycho.up.clone().addScaledVector(north, Math.tan(km / MOON.radius));
    const [f, u, v] = locate(p);
    const active = fades.active(tiles.tileAt(f, DATA_LEVEL, cell(u), cell(v)).key);
    assert.equal(active.z, DATA_LEVEL);
    assert.ok(active.corners.every((c) => c.share === 1));
  }
});
