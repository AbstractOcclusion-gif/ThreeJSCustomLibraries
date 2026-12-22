import {gradeShader} from '../../../src/camera/grade-shader.js';
import {valleyHaze} from '../inland/mist.js';
import {rangeGLSL} from '../weather/range.js';
import {profileGLSL} from '../weather/profile.js';
import {projectedLight} from '../weather/transmission.js';
// The globe stays underneath the live tiles. Resolve cells from eye-relative
// kilometres to avoid subtracting two Mercator coordinates in float32.
export const maskShader = `
uniform int franceBits;
uniform vec2 franceXY;
uniform vec3 franceEast,franceSouth;
bool underFrance(vec3 rel){
 if(franceBits==0||length(rel)>34.)return false;
 vec2 p=vec2(dot(rel,franceEast),dot(rel,franceSouth));
 float h=6371.+heightKm+dot(rel,vertical);
 float c=max(.05,length(vertical.xy));
 // Second order Mercator around the eye, including convergence.
 vec2 q=p/h;
 q+=vec2(-q.x*q.y,.5*(q.x*q.x-q.y*q.y))*vertical.z/c;
 vec2 cell=franceXY+q*(4096./6.28318530718/c);
 ivec2 ij=ivec2(floor(cell));
 if(any(lessThan(ij,ivec2(0)))||any(greaterThan(ij,ivec2(2))))return false;
 return (franceBits&(1<<(ij.x+3*ij.y)))!=0;
}`;
const shared = `
varying vec3 relativePosition,world,norm;
varying vec2 tile;
`;
export const vertex =
  shared +
  `
attribute float metres;
void main(){
 world=vec3(position.x,metres,position.z);
 relativePosition=(modelMatrix*vec4(position,1.)).xyz;
 norm=normal;
 tile=uv;
 gl_Position=projectionMatrix*viewMatrix*vec4(relativePosition,1.);
}`;
export const fragment =
  shared +
  `
uniform float heightKm,cloudAmount,fade,hasParent,photoSize,parentSize,baseHeight;
uniform vec3 sun,vertical,localSun,offsetUV;
uniform vec2 puffSize,viewport;
uniform int childrenMask;
uniform bool surveyGrid;
uniform sampler2D gulf,puffImage,ortho,parentPhoto;
` +
  valleyHaze +
  rangeGLSL +
  profileGLSL +
  projectedLight +
  `
vec2 insetUV(vec2 q,float size){return (q*(size-2.)+1.)/size;}
vec3 ground(){
 ivec2 ij=ivec2(clamp(floor(tile*4.),vec2(0.),vec2(3.)));
 if((childrenMask&(1<<(ij.x+4*ij.y)))!=0)discard;
 float d=length(relativePosition),mu=dot(sun,vertical);
 vec3 n=normalize(norm);
 vec3 c=mix(vec3(.214,.304,.175),vec3(.39,.35,.30),smoothstep(.2,.8,1.-n.y));
 if(hasParent>0.)c=texture2D(parentPhoto,insetUV(offsetUV.xy+tile*offsetUV.z,parentSize)).rgb;
 if(photoSize>0.){
 vec2 edge=min(tile,1.-tile);
 float transition=mix(1.,smoothstep(.0,.045,min(edge.x,edge.y)),hasParent);
 c=mix(c,texture2D(ortho,insetUV(tile,photoSize)).rgb,fade*transition);
 }
 c=clamp((c-vec3(.053,.065,.09))*1.19+vec3(.029,.039,.017),.037,.98);
 float shade=1.;
 if(projected&&castShadows&&cloudAmount>0.){
 float weight;
 float opening=lightAt(relativePosition,world.y*.001,weight);
 shade=mix(1.,.19+.81*opening,weight);
 }
 vec3 rgb=valleySurface(c,mu,max(0.,dot(localSun,n)),shade,rainAt(world.x));
 if(puffSize.x>0.&&cloudAmount>0.&&(heightKm>.62||world.y>620.)){
 vec4 puff=texture2D(puffImage,gl_FragCoord.xy/puffSize);
 float front=valleyMode>0.&&heightKm<lowBand.y?inFront(puff,d):puff.a;
 vec3 cloud=vec3(.012,.017,.024)+smoothstep(-.05,.24,mu)*(vec3(.04,.081,.14)+vec3(1.,.91,.78)*puff.r/max(.001,puff.g)*1.36);
 rgb=mix(rgb,cloud,front*puff.g);
 }
 if(surveyGrid){
 vec2 edge=min(tile,1.-tile)/max(fwidth(tile),vec2(.000001));
 rgb=mix(rgb,vec3(.07,.87,.82),.74*(1.-smoothstep(.2,1.35,min(edge.x,edge.y))));
 }
 return valleyAir(rgb,world,d,mu);
}
` +
  gradeShader('ground()', '')
    .replace('varying vec2 vUv;', '')
    .replace('vUv-.5', 'gl_FragCoord.xy/viewport-.5');
