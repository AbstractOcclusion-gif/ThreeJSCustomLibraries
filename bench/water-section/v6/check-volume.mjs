import {experiment} from './experiment.mjs'
import {liquidField} from './volume.mjs'
import assert from 'node:assert/strict'
for(const h of [.2,.16,.125]){
 const e=experiment('cave',h)
 const initial=e.f.volume
 assert(!e.f.particles.some(e.inBasin))
 e.drill(.46)
 let worst=0
 for(let t=0;t<=420;t++){
  if(t%60===0){
   const f=liquidField(e.f,8)
   worst=Math.max(worst,Math.abs(f.volume/initial-1))
   assert(f.data.every(Number.isFinite))
   assert.equal(e.f.volume,initial)
  }
  e.step()
 }
 assert(e.first>1.3&&e.first<2.5); assert(worst<.025)
 console.log(h,'arrival',e.first,'lower m³',e.f.particles.filter(e.inBasin).length*e.f.unit,'max sampled relative display error',worst)
}
