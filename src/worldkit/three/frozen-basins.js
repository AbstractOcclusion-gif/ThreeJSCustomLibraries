// Shared presentation adapter for the existing frozen-water slab and support grid.
// A kinematic host may use heightAt/impactAt without attaching a Cannon world.
// The ice is a separate collision layer; it never edits the water or soil ledger.
import {createTerrainIce} from '../../water/ice/ice.js';
import {ICE_TOP} from '../../water/ice/ice-slab.js';
import {createFreezeTexture} from '../../water/foam-texture.js';
import {SECTION_ICE,impactEnergy,createIceBodyBridge} from '../ice-policy.js';
export function createFrozenBasins({scene,runtime,doc}){
 const frozen=doc.water.filter(w=>w.ice?.frozen),bridge=createIceBodyBridge(),entries=[];
 const map=frozen.length?createFreezeTexture():null;
 let breaches=0,disposed=false;
 function sync(){for(const e of entries)e.ice.sync(bridge,1,e.basin.level);}
 try{
  for(const w of frozen){
   const basin=runtime.parts.get(w.id),half=doc.settings.thickness/2;
   const field={bounds:{x:w.x[0],y:-half,z:w.x[1]-w.x[0],w:2*half},heightMap:{get version(){return runtime.soil.version;}},
    heightAt(x,z){return x<w.x[0]||x>w.x[1]||Math.abs(z)>half?undefined:runtime.bed.bedAt(x);}};
   entries.push({w,basin,ice:createTerrainIce(field,map,scene)});
  }sync();
 }catch(e){bridge.clear();for(const e of entries)e.ice.dispose();map?.dispose();throw e;}
 function crack(entry,x,z,radius=SECTION_ICE.breachRadius){if(!entry||!entry.ice.crack(x,z,radius))return false;breaches++;sync();return true;}
 return {
  sync,get active(){return entries.length>0;},attach(world,material){bridge.attach(world);if(material)for(const e of entries)e.ice.addContactMaterial(world,material);},detach:()=>bridge.attach(null),
  owns:body=>entries.some(e=>e.ice.owns(body)),
  supportsAt:(x,z)=>entries.some(e=>e.ice.supportsAt(x,z)),
  heightAt(x,z){const e=entries.find(e=>e.ice.supportsAt(x,z));return e?e.basin.level+ICE_TOP:null;},
  impactAt(x,z,{mass,speed}){const e=entries.find(e=>e.ice.supportsAt(x,z));return e&&impactEnergy(mass,speed)>=e.w.ice.breakEnergy?crack(e,x,z):false;},
  impact(body,{x,z,mass,speed}){const e=entries.find(e=>e.ice.owns(body));return e&&impactEnergy(mass,speed)>=e.w.ice.breakEnergy?crack(e,x,z):false;},
  breakAt(x,z=0){return crack(entries.find(e=>e.ice.supportsAt(x,z)),x,z);},
  get reading(){return entries.length?'Ice breaches '+breaches:'';},
  dispose(){if(disposed)return;disposed=true;bridge.clear();for(const e of entries)e.ice.dispose();map?.dispose();}
 };
}
