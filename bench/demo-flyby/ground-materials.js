import * as T from 'three';
import {configureTexture, createDataTexture} from '../../src/core/data-texture.js';
import {loadPacked} from './coast.js';

// North-first field from bake-flyby-materials.py. Each texel expresses a
// mix of soil with grass, rock or beach gravel, plus a confidence channel.
const FIELD = 1000,
  SURFACE = 512,
  COUNT = 4;
const array = (pixels, size, options) => {
  const t = new T.DataArrayTexture(pixels, size, size, COUNT);
  configureTexture(t, {wrap: T.RepeatWrapping, filter: 'mipmap', ...options});
  t.needsUpdate = true;
  return t;
};

export function decodeMaterials(weights, surfaces) {
  if (weights.byteLength !== FIELD * FIELD * 4 || surfaces.byteLength !== SURFACE * SURFACE * COUNT * 4)
    throw Error('Invalid Collioure ground materials');
  return {
    groundWeights: createDataTexture(new Uint8Array(weights), FIELD, FIELD, {filter: 'linear'}),
    groundSurfaces: array(new Uint8Array(surfaces), SURFACE, {anisotropy: 2}),
  };
}
export async function loadMaterials() {
  const [weights, surfaces] = await Promise.all([
    loadPacked(new URL('./assets/materials.gz', import.meta.url)),
    loadPacked(new URL('./assets/ground-surface.gz', import.meta.url)),
  ]);
  return decodeMaterials(weights, surfaces);
}

// The offline flight bundles only its four colour maps. Read each image
// once, flipping rows as WebGL array uploads cannot use UNPACK_FLIP_Y.
export function colourArray(images, anisotropy) {
  const size = images[0].width;
  if (images.length !== COUNT || images.some((i) => i.width !== size || i.height !== size))
    throw Error('Mismatched ground maps');
  const canvas = Object.assign(document.createElement('canvas'), {width: size, height: size});
  const ctx = canvas.getContext('2d', {willReadFrequently: true});
  const pixels = new Uint8Array(size * size * 4 * COUNT);
  ctx.setTransform(1, 0, 0, -1, 0, size);
  images.forEach((image, i) => {
    ctx.drawImage(image, 0, 0);
    pixels.set(ctx.getImageData(0, 0, size, size).data, i * size * size * 4);
  });
  canvas.width = 0;
  return array(pixels, size, {anisotropy, colorSpace: T.SRGBColorSpace});
}

export const materialsGLSL = `
uniform sampler2D groundWeights;
uniform highp sampler2DArray groundMaps,groundSurfaces;
uniform bool materialMap,heightBlend,surfaceLight;
vec4 surfaceSample(int layer,vec2 uv,vec2 dx,vec2 dy){
 return textureGrad(groundSurfaces,vec3(uv,float(layer)),dx,dy);
}
// The shared soil base makes ID changes continuous. Fade the secondary
// material into soil at ties. Never interpolate numeric layer indices.
void chooseGround(vec2 p,inout int base,inout int other,inout float share,out float confidence){
 confidence=0.;
 if(!materialMap)return;
 vec2 uv=detailUV(p);
 // Transition through bare soil at the survey rim so the secondary
 // material can change back to the generic grass layer at zero weight.
 base=3;
 float edge=max(abs(uv.x-.5),abs(uv.y-.5));
 if(edge>=.48){
   share*=smoothstep(.48,.50,edge);
   return;
 }
 float rim=1.-smoothstep(.43,.48,edge);
 vec4 field=textureLod(groundWeights,uv,0.);
 float peak=max(field.x,max(field.y,field.z));
 float runner=max(min(field.x,field.y),min(max(field.x,field.y),field.z));
 other=peak==field.x?0:(peak==field.y?1:2);
 share=rim*peak*smoothstep(0.,.16,peak-runner);
 confidence=field.w*rim;
}
`;
