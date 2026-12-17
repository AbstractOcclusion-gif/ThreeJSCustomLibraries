import assert from 'node:assert/strict'
import {createFlowCourse} from './flow-course.js'
import {createExperimentalWorldFluid} from '../../src/worldkit/experimental-fluid-runtime.js'
import {createBedProfile,createSoil} from '../../src/water-section/soil.js'
import {createHeightProfile,validateWorldDocument} from '../../src/worldkit/document.js'
import {worldSurface} from '../../src/water-section/v6/world-surface.mjs'

function trial(floor,narrow=false){
 const doc={...createFlowCourse('puddles'),fluidRest:'refined-rest'}
 const {cell}=doc.settings
 if(floor!==undefined){
  doc.terrain=narrow?[[-6,-.4],[-.6,-.4],[-.2,floor],[.2,floor],[.6,-.4],[6,-.4]]:
   [[-6,1],[-4,floor],[4,floor],[6,1]]
  for(const w of doc.water)w.level=-2
 }
 validateWorldDocument(doc)
 const soil=createSoil({origin:[-6,-4],size:[60,40],cell,heightAt:createHeightProfile(doc.terrain)})
 const water=createExperimentalWorldFluid({doc,soil,bed:createBedProfile(soil,4),createSoil,anchors:doc.fluidAnchors})
 const view=worldSurface(water.domain,water.effects)
 return {water,view,f:water.fluid}
}

// Integrate the actual cut, including both tapered ends. All distances in metres.
function measure(view,f,floor){
 const s=view.surface(),a=s.front
 assert.equal(s.beads.length,0)
 let area=0,patches=0,right=-Infinity
 for(let k=0;k<a.length;k+=6){
  const doubled=(a[k+2]-a[k])*(a[k+5]-a[k+1])-(a[k+4]-a[k])*(a[k+3]-a[k+1])
  assert.ok(doubled>0)
  area+=doubled*f.cell*f.cell/2
  if(a[k]>right)patches++
  right=a[k+2]
  assert.ok(Math.abs(4-a[k+5]*f.cell-floor)<1e-5)
 }
 assert.ok(Math.abs(area*f.thickness-f.volume)<1e-5)
 const mesh=view.geometry(s)
 assert.ok(mesh.positions.every(Number.isFinite)&&mesh.normals.every(Number.isFinite))
 return patches
}

// One cell is 20 cm high. Shift the floor through the 10 cm surface grid.
let trials=0
for(const offset of [0,.025,.05,.075,.10,-.08,-.05,-.02]){
 for(const narrow of [false,true])for(const n of [1,2,3,4,5,6,8,10,12,16,24,32]){
  if(narrow&&n>6)break
  const floor=-1+offset,{water,view,f}=trial(floor,narrow)
  const width=Math.ceil(Math.sqrt(n))
  for(let i=0;i<n;i++)assert.ok(f.add(30.25+((i%width)-width*.5)*.5,20.25-Math.floor(i/width)*.5))
  f.sealInitial()
  water.effects.rebuild()
  assert.equal(view.surface().puddleStart,undefined)
  for(let t=0;t<960&&!f.rest.stats.all;t++)water.step()
  assert.ok(measure(view,f,floor)>0)
  assert.equal(f.particles.length,n)
  assert.equal(water.balance,0)
  trials++
 }
}
console.log('Shallow volume and floor contact passed',trials)

const {water,view,f}=trial()
for(let tick=0;tick<600;tick++){
 if(tick%6===0)assert.equal(measure(view,f,-.96),3)
 water.step()
}
assert.ok(f.rest.stats.all)
const rest=view.surface().front
for(let tick=0;tick<240;tick++)water.step()
assert.deepEqual(view.surface().front,rest)
assert.ok(water.dig(0,-1,.54))
assert.ok(!f.rest.stats.all)
const cut=view.surface()
assert.ok(cut.puddleStart<cut.edges.length)
for(let i=cut.puddleStart;i<cut.edges.length;i+=4)assert.ok(Math.abs(cut.edges[i]-30)>1)
for(let tick=0;tick<120;tick++)water.step()
assert.ok(f.particles.some(p=>p.y>25.5))
assert.equal(water.balance,0)
console.log('Three separate puddles, stable sleep and excavation passed')

// Inspect the ledger particles, independently of the visible film.
// Two drops used to freeze 198 mm above the floor in this notch.
{
 const {water,f}=trial(-1,true)
 for(const x of [29.75,30.25])assert.ok(f.add(x,20.25))
 f.sealInitial();water.effects.rebuild()
 for(let tick=0;tick<600&&!f.rest.stats.all;tick++)water.step()
 assert.ok(f.rest.stats.all)
 const gaps=f.particles.map(p=>5-p.y*f.cell)
 assert.ok(gaps.every(d=>d>0&&d<=.035))
 assert.ok(water.dig(0,-1,.54))
 assert.ok(!f.rest.stats.all)
 for(let tick=0;tick<180;tick++)water.step()
 assert.ok(f.particles.every(p=>p.y>26))
 assert.equal(water.balance,0)
 console.log('Pocket centre clearance in mm',gaps.map(d=>Math.round(d*1000)))
}
