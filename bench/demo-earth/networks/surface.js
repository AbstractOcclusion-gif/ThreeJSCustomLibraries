import {freshwaterGLSL} from './freshwater.js';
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
 vec4 mask=textureLod(corridors,uv,clamp(log2(max(footprint,.1)/4.),0.,2.));
 vec2 edge=mask.rg*15.-10.;
 float aa=clamp(footprint*.42,.45,2.);
 vec2 coverage=1.-smoothstep(vec2(-aa),vec2(aa+.68),edge);
 float asphalt=coverage.x*visibleNetworks.x;
 float shoulder=(1.-smoothstep(.45,1.42+aa,edge.x))*visibleNetworks.x;
 float river=coverage.y*visibleNetworks.y;
 if(shoulder+river<.002)return base;
 float grain=fract(52.9829*fract(dot(floor(p*2.),vec2(.06711,.00584))));
 vec3 road=mix(vec3(.077,.078,.079),vec3(.053,.056,.06),smoothstep(-2.,-.3,edge.x));
 float stripe=1.-smoothstep(.06,.18+aa*.65,abs(edge.x+.55));
 road+=vec3(.32,.31,.27)*stripe*(1.-smoothstep(.25,1.3,footprint));
 #ifdef STREAMED_MARKINGS
 if(mask.g>.99){
   float dash=smoothstep(.49,.71,mask.a)*smoothstep(.51,.81,mask.b*2.-1.);
   road+=vec3(.23,.215,.17)*dash*(1.-smoothstep(.6,2.7,footprint));
 }
 #endif
 road=roadSurface(road,grain,smoothstep(-.85,.32,edge.x),1.-smoothstep(.65,4.,footprint),wetness);
 // Subtle aggregate, wheel wear and a gravel shoulder on each verified edge.
 road+=vec3(.039,.032,.018)*smoothstep(-.52,.42,edge.x);
 road+=.017*(1.-smoothstep(.15,.55,abs(edge.x+1.24)))*(1.-smoothstep(.6,2.,footprint));
 vec3 verge=mix(base,vec3(.16,.131,.094)*(.9+.2*grain),.42*shoulder);
 #ifdef STREAMED_MARKINGS
 // Track and path shoulders use the same distance field as asphalt.
 // Blue belongs to the flow vector wherever the water layer reaches.
 if(mask.g>.99 && mask.b<.49){
   float trail=1.-smoothstep(.25,.49,mask.b);
   float twin=smoothstep(.03,.20,mask.b);
   vec3 dust=mix(vec3(.29,.215,.125),vec3(.245,.20,.153),twin);
   float rut=1.-smoothstep(.12,.45+aa,abs(edge.x+.92));
   dust*=.91+.19*grain+.22*twin*rut;
   road=mix(road,dust*(1.-.33*wetness),trail);
   verge=mix(verge,base,trail*.65);
 }
 #endif
 vec3 result=mix(verge,road,asphalt*.92);
 if(river>.001){
   vec2 signal=mask.ba*2.-1.;
   // An unphased water polygon is still water. Seasonal streams retain
   // the small non-zero amplitude encoded by the TerraSketch baker.
   float lake=1.-smoothstep(.035,.14,length(signal));
   #ifdef STREAMED_MARKINGS
   // Interpolation between a still bank and a moving channel attenuates
   // the phase. It must not turn permanent water into a dry stripe.
   float wet=1.;
   #else
   float wet=max(max(lake,smoothstep(.33,.56,length(signal))),visibleNetworks.z);
   #endif
   float fine=1.-smoothstep(.9,5.,footprint);
   float gravel=grain;
   if(fine>.001 && edge.y>-5.)gravel=mix(grain,channelNoise(p*.93),.76);
   vec3 bed=mix(vec3(.115,.096,.073),vec3(.42,.345,.216),gravel*gravel);
   vec3 stream=freshWater(bed,p,-edge.y,routeTime,footprint,fresnel,1.-lake);
   if(lake<.999 && fine>.001){
     // Phase advances along the mapped line. Wrap with whole cycles so
     // foam moves downstream without jumping at the atan discontinuity.
     float phase=atan(signal.y,signal.x+.00001);
     float along=phase*3.-routeTime*.74;
     vec2 flow=vec2(cos(along),sin(along));
     float eddy=channelNoise(p*.21+flow*.37);
     float chop=channelNoise(p*.68+flow*.78);
     float crest=sin(phase*8.-routeTime*2.35+eddy*6.+chop);
     float riffle=smoothstep(.64,1.,crest)*smoothstep(.43,.82,eddy);
     float shallows=1.-smoothstep(1.,6.,-edge.y);
     stream+=fine*(1.-lake)*(vec3(.19,.235,.234)*riffle*(.32+.68*shallows)
                            +vec3(.036,.065,.057)*(chop-.5));
   }
   result=mix(result,mix(bed,stream,wet),river);
 }
 ink=fade*max(asphalt,river);
 return mix(base,result,fade);
}
`;

export const networkGLSL = corridorGLSL + `
vec3 surveySurface(vec3 base,vec2 p,vec2 uv,float footprint){
 float ink;
 return paintWays(base,p,uv,footprint,detailWeight(uv),.14,0.,ink);
}`;
