// Opt-in adapter for the existing WorldKit signed soil and finite pond docs.
// This does not install a second solver in createWorldRuntime. The caller must
// choose ONE water backend, and route all terrain edits through this adapter.
import {Fluid} from '../water-section/experimental-fluid/fluid.js';
import {FluidDomain} from '../water-section/experimental-fluid/domain.js';
import {FluidEffects} from '../water-section/experimental-fluid/effects.js';
export const WORLD_FLUID_DEFAULTS=Object.freeze({maxCells:250000});
export function createExperimentalWorldFluid({doc,soil,bed,createSoil,anchors={}}){
 if(!doc||!soil?.valueAt||!bed?.bedAt||typeof createSoil!=='function')throw Error('World fluid needs authored doc, soil, bed and the existing createSoil factory');
 const {cell,thickness,gravity,digRadius}=doc.settings,[nx,ny]=soil.size,[left,bottom]=soil.origin,top=bottom+ny*cell;
 if(soil.cell!==cell||nx*ny>WORLD_FLUID_DEFAULTS.maxCells)throw Error('Unsupported fluid grid resolution');
 if(doc.water.some(w=>w.kind!=='basin'||w.ice?.frozen)||doc.links.length)throw Error('Experimental fluid currently supports finite ponds only: sea, reach, pipe, spill and frozen basins remain legacy');
 if(doc.boundaries.some(b=>!anchors[b.id]))throw Error('Explicit source/drain coordinates required for every boundary');
 const f=new Fluid(nx,ny,cell,thickness),domain=new FluidDomain(f,{left,top});f.gravity=gravity/cell;
 if(!domain.syncSoil(soil))throw Error('Initial soil synchronization failed');
 // The authored basin spans seed initial water, not walls or runtime owners.
 // Existing sky-facing bed semantics are preserved at initialization only.
 // Four equal-volume samples per cell quantize the initial volume.
 for(let j=1;j<ny-1;j++)for(let i=1;i<nx-1;i++)if(!f.solid[j*nx+i])for(let q=0;q<2;q++)for(let p=0;p<2;p++){
   const gx=i+.25+p*.5,gy=j+.25+q*.5,[x,y]=domain.toWorld(gx,gy);
   if(soil.valueAt(x,y)>0||y<bed.bedAt(x)||!doc.water.some(w=>x>=w.x[0]&&x<=w.x[1]&&y<w.level))continue;
   const r=domain.settings.particleRadius;if([[r,0],[-r,0],[0,r],[0,-r]].every(([dx,dy])=>!f.blocked(gx+dx,gy+dy)))f.add(gx,gy);
 }
 f.sealInitial();
 for(const b of doc.boundaries){const a=anchors[b.id];domain.addBoundary({id:b.id,kind:b.kind,x:a.x,y:a.y,radius:a.radius,rate:b.rate*b.open,enabled:b.open>0});}
 const effects=new FluidEffects(domain);
 function edit(kind,x,y,r=digRadius){
   // Preview with the same signed-field implementation; no second terrain
   // algorithm, and no mutations to authoritative soil on rejected fill.
   const candidate=createSoil({origin:[...soil.origin],size:[...soil.size],cell:soil.cell,heightAt:()=>bottom});
   candidate.field.set(soil.field);if(!candidate[kind](x,y,r))return false;
   if(!domain.syncSoil(candidate))return false;
   if(!soil[kind](x,y,r))throw Error('Authoritative terrain changed during fluid transaction');
   bed.refresh();return true;
 }
 const api={domain,fluid:f,effects,soil,bed,
   dig:(x,y,r)=>edit('dig',x,y,r),fill:(x,y,r)=>edit('fill',x,y,r),
   step(dt=f.dt){domain.step(dt);effects.step(dt);},
   sample(x,y,z=0){if(x<left||x>=left+nx*cell||y<bottom||y>=top||Math.abs(z)>thickness/2)return {medium:'outside',fraction:0,vx:0,vy:0};if(soil.isGround(x,y))return {medium:'ground',field:soil.valueAt(x,y),fraction:0,vx:0,vy:0};const s=domain.sample(x,y,z);return {...s,flow:s.vx,current:s.medium==='water'?[s.vx,s.vy,0]:null};},
   get ledger(){return domain.ledger;},
   get volume(){return f.volume;},get balance(){return f.error;},
   syncTerrain(){if(!domain.syncSoil(soil))throw Error('External terrain edit intersects liquid; use transactional fluid dig/fill');bed.refresh();}
 };
 return api;
}
