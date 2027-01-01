import * as T from 'three';
import {bump} from '../../botany/optics.js';
import {renderMap,project} from '../baker/atlas.js';
import {profiles} from './land.js';
import {groundPaint} from './paint.js';

const MAP=1024;
export function groundSurface(kind,seed){
  const defines={BIOME:Object.keys(profiles).indexOf(kind)};
  const offset={value:new T.Vector2(seed%123,seed%73)},strength={value:1};
  const plain=new T.MeshStandardMaterial({color:profiles[kind].color,roughness:.89});
  let target;
  function painted(live){
    const material=new T.MeshStandardMaterial({roughness:.89});
    material.defines={...defines,LIVE_FIELD:+live,USE_UV:''};
    material.onBeforeCompile=s=>{
      Object.assign(s.uniforms,{offset,relief:strength,soilMap:{value:target?.texture}});
      s.fragmentShader=s.fragmentShader
        .replace('#include <common>','#include <common>\nuniform float relief;\n'+(live?groundPaint:'uniform sampler2D soilMap;'))
        .replace('#include <roughnessmap_fragment>',`
          vec4 layer=${live?'soil(vUv)':'texture2D(soilMap,vUv)'};
          diffuseColor.rgb*=layer.rgb*layer.rgb;
          float roughnessFactor=.98-.21*layer.a;
          float heightRelief=.013*layer.a;`)
        .replace('#include <normal_fragment_maps>','#include <normal_fragment_maps>\n'+bump);
    };
    return material;
  }
  const live=painted(true),baked=painted(false);
  return {
    select(renderer,mode,detail){
      strength.value=+detail;
      if(mode==='baked'&&!target&&renderer){
        target=renderMap(renderer,MAP,new T.PlaneGeometry(2,2),{defines,uniforms:{offset},
          vertexShader:'varying vec2 tile; void main(){tile=uv;'+project+'}',
          fragmentShader:groundPaint+'\nvarying vec2 tile;void main(){gl_FragColor=soil(tile);}'},true);
      }
      return {plain,live,baked}[mode];
    },
    get bytes(){return target?Math.floor(MAP*MAP*4*4/3):0},
    dispose(){plain.dispose();live.dispose();baked.dispose();target?.dispose()}
  };
}
