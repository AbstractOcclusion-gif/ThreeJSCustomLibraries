import {experiment} from './experiment.mjs'
import assert from 'node:assert/strict'
for(const h of [.16,.2,.125]){
 const e=experiment('bodies',h),a=e.rig.bodies[0]
 for(let i=0;i<420;i++){
  a.target=i<150?1.5:i<270?6:null
  e.step({gravity:9.8,density:300})
  assert(!e.f.particles.some(p=>e.f.blocked(p.x,p.y)))
  assert.equal(e.f.error,0)
 }
 console.log('drag',h,e.rig.rejected||0,a.y)
}
