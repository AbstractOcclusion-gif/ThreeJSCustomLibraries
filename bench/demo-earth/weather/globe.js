import {glowGLSL} from './city-glow.js';
import {ORBIT_HANDOFF_KM} from './altitude.js';
import {AIR, airGLSL} from './sun-columns.js';
import {localWeight} from './flyby-field.js';
import {layers17} from './flyby-compose.js';
import {farDeckGLSL, rangeGLSL, resolveGLSL} from './range.js';
import {projectedLight, receiverGLSL} from './transmission.js';
import {weatherVariation} from './variation.js';
import {yearGLSL} from './year.js';
import {cubeSampling} from './sampling.js';
import {cloudLightGLSL} from './cloud-light.js';
import {weatherGLSL7} from './decks.js';

// The clouds and the lit air over one finished pixel. p and nativeLayer are the far and near
// clouds of layers17, visible the share of the far ones that counts here.
export const cloudLayersGLSL = `
${glowGLSL}
// Composite the closest puff layer after air scattering, on both sides
// of the horizon. Ground haze must not cut across a foreground tower.
float nearFraction(){
 if(unified22)return 1.-smoothstep(18.,31.,heightKm);
 return clipWeather?1.:1.-smoothstep(stormBand.y,iceBand.y,heightKm);}
float rimKm(){
 if(!clipWeather||!fly17||puffSize.x<1.)return 1.e5;
 ivec2 size=textureSize(puffImage,0);
 size.x/=3;
 ivec2 at=ivec2(gl_FragCoord.xy/puffSize*vec2(size));
 float code=1.;
 for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++)
   code=min(code,texelFetch(puffImage,clamp(at+ivec2(x,y),ivec2(0),size-1),0).a);
 return (exp2(code*11.32)-1.)/10.;
}
vec3 cloudLayers(vec3 color,vec3 ray,float surfaceKm,vec4 p,vec4 nativeLayer,float visible){
 float mu=dot(vertical,sun);
 float sunlit=smoothstep(-.13,.3,mu);
 vec3 beam=toSun(3.,mu)*pow(max(.0,mu+.035),.57);
 float radiance=p.r/max(.001,p.g);
 vec3 tint=vec3(.009,.014,.025)+sunlit*vec3(.035,.075,.132)+beam*radiance*vec3(1.25,1.34,1.47);
 tint=cloudTint(tint,radiance);
 // The near atlas carries both optical moments while the local pass
 // is active. Hand its upper term to the spherical cloud base on climb.
 float highGlow=fly17?1.-${localWeight}:1.;
 if(cityGlow>0.&&mu<.035&&p.g>.001&&highGlow>0.){
   float baseKm=min(heightKm,1.7+cloudLift);
   float b=dot(ray,vertical)*(radius+heightKm);
   float c=(heightKm-baseKm)*(2.*radius+heightKm+baseKm);
   float d=max(0.,-b-sqrt(max(0.,b*b-c)));
   vec3 hitPoint=vertical*(radius+heightKm)+d*ray;
   tint+=highGlow*(1.-smoothstep(-.14,.035,mu))*upwardGlow(hitPoint,baseKm,p.g,1.,0.);
 }
 if(clipWeather){
   tint=cloudAir(tint,ray,surfaceKm,mu);
   tint=mix(tint,vec3(.39,.55,.75)*sunlit,.42*smoothstep(20.,155.,surfaceKm)*smoothstep(4.,15.,heightKm));
 }
 color=mix(color,tint,nearFraction()*p.g*visible*(1.-.91*inspectSea));
 float air=0.;
 vec3 shaftBeam=toSun(1.6,mu)*vec3(1.,.9,.74);
 if(shaftsOn){
   // The far cloud stands somewhere inside this stretch of air.
   air=sunAir(ray,min(surfaceKm,${AIR.reachKm}))*mix(1.,.5,p.g*visible)*(1.-inspectSea);
   color=litAir(color,ray,mu,air,p.b,shaftBeam);
 }
 if(fly17){
   color=compose17(color,nativeLayer,1.-.91*inspectSea);
   // Keep some of the air between the eye and the near cloud.
   if(shaftsOn)color=litAir(color,ray,mu,air*.3*(1.-nativeLayer.a)*${localWeight},p.b,shaftBeam);
 }
 return color;
}
`;

// E57.6 tuning. Filtering spans camera altitudes. The storm also falls
// off horizontally, using chord distance from its site in kilometres.
const FILTER_FULL_KM = 850, LOD_FULL_KM = 1800;
const CELL_FADE_START_KM = 142;
const SITE_FADE_START_KM = 130, SITE_FADE_END_KM = 205;
const cellWeight = `(1.-smoothstep(${CELL_FADE_START_KM}.,${ORBIT_HANDOFF_KM}.,heightKm))*(1.-smoothstep(${SITE_FADE_START_KM}.,${SITE_FADE_END_KM}.,radius*length(vertical-site)))`;

export const cubeWeather =
  weatherGLSL7 +
  `
${projectedLight}
uniform float homeCover;
uniform bool unified22,nearField;
${rangeGLSL}
${resolveGLSL}
${farDeckGLSL}
uniform bool shaftsOn,renderCell;
uniform float zoneLines,inspectSea;
uniform vec2 puffSize;
uniform sampler2D puffImage;
${cubeSampling}
uniform vec3 orbitMotion;
${yearGLSL}
${weatherVariation}
${layers17}
${cloudLightGLSL}
vec4 puffAt(){
 if(puffSize.x<1.)return vec4(0.);
 vec2 uv=gl_FragCoord.xy/puffSize;
 if(fly17)return texture2D(puffImage,vec2(uv.x/3.,uv.y));
 if(nearField||heightKm>=iceBand.y)return texture2D(puffImage,uv);
 vec2 d=(.84*(1.-smoothstep(iceBand.x,iceBand.y,heightKm)))/puffSize;
 return .25*(texture2D(puffImage,uv+d)+texture2D(puffImage,uv-d)
              +texture2D(puffImage,uv+vec2(d.x,-d.y))+texture2D(puffImage,uv+vec2(-d.x,d.y)));
}
// Blend the two stereographic charts over the equator. Displace a
// mip-filtered version of the same column texture used in the flight.
uniform vec4 orbitOrigins;
// The globe can put tens of kilometres in a pixel. Filter each octave
// before applying the cloud threshold, leaving the nearby volumes alone.
uniform bool smoothOrbit;
float bankGrain(vec2 p,vec2 levels,out vec4 a,out vec4 b){
 a=textureLod(weatherCube,vec3(p/2320.,72.),levels.x);
 if(yearTime.x>0.&&heightKm>${ORBIT_HANDOFF_KM}.){
   // The old 397 km tile left the same dark core in every repeat.
   // Warp a wider, rotated tile with the broad field. Use the finer
   // channels so no single low-frequency trough can punch through a deck.
   vec2 fine=mat2(.8,.6,-.6,.8)*p/1327.+.29*(a.gb-.5)+.17*(a.ra-.5);
   b=textureLod(weatherCube,vec3(fine,72.),levels.y);
   return dot(a.rgb-.5,vec3(.27,.19,.12))+dot(b.gba-.5,vec3(.15,.21,.25));
 }
 vec2 q=mat2(.6,-.8,.8,.6)*p/397.+(grouped?.29:.068)*a.rg;
 b=textureLod(weatherCube,vec3(q,72.),levels.y);
 return dot(a.rgb,vec3(.27,.19,.12))+dot(b.rgb,vec3(.26,.26,.23))-.66;
}
vec4 cloudDetail(vec3 n,float pole,float lod,vec2 velocity,float cover){
 vec2 p=plane(n,pole);
 float filterWeight=smoothOrbit?smoothstep(${ORBIT_HANDOFF_KM}.,${FILTER_FULL_KM}.,heightKm):0.;
 // lod = log2(km per pixel * 6). Include the chart scale and the warp.
 float span=lod+log2(2./(1.+pole*n.z));
 vec2 levels=filterWeight*clamp(vec2(span-6.1,span-3.35),0.,4.5);
 if(yearTime.x>0.&&heightKm>${ORBIT_HANDOFF_KM}.){
   // The wider year texture covers fewer texels per screen pixel.
   // Keep filtering at the limb where the pixel footprint grows rapidly.
   levels.y=filterWeight*clamp(span-5.25,0.,5.5);
 }
 // A slow, non-commensurate warp breaks up repetition of the two
 // orbital textures. It fades away before the near-field handoff.
 if(filterWeight>0.){
   vec2 bend=textureLod(weatherCube,vec3(p/17090.,72.),1.).rg-.5;
   p+=filterWeight*470.*bend;
 }
 if(grouped)p-=windAt(n,velocity,pole)*clockSeconds*.001;
 if(!grouped&&pole<0.)p=mat2(.8,.6,-.6,.8)*p+vec2(389.,671.);
 vec4 a,b;
 float mixNoise;
 if(orbitMotion.y<0.){
   // Move the visible broad structure in this column's local wind.
   // Keep the frame history and Flyby integration on their own clocks.
   vec2 flow=windAt(n,velocity,pole)*.001;
   vec4 aa,bb;
   float left=bankGrain(p+orbitOrigins.xy-flow*orbitMotion.x,levels,a,b);
   float right=bankGrain(p+orbitOrigins.zw-flow*orbitMotion.y,levels,aa,bb);
   float f=orbitMotion.z;
   // Retain the variance of the two partly independent grain fields.
   mixNoise=mix(left,right,f)*inversesqrt(1.-1.55*f*(1.-f));
   a=mix(a,aa,f);
   b=mix(b,bb,f);
 }else mixNoise=bankGrain(p,levels,a,b);
 // Whole-disc pixels have no resolved regional silhouettes or relief.
 if((yearTime.x>0.&&heightKm>${ORBIT_HANDOFF_KM}.)||(grouped&&lod>=6.7))return vec4(mixNoise,.42,0.,0.);
 readRegime(n);
 vec4 region=regionalCells(p);
 if(grouped){
   // Fade the silhouettes together before the tiny repeated source
   // becomes a field of disconnected white dots. Keep varied tops.
   vec4 rims=fieldNoise((p+11.*b.rg)/104.);
   float rough=dot(rims.rgb,vec3(.24,.47,.29))-.5;
   // Small-scale relief stays inside the bank silhouette. Fade it out
   // before a pixel grows larger than an individual tower.
   vec2 subcell=region.xy+.5+.31*(b.gb-.5)+.07*(rims.ra-.5);
   float shoulder=textureLod(localCover,subcell,lod).r-.42;
   float resolve=1.-smoothstep(3.,6.,lod);
   float height=.62*max(region.w,-1.)+.38*region.z+resolve*(.42*rough+.19*(b.b-.5));
   float bank=bankCover(cover,region,.42+resolve*(2.1*rough+.17*shoulder));
   return vec4(mixNoise,.42+rough*resolve,height,bank);
 }
 vec2 q=p+79.*(a.rg-.5)+12.*(b.rg-.5);
 q+=16.*sin(p.yx*vec2(.017,.023)+a.rg*3.);
 vec3 grains=textureLod(localCover,region.xy+.5,lod).rgb;
 vec3 cluster=textureLod(localCover,q/151.3+.5,max(0.,lod-2.65)).rgb;
 float billows=.40*cluster.x+.60*grains.x;
 float depth=.42*cluster.g+(.48+.25*region.w)*grains.g+.12*grains.z;
 return vec4(mixNoise+.23*region.z,billows,depth,0.);
}
vec4 worldDetail(vec3 n,float lod,vec2 speed,float cover){
 if(n.z>.085)return cloudDetail(n,1.,lod,speed,cover);
 if(n.z<-.085)return cloudDetail(n,-1.,lod,speed,cover);
 return mix(cloudDetail(n,-1.,lod,speed,cover),cloudDetail(n,1.,lod,speed,cover),smoothstep(-.085,.085,n.z));
}
vec3 skyColumn(vec3 ground,vec3 ray,float b,float h){
 float path=h*(2.*radius+h)/(sqrt(b*b+h*(2.*radius+h))+b);
 return normalize(ground*radius-ray*path);
}
#define columnKm vec3(DECK,(midBand.x+midBand.y)*.5,(iceBand.x+iceBand.y)*.5)
uniform bool skyBeams,traceSky;
// Intersect the actual sun ray and the spherical deck. The quotient form
// preserves precision when the receiver almost touches the shell.
vec3 caster57(vec3 n,float z,float h){
 float b=(radius+z)*dot(n,sun);
 float c=max(0.,h-z)*(2.*radius+h+z);
 float t=c/max(.001,b+sqrt(b*b+c));
 return normalize(n*(radius+z)+sun*t);
}
vec2 wind57(vec3 n,int layer){
 vec3 uv=cubeUV(n);
 float off=layer==2?96.:0.;
 vec4 flow=mix(flowAt(uv,weatherTime.x,off),flowAt(uv,weatherTime.y,off),weatherTime.z);
 return layer==2?flow.xy/1.35:(layer==1?flow.zw:flow.xy)*.5;
}
float covered57(vec3 n,int layer){
 return blendCloud(n,wind57(n,layer))[layer];
}
// Upper decks use fractional extinction. A low cell can cast a much
// stronger shadow. This is a column estimate, not a second volume march.
float upper57(vec3 n,float z){
 float t=1.;
 if(z<midBand.y&&decks.y>0.){
   vec3 m=caster57(n,z,columnKm.y);
   t-=.44*decks.y*(1.-smoothstep(midBand.x,midBand.y,z))*covered57(m,1);
 }
 if(z<iceBand.y&&decks.z>0.){
   vec3 h=caster57(n,z,columnKm.z);
   t*=1.-.13*decks.z*(1.-smoothstep(iceBand.x,iceBand.y,z))*covered57(h,2);
 }
 return t;
}
float low57(vec3 n,float z){
 if(z>=lowBand.y||decks.x<=0.)return 0.;
 vec3 hit=caster57(n,z,columnKm.x);
 vec2 speed=wind57(hit,0);
 float cover=blendCloud(hit,speed).r;
 float shade=cover;
 float resolved=(1.-smoothstep(950.,3200.,heightKm))*smoothstep(.004,.012,abs(hit.z));
 if(grouped&&cover>.02&&resolved>0.){
   float pole=hit.z<0.?-1.:1.;
   vec4 saved=regime;
   readRegime(hit);
   vec4 cells=regionalCells(plane(hit,pole)-windAt(hit,speed,pole)*clockSeconds*.001);
   regime=saved;
   float bank=bankCover(cover,cells,.42);
   // Suppress unresolved cells on a whole-disk view and at the chart seam.
   shade=mix(cover,bank,resolved);
 }
 return decks.x*shade*(1.-smoothstep(lowBand.x,lowBand.y,z));
}
float sunInAir(vec3 point,float z){
 float weight=0.,shadow=0.;
 if(projected&&(shaftsOn||skyBeams)&&z<lowBand.y){
   float opening=lightAt(point-vertical*radius,z,weight);
   shadow=weight*(1.-opening);
 }
 if(!skyBeams||homeCover>=0.||z>=iceBand.y)return 1.-.78*shadow;
 vec3 n=normalize(point);
 float daylight=smoothstep(.002,.065,dot(n,sun));
 if(daylight<=0.)return 1.;
 if(weight<1.)shadow+=(1.-weight)*low57(n,z);
 return mix(1.,(1.-.78*shadow)*upper57(n,z),daylight);
}
vec3 forecast(vec3 ground,vec3 ray,float b,vec3 p,out vec2 speed){
 if(yearTime.x>0.){
   return yearCloud(ground,speed);
 }
 if(traceSky&&homeCover<0.){
   vec3 low=skyColumn(ground,ray,b,min(heightKm,columnKm.x));
   speed=wind57(low,0);
   return vec3(blendCloud(low,speed).r,
     covered57(skyColumn(ground,ray,b,min(heightKm,columnKm.y)),1),
     covered57(skyColumn(ground,ray,b,min(heightKm,columnKm.z)),2));
 }
 vec4 flow=mix(flowAt(p,weatherTime.x,0.),flowAt(p,weatherTime.y,0.),weatherTime.z)*.5;
 speed=flow.xy;
 vec2 jet=mix(flowAt(p,weatherTime.x,96.),flowAt(p,weatherTime.y,96.),weatherTime.z).xy/1.35;
 vec3 cover=vec3(blendCloud(skyColumn(ground,ray,b,min(heightKm,columnKm.x)),flow.xy).r,blendCloud(skyColumn(ground,ray,b,min(heightKm,columnKm.y)),flow.zw).g,blendCloud(skyColumn(ground,ray,b,min(heightKm,columnKm.z)),jet).b);
 return cover;
}
// Below the cloud tops, sample the outward intersection of each shell.
// The detailed local renderer takes over for the last kilometres at the bay.
vec3 overhead(vec3 color,vec3 origin,vec3 ray){
 float altitude=heightKm;
 float sunlit=smoothstep(-.13,.3,dot(vertical,sun));
 float b=dot(origin,ray);

 vec3 source=mix(vec3(.012,.017,.032),vec3(.76,.85,.98),sunlit);
 for(int layer=2;layer>=0;layer--){
   // When the volume covers this part of the sky it already includes
   // the low deck. Upper decks remain visible through its gaps.
   if(layer==0&&unified22&&puffSize.x>0.)continue;
   float h=columnKm[layer];
   float weight=decks[layer]*smoothstep(-1.,1.,h-altitude);
   if(weight<=0.)continue;
   float t=-b+sqrt(max(0.,b*b+(h-altitude)*(2.*radius+h+altitude)));
   vec3 n=normalize(origin+ray*max(t,0.));
   vec3 p=cubeUV(n);
   vec2 uv;
   float w=atlanticWeight(n,uv);
   float band=mix(measure(p,weatherTime.x)[layer],measure(p,weatherTime.y)[layer],weatherTime.z);
   if(yearTime.x>0.)band=nearCover[layer];
   else if(traceSky&&homeCover<0.)band=covered57(n,layer);
   else if(w>0.)band=mix(band,atlanticField(uv)[layer],w);
   vec2 q=n.xy*2./(1.+abs(n.z));
   vec4 d=fieldNoise(q*93.);
   float shape=clamp(band+sqrt(band)*(d.r+.37*d.g-.685),0.,1.);
   if(cellMotion.z>=0.)shape*=1.-smoothstep(24.,84.,t);
   color=mix(color,source*(.73+.27*d.g),shape*weight*vec3(.88,.56,.20)[layer]*(1.-smoothstep(80.,290.,t)));
 }
 return color;
}
${airGLSL}
${cloudLayersGLSL}
vec3 foreground(vec3 color,vec3 ray,float surfaceKm){
 if(cloudsAfter)return color;
 if(renderCell){
   vec4 storm=puffAt();
   float f=${cellWeight};
   return color*(1.-f*storm.a)+f*storm.rgb;
 }
 if(puffSize.x<1.||(!clipWeather&&!shaftsOn && nearFraction()<=0.))return color;
 vec4 nativeLayer=vec4(0.,0.,0.,1.),p;
 if(fly17)layers17(gl_FragCoord.xy/puffSize,surfaceCode(surfaceKm,heightKm),p,nativeLayer);
 else p=clipWeather?resolveWeather(puffImage,gl_FragCoord.xy/puffSize,surfaceKm,heightKm):puffAt();
 if(!fly17&&p.g<.001&&!shaftsOn)return color;
 bool valleyDepth=!clipWeather&&homeCover>=0.&&heightKm<lowBand.y;
 float visible=valleyDepth?inFront(p,surfaceKm):p.a;
 if(unified22&&clipWeather)visible=farDeck(ray,vertical,heightKm)*hazedDeck(ray,vertical,heightKm);
 return cloudLayers(color,ray,surfaceKm,p,nativeLayer,visible);
}
${receiverGLSL}
vec3 weatherLight(vec3 result,vec3 direct,vec3 n,vec3 ray,float cosine,float day,float mu,vec3 lights,float elevation){
 vec3 p=cubeUV(n);
 if(cloudAmount>0.){
  float b=radius*cosine;
  vec3 cn=skyColumn(n,ray,b,min(heightKm,4.6));
  vec2 speed;
  vec3 amounts=forecast(n,ray,b,cubeUV(cn),speed);
  if(homeCover>=0.)amounts.x=mix(amounts.x,homeCover,unified22?
    1.-smoothstep(55.,212.,length(vertical*(radius+heightKm)-cn*radius)):
    1.-smoothstep(.003,.008,length(vertical-n)));
  float r=length(n-site)*radius;
  float local=localWeight*(1.-smoothstep(19.,50.,r))*(1.-smoothstep(22.,59.,heightKm));
  vec3 projection=smoothstep(vec3(lowBand.x,midBand.x,iceBand.x),vec3(lowBand.y,midBand.y,iceBand.y),vec3(heightKm));
  float footprint=radius*max(length(dFdx(cn)),length(dFdy(cn)));
  float lod=clamp(log2(max(.01,footprint)*6.),0.,smoothOrbit?10.:7.);
  if(smoothOrbit)lod+=.66*smoothstep(${ORBIT_HANDOFF_KM}.,${LOD_FULL_KM}.,heightKm);
  vec3 lowCentre=grouped?skyColumn(n,ray,b,min(heightKm,columnKm.x)):cn;
  vec4 cells=worldDetail(lowCentre,lod,speed,amounts.x);
  float detail=cells.x;
  vec3 variation=vec3(2.22*detail,1.53*detail,.77*detail);
  variation+=vec3(.65,.38,.17)*(cells.y-.42);
  vec2 chartUV;
  variation*=1.-(.65-(smoothOrbit?.13:0.)*smoothstep(${ORBIT_HANDOFF_KM}.,${FILTER_FULL_KM}.,heightKm))*atlanticWeight(lowCentre,chartUV)*smoothstep(4.,6.8,lod);
  float wide=smoothOrbit?smoothstep(${ORBIT_HANDOFF_KM}.,${FILTER_FULL_KM}.,heightKm)*smoothstep(4.,7.,lod):0.;
  variation*=1.-.13*wide;
  vec3 c=amounts+variation*sqrt(max(vec3(0.),amounts));
  vec3 density=smoothstep(vec3(.225,.245,.14),vec3(.91,.97,.99),c);

  if(grouped){
    density.x=mix(cells.w,density.x,smoothstep(3.8,6.7-.4*wide,lod));
    // Estimate a sun-facing normal from the projected height in kilometres.
    // Neighbouring pixel differences need no new texture accesses.
    vec3 surface=lowCentre*(radius+2.55*cells.z);
    vec3 slope=cross(dFdx(surface),dFdy(surface));
    slope*=inversesqrt(max(1.e-12,dot(slope,slope)));
    float facing=dot(sun,slope)*sign(dot(lowCentre,slope))-dot(sun,lowCentre);
    float relief=-.045+.36*cells.z+.46*clamp(facing,-.48,.5);
    detail=mix(.12+detail*.67,relief,1.-smoothstep(3.8,6.7,lod));
  }else detail=detail*.74+(cells.z-.21)*1.3;
  density=mix(density,vec3(nearCover.x,0.,0.),local);
  if(stormOn>.5 && r<730.){
   vec3 sc=skyColumn(n,ray,b,3.04);
   vec2 hit=coverage(sc,true);
   float w=1.-smoothstep(445.,711.,r);
   if(cellMotion.z>=0.){
     float d=length(gulfMetres(sc))*.001;
     float farCell=1.-float(renderCell)*${cellWeight};
     float mainCell=cellShape.y*(1.-smoothstep(3.,7.,d));
     hit.x=hit.x*mix(.24,.74,cellShape.y)*smoothstep(9.,42.,d)+farCell*mainCell;
   }
   density.x=mix(density.x,hit.x,w);
   projection.x=mix(projection.x,smoothstep(3.04,stormBand.y,heightKm),w);
   detail=mix(detail,hit.y-.87,w);
  }
  vec4 cumulus=(renderCell||clipWeather)?vec4(0.):puffAt();
  float puffWeight=clipWeather?1.:(homeCover>=0.&&heightKm<lowBand.y&&puffSize.x>0.)?1.:cumulus.a;
  if(unified22&&puffSize.x>0.){
    float rayKm=length(vertical*(radius+heightKm)-lowCentre*(radius+min(heightKm,columnKm.x)));
    puffWeight=1.-smoothstep(44.,200.,rayKm);
    if(!fly17&&clipWeather&&(heightKm>18.||puffWeight<1.)){
      float km=length(vertical*(radius+heightKm)-n*(radius+elevation));
      cumulus=resolveWeather(puffImage,gl_FragCoord.xy/puffSize,km,heightKm);
    }
  }
  vec3 optical=clamp(density*projection*decks*vec3(.965,.56,.20),0.,1.);
  float volumeAlpha=cumulus.g*(1.-nearFraction());
  if(unified22&&puffSize.x>0.){
    // Solve back-layer opacity so the front-to-back composite is the
    // weighted sum of the two representations, even in the overlap.
    float front=nearFraction()*cumulus.g*puffWeight;
    float remaining=max(.0001,1.-front);
    volumeAlpha/=remaining;
    optical.x/=remaining;
  }
  optical.x=mix(optical.x,volumeAlpha,puffWeight);
  float opacity=(1.-(1.-optical.x)*(1.-optical.y)*(1.-optical.z))*(1.-.91*inspectSea);
  vec3 lit=toSun(4.6,dot(cn,sun))*pow(max(mu+.035,0.),.57);
  vec3 cloud=vec3(.004,.008,.019)+day*vec3(.135,.19,.28)+lit*vec3(1.35,1.65,2.14);
  cloud*=clamp(.49+.85*detail+.13*optical.z,.14,1.34);
  float peak=max(cloud.r,max(cloud.g,cloud.b));
  if(peak>.54)cloud*=(.54+.43*(1.-exp(-2.2*(peak-.54))))/peak;
  float share=puffWeight*volumeAlpha*(1.-optical.z)*(1.-optical.y)/max(.001,opacity);
  float radiance=cumulus.r/max(.001,cumulus.g);
  vec3 billow=vec3(.005,.009,.021)+day*vec3(.023,.055,.107)+lit*vec3(1.31,1.39,1.53)*radiance;
  cloud=mix(cloud,billow,clamp(share,0.,1.));
  float mist=(1.-smoothstep(.0,.48,cosine))*day;
  cloud=mix(cloud,vec3(.44,.67,.95),.39*mist);
  result-=direct*surfaceExtinction(n,elevation,mu,r,lod,speed,amounts.x,density.x,optical);
  vec3 glow=lights*(1.-day)*.19;
  if(cityGlow>0. && mu<.035 && opacity>.001)
    glow=(1.-smoothstep(-.14,.035,mu))*upwardGlow(lowCentre,1.7+cloudLift,opacity,1.,0.);
  result=mix(result,cloud+glow,opacity);
  if(local>0.){
   vec3 eye=vec3(dot(vertical-site,siteEast)*6387.9,heightKm,-dot(vertical-site,siteNorth)*6364.2);
   vec3 d=vec3(dot(ray,siteEast),dot(ray,site),-dot(ray,siteNorth));
   vec4 layer=strata(eye,d,100.,smoothstep(-.12,.27,mu));
   result=mix(result,layer.rgb+layer.a*result,local*(1.-.91*inspectSea));
  }
 }
 if(zoneLines>.5){
  vec2 uv=p.xy*8.;
  vec2 edge=abs(fract(uv+.5)-.5)/max(fwidth(uv),vec2(.0001));
  float width=min(edge.x,edge.y);
  float face=1.-smoothstep(.001,.007,1.-max(abs(p.x),abs(p.y)));
  result=mix(result,vec3(.07,.88,.84),.41*(1.-smoothstep(.15,.88,width)));
  result=mix(result,vec3(1.,.51,.13),.79*face);
 }
 return result;
}
`;
