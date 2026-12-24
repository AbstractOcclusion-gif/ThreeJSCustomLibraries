// Run from the repository root after bake_calendar.py or editing regime.js.
// Use exactly the live weather classifier, including the legacy June day.
import {readFileSync, writeFileSync} from 'node:fs';
import {gzipSync} from 'node:zlib';
import {makeJune, MIDNIGHT} from '../../bench/demo-earth/weather/june.js';
import {WEATHER_DAYS} from '../../bench/demo-earth/weather/source-time.js';
import {HOME} from '../../bench/demo-earth/navigation.js';

const maps = new URL('../../bench/demo-earth/maps/', import.meta.url);
const atlas = await (async () => {
  const request = globalThis.fetch;
  try {
    globalThis.fetch = async url => new Response(readFileSync(url));
    return await makeJune({prepare: true});
  } finally { globalThis.fetch = request; }
})();
const rows = [];
atlas.clock.follow();
for (const day of [MIDNIGHT, ...WEATHER_DAYS]) {
  atlas.update(day, 0, {up: HOME, km: 1}, true, false);
  const {data, width} = atlas.uniforms.weatherCube.value.image;
  const n = (width-1)/2;
  for (let layer = 36; layer < 72; layer++) for (let row = n; row < 2*n; row++) {
    const start = ((layer*width+row)*width+n)*4;
    rows.push(data.slice(start, start+4*n));
  }
}
writeFileSync(new URL('calendar-clouds.gz', maps), gzipSync(Buffer.concat(rows), {level: 9}));
atlas.dispose();
