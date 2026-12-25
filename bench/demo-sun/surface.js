// What we see of the Sun: the boiling at three sizes, the net of the large cells, spots and combed gas where the magnets
// are, darker towards the edge, and a thin fringe of glowing gas on the edge itself. In radii; the eye is the origin.
// The ball is worked out for every pixel, so its edge is round from anywhere; the mesh only says which pixels to look at.
import {BackSide, Mesh, ShaderMaterial, SphereGeometry, Vector3, Vector4} from 'three';
import {SUN} from './body.js';
import {TILE} from './convection.js';
import {createCharges, FIELD_GLSL, MOST_CHARGES} from './regions.js';

const KM = 1 / SUN.radius, SHELL = 1.035;      // SHELL: radii of the mesh: the fringe ends inside it
const MEAN = [.56, .48];                       // of the fluid's heat and grain (measured)
const CELLS = {granule: 1250 * KM, middle: 7000 * KM, net: 31000 * KM};   // how wide a cell is
export const NOISE = {size: 32, period: 4, octaves: 3, seed: 29};
// How much each size adds to the heat, and the heat of quiet gas.
const HEAT = {quiet: .52, granule: .46, middle: .42, net: .62, cloud: .46, grain: .12, wisps: .8};   // grain: of what is too fine for the fluid, seen from near; wisps: of the threads in it
// Where the field is this strong: gas is combed along it and glows; the ring of a spot; its heart. light: of the ring and the heart.
const SPOT = {busy: [.012, .13], ring: [.25, .36], heart: [.55, .68], light: [.5, .1], ragged: [.34, .3]};   // ragged: how much clouds and threads push those borders about
const GLOWS = .3, COMBED = .8, THREADS = 1.5;   // extra heat of active gas; how much of its pattern follows the field; contrast of the ring's threads
const THREAD = {step: .045, reach: 4};           // looks along a thread: repeats of the noise from one to the next, less than its finest grain, or beads show; and how many each way
const LINE = {wide: .16, dark: .34};             // the dark thread of cool gas that hangs where the field turns over
// Long dark ribbons of cool gas over the quiet Sun, seen from above: how thin (share of the noise they follow), how dark.
const RIBBON = {thin: .035, dark: .3, where: [.5, .62]};
const LIMB = {dark: .5, power: .6};              // light lost at the very edge
const FRINGE = {high: 3200 * KM, uneven: .9, light: .62};   // the glowing gas on the edge
const TONE = {light: [1.75, .98, .42], power: [1.25, 2.35, 4.3]};   // heat to colour: dark red, orange, yellow, nearly white
const DRIFT_MINUTES = 9000;   // in which the slow clouds go once through their noise, which repeats
const f = value => value.toFixed(6), glsl = values => `vec${values.length}(${values.map(f).join(', ')})`;

// noise: createNoiseVolume(NOISE). The boiling comes from two fluids (convection.js) through update().
export function createSurface(noise) {
  const charges = createCharges();
  const uniforms = {
    tSmall: {value: null}, tLarge: {value: null}, tNoise: {value: noise}, uEye: {value: new Vector3()}, uOver: {value: 0}, uPixel: {value: .001}, uDrift: {value: 0},
    uContrast: {value: 1}, uActivity: {value: 1}, uExposure: {value: 1},
    uCharges: {value: Array.from({length: MOST_CHARGES}, (_, i) => (charges[i] ? new Vector4(...charges[i].at, charges[i].depth) : new Vector4()))},
    uStrengths: {value: Float32Array.from({length: MOST_CHARGES}, (_, i) => charges[i]?.strength ?? 0)}, uChargeCount: {value: charges.length},
  };
  const mesh = new Mesh(new SphereGeometry(SHELL, 96, 64), new ShaderMaterial({
    uniforms, side: BackSide, depthTest: false, depthWrite: false, toneMapped: false,   // its far side: drawn once whether the eye is in the shell or not
    vertexShader: /* glsl */`
      varying vec3 vRay;
      void main() { vec4 at = modelMatrix * vec4(position, 1.0); vRay = at.xyz; gl_Position = projectionMatrix * viewMatrix * at; }`,
    fragmentShader: /* glsl */`
      precision highp sampler3D;
      uniform sampler2D tSmall, tLarge;
      uniform sampler3D tNoise;
      uniform vec3 uEye;
      uniform float uOver, uPixel, uDrift, uContrast, uActivity, uExposure;
      varying vec3 vRay;
      ${FIELD_GLSL}
      float noiseAt(vec3 p) { return texture(tNoise, p).r; }
      // A fluid on the ball: laid on the six sides of a cube, bent so that its cells keep their size. Near the edges of the
      // cube two or three sides melt into each other. wide: of its square, radii.
      vec2 laid(sampler2D map, vec3 d, float wide, float pixel) {
        vec3 size = abs(d), share = max(size - 0.52, 0.0);
        share *= share; share *= share;
        share /= share.x + share.y + share.z;
        float repeats = 1.0 / wide, level = max(log2(pixel * repeats * ${f(TILE.size)}), 0.0);
        vec2 sum = vec2(0.0);
        if (share.x > 0.004) sum += share.x * textureLod(map, atan(d.yz / d.x) * repeats + step(0.0, d.x) * 0.37, level).rg;
        if (share.y > 0.004) sum += share.y * textureLod(map, atan(d.zx / d.y) * repeats + step(0.0, d.y) * 0.61 + 0.13, level).rg;
        if (share.z > 0.004) sum += share.z * textureLod(map, atan(d.xy / d.z) * repeats + step(0.0, d.z) * 0.83 + 0.29, level).rg;
        return sum;
      }
      // The south is a mirror image, for there the Sun turns every flow the other way. patch: 0 or 1: the fluid lies in patches,
      // turned to two sides and of two sizes, with soft borders, so that the eye finds no repeat.
      const mat3 TURNED = mat3(0.36, 0.48, -0.8, -0.8, 0.6, 0.0, 0.48, 0.64, 0.6);
      vec2 boil(sampler2D map, vec3 d, float wide, float pixel, float patch_) {
        float south = smoothstep(-0.05, 0.05, -d.z);
        vec2 sum = vec2(0.0);
        if (south < 1.0) sum += (1.0 - south) * (patch_ <= 0.0 ? laid(map, d, wide, pixel) : patch_ >= 1.0 ? laid(map, TURNED * d, wide * 1.23, pixel) : mix(laid(map, d, wide, pixel), laid(map, TURNED * d, wide * 1.23, pixel), patch_));
        vec3 m = d.yxz;
        if (south > 0.0) sum += south * (patch_ <= 0.0 ? laid(map, m, wide, pixel) : patch_ >= 1.0 ? laid(map, TURNED * m, wide * 1.23, pixel) : mix(laid(map, m, wide, pixel), laid(map, TURNED * m, wide * 1.23, pixel), patch_));
        return sum;
      }
      // Noise drawn out along a way: threads. size: of a grain, radii.
      float threads(vec3 p, vec3 way, float size) {
        vec3 at = p / (size * ${f(NOISE.period)}), step_ = way * ${f(THREAD.step)};
        float sum = 0.0;
        for (int i = -${THREAD.reach}; i <= ${THREAD.reach}; i++) sum += noiseAt(at + float(i) * step_);
        return sum * ${f(1 / (2 * THREAD.reach + 1))};
      }
      vec3 tone(float heat) { return ${glsl(TONE.light)} * pow(vec3(max(heat, 0.0)), ${glsl(TONE.power)}); }
      float heatAt(vec3 p, float pixel, float facing) {
        // Slow clouds of warmer and cooler gas, which also bend the large cells so that no pattern shows.
        vec3 bend = vec3(noiseAt(p * 1.9 + uDrift), noiseAt(p.zxy * 1.9 + 0.31 - uDrift), noiseAt(p.yzx * 1.9 + 0.67)) - 0.5;
        float cloud = noiseAt(p * 0.83 + bend * 0.3) - 0.5, patchy = noiseAt(p * 5.1 + bend);
        vec3 fine = vec3(noiseAt(p * 11.0), noiseAt(p.zxy * 11.0 + 0.4), noiseAt(p.yzx * 11.0 + 0.7)) - 0.5, bent = normalize(p + bend * 0.05 + fine * 0.034);
        float patch_ = smoothstep(0.44, 0.56, noiseAt(p * 3.7 + bend * 0.4 + 0.23)), finer = smoothstep(0.42, 0.58, noiseAt(p * 16.0 + bend + 0.6));
        vec2 small = boil(tSmall, p, ${f(CELLS.granule * TILE.cells)}, pixel, finer) - vec2(${MEAN.map(f).join(', ')}), large = boil(tLarge, bent, ${f(CELLS.middle * TILE.cells)}, pixel, patch_) - vec2(${MEAN.map(f).join(', ')});
        // The grain that drifts in the gas shows as wisps.
        float granule = small.r + ${f(HEAT.wisps)} * small.g, middle = large.r + ${f(HEAT.wisps)} * large.g;
        // The largest cells carry their light in the lanes, where they sweep the field together: a net of bright lace.
        float net = -boil(tLarge, bent.zxy, ${f(CELLS.net * TILE.cells)}, pixel, patch_).r + ${f(MEAN[0])};
        net = (net + 0.06) * (0.2 + 1.6 * patchy);
        vec3 field = fieldAt(p) * uActivity;
        float up = dot(field, p), strong = length(field), busy = smoothstep(${SPOT.busy.map(f).join(', ')}, strong);
        float comb = 0.0, threads_ = 0.0;
        if (busy > 0.0) {
          vec3 way = field - p * up;
          way /= max(length(way), 1e-5);
          comb = threads(p, way, ${f(5200 * KM)}) - 0.5;
          threads_ = threads(p, way, ${f(1500 * KM)}) - 0.5;
        }
        float combed = busy * ${f(COMBED)};
        float heat = ${f(HEAT.quiet)} + ${f(HEAT.cloud)} * cloud + uContrast * (${f(HEAT.granule)} * granule * (1.0 - 0.5 * busy) + (${f(HEAT.middle)} * middle + ${f(HEAT.net)} * net) * (1.0 - combed));
        // Wisps inside the cells, only from near.
        float near_ = 1.0 - smoothstep(${f(60 * KM)}, ${f(220 * KM)}, pixel);
        if (near_ > 0.0) heat += near_ * ${f(HEAT.grain)} * (noiseAt(p / ${f(420 * KM * NOISE.period)} + uDrift * 40.0) - 0.5) * 2.0;
        heat += combed * comb * 1.35 + busy * threads_ * 0.5 + ${f(GLOWS)} * busy * (0.2 + 1.2 * patchy);
        float ridge = noiseAt(p * 0.71 + bend * 0.16 + 0.5) + 0.05 * (patchy - 0.5) - 0.5, where = smoothstep(${RIBBON.where.map(f).join(', ')}, noiseAt(p * 1.7 + 0.77));
        heat -= ${f(RIBBON.dark)} * where * exp(-ridge * ridge / ${f(RIBBON.thin ** 2)}) * (1.0 - busy);
        // Cool gas hangs in a dark thread where the field neither rises nor falls.
        float over = up / max(strong, 1e-5) + 0.35 * (patchy - 0.5);
        heat -= ${f(LINE.dark)} * smoothstep(0.35, 1.0, busy) * exp(-over * over / ${f(LINE.wide ** 2)}) * smoothstep(0.35, 0.6, noiseAt(p * 3.3 + 0.2));
        // A spot: a ring of threads that point to its heart, and the heart.
        float spot = abs(up) * (1.0 + ${f(SPOT.ragged[0])} * (noiseAt(p * 13.0 + 0.3) - 0.5) * 2.0) + ${f(SPOT.ragged[1])} * (0.5 * comb + threads_) * smoothstep(0.1, 0.3, abs(up)), ring = smoothstep(${SPOT.ring.map(f).join(', ')}, spot), heart = smoothstep(${SPOT.heart.map(f).join(', ')}, spot);
        heat = mix(heat, ${f(SPOT.light[0])} + ${f(THREADS)} * threads_ + 0.7 * comb, ring);
        heat = mix(heat, ${f(SPOT.light[1])} + 0.12 * granule, heart);
        return heat * (1.0 - ${f(LIMB.dark)} * pow(1.0 - facing, ${f(LIMB.power * 2)}));
      }
      void main() {
        vec3 ray = normalize(vRay);
        // uOver is dot(eye, eye) - 1, worked out without loss close to the surface.
        float b = dot(uEye, ray), hit = b * b - uOver;
        // How high the ray passes over the edge.
        float high = max(-hit, 0.0) / (1.0 + sqrt(1.0 + max(-hit, 0.0))), wide = uPixel * max(-b, 0.0);
        vec3 fringe = vec3(0.0), color = vec3(0.0);
        if (b < 0.0) {
          vec3 edge = normalize(uEye - ray * b);
          float spikes = 0.6 * noiseAt(edge * 9.0 + uDrift * 3.0) + 0.4 * noiseAt(edge * 41.0 - uDrift * 5.0), tall = ${f(FRINGE.high)} * (1.0 + ${f(FRINGE.uneven)} * (spikes * 3.0 - 1.0));
          fringe = tone(${f(FRINGE.light)}) * exp(-high / max(tall, ${f(FRINGE.high * .3)}));
          fringe *= 1.0 - smoothstep(${f((SHELL - 1) * .6)}, ${f((SHELL - 1) * .95)}, high);
        }
        float covers = b < 0.0 ? smoothstep(-wide, wide, hit * 0.5) : 0.0;   // over one pixel: hit is twice the height under the edge
        if (hit > 0.0 && b < 0.0) {
          float root = sqrt(hit), far_ = uOver / (root - b), facing = root;   // the ball has radius 1: the root is the cosine
          vec3 p = normalize(uEye + ray * far_);
          float pixel = uPixel * far_ / sqrt(max(facing, 0.04));
          color = tone(heatAt(p, pixel, clamp(facing, 0.0, 1.0)));
          // The fringe also stands before the edge, seen from the side.
          color += fringe * 0.55 * exp(-facing * 9.0);
        }
        gl_FragColor = vec4(mix(fringe, color, covers) * uExposure, 1.0);
      }`,
  }));
  mesh.frustumCulled = false;
  return {
    mesh, uniforms, charges,
    // small, large: textures of the two fluids. state: createFlight(). half: tangent of half the lens; height: of the picture, pixels. minutes: of the Sun's time.
    update({small, large}, state, half, height, minutes) {
      uniforms.tSmall.value = small;
      uniforms.tLarge.value = large;
      const over = state.clearance * KM;
      uniforms.uEye.value.copy(state.up).multiplyScalar(1 + over);
      uniforms.uOver.value = over * (2 + over);
      uniforms.uPixel.value = 2 * half / height;
      uniforms.uDrift.value = minutes / DRIFT_MINUTES % 1;
      mesh.position.copy(uniforms.uEye.value).negate();
    },
    dispose() { mesh.geometry.dispose(); mesh.material.dispose(); },
  };
}
