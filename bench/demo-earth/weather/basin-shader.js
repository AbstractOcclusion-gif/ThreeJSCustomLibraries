// Adapt Flyby's low integral in the Earth instance only. Preserve its depth
// limit and the ordering and optical moment used by cloud reprojection.
export function valleyMarch(source) {
  const start=source.indexOf('uniform sampler2D zoneMap;');
  const end=source.indexOf('  if(trans>=1.)return;',start);
  if(start<0 || end<0)throw Error('Missing low cloud integral');
  return source.slice(0,start)+`
uniform sampler2D zoneMap;
uniform vec4 mistGrid,mistClimate;
uniform float zoneSteps,zoneSigma;
uniform vec2 mistShift;
uniform float mistZoom;
uniform bool mistShadows;
void main(){
  drawHigh();
  if(zoneSteps<1. || zoneSigma<=0. || fogProfile.w<=0.)return;
  vec3 o=cameraWorld[3].xyz;
  bool behind=lowDir.y<0.;
  if(behind && gl_FragColor.a<.01)return;
  float lift=mistClimate.w;
  float top=mistGrid.w+lift+fogProfile.z*1.35;
  float bottom=mistGrid.z-5.;
  float inv=1./max(.00001,abs(lowDir.y));
  float first=max(0.,(behind?o.y-top:bottom-o.y)*inv);
  float last=min(min(5200.,lowLimit),(behind?o.y-bottom:top-o.y)*inv);
  if(last<=first)return;
  float count=clamp(ceil((last-first)/42.),4.,zoneSteps);
  float ds=(last-first)/count;
  float trans=1.,moment=0.;
  vec3 lit=vec3(0.);
  float phase=max(0.,dot(lowDir,fogVector));phase*=phase;phase*=phase;
  float shift=.5+.36*(fract(dither(floor(gl_FragCoord.xy))+ditherShift*.11059)-.5);
  for(int i=0;i<16;i++){
    if(float(i)>=count||trans<.025)break;
    float f=(float(i)+shift)/count;
    float t=first+(last-first)*mix(f,f*f,.42);
    vec3 p=o+lowDir*t;
    vec2 uv=(p.xz-mistGrid.xy)/mistClimate.x;
    float edge=1.-smoothstep(.34,.48,max(abs(uv.x),abs(uv.y)));
    if(edge<=0.)continue;
    vec4 field=textureLod(zoneMap,uv+.5,0.);
    float floorM=dot(field.ga,vec2(256.,1.))*(255./8.);
    float h=(p.y-floorM-lift)/max(10.,fogProfile.z);
    if(h>1.35||h<-.8)continue;
    float exposure=smoothstep(-.025,.17,fogVector.y-field.b);
    float liquid=mix(1.,mistClimate.y*(1.-.6*exposure),mistClimate.z);
    float pool=field.r*edge*liquid;
    if(pool<.012)continue;
    vec3 q=vec3(p.xz-fogOffset,p.y*2.7)*(fogShape.x*26.);
    vec4 curl=textureLod(eddy,q*.155,0.)-.5;
    float fine=textureLod(eddy,q.zxy*.52+curl.xyz*.18,0.).w-.5;
    float lobe=textureLod(fogField,(p.xz-fogOffset)*fogShape.x+.5,0.).g-.5;
    float billow=(lobe*1.34+curl.w*1.42+fine*.63)*fogShape.y;
    float crest=h-1.92*billow;
    float density=pool*smoothstep(-.8,-.03,h)*(1.-smoothstep(-.08,1.1,crest)*(1.-smoothstep(.95,1.35,h)))
      *smoothstep(.04,.69,billow+fogProfile.w+.19*field.r-.12*h);
    if(density<.001)continue;
    float light=.68;
    if(mistShadows){
      vec2 grid=((p.xz-o.xz)*.001+fogVector.xz*(2.-p.y*.001)/max(.055,fogVector.y))*vec2(1.,-1.)/72.+mistShift;
      vec2 nearUV=grid*mistZoom;
      float inset=mistZoom>1.?1.-smoothstep(.35,.46,max(abs(nearUV.x),abs(nearUV.y))):0.;
      vec2 broad=mistZoom>1.?vec2(.25,.5)+grid*vec2(.5,1.):.5+grid;
      vec2 close=vec2(.75,.5)+clamp(nearUV,vec2(-.49),vec2(.49))*vec2(.5,1.);
      light=mix(textureLod(fogLight,broad,0.).r,textureLod(fogLight,close,0.).r,inset);
    }
    float high=smoothstep(-.65,.84,crest+.65*fine);
    vec3 colour=fogAmbient*(.58+.57*high)+fogSun*(.09+.91*light)*(.52+.48*exposure)
      *(.32+.68*high)*(.9+1.57*phase*phase)*fogShape.w;
    float through=exp(-zoneSigma*density*ds*(.58+.84*f));
    float w=trans*(1.-through);
    lit+=w*colour;
    moment+=w*t;
    trans*=through;
  }
`+source.slice(end);
}
