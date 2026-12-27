// Analytic shoreline for metre-scale distance fields on lower-end WebGL2.
// Positive distance points into water. Returns film, foam and recent wetting.
// No state texture, so an evicted tile can resume on the same wave.
export const BANK_GLSL = `
float bankGrain(vec2 p){
 vec3 v=fract(p.xyx*vec3(.1031,.11369,.13787));
 v+=dot(v,v.yzx+19.19);
 return fract((v.x+v.z)*v.y);
}
float bankNoise(vec2 p){
 vec2 a=floor(p),b=fract(p);
 b=b*b*(3.-2.*b);
 return mix(mix(bankGrain(a),bankGrain(a+vec2(1.,0.)),b.x),
            mix(bankGrain(a+vec2(0.,1.)),bankGrain(a+1.),b.x),b.y);
}
vec3 bankWash(vec2 p,float intoWater,float seconds,float reach,float pixel){
 float t=seconds*.131+bankNoise(p*.033)*.42+bankNoise(p*.119)*.075;
 float a=fract(t),b=floor(t);
 float run=smoothstep(.0,.32,a)*(1.-smoothstep(.32,1.,a));
 float peak=reach*(.71+.28*sin(b*2.39+1.1));
 float last=reach*(.71+.28*sin((b-1.)*2.39+1.1));
 float edge=intoWater+peak*run;
 float memory=max(last*exp(-1.28*(a+.68)),peak*(a<.32?run:exp(-1.28*(a-.32))));
 float aa=clamp(pixel*.58,.07,2.);
 float lace=bankNoise(p*1.56+vec2(.23,-.14)*seconds);
 float torn=edge+.35*(lace-.5);
 float film=smoothstep(-aa,aa,torn);
 float rim=1.-smoothstep(.04,.31+aa,abs(torn));
 float streak=sin(intoWater*1.65+t*12.566+lace*1.7);
 float back=smoothstep(.54,.99,streak)*(1.-smoothstep(0.,6.,edge));
 float foam=(rim+.36*back)*(.32+.68*lace)*(.7+.3*run);
 return vec3(film,foam,smoothstep(-aa,aa,intoWater+memory));
}
// Inputs and output in linear light. The bank retains gravel through shallow
// water. Wind-sheared wavelets become an integrated reflection at distance.
vec3 bankWater(vec3 floorColor,vec2 p,float intoWater,float seconds,float pixel,float fresnel,float stream){
 float fine=1.-smoothstep(.75,6.,pixel);
 float chop=bankNoise(p*vec2(.34,.91)+vec2(.27,.13)*seconds);
 float crest=sin(p.x*.75+p.y*2.42+chop*5.+seconds*2.2);
 float h=max(.04,intoWater*.41+.14*(chop-.5));
 vec3 transmission=exp(-vec3(1.38,.67,.86)*h);
 vec3 deep=mix(vec3(.012,.065,.092),vec3(.018,.089,.073),stream);
 vec3 water=mix(deep,floorColor*vec3(.66,.88,.79),transmission);
 float sky=clamp(.05+.56*fresnel+.067*crest*fine,0.,.86);
 water=mix(water,vec3(.35,.52,.62),sky);
 float ripple=smoothstep(.83,1.,crest)*smoothstep(.47,.83,chop);
 return water+vec3(.35,.46,.49)*fine*ripple*(.25+.54*stream);
}
`;
