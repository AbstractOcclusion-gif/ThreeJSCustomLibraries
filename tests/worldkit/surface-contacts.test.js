import test from 'node:test';
import assert from 'node:assert/strict';
import {createWorldDocument,createWorldRuntime,writeWorldDocument} from '../../src/worldkit/index.js';
import {CONTACT_SURFACES,SNOW_DEFAULTS,contactFalloff,packedSnowHeight} from '../../src/core/contact-deformation.js';
function make(material){const d=createWorldDocument();d.terrain=[[-12,0],[12,0]];d.objects=[];d.water=[];d.links=[];d.boundaries=[];d.environment={surface:material};return d;}
const mark=(w,x=0,impact=false,load=1)=>w.queueSurfaceContact({x,y:w.bed.bedAt(x),z:0,radius:.4,load,impact});
test('shared contact formula keeps original snow and terrain calibration',()=>{
 assert.equal(CONTACT_SURFACES.mud.print,.06);assert.equal(SNOW_DEFAULTS.packedShare,.4);
 assert.equal(contactFalloff(0),1);assert.equal(contactFalloff(1),0);
 assert.equal(packedSnowHeight(0,.1,.25,1,1),.1);
});
test('mud and sand deform once per batch, stay bounded, and do not edit the document',()=>{
 for(const material of ['mud','sand']){
  const d=make(material),json=writeWorldDocument(d),w=createWorldRuntime(d);
  assert(mark(w));assert(Math.abs(w.bed.bedAt(0))<1e-6);assert(w.flushSurfaceContacts()>0);
  assert(w.bed.bedAt(0)<-.01);assert(Math.abs(w.bed.bedAt(2))<1e-6);
  for(let i=0;i<50;i++){mark(w,0,true);w.flushSurfaceContacts();}
  assert(w.bed.bedAt(0)>=-.350001);assert.equal(writeWorldDocument(d),json);
  assert(Math.abs(createWorldRuntime(d).bed.bedAt(0))<1e-6);assert.equal(w.flushSurfaceContacts(),0);
 }
});
test('snow packs to an absolute height and repeated equal load is idempotent',()=>{
 const w=createWorldRuntime(make('snow'));assert(mark(w));assert(w.flushSurfaceContacts()>0);
 const y=w.bed.bedAt(0);assert(y<-.1);assert(mark(w));assert.equal(w.flushSurfaceContacts(),0);assert.equal(w.bed.bedAt(0),y);
 assert(mark(w,0,true));assert(w.flushSurfaceContacts()>0);assert(w.bed.bedAt(0)<y);assert(w.bed.bedAt(0)>=-.186001);
});
test('firm materials, noncontact height and neighboring zones refuse pressure',()=>{
 for(const m of ['earth','ice','rock']){const w=createWorldRuntime(make(m));assert.equal(mark(w),false);assert.equal(w.flushSurfaceContacts(),0);}
 const d=make('mud');d.surfaceZones=[{id:'hard',kind:'surface',material:'rock',x:[.15,2]}];const w=createWorldRuntime(d);
 assert.equal(w.queueSurfaceContact({x:0,y:2,radius:.4}),false);mark(w);w.flushSurfaceContacts();assert(Math.abs(w.bed.bedAt(.2))<1e-6);
});
test('thin cave roofs and water conservation',()=>{
 const d=make('mud');d.water=[{id:'pond',kind:'basin',x:[-2,2],level:1}];
 const w=createWorldRuntime(d),volume=w.water.volume;mark(w,0,true);w.flushSurfaceContacts();assert(Math.abs(w.water.volume-volume)<1e-9);assert(Math.abs(w.water.balance)<1e-9);for(let i=0;i<120;i++)w.step(1/120);assert(Math.abs(w.water.volume-volume)<1e-9);assert(Math.abs(w.water.balance)<1e-9);
 const c=make('mud');c.digs=[[0,-.45,.23]];const cave=createWorldRuntime(c),before=cave.bed.bedAt(0);mark(cave,0,true);cave.flushSurfaceContacts();assert.equal(cave.bed.bedAt(0),before);assert.equal(cave.soil.isGround(0,-.45),false);
});

test('render-facing depression query is finite on a fresh and pressed world',()=>{
 const w=createWorldRuntime(make('mud'));
 for(const x of [-99,-12,-.05,0,.05,12,99])assert(Math.abs(w.surfaceDepressionAt(x))<1e-6);
 mark(w);assert(w.flushSurfaceContacts()>0);
 assert(Math.abs(w.surfaceDepressionAt(0)-.0216)<1e-6);
 assert(w.surfaceDepressionAt(.15)>0);assert(w.surfaceDepressionAt(2)<1e-6);
 assert(Number.isFinite(w.surfaceDepressionAt(-99)));assert(Number.isFinite(w.surfaceDepressionAt(99)));
 assert(createWorldRuntime(make('mud')).surfaceDepressionAt(0)<1e-6);
});
