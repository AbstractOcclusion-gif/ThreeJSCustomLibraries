import assert from 'node:assert/strict'
import {createFlowCourse} from './flow-course.js'
import {createHeightProfile,validateWorldDocument} from '../../src/worldkit/document.js'
import {createExperimentalWorldFluid} from '../../src/worldkit/experimental-fluid-runtime.js'
import {createBedProfile,createSoil} from '../../src/water-section/soil.js'
import {worldSurface} from '../../src/water-section/v6/world-surface.mjs'
function scene(mode,rate=.4,out=rate){
 const doc={...createFlowCourse(mode,rate,out),fluidRest:'refined-rest'}
 validateWorldDocument(doc)
 const soil=createSoil({origin:[-6,-4],size:[60,40],cell:.2,heightAt:createHeightProfile(doc.terrain)})
 for(const d of doc.digs)soil.dig(...d)
 return createExperimentalWorldFluid({doc,soil,bed:createBedProfile(soil,4),createSoil,anchors:doc.fluidAnchors})
}
function advance(w,seconds){
 const f=w.fluid
 for(let i=0;i<seconds*120;i++){
  w.step()
  assert.ok(Math.abs(w.balance)<1e-8)
  if(i%30===0)for(const p of f.particles)assert(!f.blocked(p.x,p.y))
 }
}
for(const [input,output] of [[.4,.4],[.6,.2],[.2,.6],[.2,.02]]){
 const w=scene('deep',input,output),f=w.fluid
 const view=worldSurface(w.domain,w.effects)
 advance(w,4)
 assert(Math.abs(f.input-input*4)<f.unit+1e-8)
 assert(Math.abs(f.output-output*4)<f.unit+1e-8)
 const volume=f.volume
 w.setBoundaryOpen('spring',false)
 w.setBoundaryOpen('drain',false)
 advance(w,1)
 assert.equal(volume,f.volume)
 assert(view.geometry(view.surface()).positions.every(Number.isFinite))
 console.log('2.5 m deep, rates',input,output,'actual m³',f.input,f.output,'net',volume-f.initial)
}
const left=w=>w.fluid.particles.filter(p=>p.x<30).length
for(const mode of ['linked','reverse','plug']){
 const w=scene(mode),f=w.fluid,initial=left(w)
 if(mode==='plug'){
  advance(w,3)
  assert.equal(left(w),initial)
  assert(w.dig(0,-1.4,.43))
  assert.equal(left(w),initial)
 }
 let peak=0
 for(let i=0;i<32;i++){
  advance(w,.25)
  for(const p of f.particles)if(Math.abs(p.x-30)<1)peak=Math.max(peak,(mode==='reverse'?-1:1)*p.vx*f.cell)
 }
 const moved=(initial-left(w))*(mode==='reverse'?-1:1)
 assert(moved>100&&peak>.5&&f.volume===f.initial)
 console.log(mode,'net m³',moved*f.unit,'peak along tunnel m/s',peak,'rest',f.rest.stats.all)
}
// A dry, plugged source still has open points in its brush. A sink
// across a partition is in range of water but cannot draw through it.
{
 const w=scene('dry',.4),f=w.fluid
 const spring=w.domain.boundaries.get('spring')
 assert(w.fill(spring.x,spring.y,.26))
 spring.radius=.5
 advance(w,2)
 assert.equal(f.input,0)
 assert(w.dig(spring.x,spring.y,.4))
 advance(w,.25)
 assert(f.input>0&&f.input<=.1+f.unit)
 console.log('Unplugged, first quarter second m³',f.input)
}
{
 const w=scene('dry'),f=w.fluid
 w.setBoundaryOpen('spring',false)
 const drain=w.domain.boundaries.get('drain')
 Object.assign(drain,{x:-.4,y:2,radius:1})
 assert(w.fill(0,2,.25))
 assert(f.add(...w.domain.toGrid(.4,2)))
 f.sealInitial()
 w.domain.applyBoundaries(.1)
 assert.equal(f.output,0)
 assert(w.dig(0,2,.42))
 w.domain.applyBoundaries(.1)
 assert.equal(f.output,f.unit)
 assert.equal(w.balance,0)
 console.log('Partition blocked suction until excavation')
}
// A test-only proxy for the snail puzzle. Raise a two-cell shutter out
// of the passage in four increments, always away from the liquid. Use
// the domain transaction and close the pressure faces against the body.
// No terrain is excavated, no particle is pushed or teleported.
{
 const w=scene('linked'),{domain,fluid:f}=w
 const terrain=f.solid.slice(),initial=left(w)
 const x=f.nx/2,y=Math.round(domain.toGrid(0,-1.4)[1])
 function raise(rows){
  const mask=terrain.slice()
  for(let j=y-2;j<y+2-rows;j++)for(let i=x-1;i<=x;i++)mask[j*f.nx+i]=1
  assert(domain.setSolid(mask))
  f.refreshFaces(x-1,x+1,f.ny-y-2,f.ny-y+2)
  for(let j=y-2;j<y+2-rows;j++)for(let i=x-1;i<=x;i++){
   const k=j*f.nx+i
   f.openU[k+j]=f.openU[k+j+1]=f.openV[k]=f.openV[k+f.nx]=0
  }
  f.rest.wake()
 }
 raise(0)
 advance(w,2)
 assert.equal(left(w),initial)
 const head=f.pressure[y*f.nx+x-2]-f.pressure[y*f.nx+x+1]
 assert(head>0)
 for(let row=1;row<=4;row++){raise(row);advance(w,.1)}
 advance(w,6)
 assert.deepEqual(f.solid,terrain)
 assert.equal(f.initial,f.volume)
 assert(initial-left(w)>100)
 console.log('Movable shutter, pressure difference Pa',head*domain.settings.density*f.cell**2,'net m³',(initial-left(w))*f.unit)
}
// One slow port, no supply. Allow the last fractional tick and retain
// exactly the removed volume after an abrupt stop.
{
 const w=scene('deep',.4,.02),f=w.fluid
 w.setBoundaryOpen('spring',false)
 advance(w,4)
 w.step()
 assert(Math.abs(f.output-.08)<1e-8&&f.input===0)
 w.setBoundaryOpen('drain',false)
 const volume=f.volume
 advance(w,2)
 assert.equal(volume,f.volume)
 console.log('Slow drain m³',f.output,'balance',w.balance)
}
