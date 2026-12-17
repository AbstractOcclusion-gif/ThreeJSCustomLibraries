import assert from 'node:assert/strict'
import {createFluidCaveCourse,FLUID_CAVE_STAMPS} from './fluid-cave-course.js'
import {createExperimentalWorldFluid} from '../../src/worldkit/experimental-fluid-runtime.js'
import {createBedProfile,createSoil} from '../../src/water-section/soil.js'
import {createHeightProfile} from '../../src/worldkit/document.js'
import {createExperimentalFluidView} from '../../src/worldkit/three/experimental-fluid-view.js'
import {Scene} from 'three'

// Deterministic reconstruction benchmark, independent of GPU or frame clock.
const doc=createFluidCaveCourse(),{cell}=doc.settings
const soil=createSoil({origin:[-6,-4],size:[60,40],cell,heightAt:createHeightProfile(doc.terrain)})
for(const stamp of doc.digs)soil.dig(...stamp)
const w=createExperimentalWorldFluid({doc,soil,bed:createBedProfile(soil,4),createSoil,anchors:doc.fluidAnchors})
const hz=Number(process.argv[2]??40)
assert.ok(hz>0&&120%hz===0)
const f=w.fluid,view=createExperimentalFluidView({domain:w.domain,scene:new Scene(),effects:w.effects,settings:{refreshHz:24}})
let frames=0,cost=0,steps=0,inv=0,updates=0,last=[],prior=[],norms=[],still
const stats={change:[],acceleration:[],normal:[],angle:[]}
const rms=a=>Math.sqrt(a.reduce((s,v)=>s+v*v,0)/a.length)
function tick(measure=false){
 let t=performance.now()
 for(let j=0;j<120/hz;j++)w.step(1/120)
 let mid=performance.now(),surface=view.surface
 view.update(1/hz)
 if(!measure)return
 if(surface!==view.surface)updates++
 cost+=performance.now()-mid;steps+=mid-t;frames++
 // Front cap triangles and the air-facing edge of each extruded quad.
 const cut=view.cut.geometry,a=cut.attributes.position.array
 for(let i=0;i<cut.drawRange.count*3;i+=18){
  const area=(a[i+3]-a[i])*(a[i+7]-a[i+1])-(a[i+6]-a[i])*(a[i+4]-a[i+1])
  if(!Number.isFinite(area)||area< -1e-8)inv++
 }
 const g=view.shell.geometry,p=g.attributes.position.array,n=g.attributes.normal.array
 const y=[],normal=[]
 for(let i=0;i<24;i++){
  const x=1.05+i*.1
  y[i]=-Infinity
  for(let k=0;k<g.drawRange.count*3;k+=9){
   if(p[k+2]!==1||p[k+5]!==1||x<p[k]||x>=p[k+3])continue
   const u=(x-p[k])/(p[k+3]-p[k]),v=p[k+1]+u*(p[k+4]-p[k+1])
   if(v< -1.9&&v>y[i]){
    y[i]=v
    normal[i]=Math.atan2(n[k]+u*(n[k+3]-n[k]),n[k+1]+u*(n[k+4]-n[k+1]))
   }
  }
  if(Math.abs(y[i]-last[i])<.1){
   stats.change.push((y[i]-last[i])*hz)
   stats.normal.push(normal[i]-norms[i])
   if(Math.abs(last[i]-prior[i])<.1)stats.acceleration.push((y[i]-2*last[i]+prior[i])*hz*hz)
  }
  if(Math.abs(y[i]-y[i-1])<.1&&Math.abs(y[i-1]-y[i-2])<.1)
   stats.angle.push(Math.atan((y[i]-y[i-1])/.1)-Math.atan((y[i-1]-y[i-2])/.1))
 }
 if(f.rest.stats.all)still??=frames/hz
 prior=last;last=y;norms=normal
}
for(let k=0;k<hz*1.5;k++)tick()
for(const a of FLUID_CAVE_STAMPS.tunnel)w.dig(...a)
view.refresh()
for(let k=0;k<16*hz;k++)tick(true)
console.log(hz,{inv,still,updates,viewCPU:cost/frames,simCPU:steps/frames,balance:w.balance,...Object.fromEntries(Object.entries(stats).map(([k,a])=>[k,[a.length,rms(a)]]))})
assert.equal(inv,0)
assert.ok(still&&Math.abs(w.balance)<1e-8)
assert.ok(stats.acceleration.length>hz*100&&stats.normal.every(Number.isFinite))
view.dispose()
