// The same world-space optical depth is used for near meshes, distant
// terrain and grazing sky rays. Positions are metres, path lengths km.
export const valleyHaze = `
uniform float valleyMode,valleyTime;
float rainAt(float east){
 return valleyMode<3.?0.:valleyMode<4.?1.:smoothstep(10.,38.,valleyTime-east/68.);
}
float layerMean(float a,float b){
 // Integral of exp along a linear height profile, capped below the layer.
 // Clipping the endpoints independently would overestimate a long slant.
 float hi=max(a,b),lo=min(a,b);
 if(lo>=0.)return 1.;
 if(hi-lo<.005)return exp(min(0.,.5*(hi+lo)));
 return (exp(min(0.,hi))-exp(lo)+max(0.,hi))/(hi-lo);
}
vec3 valleyAir(vec3 rgb,vec3 p,float km,float mu){
 float day=smoothstep(-.093,.27,mu);
 float dusk=smoothstep(-.12,.025,mu)*(1.-smoothstep(.025,.31,mu));
 vec3 haze=mix(vec3(.0026,.0048,.012),vec3(.39,.54,.73),day);
 haze+=dusk*vec3(.081,.036,.014);
 float eye=heightKm*1000.;
 // Thin air gets clearer above the ridges. Limit the length of the
 // local atmosphere rather than restoring unfogged terrain at range.
 float air=layerMean((440.-eye)/390.,(440.-p.y)/390.);
 float depth=.092*air*min(km,18.);
 if(valleyMode==2.){
   float base=348.-min(38.,valleyTime*.24);
   float ripple=4.*sin(p.x*.008+valleyTime*.15)+3.*sin(p.z*.013+valleyTime*.12);
   float density=layerMean((base-eye)/30.,(base+ripple-p.y)/30.);
   depth+=1.49*km*density;
   haze=mix(haze,vec3(.67,.686,.706)+dusk*vec3(.16,.05,0.),.58*day);
 }
 float rain=rainAt(p.x);
 if(rain>0.){
   depth+=rain*.61*min(14.,km)*layerMean((550.-eye)/460.,(550.-p.y)/460.);
   haze=mix(haze,vec3(.003,.005,.012)+day*vec3(.29,.38,.49),rain*.68);
 }
 return mix(haze,rgb,exp(-depth));
}
vec3 valleySurface(vec3 c,float mu,float cosine,float shade,float rain){
 float daylight=smoothstep(-.05,.24,mu);
 vec3 warm=mix(vec3(1.,.63,.32),vec3(1.,.94,.83),smoothstep(.05,.69,mu));
 return c*c*((.026+daylight*.32)*vec3(.81,.98,1.19)+warm*(cosine*1.06+.21)*shade*daylight*(1.-.53*rain));
}
`;
