import {freshwaterGLSL} from './freshwater.js';
import {REGION} from './region.js';
// Linear-light material shared by the two planetary paths and the Flyby clipmap.
// R/G are signed edge distances. BA carries phase along the channel, at
// different amplitude for perennial streams and seasonal beds.
export const corridorGLSL = `
${freshwaterGLSL}
uniform sampler2D corridors;
uniform vec3 visibleNetworks;
uniform float routeTime;
float terrainHash(vec2 q){
 vec3 v=fract(q.xyx*.1031);
 v+=dot(v,v.yzx+33.33);
 return fract((v.x+v.y)*v.z);
}
float channelNoise(vec2 q){
 vec2 a=floor(q),b=fract(q);
 b=b*b*(3.-2.*b);
 return mix(mix(terrainHash(a),terrainHash(a+vec2(1.,0.)),b.x),
            mix(terrainHash(a+vec2(0.,1.)),terrainHash(a+1.),b.x),b.y);
}
vec3 paintWays(vec3 base,vec2 p,vec2 uv,float footprint,float fade,float fresnel,float wetness,out float ink){
 ink=0.;
 fade*=1.-smoothstep(8.,34.,footprint);
 if(fade<.001)return base;
 #ifdef STREAMED_MARKINGS
 vec2 atlas=corridorUV(uv);
 #else
 vec2 atlas=uv;
 #endif
 vec4 mask=textureLod(corridors,atlas,clamp(log2(max(footprint,.1)/4.),0.,2.));
 // Most terrain has neither a line nor a bank. Avoid a per-pixel lookup
 // of the four adjacent fade weights and both material paths there.
 if(mask.r>.90 && mask.g>.85)return base;
 vec2 edge=mask.rg*15.-10.;
 #ifdef BAY_STREETS
 // A 3.91 m texel can span a narrow street. Restore part of the signed
 // width lost to bilinear filtering, tapering out above the rooftops.
 float closeRoad=1.-smoothstep(1.6,5.,footprint);
 edge.x-=.72*closeRoad;
 #endif
 float aa=clamp(footprint*.42,.45,2.);
 vec2 coverage=1.-smoothstep(vec2(-aa),vec2(aa+.68),edge);
 float asphalt=coverage.x*visibleNetworks.x;
 float shoulder=(1.-smoothstep(.45,1.42+aa,edge.x))*visibleNetworks.x;
 float river=coverage.y*visibleNetworks.y;
 if(shoulder+river<.002)return base;
 vec2 signal=mask.ba*2.-1.;
 float amplitude=dot(signal,signal);
 #ifdef STREAMED_MARKINGS
 // The worker has already removed minor channels. A filtered
 // static bank stays outside the disc of possible flow vectors.
 bool staticWater=amplitude>1.;
 if(staticWater)river*=.78;
 fade*=mappedFade(uv);
 if(fade<.001)return base;
 #endif
 vec3 result=base;
 if(shoulder>.001){
   vec3 tint=vec3(.076,.079,.081);
   float strength=1.;
   #ifdef STREAMED_MARKINGS
   // The worker has already painted the class or centre stripe. Where
   // water owns BA never read flow values as paths or lane markings.
   if(mask.g>.99){
     if(mask.b<.49){
       float track=smoothstep(.03,.20,mask.b);
       float paved=smoothstep(.25,.49,mask.b);
       vec3 dirt=mix(vec3(.29,.215,.125),vec3(.245,.20,.153),track);
       tint=mix(dirt,tint,paved);
       // Soften the verge as well as the centre. Preserve paved roads
       // as the atlas filters between a trail and a street.
       strength=mix(mix(.66,.74,track),1.,paved);
     }else if(mask.b>.75){
       float dash=smoothstep(.49,.71,mask.a)*smoothstep(.51,.81,mask.b*2.-1.);
       tint+=vec3(.23,.215,.17)*dash*(1.-smoothstep(.6,2.7,footprint));
     }
   }
   #endif
   vec3 verge=mix(base,vec3(.16,.131,.094),.16*shoulder);
   vec3 pavement=roadPaint(base,tint,wetness);
   #ifdef BAY_STREETS
   // Sunlit aerial imagery washes out the asphalt. Retain its grain
   // and a narrow pale kerb, using the existing road sample only.
   pavement=mix(pavement,tint*.78,closeRoad*.78);
   verge=mix(verge,vec3(.32,.30,.255),closeRoad*.68*shoulder);
   #endif
   result=mix(base,mix(verge,pavement,asphalt),strength);
   #ifdef STREAMED_MARKINGS
   // The inset shades its uphill seam. Keep the exposed fill on the
   // downhill side lighter and let the existing pavement grain show.
   if(mask.g>.99 && abs(roadExcavation)>.001){
     float seam=1.-smoothstep(.15,1.48+aa,abs(edge.x-.32));
     float cut=smoothstep(.0,.48,roadExcavation);
     float fill=smoothstep(.0,.32,-roadExcavation);
     vec3 earth=mix(vec3(.124,.086,.057),vec3(.28,.224,.15),fill);
     float rim=seam*(1.-smoothstep(2.,5.,footprint))*strength;
     result=mix(result,earth,rim*(.25*cut+.35*fill));
     result*=1.-rim*(.46*cut+.10*fill);
   }
   #endif
   asphalt*=strength;
 }
 ink=fade*max(asphalt,river);
 #ifdef FRESH_LIGHT
 fresh.x=fade*river;
 #endif
 if(river>.001){
   #ifdef STREAMED_MARKINGS
   if(staticWater)
     return mix(base,mix(result,streamPaint(base,-edge.y),river),fade);
   #endif
   // Only unphased standing water uses the lake material. Filtered
   // channel vectors lose strength along their banks.
   vec3 water;
   if(amplitude<.002){
     water=freshWater(base,p,-edge.y,routeTime,footprint,fresnel,0.);
   }else{
     water=riverPaint(base,p,-edge.y,signal,routeTime,footprint,fresnel);
     #ifndef STREAMED_MARKINGS
     // The original TerraSketch field encodes seasonal beds with a
     // reduced phase amplitude. Keep the existing dry-season control.
     float wet=max(smoothstep(.33,.56,sqrt(amplitude)),visibleNetworks.z);
     water=mix(vec3(.22,.19,.12),water,wet);
     #ifdef FRESH_LIGHT
     fresh.x*=wet;
     #endif
     #endif
   }
   result=mix(result,water,river);
 }
 return mix(base,result,fade);
}
`;
// Principal rivers and lakes of a wide tile, for the heights and distances where the close
// atlas has not arrived or its lines are thinner than a pixel. Comes after corridorGLSL.
export const regionGLSL = `
uniform sampler2D riverMap; // signed metres into the water
uniform vec4 riverUV; // corner and scale inside the wide tile, readiness
vec3 paintRegion(vec3 base,vec2 q,float footprint){
 float weight=riverUV.w*visibleNetworks.y*smoothstep(${REGION.near})*(1.-smoothstep(${REGION.far}));
 if(weight<.001)return base;
 float lod=clamp(log2(footprint/${REGION.texelMetres}),0.,2.);
 float into=(textureLod(riverMap,riverUV.xy+q*riverUV.z,lod).r*255.-${REGION.zero})/${REGION.perMetre};
 // Never thinner than a pixel, so that a river far below stays one unbroken line.
 float wide=max(.5*footprint,${REGION.softMetres});
 float cover=weight*smoothstep(-wide,wide,into);
 if(cover<.002)return base;
 vec3 before=fresh;
 vec3 water=streamPaint(base,into);
 // Close to the eye the finer atlas has set its own ripples already.
 fresh=before.x>cover?before:vec3(cover,fresh.yz);
 return mix(base,water,${REGION.paint}*cover);
}
`;

export const networkGLSL = '#define BAY_STREETS\n' + corridorGLSL + `
vec3 surveySurface(vec3 base,vec2 p,vec2 uv,float footprint){
 float ink;
 return paintWays(base,p,uv,footprint,detailWeight(uv),.14,0.,ink);
}`;
