import assert from 'node:assert/strict'
import {createFluidCaveCourse,FLUID_CAVE_STAMPS} from './fluid-cave-course.js'
import {createExperimentalWorldFluid} from '../../src/worldkit/experimental-fluid-runtime.js'
import {createBedProfile,createSoil} from '../../src/water-section/soil.js'
import {createHeightProfile} from '../../src/worldkit/document.js'
import {worldSurface} from '../../src/water-section/v6/world-surface.mjs'

const doc=createFluidCaveCourse(),{cell}=doc.settings
const [[left,right],[bottom,top]]=[doc.bounds.x,doc.bounds.y]
const soil=createSoil({origin:[left,bottom],size:[(right-left)/cell,(top-bottom)/cell],cell,heightAt:createHeightProfile(doc.terrain)})
for(const stamp of doc.digs)soil.dig(...stamp)
const water=createExperimentalWorldFluid({doc,soil,bed:createBedProfile(soil,top),createSoil,anchors:doc.fluidAnchors})
const {domain,fluid:f,effects}=water,view=worldSurface(domain,effects)
const lower=()=>f.particles.filter(p=>p.x*cell+left>.6&&top-p.y*cell<-.7).length
function advance(ticks){
 for(let i=0;i<ticks;i++)water.step(1/120)
 assert.ok(Math.abs(water.balance)<1e-8)
 const mesh=view.geometry(view.surface())
 assert.ok(mesh.positions.length>0&&mesh.positions.every(Number.isFinite)&&mesh.normals.every(Number.isFinite))
}
advance(180)
assert.ok(f.rest.stats.all)
const original=soil.field.slice()
assert.equal(water.fill(-3.6,.9,.42),false)
assert.deepEqual(soil.field,original)
for(const stamp of FLUID_CAVE_STAMPS.tunnel)water.dig(...stamp)
assert.equal(lower(),0)
advance(60);assert.equal(lower(),0)
advance(420);assert.ok(lower()>0)
for(const stamp of FLUID_CAVE_STAMPS.skylight)water.dig(...stamp)
for(const id of ['spring','drain']){
 const b=domain.boundaries.get(id)
 b.enabled=true;b.rate=doc.boundaries.find(x=>x.id===id).rate
 advance(240);b.enabled=false
 assert.ok(b.volume>0)
}
console.log('V6.7 cave passed',water.ledger)
