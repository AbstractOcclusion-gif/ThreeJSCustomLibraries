import {SITE_GLSL} from './atlantic.js';
import {mosaicGLSL} from './mosaic.js';
import {formationGLSL} from './formations.js';
import {localBase, localTop} from './flyby-field.js';
// Both passes use the same planet-fixed coordinates in kilometres. A
// filtered pair of bank fields varies density and tower height.
// Shear before rotating so a shift of one tile along either texture axis
// changes both displacement phases. The shears alone preserve area.
export const weatherVariation = `
${mosaicGLSL}
${formationGLSL}
uniform bool grouped;
uniform float clockSeconds;
uniform vec3 siteFlow;
vec2 plane(vec3 n,float pole){
 // Conformal charts preserve circular lobes. The two charts overlap around the equator.
 return 2.*radius*n.xy/(1.+pole*n.z);
}
vec2 windAt(vec3 n,vec2 velocity,float pole){
 // Lab time-lapse uses the integrated local wind. Keep distant charts
 // on their own instantaneous wind, never the observing camera's.
 if(siteFlow.z!=0. && abs(clockSeconds-siteFlow.z)<.01)
   velocity=mix(velocity,siteFlow.xy/siteFlow.z,1.-smoothstep(.012,.036,length(n-${SITE_GLSL})));
 vec3 e=normalize(vec3(-n.y,n.x,.000001));
 vec3 v=e*velocity.x+cross(n,e)*velocity.y;
 float scale=2./(1.+pole*n.z);
 return scale*(v.xy-n.xy*(.5*scale*v.z*pole));
}
const float cellSpan=19.7;
const float BANK_MEAN=.5;
const mat2 cellRotation=mat2(.8,.6,-.6,.8);
// The weather of this place, blended between two archived times.
vec4 regime=vec4(0.);
void readRegime(vec3 n){
 if(!meteo)return;
 vec3 c=cubeUV(n);
 vec2 st=(c.xy*47.5+144.)/193.;
 vec4 a=textureLod(weatherCube,vec3(st,c.z+36.+weatherTime.x*6.),0.);
 vec4 b=textureLod(weatherCube,vec3(st,c.z+36.+weatherTime.y*6.),0.);
 regime=(mix(a,b,weatherTime.z)*255.-128.)/127.;
}
vec4 regionalCells(vec2 p){
 vec4 gust=textureLod(weatherCube,vec3(p/713.,72.),0.)-.5;
 vec2 q=p;
 q.x+=4.5*sin(.096*q.y)+2.5*sin(.041*q.y);
 q.y+=4.1*sin(.104*q.x);
 vec2 uv=(cellRotation*(grouped?mix(p,q,.64):q)+gust.xy*2.85)/cellSpan;
 if(!grouped)return vec4(uv,gust.zw);
 // Blend unrelated banks with a slower, independently phased field.
 // At a given position all heights, shadows and orbital columns agree.
 vec4 banks=bankMosaic(p,gust.xy*17.);
 vec2 group=mix(banks.rg,banks.ba,smoothstep(-.18,.18,gust.x-.32*gust.y));
 float mass=dot(group,vec2(.52,.63))+.25*gust.z;
 float crown=dot(group,vec2(.35,.68))+.32*gust.w;
 if(meteo||formation!=vec4(0.)){
   // Regional banks still vary the amount a little inside the pattern.
   vec2 form=meteo?regimeAt(p,regime):formationAt(p);
   float pattern=meteo?min(1.,length(regime.xy)+abs(regime.z)):1.;
   mass=mix(mass,mix(BANK_MEAN,mass,.3),pattern)+form.x/.93;
   // Reach the same altitude as the tops of the local march.
   float summit=cloudLift+${localBase}+${(localTop - localBase).toFixed(3)}/form.y;
   crown=1.-((lowBand.y-lowBand.x)/max(.15,summit-lowBand.x)-1.)/.87;
 }
 return vec4(uv,mass,crown);
}
float cellCut(float cover,vec4 cells){
 float base=mix(1.05,.51,cover);
 if(!grouped)return clamp(base-.48*cells.z,.5,1.05);
 return clamp(base+.31-.93*cells.z,.255,1.05);
}
float crownScale(vec4 cells){
 return grouped?1.+.87*(1.-clamp(cells.w,!meteo&&formation==vec4(0.)?0.:-30.,1.)):1.+.42*(.5-cells.w);
}
float formationTop(float share){return cloudLift+${localBase}+${(localTop - localBase).toFixed(3)}*share;}
float formationRoof(){return formationTop(formationFrame.w);}
float bankCover(float cover,vec4 cells,float grain){
 // Approximate integrated extinction from the same threshold as the march.
 float cut=cellCut(cover,cells);
 return smoothstep(.02,.23,cover)*smoothstep(.025,.56,.903-cut+.26*(grain-.42));
}
`;
