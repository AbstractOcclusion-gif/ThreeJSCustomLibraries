import assert from 'node:assert/strict'
import {levelRestingField,sealPinholes} from '../../src/water-section/v6/world-surface.mjs'
import {poolSleep} from '../../src/water-section/v6/sleep.mjs'

// A quiet stepped pool beneath an active stream in the same X columns.
const w=30,h=26,field=new Float32Array(w*h).fill(-1)
const particles=[]
for(let i=3;i<26;i++){
 const top=i<14?13:16
 for(let j=top;j<=21;j++)field[j*w+i]=1
 for(let j=3;j<=6;j++)field[j*w+i]=1
 particles.push({x:i/2,y:9,vx:.1,vy:0},{x:i/2,y:2,vx:8,vy:0})
}
const fluid={particles,cell:.2,rest:{stats:{all:false}}}
const before=field.slice(),soil={isGround:()=>false}
const mask=levelRestingField(field,w,h,.1,{fluid,left:0,top:0},soil)
assert.deepEqual(field.slice(0,10*w),before.slice(0,10*w))
assert(!mask.slice(0,10*w).some(Boolean))
for(let i=3;i<26;i++){
 let k=10*w+i
 while(k<field.length&&field[k]<0)k+=w
 assert(mask[k])
 const y=Math.floor(k/w)-field[k]/(field[k]-field[k-w])
 assert(Math.abs(y-(11*12.5+12*15.5)/23)<1e-5)
}
// Pressure stencils have separate supports across this dry buffer.
const f={particles:[{x:2,y:2,vx:.04,vy:0},{x:12,y:2,vx:5,vy:0}],
 nx:16,ny:4,cell:.2,dt:1/120,pressure:new Float32Array(64),
 rho:new Float32Array(64),kind:new Uint8Array(64)}
const rest=poolSleep(f,{settleContacts:true})
let active
const domain={terrainVersion:0,step(){active=f.particles.length}}
for(let i=0;i<100;i++)rest.solve(domain,true)
assert.equal(active,1)
assert.equal(rest.stats.sleeping,1)
assert.equal(f.particles.length,2)
assert.equal(f.particles[1].vx,5)
domain.terrainVersion++
rest.solve(domain,true)
assert.equal(active,2)
console.log('Shared level, stacked stream, independent sleep and edit wake passed')

// Equally small footprints, one compact and one a thin moving stream.
const samples=new Float32Array(w*h).fill(-1),cache={}
for(let i=0;i<9;i++){
 samples[(3+Math.floor(i/3))*w+3+i%3]=1
 samples[12*w+3+i]=1
}
const drops=[{x:2,y:2,vx:1,vy:4},{x:3,y:6,vx:6,vy:0}]
const original=structuredClone(drops)
levelRestingField(samples,w,h,.1,{fluid:{...fluid,thickness:2,particles:drops},left:0,top:0},soil,cache)
assert.equal(cache.beads.length,1)
assert.ok(Number.isFinite(cache.beads[0].z))
assert.ok(samples[4*w+4]<0)
assert.ok(samples[12*w+6]>0)
assert.deepEqual(drops,original)
console.log('Detached droplet converted, thin stream and particle ledger preserved')

const wet=new Float32Array(100).fill(1)
for(const k of [22,23,32,33,66,17,8])wet[k]=-1
sealPinholes(wet,10,10,1,{left:0,top:10},{isGround:(x,y)=>x===6&&y===4})
for(const k of [22,23,32,33])assert.ok(wet[k]>0)
for(const k of [66,17,8])assert.equal(wet[k],-1)
console.log('Sealed enclosed pixels, retained rock and diagonal vent')
