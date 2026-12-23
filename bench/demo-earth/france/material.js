import {liveShelfGLSL} from '../coast/optics.js';
import {corridorGLSL} from '../networks/surface.js';
import {seaGLSL} from '../weather/sea.js';
import {detailGLSL} from './detail.js';
import {NODES} from './harmony.js';
import {fogTapGLSL} from '../weather/height-fog.js';
import {AIR, airGLSL} from '../weather/sun-columns.js';
import {localWeight} from '../weather/flyby-field.js';
import {layers17} from '../weather/flyby-compose.js';
import {regionalGLSL} from '../planet-shader.js';
import {surveyGLSL} from '../survey/shader.js';
import {scattering} from '../atmosphere.js';
import {gradeShader} from '../../../src/camera/grade-shader.js';
import {valleyHaze} from '../inland/mist.js';
import {farDeckGLSL, rangeGLSL, resolveGLSL} from '../weather/range.js';
import {profileGLSL} from '../weather/profile.js';
import {projectedLight} from '../weather/transmission.js';
// The globe stays underneath the live tiles. Resolve cells from eye-relative
// kilometres to avoid subtracting two Mercator coordinates in float32.
export const maskShader = `
uniform int franceBits,midBits,farBits;
uniform vec2 franceXY,midXY,farXY;

bool insideGrid(vec2 cell,int bits){
 ivec2 ij=ivec2(floor(cell));
 if(any(lessThan(ij,ivec2(0)))||any(greaterThan(ij,ivec2(2))))return false;
 return (bits&(1<<(ij.x+3*ij.y)))!=0;
}
bool liveTile(vec2 q){
 return insideGrid(franceXY+q,franceBits)||
        insideGrid(midXY+q*.25,midBits)||
        insideGrid(farXY+q*.0625,farBits);
}
bool underFrance(vec3 rel){
 if((franceBits|midBits|farBits)==0||length(rel)>480.)return false;
 vec2 p=vec2(dot(rel,franceEast),dot(rel,franceSouth));
 float h=6371.+heightKm+dot(rel,vertical);
 float c=max(.05,length(vertical.xy));
 vec2 q=p/h;
 if(dot(q,q)<.000022*c*c){
   q+=vec2(-q.x*q.y,.5*(q.x*q.x-q.y*q.y))*vertical.z/c;
   q/=c;
 }else{
   // Relative longitude and Mercator latitude. No date-line discontinuity.
   vec3 n=normalize(vertical*h+franceEast*p.x+franceSouth*p.y);
   q=vec2(atan(p.x,c*h+vertical.z*p.y),atanh(vertical.z)-atanh(n.z));
 }
 q*=4096./6.28318530718;
 // Keep a narrow strip of globe under the open edges only: two meshes of
 // different resolution never share a border exactly.
 const float LAP=.02;
 return liveTile(q+vec2(LAP,LAP))&&liveTile(q+vec2(-LAP,LAP))&&
        liveTile(q+vec2(LAP,-LAP))&&liveTile(q-vec2(LAP,LAP));
}`;
const shared = `
// Ease a tile out where the one next door cannot continue it.
const float EASE=.12;
float inside(vec2 q,vec4 open){
 vec4 w=mix(smoothstep(0.,EASE,vec4(q.x,1.-q.x,q.y,1.-q.y)),vec4(1.),open);
 return w.x*w.y*w.z*w.w;
}
varying vec3 relativePosition,world,norm,tone,parentTone;
varying float bankMetres;
varying vec2 tile;
`;
export const vertex =
  shared +
  `
attribute float metres,shoreMetres,bedDrop;
uniform bool showBed;
uniform vec2 shelfTile;
attribute vec3 initialHeight; // of the parent tile, of its parent and of the globe
uniform float morph;
// How far the ground next door has risen to its own heights.
uniform vec4 joined,parentJoined,grandJoined;
uniform vec2 parentCorner,grandCorner;
uniform float parentMorph,grandMorph;
uniform vec3 tileUp;
// Broad colour of this photograph and of the one it borrows, see harmony.js.
uniform vec3 gains[${NODES * NODES}],parentGains[${NODES * NODES}];
vec3 toneAt(vec3 g[${NODES * NODES}],vec2 q){
 q=clamp(q,0.,1.)*${NODES - 1}.;
 ivec2 a=ivec2(min(floor(q),${NODES - 2}.));
 vec2 f=q-vec2(a);
 int k=a.y*${NODES}+a.x;
 return mix(mix(g[k],g[k+1],f.x),mix(g[k+${NODES}],g[k+${NODES + 1}],f.x),f.y);
}
void main(){
 bankMetres=shoreMetres;
 tone=toneAt(gains,uv);
 parentTone=toneAt(parentGains,uv);
 // The parent is itself eased toward the globe at its open edges.
 float parent=parentMorph*inside(parentCorner+uv*.25,parentJoined);
 float grand=grandMorph*inside(grandCorner+uv*.0625,grandJoined);
 float under=mix(mix(initialHeight.z,initialHeight.y,grand),initialHeight.x,parent);
 float rise=(under-metres)*(1.-morph*inside(uv,joined));
 if(showBed)rise-=bedDrop*shelfTile.y*morph*inside(uv,joined);
 world=vec3(position.x,metres+rise,position.z);
 relativePosition=(modelMatrix*vec4(position,1.)).xyz+tileUp*(rise*.001);
 norm=normal;
 tile=uv;
 gl_Position=projectionMatrix*viewMatrix*vec4(relativePosition,1.);
}`;
const cellUniforms = `
uniform int childrenMask,grandMask;
uniform vec2 grandOrigin;
`;
// Keep a hair of the parent under each open edge of a child as well.
const cellClip = ` vec2 lap=vec2(.02,-.02),cellAt=tile*4.;
 bool hidden=true;
 for(int k=0;k<4;k++){
   ivec2 ij=ivec2(clamp(floor(cellAt+vec2(k<2?lap.x:lap.y,k%2==0?lap.x:lap.y)),vec2(0.),vec2(3.)));
   if((childrenMask&(1<<(ij.x+4*ij.y)))==0)hidden=false;
 }
 if(grandMask!=0){
   ivec2 g=ivec2(floor(tile*16.+grandOrigin));
   if(all(greaterThanEqual(g,ivec2(0)))&&all(lessThan(g,ivec2(3)))&&
      (grandMask&(1<<(g.x+3*g.y)))!=0)discard;
 }
 if(hidden)discard;
`;
export const depthStart =
  shared +
  cellUniforms +
  `
void main(){${cellClip}`;
export const fragment =
  shared +
  `
uniform float heightKm,cloudAmount,fade,hasParent,photoSize,parentSize,baseHeight;
// West, east, north, south: how far the photograph next door has faded in.
uniform vec4 edges,parentEdges;
uniform sampler2D weather;
uniform float localWet;
uniform vec3 sun,vertical,localSun,offsetUV,tileUp;
uniform vec2 puffSize,viewport;
${cellUniforms}
uniform bool surveyGrid;
uniform sampler2D gulf,puffImage,ortho,parentPhoto,globe;
uniform vec4 atlasUV;
` +
  valleyHaze +
  rangeGLSL +
  resolveGLSL +
  layers17 +
  'uniform highp sampler2DArray weatherCube;' +
  fogTapGLSL +
  'uniform bool shaftsOn;' +
  airGLSL +
  profileGLSL +
  farDeckGLSL +
  projectedLight +
  `
uniform sampler2D optics;
uniform int samples;
const float radius=6371.;
` +
  scattering +
  `
float sunInAir(vec3 p,float h){return 1.;}
` +
  `
// A photograph moved to the common colour. White is snow, surf or paint, and stays white.
vec4 toned(sampler2D photo,vec2 q,vec3 tone){
 vec4 t=texture2D(photo,q);
 vec3 c=t.rgb/max(t.a,.004);
 float white=smoothstep(.66,.9,min(c.r,min(c.g,c.b)));
 return vec4(c*mix(tone,vec3(1.),white),t.a);
}
vec2 insetUV(vec2 q,float size){return size==256.?q:(q*(size-2.)+1.)/size;}
uniform sampler2D continent,pyr;
uniform vec4 ready;
${surveyGLSL('continent')}
${regionalGLSL}
${detailGLSL}
#define STREAMED_MARKINGS
${corridorGLSL}
#define LIVE_SHELF
${liveShelfGLSL}
${seaGLSL}
uniform vec4 roadUV,wayFade;
uniform mat4 wayEdges;
float mappedFade(vec2 uv){
 vec2 cell=min(floor(uv*2.),vec2(1.));
 int i=int(cell.x+cell.y*2.);
 vec2 q=uv*2.-cell;
 vec4 w=mix(wayEdges[i],vec4(wayFade[i]),smoothstep(0.,.26,vec4(q.x,1.-q.x,q.y,1.-q.y)));
 return min(min(w.x,w.y),min(w.z,w.w));
}
uniform vec2 seaWind;
uniform float photoMetres;
uniform bool mappedOcean;
float chartOcean(vec2 uv){return 1.-smoothstep(.18,.75,texture2D(weather,uv).g);}
// Certain only where the coarse map shows no land for tens of kilometres around.
float offshore(vec2 uv){
 const vec2 far=vec2(2.5,2.5)/vec2(4096.,2048.);
 return min(min(chartOcean(uv+far),chartOcean(uv-far)),min(chartOcean(uv+far*vec2(1.,-1.)),chartOcean(uv+far*vec2(-1.,1.))));
}
// Light the borrowed globe colour exactly as the globe beside this tile.
vec3 globeSurface(vec2 uv,float d,float mu,float cosine,float shade,out float ocean,out vec3 c){
 c=texture2D(globe,uv).rgb;
 ocean=chartOcean(uv);
 regions(c,ocean,uv,d);
 vec3 n=normalize(vertical*(radius+heightKm)+relativePosition);
 if(packMix>0.&&dot(n,packUp)>.9998){
   vec2 q=packCoords(n);
   float w=packWeight(q);
   if(w>0.){
     vec4 pack=packColour(q,max(length(dFdx(q)),length(dFdy(q)))*packRect.z);
     float wet=smoothstep(28.,36.,pack.a*255.);
     c=mix(c,pack.rgb*.92,w*(1.-wet));
     ocean=mix(ocean,wet,w);
   }
 }
 vec3 base=c*c*mix(vec3(1.),vec3(.055,.235,.47),ocean);
 float level=max(0.,localSun.y);
 float relief=clamp((.24+cosine)/(.24+level),.31,1.9);
 relief=mix(1.,relief,smoothstep(-.02,.16,level)*(1.-ocean));
 vec3 ambient=vec3(.005,.012,.034)+vec3(.115,.16,.22)*smoothstep(-.13,.14,mu);
 return base*(ambient+1.85*pow(level,.65)*relief*shade*toSun(0.,mu));
}
vec3 ground(){
${cellClip}
 float d=length(relativePosition),mu=dot(sun,vertical);
 vec3 n=normalize(norm);
 vec3 c=vec3(0.);
 float photo=0.;
 if(hasParent>0.){
   vec2 q=offsetUV.xy+tile*offsetUV.z;
   vec4 t=toned(parentPhoto,insetUV(q,parentSize),parentTone);
   c=t.rgb;
   photo=hasParent*inside(q,parentEdges)*t.a;
 }
 if(photoSize>0.){
   vec4 t=toned(ortho,insetUV(tile,photoSize),tone);
   float own=fade*inside(tile,edges)*t.a;
   float all=own+photo*(1.-own);
   c=mix(c,t.rgb,own/max(.0001,all));
   photo=all;
 }
 vec3 raw=c;
 if(photo>0.&&detailStrength>0.){
   // The photograph against a blurred copy of itself, as in InvestorsJourney: what stands out
   // is a road, a track or a roof, and the detail leaves it alone.
   vec3 blurred=photoSize>0.?textureLod(ortho,insetUV(tile,photoSize),3.5).rgb*tone
     :textureLod(parentPhoto,insetUV(offsetUV.xy+tile*offsetUV.z,parentSize),3.5).rgb*parentTone;
   float standsOut=smoothstep(.012,.05,dot(raw-blurred,vec3(.27,.6,.13)));
   c=groundDetail(c,relativePosition,photoMetres,1.-standsOut,n);
 }
 c=clamp((c-vec3(.053,.065,.09))*1.19+vec3(.029,.039,.017),.037,.98);
 float ink=0.;
 if(roadUV.z>0. && d<4. && world.y>0.1){
   vec2 routeUV=roadUV.z==1.?tile:roadUV.xy+tile*roadUV.z;
   vec2 local=routeUV*roadUV.w;
   float pixel=groundFootprint(local);
   float grazing=1.-clamp(-dot(relativePosition,tileUp)/max(d,.0001),0.,1.);
   c=sqrt(max(vec3(0.),paintWays(c*c,local,routeUV,pixel,mappedFade(routeUV)*(1.-smoothstep(1.7,4.,d)),
                  grazing*grazing*grazing,localWet,ink)));
 }
 float shade=1.;
 if(projected&&castShadows&&cloudAmount>0.){
 float weight;
 float opening=lightAt(relativePosition,world.y*.001,weight);
 shade=mix(1.,.19+.81*opening,weight);
 }
 vec3 air=airPoint(world,relativePosition);
 float cosine=max(0.,dot(localSun,n));
 vec3 rgb=valleySurface(c*(1.-.19*localWet),mu,cosine,shade,rainAt(air.x));
 vec3 dir=relativePosition/max(.0001,d);
 float ocean=0.;
 vec3 chart=vec3(0.);
 // The map also tells the open sea, where a photograph may hold clouds or nothing.
 bool low=world.y<3.;
 vec2 globeUV=atlasUV.xy+tile*atlasUV.zw;
 if(photo<1.)rgb=mix(globeSurface(globeUV,d,mu,cosine,shade,ocean,chart),rgb,max(photo,ink));
 else if(low)ocean=chartOcean(globeUV);
 if(seaLook.w>.5&&(low||ocean>.01)){
   // Sea level, flat, and blue rather than bright: beaches, surf and quays stay photographs.
   float level=(1.-smoothstep(.4,2.2,world.y))*smoothstep(.97,.995,n.y);
   float blue=smoothstep(.05,.17,(raw.b-raw.r)/max(.06,raw.b))*(1.-smoothstep(.5,.72,dot(raw,vec3(.3,.5,.2))));
   float wet=level*max(blue,ocean>.93?smoothstep(.93,1.,offshore(globeUV)):0.);
   wet=mix(ocean,wet,photo);
   float resolved=1.-smoothstep(.95,2.5,d);
   // One waterline for swash, refracted shallows and dry sand. Aerial
   // colour alone must not flood a low beach or break up the foam front.
   if(shelfTile.y>0. && (mappedOcean || abs(bankMetres)<55.)){
     float coverage=smoothstep(-.55,.55,bankMetres)*(1.-smoothstep(.75,2.2,world.y));
     float trust=mappedOcean?1.:1.-smoothstep(25.,55.,abs(bankMetres));
     wet=mix(wet,coverage,shelfTile.y*resolved*trust);
   }
   float shore=resolved*(1.-smoothstep(165.,278.,abs(bankMetres)));
   vec3 wash=vec3(0.);
   if(showBed && shelfTile.y>0. && world.y<0. && bankMetres>0.){
     vec4 m=textureLod(shoalMap,bedUV(tile),0.);
     vec2 p=shorePoint(relativePosition);
     vec3 mineral=bedColour(p,m,shelfGrain(p,max(.07,d*1.4)));
     float lines=abs(fract(world.y/5.+.5)-.5);
     float contour=(1.-smoothstep(.0,.034+fwidth(world.y)*.15,lines))*(1.-smoothstep(.75,2.4,d));
     vec3 ink=mix(mineral,vec3(.021,.068,.107),smoothstep(0.,38.,-world.y)*.77);
     rgb=ink*(1.-.36*contour);
     wet=0.;
   }else if(shore>.001&&world.y<2.){
     vec2 p=shorePoint(relativePosition);
     float pixel=max(.07,d*1.4);
     float mapped=max(blue,smoothstep(.22,.85,ocean));
     float beach=shore*(1.-smoothstep(.52,1.65,world.y))*smoothstep(.89,.99,n.y);
     if(bankMetres>55. && world.y<=.05)
       wet=max(wet,shore*shelfTile.y*mapped);
     if(abs(bankMetres)<13. && !showBed && shelfTile.y>0.){
       wash=bankWash(p,bankMetres,routeTime,4.6,pixel);
       if(bankMetres<=0.){
         float edge=shelfTile.y;
         wash.y=clamp(wash.y*seaLook.z,0.,1.);
         rgb=washSand(rgb,wash,beach*edge*smoothstep(-.1,.24,mu));
       }
     }
   }
   if(wet>.004){
     vec3 up=normalize(vertical*(radius+heightKm)+relativePosition);
     vec3 body=seaBody(mix(chart,raw,photo));
     Sea sea=seaSurface(up,dir,relativePosition,seaWind,body,mu);
     float froth=clamp(wash.y*shore*shelfTile.y*seaLook.z,0.,.85);
     sea.rest=mix(sea.rest,vec3(.21,.26,.29)*smoothstep(-.08,.32,mu),froth);
     sea.direct=mix(sea.direct,vec3(.64,.74,.77)*max(mu,0.),froth);
     rgb=mix(rgb,sea.rest+sea.direct*1.85*shade*toSun(0.,mu),wet);
   }
 }
 if(d>2.)rgb=mix(rgb,scatter(vertical*(radius+heightKm),dir,0.,d,true,rgb),smoothstep(2.,9.,d));
 rgb=mix(rgb,valleyAir(rgb,air,d,mu),1.-smoothstep(6.,14.,heightKm));
 if(puffSize.x>0.&&cloudAmount>0.&&(fly17||heightKm>.62||world.y>620.)){
 vec2 uv=gl_FragCoord.xy/puffSize;
 vec4 local17=vec4(0.,0.,0.,1.),puff;
 if(fly17)layers17(uv,surfaceCode(d,heightKm),puff,local17);
 else puff=clipWeather?resolveWeather(puffImage,uv,d,heightKm):texture2D(puffImage,uv);
 float front=clipWeather?farDeck(relativePosition/max(.0001,d),vertical,heightKm):valleyMode>0.&&heightKm<lowBand.y?inFront(puff,d):puff.a;
 vec3 cloud=vec3(.012,.017,.024)+smoothstep(-.05,.24,mu)*(vec3(.04,.081,.14)+vec3(1.,.91,.78)*puff.r/max(.001,puff.g)*1.36);
 if(front*puff.g>.001){
   if(clipWeather){
     float sunlit=smoothstep(-.13,.3,mu);
     vec3 beam=toSun(3.,mu)*pow(max(.0,mu+.035),.57);
     cloud=vec3(.009,.014,.025)+sunlit*vec3(.035,.075,.132)+beam*(puff.r/max(.001,puff.g))*vec3(1.25,1.34,1.47);
     cloud=mix(cloud,vec3(.39,.55,.75)*sunlit,.42*smoothstep(20.,155.,d)*smoothstep(4.,15.,heightKm));
   }
   rgb=mix(rgb,cloudAir(cloud,dir,d,mu),front*puff.g);
 }
 vec3 shaftBeam=toSun(1.6,mu)*vec3(1.,.9,.74);
 float air17=shaftsOn?sunAir(dir,min(d,${AIR.reachKm}))*mix(1.,.5,puff.g*front):0.;
 rgb=litAir(rgb,dir,mu,air17,puff.b,shaftBeam);
 if(fly17){
   rgb=compose17(rgb,local17,1.);
   rgb=litAir(rgb,dir,mu,air17*.3*(1.-local17.a)*${localWeight},puff.b,shaftBeam);
 }
 }
 if(surveyGrid){
 vec2 edge=min(tile,1.-tile)/max(fwidth(tile),vec2(.000001));
 rgb=mix(rgb,vec3(.07,.87,.82),.74*(1.-smoothstep(.2,1.35,min(edge.x,edge.y))));
 }
 return rgb;
}
` +
  gradeShader('ground()', '')
    .replace('varying vec2 vUv;', '')
    .replace('vUv-.5', 'gl_FragCoord.xy/viewport-.5');
