import {DETAIL_ROWS, MAX_PAGES} from './atlas.js';
import {TILE} from './format.js';
export const surveyGLSL = (sampler) => `
uniform vec3 packUp,packEast,packSouth;
uniform vec4 packOptions;
uniform vec4 packRect;
uniform vec2 packHeight;
uniform vec4 packSlots[${MAX_PAGES / 4}];
uniform vec4 packShape;
const float packBase=${DETAIL_ROWS * TILE}.;
uniform float packMix,packHere;
vec4 packTap(vec2 xy){return textureLod(${sampler},xy/packShape.xy,0.);}
vec2 packCoords(vec3 n){
 return (vec2(dot(n-packUp,packEast),dot(n-packUp,packSouth))-packRect.xy)/packRect.z;
}
float packWeight(vec2 q){
 vec2 edge=min(q,1.-q);
 vec2 p=q*packRect.z+packRect.xy;
 float keep=mix(1.,smoothstep(4000.,4360.,max(abs(p.x),abs(p.y-1000.))),packHere);
 return packMix*smoothstep(0.,.4/packShape.w,min(edge.x,edge.y))*keep;
}
float packY(vec4 v){return dot(v.ba,vec2(256.,1.))*(255.*packHeight.x)+packHeight.y;}
vec3 unpackSlope(vec4 v){
 vec2 a=(v.rg*255.-128.)/127.;
 return normalize(vec3(a.x,sqrt(max(.0001,1.-dot(a,a))),a.y));
}
vec3 packNormal(vec2 q,vec3 geometric,float footprint,float w){
 if(w<=0.||packOptions.x<.5)return geometric;
 float side=packShape.z; vec2 p=q*side+vec2(side,packBase);
 float dry=1.-smoothstep(.06,.126,packTap(p-vec2(side,0.)).a);
 float cell=packRect.w;
 float detail=dry*w*(1.-smoothstep(.6,1.8,footprint/cell));
 if(detail<.001)return geometric;
 vec3 fine;
 if(packOptions.y>.5){
   vec2 d=vec2(1.,0.);
   float x=packY(packTap(p-d))-packY(packTap(p+d));
   float z=packY(packTap(p-d.yx))-packY(packTap(p+d.yx));
   fine=normalize(vec3(x,2.*packRect.z/side,z));
 }else fine=unpackSlope(packTap(p));
 vec3 coarse=unpackSlope(packTap(q*(.5*side)+(side>256.?vec2(520.,0.):vec2(260.,260.))));
 fine=normalize(mix(fine,coarse,smoothstep(.22,.85,footprint/cell)));
 return normalize(mix(geometric,fine,detail));
}
float packPage(ivec2 cell) {
 int cols=int(packShape.w);
 cell=clamp(cell,ivec2(0),ivec2(cols-1));
 int id=cell.x+cols*cell.y;
 return packSlots[id/4][id%4];
}
float pageAlpha(ivec2 cell){return 2.*fract(packPage(cell));}
vec4 packColour(vec2 q,float footprint){
 float side=packShape.z;
 vec4 c=packTap(q*side+vec2(0.,packBase));
 vec2 tile=clamp(q*packShape.w,vec2(0.),vec2(packShape.w-.00001));
 ivec2 cell=ivec2(tile);
 float page=packPage(cell);
 float visibility=1.-smoothstep(.44,1.,footprint*side/packRect.z);
 if(page>=1.&&visibility>0.){
   float slot=floor(page)-1.;
   vec2 origin=vec2(mod(slot,4.),floor(slot*.25))*130.;
   vec2 uv=fract(tile);
   vec4 texel=packTap(origin+1.+uv*128.);
   vec3 rgb=texel.rgb;
   if(packOptions.w>.5){
     float line=(texel.a*255.-128.)/127.;
     float ink=smoothstep(.02,.58,abs(line))*(1.-smoothstep(.07,.13,c.a));
     vec3 tone=line>0.?vec3(.69,.635,.53):vec3(.17,.145,.12);
     rgb=mix(rgb,tone,.74*ink);
   }
   // Equal-detail neighbours meet at full resolution. Only a missing
   // or still arriving neighbour needs the lower-frequency image.
   vec2 edge=min(uv,1.-uv);
   ivec2 d=ivec2(sign(uv-.5));
   float center=2.*fract(page), ax=center,ay=center,corner=center;
   if(edge.x<.12)ax=min(center,pageAlpha(cell+ivec2(d.x,0)));
   if(edge.y<.12)ay=min(center,pageAlpha(cell+ivec2(0,d.y)));
   corner=min(ax,ay);
   if(max(edge.x,edge.y)<.12)corner=min(corner,pageAlpha(cell+d));
   vec2 f=smoothstep(vec2(0.),vec2(.12),edge);
   float amount=mix(mix(corner,ay,f.x),mix(ax,center,f.x),f.y);
   c.rgb=mix(c.rgb,rgb,visibility*amount);
 }
 // Remove a little aerial haze and retain the original vineyard colours.
 c.rgb=clamp((c.rgb-.29)*1.14+vec3(.26,.26,.23),0.,1.);
 if(packOptions.z>.5 && c.a<.12){
   float h=packY(packTap(q*side+vec2(side,packBase)));
   float line=abs(fract(h/50.+.5)-.5);
   c.rgb=mix(c.rgb,vec3(.99,.78,.39),.66*(1.-smoothstep(.008,.045,line))*(1.-smoothstep(8.,22.,footprint)));
 }
 return c;
}`;

// Flyby integration hook, scoped to the existing terrain clipmap material.
export function bindClip(scene, uniforms) {
  const seen = new Set();
  scene.traverse(({material: m}) => {
    if (!m?.uniforms?.terrainMorph || seen.has(m)) return;
    seen.add(m);
    Object.assign(m.uniforms, uniforms);
    const hook = 'vec3 albedo=color*color;';
    if (!m.fragmentShader.includes(hook)) throw Error('Missing Flyby terrain hook');
    m.fragmentShader =
      'uniform sampler2D packMap;\n' +
      surveyGLSL('packMap') +
      m.fragmentShader
        .replace(
          hook,
          `
   vec2 q=(site.xz-packRect.xy)/max(1.,packRect.z);
   float footprint=max(length(dFdx(site.xz)),length(dFdy(site.xz)));
   float w=packHere>0.?packWeight(q):0.;
   vec3 landNormal=normalize(slope);
   if(w>0.){
     vec4 ink=packColour(q,footprint);
     float dry=1.-smoothstep(.08,.13,ink.a);
     color=mix(color,ink.rgb,w*dry);
     landNormal=packNormal(q,landNormal,footprint,w);
   }
   ${hook}`,
        )
        .replace('illuminate(site,normalize(slope),', 'illuminate(site,landNormal,');
  });
  if (!seen.size) throw Error('Missing terrain rings');
}
