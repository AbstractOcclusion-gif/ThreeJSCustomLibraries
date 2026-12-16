import {experiment} from './experiment.mjs'
import {fraction} from './bodies.mjs'
import assert from 'node:assert/strict'
assert.equal(fraction(3,1,3),.5)
assert.equal(fraction(3,1,2),0)
assert.equal(fraction(3,1,4),1)
for(const h of [.16,.2,.125]){
 for(const scene of ['snail','bodies']){
  const e=experiment(scene,h),r=e.rig
  const density=h===.2?620:h===.125?330:460
  const [a,b]=r.bodies
  let level=0,wet=0,expected=0
  for(let i=0;i<840;i++){
   if(r.gate&&i>=120&&!r.release)e.spring.rate=3
   else e.spring.rate=0
   e.step({density})
   assert(Math.abs(e.f.error)<1e-8)
   assert(!e.f.particles.some(p=>e.f.blocked(p.x,p.y)))
   if(r.latched)assert(!e.f.particles.some(p=>p.x*h>6.7))
   if(i>=720){level+=r.level/120;wet+=a.wet/120;expected+=r.expected/120}
  }
  console.log(scene,h,r.rejected||0,r.release,r.releaseHead,wet,level-r.initial,expected)
  if(r.gate){
   assert(r.release>1&&r.releaseHead>=16&&a.x>7)
   assert(e.f.particles.some(p=>p.x*h>7))
  }else{
   assert(Math.abs(wet-density/1000)<.05)
   assert(b.wet>.99)
   assert(Math.abs(level-r.initial-expected)<h)
  }
 }
}
