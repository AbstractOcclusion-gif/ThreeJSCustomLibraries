import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {BufferGeometry, Vector2, Vector3, Vector4} from 'three';
import {direction, nav} from '../../bench/demo-earth/navigation.js';
import {nightClimb, ridgeFlight} from '../../bench/demo-earth/flight/dawn.js';
import {shelter, bankClimate, basinField} from '../../bench/demo-earth/weather/basin.js';
import {townField} from '../../bench/demo-earth/weather/city-glow.js';
import {houseStyle, roofSample, paintBatch, PHOTO_SIDE} from '../../bench/demo-earth/france/house-paint.js';
import {features} from '../../bench/demo-earth/france/vectors.js';
import {tile, heights, SIDE} from '../../bench/demo-earth/france/grid.js';
import {rainReach, stormPulse} from '../../bench/demo-earth/aviation/weather.js';

function localFrame(){
  return {centre:new Vector2(),east:new Vector3(0,1,0),south:new Vector3(0,0,-1)};
}
test('Sheltered, damp terrain retains more mist at sunrise than a sunny or windy slope',()=>{
  assert.ok(shelter(120,169,170,176,180)>shelter(120,68,70,100,100));
  const moist=bankClimate(.5,0,1,.05);
  for(const sample of [[6,1,1,.05],[.5,0,13,.05],[.5,0,1,.6],[null,.25,1,.05]])
    assert.ok(bankClimate(...sample)<moist);
});
test('Mist grid publishes complete sweeps only and invalidates on teleport',()=>{
  let calls=0;
  const frame=localFrame(),grid=basinField(()=>{calls++;return 301.25},frame);
  const u=grid.uniforms;
  const update=(jump=false)=>grid.update({up:direction(0,0),km:.4},jump,.04,true,
    new Vector3(1,.1,0),.9,new Vector4(.01,280,50,.6),false,0);
  for(let i=0;i<19;i++)update();
  assert.equal(u.zoneSteps.value,0);
  update();
  assert.equal(calls,1600);
  assert.equal(u.mistGrid.value.z,301.25);
  assert.equal(u.zoneSteps.value,9);
  const [,high,,low]=u.zoneMap.value.image.data;
  assert.equal((high*256+low)/8,301.25);
  update(true);
  assert.equal(u.volumeMist.value,0);
  grid.dispose();
});
test('Roof sampling excludes vegetation, water, shadows and clipped borders',()=>{
  const pixels=new Uint8Array(PHOTO_SIDE**2*4);
  function sample(rgb,x=.5){
    for(let i=0;i<pixels.length;i+=4)pixels.set([...rgb,255],i);
    return roofSample(pixels,x,.5,[-10,-10,10,-10,10,10,-10,10],0,8,0,0,1);
  }
  assert.deepEqual(sample([177,93,76]).rgb,[177,93,76]);
  for(const rgb of [[108,159,83],[92,119,150],[45,35,31],[245,245,245]])assert.equal(sample(rgb),null);
  assert.equal(sample([177,93,76],.01),null);
  assert.deepEqual(houseStyle('id123',43),houseStyle('id123',43));
});
test('Real IGN batch keeps original geometry and supplies a pigment for every vertex',()=>{
  const bytes=readFileSync('tests/demo-earth/fixtures/st-pons.pbf');
  const dem=heights(new Float32Array(SIDE*SIDE).fill(300).buffer);
  const page=tile(15,16635,11979);
  const map=features(Uint8Array.from(bytes).buffer,page,dem);
  const before=map.town.slice(),geo=new BufferGeometry();
  paintBatch(map,geo);
  const attr=geo.getAttribute('pigment');
  assert.equal(attr.count,map.town.length/9);
  assert.ok(map.count>100 && attr.normalized);
  assert.ok(attr.array.every((n,i)=>i%4===3 || n>0));
  assert.deepEqual(map.town,before);
  geo.dispose();
});
test('Town cache follows geographic lamp positions and clears on departure',()=>{
  const frame=localFrame(),field=townField(),s={up:direction(0,0)};
  const page={lat:0,lon:0,span:800,map:{lights:new Float32Array(100).fill(.5)}};
  s.plane={stream:{pages:new Map([['a',page]])}};
  assert.ok(field.update(s,frame,.1));
  assert.ok(field.texture.image.data[16*32+16]>0);
  s.plane=null;
  assert.equal(field.update(s,frame,.1),false);
  field.dispose();
});
test('Both midnight climbs keep the same camera profile, and the valley route releases above 2 km',()=>{
  const a=nav(),b=nav();
  for(const t of [0,5,21,45,60]){
    nightClimb(43.604,1.444)(a,t);
    nightClimb(44.25,3.8)(b,t);
    assert.equal(a.km,b.km);
    assert.equal(a.tilt,b.tilt);
  }
  assert.ok(a.km>15 && !a.dawnCamera);
  ridgeFlight(a,60);
  assert.ok(a.km>2 && !a.dawnCamera);
});
test('Rain stops above the deck. Storm pulses require an active flight and enabled flashes',()=>{
  assert.equal(rainReach(.4,900),1);
  assert.equal(rainReach(4,900),0);
  const flight={stream:{},started:true,time:7.51,eye:{y:250}};
  assert.ok(stormPulse(flight,{storm:1},true)>.9);
  assert.equal(stormPulse(flight,{storm:1},false),0);
  assert.equal(stormPulse(flight,{storm:0},true),0);
  flight.eye.y=6700;
  assert.equal(stormPulse(flight,{storm:1},true),0);
});
