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
  const sunset = (x, y = 0) => pixels[4 * (y * width + x) + 2];
  light.update(0);
  assert.ok(sunset(0) > 0 && sunset(0) < 32);
  assert.equal(sunset(1), sunset(width - 1));
  assert.ok(sunset(1) > 0);
  assert.equal(sunset(width / 2), 0);
  assert.equal(sunset(0, 1), sunset(0));
  assert.ok(pixels.every((p, i) => i % 4 === 2 || p === 0));
});

test('All sun directions share one filtered map until coverage changes', () => {
  const data = gunzipSync(readFileSync(new URL('../../bench/demo-flyby/assets/shadows.gz', import.meta.url)));
  const light = createSeaLight({data, width: 112});
  const pixels = light.texture.image.data;
  light.update(434);
  assert.ok(pixels.every((p, i) => i % 4 === 3 || p === 255));
  light.update(-5.41); // 40% cumulus
  const version = light.texture.version;
  light.update(-5.41);
  assert.equal(light.texture.version, version);
  assert.ok(pixels.some((p, i) => i % 4 === 1 && p > pixels[i + 1]));
  light.update(-562);
  assert.ok(pixels.every((p) => p === 0));
});
