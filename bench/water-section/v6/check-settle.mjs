import {experiment} from './experiment.mjs'
import assert from 'node:assert/strict'
for(const drag of [0,.65]){
 const e=experiment('dam',.16),f=e.f
 e.breach()
 const rms=()=>f.cell*Math.sqrt(f.particles.reduce((v,p)=>v+p.vx**2+p.vy**2,0)/f.particles.length)
 for(let tick=1;tick<=2400;tick++){
  e.step({sleep:true,drag})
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
  e.spring.rate=.8;e.step({sleep:true,drag})
  assert.ok(!e.rest.stats.all)
 }
 assert.ok(Math.abs(f.error)<1e-8)
}
