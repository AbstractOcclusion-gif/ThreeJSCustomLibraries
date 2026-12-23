import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {makeJune, MIDNIGHT} from '../../bench/demo-earth/weather/june.js';
import {direction} from '../../bench/demo-earth/navigation.js';
import {skyAt} from '../../bench/demo-earth/sky.js';

const noon = Date.UTC(2020, 5, 21, 12);
const winter = Date.UTC(2020, 11, 21, 12);
const end = Date.UTC(2020, 5, 22);
const sample = {up: direction(78, 179.9), km: 1};
const fetchBefore = global.fetch;
global.fetch = async url => new Response(readFileSync(url));
const atlas = await makeJune().finally(() => {global.fetch = fetchBefore});
test.after(() => atlas.dispose());

test('June solar forcing is historical even when the visible sun moves to December', () => {
  for (const [lat, lon, summer, december] of [[78,179.9,.198272,-.579798],[-33.86,151.2,-.886131,-.448713]]) {
    const up = direction(lat, lon);
    atlas.update(noon, 0, sample, true, false);
    const before = atlas.explain(up);
    atlas.update(winter, 0, sample, true, false);
    assert.deepEqual(atlas.explain(up), before);
    assert.ok(Math.abs(before.sun - summer) < 1e-5);
    assert.ok(Math.abs(skyAt(winter, up, 1).sun.dot(up) - december) < 1e-5);
  }
});

test('the weather record names its own UTC, separately from the visible sky', () => {
  atlas.update(winter, 0, sample, true, false);
  assert.equal(atlas.clock.sunUtcMs, winter);
  assert.equal(atlas.clock.validUtcMs, noon);
  assert.equal(atlas.clock.runUtcMs, null);
  assert.equal(atlas.clock.kind, 'reanalysis');
  assert.match(atlas.clock.describe(), /2020-12-21.*\n.*2020-06-21/);
});

test('replay reaches the actual next midnight and holds, June baseline loops deliberately', () => {
  atlas.update(end, 0, sample, true, false);
  assert.equal(atlas.atBay.hour, 0);
  atlas.clock.replay(noon, noon);
  atlas.update(end, 0, sample, true, false);
  assert.equal(atlas.atBay.hour, 24);
  assert.equal(atlas.clock.validUtcMs, end);
  assert.deepEqual(atlas.uniforms.weatherTime.value.toArray().slice(0,3), [4,5,1]);
  atlas.update(end+1, 0, sample, true, false);
  assert.match(atlas.clock.describe(), /held/i);
  atlas.clock.loop();
  atlas.update(end, 0, sample, true, false);
  assert.equal(atlas.clock.validUtcMs, MIDNIGHT);
});

import {createHash} from 'node:crypto';
import {DEFAULT_WEATHER_STATES, Weather} from '../../src/weather/index.js';
import {createSkyState} from '../../bench/demo-earth/weather/sky-state.js';
import {ARCHIVE, checkpoint, validateReplay, replayReader, MAX_BYTES} from '../../bench/demo-earth/weather/replay.js';
import {RULES} from '../../bench/demo-earth/weather/regime.js';
import {FOG_TWEAKS} from '../../bench/demo-earth/weather/height-fog.js';
import {rainHistory} from '../../bench/demo-earth/france/finish.js';

const states = [...DEFAULT_WEATHER_STATES, {...DEFAULT_WEATHER_STATES[1],name:'snowy',rain:0,snow:1}];
function session() {
  const local = new Weather({states,seed:17});
  const sky = createSkyState(atlas,states,local);
  const data = checkpoint({
    savedUtcMs: winter, sunUtcMs:winter, validUtcMs:noon, advance:false, daySeconds:720,
    sky:sky.snapshot(), fog:FOG_TWEAKS, rules:RULES, layers:[1,1,1], clouds:true, fastWind:false,
    phase:{clock:12,front:1,axis:[1,0],drift:[0,-1,2,3]},surface:[['14/0/1',.5,2]],formation:'weather',
  });
  return {data,sky};
}
test('the replay revision pins every embedded weather asset',()=>{
  for (const [file,revision] of Object.entries(ARCHIVE)) {
    const bytes=readFileSync(new URL('../../bench/demo-earth/maps/'+file,import.meta.url));
    assert.equal(createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex'), revision);
  }
});
test('a saved zero is valid, missing, expired, malformed and untrusted fields are atomic failures',()=>{
  const {data,sky}=session();
  data.sky.locks.rainLock=true;
  const before=sky.snapshot();
  assert.equal(validateReplay(JSON.parse(JSON.stringify(data)),sky).sky.locks.rainValue,0);
  for(const breakIt of [
    r=>delete r.sky.locks.rainValue,r=>r.sky.locks.rainValue=null,r=>r.units.base='ft',r=>r.seed=2,
    r=>r.source.expiresUtcMs=0,r=>r.source.revision['air.gz']='wrong',r=>r.surface[0][1]=NaN,
    r=>r.version++,r=>r.validUtcMs=end+1,r=>r.sky.planet.weights.clear=1,r=>r.sky.local.time=Infinity,
    r=>r.phase.drift.pop(),r=>r.rules.snow[0]=NaN,r=>r.fog.amount=8,r=>r.extra='path',
  ]) {
    const broken=structuredClone(data);breakIt(broken);
    assert.throws(()=>validateReplay(broken,sky));
    assert.deepEqual(sky.snapshot(),before);
  }
});
test('wetness uses relative age across restore and keys do not bleed into another cell',()=>{
  const a=rainHistory(), b=rainHistory();
  a.step(3); a.sample('14/0/1',1,3); a.step(30);
  b.restore(a.snapshot());
  assert.equal(a.sample('14/0/1',0,1),b.sample('14/0/1',0,1));
  assert.equal(b.sample('14/1/1',0,1),0);
});
test('out-of-order completion, oversized and truncated files cannot displace a valid replay',async()=>{
  const {data,sky}=session();
  let resolve, committed=0, failed=0;
  const reader=replayReader(sky,()=>committed++,()=>failed++);
  const late=reader.open({size:10,text:()=>new Promise(r=>resolve=r)});
  await reader.open(new Blob([JSON.stringify(data)]));
  resolve(JSON.stringify(data)); await late;
  await reader.open(new Blob(['{']));
  await reader.open({size:MAX_BYTES+1});
  assert.deepEqual([committed,failed],[1,2]);
});
test('instant restore, zero lock and smooth return work on both sides of the date line and in Sydney',()=>{
  for(const [lat,lon] of [[78,179.9],[78,-179.9],[-33.86,151.2],[43.47,2.58]]) {
    const {sky,data}=session();
    const s={sky,up:direction(lat,lon),km:1};
    const sun=skyAt(winter,s.up,1).sun;
    const frame=dt=>atlas.update(winter,dt,s,true,false,sun);
    atlas.clock.replay(winter,noon);
    atlas.restoreDrift(data.phase.drift);
    sky.restore(data.sky,true); frame(0);
    const rain=sky.rain, base=sky.base;
    assert.deepEqual(atlas.uniforms.cellPhase.value.toArray(),data.phase.drift);
    sky.choose('rainy'); frame(7); assert.equal(sky.rain,.65);
    const wet=sky.snapshot(); wet.locks.rainLock=true;
    sky.restore(wet,true);frame(0);assert.equal(sky.rain,0);
    sky.choose('snowy');frame(7);assert.equal(sky.weights.snowy,1);
    sky.restore(data.sky,false);frame(3);
    assert.ok(sky.weights.snowy>0 && sky.weights.snowy<1);
    frame(3); assert.equal(sky.rain,rain);assert.equal(sky.base,base);
    assert.equal(sky.amount,null);
  }
});
