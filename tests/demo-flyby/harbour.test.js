import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {harbourLightning,stroke,strikePoint,strikes} from '../../bench/demo-flyby/harbour-lightning.js';
import {createShower} from '../../bench/demo-flyby/shower.js';
import {sites} from '../../bench/demo-flyby/buildings.js';
const scenery={ground:()=>7,buildings:{surface:()=>({y:12})}};
const anchor=sites[0];
test('All harbour strikes terminate at a surface within the cell',()=>{
 const field=createShower(anchor);
 for(const event of strikes){
   const point=strikePoint(event,anchor,scenery);
   assert.equal(point.y,12);
   field.place(event.at);
   assert.ok(field.sample(point,{}).rain>0);
 }
 assert.equal(stroke(-.1),0);
 assert.equal(stroke(.6),0);
});
test('A paused strike is stable, thunder waits for sound travel and toggling cancels it',()=>{
 const scene=new T.Scene(),u={value:new T.Vector4()},hits=[];
 const storm=harbourLightning(scene,anchor,scenery,u);
 const camera=strikePoint(strikes[2],anchor,scenery);
 camera.x+=343;
 const update=(t,dt=.05,on=true)=>storm.update(t,on,dt,camera,{thunder:p=>hits.push(p)});
 update(31.95);update(32);
 assert.ok(u.value.w>.9);
 assert.equal(scene.children.length,1);
 for(let i=0;i<30;i++)update(32,0);
 assert.equal(hits.length,0);
 for(let i=1;i<=19;i++)update(32+i*.05);
 assert.equal(hits.length,0);
 for(let i=20;i<=24;i++)update(32+i*.05);
 assert.equal(hits.length,1);
 update(31.95);update(32);update(32.01,.01,false);
 assert.equal(u.value.w,0);
 assert.ok(scene.children.every(m=>!m.visible));
 update(33.5,1.5);update(35,1.5);
 assert.equal(hits.length,1);
 storm.dispose();
 assert.equal(scene.children.length,0);
});
