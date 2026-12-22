import {AIR, airGLSL} from '../weather/sun-columns.js';
import {localWeight} from '../weather/flyby-field.js';
import {layers17} from '../weather/flyby-compose.js';
import {scattering} from '../atmosphere.js';
import {gradeShader} from '../../../src/camera/grade-shader.js';
import {valleyHaze} from '../inland/mist.js';
import {rangeGLSL, resolveGLSL} from '../weather/range.js';
import {profileGLSL} from '../weather/profile.js';
import {projectedLight} from '../weather/transmission.js';
// The globe stays underneath the live tiles. Resolve cells from eye-relative
// kilometres to avoid subtracting two Mercator coordinates in float32.
export const maskShader = `
uniform int franceBits,midBits,farBits;
uniform vec2 franceXY,midXY,farXY;

bool insideGrid(vec2 cell,int bits){
 ivec2 ij=ivec2(floor(cell));
 if(any(lessThan(ij,ivec2(0)))||any(greaterThan(ij,ivec2(2))))return false;
 return (bits&(1<<(ij.x+3*ij.y)))!=0;
}
bool underFrance(vec3 rel){
 if((franceBits|midBits|farBits)==0||length(rel)>480.)return false;
 vec2 p=vec2(dot(rel,franceEast),dot(rel,franceSouth));
 float h=6371.+heightKm+dot(rel,vertical);
 float c=max(.05,length(vertical.xy));
 vec2 q=p/h;
 if(dot(q,q)<.000022*c*c){
   q+=vec2(-q.x*q.y,.5*(q.x*q.x-q.y*q.y))*vertical.z/c;
   q/=c;
 }else{
   // Relative longitude and Mercator latitude. No date-line discontinuity.
   vec3 n=normalize(vertical*h+franceEast*p.x+franceSouth*p.y);
   q=vec2(atan(p.x,c*h+vertical.z*p.y),atanh(vertical.z)-atanh(n.z));
 }
 q*=4096./6.28318530718;
 return insideGrid(franceXY+q,franceBits)||
        insideGrid(midXY+q*.25,midBits)||
        insideGrid(farXY+q*.0625,farBits);
}`;
const shared = `
varying vec3 relativePosition,world,norm;
varying vec2 tile;
`;
export const vertex =
  shared +
  `
attribute float metres,initialHeight;
uniform float morph;
uniform vec3 tileUp;
void main(){
 float rise=(initialHeight-metres)*(1.-morph);
 world=vec3(position.x,metres+rise,position.z);
 relativePosition=(modelMatrix*vec4(position,1.)).xyz+tileUp*(rise*.001);
 norm=normal;
 tile=uv;
 gl_Position=projectionMatrix*viewMatrix*vec4(relativePosition,1.);
}`;
const cellUniforms = `
uniform int childrenMask,grandMask;
uniform vec2 grandOrigin;
`;
const cellClip = ` ivec2 ij=ivec2(clamp(floor(tile*4.),vec2(0.),vec2(3.)));
 if(grandMask!=0){
   ivec2 g=ivec2(floor(tile*16.+grandOrigin));
   if(all(greaterThanEqual(g,ivec2(0)))&&all(lessThan(g,ivec2(3)))&&
      (grandMask&(1<<(g.x+3*g.y)))!=0)discard;
 }
 if((childrenMask&(1<<(ij.x+4*ij.y)))!=0)discard;
`;
export const depthStart =
  shared +
  cellUniforms +
  `
void main(){${cellClip}`;
export const fragment =
  shared +
  `
uniform float heightKm,cloudAmount,fade,hasParent,photoSize,parentSize,baseHeight;
uniform vec3 sun,vertical,localSun,offsetUV;
uniform vec2 puffSize,viewport;
${cellUniforms}
uniform bool surveyGrid;
uniform sampler2D gulf,puffImage,ortho,parentPhoto,globe;
uniform vec4 atlasUV;
` +
  valleyHaze +
  rangeGLSL +
  resolveGLSL +
  layers17 +
  'uniform bool shaftsOn;' +
  airGLSL +
  profileGLSL +
  projectedLight +
  `
uniform sampler2D optics;
uniform int samples;
const float radius=6371.;
` +
  scattering +
  `
float sunInAir(vec3 p,float h){return 1.;}
` +
  `
vec2 insetUV(vec2 q,float size){return size==256.?q:(q*(size-2.)+1.)/size;}
vec3 ground(){
${cellClip}
 float d=length(relativePosition),mu=dot(sun,vertical);
 vec3 n=normalize(norm);
 vec3 c=texture2D(globe,atlasUV.xy+tile*atlasUV.zw).rgb;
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
 vec3 air=airPoint(world,relativePosition);
 vec3 rgb=valleySurface(c,mu,max(0.,dot(localSun,n)),shade,rainAt(air.x));
 vec3 dir=relativePosition/max(.0001,d);
 if(d>2.)rgb=mix(rgb,scatter(vertical*(radius+heightKm),dir,0.,d,true,rgb),smoothstep(2.,9.,d));
 rgb=mix(rgb,valleyAir(rgb,air,d,mu),1.-smoothstep(6.,14.,heightKm));
 if(puffSize.x>0.&&cloudAmount>0.&&(fly17||heightKm>.62||world.y>620.)){
 vec2 uv=gl_FragCoord.xy/puffSize;
 vec4 local17=vec4(0.,0.,0.,1.),puff;
 if(fly17)layers17(uv,surfaceCode(d,heightKm),puff,local17);
 else puff=clipWeather?resolveWeather(puffImage,uv,d,heightKm):texture2D(puffImage,uv);
 float front=clipWeather?1.:valleyMode>0.&&heightKm<lowBand.y?inFront(puff,d):puff.a;
 vec3 cloud=vec3(.012,.017,.024)+smoothstep(-.05,.24,mu)*(vec3(.04,.081,.14)+vec3(1.,.91,.78)*puff.r/max(.001,puff.g)*1.36);
 if(front*puff.g>.001){
   if(clipWeather){
     float sunlit=smoothstep(-.13,.3,mu);
     vec3 beam=toSun(3.,mu)*pow(max(.0,mu+.035),.57);
     cloud=vec3(.009,.014,.025)+sunlit*vec3(.035,.075,.132)+beam*(puff.r/max(.001,puff.g))*vec3(1.25,1.34,1.47);
     cloud=mix(cloud,vec3(.39,.55,.75)*sunlit,.42*smoothstep(20.,155.,d)*smoothstep(4.,15.,heightKm));
   }
   rgb=mix(rgb,cloudAir(cloud,dir,d,mu),front*puff.g);
 }
 vec3 shaftBeam=toSun(1.6,mu)*vec3(1.,.9,.74);
 float air17=shaftsOn?sunAir(dir,min(d,${AIR.reachKm}))*mix(1.,.5,puff.g*front):0.;
 rgb=litAir(rgb,dir,mu,air17,puff.b,shaftBeam);
 if(fly17){
   rgb=compose17(rgb,local17,1.);
   rgb=litAir(rgb,dir,mu,air17*.3*(1.-local17.a)*${localWeight},puff.b,shaftBeam);
 }
 }
 if(surveyGrid){
 vec2 edge=min(tile,1.-tile)/max(fwidth(tile),vec2(.000001));
 rgb=mix(rgb,vec3(.07,.87,.82),.74*(1.-smoothstep(.2,1.35,min(edge.x,edge.y))));
 }
 return rgb;
}
` +
  gradeShader('ground()', '')
    .replace('varying vec2 vUv;', '')
    .replace('vUv-.5', 'gl_FragCoord.xy/viewport-.5');
