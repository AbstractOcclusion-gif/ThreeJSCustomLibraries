import {REGION} from './coast.js';
import {ZONES, SIDE, CELL, LEFT, NORTH} from './fog-zones.js';

// Maintain independent high and low integrals. The low layer is bounded below
// the 520 m cumulus base so order along any ray is unambiguous.
export function addZoneMarch(source) {
  if (!source.includes('vec3 dir=normalize(ray);') || !source.includes('void main(){'))
    throw Error('Missing flight ray');
  const high = source
    .replace('void main(){', 'vec3 lowDir; float lowLimit; void drawHigh(){')
    .replace(
      'vec3 dir=normalize(ray);',
      'vec3 dir=normalize(ray); lowDir=dir; lowLimit=depth>=infinityDepth?range:min(range,length(ray));',
    );
  return (
    high +
    /* glsl */ `
uniform sampler2D zoneMap;
uniform vec3 zoneMask;
uniform bool valleys;
uniform vec4 thermal;
uniform float zoneSteps,zoneSigma;
const vec3 levels=vec3(${ZONES.map((z) => z.level.toFixed(1)).join(',')});
void clipZone(vec3 o,vec3 inv,vec3 centre,vec3 radius,inout float first,inout float last){
  vec3 a=(centre-radius-o)*inv,b=(centre+radius-o)*inv;
  vec3 nearT=min(a,b),farT=max(a,b);
  float lo=max(0.,max(nearT.x,max(nearT.y,nearT.z)));
  float hi=min(lowLimit,min(farT.x,min(farT.y,farT.z)));
  if(lo<hi){first=min(first,lo);last=max(last,hi);}
}
void main(){
  drawHigh();
  if(zoneSteps<1. || zoneSigma<=0. || fogProfile.w<=0.)return;
  vec3 o=cameraWorld[3].xyz;
  bool behind=lowDir.y<0.;
  if(behind && gl_FragColor.a<.01)return;
  float fall=fogProfile.z*.4;
  vec3 top=clamp(levels+fogProfile.y-7.+(fall-48.)*.7,vec3(-400.),vec3(440.));
  vec3 bound=clamp(top+fall*1.25,vec3(0.),vec3(510.));
  vec3 inv=mix(vec3(-1.),vec3(1.),step(vec3(0.),lowDir))/max(abs(lowDir),vec3(.000001));
  float first=range,last=0.;
  if(valleys){
    clipZone(o,inv,vec3(0.,255.,0.),vec3(${REGION / 2}.,255.,${REGION / 2}.),first,last);
    last=min(last,first+5200.);
  }else{
  ${ZONES.map((z, i) => `if(zoneMask[${i}]>0. && bound[${i}]>0.)clipZone(o,inv,vec3(${z.x}.,bound[${i}]*.5,${z.z}.),vec3(${z.rx + CELL}.,bound[${i}]*.5,${z.rz + CELL}.),first,last);`).join('\n')}
  }
  if(last<=first)return;
  float count=clamp(ceil((last-first)/23.),5.,zoneSteps);
  float ds=(last-first)/count;
  // Concentrate samples near the eye for long valley rays, still integrating
  // the full distance of each interval. Fade the far cut in world space.
  float bias=valleys?.48*smoothstep(1200.,5000.,last-first):0.;
  float start=first;
  float jitter=fract(dither(floor(gl_FragCoord.xy))+ditherShift*.11059);
  float offset=.5+(valleys?.55:.84)*(jitter-.5);
  float trans=1.,moment=0.;
  vec3 lit=vec3(0.);
  float phase=max(0.,dot(lowDir,fogVector));phase*=phase;phase*=phase;
  float scale=fogShape.x*26.;
  for(int i=0;i<24;i++){
    if(float(i)>=count||trans<.025)break;
    float stride=ds*(1.+bias*((2.*float(i)+1.)/count-1.));
    float t=start+stride*offset;
    start+=stride;
    vec3 p=o+lowDir*t;
    vec2 uv=valleys?p.xz/${REGION}.+.5:(p.xz-vec2(${LEFT}.,${NORTH}.))/${SIDE * CELL}.;
    vec4 field=textureLod(zoneMap,uv,0.);
    float mask,level,exposure=1.;
    if(valleys){
      if(field.r<.005)continue;
      exposure=smoothstep(-.02,.13,thermal.w-field.b);
      float margin=thermal.y*(.24+.76*field.r)-thermal.x-thermal.z*exposure;
      float liquid=smoothstep(-1.05,1.18,margin);
      mask=field.r*liquid*(1.-smoothstep(3450.,5200.,t-first));
      level=clamp(mix(field.a,field.g,.2+.8*liquid)*510.+fogProfile.y-7.+(fall-48.)*.7,-400.,445.);
    }else{
      vec3 zones=field.rgb*zoneMask;
      mask=dot(zones,vec3(1.));
      level=dot(top,zones)/max(.001,mask);
    }
    float h=(p.y-level)/max(fall,6.);
    if(mask>.005 && p.y>field.a*(valleys?510.:255.)-3. && h<1.25){
      vec3 q=vec3(p.xz-fogOffset,p.y*2.7)*scale;
      vec4 curl=textureLod(eddy,q*.155,0.)-.5;
      float fine=textureLod(eddy,q.zxy*.52+curl.xyz*.18,0.).w-.5;
      float body=(curl.w*1.15+fine*.47)*fogShape.y;
      float loft=h-2.55*body;
      float feather=(1.-smoothstep(-.8,1.25,loft))*(1.-smoothstep(.85,1.25,h));
      float billow=smoothstep(.03,.58,body+fogProfile.w-.26*(1.-mask)-.115*h);
      float cloud=min(1.,mask)*feather*billow*(1.-smoothstep(448.,510.,p.y));
      if(cloud>.001){
        float through=exp(-zoneSigma*cloud*stride);
        float w=trans*(1.-through);
        float light=dot(textureLod(fogLight,(p.xz+fogShadowOffset)/8960.+.5,0.).rgb,fogWeights);
        float crest=smoothstep(-1.7,.74,loft+fine*.7);
        float open=mix(.17,1.,light)*(.35+.65*exposure)*(.22+.78*crest);
        vec3 colour=fogAmbient*(.58+.59*crest)+fogSun*open*(.71+.97*phase*phase)*fogShape.w;
        lit+=colour*w;
        moment+=t*w;
        trans*=through;
      }
    }

  }
  if(trans>=1.)return;
  float highAlpha=1.-gl_FragColor.a;
  float highMoment=hit.r*range*highAlpha;
  if(behind){
    moment=highMoment+gl_FragColor.a*moment;
    gl_FragColor.rgb+=gl_FragColor.a*lit;
  }else{
    moment+=trans*highMoment;
    gl_FragColor.rgb=lit+trans*gl_FragColor.rgb;
  }
  gl_FragColor.a*=trans;
  float alpha=1.-gl_FragColor.a;
  hit.r=mix(1.,moment/(range*max(.001,alpha)),smoothstep(0.,.16,alpha));
}`
  );
}
