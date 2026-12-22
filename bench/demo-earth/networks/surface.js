// Linear-light material shared by the two planetary paths and the Flyby clipmap.
// R/G are signed edge distances. BA carries phase along the channel, at
// different amplitude for perennial streams and seasonal beds.
export const networkGLSL = `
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
vec3 surveySurface(vec3 base,vec2 p,vec2 uv,float footprint){
 float fade=detailWeight(uv)*(1.-smoothstep(8.,34.,footprint));
 if(fade<.001)return base;
 vec4 mask=textureLod(corridors,uv,clamp(log2(max(footprint,.1)/4.),0.,2.));
 vec2 edge=mask.rg*15.-10.;
 float aa=clamp(footprint*.42,.45,2.);
 vec2 coverage=1.-smoothstep(vec2(-aa),vec2(aa+.68),edge);
 float asphalt=coverage.x*visibleNetworks.x;
 float river=coverage.y*visibleNetworks.y;
 if(asphalt+river<.002)return base;
 float grain=fract(52.9829*fract(dot(floor(p*2.),vec2(.06711,.00584))));
 vec3 road=mix(vec3(.105,.099,.085),vec3(.058,.061,.067),smoothstep(-2.,-.3,edge.x));
 float stripe=1.-smoothstep(.06,.18+aa*.65,abs(edge.x+.55));
 road+=vec3(.20,.19,.16)*stripe*(1.-smoothstep(.25,1.3,footprint));
 road+=.012*(grain-.5);
 vec3 result=mix(base,road,asphalt*.87);
 if(river>.001){
   vec2 signal=mask.ba*2.-1.;
   float permanent=smoothstep(.33,.56,length(signal));
   float wet=max(permanent,visibleNetworks.z);
   float phase=atan(signal.y,signal.x+.00001);
   // Periodic flow coordinates avoid a jump when the stored phase wraps.
   float along=phase*3.-routeTime*.74;
   vec2 flow=vec2(cos(along),sin(along));
   float ripples=channelNoise(p*.68+flow*.78)+.43*channelNoise(p*2.7+flow*1.3);
   float depth=smoothstep(-.55,3.7,-edge.y+ripples*.8);
   vec3 stream=mix(vec3(.044,.145,.122),vec3(.01,.052,.061),depth);
   stream+=vec3(.09,.15,.17)*smoothstep(.67,1.39,ripples)*(1.-smoothstep(1.,6.,footprint));
   stream=mix(stream,vec3(.16,.135,.089),.78*smoothstep(-.55,.44,edge.y+.42*(ripples-.62)));
   vec3 bed=vec3(.27,.22,.146)*(.78+.36*grain);
   result=mix(result,mix(bed,stream,wet),river);
 }
 return mix(base,result,fade);
}
`;
