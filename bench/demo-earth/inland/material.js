import {colourGLSL, cardVertex, cardFragment} from '../forest/shaders.js';
import {seasonalGround} from '../weather/ground.js';
import {freshwaterGLSL, freshLightGLSL} from '../networks/freshwater.js';
import {fogTapGLSL} from '../weather/height-fog.js';
import {AIR, airGLSL} from '../weather/sun-columns.js';
import {localWeight} from '../weather/flyby-field.js';
import {layers17} from '../weather/flyby-compose.js';
import {cloudLightGLSL} from '../weather/cloud-light.js';
import {districtGLSL} from '../horizon/lights.js';
import {rangeGLSL, resolveGLSL} from '../weather/range.js';
import {valleyHaze} from './mist.js';
import {projectedLight} from '../weather/transmission.js';
import {profileGLSL} from '../weather/profile.js';
import {gradeShader} from '../../../src/camera/grade-shader.js';

// Model matrix maps Lambert-93 metres to the same eye-relative km as the active engine.
const common = `
${seasonalGround}
uniform vec3 localSun,localEye;
uniform vec2 viewport;
uniform float time,weatherMode,quality;
uniform sampler2D topo;
#ifdef HORIZON
uniform vec2 pageOffset;
uniform vec4 edgeBlend;
uniform float pageFade;
uniform bool surveyGrid;
varying float refinement;
#endif
#ifdef LAND
uniform sampler2D continent;
uniform vec4 packShape;
varying vec2 regionUV;
#endif
varying vec3 world,relativePosition,paint,slope;
varying vec2 tile;
varying float kind;
#ifdef WORLD_PAINT
uniform bool trueColours;
varying float shutter;
#endif
#ifdef CANOPY_CARD
varying vec3 canopyUp;
uniform float winterPreview;
uniform sampler2D canopyFits;
#endif
`;
export const vertexShader =
  common +
  `
${colourGLSL}
#ifdef LAND
attribute vec2 cell;
uniform vec3 vertical,packUp,packEast,packSouth;
uniform vec4 packRect;
uniform vec2 packHeight;
uniform float heightKm;
#endif
#ifdef HOUSES
attribute vec3 ink;
#ifdef WORLD_PAINT
attribute vec4 pigment;
#endif
attribute float typeId;
#endif
#ifdef TREES
attribute vec4 tree;
attribute vec2 form;
#endif
void main(){
 vec3 p=position;
 tile=uv;paint=vec3(.4);slope=vec3(0.,1.,0.);kind=0.;
 #ifdef WIRES
 paint=vec3(.29);
 #endif
 #ifdef LAND
 vec2 grid=p.xz+cell;
 #ifdef HORIZON
 tile=grid/256.;
 #else
 tile=grid/1024.;
 #endif
 vec4 height=texelFetch(topo,ivec2(grid),0);
 #ifdef HORIZON
 p=vec3(pageOffset.x+tile.x*500.,dot(height.rg,vec2(65280.,255.))/32.+position.y,pageOffset.y+tile.y*500.);
 vec4 distEdge=vec4(tile.x,1.-tile.x,tile.y,1.-tile.y)*500.;
 vec4 weights=mix(edgeBlend,vec4(1.),smoothstep(vec4(0.),vec4(98.),distEdge));
 refinement=min(pageFade,min(min(weights.x,weights.y),min(weights.z,weights.w)))*(1.-smoothstep(755.,1240.,length(p.xz-localEye.xz)));
 #else
 p=vec3((tile.x-.5)*2000.,dot(height.rg,vec2(65280.,255.))/32.+position.y,(tile.y-.5)*2000.);
 #endif
 vec3 normalUp=normalize(vertical*(6371.+heightKm)+(modelMatrix*vec4(p,1.)).xyz);
 vec2 region=(vec2(dot(normalUp-packUp,packEast),dot(normalUp-packUp,packSouth))-packRect.xy)/packRect.z;
 regionUV=(region*packShape.z+vec2(0.,390.))/packShape.xy;
 #ifdef HORIZON
 float band=1.-refinement;
 #else
 float band=smoothstep(905.,1000.,max(abs(p.x),abs(p.z)));
 #endif
 if(band>0.){
 vec4 parent=textureLod(continent,regionUV+vec2(packShape.z/packShape.x,0.),0.);
 float base=dot(parent.ba,vec2(65280.,255.))*packHeight.x+packHeight.y;
 p.y=mix(p.y,base+position.y,band);
 slope.xz=(parent.rg*255.-128.)/127.;
 slope.y=sqrt(max(.0001,1.-dot(slope.xz,slope.xz)));
 }
 #endif
 #ifdef HOUSES
 p/=32.;
 #ifdef HORIZON
 p.xz+=pageOffset;
 // Ease distant buildings into the regional surface as their owner arrives.
 p.y-=28.*(1.-pageFade) * smoothstep(350.,650.,length(p.xz-localEye.xz));
 #endif
 paint=ink/255.;
 #ifdef WORLD_PAINT
 if(trueColours)paint=pigment.rgb;
 shutter=pigment.a;
 #endif
 kind=typeId;tile=uv/32.;
 #endif
 #ifdef TREES
 #ifdef CANOPY_CARD
 ${cardVertex}
 #else
 float high=tree.w;
 float pine=step(form.y,0.);
 float r=form.x;
 float trunk=step(p.y,-1.5);
 float t=p.y+trunk*3.;
 float f=sin(tree.x*.7+tree.z);
 // Preserve the conifer silhouette. The broadleaf tint follows the local
 // vegetation ratio and keeps the existing roots, trunk and wind geometry.
 float lobes=(.97+.16*sin(6.7*p.x+f)*cos(p.z*4.8))*mix(1.,.75-.55*t,pine);
 vec3 leaf=vec3(p.x*r*lobes,high*(.65+t*.38),p.z*r*lobes);
 vec3 wood=vec3(p.x*.22*r*.24,high*(.34+t*.38),p.z*.22*r*.24);
 p=tree.xyz+mix(leaf,wood,trunk);
 p.x+=sin(time*1.35+tree.x*.07+tree.z*.05)*(.05+.1*step(3.,weatherMode))*max(t+.28,0.)*(1.-trunk);
 slope=normal;
 vec3 greens=mix(vec3(.29,.418,.164),vec3(.133,.284,.19),pine);
 if(datedWeather){
   float warm=smoothstep(.05,.4,seasonalSurface.y-seasonalSurface.z);
   greens=mix(greens,vec3(.415,.31,.16),warm*(1.-pine));
   greens=seasonalPaint(greens,seasonalSurface,smoothstep(-.1,.85,normal.y)*.65);
 }
 paint=mix((greens+f*vec3(.043,.027,.008))*abs(form.y)*(.9+.16*t),vec3(.30,.225,.158),trunk);
 #endif
 #endif
 #ifdef HORIZON
 #ifndef LAND
 refinement=1.;
 #endif
 #endif
 world=p;
 #ifdef HORIZON
 p.y-=dot(p.xz,p.xz)/12742000.;
 #endif
 relativePosition=(modelMatrix*vec4(p,1.)).xyz;
 gl_Position=projectionMatrix*viewMatrix*vec4(relativePosition,1.);
}`;
const fragment =
  common +
  `
uniform vec3 sun,vertical;
uniform vec2 puffSize;
uniform float heightKm,cloudAmount,landDetail;
uniform sampler2D gulf,puffImage,ortho,groundMask,bayPhoto;
${districtGLSL}
uniform bool useWater,showWays;
uniform highp sampler2DArray weatherCube;
${fogTapGLSL}
${valleyHaze}
${rangeGLSL}
${resolveGLSL}
${layers17}
${cloudLightGLSL}
uniform bool shaftsOn;
${airGLSL}
${profileGLSL}
${projectedLight}
${freshLightGLSL}
${freshwaterGLSL}
float noise2(vec2 a){return fract(sin(dot(a,vec2(41.3,287.3)))*1452.24);}
float contour(float x,float edge){return smoothstep(edge-.025,edge+.025,x);}
vec3 localColor(){
 vec3 v=normalize(localEye-world);
 float dist=length(relativePosition);
 vec3 n=slope,c=paint;
 float shadow=1.;
 #ifdef LAND
 #ifdef HORIZON
 vec2 maskUV=(tile*256.+12.)/280.;
 vec3 image=texture2D(ortho,(tile*512.+2.)/516.).rgb;
 #else
 vec2 maskUV=tile;
 vec3 image=texture2D(ortho,tile).rgb;
 #endif
 vec4 masks=texture2D(groundMask,maskUV);
 c=clamp((image-vec3(.053,.065,.09))*1.19+vec3(.029,.039,.017),.037,.98);
 #ifdef HORIZON
 float shoulder=1.-refinement;
 vec2 grad=(texture2D(topo,(tile*256.+.5)/257.).ba*255.-128.)/92.;
 #else
 float shoulder=smoothstep(745.,983.,max(abs(world.x),abs(world.z)));

 vec2 grad=(texture2D(topo,(tile*1024.+.5)/1025.).ba*255.-128.)/92.;
 #endif
 if(shoulder>0.)c=mix(c,texture2D(continent,regionUV).rgb*.92,shoulder);
 n=normalize(mix(vec3(grad.x*landDetail,1.,grad.y*landDetail),slope,shoulder));
 if(datedWeather){
   float support=smoothstep(.35,.8,n.y)*(1.-smoothstep(.15,.55,masks.r));
   c=seasonalPaint(c,seasonalSurface,support);
 }
 // Roads remain photoreal at distance. Only reinforce verified open road pixels.
 float line=showWays?masks.g*(1.-masks.b)*mix(.65,.26,smoothstep(.3,1.9,dist))*(1.-shoulder):0.;
 if(line>.001){
   vec3 tint=vec3(.315,.319,.325)+.12*c;
   c=mix(c,sqrt(roadPaint(c*c,tint*tint,0.)),line);
 }
 if(localSun.y>.06){
 // Project the measured canopy and reconstructed eaves towards the current Sun.
 #ifdef HORIZON
 vec2 dir=localSun.xz/546.875;
 #else
 vec2 dir=localSun.xz/2000.;
 #endif
 float hit=0.;
 for(int i=1;i<=5;i++){
 float lengthM=float(i*i)*.93;
 float block=texture2D(groundMask,maskUV+dir*lengthM).a*63.75-localSun.y*lengthM;
 hit=max(hit,smoothstep(.35,2.+lengthM*.19,block));
 }
 shadow=1.-.78*hit;
 }
 shadow=mix(shadow,1.,shoulder);
 float micro=sin(world.x*3.1)*cos(world.z*2.35)+sin(world.z*5.+world.x*4.);
 c*=1.+micro*.027*(1.-smoothstep(.06,.27,dist));
 if(useWater&&masks.r>.4){
 float wet=smoothstep(.4,.8,masks.r)*(1.-shoulder);
 float metre=1.953125;
 #ifdef HORIZON
 float maskSpan=546.875;
 #else
 float maskSpan=2000.;
 #endif
 vec2 side=vec2(metre*3.1/maskSpan,0.);
 float fill=.25*(texture2D(groundMask,maskUV+side).r+texture2D(groundMask,maskUV-side).r+
                 texture2D(groundMask,maskUV+side.yx).r+texture2D(groundMask,maskUV-side.yx).r);
 float into=(masks.r-.5)*metre+fill*fill*4.8;
 // Older surveys supply fractional masks instead of line widths. Use
 // the existing four bank samples as a local width estimate.
 if(fill<=.82){
   // Old surveys have a single water mask. Preserve broader banks
   // and suppress narrow feeders at every distance.
   float strength=.78*smoothstep(.48,.79,fill);
   c=mix(c,sqrt(streamPaint(c*c,into)),wet*strength);
   fresh.x=wet*strength;
 }else{
 // The survey has no direction field. Keep a gentle surface motion
 // on wide water without reconstructing a current or foam.
 float phase=dot(world.xz,vec2(.13,.08));
 float f=1.-clamp(dot(v,n),0.,1.);
 vec3 water=riverPaint(c*c,world.xz,into,vec2(cos(phase),sin(phase)),time,dist*1.35,f*f*f);
 c=mix(c,sqrt(water),wet);
 fresh.x=wet;
 }
 }
 #endif
 #ifdef HOUSES
 float window=0.;
 vec3 crossN=cross(dFdx(world),dFdy(world));
 n=crossN*inversesqrt(max(1.e-14,dot(crossN,crossN)));
 if(dot(n,v)<0.)n=-n;
 if(kind==1.||kind==3.){
 vec2 st=tile/(kind==1.?vec2(3.38,3.04):vec2(5.,4.));
 vec2 w=abs(fract(st)-.5);
 float detail=1.-smoothstep(.15,.83,dist);
 window=(1.-contour(w.x,kind==1.?.164:.31))*(1.-contour(w.y,.216))*detail;
 c*=.96+.04*noise2(floor(st));
 c*=mix(.72,1.,smoothstep(1.75,3.8,tile.y));
 c*=1.-.12*(1.-contour(w.x,.21))*(1.-contour(w.y,.25))*detail;
 c*=1.-.09*step(.465,w.y)*detail;
 c=mix(c,vec3(.17,.232,.264)+.09*noise2(floor(st)),window);
 c+=vec3(.24)*window*(1.-contour(w.x,.018));
 #ifdef WORLD_PAINT
 if(trueColours && detail>0.){
   float grain=noise2(floor(tile*3.))-.5;
   vec3 timber=mix(vec3(.17,.33,.32),vec3(.44,.235,.17),smoothstep(.2,.41,shutter));
   float slats=1.-.2*smoothstep(.35,.8,fract(tile.y*9.));
   float leaf=contour(w.x,.198)*(1.-contour(w.x,.332))*(1.-contour(w.y,.232));
   float trim=contour(w.x,.16)*(1.-contour(w.x,.191))*(1.-contour(w.y,.24));
   c*=1.+grain*.082*detail;
   c=mix(c,timber*slats,leaf*detail);
   c=mix(c,vec3(.89,.82,.72),trim*detail);
 }
 #endif
 }else if(kind==2.){
 vec2 p=world.xz;
 float tiles=.036*sin(19.*p.x)*sin(20.*p.y)+.043*sin(23.*world.y);
 c*=1.+tiles*(1.-smoothstep(.09,.32,dist));
 #ifdef WORLD_PAINT
 if(trueColours)c*=1.+(.16*noise2(floor(p*vec2(2.4,3.8)))-.08)*(1.-smoothstep(.075,.35,dist));
 #endif
 }
 #endif
 #ifdef TREES
 #ifdef CANOPY_CARD
 ${cardFragment}
 #else
 n=normalize(slope);
 c*=.93+.18*noise2(floor(world.xz*1.6)+floor(world.y*1.7));
 c*=.95+.08*sin(world.z*2.+world.x)*cos(world.y*3.);
 #endif
 #endif
 float daylight=smoothstep(-.05,.24,localSun.y);
 float cosine=max(0.,dot(n,localSun));
 float shade=shadow;
 if(projected&&castShadows&&cloudAmount>0.){
 float weight;
 float opening=lightAt(relativePosition,world.y*.001,weight);
 shade*=mix(1.,.19+.81*opening,weight);
 }
 vec3 warm=mix(vec3(1.,.63,.32),vec3(1.,.94,.83),smoothstep(.05,.69,localSun.y));
 vec3 air=airPoint(world,relativePosition);
 float rain=rainAt(air.x);
 vec3 rgb=valleySurface(c,localSun.y,cosine,shade,rain,n.y);
 #ifdef LAND
 if(fresh.x>0.){
   vec3 glint;
   rgb=freshLight(rgb,vertical,relativePosition/dist,localSun.y,1.85*shade*warm*daylight,glint)+glint;
 }
 #endif
 #if defined(HORIZON) && defined(LAND)
 rgb+=districtLights(world.xz,dist,localSun.y);
 #endif
 #ifdef HOUSES
 if(kind==1.)rgb+=vec3(.72,.37,.11)*step(.76,noise2(floor(tile/3.)))*window*(1.-smoothstep(-.072,.075,localSun.y))*(1.-smoothstep(.48,1.16,dist));
 #endif
 if(rain>0.){
 vec2 drops=vec2(gl_FragCoord.x+.14*gl_FragCoord.y,gl_FragCoord.y*.067+time*57.);
 float streak=step(.987,noise2(floor(drops)))*(1.-abs(fract(drops.y)*2.-1.));
 rgb+=rain*(.094*streak+.17*shade*pow(max(dot(reflect(-localSun,n),v),0.),24.));
 }

 rgb=valleyAir(rgb,air,dist,dot(vertical,sun));
 if(!cloudsAfter&&puffSize.x>0.&&(fly17||heightKm>.62||world.y>620.)&&cloudAmount>0.){
 vec2 uv=gl_FragCoord.xy/puffSize;
 vec4 local17=vec4(0.,0.,0.,1.),puff;
 if(fly17)layers17(uv,surfaceCode(dist,heightKm),puff,local17);
 else puff=clipWeather?resolveWeather(puffImage,uv,dist,heightKm):texture2D(puffImage,uv);
 float light=puff.r/max(.001,puff.g);
 vec3 clouds=vec3(.012,.017,.024)+daylight*(vec3(.04,.081,.14)+warm*light*1.36);
 if(clipWeather)clouds=cloudTint(clouds,light);
 float front=clipWeather?1.:valleyMode>0.&&heightKm<lowBand.y?inFront(puff,dist):puff.a;
 if(puff.g*front>.001)rgb=mix(rgb,cloudAir(clouds,relativePosition/dist,dist,dot(vertical,sun)),puff.g*front);
 float air17=shaftsOn?sunAir(relativePosition/dist,min(dist,${AIR.reachKm}))*mix(1.,.5,puff.g*front):0.;
 rgb=litAir(rgb,relativePosition/dist,dot(vertical,sun),air17,puff.b,warm);
 if(fly17){
   rgb=compose17(rgb,local17,1.);
   rgb=litAir(rgb,relativePosition/dist,dot(vertical,sun),air17*.3*(1.-local17.a)*${localWeight},puff.b,warm);
 }
 }
 #if defined(HORIZON) && defined(LAND)
 if(surveyGrid){
 vec2 edge=min(tile,1.-tile)/max(fwidth(tile),vec2(.000001));
 rgb=mix(rgb,vec3(.07,.87,.82),.74*(1.-smoothstep(.2,1.35,min(edge.x,edge.y))));
 }
 #endif
 return rgb;
}
`;
export const fragmentShader =
  '\n#ifdef WIRES\nuniform float wireOpacity;\n#define WIRE_OPACITY wireOpacity\n#else\n#define WIRE_OPACITY 1.\n#endif\n' +
  fragment +
  gradeShader('localColor()', '')
    .replace('varying vec2 vUv;', '')
    .replace('vUv-.5', 'gl_FragCoord.xy/viewport-.5')
    .replace('gl_FragColor=vec4(c,1.0);', 'gl_FragColor=vec4(c,WIRE_OPACITY);');
