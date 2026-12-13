import * as THREE from 'three';
import {createFreeVegetation,createGrassField} from '../../src/vegetation/index.js';
import {LeavedTrees} from '../../src/trees/index.js';
import {seededRandom} from '../../src/core/hash.js';
import {resolveWorldAppearance,WORLD_LOOKS,scatterWorldSurface} from '../../src/worldkit/index.js';
const TEXTURE_URLS=import.meta.glob('../../assets/terrain/{grass_ground,brown_mud_03,gravelly_sand,snow_02,mossy_rock}/{color,normal,roughness}.jpg',{eager:true,query:'?url',import:'default'});
const LIMITS=Object.freeze({grass:1400,trees:48,segments:80});
const color=v=>new THREE.Color(v).toArray();
export function createWorldComposition(scene,stage,runtime,doc) {
  const appearance=resolveWorldAppearance(doc.appearance),look=WORLD_LOOKS[appearance.theme],group=new THREE.Group(),random=seededRandom(doc.seed),[left,right]=doc.bounds.x,span=right-left,thickness=doc.settings.thickness;
  const textures=[],materials=[],geometries=[],trees=[];let grass=null,free=null;
  const tint=(v,f)=>new THREE.Color(v).multiplyScalar(f).toArray();
  const palette={grass:tint(look.grass,1.3),bed:tint(look.rock,1.1),soil:tint(look.soil,1.25),deepSoil:tint(look.soil,.45)};
  const loader=new THREE.TextureLoader();
  function maps(id,repeatX,repeatY){
    const out={};for(const [slot,role] of Object.entries({map:'color',normalMap:'normal',roughnessMap:'roughness'})){
      const url=TEXTURE_URLS['../../assets/terrain/'+id+'/'+role+'.jpg'];if(!url)continue;
      const t=loader.load(url);t.wrapS=t.wrapT=THREE.RepeatWrapping;t.repeat.set(repeatX,repeatY);
      if(role==='color')t.colorSpace=THREE.SRGBColorSpace;textures.push(t);out[slot]=t;
    }return out;
  }
  const groundMaps=appearance.textures?{top:maps(look.topTexture,.8,.8),soil:maps(look.soilTexture,span*.7,(doc.bounds.y[1]-doc.bounds.y[0])*.7)}:null;
  // Real depth, not a screen overlay: distant rolling silhouettes have natural perspective parallax.
  function hill(depth,base,amplitude,tintValue){
    const shape=new THREE.Shape(),width=span*3,origin=left-span;
    shape.moveTo(origin,-30);
    for(let i=0;i<=LIMITS.segments;i++){const t=i/LIMITS.segments,x=origin+width*t,y=base+Math.sin(t*19+depth)*amplitude*.65+Math.cos(t*37+depth)*amplitude*.25;shape.lineTo(x,y);}
    shape.lineTo(origin+width,-30);shape.closePath();
    const geometry=new THREE.ShapeGeometry(shape),material=new THREE.MeshBasicMaterial({color:tintValue,fog:true,side:THREE.DoubleSide});
    geometries.push(geometry);materials.push(material);const mesh=new THREE.Mesh(geometry,material);mesh.position.z=depth;group.add(mesh);
  }
  hill(-65*appearance.depth,9,4,look.far);hill(-48*appearance.depth,5,3,look.mid);
  scene.add(group);
  const oldFog=scene.fog;
  const fog=new THREE.Fog(look.fog,18,95*appearance.depth); // host applies after replacing old scene
  const groundHeight=(x,z)=>z< -thickness/2?runtime.heightAt(x):runtime.bed.bedAt(x);
  const dry=(x,y,z)=>Math.abs(z)>thickness/2||runtime.sample(x,y+.05,z).medium!=='water';
  if(appearance.density>0){
    free=createFreeVegetation({meadowBlades:true});
    const sites=scatterWorldSurface({seed:doc.seed+13,span:doc.bounds.x,count:Math.min(LIMITS.grass,Math.round(span*36*appearance.density*look.grassScale)),depth:[-thickness/2-2,thickness/2-.15],heightAt:groundHeight,accept:dry});
    const placements=sites.map(p=>({...p,scale:p.scale*.48,tint:color(look.grass)}));
    grass=createGrassField({scene:group,geometries:free.grassGeometries,map:free.atlas,color:0xffffff,placements,tileSize:4,flatColorMix:.65});
    const forest=new LeavedTrees({scene:group,profile:'tree',lighting:stage.lighting,leafTexture:free.atlas,leafRect:free.atlasRects.leaf});
    const sites2=scatterWorldSurface({seed:doc.seed+17,span:[left-span*.3,right+span*.3],count:Math.min(LIMITS.trees,Math.round(span*1.1*appearance.density)),depth:[-18,-5],heightAt:groundHeight});
    forest.place(sites2.map(p=>({...p,h:3+p.scale*2.4,r:1+p.scale*.85,tint:color(look.grass)})));forest.setEnvironment(stage.environment);trees.push(forest);
    if(appearance.foreground){
      const front=new LeavedTrees({scene:group,profile:'bush',lighting:stage.lighting,leafTexture:free.atlas,leafRect:free.atlasRects.leaf});
      // Sparse foreground at edges, below the play lane; never blanket the level.
      front.place([left+1,right-1].map(x=>({x,y:doc.bounds.y[0]+.5,z:thickness/2+2,r:1.6,h:2.1,tint:color(look.near)})));
      front.setEnvironment(stage.environment);trees.push(front);
    }
  }
  return {palette,groundMaps,fog,update(dt,camera){grass?.update(dt,{camera,environment:stage.environment,density:1,lodDistance:18,farDensity:.3,shadowDistance:0});for(const t of trees)t.update(dt);},
    dispose(){grass?.dispose();for(const t of trees)t.dispose();free?.grassGeometries.forEach(g=>g.dispose());free?.dispose();for(const t of textures)t.dispose();for(const g of geometries)g.dispose();for(const m of materials)m.dispose();group.removeFromParent();}};
}
