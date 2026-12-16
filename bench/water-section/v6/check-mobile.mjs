import assert from 'node:assert/strict'
import {pacing} from './pacing.mjs'
import {experiment} from './experiment.mjs'
import {liquidField} from './volume.mjs'
const profile={value:'auto'},report={},meter=pacing(profile,{}, {},report)
const drive=(frames,ms)=>{
 for(let i=0;i<frames;i++)meter.sample(ms/1000,.5*ms/1000,3,7,.7,true)
}
drive(20,50)
assert.equal(meter.tier(),'eco')
drive(250,20)
assert.equal(meter.tier(),'mobile')
meter.start('creature')
drive(220,50)
assert.equal(meter.tier(),'mobile')
assert.match(report.textContent,/20.0 fps · p95 50.0 ms.*0.50× of 0.7×/)
profile.value='full'
drive(80,50)
assert.equal(meter.tier(),'full')
const pool={},e=experiment('falls',.16)
for(const depth of [4,6,8,16,4,4]){
 for(let i=0;i<20;i++)e.step()
 const a=liquidField(e.f,depth,pool)
 assert.deepEqual(a.data,liquidField(e.f,depth).data)
 assert.ok(Math.abs(a.volume/e.f.volume-1)<.01)
}
e.f.particles.length=0
assert.ok(liquidField(e.f,4,pool).data.every(x=>x===0))
