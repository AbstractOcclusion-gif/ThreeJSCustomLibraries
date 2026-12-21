import {restingPools} from './resting-pools.js';
// One lifecycle for both the World Creator and the canonical Wormer application.
// The host owns the renderer, scene, camera, stage, sky, library, simulation and fog policy.
import * as THREE from 'three';
import {createWorldComposition} from './composition.js';
import {createSectionGround} from './ground.js';
import {createSectionView} from './section-view.js';
import {createFloodView} from './flood-view.js';
import {createFall} from './fall.js';
import {WORLD_SURFACES} from '../environment.js';
import {createSectionTrackView} from './track-view.js';
import {groupSectionWater} from './section-look.js';
import {createExperimentalFluidView} from './experimental-fluid-view.js';
const LAYOUT=Object.freeze({underDepth:25,far:-45});
export function createWorldPresentation({scene,renderer,camera,stage,sky,library,runtime,doc,textureUrl,waterOptics='shared',rippleMode='legacy'}){
  const group=new THREE.Group(),assets=[],falls=[];
  const z=[-doc.settings.thickness/2,doc.settings.thickness/2],section={x:doc.bounds.x,z,bottom:doc.bounds.y[0]-LAYOUT.underDepth,far:Math.min(LAYOUT.far,z[0]-1),columns:runtime.soil.size[0]};
  let pools=null,composition=null,ground=null,water=null,experimental=null,flood=null,tracks=null,disposed=false,time=0,topology=runtime.topology;
  // The water as the runtime holds it now: built at the start, and again when its set of pools changed.
  function buildWater(){
    for(const f of falls)f.dispose();falls.length=0;flood?.dispose();water?.dispose();water=flood=null;topology=runtime.topology;
    if(!runtime.drawParts.length)return;
    const sections=[];
    try{for(const basins of groupSectionWater(runtime.drawParts,waterOptics))sections.push(createSectionView({renderer,scene,camera,sky,basins,z,cell:doc.settings.cell,rippleMode}));}catch(e){for(const section of sections)section.dispose();throw e;}
    // Same view contract for floods, falls, probes and existing host callers.
    water=sections.length===1?sections[0]:{views:sections.flatMap(v=>v.views),reshape(){for(const v of sections)v.reshape();},update(dt,strength){for(const v of sections)v.update(dt,strength);},render(seconds,settings){for(const v of sections)v.render(seconds,settings);},dispose(){for(const v of sections)v.dispose();}};
    const views=water.views,basins=[...runtime.water.basins,...runtime.water.seas];
    flood=createFloodView({scene,flood:runtime.flood,soil:runtime.soil,basins,views,z,gravity:doc.settings.gravity});
    for(const spill of runtime.water.spills)falls.push(createFall({scene,spill,z,pool:views.find(v=>v.basin===spill.to),gravity:doc.settings.gravity}));
  }
  function dispose(){
    if(disposed)return;disposed=true;
    for(const f of falls)f.dispose();
    pools?.dispose();flood?.dispose();water?.dispose();experimental?.dispose();
    for(const a of assets)a.dispose();
    ground?.dispose();tracks?.dispose();composition?.dispose();group.removeFromParent();
  }
  scene.add(group);
  try{
    composition=createWorldComposition(group,stage,runtime,doc,{textureUrl});
    const showMaterials=doc.environment||doc.surfaceZones?.length,colors=Object.fromEntries(Object.entries(WORLD_SURFACES).map(([id,s])=>[id,new THREE.Color(s.color)]));
    const surfaceColorAt=showMaterials?(x,y,normal)=>{if(normal.y<.35||Math.abs(y-runtime.bed.bedAt(x))>doc.settings.cell)return null;const local=runtime.materialAt(x,0);if(!local||local.material==='earth')return null;const c=colors[local.material],shade=1-Math.min(.28,(runtime.surfaceDepressionAt?.(x)??0)*1.5);return [c.r*shade,c.g*shade,c.b*shade];}:null;
    if(showMaterials&&runtime.readSurfaceTracks)tracks=createSectionTrackView(runtime,doc);
    const trackSurfaceAt=(x,y,n)=>n.y>.35&&Math.abs(y-runtime.bed.bedAt(x))<=doc.settings.cell;
    ground=createSectionGround(group,runtime.soil,{section,land:runtime.heightAt,palette:composition.palette,maps:composition.groundMaps,surfaceColorAt,tracks,trackSurfaceAt});
    for(const asset of doc.objects){const a=library.instantiate(asset,{runtime,scene});assets.push(a);a.group.position.set(...asset.position);group.add(a.group);}
    // The optics capture needs the real THREE.Scene, not the presentation group.
    if(runtime.experimentalFluid){
      const fluid=runtime.experimentalFluid;
      experimental=createExperimentalFluidView({scene,ground,domain:fluid.domain,effects:fluid.effects,settings:{refreshHz:24}});
      pools=restingPools({renderer,scene,camera,sky,z,fluid,view:experimental});
    }else buildWater();
  }catch(error){dispose();throw error;}
  return {doc,runtime,group,assets,ground,experimental,composition,z,
    get water(){return water;},
    reshape(){ground.refresh();water?.reshape();experimental?.refresh();},
    update(dt,rippleStrength){if(disposed)return;if(!experimental&&runtime.topology!==topology)buildWater();time+=dt;tracks?.sync();composition.update(dt,camera);for(const asset of assets)asset.update?.(dt);flood?.update(dt);for(const f of falls)f.update(dt);water?.update(dt,rippleStrength);experimental?.update(dt);pools?.update(dt,rippleStrength);},
    renderWater(settings){if(disposed)return;sky.setEnvironment(stage.environment);water?.render(time,{...settings,waveTime:time});if(experimental){
      const sun=stage.environment.sun.direction,q=v=>Math.round(v*50)/50;
      const next={foam:settings.foam,refraction:settings.refraction,clarity:settings.clarity,pondColor:settings.pondColor,caustics:sun.y>.025?settings.caustics*q(stage.environment.light):0,causticFalloff:settings.causticFalloff,lightX:q(sun.x),lightY:-Math.max(.02,q(sun.y))};
      const patch=Object.fromEntries(Object.entries(next).filter(([k,v])=>v!==undefined&&v!==experimental.settings[k]));if(Object.keys(patch).length)experimental.setSettings(patch);pools?.render(time,settings);
    }},
    dispose
  };
}
