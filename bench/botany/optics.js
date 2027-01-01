import {addLightSlot} from '../../src/core/light-slots.js';
import {leafTransmissionGLSL,leafTransmittance} from '../../src/vegetation/weedsjs/transmission.js';

// Convert the procedural height (metres) into a view-space surface gradient.
export const bump=`
vec3 sx=dFdx(-vViewPosition),sy=dFdy(-vViewPosition);
vec3 rx=cross(sy,normal),ry=cross(normal,sx);
float det=dot(sx,rx);
vec3 grad=(rx*dFdx(heightRelief)+ry*dFdy(heightRelief))*sign(det)/max(1.e-14,abs(det));
normal=normalize(normal-relief*grad/max(1.,length(grad)*2.8));
`;
export function leafLight(mat,key,uniforms,declarations){
  addLightSlot(mat,{key,uniforms,declarations:declarations+leafTransmissionGLSL,
    directionalLit:`reflectedLight.directDiffuse+=relief*weedsLeafTransmission(geometryNormal,geometryViewDir,
      directLight.direction,directLight.color,diffuseColor.rgb,passColor,vein);`});
}
export function transmittance(profile){
  return leafTransmittance(profile,1,profile==='oak'?'autumn':'summer');
}
