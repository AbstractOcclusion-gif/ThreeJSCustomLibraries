import * as T from 'three';
import {JERLOV} from '../../src/water/jerlov.js';
import {BAY, SOUTH, loadPacked} from './coast.js';

const SIDE = 1024,
  LIMIT = 42,
  CUTAWAY = 410;
const half = BAY / 2;
export const bedBounds = {minX: -half, maxX: half, minZ: SOUTH - half, maxZ: SOUTH + half};
const absorption = JERLOV['Open ocean II'].extinction;

// The two height channels contain the estimated floor and the original N09
// shelf. Apply their difference in metres so local terrain adjustments survive.
export function bedSampler(bytes) {
  if (bytes.length !== SIDE * SIDE * 4) throw Error('Incorrect Collioure seabed grid');
  return (x, z, base) => {
    if (base >= -0.4) return base;
    const px = x / BAY,
      pz = (z - SOUTH) / BAY;
    const radius = Math.max(Math.abs(px), Math.abs(pz));
    if (radius >= 0.499) return base;
    const u = (px + 0.5) * SIDE - 0.5,
      v = (pz + 0.5) * SIDE - 0.5;
    const i = Math.floor(u),
      j = Math.floor(v),
      fx = u - i,
      fy = v - j;
    const a = 4 * (i + j * SIDE),
      b = a + SIDE * 4;
    // Keep the entire cell at the old grade where the quad touches land.
    if (!bytes[a] || !bytes[a + 4] || !bytes[b] || !bytes[b + 4]) return base;
    const n = (bytes[a + 3] - bytes[a]) * (1 - fx) + (bytes[a + 7] - bytes[a + 4]) * fx;
    const s = (bytes[b + 3] - bytes[b]) * (1 - fx) + (bytes[b + 7] - bytes[b + 4]) * fx;
    const change = ((n + (s - n) * fy) * LIMIT) / 255;
    const weight = (1 - T.MathUtils.smoothstep(radius, 0.44, 0.499)) * T.MathUtils.smoothstep(-base, 0.4, 2);
    return Math.min(-0.4, base + weight * change);
  };
}

export async function makeSeabed() {
  const bytes = new Uint8Array(await loadPacked(new URL('./assets/seabed.gz', import.meta.url)));
  const sample = bedSampler(bytes);
  const texture = new T.DataTexture(bytes, SIDE, SIDE);
  texture.minFilter = texture.magFilter = T.LinearFilter;
  texture.needsUpdate = true;
  const uniforms = {
    bottomMap: {value: texture},
    carvedBed: {value: true},
    clearWater: {value: true},
    bentLight: {value: true},
    depthClarity: {value: 1.55},
    exposeBed: {value: false},
  };
  return {
    uniforms,
    attach(world) {
      const base = world.heightAt;
      world.heightAt = (x, z, cell) => {
        const h = base(x, z, cell);
        return uniforms.carvedBed.value && h < -0.4 ? sample(x, z, h) : h;
      };
    },
    dispose() {
      texture.dispose();
    },
  };
}

// A single, opaque ocean pass resolves the light returning from the bottom.
// The far field retains Flyby's original colour and sky reflection.
export const floorGLSL = `
uniform sampler2D bottomMap;
uniform bool clearWater,carvedBed,bentLight,exposeBed;
uniform float depthClarity;
const float cutRadius=${CUTAWAY}.;
float column(vec4 texel){
 return (carvedBed?texel.r:texel.a)*${LIMIT}.;
}
vec3 shallows(vec3 original,vec3 site,vec3 eye,vec3 normal,float pixel,float range,
              float shore,float fresnel,vec3 skyLight,float day,sampler2D pattern,out float bottomDepth){
 bottomDepth=-1.;
 if((!clearWater&&(!carvedBed||shore>66.))||shore>232.||range>1900.)return original;
 vec2 uv=detailUV(site.xz);
 float fade=detailWeight(uv)*(1.-smoothstep(1000.,1900.,range));
 if(fade<.001)return original;
 vec4 floorInfo=textureLod(bottomMap,uv,0.);
 float h=column(floorInfo);
 if(carvedBed)bottomDepth=h;
 if(!clearWater||h<.05||h>33.)return original;
 vec3 ray=bentLight?refract(-eye,normal,1./1.333):vec3(0.,-1.,0.);
 float down=max(.56,-ray.y);
 vec2 p=site.xz;
 if(bentLight){
   vec2 offset=ray.xz*max(.1,h+site.y)/down;
   vec4 hit=textureLod(bottomMap,detailUV(p+offset),0.);
   // Fall back to the vertical ray when it would sample a dry quay.
   float usable=smoothstep(.02,.8,column(hit))*smoothstep(.2,2.4,shore);
   p+=offset*usable;
   floorInfo=mix(floorInfo,hit,usable);
 }
 float waterDepth=max(.12,column(floorInfo)+site.y);
 float fine=(1.-smoothstep(.32,2.7,pixel))*(1.-smoothstep(8.,20.,waterDepth));
 float grain=0.;
 if(fine>.001){
   float lod=max(0.,log2(max(.01,pixel)*18.));
   vec2 warp=floorInfo.gb;
   float small=textureLod(pattern,p*vec2(.064,.091)+warp*.43,lod).r;
   float broad=textureLod(pattern,mat2(.019,.011,-.011,.019)*p+warp*.18,max(0.,lod-1.6)).r;
   grain=(.62*small+.51*broad-.565)*fine;
 }
 float sand=smoothstep(.23,.79,floorInfo.g+.32*grain);
 vec3 ground=mix(vec3(.062,.092,.057),vec3(.595,.467,.305),sand);
 ground*=clamp(.24+1.54*floorInfo.b+.52*grain,.32,1.48);
 // Beer-Lambert attenuation for the incident and returning paths.
 vec3 transmission=exp(-vec3(${absorption.join(',')})*waterDepth*(1.1+1./down)/depthClarity);
 vec3 scatter=mix(vec3(.006,.078,.147),vec3(.008,.177,.205),exp(-waterDepth*.104));
 vec3 subsurface=mix(scatter,ground,transmission)*(.16+.96*day);
 float share=fade*(1.-smoothstep(185.,232.,shore))*(1.-smoothstep(15.,33.,h))*(1.-.86*breakingSea);
 return mix(original,mix(subsurface,skyLight,fresnel),share);
}`;

// Inspection uses the real terrain triangles and needs no texture unit.
export const floorInspection = `
uniform bool exposeBed;
vec3 depthBands(float metres,vec3 slope,float pixel){
 vec3 sand=vec3(.72,.58,.35),teal=vec3(.045,.29,.29),deep=vec3(.033,.084,.173);
 vec3 base=mix(mix(sand,teal,smoothstep(0.,10.,metres)),deep,smoothstep(9.,38.,metres));
 float contour=abs(fract(metres/5.+.5)-.5)*5.;
 float width=clamp(pixel*.12,.06,.36);
 float ink=(1.-smoothstep(.0,width,contour))*smoothstep(.4,2.,metres);
 return base*(.8+.32*dot(normalize(slope),normalize(vec3(.8,.5,.5))))+ink*vec3(.2,.3,.28);
}`;
