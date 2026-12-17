import {Worker} from 'node:worker_threads'
import {readFileSync} from 'node:fs'
import {once} from 'node:events'
import assert from 'node:assert/strict'
import {experiment} from './experiment.mjs'
const html=readFileSync(process.argv[2]||'WaterKit-V6.6h.html','utf8')
const source=html.split('id="solverCode">')[1].split('</script>')[0]
const worker=new Worker(`const self=global,{parentPort}=require('node:worker_threads')
self.postMessage=(m,list)=>parentPort.postMessage(m,list)
parentPort.on('message',data=>self.onmessage({data}))
`+source,{eval:true})
try{
 const e=experiment('dam',.2),cfg={sleep:true,spring:0,drain:0}
 e.f.dt=1/96
 let currentGrid,gridBuffer,buffer,init={scene:'dam',cell:.2,dt:e.f.dt}
 for(let frame=0;frame<60;frame++){
  const commands=frame===20?[['breach']]:[]
  if(commands.length)e.breach()
  worker.postMessage({init,cfg,steps:6,commands,buffer,gridBuffer},[buffer,gridBuffer].filter(Boolean))
  init=undefined
  for(let n=0;n<6;n++)e.step(cfg)
  const [s]=await once(worker,'message')
  assert.equal(s.time,e.time)
  assert.equal(s.first,e.first)
  if(frame===19)assert.ok(s.stats.all)
  if(frame===20)assert.ok(s.terrain&&!s.stats.all)
  gridBuffer=currentGrid;currentGrid=s.fluid.pressure.buffer
  assert.deepEqual(s.fluid.pressure,e.f.pressure)
  assert.deepEqual(s.fluid.rho,e.f.rho)
  assert.deepEqual(s.fluid.kind,e.f.kind)
  assert.deepEqual(s.effects.foam,e.fx.foam)
  assert.deepEqual(s.effects.wet,e.fx.wet)
  buffer=s.points.buffer
  assert.equal(s.points.length,e.f.particles.length*4)
  for(let i=0;i<e.f.particles.length;i++){
   const p=e.f.particles[i]
   assert.equal(s.points[4*i],Math.fround(p.x))
   assert.equal(s.points[4*i+1],Math.fround(p.y))
  }
 }
 assert.ok(e.first)
 console.log('360 ticks matched across worker sleep, breach and transfer.')
}finally{await worker.terminate()}
