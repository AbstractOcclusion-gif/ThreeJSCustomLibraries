import assert from 'node:assert/strict'
import {createFluidCaveCourse,FLUID_CAVE_STAMPS} from './fluid-cave-course.js'
import {createExperimentalWorldFluid} from '../../src/worldkit/experimental-fluid-runtime.js'
import {createBedProfile,createSoil} from '../../src/water-section/soil.js'
import {createHeightProfile} from '../../src/worldkit/document.js'
import {worldSurface} from '../../src/water-section/v6/world-surface.mjs'

// Deterministic reconstruction benchmark, independent of GPU or frame clock.
const doc=createFluidCaveCourse(),{cell}=doc.settings
const soil=createSoil({origin:[-6,-4],size:[60,40],cell,heightAt:createHeightProfile(doc.terrain)})
for(const stamp of doc.digs)soil.dig(...stamp)
const water=createExperimentalWorldFluid({doc,soil,bed:createBedProfile(soil,4),createSoil,anchors:doc.fluidAnchors})
const f=water.fluid,view=worldSurface(water.domain,water.effects)
let worst=0,inversions=0,firstRest,frames=0,cost=0
function advance(ticks){
 for(let i=0;i<ticks;i++)water.step(1/120)
 worst=Math.max(worst,Math.abs(water.balance))
}
function snapshot(){
 const begin=performance.now(),surface=view.surface(),mesh=view.geometry(surface)
 cost+=performance.now()-begin;frames++
 const a=surface.front
 for(let k=0;k<a.length;k+=6){
  const area=(a[k+2]-a[k])*(a[k+5]-a[k+1])-(a[k+4]-a[k])*(a[k+3]-a[k+1])
  if(area< -1e-7)inversions++
 }
 assert.ok(mesh.positions.every(Number.isFinite)&&mesh.normals.every(Number.isFinite))
 return surface
}
advance(180);snapshot()
for(const stamp of FLUID_CAVE_STAMPS.tunnel)water.dig(...stamp)
const stats={slopeChange:[],normalChange:[],velocity:[],acceleration:[]}
const rms=a=>Math.sqrt(a.reduce((s,v)=>s+v*v,0)/a.length)
let last=[],prior=[]
for(let frame=0;frame<320;frame++){
 advance(6)
 const {edges:e}=snapshot(),current=[]
 if(f.rest.stats.all)firstRest??=(frame+1)/20
 // Sample only the interior of the lower pond, below the inlet.
 for(let i=0;i<24;i++){
  const x=(6+1.05+i*.1)/cell
  let y=-Infinity
  for(let k=0;k<e.length;k+=4){
   if(e[k]>x||e[k+2]<=x)continue
   const h=4-cell*(e[k+1]+(e[k+3]-e[k+1])*(x-e[k])/(e[k+2]-e[k]))
   if(h< -1.9)y=Math.max(h,y)
  }
  current.push(y)
  if(!Number.isFinite(y))continue
  const a=current[i-1],b=current[i-2]
  if(Number.isFinite(b)&&Math.abs(y-a)<.1&&Math.abs(a-b)<.1){
   stats.slopeChange.push((y-2*a+b)/.1)
   stats.normalChange.push(Math.atan((y-a)/.1)-Math.atan((a-b)/.1))
  }
  if(Math.abs(y-last[i])<.1){
   stats.velocity.push((y-last[i])*20)
   if(Math.abs(last[i]-prior[i])<.1)stats.acceleration.push((y-2*last[i]+prior[i])*400)
  }
 }
 prior=last;last=current
}
const base=snapshot().fits.find(q=>q.level<-2)
assert.ok(base&&firstRest)
for(let i=0;i<60;i++){
 advance(30)
 const fit=snapshot().fits.find(q=>q.level<-2)
 assert.equal(fit.level,base.level)
 assert.deepEqual(fit.x,base.x)
}
const drain=water.domain.boundaries.get('drain')
drain.enabled=true;drain.rate=.07
for(let i=0;i<60;i++){advance(6);snapshot()}
assert.ok(drain.volume>0)
const [bank]=base.x
assert.ok(water.dig(bank,base.level,.32))
assert.ok(!snapshot().fits?.some(q=>q.receiver))
assert.equal(inversions,0)
assert.ok(worst<1e-8)
console.log({firstRest,worst,inversions,msPerMesh:cost/frames,frames,
 ...Object.fromEntries(Object.entries(stats).map(([k,a])=>[k,[a.length,rms(a)]]))})
