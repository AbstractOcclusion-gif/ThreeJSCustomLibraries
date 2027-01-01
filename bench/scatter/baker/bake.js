import * as T from 'three';
import {tissuePaint} from '../../botany/surface.js';
import {transmittance} from '../../botany/optics.js';
import {mineralPaint} from '../../rocks/study/material.js';
import {finishes} from '../../rocks/study/shape.js';
import {unwrap,renderMap,project} from './atlas.js';
import {HEIGHT,MAPS,MAX_VERTICES,SIZES,SLOPE,makeAsset} from './runtime.js';

// Atlas resolution scales with template complexity, never with instance count.
// Use more texels on the inspector close-up and bound either case to 8 MiB.
export function atlasSize(triangles,close){
  if(!Number.isInteger(triangles)||triangles<1||triangles*3>MAX_VERTICES)throw Error('Unsupported template size');
  const required=Math.ceil(Math.sqrt(triangles/2))*(close?20:14);
  const size=SIZES.find(size=>size>=required)??SIZES.at(-1);
  // Field shrubs fit two 512² maps. Allow enough space for the gutters
  // even when a template has many more faces than a typical field shrub.
  return !close&&triangles<=9500?Math.min(size,512):size;
}

export function bakeObject(renderer,geometry,{rock,profile,wind,close=false}){
  if(rock&&!Object.hasOwn(finishes,rock))throw Error('Unknown mineral');
  const size=atlasSize((geometry.index?.count??geometry.attributes.position.count)/3,close);
  const {mesh,expanded}=unwrap(geometry,size);
  const {declarations,shading}=rock?mineralPaint:tissuePaint;
  // Analytic mineral gradients are rotated back to local axes. Bake the
  // attenuation of leaf veins into transmission, without any light direction.
  const auxiliary=rock?`vec4(.5+.5*transpose(turn)*slope/${SLOPE},.5+.5*heightRelief/${HEIGHT.rock})`:
    `vec4(passColor*(1.-.82*vein),.5+.5*heightRelief/${HEIGHT.plant})`;
  const shader={
    vertexColors:!rock,defines:rock?{KIND:Object.keys(finishes).indexOf(rock)}:{},
    uniforms:{relief:{value:1},water:{value:0},grainScale:{value:1},
      leafPass:{value:rock?null:new T.Vector3().fromArray(transmittance(profile))},
      pigment:{value:new T.Color(rock?finishes[rock].color:0xffffff)}},
    vertexShader:(rock?'varying vec3 vStone,vStage;':'attribute vec3 surface; varying vec3 vLocal,vSurface,vTint;')+
      'void main(){'+project+(rock?'vStone=position;vStage=vec3(1.,0.,3.);':'vLocal=position;vSurface=surface;vTint=color;')+'}',
    fragmentShader:declarations+(rock?'':'varying vec3 vTint;')+`
      layout(location=1) out highp vec4 auxiliary;
      void main(){
        vec4 diffuseColor=vec4(${rock?'vec3(1.)':'vTint'},1.);
        float roughnessFactor=.82;
        ${shading}
        gl_FragColor=vec4(sqrt(clamp(diffuseColor.rgb,0.,1.)),roughnessFactor);
        auxiliary=${auxiliary};
      }`
  };
  let target;
  try{
    target=renderMap(renderer,size,expanded,shader,false,MAPS);
    // Tissue and tint now live in the maps. Terrain stones still need
    // parent and instance attributes in the existing shadow pass.
    mesh.deleteAttribute('surface');mesh.deleteAttribute('color');
    if(!mesh.attributes.stage){mesh.deleteAttribute('parentPosition');mesh.deleteAttribute('parentNormal')}
    const asset=makeAsset(mesh,target.textures,!!rock,()=>target.dispose(),wind);
    return Object.assign(asset,{target});
  }catch(error){mesh.dispose();target?.dispose();throw error}
}
