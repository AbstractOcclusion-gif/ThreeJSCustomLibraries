import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {Vector4} from 'three';
import {direction} from '../../bench/demo-earth/navigation.js';
import {skyAt} from '../../bench/demo-earth/sky.js';
import {makeJune} from '../../bench/demo-earth/weather/june.js';
import {DAYS,yearPair,yearShot} from '../../bench/demo-earth/weather/year.js';
import {WEATHER_DAYS} from '../../bench/demo-earth/weather/source-time.js';

const DAY=86400000;
test('One 365-day camera circuit stays in daylight, covers every date and closes at January', () => {
  for (let d=0;d<DAYS;d++) {
    const {lat,lon,utc}=yearShot(d);
    const up=direction(lat,lon);
    assert.ok(up.dot(skyAt(utc,up,13600).sun)>.25);
    assert.equal(Math.floor(utc/DAY),Date.UTC(2025,0,1)/DAY+d);
  }
  assert.deepEqual(yearShot(0),yearShot(DAYS));
  assert.deepEqual(yearShot(-1),yearShot(DAYS-1));
  assert.deepEqual(yearPair(new Vector4(),110,0),yearPair(new Vector4(),110,DAYS));
});

test('Seasonal weights are continuous across each recorded date and the December seam', () => {
  function weights(d) {
    const {x,y,z}=yearPair(new Vector4(),0,d);
    const a=Array(5).fill(0);
    a[x]=1-z;
    a[y]=z;
    return a;
  }
  for(const [index,d] of [10,78,171,260,354].entries()){
    assert.equal(weights(d)[index],1);
  }
  for(let d=0;d<DAYS;d++){
    const a=weights(d-.0001), b=weights(d+.0001);
    assert.ok(a.every((w,i)=>Math.abs(w-b[i])<.00002));
  }
});

test('Film anchors pack once and leave replay, June, Atlantic and other samples intact', async t => {
  t.mock.method(globalThis,'fetch',async url=>new Response(readFileSync(url)));
  const atlas=await makeJune();
  t.after(()=>atlas.dispose());
  const s={up:direction(26,3),km:13600,atlanticEnabled:true};
  const utc=WEATHER_DAYS[0]+12*3600000;
  atlas.clock.replay(utc,utc);
  atlas.update(utc,0,s,true,false);
  const u=atlas.uniforms, tex=u.weatherCube.value, bytes=tex.image.data;
  const prior=bytes.slice(0,-5*193*193*4), version=tex.version;
  for(let d=0;d<DAYS;d++){
    s.year={day:d};
    atlas.update(yearShot(d).utc,1,s,true,false);
    assert.equal(tex.version,version+1);
    assert.deepEqual(atlas.coverage(s.up),s.year.cover);
    assert.deepEqual(u.nearCover.value.toArray().slice(0,3),s.year.cover);
    assert.ok(s.year.cover.every(c=>c>=0 && c<=1));
    assert.equal(atlas.clock.validUtcMs,utc);
    assert.equal(u.atlanticTime.value.z,0);
    assert.ok(u.yearTime.value.x>=tex.image.depth-5 && u.yearTime.value.y<tex.image.depth);
  }
  assert.deepEqual(bytes.subarray(0,prior.length),prior);
  assert.ok(bytes.subarray(prior.length).some(v=>v>128));
  s.year=null;
  atlas.update(utc,0,s,true,false);
  assert.equal(u.yearTime.value.x,0);
  assert.ok(atlas.clock.replaying);
  assert.equal(atlas.clock.validUtcMs,utc);
});

test('Annual handoff changes motion only, keeping one signed wind texture through the crossing', async t => {
  t.mock.method(globalThis,'fetch',async url=>new Response(readFileSync(url)));
  const atlas=await makeJune();
  t.after(()=>atlas.dispose());
  const s={up:direction(-52.26,29.97),year:{day:.25}};
  let texture,bytes,cover;
  for (const km of [204.999,205,205.001,400,205,204.999]) {
    s.km=km;
    atlas.update(yearShot(.25).utc,0,s,true,false);
    texture??=atlas.yearMap;
    bytes??=texture.image.data.slice();
    cover??=s.year.cover.slice();
    assert.equal(atlas.yearMap,texture);
    assert.equal(bytes.length,102400);
    assert.deepEqual(texture.image.data,bytes);
    assert.deepEqual(s.year.cover,cover);
    assert.deepEqual(atlas.uniforms.orbitMotion.value.toArray(),km>205?[21600,-21600,.5]:[0,0,0]);
  }
});

test('The standalone wind map compiles without 3D storm or coast assets', async () => {
  const {build} = await import('esbuild');
  const {warnings, metafile} = await build({
    entryPoints:['scripts/earth/fluid-map.js'], bundle:true, write:false,
    metafile:true, logLevel:'silent', define:{MOISTURE_DATA:'""'},
  });
  assert.deepEqual(warnings.map(w => w.id), []);
  assert.deepEqual(Object.keys(metafile.inputs).filter(path =>
    /(?:demo-earth\/storm\/field|demo-flyby\/coast)\.js$/.test(path)), []);
});
