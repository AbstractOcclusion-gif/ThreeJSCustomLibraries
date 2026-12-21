import assert from 'node:assert/strict'
import {createFlowCourse} from './flow-course.js'
import {createExperimentalWorldFluid} from '../../src/worldkit/experimental-fluid-runtime.js'
import {createHeightProfile,validateWorldDocument} from '../../src/worldkit/document.js'
import {createBedProfile,createSoil} from '../../src/water-section/soil.js'
import {triangulateSurface} from '../../src/water-section/experimental-fluid/surface.js'
import {pixelBasins} from '../../src/water-section/v6/pixel-basin.mjs'
import {worldSurface} from '../../src/water-section/v6/world-surface.mjs'

function trial(heightAt,mode){
 const doc={...createFlowCourse(mode??'dry'),fluidRest:'refined-rest'}
 if(!mode){doc.water=[];doc.boundaries=[]}
 validateWorldDocument(doc)
 const soil=createSoil({origin:[-6,-4],size:[60,40],cell:doc.settings.cell,
  heightAt:heightAt??createHeightProfile(doc.terrain)})
 return createExperimentalWorldFluid({doc,soil,bed:createBedProfile(soil,4),createSoil,anchors:doc.fluidAnchors})
}
function drop(w,x,y,vx,vy,ticks){
 const f=w.fluid
 assert.ok(f.add(...w.domain.toGrid(x,y),vx/f.cell,-vy/f.cell))
 f.sealInitial();w.effects.rebuild()
 const p=f.particles[0]
 for(let i=0;i<ticks;i++){
  w.step()
  assert.ok(!f.blocked(p.x,p.y))
 }
 assert.equal(w.balance,0)
 return w.domain.toWorld(p.x,p.y)
}

// Vertical drops, exact grid faces and just off them, beside either wall.
let drift=0
for(const sign of [-1,1])for(const offset of [.05,.1,.15])for(const y of [0,.001,-.001]){
 for(const wall of [false,true]){
  const w=trial(x=>wall&&x*sign<-.1?3:-3)
  const [x,end]=drop(w,sign*offset,y,0,-2,36)
  drift=Math.max(drift,Math.abs(x-sign*offset))
  assert.ok(end<y-.8)
 }
}
console.log('Maximum vertical drop drift, mm',drift*1000)
assert.ok(drift<.001)

// A fast launch clears the rounded bed, a trickle stays close.
// Shift the crest through a cell and mirror each test.
for(const sign of [-1,1])for(const offset of [0,.025,.05,.1,.15]){
 const bed=x=>-Math.min(3,Math.max(0,x*sign-offset)**2)
 for(const speed of [1,4]){
  const w=trial(bed)
  const [x,y]=drop(w,sign*offset,.05,sign*speed,0,30)
  if(speed===4)assert.ok(x*sign-offset>.85&&y-bed(x)>.55)
  else assert.ok(y-bed(x)<.1)
 }
}

// Synthetic bottom contour. Air should survive the terrain fit while
// a neighbouring particle at floor contact still seals the same gap.
for(const grounded of [false,true]){
 const w=trial(()=>0)
 drop(w,0,grounded?.04:.25,2,0,0)
 const field=Float32Array.from({length:121*81},(_,i)=>{
  const y=4-Math.floor(i/121)*.1
  return Math.min(.95-Math.abs(-6+(i%121)*.1),y-.04,.38-y)
 })
 const s=triangulateSurface(field,121,81,2)
 s.calm=new Uint8Array(field.length)
 const mesh=pixelBasins(s,w.domain,w.soil,{},triangulateSurface)
 let gap=Infinity
 for(let i=0;i<mesh.front.length;i+=2)if(Math.abs(mesh.front[i]-30)<.1)
  gap=Math.min(gap,4-mesh.front[i+1]*.2)
 assert.ok(Math.abs(gap-(grounded?0:.04))<1e-5)
}

for(const mode of ['pockets','wall','ledge','curve']){
 const w=trial(null,mode),f=w.fluid,view=worldSurface(w.domain,w.effects)
 // Measure horizontal clearance in a fixed-height window above the
 // catchment. These three unedited profiles have one wall crossing.
 const ticks=mode==='pockets'?1800:720
 let crossed=0,clearance=0
 for(let tick=0;tick<ticks;tick++){
  w.step()
  assert.ok(Math.abs(w.balance)<1e-8)
  if(mode!=='pockets')for(const p of f.particles){
   const y=w.domain.top-p.y*f.cell
   if(y<=-1.2||y>=.3||p.vy*f.cell<=.6)continue
   let lo=0,hi=2
   for(let j=0;j<20;j++){
    const mid=(lo+hi)/2
    if(w.soil.isGround(mid,y))lo=mid
    else hi=mid
   }
   crossed++
   clearance+=w.domain.left+p.x*f.cell-hi
  }
  if(tick%12)continue
  const s=view.surface(),a=s.front
  for(let i=0;i<a.length;i+=6){
   const area=(a[i+2]-a[i])*(a[i+5]-a[i+1])-(a[i+4]-a[i])*(a[i+3]-a[i+1])
   assert.ok(area>=-1e-7,mode+' inverted cut triangle')
  }
  assert.ok(view.geometry(s).positions.every(Number.isFinite))
 }
 if(mode==='pockets')assert.ok(f.rest.stats.all)
 else assert.ok(crossed>0&&f.input>0&&f.output===f.input)
 console.log(mode,'fall samples',crossed,'mean clearance mm',crossed?1000*clearance/crossed:null,'balance',w.balance)
}
