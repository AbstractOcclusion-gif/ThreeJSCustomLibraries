import assert from 'node:assert/strict'
import {worldSurface} from '../../src/water-section/v6/world-surface.mjs'
import {surfaceHistory} from '../../src/worldkit/three/surface-history.js'
import {triangulateSurface} from '../../src/water-section/experimental-fluid/surface.js'

const f={cell:.2,nx:10,ny:10,thickness:2,time:0,rest:{stats:{all:false}},soil:{isGround:()=>false}}
const domain={fluid:f,left:0,top:2,terrainVersion:0}
const view=worldSurface(domain,{index:()=>-1})
const history=surfaceHistory(domain)
function target(positions,normals){
 const attribute=array=>({array,updateRanges:[],addUpdateRange(start,count){this.updateRanges.push({start,count})}})
 return {geometry:{attributes:{position:attribute(positions),normal:attribute(normals)}}}
}
function frame(level,dt=.05){
 f.time+=dt
 const field=Float32Array.from({length:21*21},(_,k)=>{
  const x=k%21,j=Math.floor(k/21)
  return Math.min(x-2.5,17.5-x,j-level,17.5-j)
 })
 const s=triangulateSurface(field,21,21,2),mesh=view.geometry(s)
 const {positions:p,normals:n,capLength:c}=mesh
 const cut=target(p.slice(0,c),n.slice(0,c)),shell=target(p.slice(c),n.slice(c))
 history.capture(mesh,s)
 const sample=(dt,exact=false)=>{
  history.advance(dt,cut,shell)
  const a=cut.geometry.attributes.position.array,b=shell.geometry.attributes.position.array
  function height(vertices){
   let y=-Infinity
   for(let i=0;i<vertices.length;i+=3){
    if(vertices[i]===1&&vertices[i+2]===1)y=Math.max(y,vertices[i+1])
   }
   return y
  }
  assert.equal(height(a),height(b))
  if(exact){assert.deepEqual(a,p.slice(0,c));assert.deepEqual(b,p.slice(c))}
  assert.ok(shell.geometry.attributes.normal.array.every(Number.isFinite))
  return height(a)
 }
 return sample
}
const original=frame(8.35)(.025),next=frame(8.45)
const half=next(.025),end=next(.025,true)
assert.ok(original>half&&half>end)
assert.equal(end,Math.fround(1.155))
frame(10.2)(.01,true) // fast front
domain.terrainVersion++
frame(10.15)(.01,true) // dig or fill
frame(10.1,.2)(.01,true) // stale snapshot
f.rest.stats.all=true
frame(10.05)(.01,true) // exact sleep
console.log('Interpolated seams, large motion, version invalidation, long gap and sleep passed')
