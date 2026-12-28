import {loadInsets, insetGLSL} from './ground-insets.js';
import * as T from 'three';
import {APERIODIC_GLSL} from '../../src/water/ocean/aperiodic.js';
import {NOISE_GLSL} from '../../src/core/lighting.js';
import {triplanarGLSL} from '../../src/core/triplanar.js';

// Close to the ground the aerial photo runs out of pixels. The kit's CC0
// ground textures then add grain: each one is divided by its own average
// colour, so it varies whatever it is applied to without changing its hue.
export const GROUND_LAYER = {grass: 0, dry: 1, gravel: 2, path: 3};
const DETAIL = {
  tile: [3, 4, 2.5, 3], // m covered by one repeat of each layer
  fade: [0.15, 0.9], // m per pixel over which the grain gives way to the photo
  fine: [1.12, 1.48, 1.04, 1.26], // metres per photo for N06
  range: [14, 95], // camera metres
  pixel: [0.026, 0.19], // metres per pixel, including oblique views
  strength: 1, // share of the grain applied right under the camera
  antiTiling: 1, // kit anti-tiling amount, at full strength on open ground
  // A second, wider copy of each layer, turned so its repeat never lines up
  // with the first: tiles per tile, turn in radians, share of its variation.
  wide: {repeat: 0.29, turn: 0.65, share: 0.8},
  meanSide: 16, // px, each map is averaged at this size once it has loaded
  anisotropy: 4,
};
// The offline build embeds assets named by a literal URL, so each map is spelled out.
const MAPS = [
  new URL('../../assets/terrain/sparse_grass/color.jpg', import.meta.url),
  new URL('../../assets/terrain/dry_ground_rocks/color.jpg', import.meta.url),
  new URL('../../assets/terrain/gravelly_sand/color.jpg', import.meta.url),
  new URL('../../assets/terrain/grass_path_2/color.jpg', import.meta.url),
];
const float = (n) => n.toFixed(4);

const declarations = `
// World-space pixel footprint of the fragment, set once at the top of main
// so no texture derivative is taken inside a branch.
vec2 groundDx,groundDy;
float groundRange;`;

// groundNear: how much grain applies at this footprint. groundGrain: one
// layer's variation around 1 at world point p, with 'repeat' tiles per tile.
export const noGroundDetailGLSL = `${declarations}
float groundNear(float footprint){return 0.;}
vec3 groundGrain(int layer,vec2 p,float repeat){return vec3(1.);}
vec3 groundDetail(vec3 albedo,vec2 p,float footprint,float vegetation){return albedo;}`;

const glsl = `${declarations}
${insetGLSL}
uniform sampler2D groundMaps[${MAPS.length}];
uniform vec3 groundMean[${MAPS.length}];
uniform float groundDetailOn;
uniform bool fineGrain,scatterGrain,fadeGrain;
const float fineTile[4]=float[4](${DETAIL.fine.map(float).join(',')});
${APERIODIC_GLSL}
const float groundTile[${MAPS.length}]=float[${MAPS.length}](${DETAIL.tile.map(float).join(',')});
${NOISE_GLSL}
vec4 groundSample(int layer,vec2 uv,vec2 dx,vec2 dy){
 ${MAPS.map((_, i) => `if(layer==${i})return textureGrad(groundMaps[${i}],uv,dx,dy);`).join('\n ')}
 return vec4(1.);
}
${triplanarGLSL({prefix: 'ground', sample: 'groundSample', antiTiling: float(DETAIL.antiTiling)})}
float groundNear(float footprint){
 if(fadeGrain)return groundDetailOn*(1.-smoothstep(${DETAIL.range.map(float)},groundRange))
    *(1.-smoothstep(${DETAIL.pixel.map(float)},footprint));
 return groundDetailOn*(1.-smoothstep(${float(DETAIL.fade[0])},${float(DETAIL.fade[1])},footprint));
}
vec3 groundGrain(int layer,vec2 p,float repeat){
 float scale=repeat/(fineGrain?fineTile[layer]:groundTile[layer]);
 if(scatterGrain){
  // Independent offsets on a triangular grid. Blend centred differences,
  // so equal weights preserve contrast without multiplying dark patches.
  vec2 uv=p*scale,dx=groundDx*scale,dy=groundDy*scale;
  OceanAperiodicTriangle tri=oceanAperiodicTriangleAt(uv,2.52);
  vec3 w=oceanAperiodicVarianceWeights(tri.weights);
  vec3 avg=groundMean[layer];
  vec3 a=groundSample(layer,oceanAperiodicSampleUv(uv,tri.vertex0),dx,dy).rgb;
  vec3 b=groundSample(layer,oceanAperiodicSampleUv(uv,tri.vertex1),dx,dy).rgb;
  vec3 c=groundSample(layer,oceanAperiodicSampleUv(uv,tri.vertex2),dx,dy).rgb;
  vec3 diff=((a-avg)*w.x+(b-avg)*w.y+(c-avg)*w.z)/avg;
  return clamp(1.+.82*diff,.32,2.05);
 }
 vec3 fine=groundTexture(layer,p*scale,groundDx*scale,groundDy*scale).rgb/groundMean[layer];
 mat2 turned=mat2(${float(Math.cos(DETAIL.wide.turn))},${float(Math.sin(DETAIL.wide.turn))},${float(-Math.sin(DETAIL.wide.turn))},${float(Math.cos(DETAIL.wide.turn))})*(scale*${float(DETAIL.wide.repeat)});
 vec3 wide=groundTexture(layer,turned*p,turned*groundDx,turned*groundDy).rgb/groundMean[layer];
 return fine*mix(vec3(1.),wide,${float(DETAIL.wide.share)});
}
// vegetation: 0 on bare or built ground, 1 where the photo is green.
vec3 groundDetail(vec3 albedo,vec2 p,float footprint,float vegetation){
 float near=groundNear(footprint);
 if(near<=0.)return albedo;
 vec3 grain=mix(groundGrain(${GROUND_LAYER.dry},p,1.),groundGrain(${GROUND_LAYER.grass},p,1.),vegetation);
 return albedo*mix(vec3(1.),grain,near*${float(DETAIL.strength)});
}`;

function mean(image) {
  const side = DETAIL.meanSide;
  const canvas = Object.assign(document.createElement('canvas'), {width: side, height: side});
  const context = canvas.getContext('2d');
  context.drawImage(image, 0, 0, side, side);
  const pixels = context.getImageData(0, 0, side, side).data;
  const sum = new T.Vector3(),
    colour = new T.Color();
  for (let i = 0; i < pixels.length; i += 4) {
    colour.setRGB(pixels[i] / 255, pixels[i + 1] / 255, pixels[i + 2] / 255, T.SRGBColorSpace);
    sum.x += colour.r;
    sum.y += colour.g;
    sum.z += colour.b;
  }
  return sum.divideScalar(pixels.length / 4);
}

export async function loadGroundDetail() {
  const loader = new T.TextureLoader();
  const [insets, maps] = await Promise.all([
    loadInsets(loader),
    Promise.all(MAPS.map((url) => loader.loadAsync(url.href ?? url))),
  ]);
  for (const map of maps) {
    map.wrapS = map.wrapT = T.RepeatWrapping;
    map.colorSpace = T.SRGBColorSpace;
    map.anisotropy = DETAIL.anisotropy;
  }
  const on = {value: 1};
  return {
    glsl,
    insets,
    uniforms: {
      ...insets.uniforms,
      groundMaps: {value: maps},
      groundMean: {value: maps.map((map) => mean(map.image))},
      groundDetailOn: on,
      fineGrain: {value: true},
      scatterGrain: {value: true},
      fadeGrain: {value: true},
    },
    set enabled(value) {
      on.value = value ? 1 : 0;
    },
    dispose() {
      for (const map of maps) map.dispose();
      insets.dispose();
    },
  };
}
