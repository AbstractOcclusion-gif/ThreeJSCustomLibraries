import {createSoil,createBedProfile,createWaterSection} from '../water-section/index.js';
import {validateWorldDocument,createHeightProfile} from './document.js';
import {createEnvironmentQueries} from './environment.js';
import {createSectionContacts} from './surface-contacts.js';
import {airDragForce} from './air-forces.js';
import {createExperimentalWorldFluid} from './experimental-fluid-runtime.js';
import {addDerivedPools} from './pools.js';
// The runtime owns derived simulation state; it never mutates the authored document.
// storePassages: opt-in host policy (never part of the document): all the dug ground a basin floods holds its water,
// instead of only the dead ends one basin owns.
// derivePools: opt-in host policy, with storePassages: the basins are the hollows of the bed (pools.js), not the authored spans.
export function createWorldRuntime(document, {storePassages = false, derivePools = false} = {}) {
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
      setBoundaryOpen:water.setBoundaryOpen,splash:water.splash,
      // Soft-ground contact editing and legacy height-only buoyancy are not enabled here.
      queueSurfaceContact:()=>false,flushSurfaceContacts:()=>0,surfaceDepressionAt:()=>0,getSurfaceContactStats:()=>({stamps:0,batches:0,pending:0})};
    Object.assign(api,createEnvironmentQueries({document:doc,bed,soil,sample:api.sample}));
    return Object.assign(api,{airDragForce:options=>airDragForce({...options,wind:api.wind})});
  }
  const water=createWaterSection({thickness:s.thickness,gravity:s.gravity}),parts=new Map();
  for(const w of doc.water.filter(w=>w.kind!=='reach'&&!(derivePools&&w.kind==='basin'))){
    const options={id:w.id,x:w.x,level:w.level,bedAt:bed.bedAt};
    if(w.kind==='sea'&&w.swell!==undefined)options.swell=w.swell;
    parts.set(w.id,w.kind==='sea'?water.addSea(options):water.addBasin(options));
  }
  const pools=derivePools?addDerivedPools({water,document:doc,bed,parts}):null;
  // The bed changed: the basins read it again, and the passes between derived pools with them.
  const reshaped=()=>{water.dug();if(pools?.refresh())relist();};
  for(const w of doc.water.filter(w=>w.kind==='reach'))parts.set(w.id,water.addReach({id:w.id,x:w.direction===-1?[...w.x].reverse():w.x,bedAt:bed.bedAt,to:parts.get(w.to)}));
  for(const l of doc.links){
    const options={id:l.id,from:parts.get(l.from),to:parts.get(l.to)};
    const link=l.kind==='pipe'?water.addPipe({...options,height:l.height,bore:l.bore}):water.addSpill({...options,at:l.at,sill:l.sill,direction:l.direction});
    link.open=l.open;parts.set(l.id,link);
  }
  for(const b of doc.boundaries){const options={id:b.id,rate:b.rate,open:b.open};
    parts.set(b.id,b.kind==='source'?water.addSource({...options,...(b.supply!==undefined?{supply:b.supply}:{}),to:parts.get(b.target)}):water.addSink({...options,from:parts.get(b.target)}));
  }
  water.setSoil(soil,storePassages||derivePools?{storePassages:true}:{storeCavities:true});
  // The parts as the flood numbers them and as they are drawn; `topology` counts the times the set of pools changed
  // (derived pools parting), so a host knows to draw them again.
  let wetParts,drawParts,topology=-1;
  function relist(){wetParts=[...water.basins,...water.seas];drawParts=[...wetParts,...water.reaches];topology++;}
  relist();
  const bodies=new Map();   // key -> {x, volume}: what stands in the water (displace)
  // m/s of water depth over open ground: rain falls on every basin's span, evaporation leaves its free surface. Both are in the ledger.
  const weather={rain:0,evaporation:0};
  const api={soil,bed,water,parts,heightAt,weather,
    get flood(){return water.flood;},
    get drawParts(){return drawParts;},
    get topology(){return topology;},
    // A body under water at x, by a key of the host's: the m3 of it under the surface (0 once it is out). The basin
    // there stands higher by that much; it holds the same water.
    displace(key,x,volume){if(!(volume>=0)||!Number.isFinite(x))throw new RangeError('World displace: x is finite, volume 0 or more');if(volume>0)bodies.set(key,{x,volume});else bodies.delete(key);},
    step(dt){
      for(const basin of water.basins){
        let under=0;for(const body of bodies.values())if(body.x>=basin.x[0]&&body.x<=basin.x[1])under+=body.volume;
        basin.setDisplaced(under);
        if(weather.rain>0)water.pour(basin,weather.rain*(basin.x[1]-basin.x[0])*s.thickness*dt);
        if(weather.evaporation>0)water.drain(basin,weather.evaporation*basin.surfaceWidth*s.thickness*dt);
      }
      water.step(dt);
      if(pools?.step())relist();
    },
    dig(x,y,r=s.digRadius){if(!soil.dig(x,y,r))return false;bed.refresh();reshaped();contacts.clearTracks();return true;},
    // Ground put back: the water it stood in is pushed up, never lost.
    fill(x,y,r=s.digRadius){if(!soil.fill(x,y,r))return false;bed.refresh();reshaped();contacts.clearTracks();return true;},
    sample(x,y,z=0){
      if(x<left||x>right||y<bottom||y>top||Math.abs(z)>s.thickness/2)return {medium:'outside'};
      if(soil.isGround(x,y))return {medium:'ground',field:soil.valueAt(x,y)};
      const column=Math.floor((x-left)/s.cell),row=Math.floor((y-bottom)/s.cell),[nx,ny]=soil.size;
      const owner=column>=0&&column<nx&&row>=0&&row<ny?water.flood.wet[row*nx+column]:0;
      if(owner){const b=wetParts[owner-1];if(y<b.level)return {medium:'water',id:b.id,depth:b.level-y,flow:0};}
      for(const b of drawParts){if(x<b.x[0]||x>b.x[1]||y<bed.bedAt(x))continue;const level=b.surfaceAt?b.surfaceAt(x):b.level;if(y<level)return {medium:'water',id:b.id,depth:level-y,flow:(b.direction??0)*(b.speed??0)};}
      return {medium:'air'};
    }
  };
  Object.assign(api,createEnvironmentQueries({document:doc,bed,soil,sample:api.sample}));
  const contacts=createSectionContacts({soil,bed,materialAt:api.materialAt,onChanged:reshaped});
  return Object.assign(api,{airDragForce:options=>airDragForce({...options,wind:api.wind}),queueSurfaceContact:contacts.queue,flushSurfaceContacts:contacts.flush,surfaceDepressionAt:contacts.depressionAt,readSurfaceTracks:contacts.readTracks,getSurfaceContactStats:()=>contacts.stats});
}
