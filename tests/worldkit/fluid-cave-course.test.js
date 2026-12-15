import test from 'node:test';
import assert from 'node:assert/strict';
import {createWorldDocument,validateWorldDocument,readWorldDocument,writeWorldDocument} from '../../src/worldkit/document.js';
import {createWorldRuntime} from '../../src/worldkit/runtime.js';
import {createFluidCaveCourse,FLUID_CAVE_STAMPS} from '../../bench/world-creator/fluid-cave-course.js';
test('fluid course uses authoritative soil and one solver, retains water in new cave',()=>{
 const doc=createFluidCaveCourse(),r=createWorldRuntime(readWorldDocument(writeWorldDocument(doc))),initial=r.water.volume,f=r.experimentalFluid.fluid;
 assert(initial>0);assert.equal(r.drawParts.length,0);assert.equal(r.water,r.experimentalFluid);assert.equal(r.sample(2.6,-1.8).medium,'air');
 for(const p of FLUID_CAVE_STAMPS.tunnel)r.dig(...p);
 for(let i=0;i<480;i++)r.step(f.dt);
 const cave=f.particles.filter(p=>r.experimentalFluid.domain.toWorld(p.x,p.y)[0]>0).length*f.unit;
 assert(cave>initial*.1,'water should enter the previously dry cave');
 assert(Math.abs(r.water.balance)<1e-8);assert.equal(r.water.volume,initial);
 const p=f.particles[0],[x,y]=r.experimentalFluid.domain.toWorld(p.x,p.y),version=r.soil.version;
 assert.equal(r.fill(x,y,.4),false);assert.equal(r.soil.version,version);
 r.setBoundaryOpen('spring',true);for(let i=0;i<120;i++)r.step(f.dt);assert(r.water.ledger.input>0);assert(Math.abs(r.water.balance)<1e-8);
});
test('legacy remains default, unsupported experimental features are rejected',()=>{
 const legacy=createWorldRuntime(createWorldDocument());assert(!legacy.experimentalFluid);assert(legacy.drawParts.length>0);
 const d=createFluidCaveCourse();delete d.fluidAnchors.spring;assert.throws(()=>validateWorldDocument(d),/coordinates/);
});
