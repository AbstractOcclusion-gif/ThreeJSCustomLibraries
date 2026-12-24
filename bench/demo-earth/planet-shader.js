import {seasonalGround} from './weather/ground.js';
import {seaGLSL} from './weather/sea.js';
import {districtGLSL} from './horizon/lights.js';
import {valleyHaze} from './inland/mist.js';
import {surveyGLSL} from './survey/shader.js';
import {cubeWeather} from './weather/globe.js';
import {orbitalClouds} from './storm/orbital.js';
import {networkGLSL} from './networks/surface.js';
import {freshLightGLSL} from './networks/freshwater.js';
import {citiesGLSL} from './terrain/cities.js';
import {weatherGLSL} from './flight/weather-field.js';
import {gradeShader} from '../../src/camera/grade-shader.js';
import {gridGLSL} from '../demo-flyby/coast.js';
import {scattering} from './atmosphere.js';
import {RADIUS} from './navigation.js';

export const vertexShader = `
varying vec2 vUv;
void main(){vUv=uv; gl_Position=vec4(position.xy,1.,1.);}`;

// Wide regional photographs, also borrowed by a streamed tile without its own.
export const regionalGLSL = `
void regional(inout vec3 albedo,inout float ocean,sampler2D source,vec2 p,float weight){
  vec2 edge=abs(p-.5);
  float mask=weight*(1.-smoothstep(.31,.495,max(edge.x,edge.y)));
  if(mask>0.){
    vec3 photo=texture2D(source,p).rgb;
    float sea=smoothstep(.02,.115,photo.b-photo.r);
    photo=mix(photo*1.27,vec3(.11,.251,.48),sea);
    albedo=mix(albedo,photo,mask);
    ocean=mix(ocean,sea,mask);
  }
}
void regions(inout vec3 albedo,inout float ocean,vec2 uv,float distanceKm){
  if(ready.x>0. && packMix<=0.)regional(albedo,ocean,continent,(uv*vec2(64.,32.)-vec2(31.,7.))/3.,ready.x*(1.-smoothstep(1400.,3700.,distanceKm)));
  if(ready.y>0.)regional(albedo,ocean,pyr,(uv*vec2(256.,128.)-vec2(129.,32.))/3.,ready.y*(1.-smoothstep(300.,1050.,distanceKm)));
}
`;
export const planet = `
${weatherGLSL}
${seasonalGround}
uniform sampler2D globe,nightMap,weather,skyStars,galaxy,luna,optics,continent,pyr,regionPhoto,bayPhoto;
uniform vec3 sun,moon,vertical,right,topDir,forward,site,siteEast,siteNorth;
uniform float coreOn,corePhoto,valleyWeight,franceAir;
uniform vec3 coreEast,coreSouth,coreOrigin;
uniform float landDetail,heightKm,sidereal,moonRadius,wind,cloudAmount;
uniform vec2 lens,drift; uniform sampler2D localCover; uniform float localWeight;
uniform vec4 ready;
uniform int samples;
const float radius=${RADIUS}.;
const float PI2=6.28318530718;
${valleyHaze}
${districtGLSL}
${scattering}
${gridGLSL}
${freshLightGLSL}
${networkGLSL}
${citiesGLSL}
${surveyGLSL('continent')}
vec2 uvOf(vec3 n){
  return vec2(atan(n.y,n.x)/PI2+.5,.5-asin(clamp(n.z,-1.,1.))*2./PI2);
}
vec3 sky(vec3 d){
  vec2 q=uvOf(d)+vec2(sidereal/PI2,0.);
  vec3 band=textureLod(galaxy,q,0.).rgb;
  vec3 stars=texture2D(skyStars,q).rgb*smoothstep(.04,.32,lens.y);
  vec3 c=vec3(.00022,.00052,.0016)+band*vec3(.014,.019,.035)+stars*stars*.56*(1.-smoothstep(-.1,.08,dot(vertical,sun))*(1.-smoothstep(8.,65.,heightKm)));
  float angle=length(d-sun);
  c+=vec3(1.,.82,.57)*(.014/(.001+angle*angle*77.)+.055*exp(-angle*7.)+
                       6.*exp(-angle*115.)+14.*(1.-smoothstep(.0041,.0052,angle)));
  vec3 p=(d-moon)/moonRadius;
  if(dot(p,p)<1.) {
    vec3 e=normalize(cross(moon,vec3(0.,0.,1.)));
    vec2 uv=vec2(dot(e,p),dot(cross(e,moon),p));
    vec3 n=normalize(p-moon*sqrt(max(0.,1.-dot(p,p))));
    c=texture2D(luna,uv*vec2(.5,-.5)+.5).rgb*(.016+1.18*max(0.,dot(n,sun)));
  }
  return c;
}

${orbitalClouds}
${cubeWeather}
${regionalGLSL}
${seaGLSL}
vec3 earth(vec3 n,vec3 ray,float distanceKm,float elevation,float relief){
  vec2 uv=uvOf(n);
  // Avoid selecting the coarsest mip at the longitude discontinuity.
  vec2 dx=dFdx(uv),dy=dFdy(uv);
  dx.x-=round(dx.x);dy.x-=round(dy.x);
  vec3 albedo=textureGrad(globe,uv,dx,dy).rgb;
  vec3 city=textureGrad(nightMap,uv,dx,dy).rgb;
  vec4 reliefSample=textureGrad(weather,uv,dx,dy);
  float ocean=1.-smoothstep(.18,.75,reliefSample.g);
  float mu=dot(n,sun);
  float day=smoothstep(-.13,.14,mu);
  float cosine=clamp(dot(n,-ray),0.,1.);
  regions(albedo,ocean,uv,distanceKm);
  float shoreMetres=512.,shoreWeight=0.;
  // North-first TerraSketch photographs. Ignore the synthetic ocean apron.
  if(ready.z>0. && dot(n,site)>.99998){
    vec2 p=vec2(dot(n-site,siteEast)*6387900.,-dot(n-site,siteNorth)*6364200.);
    vec2 bay=detailUV(p);
    float edge=max(length(p),p.y*1.48);
    float fade=ready.z*(1.-smoothstep(6200.,12500.,edge))*(1.-smoothstep(46.,190.,distanceKm));
    // Ease toward the parent footprint at the pack edge and during the approach.
    float bias=-.55+2.6*smoothstep(4200.,11800.,edge)+1.25*smoothstep(22.,120.,distanceKm);
    vec4 coast=mix(texture2D(regionPhoto,regionUV(p),bias),texture2D(bayPhoto,bay,-.65),detailWeight(bay)*ready.w);
    float shore=(255.*coast.a-32.)/.75;
    shoreMetres=shore;
    shoreWeight=fade;
    float water=smoothstep(-4.,5.,shore);
    vec3 sea=mix(vec3(.085,.42,.51),vec3(.11,.251,.48),smoothstep(0.,260.,shore));
    vec3 photo=mix(coast.rgb*.87,sea,water);
    if(localWeight>0. && heightKm<22.){
      float footprint=max(length(dFdx(p)),length(dFdy(p)));
      photo=sqrt(max(vec3(0.),surveySurface(photo*photo,p,bay,footprint)));
      fresh.x*=fade;
    }
    albedo=mix(albedo,photo,fade);
    ocean=mix(ocean,water,fade);
    city=mix(city,vec3(1.,.62,.24)*smoothstep(.43,.71,photo.r)*smoothstep(.01,.13,photo.r-photo.g),fade);
  }
  citySurface(n,albedo,ocean);
  if(packMix>0.&&dot(n,packUp)>.9998){
    vec2 q=packCoords(n);
    float footprint=max(length(dFdx(q)),length(dFdy(q)))*packRect.z;
    float w=packWeight(q);
    if(w>0.){
      vec4 c=packColour(q,footprint);
      float wet=smoothstep(28.,36.,c.a*255.);
      shoreMetres=mix(shoreMetres,(c.a*255.-32.)/.75,w);
      shoreWeight=max(shoreWeight,w);
      vec3 sea=mix(vec3(.085,.42,.51),vec3(.11,.251,.48),smoothstep(32.,227.,c.a*255.));
      albedo=mix(albedo,mix(.92*c.rgb,sea,wet),w);
      ocean=mix(ocean,wet,w);
      // The distant bay and city texture slot is free over the inland site.
      if(corePhoto>0.){
        vec3 rel=(n-vertical)*radius-vertical*heightKm-coreOrigin;
        vec2 point=vec2(dot(coreEast,rel),dot(coreSouth,rel));
        float a=corePhoto*(1.-smoothstep(745.,985.,max(abs(point.x),abs(point.y))));
        if(a>0.){
          vec3 tile=texture2D(bayPhoto,point/2000.+.5).rgb;
          albedo=mix(albedo,tile,a);
          ocean*=1.-a;
        }
      }
    }
  }
  // Legacy TerraSketch packs carry signed shore distance in their alpha.
  // Keep the same metre-scale run-up in both terrain engines at low level.
  vec3 swash=vec3(0.);
  if(seaLook.w>.5 && shoreWeight>0. && distanceKm<1.4 && abs(shoreMetres)<13.){
    vec3 rel=ray*distanceKm;
    vec2 p=fogEye+1000.*vec2(dot(rel,fogAxis),dot(rel,fogSouth));
    swash=bankWash(p,shoreMetres,routeTime,4.6,max(.07,distanceKm*1.4));
    swash*=shoreWeight*(1.-smoothstep(.45,1.4,distanceKm));
    albedo*=1.-.21*swash.z*(1.-ocean);
    ocean=max(ocean,swash.x);
  }
  if(yearTime.x>0. && ocean<.99){
    vec3 season=seasonSample(yearUV(n),96.)*vec3(255./16.,255./128.,255./128.);
    albedo=mix(albedo,seasonalPaint(albedo,season,1.),1.-ocean);
  }else if(datedWeather && ocean<.99){
    vec3 loc=cubeUV(n);
    vec2 st=(loc.xy*47.5+vec2(48.,144.))/193.;
    vec3 a=textureLod(weatherCube,vec3(st,loc.z+36.+weatherTime.x*6.),0.).gba;
    vec3 b=textureLod(weatherCube,vec3(st,loc.z+36.+weatherTime.y*6.),0.).gba;
    vec3 climate=mix(a,b,weatherTime.z)*vec3(255./16.,255./128.,255./128.);
    albedo=mix(albedo,seasonalPaint(albedo,climate,1.),1.-ocean);
  }
  // Reduce the daylight haze baked into the globe and leave the
  // near photographs untouched. Violet-blue scatter is integrated later.
  float distant=smoothstep(220.,1600.,distanceKm);
  vec3 base=albedo*albedo;
  float luma=dot(base,vec3(.23,.66,.11));
  base=mix(base,mix(base,vec3(luma),.13)*vec3(.65,.72,.79),distant*(1.-ocean));
  base=mix(base,base*vec3(.055,.235,.47),ocean);
  float reflection=max(0.,dot(reflect(ray,n),sun));
  float glint=(pow(reflection,210.)*.61+pow(reflection,42.)*.078)*ocean;
  // The wide footprint of wind-roughened water remains visible through
  // openings. Keep this term in direct so it follows the same shadows.
  bool waves=seaLook.w>.5&&ocean>.01;
  if(!waves&&ocean>.01&&reflection>.73&&distanceKm<100.){
    vec2 seaUV=plane(n,sign(n.z+.00001));
    vec2 ripple=fieldNoise(seaUV*vec2(.13,.41)).rg-.5;
    float sparkle=clamp(1.+dot(ripple,vec2(.32,.54)),.67,1.35);
    float broad=pow(reflection,65.)*.19+pow(reflection,590.)*.47;
    glint+=broad*ocean*max(0.,mu)*sparkle*(1.-smoothstep(42.,100.,distanceKm))*smoothstep(.73,.88,reflection);
  }
  vec3 beam=toSun(0.,mu);
  vec3 diffuse=base*(vec3(.005,.012,.034)+vec3(.115,.16,.22)*day);
  vec3 e=vec3(-n.y,n.x,0.)/max(.0001,length(n.xy));
  vec2 slope=(reliefSample.ba*255.-128.)/127.;
  float strength=landDetail*(1.-ocean)*smoothstep(42.,290.,distanceKm)*smoothstep(-.04,.24,mu);
  vec3 shaded=normalize(n+(e*slope.x+cross(n,e)*slope.y)*strength);
  float incident=max(.13*mu,dot(shaded,sun));
  vec3 direct=(base*(1.85*pow(max(incident,0.),.65))+glint)*beam*mix(relief,1.,ocean);
  if(waves){
    vec3 cell=cubeUV(n);
    vec2 gale=mix(flowAt(cell,weatherTime.x,96.),flowAt(cell,weatherTime.y,96.),weatherTime.z).zw/3.;
    // From space the sea keeps the blue of the map. Below, clear deep water, and the map near coasts.
    vec3 body=mix(seaBody(albedo),base,smoothstep(12.,60.,heightKm));
    Sea sea=seaSurface(n,ray,ray*distanceKm,gale,body,mu);
    float foam=clamp(swash.y*seaLook.z,0.,.85);
    sea.rest=mix(sea.rest,vec3(.21,.26,.29)*day,foam);
    sea.direct=mix(sea.direct,vec3(.64,.74,.77)*max(mu,0.),foam);
    diffuse=mix(diffuse,sea.rest,ocean);
    direct=mix(direct,sea.direct*1.85*beam,ocean);
  }
  if(fresh.x>0.){
    vec3 glint;
    diffuse=freshLight(diffuse,n,ray,mu,1.85*beam,glint);
    direct+=glint;
  }
  vec3 lights=max(vec3(0.),city-vec3(.045,.047,.09));
  lights*=lights*vec3(3.2,2.4,1.8);
  // A single orbital night texel covers entire towns at this altitude.
  lights*=1.-max(valleyWeight,franceAir*(1.-smoothstep(8.,28.,distanceKm)));
  vec3 result=diffuse+direct+lights*(1.-day);
  return weatherLight(result,direct,n,ray,cosine,day,mu,lights,elevation);
}
vec3 renderPlanet(vec2 uv) {
  vec2 s=(uv*2.-1.)*lens;
  vec3 d=normalize(forward+right*s.x+topDir*s.y);
  float r=radius+heightKm;
  vec3 origin=vertical*r;
  float b=dot(vertical,d)*r;
  float c=heightKm*(2.*radius+heightKm);
  // Closest point gives a stable limb when viewed from many Earth radii.
  vec3 closest=origin-d*b;
  float disc=radius*radius-dot(closest,closest);
  float air=disc+atmosphereTop*(2.*radius+atmosphereTop);
  if(air<=0. || (b>=0. && heightKm>=atmosphereTop)) return sky(d);
  bool ground=disc>0. && b<0.;
  float t0=max(0.,-b-sqrt(air));
  float t1=ground ? c/(-b+sqrt(max(disc,0.))) : -b+sqrt(air);
  vec3 color=ground ? earth(normalize(origin+d*t1),d,t1,0.,1.) : sky(d);
  vec3 outColor=scatter(origin,d,t0,t1,ground,color);
  if(!ground && heightKm<11.5 && cloudAmount>0.)outColor=overhead(outColor,origin,d);
  if(ground && heightKm>48.){
    vec3 n=normalize(origin+d*t1);
    float limb=1.-max(0.,dot(n,-d));
    float glow=pow(limb,4.)*smoothstep(48.,550.,heightKm);
    outColor+=(1.-.25*airModel)*glow*vec3(.041,.185,.52)*smoothstep(-.18,.19,dot(n,sun));
  }
  // A soft high-altitude haze compensates for the absent multiple-scattering term.
  if(!ground && heightKm>70. && b<0.) {
    float h=max(0.,length(closest)-radius);
    float lit=smoothstep(-.18,.24,dot(closest,sun)/radius);
    outColor+=(1.-.6*airModel)*vec3(.025,.16,.50)*exp(-h/16.)*lit*smoothstep(70.,400.,heightKm);
  }

  if(valleyWeight+franceAir>0.){
    float span=min(14.,t1);
    vec3 rel=d*span-coreOrigin;
    vec3 p=vec3(dot(rel,coreEast),1000.*(heightKm+span*dot(d,vertical)),dot(rel,coreSouth));
    p=airPoint(p,d*span);
    float layer=1.-smoothstep(.02,.4,dot(d,vertical));
    outColor=mix(outColor,valleyAir(outColor,p,span,dot(vertical,sun)),layer*max(franceAir,valleyWeight));
  }
  // Below the horizon this sphere only shows before the terrain arrives, or
  // through a crack in it. A crack belongs to the clouds in front of its rim.
  float reach=ground?(cloudsAfter?t1:min(t1,rimKm())):1.e5;
  return foreground(outColor,d,reach);
}`;
export const fragmentShader = planet + gradeShader('renderPlanet(vUv)', '');
