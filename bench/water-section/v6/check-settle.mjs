import {liquidField} from './volume.mjs'
import {experiment} from './experiment.mjs'
import assert from 'node:assert/strict'
for(const drag of [0,.65]){
 const e=experiment('dam',.16),f=e.f
 e.breach()
 let sleptAt
 const rms=()=>f.cell*Math.sqrt(f.particles.reduce((v,p)=>v+p.vx**2+p.vy**2,0)/f.particles.length)
 for(let tick=1;tick<=2400;tick++){
  e.step({sleep:true,drag})
  if(e.rest.stats.all)sleptAt??=e.time
  if(tick===1200){
   console.log({drag,arrival:e.first,rms10:rms(),error:f.error})
   assert.ok(e.first>0&&e.first<1)
   if(!drag)break
   assert.ok(rms()<.16)
  }
 }
 if(drag){
  console.log({sleep:e.rest.stats.all,rms20:rms()})
  assert.ok(e.rest.stats.all)
  console.log({sleptAt});assert.ok(sleptAt<10)
  const field=liquidField(f,6)
  assert.ok(Math.abs(field.volume/f.volume-1)<.01)
  for(const start of [12,90]){
   const heights=[]
   for(let i=start;i<start+42;i++){
    let j=0
    while(j<field.h&&field.data[i+j*field.w]<field.threshold)j++
    assert.ok(j<field.h);heights.push(j)
   }
   assert.equal(Math.max(...heights),Math.min(...heights))
  }
  e.spring.rate=.8;e.step({sleep:true,drag})
  if(e.rest.stats.all)sleptAt??=e.time
  assert.ok(!e.rest.stats.all)
 }
 assert.ok(Math.abs(f.error)<1e-8)
}
