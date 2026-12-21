import {mobileSuite} from './mobile-suite.mjs'
import {surfaceWaves} from './ripples.mjs'
import {experiment} from './experiment.mjs'
import assert from 'node:assert/strict'
const ids={},ui=id=>ids[id]??={}
let begins=0,events=0,ends=0
const suite=mobileSuite(ui,()=>begins++,()=>events++,()=>ends++,true)
suite.start(5,{})
for(let i=0;i<25*600;i++)suite.record({ms:20,advance:.014,target:.7,submit:5,physics:4,hz:120,scale:.8,error:0})
assert.deepEqual([begins,events,ends],[25,25,1])
assert.equal(suite.active,false)
for(const row of suite.report.results){
 assert.equal(row.p95,20);assert.equal(row.fps,50)
 assert.equal(row.achieved,.7);assert.equal(row.ticksPerSecond,84)
}
suite.start(1,{});suite.stop();assert.equal(suite.report.results.length,0)
const e=experiment('tank',.16),waves=surfaceWaves(),initial=e.f.volume
assert.ok(!waves.emit(e,3,7,.8))
for(let i=0;i<9;i++)assert.ok(waves.emit(e,3,3.2,.8))
assert.equal(waves.update(e,true).length,4)
for(let i=0;i<162;i++)e.step({sleep:true})
assert.equal(waves.update(e,true).length,0)
assert.equal(e.f.volume,initial)
const dam=experiment('dam',.16)
waves.emit(dam,5,5.4,.8)
assert.ok(waves.update(dam,true)[0].right<6)
dam.breach();assert.equal(waves.update(dam,true).length,0)
console.log('25 timed windows, cancellation, ripple lifetime, occlusion and conservation passed')
