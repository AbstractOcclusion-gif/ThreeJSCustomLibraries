import {SPAN,ANGLE,RIPPLE,trail} from './land.js';

// The GPU evaluates this same patch in the material or once in UV space.
// RGB stores square-root encoded linear reflectance, A local micro-height.
export const groundPaint=`
uniform vec2 offset;
float soilHash(vec2 p){
  vec3 q=fract(p.xyx*vec3(.1031,.103,.0973));
  q+=dot(q,q.yzx+33.33);
  return fract((q.x+q.y)*q.z);
}
float soilNoise(vec2 p){
  vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(soilHash(i),soilHash(i+vec2(1,0)),f.x),
             mix(soilHash(i+vec2(0,1)),soilHash(i+1.),f.x),f.y);
}
// Distance to a grain centre, its cell edge and mineral identity.
vec3 gravel(vec2 p){
  vec2 cell=floor(p),f=fract(p);
  float nearD=8.,nextD=8.,id=0.;
  for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){
    vec2 k=vec2(float(x),float(y)),g=k+cell;
    vec2 d=k+.14+.72*vec2(soilHash(g),soilHash(g+9.3))-f;
    float r=dot(d,d);
    if(r<nearD){nextD=nearD;nearD=r;id=soilHash(g+31.7);}
    else nextD=min(nextD,r);
  }
  return vec3(sqrt(nearD),sqrt(nextD)-sqrt(nearD),id);
}
vec4 soil(vec2 uv){
  vec2 world=(uv-.5)*vec2(1.,-1.)*${SPAN};
  vec2 p=world+offset;
  mat2 turn=mat2(.8,.6,-.6,.8);
  float broad=soilNoise(p*2.7),patchy=soilNoise(turn*p*9.1);
  float chip=soilNoise(p*36.),dust=soilNoise(turn*p*112.),fine=soilNoise(p*346.);
  float grain=dot(vec3(chip,dust,fine),vec3(.18,.34,.48));
  float px=max(length(dFdx(p)),length(dFdy(p)));
  float grit=(1.-smoothstep(.002,.009,px))*(fine-.5);
  float path=abs(world.x-${trail.amplitude}*sin(${trail.rate}*world.y+${trail.phase})-${trail.drift}*world.y);
  vec2 w=p+.032*vec2(patchy,chip)+.003*dust;
  vec3 gritCell=gravel(p*22.+chip*.23);
  float size=.08+.31*gritCell.z;
  float pebbles=(1.-smoothstep(size-.055,size+.035,gritCell.x))*smoothstep(.38,.59,patchy*.44+broad*.34+gritCell.z*.22);
  float top=1.-smoothstep(.01,size,gritCell.x);
  float ring=1.-smoothstep(.01,.115,abs(gritCell.x-size));
  float h=.19+.18*grain+.13*patchy;
  vec3 pigment;
  #if BIOME == 0
    float moss=smoothstep(.23,.31,path+.32*(patchy-.5)+.22*(chip-.5)+.17*(grain-.5)+.17*(broad-.5));
    vec3 velvet=mix(vec3(.026,.046,.006),vec3(.194,.26,.034),smoothstep(.29,.76,broad*.36+chip*.18+grain*.46));
    float spores=smoothstep(.67,.8,grain*.68+patchy*.32);
    velvet+=spores*vec3(.23,.159,.026);
    pigment=mix(vec3(.043,.021,.009),vec3(.255,.15,.062),grain*.65+patchy*.35);
    pigment=mix(pigment,velvet,moss);
    pebbles*=1.-.91*moss;
    h+=moss*(.23+.23*(grain-.5));
  #elif BIOME == 1
    vec2 wind=vec2(${Math.cos(ANGLE)},${Math.sin(ANGLE)});
    float phase=6.283185*(dot(world,wind)/${RIPPLE}+.26*patchy+.32*broad+.06*chip);
    float crest=sin(phase)+.28*sin(2.*phase+.3);
    pigment=mix(vec3(.37,.191,.076),vec3(.91,.725,.432),.51+.18*crest+.26*(broad-.5)+.34*(grain-.5));
    pigment+=vec3(.24,.22,.19)*smoothstep(.80,.91,fine);
    h+=.16*crest;
    pebbles*=smoothstep(.52,.76,broad);
  #else
    vec3 cells=gravel((w+.012*chip)*8.);
    float fissure=cells.y+.038*(dust-.5);
    float plate=smoothstep(.003,.084,fissure);
    float curl=1.-smoothstep(.0,.18,fissure);
    pigment=mix(vec3(.181,.05,.024),vec3(.61,.302,.117),.44*cells.z+.28*broad+.28*grain);
    pigment*=.24+plate*(.77+.53*curl);
    h+=.23*plate+.17*curl*plate-.115;
    pebbles*=1.-smoothstep(.03,.34,path);
  #endif
  vec3 stone=mix(vec3(.067,.054,.041),vec3(.43,.354,.265),gritCell.z)*(.53+.82*grain);
  pigment=mix(pigment*(1.-.38*ring*pebbles),stone,pebbles);
  pigment*=.87+.28*dust+.82*grit;
  h+=.32*pebbles*top+.09*grit;
  return vec4(sqrt(clamp(pigment,0.,1.)),clamp(h,0.,1.));
}`;
