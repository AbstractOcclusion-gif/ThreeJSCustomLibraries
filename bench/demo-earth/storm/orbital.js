import {SPAN, SEED_X, SEED_Z} from './field.js';

// Directional coordinates follow the same regional square regardless of
// camera altitude. The high resolution tile is a projection of the 3D grid.
export const orbitalClouds = `
uniform sampler2D gulf;
uniform float stormOn;
uniform vec4 cellMotion,cellShape;
vec2 gulfMetres(vec3 n){
 return vec2(dot(n-site,siteEast)*6387900.,-dot(n-site,siteNorth)*6364200.)-drift;
}
vec2 coverage(vec3 n, bool lighting){
 float cover=0.,radiance=.82;
 if(dot(n,site)>.987 && localWeight>0.){
   vec2 q=gulfMetres(n);
   vec2 sunward=vec2(dot(sun,siteEast),-dot(sun,siteNorth));
   float r=length(q);
   vec2 pos=(q+vec2(${SEED_X}.,${SEED_Z}.))/${SPAN}.+.5;
   vec2 gx=dFdx(pos), gy=dFdy(pos);
   float footprint=max(length(gx),length(gy))*${SPAN}.;
   if(stormOn>.5 && r<719000.){
     vec2 density=textureGrad(gulf,pos,gx,gy).rg;
     float cloud=density.r, tower=density.g;
     float w=1.-smoothstep(448000.,711000.,r);
     float sunlit=.41+.63*tower;
     if(lighting){
       vec2 shift=sunward*clamp(footprint*1.65,1800.,13500.)/${SPAN}.;
       float front=textureGrad(gulf,pos+shift,gx,gy).g;
       float back=textureGrad(gulf,pos-shift,gx,gy).g;
       sunlit+=clamp((back-front)*.9,-.38,.38);
     }
     cover=mix(cover,cloud,w);
     radiance=mix(radiance,sunlit,w);
   }
   // One lookup spans the tower and the filaments along its parent arm.
   // Preserve the dry intrusion and grade the small gaps into the anvil.
   float lane=length(vec2(q.x+.34*q.y,q.y*.56));
   if(r<18000. || (stormOn>.5 && lane<24000. && footprint<2000.)){
     vec2 st=weatherPoint(q)/8960.+.5;
     float lod=clamp(log2(max(footprint/40.,1.)),0.,7.);
     vec3 profile=textureLod(localCover,st,lod).rgb;
     float w=1.-smoothstep(5200.,17400.,r);
     if(stormOn>.5){
       float detail=(1.-smoothstep(5200.,24000.,lane))*(1.-smoothstep(450.,2000.,footprint));
       cover*=1.-(1.-profile.r)*.90*detail;
       radiance+=(profile.b-.56)*.50*detail;
     }
     float light=.29+profile.g*.35+profile.b*.40;
     if(lighting){
       float top=textureLod(localCover,st+sunward*.019,lod+.4).b;
       light+=clamp((profile.b-top)*1.5,-.35,.35);
     }
     cover=mix(cover,profile.r,w);
     radiance=mix(radiance,light,w);
   }
 }
 return vec2(cover*cloudAmount,max(.17,radiance));
}
`;
