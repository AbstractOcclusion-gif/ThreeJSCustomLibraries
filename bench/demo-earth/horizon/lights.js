import {DataTexture, RedFormat, LinearFilter, LinearMipmapLinearFilter} from 'three';
import {loadPacked} from '../../demo-flyby/coast.js';
import {district} from './district.js';

export async function districtMap() {
  const {width, height} = district;
  const pixels = new Uint8Array(await loadPacked(new URL('../maps/thore-lights.gz', import.meta.url)));
  if (pixels.length !== width * height) throw Error('Invalid Thoré lighting mask');
  const map = new DataTexture(pixels, width, height, RedFormat);
  map.magFilter = LinearFilter;
  map.minFilter = LinearMipmapLinearFilter;
  map.generateMipmaps = true;
  map.needsUpdate = true;
  return map;
}

const {width, height, spacing, x0, z0} = district;
// The bay sampler is free in the Thoré valley. Match across the mesh boundary
// using the same fixed coordinates, independent of which pages are resident.
export const districtGLSL = `
vec3 districtLights(vec2 metres,float km,float mu){
 float night=1.-smoothstep(-.072,.075,mu);
 if(night<=0.)return vec3(0.);
 vec2 uv=(metres-vec2(${x0}.,${z0}.))/vec2(${width * spacing}.,${height * spacing}.);
 if(any(lessThan(uv,vec2(0.)))||any(greaterThan(uv,vec2(1.))))return vec3(0.);
 float lod=clamp(log2(max(1.,km*.66)),0.,4.);
 float glow=textureLod(bayPhoto,uv,lod).r;
 float light=glow*(.21+.79*glow);
 return vec3(.83,.49,.21)*light*night*smoothstep(.18,.85,km);
}
`;
