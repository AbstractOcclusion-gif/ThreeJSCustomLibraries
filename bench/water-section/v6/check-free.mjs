import {experiment} from './experiment.mjs'
import assert from 'node:assert/strict'
export async function checkFree(creator){
 for(const name of ['beam','links','Caterpillar','Worm','Snail study','Slug']){
  const animal=!['beam','links'].includes(name)
  const e=experiment(animal?'creature':name,.16,animal?{family:name,...creator.factory(name)}:null)
  const {rig:r,f}=e,last=r.spine.at(-1),first=r.bodies[0]
  const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y)
  const length=distance(first,last)
  let spin=0,wet=0,stretch=0
  const start=performance.now()
  for(let i=0;i<480;i++){
   if(i===90)r.kick()
   if(i===220)r.grip={node:last,x:3.2,y:1.55}
   if(i===320)r.grip=null
   e.step()
   spin=Math.max(spin,Math.abs(r.roll));wet=Math.max(wet,r.wet)
   stretch=Math.max(stretch,distance(first,last)/length)
   assert(f.particles.every(p=>!f.blocked(p.x,p.y)))
   assert.equal(f.error,0)
   assert(r.bodies.every(p=>Number.isFinite(p.x+p.y)&&p.y>=.55+p.r&&p.y<=7.7-p.r))
  }
  console.log(name,{spin,wet,stretch,rejected:r.rejected||0,ms:(performance.now()-start)/480})
  assert(spin>.15&&wet>.35&&stretch<1.10)
 }
}
