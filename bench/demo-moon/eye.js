import {FloatType, Mesh, NearestFilter, OrthographicCamera, PlaneGeometry, ShaderMaterial, WebGLRenderTarget} from 'three';
import {RowReadback} from '../../src/water/ocean/readback.js';
import {EYE, wantedExposure} from './light.js';

const SKY_DEPTH = 0.999999; // only the sky keeps depth 1
// One pixel that holds the brightness of the ground in the picture, the middle counting most, and the share of ground in view.
// The sun's disc and Earth are sky and never counted. Lamps and glints are capped.
const fragmentShader = `
uniform sampler2D picture;
uniform highp sampler2D depth;
void main(){
  float sum=0.,ground=0.,total=0.;
  for(int j=0;j<${EYE.taps[1]};j++)for(int i=0;i<${EYE.taps[0]};i++){
    vec2 at=(vec2(i,j)+.5)/vec2(${EYE.taps[0]}.,${EYE.taps[1]}.),off=(at-.5)/${EYE.centre.toFixed(3)};
    float weight=exp(-dot(off,off)),seen=step(texture2D(depth,at).r,${SKY_DEPTH});
    sum+=weight*seen*min(dot(texture2D(picture,at).rgb,vec3(.2126,.7152,.0722)),${EYE.ceiling.toFixed(2)});
    ground+=weight*seen;
    total+=weight;
  }
  gl_FragColor=vec4(ground>0.?sum/ground:0.,ground/total,0.,1.);
}`;

// The eye of the page. It measures the picture and opens or closes for what it sees: fast for bright light, slowly for the dark.
// The measure is read back without waiting (the library's RowReadback), so it is two or three frames old.
// Returns null where a tablet cannot draw into a float pixel: the page then keeps its estimate from the height of the sun.
export function createEye(renderer) {
  if (!renderer.extensions.has('EXT_color_buffer_float')) return null;
  const target = new WebGLRenderTarget(1, 1, {type: FloatType, depthBuffer: false, minFilter: NearestFilter, magFilter: NearestFilter}),
    uniforms = {picture: {value: null}, depth: {value: null}},
    material = new ShaderMaterial({uniforms, fragmentShader, vertexShader: 'void main(){gl_Position=vec4(position.xy,0.,1.);}', depthTest: false, depthWrite: false, toneMapped: false}),
    quad = new Mesh(new PlaneGeometry(2, 2), material),
    camera = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  quad.frustumCulled = false;
  let readback = new RowReadback(renderer, 1),
    level = null, // brightness of the ground on the light scale, once measured
    exposure = null;
  return {
    // At the start of a frame. guess: brightness of the ground while nothing is measured. limits: of the light mode.
    // floor: the ground is taken no darker than this, see view.js.
    open(dt, guess, limits, floor = 0) {
      const used = readback.collect();
      if (used !== null && readback.buffer[1] > EYE.ground) level = readback.buffer[0] / used;
      const wanted = wantedExposure(Math.max(level ?? guess, floor), limits);
      if (exposure === null) exposure = wanted;
      else exposure *= Math.exp(Math.log(wanted / exposure) * Math.min(1, dt / (wanted < exposure ? EYE.toBright : EYE.toDark)));
      return exposure;
    },
    // After the picture is drawn. picture: {color, depth}. used: the exposure it was drawn with.
    measure(picture, used) {
      uniforms.picture.value = picture.color;
      uniforms.depth.value = picture.depth;
      renderer.setRenderTarget(target);
      renderer.render(quad, camera);
      readback.issue(target, used);
    },
    // After a lost context the pixel buffers are gone.
    reset() {
      readback = new RowReadback(renderer, 1);
      level = exposure = null;
    },
    dispose() {
      readback.dispose();
      target.dispose();
      quad.geometry.dispose();
      material.dispose();
    },
  };
}
