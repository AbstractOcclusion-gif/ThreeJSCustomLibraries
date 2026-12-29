import {loadWalls, wallSkinGLSL} from './wall-skins.js';
import {streetGLSL} from './frontage-plan.js';
import * as T from 'three';

export const STYLE_BYTES = 16;

// Building types by age, with their finish code. Half width of an opening as a
// share of its bay, half height as a share of its storey, then switches:
// louvred shutters, moulded surround, share of blind bays, iron balconies.
export const TYPES = {
  fisher: {finish: 8, width: 0.13, height: 0.2, louvres: 1, surround: 0.25, blind: 0.2, balconies: 1},
  townhouse: {finish: 9, width: 0.15, height: 0.31, louvres: 1, surround: 1, blind: 0, balconies: 1},
  villa: {finish: 10, width: 0.24, height: 0.27, louvres: 0, surround: 0.15, blind: 0.12},
  block: {finish: 11, width: 0.33, height: 0.31, louvres: 0, surround: 0, blind: 0},
  residence: {finish: 12, width: 0.3, height: 0.36, louvres: 0, surround: 0.2, blind: 0.08, balconies: 1},
  shed: {finish: 13, width: 0, height: 0, louvres: 0, surround: 0, blind: 1},
};
export const typeOf = (finish) => Object.values(TYPES).find((t) => t.finish === finish);
const first = TYPES.fisher.finish;
const perType = (name) => Object.values(TYPES).map((t) => t[name].toFixed(3)).join(',');

// A repeating field of eight runs of canal tiles. R is relief and tile-to-tile
// wear, G is mottled lime plaster. Filtering the two together keeps the fine
// ridges from shimmering as the camera moves away from a roof.
function weathering() {
  const size = 256;
  const pixels = new Uint8Array(size * size * 2);
  let seed = 193;
  const noise = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296 - 0.5;
  const clay = Array.from({length: 64}, noise);
  for (let j = 0; j < size; j++) {
    const v = j / 32;
    const edge = v % 1;
    for (let i = 0; i < size; i++) {
      const u = i / 32;
      const index = 2 * (j * size + i);
      const rib = Math.cos(2 * Math.PI * u);
      const lip = edge < 0.08 ? -73 : edge < 0.13 ? 28 : -10 * edge;
      const grain = 17 * noise();
      pixels[index] = T.MathUtils.clamp(
        159 + 37 * rib + lip + 45 * clay[Math.floor(u) * 8 + Math.floor(v)] + grain,
        0,
        255,
      );
      const x = (u * Math.PI) / 4,
        y = (v * Math.PI) / 4;
      pixels[index + 1] =
        128 +
        16 * Math.sin(x + 2 * Math.sin(y)) +
        15 * Math.cos(3 * y - 2 * x) +
        9 * Math.sin(7 * x + 5 * y + Math.cos(4 * x)) +
        7 * Math.cos(17 * x - 4 * y) +
        46 * noise();
    }
  }
  const map = new T.DataTexture(pixels, size, size, T.RGFormat);
  map.wrapS = map.wrapT = T.RepeatWrapping;
  map.generateMipmaps = true;
  map.minFilter = T.LinearMipmapLinearFilter;
  map.magFilter = T.LinearFilter;
  map.needsUpdate = true;
  return map;
}

export async function loadColours(records, photo) {
  const [response, harbour, walls] = await Promise.all([
    fetch(records),
    new T.TextureLoader().loadAsync(photo),
    loadWalls(),
  ]);
  if (!response.ok) throw Error('Missing Collioure colours');
  harbour.flipY = false;
  const data = new Uint8Array(await response.arrayBuffer());
  const surface = weathering();
  const enabled = {value: true};
  return {
    data,
    enabled,
    uniforms: {trueColours: enabled, wearMap: {value: surface}, harbourPhoto: {value: harbour}, wallSkins: {value: walls}},
    dispose() {
      surface.dispose();
      harbour.dispose();
      walls.dispose();
    },
  };
}

// A source index survives both the below-sea-level filter and camera culling.
// There is still just one draw for all regular houses.
export function bindStyles(geometry, data, count) {
  if (data.length !== count * STYLE_BYTES) throw Error('Mismatched Collioure colour records');
  const indices = new Uint32Array(count);
  const active = new T.InstancedInterleavedBuffer(new Uint8Array(data.length), STYLE_BYTES).setUsage(
    T.DynamicDrawUsage,
  );
  for (const [k, name] of ['roofPaint', 'wallPaint', 'woodPaint', 'enclosure'].entries()) {
    geometry.setAttribute(name, new T.InterleavedBufferAttribute(active, 4, k * 4, true));
  }
  return {
    indices,
    copy(source, dest) {
      const i = indices[source] * STYLE_BYTES;
      for (let j = 0; j < STYLE_BYTES; j++) active.array[dest * STYLE_BYTES + j] = data[i + j];
    },
    upload(count) {
      active.clearUpdateRanges();
      active.addUpdateRange(0, count * STYLE_BYTES);
      active.needsUpdate = true;
    },
  };
}

export const paintVaryings = `
varying vec4 coating,joinery,baysAndHeight;
varying vec2 metric;
varying vec3 streetPlan;
varying vec2 evidence;
varying float wallSkin;
`;

export const paintVertex = `
 streetPlan=vec3(0.);
 evidence=vec2(0.);
 wallSkin=0.;
 // Coatings enter the lighting model as linear reflectance. The fourth
 // component is an integer material or architectural finish code.
 vec4 paint=roof>.5?roofPaint:wallPaint;
 coating=vec4(paint.rgb*paint.rgb,255.*(roof>.5?roofPaint.w:woodPaint.w));
 joinery=vec4(woodPaint.rgb*woodPaint.rgb, dot(enclosure,1.-step(vec4(.5),abs(vec4(0.,1.,2.,3.)-k))));
 float storeys=max(1.,wallPaint.w*255.);
 float bays=max(1.,floor(2.*span/(2.85+.9*seed)+.35));
 float depth=mix(shape.y,setback,abs(n.x));
 float down=shape.w>0.?position.y*length(vec2(depth,shape.w)):local.z;
 metric=vec2(u,roof>.5?down:-local.y);
 baysAndHeight=vec4((u/span*.5+.5)*bays,-local.y*storeys/shape.z,shape.z,shape.w);
`;

export const paintFragment = `
uniform bool trueColours;
uniform sampler2D wearMap;
${paintVaryings}
${wallSkinGLSL}
float band(float x,float edge,float aa){return 1.-smoothstep(edge-aa,edge+aa,x);}
const float typeWidth[6]=float[6](${perType('width')});
const float typeHeight[6]=float[6](${perType('height')});
const float typeLouvres[6]=float[6](${perType('louvres')});
const float typeSurround[6]=float[6](${perType('surround')});
const float typeBlind[6]=float[6](${perType('blind')});
${streetGLSL}
void villagePaint(vec2 detail, vec3 facade,out vec3 base,out vec3 glow){
 float seed=detail.x;
 float fine=1.-smoothstep(80.,290.,detail.y);
 glow=vec3(0.);
 float kind=coating.w;
 if(facade.z>.5){
   // Roof grain follows the eave rather than the compass.
   vec2 weather=texture2D(wearMap,metric/vec2(1.84,2.88)+seed).rg;
   float micro=texture2D(wearMap,metric*.097+seed).g-.5;
   base=coating.rgb;
   if(baysAndHeight.w<.01){
     // C03 helipads replace the original pitched roof.
     base=vec3(.135,.151,.16);
   }
   if(kind<1.5 && baysAndHeight.w>.01){
     // The air photo contains light reflected from the sky. Recover clay
     // chroma before lighting the surface again in the current weather.
     base*=vec3(.96,.80,.71)*(.29+1.12*weather.r);
     base*=1.+micro*.93;
     float ridge=band(baysAndHeight.w-facade.y,.07,.045)*fine;
     base*=1.+ridge*.32;
     base*=1.-.24*joinery.w*(1.-smoothstep(.0,1.05,facade.y));
   }else{
     float seam=abs(fract(metric.x*(kind>2.5&&kind<3.5?1.7:.35))-.5);
     base*=1.+micro*.6-.19*fine*band(seam,.026,.022);
     if(kind>6.5){
       // Long translucent roof lights between the ribs of large port halls.
       vec2 q=abs(fract(metric/vec2(11.,8.))-.5);
       float strip=band(q.x,.32,.018)*band(q.y,.082,.018);
       base=mix(base,vec3(.11,.17,.21),strip*(.5+.45*fine));
     }
   }
   base*=mix(.67+.33*smoothstep(0.,.21,facade.y),1.,1.-step(.01,baysAndHeight.w));
   return;
 }
 if(metric.y<0.){
   base=coating.rgb*(.78+.16*smoothstep(0.,.4,-metric.y));
   return;
 }
 float floorId=floor(baysAndHeight.y);
 vec3 plaster=dressWall(coating.rgb,metric,baysAndHeight.z,wallSkin,seed,detail.y,fine);
 float bay=floor(baysAndHeight.x);
 vec2 halfPane=abs(fract(baysAndHeight.xy)-.5);
 vec2 aa=clamp(fwidth(baysAndHeight.xy)*.54,vec2(.007),vec2(.23));
 float rand=fract(53.*seed+bay*.713+floorId*.371+bay*floorId*.39);
 if(streetPlan.x>.5){
   vec3 facadePaint,facadeLight;
   if(streetFinish(streetPlan,baysAndHeight.xy,aa,floorId,metric.y,baysAndHeight.z,
                   plaster,joinery.rgb,fine,facadePaint,facadeLight)){
     // Relief stays on the wall, off the doors and shop fronts.
     wallRelief*=1.-smoothstep(.02,.08,distance(facadePaint,plaster));
     base=facadePaint;glow=facadeLight;return;
   }
 }
 bool typed=kind>${first - 0.5};
 bool shed=kind>${TYPES.shed.finish - 0.5};
 int type=typed?int(kind-${first - 0.5}):0;
 float industrial=typed?0.:max(step(2.5,kind)*(1.-step(4.5,kind)),step(6.5,kind));
 if((kind>6.5&&!typed) || shed || abs(kind-4.)<.25){
   // Corrugated halls have clerestory glazing and a loading door.
   // Smaller annexes retain a single shuttered opening.
   float u=metric.x;
   float t=metric.y/baysAndHeight.z;
   float ribs=.94+.055*cos(u*21.)*fine;
   float door=band(abs(fract(u/9.)-.5),.213,.014)*smoothstep(.38,.43,t)*step(t,1.);
   float glass=band(abs(t-.23),.064,.01)*band(halfPane.x,.405,.016);
   base=wallSkin>.5?plaster:coating.rgb*ribs;
   base=mix(base,vec3(.11,.145,.16)*(.96+.09*cos(metric.y*26.)),door);
   if(shed)glass=0.;
   base=mix(base,vec3(.04,.087,.12),glass);
   glow=vec3(.78,.61,.41)*glass;
   return;
 }
 float shop=max(step(1.5,kind)*(1.-step(2.5,kind)),(typed?0.:step(5.5,kind)*(1.-industrial)))*step(baysAndHeight.z-3.1,metric.y);
 float width=mix(kind>4.5?.22:.161,.316,shop);
 float height=mix(.248,.34,shop);
 float leaf=.348,surround=1.,louvres=1.,ledgeEnd=.226,present=1.;
 if(typed){
   width=typeWidth[type];height=typeHeight[type];
   surround=typeSurround[type];louvres=typeLouvres[type];
   leaf=2.*width+.01;ledgeEnd=width+.06;
   // The shutters of architecture-parts.js use the same rule.
   present=step(typeBlind[type],fract(rand*7.3));
 }
 float patina=texture2D(wearMap,metric*vec2(.19,.235)+seed).g-.5;
 base=plaster*(1.+patina*.72*fine);
 // Mineral wash keeps a warm tint in the shade.
 base+=.14*(base-vec3(dot(base,vec3(.24,.62,.14))));
 if(kind>.5 && kind<1.5 && wallSkin<.5){
   vec2 p=metric*vec2(1.8,4.);
   p.x+=.45*floor(p.y);
   vec2 q=abs(fract(p)-.5);
   float stone=fract(dot(floor(p),vec2(.719,.347)));
   base*=1.+fine*(.46*(stone-.5)+.22*smoothstep(.39,.5,max(q.x,q.y)));
 }
 float down=fract(baysAndHeight.y);
 if(kind>${TYPES.townhouse.finish - 0.5}&&kind<${TYPES.townhouse.finish + 0.5}){
   // String course at each floor.
   base+=.13*band(min(down,1.-down),.028,aa.y)*fine;
 }
 float parapet=0.;
 if(kind>${TYPES.block.finish - 0.5}&&kind<${TYPES.block.finish + 0.5}){
   // Balconies run the length of the main fronts, above the ground floor.
   float levels=baysAndHeight.y*baysAndHeight.z/max(.01,metric.y);
   float run=(streetPlan.x>.5?step(2.5,streetPlan.z):1.)*step(floorId+1.5,levels);
   parapet=run*band(abs(down-.79),.17,aa.y);
   base*=1.-.34*run*(1.-step(.62,down));
 }
 float windowY=band(halfPane.y,height,aa.y)*present;
 float opening=band(halfPane.x,width,aa.x)*windowY;
 float trim=band(halfPane.x,width+.037,aa.x)*band(halfPane.y,height+.038,aa.y)*present*surround;
 float opened=step(.16,rand);
 float shutter=louvres*band(halfPane.x,leaf,aa.x)*windowY*(1.-shop)*(1.-industrial)*fine;
 vec3 wood=joinery.rgb*(.82+.14*band(abs(fract(halfPane.x*19.)-.5),.34,.09)*fine);
 float ledge=band(abs(fract(baysAndHeight.y)-.826),.036,aa.y)*band(halfPane.x,ledgeEnd,aa.x)*present;
 base*=1.-.38*ledge*fine;
 base=mix(base,wood,shutter*opened);
 base=mix(base,vec3(.93,.85,.68),trim*.94*fine);
 vec3 glass=vec3(.024,.043,.059)*(.52+rand);
 float bars=max(band(halfPane.x,.012,aa.x),band(halfPane.y,.011,aa.y));
 glass+=vec3(.20,.20,.185)*bars*fine;
 glass*=.65+.35*smoothstep(.22,.42,fract(baysAndHeight.y));
 vec3 pane=mix(wood,glass,max(opened,shop));
 wallRelief*=1.-max(max(opening,shutter),max(trim,parapet));
 // Dust washed off the sill streaks the wall under each opening.
 base*=1.-fine*step(.5,wallSkin)*.3*present*band(halfPane.x,ledgeEnd,aa.x)*smoothstep(.79,.83,down)
   *texture2D(wearMap,vec2(metric.x*.9,metric.y*.02)+seed).g;
 float fade=1.-smoothstep(155.,620.,detail.y);
 base=mix(base,pane,opening*(.32+.68*fade));
 base=mix(base,coating.rgb*1.08,parapet);
 float sill=band(abs(fract(baysAndHeight.y)-.79),.022,aa.y)*band(halfPane.x,ledgeEnd-.008,aa.x)*present;
 base*=1.+.32*sill*fine;
 // Occlusion from the eaves and nearby buildings increases at street level.
 float low=smoothstep(.0,baysAndHeight.z,metric.y);
 base*=mix(.48,1.,smoothstep(.0,.54,metric.y));
 base*=1.-joinery.w*(.14+.41*low)-.25*smoothstep(baysAndHeight.z-1.25,baysAndHeight.z+.1,metric.y);
 glow=vec3(2.6,1.22,.39)*opening*(1.-parapet)*step(.52,rand);
}
`;
