import {experiment} from './experiment.mjs'
import assert from 'node:assert/strict'
for(const [cell,hz] of [[.16,120],[.2,96]]){
 const e=experiment('dam',cell),f=e.f
 f.dt=1/hz
 const initial=f.volume
 e.breach()
 const cost=[],transfer=[]
 for(let i=1;i<=hz*6;i++){
  const t=performance.now()
  e.step()
  cost.push(performance.now()-t)
  if(i%hz===0){
   assert.equal(f.volume,initial)
   assert.ok(f.particles.every(p=>Number.isFinite(p.x+p.y+p.vx+p.vy)&&!f.blocked(p.x,p.y)))
   transfer.push(+(f.particles.filter(p=>p.x*cell>6.5).length*f.unit).toFixed(2))
  }
 }
 assert.ok(e.first>.15&&e.first<.4)
 assert.ok(transfer[0]>0&&transfer[2]>transfer[0])
 console.log({cell,hz,arrival:e.first,initial,transfer,msPerSecond:cost.slice(hz).reduce((a,b)=>a+b)/5})
}
