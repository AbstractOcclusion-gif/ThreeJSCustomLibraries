import {BANK_GLSL} from '../../../src/water/ocean/bank.js';
// Linear-light material shared by the two planetary paths and the Flyby clipmap.
// R/G are signed edge distances. BA carries phase along the channel, at
// different amplitude for perennial streams and seasonal beds.
export const corridorGLSL = `
${BANK_GLSL}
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
vec3 paintWays(vec3 base,vec2 p,vec2 uv,float footprint,float fade,out float ink){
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
   float dash=smoothstep(.43,.69,mask.a)*smoothstep(.5,.91,mask.b);
   road+=vec3(.23,.215,.17)*dash*(1.-smoothstep(.45,2.,footprint));
 }
 #endif
 road+=.012*(grain-.5);
 // Subtle aggregate, wheel wear and a gravel shoulder on each verified edge.
 road+=vec3(.039,.032,.018)*smoothstep(-.52,.42,edge.x);
 road+=.017*(1.-smoothstep(.15,.55,abs(edge.x+1.24)))*(1.-smoothstep(.6,2.,footprint));
 vec3 verge=mix(base,vec3(.16,.131,.094)*(.9+.2*grain),.42*shoulder);
 vec3 result=mix(verge,road,asphalt*.92);
 if(river>.001){
   vec2 signal=mask.ba*2.-1.;
   // An unphased water polygon is still water. Seasonal streams retain
   // the small non-zero amplitude encoded by the TerraSketch baker.
   float lake=1.-smoothstep(.035,.14,length(signal));
   float permanent=max(lake,smoothstep(.33,.56,length(signal)));
   float wet=max(permanent,visibleNetworks.z);
   float phase=atan(signal.y,signal.x+.00001);
   // Periodic flow coordinates avoid a jump when the stored phase wraps.
   float along=phase*3.-routeTime*.74;
   vec2 flow=vec2(cos(along),sin(along));
   float ripples=channelNoise(p*.68+flow*.78)+.43*channelNoise(p*2.7+flow*1.3);
   float depth=smoothstep(-.55,3.7,-edge.y+ripples*.8);
   vec3 stream=mix(vec3(.044,.145,.122),vec3(.01,.052,.061),depth);
   stream+=vec3(.056,.095,.105)*smoothstep(.8,1.39,ripples)*(1.-smoothstep(1.,6.,footprint));
   stream=mix(stream,vec3(.16,.135,.089),.78*smoothstep(-.55,.44,edge.y+.42*(ripples-.62)));
   vec3 bed=vec3(.27,.22,.146)*(.78+.36*grain);
   float swirl=channelNoise(p*.21+flow*.37);
   float gravel=channelNoise(p*.93+flow*.028);
   vec3 stones=mix(vec3(.11,.095,.075),vec3(.42,.345,.216),gravel*gravel);
   float runout=smoothstep(-.65,4.,-edge.y+swirl-.5);
   float crestLine=sin(phase*8.-routeTime*2.35+swirl*6.+ripples);
   float riffle=smoothstep(.72,1.,crestLine)*smoothstep(.5,.82,swirl);
   stream=mix(stones*vec3(.55,.93,.91),stream,.38+.62*runout);
   stream+=vec3(.14,.20,.21)*riffle*(1.-smoothstep(1.,5.,footprint))*(.92-.6*runout);
   vec3 bank=bankWater(stones,p,-edge.y,routeTime,footprint,.14,1.-lake);
   vec3 wash=bankWash(p,-edge.y,routeTime,.31,footprint);
   stream=mix(stream,bank,.21+.79*lake);
   stream+=vec3(.19,.24,.25)*wash.y*(1.-smoothstep(.6,4.,footprint));
   result=mix(result,mix(bed,stream,wet),river);
 }
 ink=fade*max(asphalt,river);
 return mix(base,result,fade);
}
`;

export const networkGLSL = corridorGLSL + `
vec3 surveySurface(vec3 base,vec2 p,vec2 uv,float footprint){
 float ink;
 return paintWays(base,p,uv,footprint,detailWeight(uv),ink);
}`;
