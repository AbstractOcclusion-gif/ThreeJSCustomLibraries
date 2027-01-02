import test from 'node:test';
import assert from 'node:assert/strict';
import {catalogue,generate} from '../botany/catalogue.js';
import {lifecycle} from '../botany/lifecycle.js';
import {cards,cardRecipe} from './shelf.js';
import {families,decode,encode,defaultLook} from './library.js';
import {fromSource,generateTemplate} from './baker/index.js';
import {prototypeKey} from './catalogue.js';

const {plants,baker}=families;
const newPlant=()=>cardRecipe(cards.find(c=>c.id==='plants/dandelion'));
const save=s=>encode('plants',s,defaultLook);
const position=g=>g.attributes.position.array.slice(0,3*g.drawRange.count);

test('the life clock uses host time, pauses, stops and restarts independently of the species',()=>{
  const s=newPlant();
  assert.equal(s.view,'life');
  const clock=lifecycle({seconds:10,stages:[[0,'First'],[50,'Last']]},s);
  assert.equal(clock.playing,false);
  clock.toggle();clock.advance(2);
  assert.equal(s.age,20);assert.equal(clock.stage,'First');
  s.speed=2;clock.advance(2);clock.pause();clock.advance(1);
  assert.equal(s.age,60);assert.equal(clock.stage,'Last');
  s.age=10;clock.toggle();clock.advance(5);
  assert.equal(s.age,100);assert.equal(clock.playing,false);
  clock.toggle();assert.equal(s.age,0);assert.equal(clock.playing,true);
});

test('legacy recipes, age and speed validation, and still export keys',()=>{
  const legacy=decode(save({...plants.defaults,view:'clock'})).recipe;
  assert.equal(legacy.age,undefined);
  const s=newPlant();
  for(const change of [{age:NaN},{age:101},{age:-1},{age:null},{follow:'yes'},{speed:0},{speed:'1'},{kind:'daisy'},{quality:'old'}]){
    assert.throws(()=>decode(save({...s,...change})));
  }
  const still=fromSource('plants',s);
  assert.equal(still.age,0);assert.equal(still.wind,false);
  assert.notEqual(prototypeKey(still),prototypeKey({...still,age:1}));
  assert.notEqual(prototypeKey(still),prototypeKey(fromSource('plants',legacy)));
  for(const change of [{age:-1},{age:101},{kind:'fern'},{clock:true},{kind:'box',source:'hedges'}]){
    assert.equal(baker.validate({...still,...change}),false);
    assert.throws(()=>prototypeKey({...still,...change}));
  }
});

for(const quality of ['field','macro'])test(quality+' keeps one mesh from seed to death and scrubs deterministically',()=>{
  const s={...newPlant(),quality},plant=plants.create(s),g=plant.root.geometry;
  const attr=g.attributes.position;
  const seek=age=>{
    s.age=age;
    const stats=plant.update({pbr:true});
    assert.equal(stats.draws,1);
    assert.ok(stats.triangles>0&&stats.triangles<=10500);
    assert.equal(g.drawRange.count,stats.triangles*3);
    assert.equal(plant.root.geometry,g);assert.equal(g.attributes.position,attr);
    assert.ok(plant.frame().radius>0);
    for(const a of Object.values(g.attributes))assert.ok(a.array.subarray(0,g.drawRange.count*3).every(Number.isFinite));
    return stats;
  };
  const phases=new Set();
  for(const [age,name] of catalogue.dandelion.life.stages){
    const stats=seek(age);
    phases.add(stats.life.stage);assert.equal(stats.life.stage,name);
  }
  assert.equal(phases.size,catalogue.dandelion.life.stages.length);
  seek(82);const flight=position(g);
  seek(100);assert.equal(plant.life.stage,'Dead');
  seek(82);assert.deepEqual(position(g),flight);
  const version=attr.version;
  assert.equal(seek(82).shadow,false);assert.equal(attr.version,version);
  seek(58);const bloom=position(g);
  assert.equal(bloom.length,generate('dandelion',41,quality).position.length);
  seek(60);assert.deepEqual(position(g),bloom);
  assert.equal(seek(77).triangles,quality==='macro'?10378:1206);
  plant.action('play');plant.animate(.05);assert.ok(s.age>77);
  const restored=plants.create(decode(save(s)).recipe);
  assert.equal(restored.active,false);restored.dispose();
  let disposed=0;
  for(const resource of [g,plant.root.material])resource.addEventListener('dispose',()=>disposed++);
  plant.dispose();assert.equal(disposed,2);assert.equal(plant.active,false);
});

test('the Baker takes the exact visible pose, even with airborne seed filaments',()=>{
  const s={...newPlant(),age:82.25,seed:47},plant=plants.create(s);
  const settings=fromSource('plants',s);
  const still=generateTemplate(decode(encode('baker',settings,defaultLook)).recipe);
  assert.deepEqual(still.geometry.attributes.position.array,position(plant.root.geometry));
  assert.equal(still.geometry.attributes.position.count,plant.root.geometry.drawRange.count);
  still.dispose();plant.dispose();
});

test('one continuous playthrough reaches every stage and stops updating the buffers at rest',()=>{
  const s={...newPlant(),quality:'field'},plant=plants.create(s),seen=new Set();
  plant.action('play');
  const fps=30,frames=fps*catalogue.dandelion.life.seconds;
  let changed=0;
  for(let i=0;i<frames;i++){
    plant.animate(1/fps);
    const stats=plant.update({pbr:true});
    seen.add(stats.life.stage);
    if(stats.shadow)changed++;
  }
  assert.equal(plant.active,false);assert.equal(s.age,100);
  assert.deepEqual([...seen],catalogue.dandelion.life.stages.map(([,label])=>label));
  assert.ok(changed>0&&changed<frames);
  const position=plant.root.geometry.attributes.position,version=position.version;
  plant.update({pbr:false});assert.equal(position.version,version);
  plant.dispose();
});
