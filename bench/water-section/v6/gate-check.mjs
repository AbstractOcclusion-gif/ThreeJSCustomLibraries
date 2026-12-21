import {flume} from './gates.mjs'
import assert from 'node:assert/strict'
for(const nz of [1,4,8])for(const options of [{offset:true,cross:true},{offset:true,cross:false},{offset:false,cross:false}]){
 const tank=flume(nz),start=performance.now()
 for(let i=0;i<480;i++){
  tank.step(options)
  assert(Math.abs(tank.snapshot().error)<1e-9)
  assert(tank.fill.every(v=>v>=-1e-12&&v<=1+1e-12))
 }
 const s=tank.snapshot()
 console.log(nz,options,s.arrival,s.downstream,s.across,(performance.now()-start)/480)
 if(nz>1&&options.offset&&!options.cross)assert.equal(s.downstream,0)
 else assert(s.downstream>.01)
}
