import assert from 'node:assert/strict'
import {relaxFreeSurface} from '../../src/water-section/v6/free-surface.mjs'

// A closed stencil conserves the sum of crossings and cannot move a
// separate level across a thin ridge, even with ambiguous component IDs.
const w=18,h=20,n=w*h,field=new Float32Array(n).fill(-1)
const cache={queue:new Int32Array(n),labels:new Int32Array(n)}
for(let i=1;i<w-1;i++)for(const row of [4,13]){
 const y=row-(i>=9?.75:row===4?.25:(i%2?.15:.85))
 for(let j=row-1;j<=row+2;j++){
  const k=j*w+i
  field[k]=j-y
  if(j>=row)cache.labels[k]=1
 }
}
const before=field.slice()
relaxFreeSurface(field,w,h,1,{top:h,left:0},{isGround:x=>x===8.5},cache,new Uint8Array(n))
assert.deepEqual(field.slice(0,10*w),before.slice(0,10*w))
function heads(a){
 let sum=0
 for(let i=1;i<9;i++){
  const k=13*w+i
  sum+=13-a[k]/(a[k]-a[k-w])
 }
 return sum
}
assert.ok(Math.abs(heads(before)-heads(field))<1e-5)
assert.ok(Math.abs(field[13*w+1]-field[13*w+2])<.3)
