import * as T from 'three';
import pack from './assets/insets.json' with {type: 'json'};

// Small orthophoto insets and a rolling, world-aligned contact mask.
// No mesh decals or shadow-camera pass. Keep footprint derivatives out of branches.
const SIZE = 256,
  STEP = 0.625;
export const insetGLSL = `
uniform sampler2D closePhoto,rootMask;
uniform bool insetsOn,rootShade,terracePhotos,districtPhotos,districtShade;
uniform bool patchFeather,patchTone,photoScale;
float streetLight=1.;
uniform vec2 maskCentre;
// A rounded footprint avoids the straight sides and corner creases of
// the old max-axis distance. Keep the centre crisp, even in a low pass.
float patchWeight(vec2 q,float inner,float outer){
 vec2 sq=q*q;
 float r=sqrt(sqrt(dot(sq,sq)));
 return 1.-smoothstep(inner,outer,r);
}
vec3 photoTint(vec3 image){
 float luma=dot(image,vec3(.2126,.7152,.0722));
 vec3 tint=mix(vec3(luma),image,.62)*vec3(1.,.925,.94);
 return mix(tint,vec3(.38,.347,.30),.22);
}
vec3 localPhoto(vec3 base,vec2 p){
 if(groundRange>520.)return base;
 vec3 result=base;
 // Reduce the visible core as the aircraft pulls away. The UVs stay
 // tied to the 320 m survey square, including the contact shade.
 float pullback=photoScale?smoothstep(45.,280.,groundRange):0.;
 float inner=(patchFeather?.145:.35)-.09*pullback;
 float outer=.49-.055*pullback;
 float distanceFade=1.-smoothstep(220.,520.,groundRange);
 ${pack.centres
   .concat(pack.districts)
   .map(([x, z], i) => {
     const district = i >= 6;
     const enabled = i < 4 ? 'insetsOn' : district ? 'districtPhotos||districtShade' : 'terracePhotos';
     const layout = district ? '4.,7.' : '2.,3.5';
     const offset = district ? [i - 6, 6] : [i % 2, Math.floor(i / 2)];
     return `if(${enabled}){
  vec2 q=(p-vec2(${x}.,${z}.))/${pack.span}.;
  float edge=max(abs(q.x),abs(q.y));
  if(edge<.49){
   float spatial=patchFeather?patchWeight(q,inner,outer):1.-smoothstep(inner,outer,edge);
   float fade=spatial*distanceFade;
   vec2 layoutSize=vec2(${layout});
   vec2 origin=vec2(${offset[0]}.,${offset[1]}.);
   vec2 atlas=(q+.5+origin)/layoutSize;
   vec2 scale=layoutSize*${pack.span}.;
   vec4 samplePhoto=textureGrad(closePhoto,atlas,groundDx/scale,groundDy/scale);
   ${district ? 'if(districtShade)streetLight*=mix(1.,samplePhoto.a,fade);if(districtPhotos){' : ''}
   vec3 tint=photoTint(samplePhoto.rgb);
   if(patchTone){
     // The 10 m mip gives the local cast. Pull only that broad component
     // towards the underlying photo, retaining fine paths and vine rows.
     // Clamp to half a coarse texel inside this tile to isolate neighbours.
     vec2 local=clamp(q+.5,vec2(.015625),vec2(.984375));
     vec3 mean=photoTint(textureLod(closePhoto,(origin+local)/layoutSize,${district ? '4.' : '5.'}).rgb);
     float share=.22+.68*(1.-fade);
     tint=clamp(tint+share*clamp(base-mean,vec3(-.32),vec3(.32)),0.,1.);
   }
   result=mix(result,tint,.86*fade);
   ${district ? '}' : ''}
   // A second district can overlap the corner of this one. Do not mask
   // it just because the first square contains the fragment.
   ${district ? 'if(!patchFeather)return result;' : 'return result;'}
  }
 }`;
   })
   .join('\n')}
 return result;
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
      patchFeather: {value: true},
      photoScale: {value: true},
      patchTone: {value: true},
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
