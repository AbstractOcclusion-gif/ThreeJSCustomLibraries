import * as T from 'three';
import pack from './assets/insets.json' with {type: 'json'};

// Small orthophoto insets and a rolling, world-aligned contact mask.
// No mesh decals or shadow-camera pass. Keep footprint derivatives out of branches.
const SIZE = 256,
  STEP = 0.625;
export const insetGLSL = `
uniform sampler2D closePhoto,rootMask;
uniform bool insetsOn,rootShade,terracePhotos,districtPhotos,districtShade;
float streetLight=1.;
uniform vec2 maskCentre;
vec3 localPhoto(vec3 base,vec2 p){
 if(groundRange>520.)return base;
 ${pack.centres
   .concat(pack.districts)
   .map(
     ([x, z], i) => `if(${i < 4 ? 'insetsOn' : i < 6 ? 'terracePhotos' : 'districtPhotos||districtShade'}){
  vec2 q=(p-vec2(${x}.,${z}.))/${pack.span}.;
  float edge=max(abs(q.x),abs(q.y));
  if(edge<.49){
   vec2 layoutSize=vec2(${i < 6 ? 2 : 4}.,${i < 6 ? '3.5' : '7.'});
   vec2 atlas=(q+.5+vec2(${i < 6 ? i % 2 : i - 6}.,${i < 6 ? Math.floor(i / 2) : 6}.))/layoutSize;
   vec2 scale=layoutSize*${pack.span}.;
   vec4 samplePhoto=textureGrad(closePhoto,atlas,groundDx/scale,groundDy/scale);
   vec3 image=samplePhoto.rgb;
   float fade=(1.-smoothstep(.35,.49,edge))*(1.-smoothstep(220.,520.,groundRange));
   ${i >= 6 ? 'if(districtShade)streetLight=mix(1.,samplePhoto.a,fade);if(!districtPhotos)return base;' : ''}
   // Suppress baked shadows and tame the bright green cast under Flyby lighting.
   float luma=dot(image,vec3(.2126,.7152,.0722));
   vec3 tint=mix(vec3(luma),image,.62)*vec3(1.,.925,.94);
   return mix(base,mix(tint,vec3(.38,.347,.30),.22),.86*fade);
  }
 }`,
   )
   .join('')}
 return base;
}
float rootOcclusion(vec2 p){
 if(!rootShade||groundRange>78.)return streetLight;
 vec2 uv=(p-maskCentre)/${(SIZE * STEP).toFixed(1)}+.5;
 return streetLight*(1.-.56*textureLod(rootMask,uv,0.).r);
}`;

export async function loadInsets(loader) {
  const photo = await loader.loadAsync(new URL('./assets/insets.webp', import.meta.url).href);
  photo.flipY = false;
  photo.anisotropy = 2;
  const pixels = new Uint8Array(SIZE * SIZE),
    mask = new T.DataTexture(pixels, SIZE, SIZE, T.RedFormat);
  mask.magFilter = mask.minFilter = T.LinearFilter;
  mask.needsUpdate = true;
  const centre = new T.Vector2();
  return {
    uniforms: {
      closePhoto: {value: photo},
      rootMask: {value: mask},
      maskCentre: {value: centre},
      rootShade: {value: true},
      insetsOn: {value: true},
      terracePhotos: {value: true},
      districtPhotos: {value: true},
      districtShade: {value: true},
    },
    clear(p) {
      this.eyeY = p.y;
      centre.set(Math.round(p.x / STEP) * STEP, Math.round(p.z / STEP) * STEP);
      pixels.fill(0);
      mask.needsUpdate = true;
    },
    stamp(p, h, range) {
      const d = (p.x - centre.x) ** 2 + (p.y - this.eyeY) ** 2 + (p.z - centre.y) ** 2;
      if (d >= range * range) return;
      const weight = 1 - T.MathUtils.smoothstep(Math.sqrt(d), range * 0.59, range);
      const u = (p.x - centre.x) / STEP + SIZE * 0.5 - 0.5,
        v = (p.z - centre.y) / STEP + SIZE * 0.5 - 0.5;
      const radius = Math.min(4, (h * 0.64 + 0.32) / STEP),
        r2 = radius * radius;
      for (let y = Math.max(0, Math.ceil(v - radius)); y <= Math.min(SIZE - 1, v + radius); y++)
        for (let x = Math.max(0, Math.ceil(u - radius)); x <= Math.min(SIZE - 1, u + radius); x++) {
          const a = Math.max(0, 1 - ((x - u) ** 2 + (y - v) ** 2) / r2);
          const k = y * SIZE + x;
          pixels[k] = Math.max(pixels[k], 255 * weight * a * a);
        }
    },
    dispose() {
      photo.dispose();
      mask.dispose();
    },
  };
}
