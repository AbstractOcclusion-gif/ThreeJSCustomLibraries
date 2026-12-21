import assert from 'node:assert/strict'
import {experiment} from './experiment.mjs'
import {contour} from './contour.mjs'
import {diffuse} from './viscosity.mjs'
for(const [a,b,ac] of [[2,-1,true],[1,-2,false],[-2,1,true],[-1,2,false]]){
 const mesh=contour({field:[a,b,b,a],size:[1,1],cell:1})
 assert.equal(mesh.flags[0].ac,ac)
 assert.equal(mesh.edges.length,2)
 for(const edge of mesh.edges)assert(mesh.faces.some(face=>edge.every(pt=>face.includes(pt))))
}
for(const scene of ['cave','tank','dam','vessels']){
 const e=experiment(scene),f=e.f
 const advance=n=>{for(let i=0;i<n;i++){
  e.step()
  assert(Math.abs(f.error)<1e-8)
  for(const p of f.particles)assert(!f.blocked(p.x,p.y))
 }}
 advance(60)
 assert.equal(e.first,null)
 const pos=e.domain.toWorld(f.particles[0].x,f.particles[0].y),before=e.soil.field.slice()
 assert(!e.edit(...pos,.65,true));assert.deepEqual(before,e.soil.field)
 if(scene!=='tank')e.breach()
 const momentum=()=>f.particles.reduce((s,p)=>s+p.vx,0),m=momentum()
 diffuse(e.domain,.2);assert(Math.abs(momentum()-m)<1e-8)
 advance(240)
 if(scene==='cave'||scene==='dam')assert(e.first>.5&&e.first<2.5)
 console.log(scene,e.first,f.error)
 if(scene==='tank'){
  e.spring.rate=e.drain.rate=.8;advance(60)
  assert(f.input>0&&f.output>0)
 }
}
import {createSoil} from '../../../src/water-section/soil.js'
// A tangent edit at the boundary can change only one positive node to zero.
const tangent=createSoil({size:[2,2],cell:1,origin:[0,0],heightAt:()=>.1})
const changed=tangent.dig(-1,0,1)
console.log('Legacy tangent edit',changed,tangent.field[0],tangent.version)
assert.equal(tangent.field[0],0)
