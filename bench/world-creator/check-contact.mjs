import assert from 'node:assert/strict'
import {createFlowCourse} from './flow-course.js'
import {createExperimentalWorldFluid} from '../../src/worldkit/experimental-fluid-runtime.js'
import {createSoil,createBedProfile} from '../../src/water-section/soil.js'
import {worldSurface} from '../../src/water-section/v6/world-surface.mjs'
import {Scene} from 'three'
import {createExperimentalFluidView} from '../../src/worldkit/three/experimental-fluid-view.js'

function empty(heightAt,digs=[]){
 const doc={...createFlowCourse('dry'),fluidRest:'refined-rest',water:[],boundaries:[]}
 const soil=createSoil({origin:[-6,-4],size:[60,40],cell:.2,heightAt})
 for(const disc of digs)soil.dig(...disc)
 return createExperimentalWorldFluid({doc,soil,bed:createBedProfile(soil,4),createSoil})
}
function launch(w,x,y,vx,vy){
 const f=w.fluid
 assert(f.add(...w.domain.toGrid(x,y),vx/f.cell,-vy/f.cell))
 f.sealInitial();w.effects.rebuild()
 return f.particles.at(-1)
}
// Mirrored shallow slopes, concave chutes and convex lips. Detachment
// is the first point beyond half a cell of vertical clearance.
const offsets=[]
for(const dir of [-1,1])for(const offset of [0,.05,.1,.15]){
 for(const profile of [x=>-.12*x,x=>Math.min(3,1.8*x*x)-1,x=>-Math.min(3,Math.max(0,x)**2)]){
  const bed=x=>profile(dir*x-offset)
  const w=empty(bed),p=launch(w,dir*offset,profile(0)+.07,dir*4,0)
  let detached
  for(let i=0;i<36;i++){
   w.step()
   const [x,y]=w.domain.toWorld(p.x,p.y)
   assert(!w.fluid.blocked(p.x,p.y)&&y>=bed(x)-1e-6)
   if(y-bed(x)>.1)detached??=x*dir-offset
  }
  if(profile(1)===-1){
   assert(detached>0&&detached<.45)
   offsets.push(detached)
  }
  assert.equal(w.balance,0)
 }
}
console.log('Convex detachment m',Math.min(...offsets),Math.max(...offsets))
// Adjacent drops across a thin overhang must stay separate. Both
// chambers share X. A stationary edit must replace the uploaded cut.
const digs=[]
for(const y of [0,1])for(let x=-2;x<=2;x+=.2)digs.push([x,y,.39])
const w=empty(()=>2,digs),f=w.fluid
for(const x of [-.04,.04])for(const y of [.23,.77])launch(w,x,y,0,-2)
const view=createExperimentalFluidView({domain:w.domain,scene:new Scene(),effects:w.effects})
const before=view.surface
assert(before.field[35*121+60]<0)
assert(w.dig(0,.5,.5))
view.update(0)
assert.notEqual(view.surface,before)
assert.equal(w.balance,0)
view.dispose()
// One isolated drop with no density crossing must still reach the view.
const open=empty(()=>-3),v=worldSurface(open.domain,open.effects)
launch(open,0,1,0,-2)
for(let i=0;i<48;i++){
 open.step()
 const s=v.surface()
 assert.equal(s.beads.length,1)
 assert.equal(s.front.length,0)
}
console.log('Stacked tunnels, edit at fixed time, isolated drop passed')
