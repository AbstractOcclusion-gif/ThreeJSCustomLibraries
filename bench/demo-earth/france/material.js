import {seasonalGround} from '../weather/ground.js';
import {wayAtlasSize, wayBorder, waySize} from './ways.js';
import {SEA_BLEND_TOP} from '../coast/regional.js';
import {BANK_CELLS} from '../coast/shelf.js';
import {GRID} from './grid.js';
import {liveShelfGLSL} from '../coast/optics.js';
import {corridorGLSL, regionGLSL} from '../networks/surface.js';
import {freshLightGLSL} from '../networks/freshwater.js';
import {seaGLSL} from '../weather/sea.js';
import {detailGLSL} from './detail.js';
import {NODES} from './harmony.js';
import {fogTapGLSL} from '../weather/height-fog.js';
import {AIR, airGLSL} from '../weather/sun-columns.js';
import {localWeight} from '../weather/flyby-field.js';
import {layers17} from '../weather/flyby-compose.js';
import {cloudLightGLSL} from '../weather/cloud-light.js';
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
// A corner is shared by four pages. Blend towards the minimum readiness
// of all four there, even when only the diagonal page is late.
float coverageAt(vec2 q,float ready,vec4 sides,vec4 corners,float width){
 vec2 distanceToEdge=min(q,1.-q);
 if(min(distanceToEdge.x,distanceToEdge.y)>=width)return ready;
 vec2 side=step(vec2(.5),q);
 vec2 pair=min(vec2(ready),mix(sides.xz,sides.yw,side));
 float diag=mix(mix(corners.x,corners.y,side.x),mix(corners.z,corners.w,side.x),side.y);
 vec2 w=smoothstep(vec2(0.),vec2(width),distanceToEdge);
 float both=min(diag,min(pair.x,pair.y));
 return mix(mix(both,pair.y,w.x),mix(pair.x,ready,w.x),w.y);
}
varying vec3 relativePosition,world,norm,tone,parentTone;
varying float bankMetres,roadExcavation;
varying vec2 tile;
`;
export const vertex =
  shared +
  `
attribute float metres,shoreMetres,bedDrop;
attribute vec3 roadGrade;
uniform float roadBlend;
uniform bool showBed;
uniform vec2 shelfTile;
attribute vec3 initialHeight; // of the parent tile, of its parent and of the globe
uniform float morph;
// How far the ground next door has risen to its own heights.
uniform vec4 joined,parentJoined,grandJoined,corners,parentCorners,grandCorners;
uniform vec2 parentCorner,grandCorner;
uniform float parentMorph,grandMorph;
uniform vec3 tileUp;
// Broad colour of this photograph and of the one it borrows, see harmony.js.
uniform vec2 toneEnabled;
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
 tone=vec3(1.);
 parentTone=vec3(1.);
 if(toneEnabled.x>0.)tone=toneAt(gains,uv);
 if(toneEnabled.y>0.)parentTone=toneAt(parentGains,uv);
 float settled=coverageAt(uv,morph,joined,corners,EASE);
 float rise=0.;
 if(settled<1.){
   // Only the moving mesh and open borders need the older heights.
   float parent=coverageAt(parentCorner+uv*.25,parentMorph,parentJoined,parentCorners,EASE);
   float grand=coverageAt(grandCorner+uv*.0625,grandMorph,grandJoined,grandCorners,EASE);
   float under=mix(mix(initialHeight.z,initialHeight.y,grand),initialHeight.x,parent);
   rise=(under-metres)*(1.-settled);
 }
 if(showBed)rise-=bedDrop*shelfTile.y*settled;
 vec3 bed=roadBlend>0. ? roadGrade*(roadBlend*settled) : vec3(0.);
 roadExcavation=-bed.x;
 rise+=bed.x;
 world=vec3(position.x,metres+rise,position.z);
 relativePosition=(modelMatrix*vec4(position,1.)).xyz+tileUp*(rise*.001);
 norm=normal+vec3(bed.y,0.,bed.z);
 tile=uv;
 gl_Position=projectionMatrix*viewMatrix*vec4(relativePosition,1.);
}`;
const cellUniforms = `
uniform int childrenMask,grandMask;
uniform vec2 grandOrigin;
`;
// Keep a hair of the parent under each open edge of a child as well.
const cellClip = `
 if(childrenMask!=0){
 vec2 lap=vec2(.02,-.02),cellAt=tile*4.;
 bool hidden=true;
 for(int k=0;k<4;k++){
   ivec2 ij=ivec2(clamp(floor(cellAt+vec2(k<2?lap.x:lap.y,k%2==0?lap.x:lap.y)),vec2(0.),vec2(3.)));
   if((childrenMask&(1<<(ij.x+4*ij.y)))==0)hidden=false;
 }
 if(hidden)discard;
 }
 if(grandMask!=0){
   ivec2 g=ivec2(floor(tile*16.+grandOrigin));
   if(all(greaterThanEqual(g,ivec2(0)))&&all(lessThan(g,ivec2(3)))&&
      (grandMask&(1<<(g.x+3*g.y)))!=0)discard;
 }
`;
export const depthStart =
  shared +
  cellUniforms +
  `
void main(){${cellClip}`;
export const fragment =
  shared +
  `
${seasonalGround}
uniform float heightKm,cloudAmount,fade,hasParent,photoSize,parentSize,baseHeight;
// West, east, north, south: how far the photograph next door has faded in.
uniform vec4 edges,parentEdges,photoCorners,parentPhotoCorners;
uniform sampler2D weather;
uniform float localWet;
uniform vec3 sun,moon,vertical,localSun,offsetUV,inlandUV;
uniform vec2 puffSize,viewport;
${cellUniforms}
uniform bool surveyGrid;
uniform sampler2D gulf,puffImage,ortho,parentPhoto,globe,regionPhoto;
uniform vec4 regionCover,regionEdges,regionCorners;
uniform vec3 regionGains[4];
uniform vec4 atlasUV;
` +
  valleyHaze +
  rangeGLSL +
  resolveGLSL +
  layers17 +
  cloudLightGLSL +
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
vec4 toned(vec4 t,vec3 tone){
 vec3 c=t.rgb/max(t.a,.004);
 float white=smoothstep(.66,.9,min(c.r,min(c.g,c.b)));
 return vec4(c*mix(tone,vec3(1.),white),t.a);
}
float insetScale(float size){return size==256.?1.:(size-2.)/size;}
vec2 insetUV(vec2 q,float size){return size==256.?q:(q*(size-2.)+1.)/size;}
uniform sampler2D continent,pyr;
uniform vec4 ready;
${surveyGLSL('continent')}
${regionalGLSL}
${detailGLSL}
uniform vec4 roadUV,wayFade;
uniform mat4 wayEdges,wayCorners;
float mappedFade(vec2 uv){
 vec2 cell=min(floor(uv*2.),vec2(1.));
 int i=int(cell.x+cell.y*2.);
 vec2 q=uv*2.-cell;
 return coverageAt(q,wayFade[i],wayEdges[i],wayCorners[i],.32);
}
vec2 corridorUV(vec2 uv){return (uv*${waySize}.+${wayBorder}.)/${wayAtlasSize}.;}
#define STREAMED_MARKINGS
${freshLightGLSL}
${corridorGLSL}
${regionGLSL}
#define LIVE_SHELF
${liveShelfGLSL}
${seaGLSL}
// Only the two mesh intervals around the edge need finer sampling.
// Alpha stores the signed DEM distance, including samples between vertices.
float shoreline(vec2 q){
 float reach=${BANK_CELLS.toFixed(1)}/(${GRID.toFixed(1)}*shelfTile.x);
 if(shelfTile.y<=0. || abs(bankMetres)>=reach)return bankMetres;
 float code=textureLod(shoalMap,bedUV(q),0.).a*255.;
 return (code-128.)*reach/127.;
}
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
 // Gradients must be available before neighbouring pixels take
 // different branches at a seam or cut-out in the source image.
 vec2 dx=dFdx(tile),dy=dFdy(tile);
 if(photoSize>0.){
   vec4 t=toned(texture2D(ortho,insetUV(tile,photoSize)),tone);
   c=t.rgb;
   photo=coverageAt(tile,fade,edges,photoCorners,EASE)*t.a;
 }
 if(hasParent>0. && photo<1.){
   vec2 q=offsetUV.xy+tile*offsetUV.z;
   float scale=offsetUV.z*insetScale(parentSize);
   vec4 t=toned(textureGrad(parentPhoto,insetUV(q,parentSize),dx*scale,dy*scale),parentTone);
   float layer=coverageAt(q,hasParent,parentEdges,parentPhotoCorners,EASE)*t.a;
   float all=photo+layer*(1.-photo);
   c=mix(t.rgb,c,photo/max(.0001,all));
   photo=all;
 }
 // Sample the already resident backdrop only in uncovered fragments.
 if(regionCover.w>0. && photo<.9999){
   vec2 q=regionCover.xy+tile*.0625;
   vec2 f=offsetUV.xy+tile*.25;
   vec3 tint=mix(mix(regionGains[0],regionGains[1],f.x),mix(regionGains[2],regionGains[3],f.x),f.y);
   float scale=.0625*insetScale(regionCover.z);
   vec4 t=toned(textureGrad(regionPhoto,insetUV(q,regionCover.z),dx*scale,dy*scale),tint);
   float layer=coverageAt(q,regionCover.w,regionEdges,regionCorners,EASE)*t.a*(1.-photo);
   c=mix(c,t.rgb,layer/max(.0001,photo+layer));
   photo+=layer;
 }
 // One derivative calculation for image detail and network paint.
 // Use eye-relative metres before adding the world origin for the lake.
 vec2 groundMetres=1000.*vec2(dot(relativePosition,fogAxis),dot(relativePosition,fogSouth));
 float pixel=groundFootprint(groundMetres);
 vec3 raw=c;
 float detailMix=detailWeight(pixel);
 if(photo>0.&&detailStrength>0.&&detailMix>0.){
   // The photograph against a blurred copy of itself, as in InvestorsJourney: what stands out
   // is a road, a track or a roof, and the detail leaves it alone.
   vec3 blurred=photoSize>0.?textureLod(ortho,insetUV(tile,photoSize),3.5).rgb*tone
     :textureLod(parentPhoto,insetUV(offsetUV.xy+tile*offsetUV.z,parentSize),3.5).rgb*parentTone;
   float standsOut=smoothstep(.012,.05,dot(raw-blurred,vec3(.27,.6,.13)));
   c=groundDetail(c,groundMetres,pixel,1.-standsOut,detailMix,n);
 }
 c=clamp((c-vec3(.053,.065,.09))*1.19+vec3(.029,.039,.017),.037,.98);
 if(datedWeather && world.y>.1){
   float dry=1.-smoothstep(.015,.085,raw.b-raw.r);
   c=mix(c,seasonalPaint(c,vec3(seasonalSurface.x,1.,1.),smoothstep(.35,.8,n.y)),dry);
 }
 float ink=0.;
 bool low=world.y<3.;
 float bank=low?shoreline(tile):bankMetres;
 bool insideFresh=false;
 if(roadUV.z>0. && d<4.){
   vec2 routeUV=roadUV.z==1.?tile:roadUV.xy+tile*roadUV.z;
   // The Rivers switch affects paint only. A hidden pond cannot become
   // salt water, even during the first fade of the network atlas.
   if(low)insideFresh=textureLod(corridors,corridorUV(routeUV),0.).g < 10./15.;
   if(world.y>0.1 || insideFresh){
     vec2 local=fogEye+groundMetres;
     float grazing=1.-clamp(-dot(relativePosition,vertical)/max(d,.0001),0.,1.);
     c=sqrt(max(vec3(0.),paintWays(c*c,local,routeUV,pixel,(1.-smoothstep(1.7,4.,d)),
                    grazing*grazing*grazing,localWet,ink)));
   }
 }
 if(riverUV.w>0. && (shelfTile.y>0. ? bank<0. : world.y>0.1))c=sqrt(max(vec3(0.),paintRegion(c*c,tile,pixel)));
 float shade=1.;
 if(projected&&castShadows&&cloudAmount>0.){
 float weight;
 float opening=lightAt(relativePosition,world.y*.001,weight);
 shade=mix(1.,.19+.81*opening,weight);
 }
 vec3 air=airPoint(world,relativePosition);
 float cosine=max(0.,dot(localSun,n));
 vec3 rgb=valleySurface(c*(1.-.19*localWet),mu,cosine,shade,rainAt(air.x),n.y);
 vec3 dir=relativePosition/max(.0001,d);
 if(fresh.x>0.){
   vec3 glint;
   rgb=freshLight(rgb,vertical,dir,mu,1.85*shade*toSun(0.,mu),glint)+glint;
 }
 float ocean=0.;
 vec3 chart=vec3(0.);
 // The map also tells the open sea, where a photograph may hold clouds or nothing.
 vec2 globeUV=atlasUV.xy+tile*atlasUV.zw;
 if(photo<1.)rgb=mix(globeSurface(globeUV,d,mu,cosine,shade,ocean,chart),rgb,max(photo,ink));
 else if(low)ocean=chartOcean(globeUV);
 if(!insideFresh && fresh.x<=0. && seaLook.w>.5&&(low||ocean>.01)){
   // Sea level, flat, and blue rather than bright: beaches, surf and quays stay photographs.
   float level=(1.-smoothstep(.4,${SEA_BLEND_TOP},world.y))*smoothstep(.97,.995,n.y);
   float blue=smoothstep(.05,.17,(raw.b-raw.r)/max(.06,raw.b))*(1.-smoothstep(.5,.72,dot(raw,vec3(.3,.5,.2))));
   float wet=level*max(blue,ocean>.93?smoothstep(.93,1.,offshore(globeUV)):0.);
   wet=mix(ocean,wet,photo);
   float resolved=1.-smoothstep(.95,2.5,d);
   // Ownership changes atomically with the uploaded surface. Fade the
   // optical detail only. A blue inland photograph is never a second sea.
   if(shelfTile.y>0.){
     wet=smoothstep(-.55,.55,bank)*(1.-smoothstep(.75,${SEA_BLEND_TOP},world.y));
   }else if(inlandUV.z>0. && wet>.004 && low){
     // The same regional texel protects an inland pond through every
     // photo fade and mesh handoff, until a detailed bank takes over.
     vec2 q=inlandUV.xy+tile*inlandUV.z;
     wet*=1.-textureLod(shoalMap,bedUV(q),0.).r;
   }
   float shore=resolved*(1.-smoothstep(165.,278.,abs(bank)));
   vec3 wash=vec3(0.);
   if(showBed && shelfTile.y>0. && world.y<0. && bank>0.){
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
     float beach=shore*(1.-smoothstep(.52,1.65,world.y))*smoothstep(.89,.99,n.y);
     if(abs(bank)<13. && !showBed && shelfTile.y>0.){
       wash=bankWash(p,bank,routeTime,4.6,pixel);
       if(bank<=0.){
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
 if(!cloudsAfter&&puffSize.x>0.&&cloudAmount>0.&&(fly17||heightKm>.62||world.y>620.)){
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
     cloud=cloudTint(cloud,puff.r/max(.001,puff.g));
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
