// WorldKit's authoritative authored data, independent of Three.js and simulation state.
import {resolveWorldAppearance,WORLD_APPEARANCE} from './scenery.js';
import {validateEmbeddedModels} from './models.js';
import {SECTION_ICE,validateBasinIce} from './ice-policy.js';
import {resolveWorldEnvironment,validateSurfaceZones} from './environment.js';
export const WORLD_SCHEMA_VERSION = 1;
export const WORLD_LIMITS = Object.freeze({cells: 500000, points: 256, objects: 256, parts: 64, digs: 2000});
export const WORLD_DEFAULTS = Object.freeze({cell:.1, thickness:3, gravity:9.81, digRadius:.36});
export function createWorldDocument() {
  return {schemaVersion:WORLD_SCHEMA_VERSION,id:'living-garden',seed:42,
    bounds:{x:[-12,12],y:[-4,5]},settings:{...WORLD_DEFAULTS},
    terrain:[[-12,2],[-9,2.4],[-7,2],[-5,.3],[-3,.25],[-1,1.9],[1,1.8],[3,.1],[5,-.4],[7,1],[9,.4],[12,-1.7]],
    digs:[],sculpt:[],appearance:{...WORLD_APPEARANCE},
    water:[{id:'pond',kind:'basin',x:[-7,-1],level:1.55},{id:'pool',kind:'basin',x:[1,7],level:.45},{id:'sea',kind:'sea',x:[9,12],level:0}],
    links:[{id:'pipe',kind:'pipe',from:'pond',to:'pool',height:.5,bore:.06,open:.3}],
    boundaries:[{id:'spring',kind:'source',target:'pond',rate:.05,open:1},{id:'drain',kind:'sink',target:'pool',rate:.025,open:1}],
    objects:[{id:'rock-1',assetId:'nature.rock',position:[-9,2.4,-.6],params:{seed:5,size:.7,environment:'woodland',mode:'boulder'}},{id:'rock-2',assetId:'nature.rock',position:[7,1,-.8],params:{seed:11,size:.6,environment:'coast',mode:'boulder'}},{id:'tree-1',assetId:'nature.tree',position:[-10,2.2,-4],params:{seed:3,size:1.6}},{id:'tree-2',assetId:'nature.tree',position:[1,1.8,-5],params:{seed:7,size:1.8}},{id:'bush-1',assetId:'nature.bush',position:[7,1,-2],params:{seed:2,size:.8}},{id:'bridge-1',assetId:'structure.wood-bridge',position:[-4,2.1,0],params:{size:2,seed:1}}]};
}
const fail = message => {throw new RangeError(message);};
const finite=(v,label)=>{if(!Number.isFinite(v))fail(label+' must be finite');return v;};
const range=(v,lo,hi,label)=>{finite(v,label);if(v<lo||v>hi)fail(label+' outside range');return v;};
const pair=(v,label)=>{if(!Array.isArray(v)||v.length!==2||!v.every(Number.isFinite)||v[1]<=v[0])fail(label+' must be an ascending pair');return v;};
const list=(v,max,label)=>{if(!Array.isArray(v)||v.length>max)fail('Invalid '+label);return v;};
export function validateWorldDocument(doc) {
  if(!doc||doc.schemaVersion!==WORLD_SCHEMA_VERSION)fail('Unsupported world schema');
  if(doc.waterBackend!==undefined&&!['legacy','experimental-fluid'].includes(doc.waterBackend))fail('Unknown water backend');
  if(typeof doc.id!=='string'||!doc.id||!Number.isSafeInteger(doc.seed))fail('Invalid world id or seed');
  const [left,right]=pair(doc.bounds?.x,'X bounds'),[bottom,top]=pair(doc.bounds?.y,'Y bounds'),s=doc.settings;
  if(!s)fail('Missing settings');
  resolveWorldAppearance(doc.appearance);resolveWorldEnvironment(doc.environment);validateSurfaceZones(doc.surfaceZones,[left,right],s.cell);
  const modelIds=validateEmbeddedModels(doc.models);
  range(s.cell,.05,1,'Cell');range(s.thickness,.1,20,'Thickness');range(s.gravity,.1,30,'Gravity');range(s.digRadius,.05,3,'Dig radius');
  const nx=Math.round((right-left)/s.cell),ny=Math.round((top-bottom)/s.cell);
  if(nx<2||ny<2||(nx+1)*(ny+1)>WORLD_LIMITS.cells||Math.abs(nx*s.cell-(right-left))>1e-6||Math.abs(ny*s.cell-(top-bottom))>1e-6)fail('World bounds must align with the cell size and fit the cell budget');
  const points=list(doc.terrain,WORLD_LIMITS.points,'terrain');
  if(points.length<2||points[0][0]!==left||points.at(-1)[0]!==right)fail('Terrain must cover the world');
  points.forEach((p,i)=>{if(!Array.isArray(p)||p.length!==2)fail('Invalid terrain point');range(p[0],left,right,'Terrain x');range(p[1],bottom+s.cell,top-s.cell,'Terrain y');if(i&&p[0]<=points[i-1][0])fail('Terrain points must be ordered');});
  for(const d of list(doc.digs,WORLD_LIMITS.digs,'dig stamps')){if(!Array.isArray(d)||d.length!==3)fail('Invalid dig');range(d[0],left,right,'Dig x');range(d[1],bottom,top,'Dig y');range(d[2],.05,3,'Dig radius');}
  for(const stamp of list(doc.sculpt??[],WORLD_LIMITS.digs,'sculpt stamps')){if(!stamp||!['dig','fill'].includes(stamp.kind)||!Array.isArray(stamp.disc)||stamp.disc.length!==3)fail('Invalid sculpt stamp');const [x,y,r]=stamp.disc;range(x,left,right,'Sculpt x');range(y,bottom,top,'Sculpt y');range(r,.05,3,'Sculpt radius');}
  const ids=new Set(),claim=o=>{if(typeof o.id!=='string'||!o.id||ids.has(o.id))fail('Missing or duplicate id: '+o.id);ids.add(o.id);};
  for(const zone of doc.surfaceZones??[])claim(zone);
  const waters=list(doc.water,WORLD_LIMITS.parts,'water bodies'), byId=new Map();
  for(const w of waters){claim(w);if(!['basin','sea','reach'].includes(w.kind))fail('Unknown water kind');
    const [a,b]=pair(w.x,'Water span');range(a,left,right,'Water x');range(b,left,right,'Water x');if(b-a<s.cell*2)fail('Water body too narrow');
    if(w.kind!=='reach')range(w.level,bottom,top,'Water level');
    if(w.ice!==undefined){if(w.kind!=='basin')fail('Only finite basins support authored ice');validateBasinIce(w.ice);}
    if(w.kind==='sea'&&w.swell!==undefined)range(w.swell,0,1,'Swell');
    if(w.kind==='reach'&&w.direction!==undefined&&![-1,1].includes(w.direction))fail('Invalid reach direction');
    byId.set(w.id,w);
  }
  const frozen=waters.filter(w=>w.ice?.frozen);
  if(frozen.length>SECTION_ICE.maxFrozenBasins||frozen.reduce((n,w)=>n+Math.ceil((w.x[1]-w.x[0])/.5)*Math.ceil(s.thickness/.5),0)>SECTION_ICE.maxCells)fail('Frozen basin cell budget exceeded');
  for(const w of waters)if(w.kind==='reach'&&(!byId.has(w.to)||byId.get(w.to).kind==='reach'))fail('Reach needs a basin or sea destination');
  for(let i=0;i<waters.length;i++)for(let j=i+1;j<waters.length;j++)if(Math.min(waters[i].x[1],waters[j].x[1])-Math.max(waters[i].x[0],waters[j].x[0])>1e-7)fail('Water spans must not overlap');
  for(const l of list(doc.links,WORLD_LIMITS.parts,'links')){claim(l);if(!['pipe','spill'].includes(l.kind)||l.from===l.to||![l.from,l.to].every(id=>byId.has(id)&&byId.get(id).kind!=='reach'))fail('Invalid water link');
    range(l.open,0,1,'Opening');
    if(l.kind==='pipe'){range(l.height,bottom,top,'Pipe height');range(l.bore,.0001,20,'Bore');}
    else {range(l.at,left,right,'Spill x');range(l.sill,bottom,top,'Sill');if(![-1,1].includes(l.direction))fail('Invalid spill direction');}
  }
  for(const b of list(doc.boundaries,WORLD_LIMITS.parts,'boundaries')){claim(b);if(!['source','sink'].includes(b.kind)||!byId.has(b.target)||byId.get(b.target).kind==='sea')fail('Invalid source/sink target');range(b.rate,0,100,'Flow rate');range(b.open,0,1,'Opening');if(b.supply!==undefined){if(b.kind!=='source')fail('Only a source has a supply');range(b.supply,0,1e6,'Supply');}}
  if(doc.waterBackend==='experimental-fluid'){
    if(doc.water.some(w=>w.kind!=='basin'||w.ice?.frozen)||doc.links.length)fail('Experimental fluid currently supports finite ponds only');
    if(doc.boundaries.some(b=>b.supply!==undefined))fail('Finite source supply requires the water section solver');
    const anchors=doc.fluidAnchors??{};if(!anchors||typeof anchors!=='object'||Array.isArray(anchors))fail('Invalid fluid anchors');
    if(doc.fluidRest!==undefined&&!['legacy','refined-rest'].includes(doc.fluidRest))fail('Unknown fluid rest policy');
    for(const b of doc.boundaries){const a=Object.hasOwn(anchors,b.id)?anchors[b.id]:null;if(!a)fail('Explicit fluid source/drain coordinates required: '+b.id);range(a.x,left,right,'Fluid anchor x');range(a.y,bottom,top,'Fluid anchor y');range(a.radius,s.cell/2,3,'Fluid anchor radius');}
  }
  for(const o of list(doc.objects,WORLD_LIMITS.objects,'assets')){claim(o);if(typeof o.assetId!=='string'||!o.assetId||!Array.isArray(o.position)||o.position.length!==3||!o.position.every(Number.isFinite)||!o.params||typeof o.params!=='object'||Array.isArray(o.params))fail('Invalid asset');if(o.assetId.startsWith('imported.')&&!modelIds.has(o.assetId))fail('Missing embedded model '+o.assetId);range(o.position[0],left,right,'Asset x');range(o.position[1],bottom,top,'Asset y');range(o.position[2],-100,100,'Asset z');}
  return doc;
}
export function readWorldDocument(json) {return validateWorldDocument(JSON.parse(json));}
export function writeWorldDocument(doc) {return JSON.stringify(validateWorldDocument(doc),null,2);}
export function createHeightProfile(points) {
  const p=points.map(v=>[...v]);return x=>{
    if(x<=p[0][0])return p[0][1];
    for(let i=1;i<p.length;i++)if(x<=p[i][0]){const [a,y]=p[i-1],[b,z]=p[i];const t=(x-a)/(b-a),u=t*t*(3-2*t);return y+(z-y)*u;}
    return p.at(-1)[1];
  };
}
