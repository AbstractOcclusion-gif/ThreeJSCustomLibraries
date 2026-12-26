// What we see of the Sun: the boiling at three sizes, the net of the large cells, spots and combed gas where the magnets
// are, darker towards the edge, a thin fringe of glowing gas on the edge itself, and a haze over it. In radii; the eye is the origin.
// The ball is worked out for every pixel, so its edge is round from anywhere; the mesh only says which pixels to look at.
import {BackSide, Mesh, ShaderMaterial, SphereGeometry, Vector3, Vector4, MathUtils} from 'three';
import {createBendNoise} from './bend-noise.js';
import {SUN} from './body.js';
import {SLOPE, TILE} from './convection.js';
import {createCharges, FIELD_GLSL, MOST_CHARGES} from './regions.js';

const KM = 1 / SUN.radius, SHELL = 1.035;      // SHELL: radii within which the fringe ends
const MEAN = [.56, .48];                       // of the fluid's heat and grain (measured)
const CELLS = {granule: 1250 * KM, middle: 7000 * KM, net: 31000 * KM};   // how wide a cell is
export const NOISE = {size: 32, period: 4, octaves: 3, seed: 29};
// How much each size adds to the heat, and the heat of quiet gas.
const HEAT = {quiet: .52, granule: .46, middle: .42, net: .62, cloud: .46, grain: .12, wisps: .8};   // grain: of what is too fine for the fluid, seen from near; wisps: of the threads in it
// Where the field is this strong: gas is combed along it and glows; the ring of a spot; its heart. light: of the ring and the heart.
const SPOT = {busy: [.012, .13], ring: [.25, .36], heart: [.55, .68], light: [.5, .1], ragged: [.34, .3], eaten: .7, minutes: 60};   // ragged: how much clouds and threads push those borders about; eaten: how much the boiling round it does; minutes: in which those clouds pass once
const GLOWS = .3, COMBED = .8, THREADS = 1.5;   // extra heat of active gas; how much of its pattern follows the field; contrast of the ring's threads
const THREAD = {step: .055, reach: 3, minutes: 8.4, shows: [2600, 900]};           // looks along a thread: repeats of the noise from one to the next, less than its finest grain, or beads show; and how many each way; minutes: in which a layer streams twice as far as it reaches; shows: kilometres to a pixel up to which the wide ones and the fine ones can be seen at all
const LINE = {wide: .16, dark: .34};             // the dark thread of cool gas that hangs where the field turns over
// Long dark ribbons of cool gas over the quiet Sun, seen from above: how thin (share of the noise they follow), how dark.
const RIBBON = {thin: .035, dark: .3, where: [.5, .62]};
const LIMB = {dark: .5, power: .6};              // light lost at the very edge
const FRINGE = {high: 3200 * KM, light: .62, eases: .04};   // the glowing gas on the edge, of one height all round: uneven, it stood up in streaks that read as shafts of light; eases: radii of the ray's way to where it passes nearest the middle over which it comes in, so that an eye low in it sees no line where rays turn away from the Sun
// The haze over the edge, as in NASA's films of this light (docs/Sun-study.md, part 2): on the screen its red is .37 at 1.02
// radii, .29 at 1.05, .2 at 1.1 and .1 at 1.2. heat: of a ray that grazes the edge; high: radii in which its light falls e times;
// ends: radii over the edge where the mesh ends, and the haze with it.
const HAZE = {heat: .16, high: .12, ends: .5};
// The fur of the Sun: thin jets of gas that stand on it everywhere, lean over and lie combed, as in pictures taken in the red
// light of hydrogen. Measured (docs/Sun-study.md, part 3): 2,000 to 10,000 km high, 300 km wide, alive for minutes. Ours are
// wider, as a pixel is. high: of the tallest; grain: of the tufts they stand in, the strands are a quarter of it; leans: how far
// a tip lies from its foot, of its height, seen from above, where it shows as long threads that lie nearly flat; stands: the
// same seen from the side, on the edge, where the jets that show stand nearly upright (measured: up to 40 degrees off); cut: share of the noise from which a strand begins and at which it is as tall as any;
// tufts: how much shorter it is between the tufts it stands in; warp: the noise it is read from is pushed about, or its grid
// shows as a weave: over so many grains, by so many;
// looks: through the layer, looking straight down and at a slant; rows, lower: past the edge it is seen from the side as so
// many rows of it one behind the other, each so much lower than the one before; thins: how much rarer tall strands are from the side, as a power; flat: the lowest a ray counts as coming in, as the cosine;
// deep, tip: light of the ground between strands and of a tip, of the gas's own; glow: heat of the fur seen from the side, and
// how many of the rows have to stand in the way for it to glow fully, as a share; shows: kilometres to a pixel up to which it is whole, and from which it is
// gone; near: and under which it is gone and from which whole, as from that near the noise has no more to give; rim: how much
// skyline: radii from the line between the Sun's middle and the eye at which the fur on the edge is read (skylineFor()): as far as the edge is from 11,500 km up, so from lower the strands are a little thinner than true and from higher wider;
// of the darkening towards the edge it undoes, as there the eye looks along its bright tips; turns: of its noise a minute, so that strands come and go in a few minutes.
const FUR = {high: 8000 * KM, grain: 1100 * KM, leans: 2.2, stands: .35, cut: [.5, .82], tufts: .45, warp: [3.1, 1.6], looks: [5, 8], rows: 3, lower: .22, thins: 1.5, flat: .16, deep: .42, tip: 1.4, glow: [.9, .6], skyline: .18, shows: [500, 1400], near: [25, 60], turns: .03, rim: .85};
const TONE = {light: [1.75, .98, .42], power: [1.25, 2.35, 4.3]};   // heat to colour: dark red, orange, yellow, nearly white
const DRIFT_MINUTES = 9000;   // in which the slow clouds go once through their noise, which repeats
// Ground that is struck: how many places at once; how wide one is, radii; how far threads of the gas break it up; heat below which one is as good as out.
const FLARES = {many: 8, wide: [.006, .016], threads: 1.6, out: .02};
const RELIEF = {small: 420 * KM, large: 1500 * KM, steps: 7, stride: 260 * KM, near: [28 * KM, 90 * KM], shade: [.55, .5], most: 2.2};   // how high hot gas stands over cool; looks along a ray at most, and how far apart at least; pixels between which the height is searched or only shaded; how much a face that turns to the eye gains and one that turns away loses; steepest face
const REACH = [.35, .5];                         // radians past the horizon over which magnets stop to matter
const f = value => value.toFixed(6), glsl = values => `vec${values.length}(${values.map(f).join(', ')})`;
// Heat to light, for all the gas of the Sun.
const toneOf = heat => TONE.light.map((light, i) => light * heat ** TONE.power[i]);   // the same in JavaScript, for heat that never changes
export const TONE_GLSL = `vec3 tone(float heat) { return ${glsl(TONE.light)} * pow(vec3(max(heat, 0.0)), ${glsl(TONE.power)}); }`;

// noise: createNoiseVolume(NOISE). The boiling comes from two fluids (convection.js) through update().
export function createSurface(noise) {
  const charges = createCharges();
  const uniforms = {
    tSmall: {value: null}, tLarge: {value: null}, tNoise: {value: noise}, tBends: {value: createBendNoise(noise)}, uEye: {value: new Vector3()}, uOver: {value: 0}, uPixel: {value: .001}, uDrift: {value: 0}, uStream: {value: 0}, uBoils: {value: 0},
    uContrast: {value: 1}, uActivity: {value: 1}, uExposure: {value: 1}, uRelief: {value: 1}, uHaze: {value: 1}, uFringe: {value: 1}, uFringeHigh: {value: 1}, uFur: {value: 0}, uFurAge: {value: 0}, uFlares: {value: Array.from({length: FLARES.many}, () => new Vector4())}, uFlareWide: {value: new Float32Array(FLARES.many)},
    uCharges: {value: Array.from({length: MOST_CHARGES}, () => new Vector4())}, uStrengths: {value: new Float32Array(MOST_CHARGES)}, uChargeCount: {value: 0},   // those in reach, set in update()
  };
  const mesh = new Mesh(new SphereGeometry(1 + HAZE.ends, 96, 64), new ShaderMaterial({
    uniforms, side: BackSide, depthTest: false, depthWrite: false, toneMapped: false,   // its far side: drawn once whether the eye is in the shell or not
    vertexShader: /* glsl */`
      varying vec3 vRay;
      void main() { vec4 at = modelMatrix * vec4(position, 1.0); vRay = at.xyz; gl_Position = projectionMatrix * viewMatrix * at; }`,
    fragmentShader: /* glsl */`
      precision highp sampler3D;
      uniform sampler2D tSmall, tLarge;
      uniform sampler3D tNoise, tBends;
      uniform vec3 uEye;
      uniform float uOver, uPixel, uDrift, uStream, uBoils, uContrast, uActivity, uExposure, uRelief, uHaze, uFur, uFurAge;
      uniform float uFringe, uFringeHigh;   // the glowing gas on the edge: how bright, and how high it reaches, 1 as built
      uniform vec4 uFlares[${FLARES.many}];       // place on the ground, heat
      uniform float uFlareWide[${FLARES.many}];   // radii
      varying vec3 vRay;
      ${FIELD_GLSL}
      float noiseAt(vec3 p) { return texture(tNoise, p).r; }
      // What a fluid gives at a place: heat and grain, and which way its heat rises, for each radius along the ground.
      struct Gas { vec2 is_; vec3 rises; };
      Gas both(Gas a, Gas b, float share) { return Gas(mix(a.is_, b.is_, share), mix(a.rises, b.rises, share)); }
      // A fluid on the ball: laid on the six sides of a cube, bent so that its cells keep their size. Near the edges of the
      // cube two or three sides melt into each other. wide: of its square, radii.
      // The way u and v of a side grow, as the angle whose tangent is a / c.
      vec3 grows(vec3 a, vec3 c, vec3 d) { float x = dot(d, a), z = dot(d, c); return (a * z - c * x) / (x * x + z * z); }
      // atan, near enough for the slopes of a cube's sides (to .005), at a fraction of its cost.
      vec2 angles(vec2 slope) { return slope * (0.9724 - 0.1919 * slope * slope); }
      void lay(inout Gas sum, sampler2D map, vec3 d, vec3 u, vec3 v, vec3 w, float share, float repeats, float level, float shift) {
        if (share <= 0.004) return;
        float across = dot(d, w);
        vec4 gas = textureLod(map, angles(vec2(dot(d, u), dot(d, v)) / across) * repeats + shift, level);
        sum.is_ += share * gas.rg;
        sum.rises += share * repeats * ${f(SLOPE)} * (gas.b * grows(u, w, d) + gas.a * grows(v, w, d));
      }
      Gas laid(sampler2D map, vec3 d, float wide, float pixel) {
        const vec3 A = vec3(1.0, 0.0, 0.0), B = vec3(0.0, 1.0, 0.0), C = vec3(0.0, 0.0, 1.0);
        vec3 size = abs(d), share = max(size - 0.52, 0.0), side = step(0.0, d);
        share *= share; share *= share;
        share /= share.x + share.y + share.z;
        float repeats = 1.0 / wide, level = max(log2(pixel * repeats * ${f(TILE.size)}), 0.0);
        Gas sum = Gas(vec2(0.0), vec3(0.0));
        lay(sum, map, d, B, C, A, share.x, repeats, level, side.x * 0.37);
        lay(sum, map, d, C, A, B, share.y, repeats, level, side.y * 0.61 + 0.13);
        lay(sum, map, d, A, B, C, share.z, repeats, level, side.z * 0.83 + 0.29);
        return sum;
      }
      // The south is a mirror image, for there the Sun turns every flow the other way. patch: 0 or 1: the fluid lies in patches,
      // turned to two sides and of two sizes, with soft borders, so that the eye finds no repeat.
      const mat3 TURNED = mat3(0.36, 0.48, -0.8, -0.8, 0.6, 0.0, 0.48, 0.64, 0.6);
      Gas patched(sampler2D map, vec3 d, float wide, float pixel, float patch_) {
        Gas one = Gas(vec2(0.0), vec3(0.0)), two = one;
        if (patch_ < 1.0) one = laid(map, d, wide, pixel);
        if (patch_ > 0.0) { two = laid(map, TURNED * d, wide * 1.23, pixel); two.rises = two.rises * TURNED; }
        return both(one, two, patch_);
      }
      Gas boil(sampler2D map, vec3 d, float wide, float pixel, float patch_) {
        float south = smoothstep(-0.05, 0.05, -d.z);
        Gas north = Gas(vec2(0.0), vec3(0.0)), mirror = north;
        if (south < 1.0) north = patched(map, d, wide, pixel, patch_);
        if (south > 0.0) { mirror = patched(map, d.yxz, wide, pixel, patch_); mirror.rises = mirror.rises.yxz; }
        return both(north, mirror, south);
      }
      // Noise drawn out along a way: threads that stream. size: of a grain, radii. Each of two layers is carried off and starts
      // anew while the other one shows. They lie half a stream apart along the way, so most looks serve them both.
      float threads(vec3 p, vec3 way, float size, float time) {
        float first = fract(time), turn = abs(2.0 * first - 1.0), ahead = max(first, fract(time + 0.5)) - 0.5;
        vec3 at = p / (size * ${f(NOISE.period)}) - way * ahead * ${f(THREAD.reach * 2 * THREAD.step)};
        bool leads = first >= 0.5;
        vec2 sum = vec2(0.0);
        for (int i = -${THREAD.reach}; i <= ${THREAD.reach * 2}; i++) {
          vec2 look = texture(tBends, at + float(i) * way * ${f(THREAD.step)}).rg, both_ = vec2(i <= ${THREAD.reach}, i >= 0);
          sum += look * (leads ? both_ : both_.yx);
        }
        return mix(sum.x, sum.y, turn) * ${f(1 / (2 * THREAD.reach + 1))};
      }
      ${TONE_GLSL}
      // 1 - erf, to .0001 (Abramowitz and Stegun 7.1.25).
      float erfc_(float x) { float t = 1.0 / (1.0 + 0.47047 * abs(x)), y = t * (0.3480242 + t * (-0.0958798 + t * 0.7478556)) * exp(-x * x); return x < 0.0 ? 2.0 - y : y; }
      // How tall a strand of the fur is that stands at a place, 0 to 1.
      float strandAt(vec3 foot, vec3 up) { return smoothstep(${FUR.cut.map(f).join(', ')}, noiseAt(foot / ${f(FUR.grain * NOISE.period)} + up * uFurAge)); }
      // Which way the fur is combed where no magnet combs it: along the slow swirls of the clouds. bend: of heatAt().
      vec3 combed(vec3 bend, vec3 up) { vec3 lay = bend - up * dot(bend, up); return lay / max(length(lay), 1e-4); }
      // How much of the fur a pixel this wide can show.
      float furShows(float pixel) { return uFur * (1.0 - smoothstep(${FUR.shows.map(km => f(km * KM)).join(', ')}, pixel)) * smoothstep(${FUR.near.map(km => f(km * KM)).join(', ')}, pixel); }
      // The fur from above: down the ray through the layer it stands in, until the ray is inside a strand. Returns how high up
      // that is, 0 on the ground to 1 at a tip. A strand through a place at some height has its foot behind it, as it leans.
      // tall: how tall the fur is here, of its tallest.
      float furAt(vec3 p, vec3 eye, float facing, vec3 lay, float tall) {
        vec3 slide = ((eye - p * facing) / max(facing, ${f(FUR.flat)}) - lay * mix(${f(FUR.stands)}, ${f(FUR.leans)}, smoothstep(0.1, 0.6, facing))) * ${f(FUR.high)};
        float start = fract(52.9829189 * fract(dot(floor(gl_FragCoord.xy), vec2(0.06711056, 0.00583715))));   // each pixel looks at its own heights, or layers show
        float last = -1.0, above = 1.0, looks = ceil(mix(${f(FUR.looks[1])}, ${f(FUR.looks[0])}, facing));
        for (float i = 0.0; i < ${f(FUR.looks[1])}; i++) {
          if (i >= looks) break;
          float high = 1.0 - (i + start) / looks, inside = strandAt(p + slide * high, p) * tall - high;
          // Between the last look and this one the ray went in: where, as near as a straight line says.
          if (inside >= 0.0) return mix(high, above, inside / max(inside - last, 1e-4));
          last = inside; above = high;
        }
        return 0.0;
      }
      // Where the edge of the ball is for a ray, as a place on it. What stands on the edge is read there, not where the ray
      // passes nearest the middle: that place slides towards the eye as the ray rises, and from low down nothing would hold together.
      vec3 edgeFor(vec3 ray) {
        vec3 toEye = uEye * inversesqrt(1.0 + uOver), aside = ray - toEye * dot(ray, toEye);
        return (toEye + aside * inversesqrt(max(dot(aside, aside), 1e-12)) * sqrt(uOver)) * inversesqrt(1.0 + uOver);
      }
      // Where the fur on the edge is read for a ray: the edge turned a quarter round the line from the Sun's middle to the eye.
      // Read on the edge itself, which runs over the ground as fast as the eye flies, the fur there was other fur every moment.
      // The real skyline is the tallest of all the fur along the ray, and stays as the eye flies at it; so does this, which
      // changes only as the eye goes sideways or turns its line to the middle. It lies at one distance from that line whatever the
      // eye's height, or the fur would change as the eye goes up and down: FUR.skyline.
      vec3 skylineFor(vec3 edge) { vec3 turned = cross(uEye, edge); return turned * inversesqrt(max(dot(turned, turned), 1e-12)) * ${f(FUR.skyline)}; }
      // The same fur past the edge, seen from the side: what stands on the skyline, in rows one behind the other. n: edgeFor(); foot: skylineFor(n); high: how high the ray passes over the edge;
      // tall: how tall the fur is there, of its tallest. Returns the share of the rows that stand in the way.
      float furOver(vec3 n, vec3 foot, float high, float tall) {
        vec3 lay = cross(uEye, combed(texture(tBends, n * 1.9 + uDrift).rgb - 0.5, n)) * inversesqrt(1.0 + uOver);   // turned as the skyline is: it leans there as it does on the edge
        float up = high / ${f(FUR.high)}, sum = 0.0;
        for (float i = 0.0; i < ${f(FUR.rows)}; i++) sum += step(up, pow(strandAt(foot - lay * ${f(FUR.stands * FUR.high)} * up + i * 0.37, n), ${f(FUR.thins)}) * tall * (1.0 - ${f(FUR.lower)} * i));
        return sum / ${f(FUR.rows)};
      }
      // eye: which way the eye is. p moves to where the ray meets the gas that stands up from the ball.
      float heatAt(inout vec3 p, vec3 eye, float pixel, float facing) {
        float furry = 0.0;
        // Slow clouds of warmer and cooler gas, which also bend the large cells so that no pattern shows.
        vec3 bend = texture(tBends, p * 1.9 + uDrift).rgb - 0.5;
        float cloud = noiseAt(p * 0.83 + bend * 0.3) - 0.5, patchy = noiseAt(p * 5.1 + bend);
        vec3 fine = texture(tBends, p * 11.0).rgb - 0.5, bent = normalize(p + bend * 0.05 + fine * 0.034);
        float patch_ = smoothstep(0.44, 0.56, noiseAt(p * 3.7 + bend * 0.4 + 0.23)), finer = smoothstep(0.42, 0.58, noiseAt(p * 16.0 + bend + 0.6));
        // From near: along the ray, from above the highest gas down, until it is under the gas. Finer than any mesh, and only
        // where a pixel is small enough to show it.
        float search = 1.0 - smoothstep(${RELIEF.near.map(f).join(', ')}, pixel);
        const float TOP = ${f(RELIEF.small + RELIEF.large)};
        Gas wide_ = boil(tLarge, bent, ${f(CELLS.middle * TILE.cells)}, pixel, patch_);
        vec3 slide = search > 0.0 ? (eye - p * dot(eye, p)) / max(dot(eye, p), 0.12) * TOP * search : vec3(0.0), start = p;
        // Looking straight down there is nothing to find; at a slant, a look for every stretch of ground.
        float looks = length(slide) / ${f(RELIEF.stride)}, steps = min(ceil(looks), ${f(RELIEF.steps)});
        slide *= smoothstep(0.8, 3.0, looks);
        if (steps > 1.0) {
          // The looks stand a stride apart from the top down, and the last is on the ground: as the slant grows, one more comes
          // in at the bottom and the others keep their places. Spread evenly over a whole number of them, they all moved at once
          // where that number changed, which printed circles round the place under the eye.
          float last = 0.0, at = 1.0, was = 1.0, strides = min(looks, ${f(RELIEF.steps)});
          for (float i = 0.0; i <= steps; i++) {
            float high = max(1.0 - i / strides, 0.0);
            vec3 q = normalize(p + slide * high);
            // The wide cells hardly change along it: their slope is enough.
            float wide = clamp(wide_.is_.r + clamp(dot(wide_.rises, q - p), -0.2, 0.2), 0.0, 1.0);
            float above = high - (${f(RELIEF.small)} * boil(tSmall, q, ${f(CELLS.granule * TILE.cells)}, pixel, finer).is_.r + ${f(RELIEF.large)} * wide) / TOP;
            if (above <= 0.0) { at = mix(high, was, clamp(-above / max(last - above, 1e-4), 0.0, 1.0)); break; }
            last = above; at = was = high;
          }
          p = normalize(p + slide * at);
          bent = normalize(bent + p - start);
          // The wide cells where the ray ends: from their slope for a short slant, looked up anew for a long one, and between the two
          // a share of each, or a circle shows where the one takes over from the other.
          float anew = smoothstep(${f(RELIEF.steps - 2)}, ${f(RELIEF.steps)}, looks);
          Gas sloped = wide_;
          sloped.is_.r += clamp(dot(wide_.rises, p - start), -0.2, 0.2);
          wide_ = sloped;
          if (anew > 0.0) wide_ = both(sloped, boil(tLarge, bent, ${f(CELLS.middle * TILE.cells)}, pixel, patch_), anew);
        }
        Gas low = boil(tSmall, p, ${f(CELLS.granule * TILE.cells)}, pixel, finer);
        vec2 small = low.is_ - vec2(${MEAN.map(f).join(', ')}), large = wide_.is_ - vec2(${MEAN.map(f).join(', ')});
        // The grain that drifts in the gas shows as wisps.
        float granule = small.r + ${f(HEAT.wisps)} * small.g, middle = large.r + ${f(HEAT.wisps)} * large.g;
        // The largest cells carry their light in the lanes, where they sweep the field together: a net of bright lace.
        float net = -boil(tLarge, bent.zxy, ${f(CELLS.net * TILE.cells)}, pixel, patch_).is_.r + ${f(MEAN[0])};
        net = (net + 0.06) * (0.2 + 1.6 * patchy);
        vec3 field = fieldAt(p) * uActivity;
        float up = dot(field, p), strong = length(field), busy = smoothstep(${SPOT.busy.map(f).join(', ')}, strong);
        float comb = 0.0, threads_ = 0.0;
        vec3 lay = combed(bend, p);
        if (busy > 0.0) {
          vec3 way = field - p * up;
          way /= max(length(way), 1e-5);
          // Gas streams out of a spot, whichever way its field points.
          way *= sign(up + 1e-6);
          lay = normalize(mix(lay, way, busy));
          vec2 shows = 1.0 - smoothstep(0.6, 1.0, pixel / ${glsl(THREAD.shows.map(km => km * KM))});
          if (shows.x > 0.0) comb = shows.x * (threads(p, way, ${f(5200 * KM)}, uStream) - 0.5);
          if (shows.y > 0.0) threads_ = shows.y * (threads(p, way, ${f(1500 * KM)}, uStream * 1.7) - 0.5);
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
        float ring = 0.0;
        if (abs(up) > ${f(SPOT.ring[0] / 3)}) {
        float spot = abs(up) * (1.0 + ${f(SPOT.ragged[0])} * (noiseAt(p * 13.0 + uBoils) + noiseAt(p.yzx * 17.0 - uBoils) - 1.0) * 2.0 + ${f(SPOT.eaten)} * large.r) + ${f(SPOT.ragged[1])} * (0.5 * comb + threads_) * smoothstep(0.1, 0.3, abs(up)), heart = smoothstep(${SPOT.heart.map(f).join(', ')}, spot);
        ring = smoothstep(${SPOT.ring.map(f).join(', ')}, spot);
        heat = mix(heat, ${f(SPOT.light[0])} + ${f(THREADS)} * threads_ + 0.7 * comb, ring);
        heat = mix(heat, ${f(SPOT.light[1])} + 0.12 * granule, heart);
        }
        // Struck from above, the gas glows, along its own threads.
        for (int i = 0; i < ${FLARES.many}; i++) {
          if (uFlares[i].w <= 0.0) continue;
          vec3 away = p - uFlares[i].xyz;
          float near = dot(away, away) / (uFlareWide[i] * uFlareWide[i]) * (1.0 + ${f(FLARES.threads)} * (0.5 - small.r * 2.0 - large.r));
          if (near < 6.0) heat += uFlares[i].w * exp(-near);
        }
        // The fur: dark between its strands, bright at their tips. Not over the heart of a spot.
        furry = furShows(pixel) * (1.0 - ring);
        if (furry > 0.0) {
          vec3 warp = texture(tBends, p / ${f(FUR.grain * FUR.warp[0] * NOISE.period)}).rgb - 0.5;
          float tall = (1.0 - ${f(FUR.tufts)} * (1.0 - patchy)) * (0.7 + 0.6 * (warp.z + 0.5));
          heat *= 1.0 + furry * (mix(${f(FUR.deep)}, ${f(FUR.tip)}, furAt(p + warp * ${f(FUR.grain * FUR.warp[1])}, eye, facing, lay, tall)) - 1.0);
        }
        // Relief: gas that turns to the eye shows its deeper, hotter side.
        vec3 rises = ${f(RELIEF.small)} * low.rises + ${f(RELIEF.large)} * wide_.rises;
        rises -= p * dot(rises, p);
        rises *= min(1.0, ${f(RELIEF.most)} / max(length(rises), 1e-5)) * uRelief * (1.0 - 0.6 * ring);
        float turns = dot(normalize(p - rises), eye) - facing;
        heat *= 1.0 + (turns > 0.0 ? ${f(RELIEF.shade[0])} : ${f(RELIEF.shade[1])}) * clamp(turns, -1.0, 1.0);
        return heat * (1.0 - ${f(LIMB.dark)} * (1.0 - ${f(FUR.rim)} * furry) * pow(1.0 - facing, ${f(LIMB.power * 2)}));
      }
      void main() {
        vec3 ray = normalize(vRay);
        // uOver is dot(eye, eye) - 1, worked out without loss close to the surface.
        float b = dot(uEye, ray), hit = b * b - uOver;
        // How high the ray passes over the edge.
        float high = max(-hit, 0.0) / (1.0 + sqrt(1.0 + max(-hit, 0.0))), wide = uPixel * max(-b, 0.0);
        vec3 fringe = vec3(0.0), color = vec3(0.0);
        if (b < 0.0 && high < ${f((SHELL - 1) * .95)}) {
          fringe = uFringe * tone(${f(FRINGE.light)}) * exp(-high / (${f(FRINGE.high)} * uFringeHigh)) * smoothstep(0.0, ${f(FRINGE.eases)}, -b);
          fringe *= 1.0 - smoothstep(${f((SHELL - 1) * .6)}, ${f((SHELL - 1) * .95)}, high);
        }
        // The haze thins out with height, so along a ray it lies round where the ray passes nearest the middle, as a bell. The eye
        // sees what is ahead of it: all of it from far off, half of it looking level from inside.
        float spread = sqrt(${f(2 * HAZE.high)} * max(sqrt(max(1.0 - hit, 0.0)), 1.0)), ahead = 0.5 * erfc_(b / spread);
        vec3 haze = ${glsl(toneOf(HAZE.heat))} * uHaze * exp(-high / ${f(HAZE.high)}) * (1.0 - smoothstep(${f(HAZE.ends * .6)}, ${f(HAZE.ends * .95)}, high));
        // The fur stands on the edge too, in tufts.
        float sideways = b < 0.0 && high < ${f(FUR.high * 1.6)} ? furShows(wide) : 0.0;
        if (sideways > 0.0) {
          vec3 edge = edgeFor(ray), foot = skylineFor(edge);
          float tall = 0.4 + 1.2 * (0.6 * noiseAt(foot * 9.0 + uDrift * 3.0) + 0.4 * noiseAt(foot * 41.0 - uDrift * 5.0));
          fringe += tone(${f(FUR.glow[0])} * sideways * smoothstep(0.0, ${f(FUR.glow[1])}, furOver(edge, foot, high, tall)));
        }
        float covers = b < 0.0 ? smoothstep(0.0, 2.0 * wide, hit * 0.5) : 0.0;   // over one pixel, all of it on the ball: hit is twice the height under the edge
        if (hit > 0.0 && b < 0.0) {
          float root = sqrt(hit), far_ = uOver / (root - b), facing = root;   // the ball has radius 1: the root is the cosine
          vec3 p = normalize(uEye + ray * far_);
          float pixel = uPixel * far_ / sqrt(max(facing, 0.04));
          color = tone(heatAt(p, -ray, pixel, clamp(facing, 0.0, 1.0)));
          // The fringe also stands before the edge, seen from the side.
          color += fringe * 0.55 * exp(-facing * 9.0);
          // Only the haze before the ball: next to nothing in the middle of the disc, half of the sky's at its edge.
          color += haze * max(ahead - 0.5 * erfc_(-root / spread), 0.0);
        }
        gl_FragColor = vec4(mix(fringe + haze * ahead, color, covers) * uExposure, 1.0);
      }`,
  }));
  mesh.frustumCulled = false;
  // Places that glow: {heat, left, minutes} beside the uniforms.
  const flares = Array.from({length: FLARES.many}, () => ({heat: 0, left: 0, minutes: 1}));
  return {
    // The ground at `place` lights up and cools in so many minutes. When all
    // places glow it is left out, unless it must be shown: then the faintest makes room.
    flare(place, {heat = .7, minutes = 6, wide = MathUtils.randFloat(...FLARES.wide), must = false} = {}) {
      const glows = k => uniforms.uFlares.value[k].w, i = flares.reduce((least, _, k) => glows(k) < glows(least) ? k : least, 0);
      if (glows(i) > FLARES.out && !must) return;
      flares[i] = {heat, left: minutes, minutes};
      uniforms.uFlares.value[i].set(place.x, place.y, place.z, 0);
      uniforms.uFlareWide.value[i] = wide;
    },
    cool(minutes) {
      flares.forEach((flare, i) => {
        flare.left = Math.max(0, flare.left - minutes);
        const share = flare.left / flare.minutes;
        uniforms.uFlares.value[i].w = flare.heat * share * share * Math.min(1, (1 - share) * 12);   // up in a moment, down slowly
      });
    },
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
      uniforms.uStream.value = minutes / THREAD.minutes % 10;   // whole for both of its layers, whose paces are 1 and 1.7
      uniforms.uBoils.value = minutes / SPOT.minutes % 1;
      uniforms.uFurAge.value = minutes * FUR.turns;
      // Magnets well past the horizon do nothing to what is seen.
      const horizon = Math.acos(1 / (1 + over));
      let count = 0;
      for (const {at, depth, strength} of charges) {
        const near = 1 - MathUtils.smoothstep(state.up.angleTo(at) - horizon, ...REACH);
        if (near <= 0) continue;
        uniforms.uCharges.value[count].set(at.x, at.y, at.z, depth);
        uniforms.uStrengths.value[count++] = strength * near;
      }
      uniforms.uChargeCount.value = count;
      mesh.position.copy(uniforms.uEye.value).negate();
    },
    dispose() { uniforms.tBends.value.dispose(); mesh.geometry.dispose(); mesh.material.dispose(); },
  };
}
