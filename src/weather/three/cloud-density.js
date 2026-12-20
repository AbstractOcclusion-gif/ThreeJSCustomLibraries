// Glider library adaptation: instance uniforms and caller-owned asset URLs.
// atmosphere/cloud-density.js -- the volumetric cloud density field of the dynamic sky (from OceanPlayTest, 14 Oct 2026; shared since 16 Oct); noise assets in library/embedded/sky.
import * as THREE from 'three';

export function createCloudUniforms(){return {
  tCloudBase: {value:null}, tCloudDetail: {value:null}, uCloudOn:{value:0},
  tCloudWeather:{value:null},uCloudMapScale:{value:30000},uCloudMapVariation:{value:.35},
  tCirrus:{value:null},uCirrusOn:{value:0},uCirrusOpacity:{value:.22},uCirrusAltitude:{value:4500},uCirrusScale:{value:16000},uCirrusOffset:{value:new THREE.Vector2()},
  uCloudBottom:{value:700}, uCloudThickness:{value:450}, uCloudScale:{value:3500},
  uCloudCoverage:{value:.55}, uCloudDensity:{value:.012}, uCloudDetail:{value:.25},
  uCloudOffset:{value:new THREE.Vector2()}, uCloudDetailOffset:{value:new THREE.Vector2()}, uCloudLift:{value:0}, uCloudSteps:{value:16}
};}
// What lights a cloud sample (CLOUD_LIGHT_GLSL): the sun's colour as the clouds see it, the sky's settings and the storm flash.
// One set per sky: the capture and the fly-through pass read the same objects. sunColor: the sky's own THREE.Color.
export function createCloudLightUniforms(sunColor){return {
  uDynamicSunColor:{value:sunColor}, uCloudBrightness:{value:1}, uCloudAmbient:{value:1},
  uFlashPosition:{value:new THREE.Vector2()}, uFlashStrength:{value:0}
};}
// Layer drift ratios relative to the cloud wind: the weather map lags, the detail
// erosion leads and the base noise rises slowly, so forms shear and boil instead of
// sliding as one rigid sheet.
export const CLOUD_DRIFT=Object.freeze({weatherMap:.6,detail:1.35,lift:.08});
// Shared by the sky capture and airborne light transport. Height-shaped 3D
// Perlin/Worley noise, coverage remapping and height-dependent detail erosion follow
// the Nubis/Enviro density path. The sun march uses geometric segments: short near the
// sample for self-shadow creases, long far out, each weighted by the length it covers.
export const CLOUD_GLSL = /* glsl */`
#ifndef OCEAN_CLOUD_DENSITY
#define OCEAN_CLOUD_DENSITY
uniform highp sampler3D tCloudBase, tCloudDetail;
uniform sampler2D tCloudWeather;uniform float uCloudMapScale,uCloudMapVariation;
uniform sampler2D tCirrus;uniform float uCirrusOn,uCirrusOpacity,uCirrusAltitude,uCirrusScale;uniform vec2 uCirrusOffset;
float cirrusOpacityAt(vec2 xz){
  if(uCirrusOn<.5)return 0.0;
  vec2 uv=(xz-uCirrusOffset)/uCirrusScale;
  float n=texture2D(tCirrus,uv).r*.7+texture2D(tCirrus,uv*2.03+vec2(.23,.41)).g*.3;
  return smoothstep(.3,.8,n)*uCirrusOpacity;
}
uniform float uCloudOn,uCloudBottom,uCloudThickness,uCloudScale,uCloudCoverage,uCloudDensity,uCloudDetail,uCloudSteps,uCloudLift;
uniform vec2 uCloudOffset,uCloudDetailOffset;
const float CLOUD_WEATHER_DRIFT=${CLOUD_DRIFT.weatherMap};
const float CLOUD_SHEAR=.08;            // horizontal noise shift per unit height (wind shear)
const float CLOUD_BASE_SOFTNESS=.08;    // normalised height over which the flat base fades in
const float CLOUD_TOP_TAPER=.6;         // fraction of the local top where the dome starts tapering
const float CLOUD_DETAIL_FREQUENCY=4.0; // detail noise octaves per base noise period
const float CLOUD_WISP_HEIGHT=.2;       // normalised height below which erosion makes wisps, above it billows
const float CLOUD_CORE_EROSION=.5;      // erosion kept inside dense cores so bodies stay solid
const float CLOUD_FAR_EROSION=.5;       // mean erosion assumed by the cheap far shadow samples
const float CLOUD_FINE_FREQUENCY=5.0;   // fine detail periods per detail noise period: the grain a close view needs
const float CLOUD_FINE_EROSION=1.5;     // strength of the fine erosion over the detail erosion (uCloudDetail)
const int   CLOUD_SUN_SAMPLES=6;        // geometric sun segments; the first half use full detail
const float CLOUD_SUN_RANGE=4000.0;     // maximum sun path considered for self-shadowing (m)
// Low-frequency shape without detail erosion: empty-space skipping and far shadow samples.
float cloudShapeAt(vec3 p,out float h,out vec3 uv){
  h=(p.y-uCloudBottom)/uCloudThickness;
  if(h<=0.0 || h>=1.0 || uCloudCoverage<=0.0) return 0.0;
  uv=vec3(p.x-uCloudOffset.x,p.y-uCloudLift,p.z-uCloudOffset.y)/uCloudScale;
  vec4 weather=texture2D(tCloudWeather,(p.xz-uCloudOffset*CLOUD_WEATHER_DRIFT)/uCloudMapScale);
  float coverage=clamp(uCloudCoverage+(weather.r-.5)*uCloudMapVariation,0.0,1.0);
  uv.xz+=h*CLOUD_SHEAR;
  vec4 n=texture(tCloudBase,uv);
  float fbm=dot(n.gba,vec3(.625,.25,.125));
  float shape=clamp((n.r+1.0-fbm)/(2.0-fbm),0.0,1.0);
  float top=mix(.45,1.0,weather.g);
  shape*=smoothstep(0.0,CLOUD_BASE_SOFTNESS,h)*(1.0-smoothstep(top*CLOUD_TOP_TAPER,top,h));
  return clamp((shape-(1.0-coverage))/max(coverage,.01),0.0,1.0);
}
// The shape eaten into by one read of the detail noise, at strength times the detail setting. noise: the three Worley
// octaves of the detail volume, which it keeps in g, b and a (r is empty).
float cloudEroded(float density,float h,vec3 noise,float strength){
  float detail=dot(noise,vec3(.625,.25,.125));
  // Wispy near the base, billowing cauliflower higher up.
  float modifier=mix(detail,1.0-detail,clamp(h/CLOUD_WISP_HEIGHT,0.0,1.0));
  float erosion=min(modifier*uCloudDetail*strength,1.0)*mix(1.0,CLOUD_CORE_EROSION,density);
  return clamp((density-erosion)/max(1.0-erosion,.01),0.0,1.0);
}
// The detailed density with a second, finer erosion on top: fine 0..1 is how much of it (0 = cloudDensityAt). A dome
// seen from under the layer never needs it; a march close to the clouds does (the fly-through pass).
float cloudDensityNear(vec3 p,float fine){
  float h;vec3 uv;float density=cloudShapeAt(p,h,uv);
  if(density<=0.0) return 0.0;
  if(uCloudDetail>0.0){
    vec3 duv=(uv+vec3(-uCloudDetailOffset.x,0.0,-uCloudDetailOffset.y)/uCloudScale)*CLOUD_DETAIL_FREQUENCY;
    density=cloudEroded(density,h,texture(tCloudDetail,duv).gba,1.0);
    if(fine>0.0 && density>0.0) density=cloudEroded(density,h,texture(tCloudDetail,duv*CLOUD_FINE_FREQUENCY).gba,fine*CLOUD_FINE_EROSION);
  }
  return density*uCloudDensity;
}
// detailed=false skips the erosion fetch: far shadow samples and empty-space tests.
float cloudDensityAt(vec3 p,bool detailed){
  if(detailed) return cloudDensityNear(p,0.0);
  float h;vec3 uv;float density=cloudShapeAt(p,h,uv);
  return density<=0.0 ? 0.0 : density*(1.0-uCloudDetail*CLOUD_FAR_EROSION)*uCloudDensity;
}
float cloudDensityAt(vec3 p){return cloudDensityAt(p,true);}
// Optical depth toward the sun. Segment i covers L0*2^i so the near creases get
// resolved and the far path still integrates all the cloud it crosses.
float cloudSunOpticalDepth(vec3 p,vec3 sun){
  if(sun.y<=.005) return 1e4;
  float start=max(0.0,(uCloudBottom-p.y)/sun.y);
  float end=max(0.0,(uCloudBottom+uCloudThickness-p.y)/sun.y);
  float range=min(end-start,CLOUD_SUN_RANGE);
  if(range<=0.0) return 0.0;
  float segment=range/(exp2(float(CLOUD_SUN_SAMPLES))-1.0), t=start, tau=0.0;
  for(int i=0;i<CLOUD_SUN_SAMPLES;i++){
    vec3 q=p+sun*(t+segment*.5);
    tau+=cloudDensityAt(q,i<CLOUD_SUN_SAMPLES/2)*segment;
    t+=segment;segment*=2.0;
  }
  return tau;
}
float cloudSunTransmittance(vec3 p,vec3 sun){
  if(sun.y<=.005) return 0.0;
  vec2 highCloud=p.xz+sun.xz*max(0.0,(uCirrusAltitude-p.y)/sun.y);
  return exp(-cloudSunOpticalDepth(p,sun))*(1.0-cirrusOpacityAt(highCloud));
}
// Lower-cost transport for sunlight reaching scene surfaces and the air below the clouds.
float cloudGroundTransmittance(vec3 p,vec3 sun){
  if(sun.y<=.01) return 1.0;
  float tau=0.0;
  if(uCloudOn>.5 && uCloudCoverage>0.0){
    float entry=max(0.0,(uCloudBottom-p.y)/sun.y);
    float exitDistance=(uCloudBottom+uCloudThickness-p.y)/sun.y;
    float segment=clamp(exitDistance-entry,0.0,CLOUD_SUN_RANGE)/float(CLOUD_SUN_SAMPLES);
    if(segment>0.0){
      for(int i=0;i<CLOUD_SUN_SAMPLES;i++){
        vec3 samplePosition=p+sun*(entry+(float(i)+.5)*segment);
        tau+=cloudDensityAt(samplePosition,false)*segment;
      }
    }
  }
  vec2 highCloud=p.xz+sun.xz*max(0.0,(uCirrusAltitude-p.y)/sun.y);
  return exp(-tau)*(1.0-cirrusOpacityAt(highCloud));
}
#endif
`;

// The light one cloud sample sends toward the eye. Shared by the sky capture (dynamic-sky.js) and the fly-through pass
// (cloud-flight.js), so a cloud looks the same painted on the dome and marched around the camera. Needs CLOUD_GLSL first.
export const CLOUD_LIGHT_GLSL = /* glsl */`
#ifndef OCEAN_CLOUD_LIGHT
#define OCEAN_CLOUD_LIGHT
uniform vec3 uDynamicSunColor; uniform float uCloudBrightness,uCloudAmbient;
uniform vec2 uFlashPosition; uniform float uFlashStrength;
const float CLOUD_PHASE_FORWARD=.8, CLOUD_PHASE_BACK=-.3, CLOUD_PHASE_BACK_WEIGHT=.35;
const int   CLOUD_SCATTER_OCTAVES=3;
const float CLOUD_SCATTER_ATTENUATION=.5, CLOUD_SCATTER_CONTRIBUTION=.5, CLOUD_POWDER_STRENGTH=.7, CLOUD_AMBIENT_BASE=.35, CLOUD_AMBIENT_CORE=.6, CLOUD_MIN_TRANSMITTANCE=.015;
const vec2  CLOUD_FADE_RANGE=vec2(8000.0,22000.0); // m from the eye: clouds fade out between the two, none is drawn past the second
const vec3  CLOUD_FLASH_COLOR=vec3(.65,.78,1.0);   // storm flash seen through cloud
const float CLOUD_FLASH_RADIUS=500.0;              // m the flash lights around its centre
const float CLOUD_FLASH_HEIGHT=.4;                 // height of the flash in the layer, as a share of its thickness
const float INV_FOUR_PI=.0795774715;
float henyeyGreenstein(float mu,float g){float gg=g*g;return INV_FOUR_PI*(1.0-gg)/pow(max(1.0+gg-2.0*g*mu,.0001),1.5);}
float cloudPhase(float mu,float scale){ return mix(henyeyGreenstein(mu,CLOUD_PHASE_FORWARD*scale),henyeyGreenstein(mu,CLOUD_PHASE_BACK*scale),CLOUD_PHASE_BACK_WEIGHT); }
vec3 cloudOctavePhases(float mu){ vec3 phases;float attenuation=1.0; for(int k=0;k<CLOUD_SCATTER_OCTAVES;k++){phases[k]=cloudPhase(mu,attenuation);attenuation*=CLOUD_SCATTER_ATTENUATION;} return phases; }
float cloudSunScattering(float tau,float mu,vec3 phases){
  float sum=0.0,attenuation=1.0,contribution=1.0;
  for(int k=0;k<CLOUD_SCATTER_OCTAVES;k++){ sum+=contribution*exp(-tau*attenuation)*phases[k]; attenuation*=CLOUD_SCATTER_ATTENUATION;contribution*=CLOUD_SCATTER_CONTRIBUTION; }
  float powder=mix(1.0,1.0-exp(-2.0*tau),CLOUD_POWDER_STRENGTH*clamp(-mu,0.0,1.0));
  return sum*powder;
}
// density: cloudDensityAt(p); sunDepth: cloudSunOpticalDepth(p,sun), handed in so a march may share it between samples;
// sunGain: the sun at this sample over the weather's sunlight at the ground (1 for the capture, which sees the layer from
// under it); mu: cosine between the view ray and the sun; phases: cloudOctavePhases(mu); skyAmbient: the sky's light on
// the cloud; cirrusShadow: what the cirrus above lets through of the sun.
vec3 cloudSampleLight(vec3 p,float density,float sunDepth,float sunGain,float mu,vec3 phases,vec3 skyAmbient,float cirrusShadow){
  float h=clamp((p.y-uCloudBottom)/uCloudThickness,0.0,1.0);
  float core=clamp(density/max(uCloudDensity,1e-5),0.0,1.0);
  vec3 ambient=skyAmbient*mix(CLOUD_AMBIENT_BASE,1.0,h)*(1.0-CLOUD_AMBIENT_CORE*core);
  vec3 direct=uDynamicSunColor*(uCloudBrightness*sunGain)*cloudSunScattering(sunDepth,mu,phases)*cirrusShadow;
  if(uFlashStrength>0.0){
    vec3 offset=vec3(p.x-uFlashPosition.x,p.y-uCloudBottom-uCloudThickness*CLOUD_FLASH_HEIGHT,p.z-uFlashPosition.y)/CLOUD_FLASH_RADIUS;
    direct+=CLOUD_FLASH_COLOR*uFlashStrength*exp(-dot(offset,offset));
  }
  return ambient+direct;
}
#endif
`;
export async function loadCloudNoise(baseUrl,{fetch:fetcher=globalThis.fetch,signal}={}){
 const results=await Promise.allSettled(['base-64','detail-32'].map(async name=>{
  const response=await fetcher(new URL('enviro-cloud-'+name+'.rgba',baseUrl).href,{signal});
  if(!response.ok)throw Error('Cloud noise '+response.status+': '+name);
  const size=name.endsWith('64')?64:32,bytes=new Uint8Array(await response.arrayBuffer());
  if(bytes.length!==size**3*4)throw Error('Invalid cloud noise size: '+name);
  const texture=new THREE.Data3DTexture(bytes,size,size,size);texture.format=THREE.RGBAFormat;texture.type=THREE.UnsignedByteType;
  texture.minFilter=texture.magFilter=THREE.LinearFilter;texture.wrapS=texture.wrapT=texture.wrapR=THREE.RepeatWrapping;texture.unpackAlignment=1;texture.needsUpdate=true;return texture;
 }));
 const textures=results.filter(r=>r.status==='fulfilled').map(r=>r.value),failure=results.find(r=>r.status==='rejected');
 if(failure||signal?.aborted){textures.forEach(t=>t.dispose());throw failure?.reason??new Error('Cloud load aborted');}
 return textures;
}
