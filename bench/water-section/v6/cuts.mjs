import {experiment} from './experiment.mjs'
import {aperture} from './excavation.mjs'
import assert from 'node:assert/strict'
assert.equal(aperture(-1,3),.25)
assert.equal(aperture(1,-3),.75)
const flow=[]
for(const r of [.26,.46,.58]){
 const e=experiment('cave')
 e.drill(r)
 for(let i=0;i<480;i++){
  e.step()
  assert.equal(e.f.error,0)
  assert(e.f.particles.every(p=>!e.f.blocked(p.x,p.y)))
 }
 const vol=e.f.particles.filter(p=>p.x*e.f.cell>7).length*e.f.unit
 flow.push(vol);console.log('bore',r,'arrival',e.first,'volume',vol)
 assert(e.first>0&&vol>0)
}
assert(flow[0]<flow[1]&&flow[1]<flow[2])
const e=experiment('tank')
e.plug(6,.6,.85)
for(let i=0;i<240;i++){
 e.step()
 assert.equal(e.f.error,0)
 assert(e.f.particles.every(p=>!e.f.blocked(p.x,p.y)))
}
console.log(e.status,e.soil.valueAt(6,1.15))
assert(e.soil.isGround(6,1.15))
