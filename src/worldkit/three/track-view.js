// Render-only localized contact shading, using the existing world-XZ mask.
// No change to scalar terrain, water volume or collision geometry.
import {createTrackMask} from '../../core/track-mask.js';
import {injectWorldPosition} from '../../core/shader-world-position.js';
const TRACK_LOOK=Object.freeze({resolution:512,contrast:.3,roughness:.18});
export function createSectionTrackView(runtime,doc){
 const [left,right]=doc.bounds.x,half=doc.settings.thickness/2;
 const mask=createTrackMask({origin:[left,-half],size:[right-left,2*half],resolution:TRACK_LOOK.resolution});
 let epoch=-1,cursor=0;
 function sync(){
  const packet=runtime.readSurfaceTracks(cursor);
  if(packet.epoch!==epoch||packet.missed){mask.clear();epoch=packet.epoch;}
  for(const mark of packet.marks){const p={x:mark.x,z:mark.z};mask.stamp(p,p,mark.radius,mark.strength,(x,z)=>runtime.materialAt(x,z)?.material===mark.material);}
  cursor=packet.sequence;
 }
 function apply(material){
  material.onBeforeCompile=shader=>{
   shader.uniforms.wkTrackMap={value:mask.texture};shader.uniforms.wkTrackBounds={value:mask.bounds};
   shader.vertexShader=injectWorldPosition(shader.vertexShader,'vWkTrackWorld');
   shader.vertexShader='attribute float wkTrackSurface; varying float vWkTrackSurface;\n'+shader.vertexShader.replace('#include <project_vertex>','#include <project_vertex>\nvWkTrackSurface=wkTrackSurface;');
   shader.fragmentShader='uniform sampler2D wkTrackMap; uniform vec4 wkTrackBounds; varying vec3 vWkTrackWorld; varying float vWkTrackSurface;\n'+shader.fragmentShader.replace('#include <roughnessmap_fragment>',`#include <roughnessmap_fragment>
 vec2 wkUV=(vWkTrackWorld.xz-wkTrackBounds.xy)/wkTrackBounds.zw;
 float wkMark=0.0;
 if(all(greaterThanEqual(wkUV,vec2(0.0)))&&all(lessThanEqual(wkUV,vec2(1.0))))wkMark=texture2D(wkTrackMap,wkUV).r*clamp(vWkTrackSurface,0.0,1.0);
 diffuseColor.rgb*=1.0-${TRACK_LOOK.contrast.toFixed(2)}*wkMark;
 roughnessFactor=mix(roughnessFactor,${TRACK_LOOK.roughness.toFixed(2)},wkMark*.35);
 `);
  };
  material.customProgramCacheKey=()=> 'worldkit-local-tracks-v1';
  material.needsUpdate=true;
 }
 return {sync,apply,dispose:()=>mask.dispose()};
}
