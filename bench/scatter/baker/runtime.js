import * as T from 'three';
import {breeze,currentWind} from '../../botany/breeze.js';
import {bump,leafLight} from '../../botany/optics.js';
import {bump as mineralBump,finish} from '../../rocks/study/optics.js';

// Linear ranges in metres and surface gradient units. Keep the decode
// contract next to the file reader. Lighting and wind never enter a map.
export const HEIGHT={plant:.00012,rock:.006};
export const SLOPE=1.5;
export const SIZES=[256,512,1024];
export const MAX_VERTICES=3*90000;
export const MAPS=2;
export const mapBytes=size=>size*size*4*MAPS;

function appearance(textures,rock,wind){
  const material=new T.MeshStandardMaterial({map:textures[0],side:rock?T.FrontSide:T.DoubleSide});
  const uniforms={relief:{value:1},water:{value:0},microMap:{value:textures[1]}};
  const declarations='uniform float relief,water;uniform sampler2D microMap;\n';
  const position='varying vec3 localStone;\n';
  const paint=rock?`
    float roughnessFactor=1.,shine=pigment.a,amount=water;
    vec3 stone=pigment.rgb*pigment.rgb;
    ${finish}
    vec3 q=localStone,slope=(micro.rgb*2.-1.)*${SLOPE};
    float quality=1.,heightRelief=(micro.a*2.-1.)*${HEIGHT.rock}*relief;`:`
    diffuseColor.rgb*=pigment.rgb*pigment.rgb;
    float roughnessFactor=pigment.a;
    vec3 passColor=micro.rgb;
    float vein=0.,heightRelief=(micro.a*2.-1.)*${HEIGHT.plant};`;
  material.customProgramCacheKey=()=>rock?'baked-mineral-1':'baked-tissue-1';
  material.onBeforeCompile=shader=>{
    Object.assign(shader.uniforms,uniforms);
    if(rock){
      shader.vertexShader=position+shader.vertexShader.replace('#include <begin_vertex>',
        '#include <begin_vertex>\nlocalStone=position;');
      shader.fragmentShader=position+declarations+shader.fragmentShader;
    }
    shader.fragmentShader=shader.fragmentShader
      .replace('#include <map_fragment>', 'vec4 pigment=texture2D(map,vMapUv),micro=texture2D(microMap,vMapUv);')
      .replace('#include <roughnessmap_fragment>',paint)
      .replace('#include <normal_fragment_maps>','#include <normal_fragment_maps>\n'+(rock?mineralBump:bump));
  };
  if(!rock){
    leafLight(material,'baked-tissue',uniforms,declarations);
    breeze(material,wind);
  }
  return {material,uniforms};
}

// An asset owns one immutable mesh and two maps. A host batches transforms
// of the same prototype together, with one environment and material per batch.
export function makeAsset(geometry,textures,rock,release,wind={value:new T.Vector3()}){
  const {material,uniforms}=appearance(textures,rock,wind);
  const depth=rock?null:new T.MeshDepthMaterial({depthPacking:T.RGBADepthPacking,side:T.DoubleSide});
  if(depth)breeze(depth,wind);
  const batches=new Set();
  let disposed=false;
  return {geometry,material,depth,bytes:mapBytes(textures[0].image.width),
    createBatch(count=1){
      if(disposed||!Number.isSafeInteger(count)||count<1)throw Error('Invalid asset batch');
      const mesh=new T.InstancedMesh(geometry,material,count);
      if(depth)mesh.customDepthMaterial=depth;
      mesh.castShadow=mesh.receiveShadow=true;
      batches.add(mesh);
      mesh.addEventListener('dispose',()=>batches.delete(mesh));
      return mesh;
    },
    configure(detail=true,wetness=0){
      uniforms.relief.value=+detail;
      uniforms.water.value=T.MathUtils.clamp(wetness,0,1);
    },
    setCurrent(elapsed,current,period){currentWind(wind,elapsed,true,current,period)},
    setWind({x,z},elapsed){wind.value.set(x,z,elapsed)},
    dispose(){
      if(disposed)return;
      disposed=true;
      for(const mesh of batches){mesh.removeFromParent();mesh.dispose()}
      geometry.dispose();material.dispose();depth?.dispose();release();
    }
  };
}
