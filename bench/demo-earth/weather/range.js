// The valley pass reuses A for a premultiplied square-root distance.
// Bilinear filtering therefore ignores clear texels at the cloud fringe.
export const rangeGLSL = `
float cloudKm(vec4 samples){
 float d=samples.a/max(samples.g,.004);
 return 64.*d*d;
}
float inFront(vec4 samples,float surfaceKm){
 float d=cloudKm(samples);
 float band=max(.035,d*.085);
 return smoothstep(d-band,d+band,surfaceKm);
}
`;

// During depth-clipped flight A carries logarithmic scene range even on
// transparent pixels. Never interpolate a ridge and the sky before testing.
export const resolveGLSL = `
uniform bool clipWeather;
// The clouds are laid over the finished ground, see clouds-after.js.
uniform bool cloudsAfter;
// Past the end of the visible cloud volume, terrain and sky have the
// same optical path. Do not manufacture an edge at the geometric horizon.
float surfaceCode(float km,float eye){
 float limit=mix(26.,255.,smoothstep(6.5,17.,eye));
 return log2(1.+min(km,limit)*10.)/11.32;
}
vec4 gatherWeather(sampler2D image,vec2 uv,float z,bool previous){
 ivec2 size=textureSize(image,0);
 vec2 p=uv*vec2(size)-.5;
 ivec2 base=ivec2(floor(p));
 vec2 f=fract(p);
 vec3 sum=vec3(0.);
 float total=0.;
 for(int i=0;i<4;i++){
   ivec2 offset=ivec2(i%2,i/2);
   vec4 tap=texelFetch(image,clamp(base+offset,ivec2(0),size-1),0);
   vec2 w=mix(1.-f,f,vec2(offset));
   float error=abs(z-tap.a);
   // Do not pull distant clouds across a nearer ridge. Where the
   // centre is farther away, a slightly nearer tap is conservative.
   float width=tap.a>z?.029:.062;
   float keep=previous?1.-smoothstep(.004,.018,error):1.-smoothstep(.005,width,error);
   float weight=w.x*w.y*keep;
   sum+=weight*tap.rgb;
   total+=weight;
 }
 return vec4(sum/max(.015,total),total);
}
vec4 resolveWeather(sampler2D image, vec2 uv, float km,float eye){
 return vec4(gatherWeather(image,uv,surfaceCode(km,eye),false).rgb,1.);
}
`;

// After profileGLSL, which declares cloudLift.
export const farDeckGLSL = `
#define DECK (1.7+cloudLift)
// Seen from high up, the march thins out long before the limb, so the far
// deck fades there. Rays that pass above the base keep the value of the
// tangent ray: a different one would draw a line along the horizon.
float farDeck(vec3 ray,vec3 up,float eye){
 float high=smoothstep(8.,14.7,eye);
 if(high<=0.)return 1.;
 float b=dot(up,ray)*(6371.+eye);
 float c=(eye-DECK)*(12742.+eye+DECK);
 float reach=b<0.&&b*b>c?c/(-b+sqrt(b*b-c)):sqrt(c);
 return mix(1.,1.-smoothstep(44.,200.,reach),high);
}
// From below the base, distant clouds stand behind tens of kilometres of hazy air
// and fade into the sky.
float hazedDeck(vec3 ray,vec3 up,float eye){
 float below=1.-smoothstep(DECK-1.2,DECK-.7,eye);
 float b=dot(up,ray)*(6371.+eye);
 float t=-b+sqrt(max(0.,b*b+(DECK-eye)*(12742.+eye+DECK)));
 return mix(1.,exp(-max(0.,t-30.)/90.),below);
}
`;
