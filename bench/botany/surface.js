import * as T from 'three';
import {addLightSlot} from '../../src/core/light-slots.js';
import {leafTransmissionGLSL,leafTransmittance} from '../../src/vegetation/weedsjs/transmission.js';

// Material coordinates follow the bend of each leaf and petal. No UV atlas, texture fetch or extra mesh.
const declarations=`
varying vec3 vSurface, vLocal;
uniform vec3 leafPass;
uniform float relief;
float grainHash(vec3 p){
  p=fract(p*.1031);p+=dot(p,p.yzx+33.33);return fract((p.x+p.y)*p.z);
}
float noiseAt(vec3 p){
  vec3 f=fract(p),i=floor(p);f=f*f*(3.-2.*f);
  vec3 x=vec3(1,0,0),y=x.zxy,z=x.yzx;
  return mix(mix(mix(grainHash(i),grainHash(i+x),f.x),mix(grainHash(i+y),grainHash(i+x+y),f.x),f.y),
    mix(mix(grainHash(i+z),grainHash(i+x+z),f.x),mix(grainHash(i+y+z),grainHash(i+x+y+z),f.x),f.y),f.z);
}
float veinLine(float x,float w,float aa){return 1.-smoothstep(w,w+max(aa,.001),abs(x));}
`;
const shading=`
float u=vSurface.x,v=vSurface.y,id=floor(vSurface.z+.5),across=abs(u);
float grain=noiseAt(vLocal*2800.),mottle=noiseAt(vLocal*350.);
float spot=noiseAt(vLocal*109.);
float heightRelief=.000018*(grain-.5),vein=0.;
float ua=min(.05,fwidth(u)),va=min(.04,fwidth(v));
vec3 albedo=diffuseColor.rgb,passColor=leafPass;
float gloss=.62;
if(id==1.||id==4.||id==5.){
  float branch=(v-.27*across+.07*u*u+.008*mottle)*(id==5.?6.:10.);
  float mid=veinLine(across,.012*(1.-v)+.003,ua);
  float small=veinLine(fract(branch+.5)-.5,.018,.01+va*3.)*(1.-.6*across);
  vein=max(mid,small*.66);
  albedo*=.77+.28*mottle+.17*grain;
  if(id==4.){
    float arc=veinLine(v-.68+.28*across+.05*spot+.03*grain,.033,.052);
    albedo=mix(albedo,vec3(.39,.55,.18),arc*.72);
  }
  if(id==5.){
    float stain=smoothstep(.55,.79,mottle*.54+spot*.36+grain*.25);
    albedo*=1.24-.94*stain;
    albedo*=1.-.62*smoothstep(.81,1.,across+.1*mottle);
    gloss=.85;
  }else gloss=.44+.16*spot;
  albedo=mix(albedo,albedo*1.14+vec3(.145,.139,.043),vein*.71);
  heightRelief+=vein*.000063+.000025*mottle;
}else if(id==2.||id==6.){
  float rib=cos((u+.013*grain)*16.+2.*v)*.5+.5;
  float fold=cos(u*5.)*.5+.5;
  albedo*=.87+.09*grain+.07*rib+.06*fold;
  heightRelief+=.000023*rib+.000038*fold;
  passColor=albedo*.42;gloss=.51+.14*rib;
}else if(id==3.){
  albedo*=.83+.39*grain;gloss=.87;passColor=albedo*.13;
}else if(id==7.){
  passColor=albedo*.69;gloss=.39;heightRelief=0.;
}else passColor=leafPass*.34;
diffuseColor.rgb=mix(diffuseColor.rgb,albedo,relief);
roughnessFactor=mix(roughnessFactor,gloss,relief);
`;
// Convert the procedural height (metres) into a view-space surface gradient.
export const bump=`
vec3 sx=dFdx(-vViewPosition),sy=dFdy(-vViewPosition);
vec3 rx=cross(sy,normal),ry=cross(normal,sx);
float det=dot(sx,rx);
vec3 grad=(rx*dFdx(heightRelief)+ry*dFdy(heightRelief))*sign(det)/max(1.e-14,abs(det));
normal=normalize(normal-relief*grad/max(1.,length(grad)*2.8));
`;
export function plantMaterial(){
  const mat=new T.MeshStandardMaterial({vertexColors:true,side:T.DoubleSide,roughness:.82});
  const uniforms={leafPass:{value:new T.Vector3()},relief:{value:1}};
  mat.onBeforeCompile=shader=>{
    shader.vertexShader='attribute vec3 surface; varying vec3 vSurface,vLocal;\n'+shader.vertexShader
      .replace('#include <begin_vertex>','#include <begin_vertex>\n vSurface=surface; vLocal=position;');
    shader.fragmentShader=shader.fragmentShader
      .replace('#include <roughnessmap_fragment>','#include <roughnessmap_fragment>\n'+shading)
      .replace('#include <normal_fragment_maps>','#include <normal_fragment_maps>\n'+bump);
  };
  addLightSlot(mat,{key:'specimen-tissue',uniforms,declarations:declarations+leafTransmissionGLSL,
    directionalLit:`reflectedLight.directDiffuse+=relief*weedsLeafTransmission(geometryNormal,geometryViewDir,
      directLight.direction,directLight.color,diffuseColor.rgb,passColor,vein);`});
  return {mat,configure(profile,enabled){
    uniforms.leafPass.value.fromArray(leafTransmittance(profile,1,profile==='oak'?'autumn':'summer'));
    uniforms.relief.value=+enabled;
  }};
}

// Same tissue calculation for a light-independent bake in material space.
export const tissuePaint={declarations,shading};
