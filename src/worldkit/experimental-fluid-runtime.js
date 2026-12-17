import {freeFlight} from '../water-section/v6/flight.mjs';
import {spillFlow} from '../water-section/v6/spill-flow.mjs';
import {surfaceKick} from '../water-section/v6/impact.mjs';
// Opt-in adapter for the existing WorldKit signed soil and finite pond docs.
// This does not install a second solver in createWorldRuntime. The caller must
// choose ONE water backend, and route all terrain edits through this adapter.
import {TerrainFluid} from '../water-section/v6/excavation.mjs';
import {projector} from '../water-section/v6/pressure.mjs';
import {poolSleep} from '../water-section/v6/sleep.mjs';
import {poolDrag} from '../water-section/v6/settling.mjs';
import {FluidDomain} from '../water-section/experimental-fluid/domain.js';
import {Whitewater} from '../water-section/v6/whitewater.mjs';
export const WORLD_FLUID_DEFAULTS=Object.freeze({maxCells:250000,drag:.65});
// Opt-in rest policies, chosen by doc.fluidRest. 'legacy' is the documented baseline.
export const WORLD_FLUID_REST=Object.freeze(['legacy','refined-rest']);
export function createExperimentalWorldFluid({doc,soil,bed,createSoil,anchors={}}){
 if(!doc||!soil?.valueAt||!bed?.bedAt||typeof createSoil!=='function')throw Error('World fluid needs authored doc, soil, bed and the existing createSoil factory');
 const {cell,thickness,gravity,digRadius}=doc.settings,[nx,ny]=soil.size,[left,bottom]=soil.origin,top=bottom+ny*cell;
 if(soil.cell!==cell||nx*ny>WORLD_FLUID_DEFAULTS.maxCells)throw Error('Unsupported fluid grid resolution');
 if(doc.water.some(w=>w.kind!=='basin'||w.ice?.frozen)||doc.links.length)throw Error('Experimental fluid currently supports finite ponds only: sea, reach, pipe, spill and frozen basins remain legacy');
 if(doc.boundaries.some(b=>!anchors[b.id]))throw Error('Explicit source/drain coordinates required for every boundary');
 const restPolicy=doc.fluidRest??'legacy';
 if(!WORLD_FLUID_REST.includes(restPolicy))throw Error('Unknown fluid rest policy '+restPolicy);
 const f=new TerrainFluid(nx,ny,cell,thickness),domain=new FluidDomain(f,{left,top});f.gravity=gravity/cell;
 if(restPolicy==='refined-rest')f.freeFlight=freeFlight;
 f.attach(soil);f.project=projector({relax:restPolicy==='refined-rest'});
 const rest=poolSleep(f,{settleContacts:true}),fixed=f.dt;
 f.rest=rest;f.time=0;f.restPolicy=restPolicy;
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
 const effects=new Whitewater(domain);
 const spill=restPolicy==='refined-rest'?spillFlow(domain,soil):null;
 const damp=poolDrag(f,restPolicy==='refined-rest'?effects:null);
 function edit(kind,x,y,r=digRadius){
   // Preview with the same signed-field implementation; no second terrain
   // algorithm, and no mutations to authoritative soil on rejected fill.
   const candidate=createSoil({origin:[...soil.origin],size:[...soil.size],cell:soil.cell,heightAt:()=>bottom});
   candidate.field.set(soil.field);if(!candidate[kind](x,y,r))return false;
   if(kind==='fill'){
    const pad=domain.settings.particleRadius;
    for(const p of f.particles)for(const [dx,dy] of [[0,0],[pad,0],[-pad,0],[0,pad],[0,-pad]]){
     if(candidate.isGround(...domain.toWorld(p.x+dx,p.y+dy)))return false;
    }
   }
   if(!domain.syncSoil(candidate))return false;
   if(!soil[kind](x,y,r))throw Error('Authoritative terrain changed during fluid transaction');
   const i=(x-left)/cell,j=(y-bottom)/cell,reach=r/cell+2;
   f.refreshFaces(Math.max(0,Math.floor(i-reach)),Math.min(nx,Math.ceil(i+reach)),Math.max(0,Math.floor(j-reach)),Math.min(ny,Math.ceil(j+reach)));
   spill?.edit(x,y,r);rest.wake();bed.refresh();return true;
 }
 let effectTime=0;
 const api={domain,fluid:f,effects,soil,bed,restPolicy,
   dig:(x,y,r)=>edit('dig',x,y,r),fill:(x,y,r)=>edit('fill',x,y,r),
      setBoundaryOpen(id,open){const authored=doc.boundaries.find(b=>b.id===id),b=domain.boundaries.get(id);if(!authored||!b)throw Error('Unknown fluid boundary '+id);b.rate=authored.rate;b.enabled=!!open;b.carry=0;return b.enabled;},
   splash(x,y,strength=1){
    if(![x,y,strength].every(Number.isFinite)||strength<=0)return false;
    const [gx,gy]=domain.toGrid(x,y);
    return surfaceKick(f,effects,gx,gy,strength);
   },
   step(dt=fixed){
    if(!Number.isFinite(dt)||dt<=0||dt>1/30)throw Error('Invalid fluid timestep');
    const steps=Math.ceil(dt/fixed),h=dt/steps;
    let closed=true;
    for(const b of domain.boundaries.values())if(b.enabled&&b.rate>0)closed=false;
    f.dt=h;
    try{
     for(let i=0;i<steps;i++){
      if(!rest.stats.all||!closed)damp(h,WORLD_FLUID_DEFAULTS.drag,closed);
      if(!rest.stats.all||!closed)spill?.step(h);
      rest.solve(domain,closed);
      // Keep drying wet stone and fading foam while the pressure grid sleeps.
      effectTime+=h;
      if(!rest.stats.all||effectTime>=1/20){effects.step(effectTime);effectTime=0}
      f.time+=h;
     }
    }finally{f.dt=fixed}
   },
   sample(x,y,z=0){if(x<left||x>=left+nx*cell||y<bottom||y>=top||Math.abs(z)>thickness/2)return {medium:'outside',fraction:0,vx:0,vy:0};if(soil.isGround(x,y))return {medium:'ground',field:soil.valueAt(x,y),fraction:0,vx:0,vy:0};const s=domain.sample(x,y,z);return {...s,flow:s.vx,current:s.medium==='water'?[s.vx,s.vy,0]:null};},
   get ledger(){return domain.ledger;},
   get volume(){return f.volume;},get balance(){return f.error;},
   syncTerrain(){if(!domain.syncSoil(soil))throw Error('External terrain edit intersects liquid; use transactional fluid dig/fill');f.refreshFaces(0,nx,0,ny);rest.wake();bed.refresh();}
 };
 return api;
}

