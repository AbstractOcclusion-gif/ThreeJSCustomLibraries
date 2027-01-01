import * as T from 'three';
import {tissuePaint,bump} from '../../botany/surface.js';
import {mineralPaint} from '../../rocks/study/material.js';
import {finishes} from '../../rocks/study/shape.js';
import {profiles} from './land.js';
import {groundPaint} from './paint.js';

// One atlas per template, reused across all instances. Leave a filtered
// texel on all edges. Expand the input triangles so the gutter samples
// extrapolate the original attributes, including leaf-local coordinates.
export function unwrap(source,size){
  // The rock's stage is per instance, never index it by triangle vertex.
  const input=new T.BufferGeometry();
  input.setIndex(source.index);
  for(const [name,attr] of Object.entries(source.attributes)){
    if(!attr.isInstancedBufferAttribute)input.setAttribute(name,attr);
  }
  const mesh=input.index?input.toNonIndexed():input.clone();
  for(const [name,attr] of Object.entries(source.attributes)){
    if(attr.isInstancedBufferAttribute)mesh.setAttribute(name,attr.clone());
  }
  const length=mesh.attributes.position.count,side=Math.ceil(Math.sqrt(length/3));
  const pad=1.6*side/size,scale=1-3*pad;
  if(scale<=0)throw RangeError('Atlas cells too small');
  const uv=new T.BufferAttribute(new Float32Array(length*2),2);
  const expanded=new T.BufferGeometry(),corners=new T.BufferAttribute(new Float32Array(length*2),2);
  for(let i=0;i<length;i++){
    const face=Math.floor(i/3),x=face%side,y=Math.floor(face/side);
    const u=+(i%3===1),v=+(i%3===2);
    corners.setXY(i,(x+u)/side,(y+v)/side);
    uv.setXY(i,(x+pad+scale*u)/side,(y+pad+scale*v)/side);
  }
  for(const name of ['position','color','surface']){
    const attr=mesh.getAttribute(name);
    if(!attr)continue;
    const a=attr.array,b=attr.clone();
    for(let i=0;i<a.length;i+=9)for(let k=i;k<i+3;k++){
      const delta=pad*(a[k]+a[k+3]+a[k+6]);
      for(let j=k;j<=k+6;j+=3)b.array[j]=(a[j]-delta)/scale;
    }
    expanded.setAttribute(name,b);
  }
  expanded.setAttribute('uv',corners);
  mesh.setAttribute('uv',uv);
  return {mesh,expanded};
}

// Bake to RGBA8 without readback. The renderer and frame loop stay with
// Studio. Mesh atlases avoid cross-island mips, terrain can use the full chain.
function renderMap(renderer,size,geometry,shader,mips){
  const target=new T.WebGLRenderTarget(size,size,{depthBuffer:false,generateMipmaps:mips,
    minFilter:mips?T.LinearMipmapLinearFilter:T.LinearFilter});
  const material=new T.ShaderMaterial({...shader,side:T.DoubleSide,depthTest:false,depthWrite:false});
  const quad=new T.Mesh(geometry,material);
  quad.frustumCulled=false;
  const previous=renderer.getRenderTarget();
  try{
    renderer.setRenderTarget(target);
    renderer.render(quad,new T.Camera());
  }catch(error){target.dispose();throw error}
  finally{renderer.setRenderTarget(previous);material.dispose();geometry.dispose()}
  return target;
}
const project='gl_Position=vec4(uv*2.-1.,0.,1.);';
const ATLAS=512,MAP=1024;
export function bakeObject(renderer,geometry,rock){
  const {mesh,expanded}=unwrap(geometry,ATLAS);
  const {declarations,shading}=rock?mineralPaint:tissuePaint;
  const atlas=renderMap(renderer,ATLAS,expanded,{
    vertexColors:!rock,defines:rock?{KIND:Object.keys(finishes).indexOf(rock)}:{},
    uniforms:{relief:{value:1},water:{value:0},grainScale:{value:1},leafPass:{value:new T.Vector3()},
      pigment:{value:new T.Color(rock?finishes[rock].color:0xffffff)}},
    vertexShader:(rock?'varying vec3 vStone,vStage;':'attribute vec3 surface; varying vec3 vLocal,vSurface,vTint;')+
      'void main(){'+project+(rock?'vStone=position;vStage=vec3(1.,0.,3.);':'vLocal=position;vSurface=surface;vTint=color;')+'}',
    fragmentShader:declarations+(rock?'':'varying vec3 vTint;')+
      'void main(){ vec4 diffuseColor=vec4('+(rock?'vec3(1.)':'vTint')+',1.); float roughnessFactor=.82;'+shading+
      'gl_FragColor=vec4(sqrt(clamp(diffuseColor.rgb,0.,1.)),roughnessFactor);}'
  },false);
  const material=new T.MeshStandardMaterial({map:atlas.texture,side:rock?T.FrontSide:T.DoubleSide});
  material.onBeforeCompile=shader=>{
    shader.fragmentShader=shader.fragmentShader
      .replace('#include <map_fragment>','vec4 texel=texture2D(map,vMapUv); diffuseColor.rgb*=texel.rgb*texel.rgb;')
      .replace('#include <roughnessmap_fragment>','float roughnessFactor=texel.a;');
  };
  return {geometry:mesh,material,bytes:ATLAS*ATLAS*4,dispose(){mesh.dispose();material.dispose();atlas.dispose()}};
}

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
