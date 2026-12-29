// Joins the library's lighting and sky hooks for the river's own meshes. A shader calls illuminate(place, normal, colour,
// emission) once. A water surface first sets `fresh`: its share of water, unused, and the mean square slope of its waves.
import {BANK_GLSL} from './bed.js';

// The optics of a rough water surface (Bruneton, Cox and Munk).
const OPTICS_GLSL = /* glsl */`
float roughFresnel(float nv,float sigma){
 return .02+.98*pow(1.-min(1.,nv),5.*exp(-2.69*sigma))/(1.+22.7*pow(sigma,1.5));
}
float sunGlint(vec3 n,vec3 v,float nv,float rough){
 vec3 h=normalize(v+uSkySun);
 float nh=max(.05,dot(n,h)),nh2=nh*nh;
 return (.02+.98*pow(1.-max(0.,dot(v,h)),5.))*exp(-(1.-nh2)/(nh2*rough))/(rough*nh2*nh2)/(4.*max(nv,.12));
}`;
const BRIGHTEST_GLINT = '14.'; // times the sun's colour

// textures: loadRiverTextures(). Every river mesh shares the uniforms.
export function createRiverLight({lighting, sky, textures, time}) {
  return {
    defines: {...sky.defines},
    uniforms: {
      ...sky.uniforms, ...lighting.uniforms,
      groundSurfaces: {value: textures.surfaces}, riverBed: {value: textures.bed}, riverTime: time,
    },
    glsl: /* glsl */`
${sky.glsl}
${lighting.glsl}
${BANK_GLSL}
${OPTICS_GLSL}
uniform highp sampler2DArray groundSurfaces;
uniform sampler2D riverBed;
uniform float riverTime;
vec2 groundDx,groundDy,groundBump=vec2(0.),waterTilt=vec2(0.);
float groundRange=0.,waterShelter=1.;
vec3 fresh=vec3(0.);
vec4 surfaceSample(int layer,vec2 uv,vec2 dx,vec2 dy){return textureGrad(groundSurfaces,vec3(uv,float(layer)),dx,dy);}
vec4 bedColour(vec2 uv,vec2 dx,vec2 dy){return textureGrad(riverBed,uv,dx,dy);}
vec3 illuminate(vec3 p,vec3 n,vec3 base,vec3 emission){
 #ifdef LIGHT_SHADE_AT
 vec3 lit=shadeAt(base,n,1.,1.,0.,p)+emission;
 #else
 vec3 lit=shade(base,n,1.,1.,0.)+emission;
 #endif
 vec3 ray=p-cameraPosition;
 float distant=length(ray);
 ray/=distant;
 if(fresh.x>.002){
  vec3 up=normalize(vec3(waterTilt.x,1.,waterTilt.y)),r=reflect(ray,up);
  float nv=max(.02,-dot(up,ray)),mirror=roughFresnel(nv,sqrt(fresh.z));
  r.y=abs(r.y);
  lit=mix(lit,mix(lit,lit*(1.-mirror)+mirror*sky(r,0.),fresh.x),waterShelter);
  vec3 seen=vec3(1.);
  #ifdef LIGHT_SUN_VISIBILITY
  seen=lightSunVisibility(p,up);
  #endif
  lit+=fresh.x*min(sunGlint(up,-ray,nv,fresh.z)*smoothstep(-.02,.06,uSkySun.y),${BRIGHTEST_GLINT})*uSunCol*seen;
 }
 return applyFog(lit,distant);
}`,
  };
}
