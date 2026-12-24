import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {DEFAULT_WEATHER_STATES, Weather} from '../../src/weather/index.js';
import {skyAt} from '../../bench/demo-earth/sky.js';
import {direction, HOME, nav} from '../../bench/demo-earth/navigation.js';
import {orbitFrame, phaseName, seasonDay} from '../../bench/demo-earth/almanac.js';
import {makeJune} from '../../bench/demo-earth/weather/june.js';
import {sourceTime, MIDNIGHT, WEATHER_DAYS, closestDay} from '../../bench/demo-earth/weather/source-time.js';
import {checkpoint, validateReplay} from '../../bench/demo-earth/weather/replay.js';
import {createSkyState} from '../../bench/demo-earth/weather/sky-state.js';
import {FOG_TWEAKS} from '../../bench/demo-earth/weather/height-fog.js';
import {RULES} from '../../bench/demo-earth/weather/regime.js';
import {mixtures} from '../../bench/demo-earth/weather/mixtures.js';

const HOUR = 3600000, DAY = 24 * HOUR;
const [jan, mar, sep, dec] = WEATHER_DAYS;

test('USNO phases and solstice geometry share one Earth-fixed frame', () => {
  for (const [date, name, fraction] of [
    ['2024-01-11T11:57Z','New Moon',0], ['2024-01-18T03:52Z','First quarter',.5],
    ['2024-09-18T02:34Z','Full Moon',1], ['2024-09-24T18:50Z','Last quarter',.5],
  ]) {
    const sky = skyAt(Date.parse(date), HOME, 1);
    assert.equal(phaseName(sky.phase), name);
    assert.ok(Math.abs(sky.illuminated - fraction) < .01);
  }
  for (const [day, z] of [[mar,0],[MIDNIGHT,.398],[dec,-.398]]) {
    const state = nav(), sky = skyAt(day + 12*HOUR, HOME, 0);
    orbitFrame(state, sky);
    assert.ok(Math.abs(sky.sun.z-z) < .004);
    assert.ok(Math.abs(state.north.z - Math.cos(23.44*Math.PI/180)) < .0001);
    assert.ok(Math.abs(state.up.dot(state.north)) < 1e-12);
    assert.ok(Math.abs(state.up.dot(sky.sun)-.5) < 1e-12);
  }
});

test('seasonal analogues handle the year boundary, leap day and replay end', () => {
  assert.equal(closestDay(Date.UTC(2026,11,24)),dec);
  assert.equal(closestDay(Date.UTC(2026,0,1)),jan);
  assert.equal(seasonDay(Date.UTC(2024,1,29)),59.5);
  assert.equal(seasonDay(MIDNIGHT),172);
  const c = sourceTime();
  c.follow();
  c.sample(Date.UTC(2026,11,24,16));
  assert.equal(c.validUtcMs, dec+16*HOUR);
  assert.match(c.describe(), /analogue/);
  c.replay(jan, mar + 18*HOUR);
  assert.equal(c.sample(jan + 8*HOUR),24);
  assert.equal(c.validUtcMs,mar + DAY);
  assert.equal(c.held,true);
  c.loop();
  assert.equal(c.day,MIDNIGHT);
});

test('all four 2024 days read ERA5 fields and restore the June texture byte for byte', async t => {
  t.mock.method(globalThis,'fetch',async url => new Response(readFileSync(url)));
  const atlas = await makeJune();
  t.after(() => atlas.dispose());
  const image = atlas.uniforms.weatherCube.value.image;
  const digest = () => createHash('sha256').update(image.data).digest('hex');
  const june = digest();
  const valley = {up:direction(43.4696,2.58165),km:.459};
  // Original noon 2 m temperatures at 0 N and 45 N on the Greenwich
  // meridian, plus u at 850 hPa at the equator. Allow for quantization
  // and bilinear interpolation across the even-sized wind cube.
  const source = [[27.458,2.971,-2.958],[29.617,20.099,-4.285],[24.836,22.681,3.049],[26.507,12.220,-.052]];
  atlas.clock.follow();
  for (const [i, day] of WEATHER_DAYS.entries()) {
    atlas.update(day + 12*HOUR,0,valley,true,false);
    assert.equal(atlas.clock.validUtcMs, day + 12*HOUR);
    assert.equal(atlas.uniforms.weatherCube.value.image,image);
    const [south,north,wind] = source[i];
    assert.ok(Math.abs(atlas.explain(direction(0,0)).temperature-south)<.26);
    assert.ok(Math.abs(atlas.explain(direction(45,0)).temperature-north)<.26);
    assert.ok(Math.abs(atlas.vector(direction(0,0),1)[0]-wind)<.55);
    for (const [lat,lon] of [[-33.86,151.2],[-3.1,-60.02],[-78,179.9],[89,10]]) {
      const up = direction(lat,lon);
      const c = atlas.explain(up);
      assert.ok([c.temperature,c.spread,c.snowWater,c.above,atlas.pressure(up),
        ...atlas.vector(up,0),...atlas.regime(up),...atlas.coverage(up)].every(Number.isFinite));
    }
    const west = direction(-48,-180), east = direction(-48,180);
    assert.ok(Math.abs(atlas.explain(west).temperature - atlas.explain(east).temperature)<1e-8);
    assert.equal(atlas.uniforms.datedWeather.value,true);
    assert.deepEqual(atlas.uniforms.weatherTime.value.toArray().slice(0,3),[2,3,1]);
    if (day === jan) {
      assert.ok(atlas.explain(direction(70,25)).snowWater>80);
      const tint = atlas.uniforms.seasonalSurface.value;
      assert.ok(tint.y > tint.z && tint.z < .92);
    }
    if (day === sep) assert.equal(atlas.explain(valley.up).snowWater,0);
  }
  atlas.update(MIDNIGHT + 9*HOUR,0,valley,true,false);
  assert.equal(atlas.uniforms.datedWeather.value,false);
  assert.equal(digest(),june);
});

test('extra weather mixes survive replay and the saved record pins all dated assets', () => {
  const states = [...DEFAULT_WEATHER_STATES,{...DEFAULT_WEATHER_STATES[1],name:'snowy',rain:0,snow:1}];
  const atlas = {uniforms:{meteo:{value:false},cloudLift:{value:0}},explain:()=>({
    low:.25, surface:[0,1], aloft:[1,0], ground:0, above:500, rain:0, sea:false,
  })};
  const sky = createSkyState(atlas,states,new Weather({states,seed:17}));
  for (const [name,mix] of Object.entries(mixtures)) {
    sky.choose(name);
    sky.update({up:HOME,km:1},7,HOME);
    assert.ok(Math.abs(sky.amount-mix.cover)<1e-6);
    assert.equal(sky.formation,mix.formation);
    assert.equal(sky.weights.snowy,mix.weights.snowy??0);
    const data = checkpoint({
      savedUtcMs:jan,sunUtcMs:jan,validUtcMs:jan,advance:false,daySeconds:720,
      sky:sky.snapshot(),fog:FOG_TWEAKS,rules:RULES,layers:[1,1,1],clouds:true,fastWind:false,
      phase:{clock:1,front:1,shore:0,wind:[0,0],fog:[0,0],axis:[1,0],drift:[0,0,0,0]},
      surface:[],formation:'weather',
    });
    validateReplay(data,sky);
    assert.equal(data.version,2);
    sky.choose('clear');
    sky.restore(data.sky,true);
    sky.update({up:HOME,km:1},0,HOME);
    assert.equal(sky.source,name);
    assert.ok(Math.abs(sky.rain-mix.wet)<1e-6);
    if (name === 'drizzle') for (const [file,revision] of Object.entries(data.source.revision)) {
      const bytes = readFileSync('bench/demo-earth/maps/'+file);
      assert.equal(createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex'),revision);
    }
    data.validUtcMs = MIDNIGHT;
    assert.throws(()=>validateReplay(data,sky));
  }
});
