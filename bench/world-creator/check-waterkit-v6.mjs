import assert from 'node:assert/strict'
import {createFluidCaveCourse,FLUID_CAVE_STAMPS} from './fluid-cave-course.js'
import {createExperimentalWorldFluid} from '../../src/worldkit/experimental-fluid-runtime.js'
import {createBedProfile,createSoil} from '../../src/water-section/soil.js'
import {createHeightProfile} from '../../src/worldkit/document.js'
import {worldSurface} from '../../src/water-section/v6/world-surface.mjs'

const doc=createFluidCaveCourse(),{cell}=doc.settings
const [[left,right],[bottom,top]]=[doc.bounds.x,doc.bounds.y]
const soil=createSoil({origin:[left,bottom],size:[(right-left)/cell,(top-bottom)/cell],cell,heightAt:createHeightProfile(doc.terrain)})
for(const stamp of doc.digs)soil.dig(...stamp)
const water=createExperimentalWorldFluid({doc,soil,bed:createBedProfile(soil,top),createSoil,anchors:doc.fluidAnchors})
const {domain,fluid:f,effects}=water,view=worldSurface(domain,effects)
const lower=()=>f.particles.filter(p=>p.x*cell+left>.6&&top-p.y*cell<-.7).length
function advance(ticks){
 for(let i=0;i<ticks;i++)water.step(1/120)
 assert.ok(Math.abs(water.balance)<1e-8)
 const mesh=view.geometry(view.surface())
 assert.ok(mesh.positions.length>0&&mesh.positions.every(Number.isFinite)&&mesh.normals.every(Number.isFinite))
}
advance(180)
assert.ok(f.rest.stats.all)
const original=soil.field.slice()
assert.equal(water.fill(-3.6,.9,.42),false)
assert.deepEqual(soil.field,original)
for(const stamp of FLUID_CAVE_STAMPS.tunnel)water.dig(...stamp)
assert.equal(lower(),0)
advance(60);assert.equal(lower(),0)
advance(420);assert.ok(lower()>0)
advance(960);assert.ok(f.rest.stats.all)
const settled=view.surface(),{field,width,front}=settled,heights=[]
// Integrate the actual lower cap triangles independently of the scan.
const basin=settled.fits.find(q=>q.level<-2)
assert.ok(basin)
let area=0
for(let k=0;k<front.length;k+=6){
 const [x,y,a,b,c,d]=front.subarray(k,k+6)
 if(top-y*cell<-2)area+=Math.abs((a-x)*(d-y)-(c-x)*(b-y))*cell*cell/2
}
const expected=f.particles.filter(p=>top-p.y*cell<-2).length*f.volume/f.particles.length/f.thickness
assert.ok(Math.abs(area-expected)<.001)
for(let tick=0;tick<10;tick++){
 water.step(1/120)
 const current=view.surface().fits.find(q=>q.level<-2)
 assert.deepEqual(current.x,basin.x)
 assert.equal(current.level,basin.level)
}
// Interior of the lower pool, excluding the sloping bank and the tunnel.
for(let x=73;x<=94;x++){
 let k=48*width+x
 while(k<field.length&&field[k]<0)k+=width
 assert.ok(k<field.length)
 heights.push(((k-x)/width-field[k]/(field[k]-field[k-width]))*cell/2)
}
assert.ok(Math.max(...heights)-Math.min(...heights)<.005)
assert.ok(water.splash(2.4,-2.36))
assert.ok(!f.rest.stats.all)
for(const stamp of FLUID_CAVE_STAMPS.skylight)water.dig(...stamp)
for(const id of ['spring','drain']){
 const b=domain.boundaries.get(id)
 b.enabled=true;b.rate=doc.boundaries.find(x=>x.id===id).rate
 advance(240);b.enabled=false
 assert.ok(b.volume>0)
}
console.log('V6.7d cave passed',water.ledger)

// Inject a small cluster into an isolated copy so the normal ledger test
// above continues to cover authored spring and drain events only.
function settledCave(){
 const testSoil=createSoil({origin:[left,bottom],size:soil.size,cell,heightAt:createHeightProfile(doc.terrain)})
 for(const stamp of doc.digs)testSoil.dig(...stamp)
 const test=createExperimentalWorldFluid({doc,soil:testSoil,bed:createBedProfile(testSoil,top),createSoil,anchors:doc.fluidAnchors})
 const renderer=worldSurface(test.domain,test.effects)
 for(let i=0;i<180;i++)test.step(1/120)
 for(const stamp of FLUID_CAVE_STAMPS.tunnel)test.dig(...stamp)
 for(let i=0;i<1920;i++)test.step(1/120)
 const initial=renderer.surface().fits.find(q=>q.level<-2)
 return {test,renderer,initial}
}
for(const count of [1,3]){
 const {test,renderer,initial}=settledCave()
 const liquid=test.fluid
 for(let n=0;n<count;n++)liquid.add(39+n*.52,25)
 liquid.rest.wake()
 let contacts=0,latest
 for(let k=0;k<50;k++){
  for(let j=0;j<8;j++)test.step(1/120)
  latest=renderer.surface().fits.find(q=>q.level<-2)
  assert.ok(latest)
  if(latest.impact)contacts++
  if(latest.count===initial.count)assert.equal(latest.level,initial.level)
 }
 assert.ok(contacts>0)
 assert.equal(latest.count,initial.count+count)
 assert.ok(latest.level>initial.level&&latest.level-initial.level<.01)
 console.log('Drop contact and volume rise passed',contacts,latest.level-initial.level)
}

// Independent authored source above an already settled lower basin.
{
 const {test,renderer,initial}=settledCave()
 const jet=test.domain.addBoundary({id:'jet',kind:'source',x:2,y:-1,radius:.12,rate:.38})
 let lost=0,hits=0,prev=initial.level,jump=0,velocity=0,jitter=0
 for(let k=0;k<110;k++){
  if(k===70)jet.enabled=false
  for(let j=0;j<8;j++)test.step(1/120)
  const s=renderer.surface(),q=s.fits?.find(q=>q.level<-2)
  if(!q)lost++
  else{
   if(q.impact)hits++
   const change=q.level-prev
   if(k>=72)jitter+=(change-velocity)**2
   velocity=change
   jump=Math.max(jump,Math.abs(change))
   prev=q.level
  }
 
 }
 console.log({lost,hits,prev,jump,balance:test.balance,volume:jet.volume})
 assert.equal(lost,0)
 // RMS change in level increments over 38 post-shutoff samples.
 assert.ok(Math.sqrt(jitter/38)<.00025)
 assert.ok(Math.abs(prev-initial.level-.1751)<.001)
 assert.ok(hits>5&&prev>initial.level&&jump<.01)
 assert.ok(Math.abs(test.balance)<1e-8)
 test.dig(2,-3.15,.45)
 assert.ok(!renderer.surface().fits?.some(q=>q.receiver))
}
