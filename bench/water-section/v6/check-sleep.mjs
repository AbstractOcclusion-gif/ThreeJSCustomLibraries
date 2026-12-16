import {experiment} from './experiment.mjs'
import assert from 'node:assert/strict'
for(const scene of ['tank','dam','vessels','cave']){
 const e=experiment(scene,.16),f=e.f,initial=f.volume
 const step=(n,opts={})=>{while(n--)e.step({sleep:true,...opts})}
 step(145)
 console.log(scene,e.rest.stats)
 assert.ok(e.rest.stats.all)
 const positions=structuredClone(f.particles)
 step(60)
 assert.deepEqual(f.particles,positions)
 if(scene==='vessels'){
  e.rest.wake()
  for(let i=0;i<130;i++){
   f.particles[0].vx=.1
   step(1)
  }
  console.log('partial',e.rest.stats)
  assert.equal(e.rest.stats.sleeping,1)
  assert.equal(f.volume,initial)
 }
 if(scene==='tank'){
  step(1,{gravity:6});assert.ok(!e.rest.stats.all)
  step(140);e.spring.rate=1;step(15);assert.ok(f.input>0&&!e.rest.stats.all)
 }else{
  e.breach();step(1);assert.equal(e.rest.stats.sleeping,0)
  step(270);assert.equal(f.volume,initial)
  if(scene!=='vessels')assert.ok(e.first)
 }
 assert.ok(Math.abs(f.error)<1e-8)
}
