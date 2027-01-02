import * as T from 'three';
import {woodRect} from './bark.js';
import {finishWood} from './tree-wood.js';

export function treeMesh(geometry,{map,normalMap},name,alphaTest,{trunk,limbs}){
  const material=new T.MeshStandardMaterial({map,normalMap,side:T.DoubleSide,vertexColors:true,
    alphaTest,roughness:.86});
  material.onBeforeCompile=blendCollar;
  const mesh=new T.Mesh(geometry,material);
  mesh.wood=finishWood(geometry,trunk,limbs);
  mesh.name=name;
  mesh.castShadow=mesh.receiveShadow=true;
  return mesh;
}

// Only collars sample both grain directions. Derive gradients before the
// branch so mip selection also works on the edge of a collar or UV wrap.
function blendCollar(shader){
  const [left,,width]=woodRect;
  shader.vertexShader='attribute vec3 collar; varying vec3 vCollar;\n'+shader.vertexShader.replace(
    '#include <begin_vertex>', '#include <begin_vertex>\n vCollar=collar;');
  shader.fragmentShader='varying vec3 vCollar;\n'+shader.fragmentShader
    .replace('#include <map_fragment>',`
      #include <map_fragment>
      vec2 parentUV = vCollar.xy;
      vec2 atlasScale = vec2(${width},1.);
      vec2 px = dFdx(parentUV), py = dFdy(parentUV);
      float blend = smoothstep(0.,.9,vCollar.z);
      if (blend>0.) {
        vec2 st = vec2(${left},0.) + fract(parentUV)*atlasScale;
        diffuseColor.rgb = mix(diffuseColor.rgb,textureGrad(map,st,px*atlasScale,py*atlasScale).rgb,blend);
      }
    `)
    .replace('#include <normal_fragment_maps>',`
      #include <normal_fragment_maps>
      mat3 parentFrame = getTangentFrame(-vViewPosition,nonPerturbedNormal,parentUV);
      if (blend>0.) {
        vec3 relief = textureGrad(normalMap,parentUV,px,py).xyz*2.-1.;
        relief.xy *= normalScale*faceDirection;
        normal = normalize(mix(normal,normalize(parentFrame*relief),blend));
      }
    `);
}
