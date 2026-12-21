import test from 'node:test';
import assert from 'node:assert/strict';
import {createRipples} from '../../src/water/ripples.js';
import {SECTION_RIPPLES,sectionRippleOptions} from '../../src/worldkit/three/ripple-profile.js';
test('enhanced section profile has stable metric propagation on the supported grid sizes',()=>{
 for(const cell of [.05,.1,.2,1]){const p=sectionRippleOptions(cell,'enhanced');assert(p.waveCoefficient<=.36+1e-12);assert(Math.abs(Math.sqrt(p.waveCoefficient)*60*cell*p.substeps-SECTION_RIPPLES.speed)<1e-9);}
 assert.deepEqual(sectionRippleOptions(.1),{});
});
test('metric splash reaches the whole disc and damped waves remain bounded',()=>{
 const cell=.1,options={origin:[-3.05,-3.05],size:[61,61],cell};
 const legacy=createRipples(options),enhanced=createRipples({...options,...sectionRippleOptions(cell,'enhanced')});
 try{for(const r of [legacy,enhanced]){r.mask(()=>true);r.splash(0,0,1);r.update(1/60);}
 assert(Math.abs(enhanced.heightAt(.4,0))>1e-5,'metric stamp reaches outside legacy three-cell footprint');
 assert(Math.abs(legacy.heightAt(.4,0))<1e-6);
 for(let i=0;i<120;i++){if(i%3===0)enhanced.splash(0,0,2);enhanced.update(1/60);}
 assert(enhanced.texture.image.data.every(v=>Number.isFinite(v)&&Math.abs(v)<=SECTION_RIPPLES.maxAmplitude+1e-6));
 enhanced.clear();assert.equal(enhanced.active,false);
 enhanced.splash(0,0,.7);for(let i=0;i<420;i++)enhanced.update(1/60);assert(enhanced.active);
 for(let i=0;i<180;i++)enhanced.update(1/60);assert.equal(enhanced.active,false);
 }finally{legacy.dispose();enhanced.dispose();}
});

test('enhanced wave travels beyond the initial splash instead of losing velocity to float rounding',()=>{const r=createRipples({origin:[-3.05,-3.05],size:[61,61],cell:.1,...sectionRippleOptions(.1,'enhanced')});try{r.mask(()=>true);r.splash(0,0,.72);r.update(1/60);assert(Math.abs(r.heightAt(1,0))<1e-8);let peak=0;for(let i=0;i<60;i++){r.update(1/60);peak=Math.max(peak,Math.abs(r.heightAt(1,0)));}assert(peak>.005,'wave must propagate beyond the initial disc');}finally{r.dispose();}});
