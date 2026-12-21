import {test} from 'node:test';
import assert from 'node:assert/strict';
import {gunzipSync} from 'node:zlib';
import {readFileSync} from 'node:fs';
import {createSeaLight} from '../../bench/demo-flyby/sea-light.js';

test('Sunset gaps transmit partial light across the wrap seam without brightening the skylight', () => {
  const width = 32;
  const data = new Uint8Array(width * width * 4).fill(255);
  // A one-cell-wide shaft runs along the edge of the repeating tile.
  for (let y = 0; y < width; y++) data[y * width * 4 + 2] = 0;
  const light = createSeaLight({data, width});
  const pixels = light.texture.image.data;
  light.update(0, 0);
  assert.ok(pixels.every((p) => p === 0));
  light.update(0, 1);
  assert.ok(pixels[1] > 0 && pixels[1] < 32);
  assert.equal(pixels[3], pixels[2 * width - 1]);
  assert.ok(pixels[3] > 0);
  assert.equal(pixels[width + 1], 0);
  assert.equal(pixels[2 * width + 1], pixels[1]);
  assert.ok(pixels.every((p, i) => i % 2 || p === 0));
});

test('Flyby cloud cache follows coverage and sun changes, reusing the map in steady flight', () => {
  const data = gunzipSync(readFileSync(new URL('../../bench/demo-flyby/assets/shadows.gz', import.meta.url)));
  const light = createSeaLight({data, width: 112});
  const pixels = light.texture.image.data;
  light.update(434, 1);
  assert.ok(pixels.every((p) => p === 255));
  light.update(-5.41, 1); // 40% cumulus
  const dusk = pixels.slice();
  const version = light.texture.version;
  light.update(-5.41, 1);
  assert.equal(light.texture.version, version);
  light.update(-5.41, 0);
  assert.ok(pixels.every((p, i) => i % 2 || p === dusk[i]));
  assert.ok(pixels.some((p, i) => i % 2 && p > dusk[i]));
  light.update(-562, 0);
  assert.ok(pixels.every((p) => p === 0));
});
