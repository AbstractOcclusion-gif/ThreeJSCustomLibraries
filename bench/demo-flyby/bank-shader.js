import {SPAN} from './bank-field.js';

// Same HDR transfer for opaque fragments, the sky and the premultiplied part
// of a cloud. The latter uses its optical moment, never a hard cloud depth.
export const bankShader = /* glsl */ `
uniform vec4 fogProfile; // extinction, base, depth of soft cap, coverage
uniform vec4 fogShape;   // inverse scale, puffiness, detail, sun glow
uniform vec3 fogAmbient, fogSun, fogVector;
uniform vec2 fogOffset, fogShadowOffset;
uniform vec3 fogWeights;
uniform sampler2D fogField, fogLight;
const float fieldSpan=${SPAN}.;
float bankColumn(float y0,float y1,float base,float H){
 vec2 h=(vec2(min(y0,y1),max(y0,y1))-base)/H;
 if(h.x>=1.)return 0.;
 if(h.y<=0.)return 1.;
 vec2 f=clamp(h,0.,1.);
 vec2 r=1.-f;
 float mean=(dot(r,r)+r.x*r.y)/3.;
 return h.y-h.x<.0001 ? r.x*r.x : ((f.x-h.x)+(f.y-f.x)*mean)/(h.y-h.x);
}
// A moving field over a stationary basin mask. Different rotations and
// wavelengths prevent the smaller lobes from echoing the large banks.
vec2 bankCell(vec2 p,vec2 span,float lod,float path){
 vec2 site=p/fieldSpan;
 vec4 fixedCell=textureLod(fogField,site+.5,lod);
 vec2 flow=(p-fogOffset)*fogShape.x;
 vec4 mass=textureLod(fogField,flow+.5,lod);
 float edge=smoothstep(.38,.5,max(abs(site.x),abs(site.y)));
 vec2 basin=mix(fixedCell.ra,vec2(.54,.5),edge);
 float detail=mass.b;
 if(fogShape.z>1.5){
   vec4 side=textureLod(fogField,flow+.5-span*fogShape.x*.29,lod);
   float small=textureLod(fogField,mat2(1.43,1.18,-1.18,1.43)*flow+mass.bg*.033,lod+.35).b;
   detail=mix(small,side.b,.22);
   mass.g=mix(mass.g,side.g,.44*smoothstep(100.,390.,path));
 }
 float form=mass.g*.69+detail*.31+(basin.x-.54)*.59+(basin.y-.5)*.16;
 float cover=smoothstep(.78,1.22,form+fogProfile.w);
 return vec2(cover,(form-.5)*fogShape.y);
}
vec3 bankColour(vec3 col,vec3 origin,vec3 delta){
 if(fogProfile.x<=0. || fogProfile.w<=0.)return col;
 float base=fogProfile.y,H=fogProfile.z;
 float top=base+H*(fogShape.z>0.?1.55:1.);
 float y=origin.y, endY=y+delta.y;
 if(min(y,endY)>=top)return col;
 float dist=length(delta);
 float mean=bankColumn(y,endY,base,H);
 float tau=mean*fogProfile.w;
 float shade=.68, crest=.5;
 if(fogShape.z>0. && dist<10500.){
   float inv=1./max(.0001,abs(delta.y));
   float enter=clamp((y-top)*inv,0.,1.);
   float leave=1.-clamp((endY-top)*inv,0.,1.);
   float segment=max(0.,leave-enter);
   float path=dist*segment;
   // Long grazing rays converge to the analytic column. Limit the
   // displacement of the representative sample as distant geometry changes.
   float blend=(1.-smoothstep(1400.,4400.,path))*(1.-smoothstep(4800.,10500.,dist));
   if(blend>0.){
     float lod=clamp(path*.00040,0.,3.);
     vec3 mid=origin+delta*(enter+segment*.5);
     vec2 shape=bankCell(mid.xz,delta.xz*segment,lod,path);
     float shift=clamp(shape.y*1.12,-.55,.55);
     float local=bankColumn(y,endY,base+H*shift,H);
     tau=mix(tau,local*(.045*fogProfile.w+1.24*shape.x),blend);
     crest=clamp(.5+shape.y*1.1,0.,1.);
     if(tau<=0.)return col;
     shade=dot(textureLod(fogLight,(mid.xz+fogShadowOffset)/8960.+.5,0.).rgb,fogWeights);
     shade=mix(.68,shade,blend);
     crest=mix(.5,crest,blend);
   }
 }
 if(tau<=0.)return col;
 float through=exp(-min(14.,dist*tau*fogProfile.x));
 float phase=max(0.,dot(delta,fogVector)/max(dist,.001));
 phase*=phase; phase*=phase;
 vec3 tint=fogAmbient*(.72+.42*crest)+fogSun*(.17+.83*shade)*(.09+.46*crest+.77*phase*phase)*fogShape.w;
 // At altitude let the existing horizon take over at the far clip.
 float above=smoothstep(base+.5*H,base+1.4*H,y);
 float farFade=above*smoothstep(6300.,20000.,dist);
 return mix(tint,col,mix(through,1.,farFade));
}
`;
