import assert from 'node:assert/strict'
import {createFluidCaveCourse,FLUID_CAVE_STAMPS} from './fluid-cave-course.js'
import {createExperimentalWorldFluid} from '../../src/worldkit/experimental-fluid-runtime.js'
import {createBedProfile,createSoil} from '../../src/water-section/soil.js'
import {createHeightProfile,validateWorldDocument} from '../../src/worldkit/document.js'
import {liquidField} from '../../src/water-section/v6/volume.mjs'
import {worldSurface} from '../../src/water-section/v6/world-surface.mjs'

// Opt-in 'refined-rest' against the legacy baseline f0ec189. Fluid cave
// course, 0.2 m cells, 1/120 s, display sampled at 24 Hz. The tunnel opens
// after 1.5 s. All heights in metres, lower pond only.
const POND={x:[.8,3.4],centre:2.1,below:-1.3},FAR_DIG=[-5.5,1.9,.3],FRAME=5
function replay(fluidRest){
 const doc=createFluidCaveCourse(),{cell}=doc.settings
 if(fluidRest)doc.fluidRest=fluidRest
 validateWorldDocument(doc)
 const soil=createSoil({origin:[-6,-4],size:[60,40],cell,heightAt:createHeightProfile(doc.terrain)})
 for(const stamp of doc.digs)soil.dig(...stamp)
 const w=createExperimentalWorldFluid({doc,soil,bed:createBedProfile(soil,4),createSoil,anchors:doc.fluidAnchors})
 const f=w.fluid,{left,top}=w.domain,view=worldSurface(w.domain,w.effects),step=cell/2
 // First air to water crossing below the cave roof, as drawn.
 function crossing(field,width,height,x,threshold=0){
  const i=Math.round((x-left)/step)
  for(let j=Math.round((top-POND.below)/step);j<height;j++){
   const a=field[i+(j-1)*width]-threshold,b=field[i+j*width]-threshold
   if(b>=0&&a<0)return top-step*(j-b/(b-a))
  }
  return NaN
 }
 let drawn,travel
 // Largest change of the drawn level between two display frames, and the
 // total distance the level travels up and down.
 function watch(seconds,from=0){
  let worst=0
  travel=0
  for(let k=1;k<=seconds*120;k++){
   w.step(1/120)
   if(k%FRAME)continue
   const s=view.surface(),y=crossing(s.field,s.width,s.height,POND.centre)
   if(k>from*120&&Number.isFinite(y-drawn))worst=Math.max(worst,Math.abs(y-drawn))
   if(Number.isFinite(y-drawn))travel+=Math.abs(y-drawn)
   if(Number.isFinite(y))drawn=y
  }
  return worst
 }
 for(let k=0;k<180;k++)w.step(1/120)
 for(const stamp of FLUID_CAVE_STAMPS.tunnel)w.dig(...stamp)
 // Skip the first 6 s: the surge itself moves faster than any handoff.
 // Travel is summed from 4.5 s, once the pond has taken the surge.
 watch(4.5)
 const calming=watch(13.5,1.5),settleTravel=travel
 // Reference: the level at which the open cave holds the pond's ledger area.
 let pond=0
 for(const p of f.particles)if(top-p.y*cell<POND.below)pond++
 const area=pond*cell*cell/f.ppc,h=.005
 let held=0,reference
 for(let y=-3.6;y<POND.below&&reference===undefined;y+=h){
  for(let x=-1;x<5;x+=h)if(!soil.isGround(x,y))held+=h*h
  if(held>=area)reference=y
 }
 // Volume-thresholded particle shell, before levelling and basin fitting.
 const raw=liquidField(f,4,{}),shell=[]
 for(let x=POND.x[0];x<=POND.x[1]+1e-9;x+=.2)shell.push(crossing(raw.data,raw.w,raw.h,x,raw.threshold))
 const result={policy:w.restPolicy,slept:f.rest.stats.all,calming,settleTravel,
  fitError:drawn-reference,shellError:shell.reduce((a,b)=>a+b,0)/shell.length-reference}
 assert.ok(w.dig(...FAR_DIG))
 result.farDig=watch(3)
 w.setBoundaryOpen('drain',true)
 result.drain=watch(3)
 result.balance=w.balance
 return result
}
const legacy=replay(),refined=replay('refined-rest')
const mm=v=>Math.round(v*1000)
for(const r of [legacy,refined])console.log(r.policy,{slept:r.slept,calmingMm:mm(r.calming),settleTravelMm:mm(r.settleTravel),fitErrorMm:mm(r.fitError),
 shellErrorMm:mm(r.shellError),farDigMm:mm(r.farDig),drainMm:mm(r.drain),balance:r.balance})
// The default stays the documented baseline, defects included.
assert.equal(legacy.policy,'legacy')
assert.equal(mm(legacy.shellError),83)
assert.equal(mm(legacy.farDig),80)
assert.ok(legacy.drain>.09)
// The fitted basin was already right. The moving shell now agrees with it.
for(const r of [legacy,refined]){
 assert.ok(r.slept&&Math.abs(r.fitError)<.01)
 assert.ok(Math.abs(r.balance)<1e-8)
}
assert.ok(refined.shellError<.03)
assert.ok(refined.calming<.025)
// Judged by the whole connected region, the level swung each time the stream
// joined or left the pond: 292 mm of travel here. Judged by its own body, 166.
assert.ok(refined.settleTravel<.2)
assert.ok(refined.farDig<.002)
assert.ok(refined.drain<.02)
const unknown=createFluidCaveCourse()
unknown.fluidRest='typo'
assert.throws(()=>validateWorldDocument(unknown),/rest policy/)
assert.throws(()=>replay('typo'),/rest policy/)
console.log('Refined rest: opt-in, baseline unchanged, shell and fit agree, no jump on a distant dig or an open drain')
