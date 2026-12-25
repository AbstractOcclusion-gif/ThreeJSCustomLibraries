// The heat over the Sun bends what is seen through it: one pass over the picture of the Sun, before the UFO and the post
// effects. Chosen for the look: the gas there is far too thin to bend light, and no camera has seen such a shimmer.
import {MathUtils, Mesh, OrthographicCamera, PlaneGeometry, RGBFormat, ShaderMaterial, UnsignedInt101111Type, WebGLRenderTarget} from 'three';

// from, full: km above the Sun from which it shows, and at which it is whole. bends: of the picture's height, at most.
// Two sizes of waves, large and fine: grain: repeats of the noise down the picture; rises: repeats a second, upwards, as
// hot air does; share: of the bending.
export const HEAT = {from: 60000, full: 8000, bends: .02, grain: [.7, 2.6], rises: [.05, .16], share: [.65, .35]};
// How much of it there is at this many km above the Sun: 0 to 1.
export const shimmerAt = km => 1 - MathUtils.smoothstep(km, HEAT.full, HEAT.from);
const f = value => value.toFixed(4);

// noise: the page's noise volume (surface.js).
export function createHeat(renderer, noise) {
  const camera = new OrthographicCamera(-1, 1, 1, -1, 0, 1), target = new WebGLRenderTarget(1, 1, {type: UnsignedInt101111Type, format: RGBFormat});
  const material = new ShaderMaterial({
    toneMapped: false, depthTest: false, depthWrite: false,
    uniforms: {tPicture: {value: null}, tNoise: {value: noise}, uBends: {value: 0}, uSeconds: {value: 0}, uAspect: {value: 1}},
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: `
      precision highp sampler3D;
      uniform sampler2D tPicture;
      uniform sampler3D tNoise;
      uniform float uBends, uSeconds, uAspect;
      varying vec2 vUv;
      // Two readings of the noise, far apart in it: one for each way across the picture.
      vec2 wave(vec3 p) { return vec2(texture(tNoise, p).r, texture(tNoise, p + vec3(0.37, 0.11, 0.53)).r) - 0.5; }
      void main() {
        vec3 at = vec3(vUv.x * uAspect, vUv.y, 0.0);
        vec2 push = ${HEAT.grain.map((grain, i) => `${f(HEAT.share[i])} * wave(at * ${f(grain)} + uSeconds * vec3(0.0, ${f(-HEAT.rises[i])}, ${f(HEAT.rises[i] * .5)}))`).join(' + ')};
        gl_FragColor = texture2D(tPicture, clamp(vUv + push * uBends * vec2(1.0 / uAspect, 1.0), 0.0, 1.0));
      }`,
  });
  const quad = new Mesh(new PlaneGeometry(2, 2), material);
  quad.frustumCulled = false;
  return {
    // picture: the texture to bend. strength: 0 to 1 and more. seconds: of the page. Returns its own target, left as the
    // one drawn into, so that what comes next is drawn over the bent picture.
    draw(picture, strength, seconds, width, height) {
      target.setSize(width, height);
      Object.assign(material.uniforms.tPicture, {value: picture});
      material.uniforms.uBends.value = HEAT.bends * strength;
      material.uniforms.uSeconds.value = seconds;
      material.uniforms.uAspect.value = width / height;
      renderer.setRenderTarget(target);
      renderer.render(quad, camera);
      return target;
    },
    dispose() {
      target.dispose();
      material.dispose();
      quad.geometry.dispose();
    },
  };
}
