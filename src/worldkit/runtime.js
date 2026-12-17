import {createSoil,createBedProfile,createWaterSection} from '../water-section/index.js';
import {validateWorldDocument,createHeightProfile} from './document.js';
import {createEnvironmentQueries} from './environment.js';
import {createSectionContacts} from './surface-contacts.js';
import {airDragForce} from './air-forces.js';
import {createExperimentalWorldFluid} from './experimental-fluid-runtime.js';
// The runtime owns derived simulation state; it never mutates the authored document.
export function createWorldRuntime(document) {
  const doc=validateWorldDocument(document),s=doc.settings,[left,right]=doc.bounds.x,[bottom,top]=doc.bounds.y;
  const heightAt=createHeightProfile(doc.terrain);
  const soil=createSoil({origin:[left,bottom],size:[Math.round((right-left)/s.cell),Math.round((top-bottom)/s.cell)],cell:s.cell,heightAt});
  for(const [x,y,r] of doc.digs)soil.dig(x,y,r);
  for(const stamp of doc.sculpt??[])soil[stamp.kind](...stamp.disc);
  const bed=createBedProfile(soil,top);
  if(doc.waterBackend==='experimental-fluid'){
    const water=createExperimentalWorldFluid({doc,soil,bed,createSoil,anchors:doc.fluidAnchors??{}});
    const api={soil,bed,water,experimentalFluid:water,parts:new Map(),drawParts:[],heightAt,
      step:water.step,dig:water.dig,fill:water.fill,sample:water.sample,
      setBoundaryOpen(id,open){const authored=doc.boundaries.find(b=>b.id===id),b=water.domain.boundaries.get(id);if(!authored||!b)throw Error('Unknown fluid boundary '+id);b.rate=authored.rate;b.enabled=!!open;b.carry=0;return b.enabled;},
      splash(x,y,strength=1){if(![x,y,strength].every(Number.isFinite)||strength<=0)return false;const d=water.domain,f=water.fluid,[gx,gy]=d.toGrid(x,y),radius=2.2,kick=1.6/f.cell;let touched=false;for(const p of f.particles){const dx=p.x-gx,dy=p.y-gy,r=Math.hypot(dx,dy);if(r>=radius)continue;const w=(1-r/radius)*Math.min(strength,3);p.vx+=dx/Math.max(r,.35)*kick*w;p.vy-=kick*w;touched=true;}if(touched){f.rest.wake();water.effects.rebuild();water.effects.deposit(gx,gy,radius,Math.min(strength,1));}return touched;},
      // Soft-ground contact editing and legacy height-only buoyancy are not enabled here.
      queueSurfaceContact:()=>false,flushSurfaceContacts:()=>0,surfaceDepressionAt:()=>0,getSurfaceContactStats:()=>({stamps:0,batches:0,pending:0})};
    Object.assign(api,createEnvironmentQueries({document:doc,bed,soil,sample:api.sample}));
    return Object.assign(api,{airDragForce:options=>airDragForce({...options,wind:api.wind})});
  }
  const water=createWaterSection({thickness:s.thickness,gravity:s.gravity}),parts=new Map();
  for(const w of doc.water.filter(w=>w.kind!=='reach')){
    const options={id:w.id,x:w.x,level:w.level,bedAt:bed.bedAt};
    if(w.kind==='sea'&&w.swell!==undefined)options.swell=w.swell;
    parts.set(w.id,w.kind==='sea'?water.addSea(options):water.addBasin(options));
  }
  for(const w of doc.water.filter(w=>w.kind==='reach'))parts.set(w.id,water.addReach({id:w.id,x:w.direction===-1?[...w.x].reverse():w.x,bedAt:bed.bedAt,to:parts.get(w.to)}));
  for(const l of doc.links){
    const options={id:l.id,from:parts.get(l.from),to:parts.get(l.to)};
    const link=l.kind==='pipe'?water.addPipe({...options,height:l.height,bore:l.bore}):water.addSpill({...options,at:l.at,sill:l.sill,direction:l.direction});
    link.open=l.open;parts.set(l.id,link);
  }
  for(const b of doc.boundaries){const options={id:b.id,rate:b.rate,open:b.open};
    parts.set(b.id,b.kind==='source'?water.addSource({...options,to:parts.get(b.target)}):water.addSink({...options,from:parts.get(b.target)}));
  }
  const flood=water.setSoil(soil,{storeCavities:true});
  const wetParts=[...water.basins,...water.seas];
  const drawParts=[...wetParts,...water.reaches];
  const api={soil,bed,water,flood,parts,drawParts,heightAt,
    step(dt){water.step(dt);},
    dig(x,y,r=s.digRadius){if(!soil.dig(x,y,r))return false;bed.refresh();water.dug();contacts.clearTracks();return true;},
    sample(x,y,z=0){
      if(x<left||x>right||y<bottom||y>top||Math.abs(z)>s.thickness/2)return {medium:'outside'};
      if(soil.isGround(x,y))return {medium:'ground',field:soil.valueAt(x,y)};
      const column=Math.floor((x-left)/s.cell),row=Math.floor((y-bottom)/s.cell),[nx,ny]=soil.size;
      const owner=column>=0&&column<nx&&row>=0&&row<ny?flood.wet[row*nx+column]:0;
      if(owner){const b=wetParts[owner-1];if(y<b.level)return {medium:'water',id:b.id,depth:b.level-y,flow:0};}
      for(const b of drawParts){if(x<b.x[0]||x>b.x[1]||y<bed.bedAt(x))continue;const level=b.surfaceAt?b.surfaceAt(x):b.level;if(y<level)return {medium:'water',id:b.id,depth:level-y,flow:(b.direction??0)*(b.speed??0)};}
      return {medium:'air'};
    }
  };
  Object.assign(api,createEnvironmentQueries({document:doc,bed,soil,sample:api.sample}));
  const contacts=createSectionContacts({soil,bed,materialAt:api.materialAt,onChanged:()=>water.dug()});
  return Object.assign(api,{airDragForce:options=>airDragForce({...options,wind:api.wind}),queueSurfaceContact:contacts.queue,flushSurfaceContacts:contacts.flush,surfaceDepressionAt:contacts.depressionAt,readSurfaceTracks:contacts.readTracks,getSurfaceContactStats:()=>contacts.stats});
}
