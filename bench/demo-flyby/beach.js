import {SURF_GLSL} from '../../src/water/ocean/surf-waves.js';
import {FOAM_GLSL} from '../../src/water/ocean/foam-glsl.js';

// The swash and the return front share one arrival time. Phase perturbations
// are periodic over the wrapped kit beat and don't scroll the coast map.
export const arrivalGLSL = `
vec3 localArrival(vec2 p){
 float t=uSurfBeatTime/uSurfPeriod;
 float lobe=sin(dot(p,vec2(.21,-.135))+t*SURF_TWO_PI);
 float fringe=sin(dot(p,vec2(.321,.372))-t*SURF_TWO_PI*2.);
 return vec3(t+.051*lobe+.028*fringe,lobe,fringe);
}`;

// WebGPUWater's thin film and drying deposit, using the Three.js port on
// the visible ground. No extra mesh, scene capture or new texture asset.
export const beachGLSL = `
${SURF_GLSL}
${arrivalGLSL}
const float uSurfaceDetailLod=0.;
${FOAM_GLSL}
uniform sampler2D beachLace;
uniform bool beachWash,returnFlow;
uniform float runupGain,surfGain;
vec3 washSand(vec3 sand,vec3 site,float range,float pixel){
 if(!beachWash||runupGain<=.001||site.y>3.5||range>360.||pixel>1.5)return sand;
 vec4 bed=shoreField(site.xz);
 if(bed.x>1.5||bed.x< -14.||bed.w>.46)return sand;
 vec2 uv=detailUV(site.xz);
 float beach=detailWeight(uv)*smoothstep(.24,.62,textureLod(groundWeights,uv,0.).b);
 beach*=(1.-smoothstep(.2,.46,bed.w))*(1.-smoothstep(2.,3.5,site.y));
 beach*=(1.-smoothstep(210.,360.,range))*(1.-smoothstep(.6,1.5,pixel));
 beach*=smoothstep(-14.,-9.,bed.x)*(1.-smoothstep(.1,1.5,bed.x));
 if(beach<.005)return sand;
 // The baked vector on dry ground points back to the nearest water.
 vec2 normal=-bed.yz/max(.25,length(bed.yz));
 float grade=clamp(bed.w*.45,.055,.20);
 float beat=localArrival(site.xz).x;
 vec2 levels=evaluateSurfSwash(site.xz,normal,grade,runupGain,beat*uSurfPeriod);
 float rise=max(0.,-bed.x)*grade;
 float feather=.035+grade*pixel;
 if(rise>max(levels.x,levels.y)+uSurfSwashFoamWidth+feather)return sand;
 float film=1.-smoothstep(-feather,feather,rise-levels.x);
 float wet=1.-smoothstep(-feather,feather,rise-max(levels.x,levels.y));
 vec3 glaze=mix(sand,sand*.58+vec3(.01,.025,.028),wet);
 vec3 sheet=mix(glaze,sand*.37+vec3(.012,.19,.205),film);
 if(returnFlow&&surfGain>.001){
   float phase=fract(beat-.5);
   float age=smoothstep(SURF_SWASH_UPRUSH,1.,phase);
   float env=smoothstep(SURF_SWASH_UPRUSH,SURF_SWASH_DEPOSIT_PEAK,phase)
            *(1.-smoothstep(SURF_SWASH_DEPOSIT_PEAK,1.,phase));
   float width=max(.01,.56*uSurfSwashFoamWidth+feather);
   float lip=1.-smoothstep(0.,width,abs(rise-levels.x));
   float deposit=env*(1.-smoothstep(0.,width,abs(rise-levels.y)));
   float cover=max(lip,deposit)*uSurfSwashFoam;
   float erosion=age*deposit*uSurfSwashFoamDissolve*SURF_SWASH_ERODE_MAX;
   vec2 atlas=site.xz/uSurfFoamTileSize;
   float pattern=textureGrad(beachLace,atlas,groundDx/uSurfFoamTileSize,groundDy/uSurfFoamTileSize).r;
   float foam=foamDissolveEroded(pattern,cover,uSurfFoamFeather,erosion);
   // Keep the sand visible through thinning lace, especially in sun.
   float opacity=mix(.43,.88,pattern)*smoothstep(.0,.42,cover);
   sheet=mix(sheet,uSurfFoamColor,opacity*min(1.,foam*surfGain*uSurfFoamOpacity));
 }
 return mix(sand,sheet,beach);
}`;
