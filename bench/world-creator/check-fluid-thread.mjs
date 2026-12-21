import assert from 'node:assert/strict'
import {Worker,isMainThread,parentPort} from 'node:worker_threads'
import {createFluidCaveCourse,FLUID_CAVE_STAMPS} from './fluid-cave-course.js'
import {createHeightProfile} from '../../src/worldkit/document.js'
import {createExperimentalWorldFluid} from '../../src/worldkit/experimental-fluid-runtime.js'
import {createSoil,createBedProfile} from '../../src/water-section/soil.js'
import {creatorLoop} from './fluid-worker.js'
import {fluidClient} from './fluid-client.js'

if(!isMainThread){
 parentPort.on('message',creatorLoop((s,b)=>parentPort.postMessage(s,b)))
}else{
 const doc=createFluidCaveCourse()
 function create(){
  const soil=createSoil({origin:[-6,-4],size:[60,40],cell:doc.settings.cell,heightAt:createHeightProfile(doc.terrain)})
  for(const stamp of doc.digs)soil.dig(...stamp)
  const water=createExperimentalWorldFluid({doc,soil,bed:createBedProfile(soil,4),createSoil,anchors:doc.fluidAnchors})
  return {...water,experimentalFluid:water}
 }
 const live=create(),ref=create()
 let changes=0,done
 function spawn(){
  const worker=new Worker(new URL(import.meta.url))
  worker.on('message',data=>{worker.onmessage({data});done()})
  return worker
 }
 const client=fluidClient(live,doc,()=>changes++,assert.fail,spawn)
 async function advance(ticks){
  for(let n=0;n<ticks;n+=6){
   for(let j=0;j<6;j++){live.step();ref.step()}
   await new Promise(resolve=>{done=resolve;client.flush()})
   assert.equal(live.fluid.time,ref.fluid.time)
   assert.deepEqual(live.domain.ledger,ref.domain.ledger)
   for(let i=0;i<ref.fluid.particles.length;i++){
    const p=ref.fluid.particles[i],q=live.fluid.particles[i]
    assert.equal(q.x,Math.fround(p.x));assert.equal(q.y,Math.fround(p.y))
   }
  }
 }
 try{
  await advance(180)
  for(const r of [live,ref]){
   r.splash(-3.6,1.45)
   for(const stamp of FLUID_CAVE_STAMPS.tunnel)r.dig(...stamp)
  }
  await advance(480)
  for(const r of [live,ref]){
   for(const stamp of FLUID_CAVE_STAMPS.skylight)r.dig(...stamp)
   r.setBoundaryOpen('spring',true)
  }
  await advance(240)
  for(const r of [live,ref]){r.setBoundaryOpen('spring',false);r.setBoundaryOpen('drain',true)}
  await advance(240)
  assert.equal(changes,2)
  assert.deepEqual(live.soil.field,ref.soil.field)
  assert.equal(live.balance,0)
  console.log('Creator worker matched 1140 ticks, both edits and explicit boundaries')
 }finally{client.close()}
}
