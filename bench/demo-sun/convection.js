// The boiling of the Sun, drawn once a frame into a small picture that repeats (surface.js lays it over the ball at three
// sizes). Hot gas comes up in the middle of a cell and sinks in the dark lanes between cells. Every cell is born small
// between the others, swells, pushes them aside and is swallowed again, each in its own time: nothing ever jumps.
// Red: cells that live one life per unit of `time`. Green: larger ones of the same kind, SLOWER times slower. 0 to 1: heat.
import {Camera, LinearFilter, LinearMipmapLinearFilter, Mesh, PlaneGeometry, RepeatWrapping, ShaderMaterial, WebGLRenderTarget} from 'three';
import {createRenderScope} from '../../src/core/render-state.js';

export const TILE = Object.freeze({size: 512, cells: 32, slow: 24});   // pixels; cells across it, of the red and of the green picture
const SLOWER = 15;                                          // a granule lives 12 minutes, the next larger kind 3 hours
const CELL = {
  aside: .72,                // how far from the middle of its square a cell may be born (share of the square)
  swallowed: .62, swells: .16,   // how much smaller than its distance says it is at birth and death, and how much larger in its prime, in squares
  lane: [.0, .42],           // the lane: from the middle of it to where the cell is as hot as inside, in squares
  hot: [.62, .38],           // heat of the coolest cell, and how much more the hottest has
  dark: .1,                  // heat in the middle of a lane
  dome: .3,                  // a cell cools from its middle outwards by this share
  // No lane is straight: waves bend the whole picture. How many there are across it, and how far they push, in squares.
  bends: [[13, .2], [31, .06], [71, .022]],
};
const f = value => value.toFixed(4);

export function createConvection(renderer) {
  const target = new WebGLRenderTarget(TILE.size, TILE.size, {depthBuffer: false, generateMipmaps: true, minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter, wrapS: RepeatWrapping, wrapT: RepeatWrapping});
  const uniforms = {uTime: {value: 0}}, camera = new Camera(), scope = createRenderScope(renderer);
  const quad = new Mesh(new PlaneGeometry(2, 2), new ShaderMaterial({
    uniforms, depthTest: false, depthWrite: false, toneMapped: false,
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: /* glsl */`
      uniform float uTime;
      varying vec2 vUv;
      vec3 hash(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.xxy + p.yxx) * p.zyx); }
      // The same waves on both sides of the picture, so that it still repeats.
      vec2 bent(vec2 uv, float many, float time) {
        vec2 push = vec2(0.0);
        ${CELL.bends.map(([waves, far], i) => `push += ${f(far)} * vec2(sin(${f(Math.PI * 2)} * (${waves}.0 * uv.y + ${i + 2}.0 * uv.x) + time * ${f(.5 + i * .23)}), sin(${f(Math.PI * 2)} * (${waves}.0 * uv.x - ${i + 3}.0 * uv.y) - time * ${f(.41 + i * .3)} + ${i + 1}.0));`).join(' ')}
        return uv * many + push;
      }
      float cells(vec2 at, float many, float time, float seed) {
        vec2 square = floor(at), in_ = at - square;
        float nearest = 9.0, next = 9.0, heat = 0.0;
        for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
          vec2 step_ = vec2(float(x), float(y)), own = mod(square + step_, many);
          vec3 pace = hash(vec3(own, seed));
          float age = time * (0.75 + 0.5 * pace.x) + pace.y * 7.0, t = fract(age), prime = 1.0 - pow(abs(2.0 * t - 1.0), 3.0);
          vec3 born = hash(vec3(own, seed + 1.0 + mod(floor(age), 512.0)));
          float off = length(step_ + 0.5 + (born.xy - 0.5) * ${f(CELL.aside)} - in_) + mix(${f(CELL.swallowed)}, ${f(-CELL.swells)}, prime);
          if (off < nearest) { next = nearest; nearest = off; heat = ${f(CELL.hot[0])} + ${f(CELL.hot[1])} * born.z; }
          else next = min(next, off);
        }
        heat *= 1.0 - ${f(CELL.dome)} * smoothstep(0.0, 0.8, nearest);
        return mix(${f(CELL.dark)}, heat, smoothstep(${CELL.lane.map(f).join(', ')}, next - nearest));
      }
      void main() {
        gl_FragColor = vec4(cells(bent(vUv, ${f(TILE.cells)}, uTime), ${f(TILE.cells)}, uTime, 3.0), cells(bent(vUv, ${f(TILE.slow)}, uTime / ${f(SLOWER)}), ${f(TILE.slow)}, uTime / ${f(SLOWER)}, 600.0), 0.0, 1.0);
      }`,
  }));
  quad.frustumCulled = false;
  return {
    texture: target.texture,
    // time: in lives of a granule.
    draw(time) {
      uniforms.uTime.value = time;
      scope(() => { renderer.setRenderTarget(target); renderer.render(quad, camera); });
    },
    dispose() { target.dispose(); quad.geometry.dispose(); quad.material.dispose(); },
  };
}
