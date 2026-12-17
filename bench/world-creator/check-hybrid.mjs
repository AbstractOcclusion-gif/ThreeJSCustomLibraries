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
