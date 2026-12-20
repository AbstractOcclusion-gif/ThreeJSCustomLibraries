export const MARCH_RANGE = 11900; // metres, shared with the reprojection pass
export const CUMULUS_MARCH = /* glsl */ `
varying vec2 screenUV;
uniform highp sampler3D tower, eddy;
uniform highp sampler2D sceneDepth;
uniform mat4 inverseProjection,cameraWorld;
uniform vec3 sunDirection;
uniform vec2 uCloudOffset;
uniform float uCloudBottom,uCloudDensity,uCloudThickness,uCloudDetail,uCloudBrightness,uCloudAmbient;
uniform float ditherShift, flightSteps, insideExtinction, insideSunlight, elapsed, dusk;
layout(location=1) out vec4 hit;
const float span=8960.; // 224 cells at 40 m per cell
const float range=${MARCH_RANGE.toFixed(1)};
const float transCut=.012;
const float infinityDepth=.9999999;
vec4 lookup(vec3 p){
 return textureLod(tower,vec3(p.xz/span+.5,(p.y-uCloudBottom)/uCloudThickness),0.);
}
float dither(vec2 pixel){return fract(52.9829189*fract(dot(pixel,vec2(.06711056,.00583715))));}
void main(){
 gl_FragColor=vec4(0.,0.,0.,1.);hit=vec4(1.);
 float depth=texture2D(sceneDepth,screenUV).r;
 vec4 v=inverseProjection*vec4(screenUV*2.-1.,depth*2.-1.,1.);
 vec3 ray=mat3(cameraWorld)*(v.xyz/v.w);
 vec3 dir=normalize(ray);
 vec3 eye=cameraWorld[3].xyz-vec3(uCloudOffset.x,0.,uCloudOffset.y);
 float inv=1./(abs(dir.y)<.00001?.00001:dir.y);
 float a=(uCloudBottom-eye.y)*inv,b=(uCloudBottom+uCloudThickness-eye.y)*inv;
 float t=max(0.,min(a,b)),end=min(max(a,b),depth>=infinityDepth?range:min(range,length(ray)));
 if(end<=t || uCloudDensity<=0.)return;
 float jitter=fract(dither(floor(gl_FragCoord.xy))+ditherShift*.11059);
 float mu=dot(dir,sunDirection);
 float forward=pow(max(0.,mu),8.);
 vec3 solar=mix(vec3(1.,.959,.86),vec3(1.1,.48,.175),dusk)*(.98+forward*1.6)*uCloudBrightness*.285;
 vec3 sky=mix(vec3(.285,.448,.79),vec3(.245,.20,.43),dusk)*uCloudAmbient;
 vec3 mist=mix(vec3(.42,.64,1.05),vec3(.68,.365,.325),dusk);
 float trans=1.,moment=0.,lastStep=0.;
 vec3 lit=vec3(0.);
 float time=elapsed;
 vec3 advect=vec3(time*2.7,-time*5.8,-time*.67);
 t+=min(7.+t*.012,end-t)*(.15+.7*jitter);
 for(int i=0;i<80;i++){
  if(t>=end || trans<transCut || float(i)>=flightSteps)break;
  float at=t;
  vec3 p=eye+dir*at;
  vec4 c=lookup(p);
  // Signed metres in the baked field. Keep the unwarped distance for safe skips.
  float d=c.x*870.-640.,raw=d;
  float nearWeight=1.-smoothstep(220.,2150.,at);
  float freq=uCloudDetail*3.1*smoothstep(-121.,-52.,d);
  float noise=0.;
  float small=0.;
  // Advect the curl field at three scales. Only resolve wisps near the eye.
  if(d> -112.){
   vec4 n=textureLod(eddy,(p+advect)/920.,0.)*2.-1.;
   vec3 warp=n.xyz*(44.+nearWeight*12.);
   vec4 fine=textureLod(eddy,(p.zxy+warp.zxy*.55-advect.zxy*.49)/365.,0.)*2.-1.;
   warp+=fine.yzx*15.;
   noise=(n.w*32.+fine.w*17.);
   if(nearWeight>0.){
    vec4 wisps=textureLod(eddy,(p.yzx+warp.yzx*.25+advect.yzx*.32)/119.,0.)*2.-1.;
    small=wisps.w;
    warp+=wisps.zxy*nearWeight*7.;
    noise+=nearWeight*small*10.;
   }
   c=lookup(p+warp*freq);
   d=c.r*870.-640.+noise*freq;
  }
  float h=clamp((p.y-uCloudBottom)/uCloudThickness,0.,1.);
  float mass=smoothstep(-38.,109.,d)*smoothstep(0.,.062,h)*(1.-smoothstep(.95,1.,h));
  float localStep=clamp(7.+at*.015,7.,98.);
  float skip=clamp((-raw-56.)*.9,localStep,520.);
  float stepLen=min(end-t,skip*(.87+.26*jitter));
  float dt=min(end-t,stepLen*.5)+min(lastStep*.5,localStep);
  if(i==0)dt+=min(localStep*.45,t);
  if(mass>.0002){
   float thick=mass*(1.+freq*(noise*.008+nearWeight*small*.22));
   float sigma=mix(uCloudDensity,insideExtinction,nearWeight*.70);
   float tau=thick*sigma*dt*(1.-smoothstep(8400.,range,at));
   float through=exp(-max(0.,tau));
   float weight=trans*(1.-through);
   float direct=mix(c.b,c.a,dusk);
   float ambient=c.g;
   float scatter=direct*(.43+.64*direct)*clamp(1.-noise*.014,.46,1.55);
   float interior=smoothstep(55.,175.,d)*nearWeight;
   vec3 shade=sky*(.13+.64*ambient+.25*h);
   shade+=solar*scatter*(.72+.28*mass);
   vec3 milky=mix(vec3(.51,.68,.86),vec3(.78,.535,.435),dusk)*(.58+.40*h+insideSunlight+noise*.012+small*.21);
   if(interior>.02){
    vec3 fold=(p+advect*.54)/154.;
    vec4 billow=textureLod(eddy,fold,0.);
    float streak=textureLod(eddy,fold.yzx*1.96+billow.xyz*.21,0.).w;
    milky*=.64+.66*smoothstep(.18,.81,billow.w*.7+streak*.3)+.19*mu;
   }
   shade=mix(shade,milky,interior*.89);
   float aerial=1.-exp(-.000047*at-.000000013*at*at);
   lit+=mix(shade,mist,aerial)*weight;
   moment+=at*weight;
   trans*=through;
  }
  lastStep=stepLen;
  t+=stepLen;
 }
 // Store the extinction-weighted depth for reprojection in a separate R16F attachment.
 hit=vec4(mix(range,moment/max(.001,1.-trans),smoothstep(.0,.2,1.-trans))/range,0.,0.,1.);
 gl_FragColor=vec4(lit,trans);
}
`;
