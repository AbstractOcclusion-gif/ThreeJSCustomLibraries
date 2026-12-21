import assert from 'node:assert/strict'
import {poolSpans} from '../../src/worldkit/three/resting-pools.js'

// Two vertically stacked pools and a separate pond beyond a dry gap.
const width=40,height=28,field=new Float32Array(width*height).fill(-1)
for(const [a,b,y,bottom] of [[2,17,5,11],[2,17,17,23],[22,36,5,12]]){
 for(let j=y;j<=bottom;j++)for(let i=a;i<=b;i++)field[j*width+i]=1
}
const domain={left:-2,top:2,fluid:{cell:.2}}
const surface={field,width,height,detail:2}
const dry={isGround:()=>false}
const pools=poolSpans(surface,domain,dry)
assert.equal(pools.length,3)
const vertical=pools.filter(b=>b.x[0]<-1)
assert.equal(vertical.length,2)
assert.ok(Math.abs(vertical[0].level-vertical[1].level)>1)
assert.ok(vertical.every(b=>b.bedAt(-1)<b.level))
assert.ok(pools.every(b=>b.x[1]<0||b.x[0]>0))
assert.equal(poolSpans(surface,domain,{isGround:()=>true}).length,0)
console.log('Stacked levels, dry separation and rock clearance passed')

// A stroke below the ripple band must not wake the solver or rebuild the
// ribbon. Check the controller against the same interface used by workers.
import {caveBall} from './cave-ball.js'
let strokes=0
const water={fluid:{time:0},soil:{valueAt:()=>-1},pools:{
 swim(){strokes++;return true}
},sample:()=>({fraction:1,vx:0,vy:0})}
const swimmer=caveBall({experimentalFluid:water,soil:water.soil,splash:()=>assert.fail('physical splash')},
 {settings:{gravity:9.81,thickness:2,digRadius:.43},bounds:{x:[-6,6],y:[-4,4]}},()=>{},()=>false)
for(let i=0;i<60;i++){
 water.fluid.time+=1/30
 swimmer.advance({x:0,y:-1})
}
assert.ok(strokes>1)
console.log('Swimmer entry and underwater strokes routed to the hybrid surface')
