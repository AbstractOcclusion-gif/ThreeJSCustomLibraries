import assert from 'node:assert/strict'
import {createFluidCaveCourse,FLUID_CAVE_STAMPS} from './fluid-cave-course.js'
import {createExperimentalWorldFluid} from '../../src/worldkit/experimental-fluid-runtime.js'
import {createBedProfile,createSoil} from '../../src/water-section/soil.js'
import {createHeightProfile,validateWorldDocument} from '../../src/worldkit/document.js'
import {liquidField} from '../../src/water-section/v6/volume.mjs'

// Opt-in rest policy against the legacy baseline f0ec189. Fluid cave course,
// 0.2 m cells, 1/120 s. Tunnel opens after 1.5 s, state read 18 s later.
const POND={x:[.6,3.6],below:-1.3}
function settle(fluidRest){
 const doc=createFluidCaveCourse(),{cell}=doc.settings
 if(fluidRest)doc.fluidRest=fluidRest
 validateWorldDocument(doc)
 const soil=createSoil({origin:[-6,-4],size:[60,40],cell,heightAt:createHeightProfile(doc.terrain)})
 for(const stamp of doc.digs)soil.dig(...stamp)
 const w=createExperimentalWorldFluid({doc,soil,bed:createBedProfile(soil,4),createSoil,anchors:doc.fluidAnchors})
 const f=w.fluid,{left,top}=w.domain
 for(let k=0;k<180;k++)w.step(1/120)
 for(const stamp of FLUID_CAVE_STAMPS.tunnel)w.dig(...stamp)
 let slept,arrival
 for(let k=1;k<=120*18;k++){
  w.step(1/120)
  if(f.rest.stats.all)slept??=k/120
  arrival??=f.particles.some(p=>left+p.x*cell>.6&&top-p.y*cell<-2)?k/120:undefined
 }
 // Particles per wet cell whose neighbours are wet too.
 const count=new Int32Array(f.nx*f.ny)
 for(const p of f.particles)count[Math.floor(p.y)*f.nx+Math.floor(p.x)]++
 let sum=0,cells=0,pond=0
 for(let j=2;j<f.ny-2;j++)for(let i=2;i<f.nx-2;i++){
  const k=j*f.nx+i
  if(count[k]&&count[k-1]&&count[k+1]&&count[k-f.nx]&&count[k+f.nx]&&count[k-2*f.nx]){sum+=count[k];cells++}
 }
 // Mean of the three highest particles in each pond column, in metres.
 const columns=new Map()
 for(const p of f.particles){
  const y=top-p.y*cell,i=Math.floor(p.x),x=left+(i+.5)*cell
  if(y>=POND.below)continue
  pond++
  if(x<POND.x[0]||x>POND.x[1])continue
  if(!columns.has(i))columns.set(i,[])
  columns.get(i).push(y)
 }
 const tops=[...columns.values()].filter(a=>a.length>=3).map(a=>{a.sort((p,q)=>q-p);return (a[0]+a[1]+a[2])/3})
 // Reference: the level at which the open cave holds the pond's ledger area.
 const area=pond*cell*cell/f.ppc,h=.005
 let held=0,reference
 for(let y=-3.6;y<POND.below&&reference===undefined;y+=h){
  for(let x=-1;x<5;x+=h)if(!soil.isGround(x,y))held+=h*h
  if(held>=area)reference=y
 }
 // Volume-thresholded particle shell, before levelling and basin fitting.
 const field=liquidField(f,4,{}),step=field.step,shell=[]
 for(let x=.8;x<3.5;x+=.2){
  const i=Math.round((x-left)/step)
  for(let j=Math.round((top-POND.below)/step);j<field.h;j++){
   const a=field.data[i+(j-1)*field.w]-field.threshold,b=field.data[i+j*field.w]-field.threshold
   if(b>=0&&a<0){shell.push(top-step*(j-b/(b-a)));break}
  }
 }
 const mean=a=>a.reduce((p,q)=>p+q,0)/a.length
 return {policy:w.restPolicy,arrival,slept,packing:sum/cells,uneven:Math.max(...tops)-Math.min(...tops),
  shellError:mean(shell)-reference,balance:w.balance}
}
const legacy=settle(),relaxed=settle('interior-relax')
for(const r of [legacy,relaxed])console.log(r.policy,{arrival:r.arrival,slept:r.slept,packing:+r.packing.toFixed(2),
 unevenMm:Math.round(r.uneven*1000),shellErrorMm:Math.round(r.shellError*1000),balance:r.balance})
// The default is the baseline, bit for bit in these observables.
assert.equal(legacy.policy,'legacy')
assert.equal(legacy.slept,11.375)
assert.equal(legacy.packing.toFixed(2),'3.57')
assert.equal(relaxed.arrival,legacy.arrival)
assert.ok(relaxed.packing>3.8&&relaxed.packing<=4.05)
assert.ok(relaxed.uneven<.06&&relaxed.uneven<legacy.uneven/2)
assert.ok(relaxed.slept<14)
for(const r of [legacy,relaxed])assert.ok(Math.abs(r.balance)<1e-8)
// Recorded, not gated: packing alone does not put the moving shell at
// the reference level. That is display accounting, outside this policy.
assert.ok(relaxed.shellError>0)
const unknown=createFluidCaveCourse()
unknown.fluidRest='typo'
assert.throws(()=>validateWorldDocument(unknown),/rest policy/)
console.log('Rest policy: opt-in, default unchanged, denser and flatter rest, ledger exact')
