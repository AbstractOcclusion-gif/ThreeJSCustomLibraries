import assert from 'node:assert/strict'
import {waveMap} from './surface-wave.mjs'
const {pixels,w,h,update}=waveMap()
assert.equal(pixels.length,w*h*4)
let previous
for(const t of [0,.03,1,7,82]){
 assert.ok(update(t))
 assert.equal(update(t),false)
 if(previous)assert.notDeepEqual(previous,pixels)
 previous=pixels.slice()
 let error=0,count=0,sum=0
 for(let y=1;y<h-1;y++)for(let x=1;x<w-1;x++){
  const i=4*(y*w+x),height=(pixels[i]-128)/3000
  assert.ok(Math.abs(height)<.04)
  sum+=height
  for(const [offset,step,channel] of [[4,12/w,1],[4*w,1.6/h,2]]){
   const slope=(pixels[i+offset]-pixels[i-offset])/(6000*step)
   error+=(slope-(pixels[i+channel]-128)/360)**2
   count++
  }
 }
 assert.ok(Math.sqrt(error/count)<.015)
 assert.ok(Math.abs(2*sum/count)<.002)
}
console.log('Wave height, gradients, evolution and pause passed')
