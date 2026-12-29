import * as T from 'three';
import {configureTexture} from '../../src/core/data-texture.js';
import {loadPacked} from './coast.js';

// Slices of walls.gz in order, and the metres one repeat covers. Both match
// scripts/bake-flyby-walls.py.
const SIDE = 512;
const SKINS = {lime: 2.4, render: 1.2, schist: 2, brick: 1.2, concrete: 2.4, block: 2};
const slice = Object.fromEntries(Object.keys(SKINS).map((name, i) => [name, i]));
// Usual colour of the bare walls, sRGB.
const BARE = {schist: [134, 113, 91], brick: [171, 104, 76], block: [172, 168, 158], concrete: [178, 174, 165]};
const MODES = {plain: 0, worn: 1, bare: 2};
const OLD = 2; // last age class whose render was laid straight on stone
const BARE_SHARE = 0.24; // of the old stone houses, shown without render

// Cerema wall codes: 1 stone, 2 millstone, 3 concrete, 4 brick, 5 block.
const structure = ({wall, age}) =>
  wall === 1 || wall === 2 ? 'schist' : wall === 4 ? 'brick' : wall === 3 || wall === 5 ? 'block' : age && age <= OLD ? 'schist' : 'block';

// What a wall is finished with, what it is built of, and how much of that shows.
export function skinFor(record, type, seed) {
  const under = structure(record);
  const old = record.age > 0 && record.age <= OLD;
  if (type === 'shed') return record.wall ? {top: under, under, mode: 'bare'} : null;
  if (old && under === 'schist' && type === 'fisher' && seed < BARE_SHARE) return {top: 'schist', under, mode: 'bare'};
  if (type === 'block') return {top: 'concrete', under, mode: 'plain'};
  return old ? {top: 'lime', under, mode: 'worn'} : {top: 'render', under, mode: 'plain'};
}
export const bareColour = (skin) => (skin?.mode === 'bare' ? BARE[skin.top] : null);
// One small integer per building. 0 keeps the flat paint.
export const packSkin = (skin) => (skin ? 1 + slice[skin.top] + 8 * slice[skin.under] + 64 * MODES[skin.mode] : 0);

export function decodeWalls(buffer) {
  const count = Object.keys(SKINS).length;
  if (buffer.byteLength !== SIDE * SIDE * 4 * count) throw Error('Invalid wall skins');
  const map = new T.DataArrayTexture(new Uint8Array(buffer), SIDE, SIDE, count);
  configureTexture(map, {wrap: T.RepeatWrapping, filter: 'mipmap', anisotropy: 4});
  map.needsUpdate = true;
  return map;
}
export const loadWalls = async () => decodeWalls(await loadPacked(new URL('./assets/walls.gz', import.meta.url)));

const linear = (c) => `vec3(${(c ?? [0, 0, 0]).map((v) => ((v / 255) ** 2).toFixed(4)).join(',')})`;
const names = Object.keys(SKINS);
// dressWall paints a wall of the given base colour and leaves its relief in
// wallBump: X along the wall, Y up. metric is metres along and below the eaves.
export const wallSkinGLSL = `
uniform highp sampler2DArray wallSkins;
const float skinMetres[${names.length}]=float[${names.length}](${names.map((n) => SKINS[n].toFixed(2)).join(',')});
const vec3 bareWall[${names.length}]=vec3[${names.length}](${names.map((n) => linear(BARE[n])).join(',')});
const vec3 mortar=vec3(.42,.37,.29);
vec2 wallRelief=vec2(0.);
vec4 skinTexel(int layer,vec2 p,vec2 dx,vec2 dy){
 float m=skinMetres[layer];
 return textureGrad(wallSkins,vec3(p/m,float(layer)),dx/m,dy/m);
}
vec3 dressWall(vec3 base,vec2 metric,float height,float code,float seed,float range,float fine){
 vec2 p=vec2(metric.x+seed*37.,-metric.y);
 vec2 dx=dFdx(p),dy=dFdy(p);
 int skin=int(code+.5)-1;
 if(skin<0||fine<=0.)return base;
 int top=skin%8,under=(skin/8)%8,mode=skin/64;
 float up=height-metric.y;
 // Rain runs down from the eaves and splashes back from the street.
 float blotch=texture2D(wearMap,metric*vec2(.043,.058)+seed).g-.5;
 float streak=texture2D(wearMap,vec2(metric.x*.31,metric.y*.011)+seed).g;
 vec3 wall=base;
 vec4 t=skinTexel(top,p,dx,dy);
 if(mode==1){
   // Old lime falls off in patches, most of all above the damp foot.
   float fallen=smoothstep(.17,.23,blotch+.12*exp(-max(up,0.)*.85));
   // Many old fronts stand on a plinth of bare stone, uneven along the top.
   float plinth=step(.45,seed)*(.7+.55*fract(seed*7.))*(1.+1.6*blotch);
   float stone=1.-smoothstep(plinth-.04,plinth,up);
   if(stone>0.){under=${slice.schist};fallen=max(fallen,stone);}
   if(fallen>0.){
     vec4 b=skinTexel(under,p,dx,dy);
     wall=mix(wall,mix(mortar,bareWall[under],b.a),fallen);
     t=mix(t,b,fallen);
   }
 }else if(mode==2)wall=mix(mortar,wall,t.a);
 float light=2.*t.b*255./256.;
 wall*=mix(1.,light,fine);
 float grime=.30*exp(-max(up,0.)*1.7)*(.7+blotch)+.26*streak*exp(-metric.y*.9);
 wall*=1.-fine*clamp(grime,0.,.45);
 wallRelief=(t.xy*2.-1.)*(1.-smoothstep(45.,150.,range));
 return wall;
}
`;
