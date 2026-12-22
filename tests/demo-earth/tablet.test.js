import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {zipSync} from 'three/addons/libs/fflate.module.js';
import {expand} from '../../bench/demo-earth/survey/archive.js';
import {fromBase64} from '../../bench/demo-earth/survey/library.js';
import {indexPack} from '../../bench/demo-earth/survey/format.js';
import {decodeChunk} from '../../bench/demo-earth/survey/decode.js';

test('tablet data and ZIP slices retain the survey directory and worker ranges', async () => {
  const items = Object.fromEntries(
    ['Vermeille', 'Costa-Brava'].map((name) => {
      const file = name + '.earthpack';
      return [file, readFileSync('bench/demo-earth/maps/' + file)];
    }),
  );
  const files = await expand(new Blob([zipSync(items, {level: 0})]));
  assert.equal(files.length, 2);
  for (const [i, data] of Object.values(items).entries()) {
    const inline = fromBase64(data.toString('base64'));
    assert.equal((await expand(inline))[0], inline);
    const raw = await indexPack(inline);
    const zipped = await indexPack(files[i]);
    assert.deepEqual(zipped.m, raw.m);
    assert.deepEqual(await decodeChunk(raw, 1), await decodeChunk(zipped, 1));
  }
});

test('reject damaged, unrelated or compressed archives before mounting', async () => {
  const item = {'A.earthpack': new Uint8Array(64)};
  const stored = zipSync(item, {level: 0});
  for (const bytes of [
    stored.slice(0, -1),
    zipSync({'other.txt': item['A.earthpack']}, {level: 0}),
    zipSync(item, {level: 6}),
  ])
    await assert.rejects(expand(new Blob([bytes])));
  stored[18] ^= 1;
  await assert.rejects(expand(new Blob([stored])));
  const remote = {url: 'https://example.invalid/a.earthpack'};
  assert.equal((await expand(remote))[0], remote);
});
