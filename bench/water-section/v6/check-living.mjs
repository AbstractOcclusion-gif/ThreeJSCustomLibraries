import {experiment} from './experiment.mjs'
import assert from 'node:assert/strict'
for(const scene of ['tank','falls','feed']){
 const e=experiment(scene==='tank'?'tank':'falls'),{fx,f}=e
 if(scene==='feed')e.spring.rate=e.drain.rate=2
 let spray=0,bubbles=0,foam=0,wet=0,first=null
 for(let i=0;i<480;i++){
  e.step()
  if(fx.impacts&&!first)first=e.time
  assert(Math.abs(f.error)<1e-8)
  assert(fx.air.length<=220&&fx.spray.length<=fx.settings.particleLimit)
  for(const p of fx.air)assert(fx.mass[fx.index(p.x,p.y)]&&!f.blocked(p.x,p.y))
  spray=Math.max(spray,fx.spray.length)
  bubbles=Math.max(bubbles,fx.air.length)
  for(let k=0;k<fx.n;k++){
   foam=Math.max(foam,fx.foam[k])
   if(f.solid[k])wet=Math.max(wet,fx.wet[k])
  }
 }
 console.log(scene,{first,spray,bubbles,foam,wet,input:f.input,output:f.output,error:f.error})
 if(scene==='tank'){
  assert.equal(foam+spray+bubbles,0)
  const k=fx.mass.findIndex(m=>m>0)
  fx.foam[k]=1;fx.step(.01);assert(fx.foam[k]<1)
 }else{
  assert(spray&&bubbles&&foam>.1&&wet)
  if(scene==='falls')assert(first>.55)
  else assert(f.input>0&&f.output>0)
 }
}
// Compare with a solver-only replay at identical gravity.
const a=experiment('falls'),b=experiment('falls')
for(let i=0;i<240;i++){
 a.step();b.domain.step(); 
}
assert.deepEqual(a.f.particles,b.f.particles)
console.log('Liquid particle positions and velocities match the solver-only run')
