import {Vector3,Raycaster} from 'three';
import {seededRandom} from '../../src/core/hash.js';
import {ALGAE} from '../demo-diorama/sea-plants.js';
import {sow} from '../demo-diorama/sow.js';
import {currentWind} from '../botany/breeze.js';
import {coveLight} from './cove-light.js';
import {createTile,modes,scopes} from './terrain/index.js';

export const cove={kind:'shallows',view:'garden',quality:'field',seed:41,wind:true,wet:62,caustics:true,scope:'all',mode:'hybrid'};
const views={garden:'Whole cove',blades:'Blades',folds:'Sea lettuce',quartz:'Quartz'};
const levels={field:'Field',fine:'Fine'};
export function coveControls(s,ui){
  ui.row('View','view',views);
  ui.row('Mesh','quality',levels);ui.action('wind','Current',s.wind);
  ui.action('caustics','Caustics',s.caustics,s.scope!=='all');
  ui.range('Wetness','wet',0,100,1);
  ui.row('Isolate','scope',scopes);
  ui.row('Surface','mode',modes);
  ui.action('compare','Compare');
}
export function validCove(s){
  const valid=(map,v)=>typeof v==='string'&&Object.hasOwn(map,v);
  return valid(views,s.view)&&valid(levels,s.quality)&&valid(modes,s.mode)&&valid(scopes,s.scope)&&
    typeof s.caustics==='boolean'&&Number.isFinite(s.wet)&&s.wet>=0&&s.wet<=100&&typeof s.wind==='boolean';
}

// Authored outcrop centres on the 2.4 m sample, [x,z,width,yaw,tint].
// The front right slab carries the two close-up colonies.
const outcrops=[
  [.64,.19,.76,-.38,1.08],[.82,-.38,.68,.78,.85],[.47,-.81,.69,-.32,.82],
  [-.73,-.84,.77,.23,.96],[-.9,.26,.59,-.98,1.13],[-.75,.71,.46,.54,.79],
  [.88,.61,.41,.42,.86],[-.22,-.92,.49,-.23,1.16]
];
const quartz={x:.12,z:.73,scale:.32,yaw:-.32};
const tuft={x:-.43,z:.19,scale:1,yaw:.22};
const depth=3,rootInset=.004;
const vec=(...a)=>new Vector3(...a);
function meadow(field,seed){
  const sites=[{...tuft,y:field.heightAt(tuft.x,tuft.z)-rootInset}];
  const sand={...ALGAE.ground,sunk:rootInset,reach:.08};
  for(const [minX,maxX,minZ,maxZ,count] of [[-.85,-.26,-.51,.18,21],[-.24,.39,-.68,-.46,12]]){
    const patch={...ALGAE.kinds.posidonia,patch:{bare:-.65,size:.31},scale:[.48,.51],count};
    const area={minX,maxX,minZ,maxZ};
    for(const p of sow(patch,(x,z)=>field.heightAt(x,z)-depth,area,seed+count,sand)){
      sites.push({...p,y:p.y+depth,tint:p.tint[0]});
    }
  }
  return sites;
}
function trail(random){
  const schist=[quartz],limestone=[];
  // Leave the central pocket bare. Alternate the two mineral batches
  // along a curved strand, avoiding the larger hero pebble.
  for(let i=0;i<29;i++){
    const t=i/28,x=-.48+1.24*t,z=.57+.38*Math.sin(t*Math.PI)+.16*(random()-.5);
    const scale=.055+.123*random()**2;
    if(Math.hypot(x-quartz.x,z-quartz.z)<.13+scale*.42)continue;
    const batch=i%2?limestone:schist;
    batch.push({x,z,scale,yaw:random()*Math.PI*2,tint:.62+.58*random()});
  }
  return {schist,limestone};
}

export function createCove(s){
  const targets={};
  function scatter(field,patch){
    const random=seededRandom(s.seed);
    const slabs=patch(true,{rock:'slab',burial:.26,sites:outcrops.map(([x,z,scale,yaw,tint])=>({x,z,scale,yaw,tint}))});
    // Intersect the actual current mesh once, without a physics job or
    // extra scene. A change of mesh tier seats each holdfast anew.
    const ray=new Raycaster(vec(0,1,0),vec(0,-1,0));
    function attach(points){
      return points.map(([x,z,scale,yaw])=>{
        ray.ray.origin.set(x,1,z);
        let hit=ray.intersectObject(slabs.mesh,false)[0];
        if(!hit){
          // A narrow seed can chip away a margin. Retreat onto its nearest slab.
          const distance=([a,b])=>Math.hypot(a-x,b-z);
          [x,z]=outcrops.reduce((a,b)=>distance(a)<distance(b)?a:b);
          ray.ray.origin.set(x,1,z);
          hit=ray.intersectObject(slabs.mesh,false)[0];
        }
        return {x,z,scale,yaw,y:hit.point.y-rootInset*scale,tint:.81+.38*random()};
      });
    }
    const leaves=attach([[.57,.23,1.32,-.4],[.74,.26,.81,1],[.5,.1,.76,2],[-.85,.29,1.12,-.3],
      [-.71,.69,.65,1],[.72,-.3,1,.3],[.41,-.77,1.1,.19]]);
    const fans=attach([[.77,.09,1.34,.08],[.67,.04,.89,-.64],[-.94,.19,1.07,.5],
      [.86,-.38,1.21,.2],[-.71,-.81,1.2,.11],[.49,-.9,.79,.53]]);
    const pebbles=trail(random);
    const focus=(point,h)=>vec(point.x,(point.y??field.heightAt(point.x,point.z))+h,point.z);
    targets.folds=focus(leaves[0],.14);targets.blades=focus(tuft,.21);targets.quartz=focus(quartz,.034);
    return [slabs,patch(true,{rock:'schist',sites:pebbles.schist,burial:.25}),
      patch(true,{rock:'limestone',sites:pebbles.limestone,burial:.29}),
      patch(false,{plant:'posidonia',sites:meadow(field,s.seed)}),
      patch(false,{plant:'lettuce',sites:leaves}),patch(false,{plant:'redFan',sites:fans})];
  }
  function frame(){
    if(s.view==='blades')return {centre:targets.blades,dir:vec(.17,.43,1),radius:.28};
    if(s.view==='folds')return {centre:targets.folds,dir:vec(-.36,.45,1),radius:.196};
    if(s.view==='quartz')return {centre:targets.quartz,dir:vec(.19,.62,1),radius:.168};
    return {centre:vec(0,-.078,0),dir:vec(.37,.84,1),radius:1.21,width:1.72};
  }
  const tile=createTile(s,{soil:'dune',scatter,move:currentWind,frame});
  const light=coveLight(depth);
  const {action,dispose,update}=tile;
  tile.action=key=>{
    if(key==='caustics')s.caustics=!s.caustics;
    else action(key);
  };
  tile.update=view=>{
    const report=update(view);
    light.prepare(view.renderer,tile.root,s.caustics&&s.scope==='all');
    const pass=light.cost;
    if(pass){
      for(const name of ['triangles','vertices','draws','bytes'])report[name]+=pass[name];
      report.activeBytes+=pass.bytes;
      report.causticPass=pass;
      report.note=report.level+' · '+(report.bytes/1024**2).toFixed(2)+' MiB cached';
    }
    return report;
  };
  tile.beforeRender=(renderer,camera,key)=>light.draw(renderer,camera,key,tile.elapsed);
  tile.dispose=()=>{light.dispose();dispose()};
  return tile;
}
