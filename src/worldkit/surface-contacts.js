// WorldKit section adapter for the existing terrain contact calibration.
// Each stamp affects the full-width playable section, not individual Z tracks.
// The original authored/sculpted top is the reference for bounded deformation;
// snow zones designate an existing pack of that depth, not extra snow geometry.
import {CONTACT_SURFACES,SNOW_DEFAULTS,TERRAIN_CONTACT,contactFalloff,packedSnowHeight} from '../core/contact-deformation.js';
import {createTrackJournal} from './track-journal.js';
export const SECTION_CONTACT=Object.freeze({maxQueued:64,maxSink:.35,minRadius:.05,maxRadius:1.5,minDepth:1e-5,heightTolerance:.18});
export function createSectionContacts({soil,bed,materialAt,onChanged=()=>{}}){
 const [left]=soil.origin,[columns]=soil.size,cell=soil.cell;
 const baseline=Float32Array.from({length:columns+1},(_,i)=>bed.bedAt(left+i*cell));
 const queued=[],targets=new Map(),journal=createTrackJournal();let totalStamps=0,totalBatches=0;
 function queue({x,y,z=0,radius,load=1,impact=false}){
  if(![x,y,z,radius,load].every(Number.isFinite)||radius<SECTION_CONTACT.minRadius||radius>SECTION_CONTACT.maxRadius||load<0||load>1)throw Error('Invalid section contact');
  const material=materialAt(x,z)?.material;
  if(!Object.hasOwn(CONTACT_SURFACES,material)||load===0||Math.abs(bed.bedAt(x)-y)>SECTION_CONTACT.heightTolerance||queued.length>=SECTION_CONTACT.maxQueued)return false;
  queued.push({x,z,radius,load,impact:!!impact,material});return true;
 }
 function flush(){
  if(!queued.length)return 0;
  targets.clear();let applied=0;
  for(const stamp of queued){
   const style=CONTACT_SURFACES[stamp.material];let touched=false;
   for(let column=Math.max(0,Math.ceil((stamp.x-stamp.radius-left)/cell));column<=Math.min(columns,Math.floor((stamp.x+stamp.radius-left)/cell));column++){
    const x=left+column*cell;if(materialAt(x,stamp.z)?.material!==stamp.material)continue;
    const falloff=contactFalloff(Math.abs(x-stamp.x)/stamp.radius);
    if(falloff<=0)continue;
    const from=bed.bedAt(x),prior=targets.get(column)?.to??from;
    let to;
    if(stamp.material==='snow'){
     const fresh=SNOW_DEFAULTS.driftDepth,packed=fresh*SNOW_DEFAULTS.packedShare;
     to=Math.min(prior,packedSnowHeight(baseline[column]-fresh,packed,fresh,stamp.load*(stamp.impact?style.impactLoad:style.load),falloff));
    }else{
     const depth=(stamp.impact?style.impact:style.print*TERRAIN_CONTACT.printDepthShare)*stamp.load*falloff;
     to=Math.max(baseline[column]-SECTION_CONTACT.maxSink,prior-depth);
     to=Math.min(prior,to);
    }
    if(prior-to>SECTION_CONTACT.minDepth){targets.set(column,{column,from,to});touched=true;}
   }
   if(touched)applied++;
   // A footprint can remain visible even after the underlying pack reaches its limit.
   journal.append({...stamp,strength:stamp.load*(stamp.impact?1:.8)});
  }
  queued.length=0;const changed=soil.lowerSurfaceColumns(targets.values());targets.clear();
  if(changed){totalStamps+=applied;totalBatches++;bed.refresh();onChanged();}
  return changed;
 }
 function depressionAt(x){const q=Math.max(0,Math.min(columns,(x-left)/cell)),i=Math.min(columns-1,Math.floor(q)),f=q-i;return Math.max(0,baseline[i]*(1-f)+baseline[i+1]*f-bed.bedAt(x));}
 return {queue,flush,depressionAt,readTracks:journal.read,clearTracks(){queued.length=0;journal.clear();},get stats(){return {stamps:totalStamps,batches:totalBatches,pending:queued.length};}};
}
