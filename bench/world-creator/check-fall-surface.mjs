import assert from 'node:assert/strict'
import {createFlowCourse} from './flow-course.js'
import {createHeightProfile,validateWorldDocument} from '../../src/worldkit/document.js'
import {createExperimentalWorldFluid} from '../../src/worldkit/experimental-fluid-runtime.js'
import {createBedProfile,createSoil} from '../../src/water-section/soil.js'
import {worldSurface} from '../../src/water-section/v6/world-surface.mjs'
import {liquidField} from '../../src/water-section/v6/volume.mjs'

function trial(mode,rate,dir=1,shift=0){
 const doc={...createFlowCourse(mode,rate),fluidRest:'refined-rest'}
 const transform=x=>dir*(x+shift)
 if(dir<0||shift){
  for(const p of doc.terrain)if(Math.abs(p[0])<6)p[0]=transform(p[0])
  doc.terrain.sort((a,b)=>a[0]-b[0])
  for(const q of doc.water)q.x=q.x.map(transform).sort((a,b)=>a-b)
  for(const q of Object.values(doc.fluidAnchors))q.x=transform(q.x)
 }
 validateWorldDocument(doc)
 const soil=createSoil({origin:[-6,-4],size:[60,40],cell:doc.settings.cell,heightAt:createHeightProfile(doc.terrain)})
 return createExperimentalWorldFluid({doc,soil,bed:createBedProfile(soil,4),createSoil,anchors:doc.fluidAnchors})
}
function checkMesh(view,s){
 const a=s.front
 for(let k=0;k<a.length;k+=6){
  const area=(a[k+2]-a[k])*(a[k+5]-a[k+1])-(a[k+4]-a[k])*(a[k+3]-a[k+1])
  assert.ok(area>=-1e-7)
 }
 const mesh=view.geometry(s)
 assert.ok(mesh.positions.every(Number.isFinite)&&mesh.normals.every(Number.isFinite))
}
function run(mode,rate,dir,shift){
 const w=trial(mode,rate,dir,shift),f=w.fluid,v=worldSurface(w.domain,w.effects)
 let n=0,raw=0,beads=0,missing=0,near=0,unsupported=0,inside=0,vertices=0
 const cache={}
 for(let tick=1;tick<=720;tick++){
  w.step()
  assert.ok(Math.abs(w.balance)<1e-8)
  if(tick%6)continue
  const s=v.surface(),e=s.edges,l=liquidField(f,4,cache)
  checkMesh(v,s)
  for(const p of f.particles){
   const [x,y]=w.domain.toWorld(p.x,p.y)
   if(y<=-1.2||y>=.3||p.vy*f.cell<=.6||x*dir<shift)continue
   n++
   const k=Math.round(p.y*2)*l.w+Math.round(p.x*2)
   if(l.data[k]>=l.threshold)raw++
   if(s.beads.some(b=>b.x===p.x&&b.y===p.y))beads++
   else if(s.field[k]<0)missing++
  }
  // Sample the rock-facing band. Report near contacts separately from
  // penetration and physical support; a short clearance is still air.
  for(let j=0;j<e.length;j+=4){
   const [x,y]=w.domain.toWorld(e[j],e[j+1])
   if(y<=-1.2||y>=.3||x*dir<shift||x*dir>2+shift)continue
   vertices++
   if(w.soil.isGround(x+dir*.001,y))inside++
   if(!w.soil.isGround(x-dir*.02,y))continue
   near++
   let supported=false
   w.domain.particleIndex.visit(e[j],e[j+1],.55,()=>supported=true)
   if(!supported)unsupported++
  }
 }
 console.log({mode,rate,dir,shift,n,raw,beads,missing,near,unsupported,inside,vertices})
 assert.ok(n>0&&missing===0&&inside===0)
 if(mode==='wall'&&!shift&&rate===.4)assert.ok(n-beads>n*.8&&inside===0)
}
for(const mode of ['wall','ledge','curve']){
 for(const rate of [.2,.4,.6,.8]){
  run(mode,rate,1,0)
  run(mode,rate,-1,0)
  if(process.argv.includes('--shift'))for(const sign of [-1,1])for(const offset of [.05,.1,.15])run(mode,rate,sign,offset)
 }
}
const w=trial('pockets',.4),v=worldSurface(w.domain,w.effects)
let min=Infinity,max=-Infinity
for(let i=1;i<=1800&&!w.fluid.rest.stats.all;i++){
 w.step()
 if(i<144||i%6)continue
 const e=v.surface().edges
 let y=Infinity
 for(let k=0;k<e.length;k+=4)if(e[k]<=15&&e[k+2]>15)y=Math.min(y,e[k+1]+(15-e[k])*(e[k+3]-e[k+1])/(e[k+2]-e[k]))
 assert.ok(Number.isFinite(y),'disappearing left shelf')
 if(i>=240){min=Math.min(min,y);max=Math.max(max,y)}
}
assert.ok(w.fluid.rest.stats.all&&(max-min)*w.fluid.cell<.002)
console.log('Pockets rest seconds',w.fluid.time,'shelf centre range after 2s, mm',(max-min)*200)
