// How the low clouds are laid out over an endless sea: scattered, in streets, in open or closed cells, or as one deck.
// The map, the weights and the shader hooks are Universe's (demo-earth/weather/formations.js), on a flat chart in metres
// instead of the globe. The near and the far clouds, their shadows and the air that shakes the aircraft all ask it.
import {DataTexture, LinearFilter, LinearMipmapLinearFilter, MathUtils, RepeatWrapping, Vector4, Vector3} from 'three';

const SIDE = 256, // texels
  SPAN_KM = 120; // of the map, before it repeats
// Neighbouring streets and cells, as whole periods of the map.
const STREET_ROWS = 24, // 5 km apart. Measured: 2 to 8 km
  CELL_COLUMNS = 4; // 30 km across. Measured: 10 to 100 km
const CONTRAST = 0.6, // largest change of the cloud threshold, in units of the ranked field
  METRES_PER_RANK = 1030, // of the ranked field, as in light.js
  CLOSING = 600; // of the threshold above a flattened top, so that the field does not repeat its last slice
const RESPONSE = 0.35; // per second, of a pattern to another weather
// The regional banks of Universe (demo-earth/weather/variation.js): the clouds of any pattern gather in groups and arms
// some 20 to 150 km wide, with gaps between them, so that there are shapes to see from every height. The same map holds
// them, stretched over a wider area and turned.
const BANKS = {
  span: 470, // km, before they repeat
  contrast: 0.85, // as CONTRAST
  crowns: 0.4, // share of a tower's height that its bank decides
  from: [9, 40], // km from the middle of the place, where the starts are, between which they set in
};
// The map bends slowly, so that its repeats never line up: km of shift, then radians per km along both axes.
const BENDS = [
  [14, 0.0157, 0.0113, 0.0061, -0.0083],
  [3.4, 0.042, 0.036, 0.019, -0.027],
  [0.74, 0.18, 0.23, 0.18, -0.21],
];

// A vortex street, as islands like Madeira shed in the trade wind: eddies that turn the other way in turn, in two rows
// along the wind, with a clear eye. shift: km along the wind. from: km behind the island, over which they grow.
// Rows and spacing keep von Kármán's ratio, 0.28.
export const STREET = {spacing: 74, rows: 20.7, radius: 17, twist: 3.3, arms: 0.95, wind: 3.1, eye: 0.2, clear: 1.6, shift: 35, from: [4, 46]};
// Clouds gather over the island: how much, and km.
// A vortex street starts at a peak that stands through its sheet, and parts round it.
const GATHER = [0.4, 6.8],
  PART = 1.7; // km, radians, then shares

// Weights of: streets, cells (negative opens their centres), how much the height of the towers varies, a flattening of
// all tops, and the share of the field that fills the gaps of a deck. With a cover, in percent of the sky, the pattern is
// a cloud of the library: one can pick it whatever the weather.
export const PATTERNS = Object.freeze({
  scattered: {label: 'Scattered', weights: [0, 0, 1.3, 0, 0]},
  fair: {label: 'Fair weather', weights: [0, 0, 1, 3.2, 0], cover: 26}, // cumulus humilis, tops some 500 m over the base
  streets: {label: 'Trade-wind streets', weights: [1, 0, 0.8, 0, 0], cover: 30},
  towers: {label: 'Towering cumulus', weights: [0, 0.5, 1.6, 0, 0], cover: 36}, // congestus in clusters, up to 3 km
  open: {label: 'Open cells', weights: [0, -1, 0.6, 0, 0], cover: 42},
  closed: {label: 'Closed cells', weights: [0, 1, 0.3, 0.8, 0], cover: 72},
  sea: {label: 'Sea of clouds', weights: [0, 0.35, 0.5, 3.6, 0.46], cover: 100},
  vortices: {label: 'Vortex street', weights: [0, 0.4, 0.3, 2.2, 0.12], cover: 68, street: 1},
});
// The pattern each weather brings.
const BY_WEATHER = {
  clear: 'scattered',
  'cloudy 1': 'streets',
  'cloudy 2': 'scattered',
  'cloudy 3': 'closed',
  building: 'scattered',
  overcast: 'sea',
  rainy: 'closed',
  stormy: 'scattered',
  foggy: 'fair',
  snowy: 'open',
};

function makePatterns(size, seed = 77) {
  function random() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  }
  // Smooth noise that repeats after a whole number of lattice cells.
  function noise(columns, rows = columns) {
    const lattice = Float32Array.from(
      { length: columns * rows },
      () => 2 * random() - 1,
    );
    const fade = (t) => t * t * (3 - 2 * t);
    return (u, v) => {
      const x = u * columns,
        y = v * rows,
        i = Math.floor(x),
        j = Math.floor(y),
        a = fade(x - i),
        b = fade(y - j);
      const at = (p, q) =>
        lattice[
          (((q % rows) + rows) % rows) * columns +
            (((p % columns) + columns) % columns)
        ];
      return (
        (at(i, j) * (1 - a) + at(i + 1, j) * a) * (1 - b) +
        (at(i, j + 1) * (1 - a) + at(i + 1, j + 1) * a) * b
      );
    };
  }
  // Equal coverage for every pattern: keep only the order of the values.
  function rank(field) {
    const order = Array.from(field.keys()).sort((a, b) => field[a] - field[b]);
    const out = new Uint8Array(field.length);
    order.forEach(
      (index, k) => (out[index] = Math.round((255 * k) / (field.length - 1))),
    );
    return out;
  }
  const cells = [];
  for (let j = 0; j < CELL_COLUMNS; j++)
    for (let i = 0; i < CELL_COLUMNS; i++)
      cells.push([
        (i + 0.5 * (j % 2) + 0.7 * (random() - 0.5)) / CELL_COLUMNS,
        (j + 0.7 * (random() - 0.5)) / CELL_COLUMNS,
      ]);
  const bend = noise(4, 6),
    pinch = noise(9, 12),
    breaks = noise(20, 34),
    ragged = noise(30),
    drift = [noise(9), noise(9)],
    stage = noise(11),
    turret = noise(31),
    sweep = [noise(3), noise(3)],
    curl = [noise(8), noise(8)],
    masses = [noise(4), noise(9), noise(19), noise(41)];
  const total = size * size,
    streets = new Float32Array(total),
    rims = new Float32Array(total),
    growth = new Float32Array(total),
    banks = new Float32Array(total);
  for (let j = 0; j < size; j++)
    for (let i = 0; i < size; i++) {
      const k = j * size + i,
        u = i / size,
        v = j / size;
      const row = STREET_ROWS * v + 0.9 * bend(u, v) + 0.45 * pinch(u, v);
      streets[k] =
        Math.cos(2 * Math.PI * row) + 0.75 * breaks(u, v) + 0.35 * pinch(v, u);
      const x = u + (0.22 * drift[0](u, v)) / CELL_COLUMNS,
        y = v + (0.22 * drift[1](u, v)) / CELL_COLUMNS;
      let first = Infinity,
        second = Infinity;
      for (const [a, b] of cells) {
        const dx = x - a - Math.round(x - a),
          dy = y - b - Math.round(y - b),
          d = Math.hypot(dx, dy);
        if (d < first) {
          second = first;
          first = d;
        } else if (d < second) second = d;
      }
      rims[k] = (second - first) * CELL_COLUMNS + 0.16 * ragged(u, v);
      growth[k] = stage(u, v) + 0.6 * turret(u, v);
      // Drawn out and rolled up before they are read, as winds do with a front.
      const a = u + 0.13 * sweep[0](u, v) + 0.035 * curl[0](u, v),
        b = v + 0.13 * sweep[1](u, v) + 0.035 * curl[1](u, v);
      masses.forEach((mass, octave) => (banks[k] += mass(a, b) * 0.58 ** octave));
    }
  const data = new Uint8Array(4 * total);
  [streets, rims, growth, banks].map(rank).forEach((channel, c) => {
    for (let k = 0; k < total; k++) data[4 * k + c] = channel[k];
  });
  return data;
}

const float = (x) => x.toFixed(5);
const bendGLSL = BENDS.map(
  ([much, a, b, c, d]) =>
    ` q+=${float(much)}*sin(from.yx*vec2(${float(a)},${float(b)})+from*vec2(${float(c)},${float(d)}));`,
).join('\n');
// patternAt: x raises the cloud threshold where it is positive, in metres of the field. y divides the height of the tops.
export const patternGLSL = `
uniform sampler2D patternMap;
uniform float vortexStreet; // how far it shows
uniform vec3 isleAt; // an island in the frame of the clouds, km, and 1 where there is one
uniform vec4 pattern,patternFrame; // weights. Then the axis of the streets, the fill, and the highest top as a share of the layer
// Where the air of a place came from, wound round the eddies, and what they add to its clouds.
vec3 streetAt(vec2 km){
 vec2 axis=patternFrame.xy,side=vec2(-axis.y,axis.x),a=vec2(dot(km,axis)+${float(STREET.shift)},dot(km-isleAt.xy,side)),moved=vec2(0.);
 float grown=vortexStreet*smoothstep(${STREET.from.map(float).join(',')},dot(km-isleAt.xy,axis));
 float more=0.;
 for(int i=0;i<2;i++){
  float spin=1.-2.*float(i),half_=.5*float(i);
  vec2 rel=a-vec2((floor(a.x/${float(STREET.spacing)}-half_+.5)+half_)*${float(STREET.spacing)},spin*${float(STREET.rows / 2)});
  float r=length(rel)/${float(STREET.radius)},g=exp(-r*r),turn=spin*${float(STREET.twist)}*g;
  moved+=vec2(rel.x*cos(turn)-rel.y*sin(turn),rel.x*sin(turn)+rel.y*cos(turn))-rel;
  more+=${float(STREET.arms)}*exp(-.7*r*r)*cos(atan(rel.y,rel.x)-spin*${float(STREET.wind)}*log(r+.06))-${float(STREET.clear)}*exp(-r*r/${float(STREET.eye ** 2)});
 }
 return vec3(km+grown*(axis*moved.x+side*moved.y),grown*more);
}
vec2 patternAt(vec2 p,float lod){
 vec2 km=p*.001,q=km;
 float wound=0.;
 if(vortexStreet>.01){vec3 street=streetAt(km);q=street.xy;wound=street.z;}
 vec2 from=q,toIsle=(km-isleAt.xy)/${float(GATHER[1])};
 wound+=isleAt.z*(${float(GATHER[0])}-${float(PART)}*vortexStreet)*exp(-dot(toIsle,toIsle));
${bendGLSL}
 q=vec2(dot(q,patternFrame.xy),dot(q,vec2(-patternFrame.y,patternFrame.x)))/${SPAN_KM}.;
 vec3 t=textureLod(patternMap,q,lod).rgb;
 float bank=textureLod(patternMap,mat2(.8,.6,-.6,.8)*km/${BANKS.span}.,max(0.,lod-2.)).a-.5;
 bank*=smoothstep(${float(BANKS.from[0])},${float(BANKS.from[1])},length(km));
 return vec2(${METRES_PER_RANK}.*(${CONTRAST}*dot(t.rg-.5,pattern.xy)+${BANKS.contrast}*bank*(1.-.6*vortexStreet)+patternFrame.z+wound),
   1.+pattern.z*(1.-clamp(t.b+${BANKS.crowns}*bank,0.,1.))+pattern.w);
}
// The threshold at a height, h from 0 at the base to 1 at the top of the layer.
float patternCut(float cut,vec2 form,float h){return cut-form.x+${CLOSING}.*smoothstep(.9,1.04,form.y*h);}
`;

// streetAt of the shader, for the aircraft.
export function streetAt(x, z, {x: ax, y: az}, share, isle) {
  const a = x * ax + z * az + STREET.shift,
    b = (z - isle.y) * ax - (x - isle.x) * az;
  share *= MathUtils.smoothstep((x - isle.x) * ax + (z - isle.y) * az, ...STREET.from);
  let along = 0,
    over = 0,
    more = 0;
  for (let i = 0; i < 2; i++) {
    const spin = 1 - 2 * i,
      half = 0.5 * i,
      u = a - (Math.floor(a / STREET.spacing - half + 0.5) + half) * STREET.spacing,
      v = b - (spin * STREET.rows) / 2,
      r = Math.hypot(u, v) / STREET.radius,
      turn = spin * STREET.twist * Math.exp(-r * r);
    along += u * Math.cos(turn) - v * Math.sin(turn) - u;
    over += u * Math.sin(turn) + v * Math.cos(turn) - v;
    more +=
      STREET.arms * Math.exp(-0.7 * r * r) * Math.cos(Math.atan2(v, u) - spin * STREET.wind * Math.log(r + 0.06)) -
      STREET.clear * Math.exp((-r * r) / STREET.eye ** 2);
  }
  return [x + share * (ax * along - az * over), z + share * (az * along + ax * over), share * more];
}

// island: {x, z} in metres of a peak that gathers clouds and sheds the vortex street, or none.
export function createPatterns({island} = {}) {
  const data = makePatterns(SIDE);
  const map = new DataTexture(data, SIDE, SIDE);
  map.wrapS = map.wrapT = RepeatWrapping;
  map.generateMipmaps = true;
  map.minFilter = LinearMipmapLinearFilter;
  map.magFilter = LinearFilter;
  map.needsUpdate = true;
  const weights = new Vector4(),
    frame = new Vector4(1, 0, 0, 1);
  const now = [...PATTERNS.scattered.weights];
  const vortexStreet = {value: 0},
    isle = new Vector3();
  const uniforms = {vortexStreet, isleAt: {value: isle}, patternMap: {value: map}, pattern: {value: weights}, patternFrame: {value: frame}};
  const texel = (x, y, c) => data[4 * ((((y % SIDE) + SIDE) % SIDE) * SIDE + (((x % SIDE) + SIDE) % SIDE)) + c] / 255;
  function read(u, v, c) {
    const x = u * SIDE - 0.5,
      y = v * SIDE - 0.5,
      i = Math.floor(x),
      j = Math.floor(y);
    const row = (k) => MathUtils.lerp(texel(i, k, c), texel(i + 1, k, c), x - i);
    return MathUtils.lerp(row(j), row(j + 1), y - j);
  }
  function wanted(weather) {
    const out = [0, 0, 0, 0, 0];
    for (const [state, share] of Object.entries(weather))
      PATTERNS[BY_WEATHER[state]].weights.forEach((w, i) => (out[i] += share * w));
    return out;
  }
  function publish() {
    weights.set(now[0], now[1], now[2], now[3]);
    frame.z = now[4];
    frame.w = 1 / (1 + now[3]);
  }
  publish();
  return {
    uniforms,
    name: 'auto', // or a key of PATTERNS
    // The streets lie along the wind of the start. Later the axis stays: turning it would swing the distant ones around.
    align(degrees) {
      const a = MathUtils.degToRad(degrees);
      frame.x = Math.cos(a);
      frame.y = Math.sin(a);
    },
    // offset: how far the clouds have drifted, m. The island stays where it is.
    drift(offset) {
      if (island) isle.set((island.x - offset.x) / 1000, (island.z - offset.y) / 1000, 1);
    },
    // weather: share of each state now.
    update(weather, dt, instant) {
      const target = this.name === 'auto' ? wanted(weather) : PATTERNS[this.name].weights;
      for (let i = 0; i < now.length; i++) now[i] = instant ? target[i] : MathUtils.damp(now[i], target[i], RESPONSE, dt);
      const street = PATTERNS[this.name]?.street ?? 0;
      vortexStreet.value = instant ? street : MathUtils.damp(vortexStreet.value, street, RESPONSE, dt);
      publish();
    },
    // patternAt and patternCut for the aircraft: metres in the frame that drifts with the clouds, h of the layer.
    cutAt(cut, x, z, h, out) {
      const kx = x * 0.001,
        kz = z * 0.001;
      const share = vortexStreet.value > 0.01 ? vortexStreet.value : 0,
        [fromX, fromZ, wound] = share ? streetAt(kx, kz, frame, share, isle) : [kx, kz, 0];
      let a = fromX,
        b = fromZ;
      for (const [much, s, t, u, v] of BENDS) {
        a += much * Math.sin(fromZ * s + fromX * u);
        b += much * Math.sin(fromX * t + fromZ * v);
      }
      const u = (a * frame.x + b * frame.y) / SPAN_KM,
        v = (b * frame.x - a * frame.y) / SPAN_KM;
      const bank =
        (read((0.8 * kx - 0.6 * kz) / BANKS.span, (0.6 * kx + 0.8 * kz) / BANKS.span, 3) - 0.5) *
        MathUtils.smoothstep(Math.hypot(kx, kz), ...BANKS.from);
      const shift =
        CONTRAST * ((read(u, v, 0) - 0.5) * weights.x + (read(u, v, 1) - 0.5) * weights.y) +
        BANKS.contrast * bank * (1 - 0.6 * share) +
        frame.z +
        wound +
        isle.z * (GATHER[0] - PART * share) * Math.exp(-((kx - isle.x) ** 2 + (kz - isle.y) ** 2) / GATHER[1] ** 2);
      out.top = 1 + weights.z * (1 - MathUtils.clamp(read(u, v, 2) + BANKS.crowns * bank, 0, 1)) + weights.w;
      out.cut = cut - METRES_PER_RANK * shift + CLOSING * MathUtils.smoothstep(out.top * h, 0.9, 1.04);
      return out;
    },
    dispose: () => map.dispose(),
  };
}

// The near march (cumulus-march.js, light.js) with the threshold and the tops of each place.
export function layOut(source) {
  const patch = (a, b) => {
    if (!source.includes(a)) throw Error('Missing pattern hook: ' + a);
    source = source.replaceAll(a, b);
  };
  patch('-720.-cut', '-720.-cutHere');
  patch('abs(cut)', 'abs(cutHere)');
  patch('vec3(p.xz/span+.5,h)', 'vec3(p.xz/span+.5,min(1.,h*topHere))');
  // End the ray at the highest top. Thin decks need every sample.
  patch('uCloudBottom+uCloudThickness-eye.y', 'uCloudBottom+uCloudThickness*patternFrame.w-eye.y');
  // Flattened towers bring the next surface closer than the field says. So do the steps through them and their folds.
  patch('(-raw-51.)*.85', '(-raw-51.)*.85/topHere');
  patch('float localStep=clamp(7.+at*.015,7.,98.);', 'float localStep=clamp(7.+at*.015,7.,98.)/length(dir*vec3(1.,topHere,1.));');
  patch('lookup(p+warp*freq)', 'lookup(p+warp*freq*vec3(1.,1./topHere,1.))');
  patch('(p.y-uCloudBottom)/uCloudThickness),0.)', 'min(1.,topHere*(p.y-uCloudBottom)/uCloudThickness)),0.)');
  // Once a step: the second look, a few metres away, keeps the form of the first.
  patch(
    'vec4 c=lookup(p);',
    `vec2 form=patternAt(p.xz,0.);
  topHere=form.y;
  cutHere=patternCut(cut,form,(p.y-uCloudBottom)/uCloudThickness);
  vec4 c=lookup(p);`,
  );
  patch('vec4 lookup(vec3 p){', patternGLSL + 'float cutHere=0.,topHere=1.;\nvec4 lookup(vec3 p){');
  return source;
}
