import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {Vector3} from 'three';
import {direction, eastAt, northAt, RADIUS} from '../../bench/demo-earth/navigation.js';
import {lookup} from '../../bench/demo-earth/weather/june.js';
import {makeFormations} from '../../bench/demo-earth/weather/formations.js';
import {coverForRain} from '../../bench/demo-earth/weather/regime.js';
import {
  bakeAtlantic, atlanticTime, atlanticCover, FRAMES, SITE, siteDrift,
} from '../../bench/demo-earth/weather/atlantic.js';

const bytes = gunzipSync(readFileSync(new URL('../../bench/demo-earth/maps/june.gz', import.meta.url)));
const stride = 193*193*4;
for (let i=0; i<36*stride; i+=4) bytes[i] = Math.max(bytes[i], 255*coverForRain((bytes[i+3]/75)**2));
const fields = new Uint8Array(FRAMES*stride);
bakeAtlantic(fields,bytes,lookup,makeFormations(193),coverForRain);
const sample = (p, h, k=0, enabled=true) =>
  atlanticCover(fields,atlanticTime(new Vector3(),0,h,enabled),p,k,.123);

test('Atlantic blend has no antipodal image or changes outside the region and window', () => {
  for (const p of [SITE.clone().negate(),direction(43,5),direction(90,0),direction(-42,160)])
    assert.equal(sample(p,10),.123);
  for (const h of [0,8,16,24]) assert.equal(sample(SITE,h),.123);
  assert.equal(sample(SITE,11,0,false),.123);
  assert.ok(Math.abs(sample(SITE,8.0001)-.123) < 1e-6);
  assert.ok(Math.abs(sample(SITE,15.9999)-.123) < 1e-6);
});

test('Mid and sea share a continuous, seekable field as the front arrives', () => {
  for (let k=0; k<3; k++) {
    for (let i=0; i<=24; i++) {
      const hour = 9+i/4;
      assert.ok(Math.abs(sample(SITE,hour-.00001,k)-sample(SITE,hour+.00001,k)) < .0001);
      const left = sample(SITE,hour,k), right = sample(SITE,hour+.25,k);
      if (hour < 15) assert.ok(Math.abs(sample(SITE,hour+.125,k)-(left+right)/2)<1e-9);
    }
  }
  assert.ok(sample(SITE,15,1)-sample(SITE,9,1)>.55);
});

test('Local phase integrates the wind on both sides of noon, including negative seeks', () => {
  const mock = (_,slot) => [[0,0],[1,1],[4,2],[7,3],[13,5]][slot];
  assert.deepEqual(siteDrift(mock,9,0),[0,0]);
  assert.equal(siteDrift(mock,8,1)[0],-3.5*3600);
  assert.equal(siteDrift(mock,15,2)[0],(3*5.5+3*8.5)*3600);
});

test('Quarter-hour bank motion follows the archived wind on each deck', t => {
  // Compare a fixed column with a forecast traced back 900 s along the
  // observed wind on the sphere. The reference does not use chart velocities.
  for (const [k,group,channel,divisor] of [[0,1,0,2],[1,1,2,2],[2,2,0,1.35]]) {
    let stationary=0, traced=0, count=0;
    for (let lat=45;lat<=65;lat+=.5) for (let lon=-37;lon<=-15;lon+=.5) {
      const p=direction(lat,lon);
      const speed = c => (lookup(bytes,p,2,group,channel+c)-128)/divisor;
      const delta = -900/(1000*RADIUS);
      const upstream=p.clone().addScaledVector(eastAt(p),delta*speed(0))
        .addScaledVector(northAt(p),delta*speed(1)).normalize();
      const next = sample(p,9.25,k);
      stationary+=Math.abs(next-sample(p,9,k));
      traced+=Math.abs(next-sample(upstream,9,k));
      count++;
    }
    t.diagnostic('deck '+k+' / '+count+' columns / mean absolute cover error, fixed then traced '+
      [stationary/count,traced/count].map(x=>x.toFixed(5)).join(' / '));
    assert.ok(traced < stationary*.8);
  }
});
