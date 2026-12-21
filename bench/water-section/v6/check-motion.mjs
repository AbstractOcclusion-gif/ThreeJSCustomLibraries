import {experiment} from './experiment.mjs'
import {motionView} from './motion.mjs'
import {Worker} from 'node:worker_threads'
import {once} from 'node:events'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'

const html=readFileSync(process.argv[2]||'WaterKit-V6.6j.html','utf8')
const source=html.split('id="solverCode">')[1].split('</script>')[0]
const bridge=html.split('"use strict";\n').slice(1).join('"use strict";\n').split('// End of Creature bridge')[0]
const {Wormer}=await import('data:text/javascript;base64,'+Buffer.from(bridge+'\nexport {Wormer}').toString('base64'))
const worker=new Worker(`const self=global,{parentPort}=require('node:worker_threads')
self.postMessage=(m,list)=>parentPort.postMessage(m,list)
parentPort.on('message',data=>self.onmessage({data}))
`+source,{eval:true})
try{
 for(const family of ['Caterpillar','Worm','Snail study','Slug']){
  const model={...Wormer.factory(family),family}
  const e=experiment('creature',.16,model),rig=e.rig,motion=motionView(e)
  const {length,scale,dna}=model
  const anatomy={family,length,scale,dna:{organStation:dna.organStation,shellGrowth:dna.shellGrowth},radii:rig.spine.map(p=>p.r)}
  let init={scene:'creature',cell:.16,dt:e.f.dt,anatomy},buffer
  for(let i=0;i<32;i++){
   const commands=i===1?[['kick']]:i===9?[['dive']]:[]
   const grip=i===6?{index:1,x:4,y:3}:null
   worker.postMessage({init,cfg:{spring:0,drain:0},commands,steps:4,grip,buffer},buffer?[buffer]:[])
   init=undefined
   if(i===1)rig.kick()
   if(i===9)for(const p of rig.bodies)p.vy=-4
   rig.grip=grip?{...grip,node:rig.bodies[1]}:null
   const x=rig.spine[0].x
   motion.capture()
   for(let j=0;j<4;j++)e.step()
   const [s]=await once(worker,'message')
   buffer=s.points.buffer
   assert.equal(s.time,e.time)
   const original=rig.spine[0].x
   motion.begin(10,30)
   const mid=motion.sample(25)
   assert.equal(mid.rig.spine[0].x,(x+original)*.5)
   assert.equal(rig.spine[0].x,original)
   assert.equal(mid.f.volume,e.f.volume)
   assert.equal(motion.sample(41),e)
   assert.equal(s.pose.nodes.length,rig.bodies.length)
   rig.bodies.forEach((p,k)=>{
    assert.equal(s.pose.nodes[k].x,p.x)
    assert.equal(s.pose.nodes[k].y,p.y)
   })
   for(let k=0;k<e.f.particles.length;k++){
    assert.equal(s.points[4*k],Math.fround(e.f.particles[k].x))
    assert.equal(s.points[4*k+1],Math.fround(e.f.particles[k].y))
   }
  }
  console.log(family,'matched 128 ticks, including kick, grip and dive')
 }
}finally{await worker.terminate()}
const pool=experiment('dam',.2),motion=motionView(pool)
motion.capture();pool.breach();pool.step();motion.begin(0,20)
assert.equal(motion.sample(10),pool)
motion.capture();pool.spring.rate=3
for(let i=0;i<8;i++)pool.step()
assert.ok(pool.f.input>0)
motion.begin(0,20);assert.equal(motion.sample(10),pool)
