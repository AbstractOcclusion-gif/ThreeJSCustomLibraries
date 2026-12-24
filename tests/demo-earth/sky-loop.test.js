import test from 'node:test';
import assert from 'node:assert/strict';
import {gunzipSync} from 'node:zlib';
import {readFileSync} from 'node:fs';
import {direction} from '../../bench/demo-earth/navigation.js';
import {bracket, tracedCover} from '../../bench/demo-earth/weather/june.js';

test('June loop uses the opening midnight at both ends, replay retains the measured endpoint', () => {
  assert.deepEqual(bracket(21,true),[4,0,.5]);
  assert.deepEqual(bracket(24),[4,5,1]);
  assert.deepEqual(bracket(18,true),bracket(18));
  const data = gunzipSync(readFileSync(new URL('../../bench/demo-earth/maps/june.gz', import.meta.url)));
  let old=0, closing=0, points=0;
  const second=1/3600;
  for (let lat=-75;lat<=75;lat+=5) for(let lon=-180;lon<180;lon+=5) {
    for(let k=0;k<3;k++){
      const p=direction(lat,lon);
      const cover = (hour,loop) => tracedCover(data,p,bracket(hour,loop),[22,-7],k);
      old+=Math.abs(cover(24-second,false)-cover(0,true));
      closing+=Math.abs(cover(24-second,true)-cover(0,true));
      points++;
    }
  }
  console.log('Mean cover change in the last second across',points,'samples',old/points,'to',closing/points);
  assert.ok(old/points>.05 && closing/points<.001);
});
