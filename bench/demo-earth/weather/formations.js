import { Vector2, Vector3, Vector4 } from "three";
import { eastAt, northAt, RADIUS } from "../navigation.js";
import { BANK_LAYER } from "./banks.js";
import { ANCHOR } from "./mosaic.js";

// Regional organisation of the low clouds, in one extra slice of the weather
// array. The local march, planetary columns, orbit, shadows and probes all
// read it at the same planet-fixed coordinate, without another sampler.
export const FORMATION_LAYER = BANK_LAYER + 1;
export const FORMATION_SPAN_KM = 120;
// Neighbouring streets and cells, as whole periods of the tile.
const STREET_ROWS = 24, // 5 km apart
  CELL_COLUMNS = 10; // 12 km across
// Largest change of the cloud threshold, in units of the ranked density field.
const CONTRAST = 0.6;
const METRES_PER_RANK = 1030; // Flyby's field scale, see demo-flyby/light.js

// Weights of: streets, cells (negative opens their centres), how much tower
// height varies, and a uniform flattening of the tops.
export const FORMATIONS = Object.freeze({
  scattered: [0, 0, 0, 0],
  mixed: [0, 0, 1.3, 0],
  streets: [1, 0, 0.8, 0],
  open: [0, -1, 0.6, 0],
  closed: [0, 1, 0.3, 0.8],
  sea: [0, 0.35, 0.5, 3.6],
});

// A deck fills its gaps with this much of the ranked field. The seams between
// its cells remain, as the lowest places of the surface.
const FILL = {sea: 0.46};

export function makeFormations(size, seed = 77) {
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
    turret = noise(31);
  const total = size * size,
    streets = new Float32Array(total),
    rims = new Float32Array(total),
    growth = new Float32Array(total);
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
    }
  const data = new Uint8Array(4 * total);
  [streets, rims, growth].map(rank).forEach((channel, c) => {
    for (let k = 0; k < total; k++) data[4 * k + c] = channel[k];
  });
  return data;
}

// X raises or lowers the cloud threshold, Y divides the height of the tops.
// The frame holds the axis, the fill and the highest top as a share of the layer.
export const formationGLSL = `
uniform vec4 formation;
uniform vec4 formationFrame;
uniform bool meteo,livingCells,annualShapes;
// Patterns turned in fixed steps. A continuous angle would swing distant
// streets around the anchor whenever the wind changes.
const float HEADINGS=8.;
vec2 warpCells(vec2 p){
 // Displace a whole cell before reading its rim. The two slow frequencies
 // do not repeat with the 120 km tile. Apply the same warp to every heading,
 // the local density, distant crowns, sunlight and the flight probe.
 if(livingCells){
   vec2 km=p;
   p+=3.4*sin(km.yx*vec2(.042,.036)+km*vec2(.019,-.027));
   p+=.74*sin(km*vec2(.23,.18)-km.yx*vec2(.14,.21));
 }
 return p;
}
vec3 patternAt(vec2 p,float heading){
 float a=heading*${(Math.PI / 8).toFixed(7)};
 vec2 axis=vec2(cos(a),sin(a));
 p-=vec2(${ANCHOR.join(',')});
 return textureLod(weatherCube,vec3(vec2(dot(p,axis),dot(p,vec2(-axis.y,axis.x)))/${FORMATION_SPAN_KM}.,${FORMATION_LAYER}.),0.).rgb;
}
// G comes from regime.js: street axis and weight, cells, missing share of the full depth.
float layerShare(vec4 g){return 1.-clamp(g.w,0.,.9);}
vec2 regimeAt(vec2 p,vec4 g){
 // Reuse the two cell offsets across all street headings.
 vec2 warped=warpCells(p);
 vec3 t=patternAt(warped,0.);
 if(livingCells){
   // A smaller offset field breaks long smooth rims. Preserve the polarity
   // of the cell and confine the change to its boundary.
   vec3 fine=patternAt(warpCells(mat2(1.87,1.36,-1.36,1.87)*p+vec2(17.,53.)),0.);
   float rim=1.-smoothstep(.06,.38,abs(t.g-.5));
   t.g+=.23*rim*(fine.g-.5);
   t.b=mix(t.b,fine.b,.26);
 }
 float streets=length(g.xy),lane=.5;
 if(streets>.03){
   float a=atan(g.y,g.x)*.5*HEADINGS/3.14159265;
   float k=floor(a),blend=smoothstep(.35,.65,a-k);
   lane=blend<1.?patternAt(warped,k).r:0.;
   if(blend>0.)lane=mix(lane,patternAt(warped,k+1.).r,blend);
 }
 float shift=streets*(lane-.5)+g.z*(t.g-.5);
 return vec2(${CONTRAST}*shift,(1.+(.9-.6*g.w)*(1.-t.b)*min(1.,streets+abs(g.z)+g.w))/layerShare(g));
}
vec2 formationAt(vec2 p){
 if(formation==vec4(0.))return vec2(0.,1.);
 p-=vec2(${ANCHOR.join(",")});
 vec2 q=vec2(dot(p,formationFrame.xy),dot(p,vec2(-formationFrame.y,formationFrame.x)))/${FORMATION_SPAN_KM}.;
 float bias=0.;
 if(annualShapes){
   // A second period bends the 120 km tile and varies the density
   // between successive repeats of the small flight cache.
   vec3 warp=textureLod(weatherCube,vec3(mat2(.8,.6,-.6,.8)*q*.383,${FORMATION_LAYER}.),0.).rgb;
   q+=.052*(warp.gb-.5);
   bias=.24*(warp.b-.5);
 }
 vec3 t=textureLod(weatherCube,vec3(q,${FORMATION_LAYER}.),0.).rgb;
 return vec2(${CONTRAST}*dot(t.rg-.5,formation.xy)+formationFrame.z+bias,1.+formation.z*(1.-t.b)+formation.w);
}
`;

// Flyby works in metres around the eye. Follow the planetary chart along its
// two horizontal axes, so that both layers meet the same street or opening.
export const localFormationGLSL = `
uniform vec2 chart17,chartEast17,chartSouth17;
uniform vec4 regimeNear;
float cut17=0.,top17=1.;
void place17(vec3 p){
 cut17=cut;top17=1.;
 if(!meteo&&formation==vec4(0.))return;
 vec2 offset=(p.xz+uCloudOffset-eye17)*.001;
 vec2 q=chart17+chartEast17*offset.x+chartSouth17*offset.y;
 vec2 form=meteo?regimeAt(q,regimeNear):formationAt(q);
 cut17=cut-form.x*${METRES_PER_RANK}.;
 top17=form.y;
 // Close the field above a flattened top instead of repeating its last slice.
 cut17+=600.*smoothstep(.9,1.04,top17*(p.y-uCloudBottom)/uCloudThickness);
}
`;
// Flyby's shadow in the air (throughCloud in demo-flyby/light.js), with the local threshold.
export const localSunGLSL = `
uniform highp sampler3D shadeGrid;
uniform vec4 flightLight;
uniform vec3 axis17,south17;
uniform vec2 eye17,uCloudOffset;
uniform float cut,amount,uCloudBottom,uCloudThickness;
${localFormationGLSL}
float localSun(vec3 offset,float km){
 float y=km*1000.;
 if(amount<=0.||y>=uCloudBottom+uCloudThickness)return 1.;
 vec2 xz=eye17-uCloudOffset+1000.*vec2(dot(offset,axis17),dot(offset,south17));
 // Below the base, follow the sun back up to it.
 float rise=max(0.,uCloudBottom-y)/max(.08,dot(sun,vertical));
 xz+=vec2(dot(sun,axis17),dot(sun,south17))*rise;
 y=max(y,uCloudBottom);
 place17(vec3(xz.x,y,xz.y));
 float h=min(1.,top17*(y-uCloudBottom)/uCloudThickness);
 vec4 rank=textureLod(shadeGrid,vec3(xz/8960.+.5,h),0.);
 return 1.-.98*smoothstep(-26.,52.,dot(rank.rgb,flightLight.xyz)*${METRES_PER_RANK}.-720.-cut17);
}
`;
// The cached light stores ranks as well, so shading follows the local threshold.
export function organise(source) {
  const patch = (a, b) => {
    if (!source.includes(a)) throw Error("Missing formation hook: " + a);
    source = source.replaceAll(a, b);
  };
  patch("-720.-cut", "-720.-cut17");
  patch("abs(cut)", "abs(cut17)");
  patch("vec3(p.xz/span+.5,h)", "vec3(p.xz/span+.5,min(1.,h*top17))");
  // End the ray at the highest top. Thin decks need every sample.
  patch('uCloudBottom+uCloudThickness-eye.y', 'uCloudBottom+uCloudThickness*(meteo?1.04*layerShare(regimeNear):formationFrame.w)-eye.y');
  // Flattened towers bring the next surface closer than the field says.
  patch("(-raw-51.)*.85", "(-raw-51.)*.85/top17");
  // So do the steps through them and the folds that bend the field.
  patch("float localStep=clamp(7.+at*.015,7.,98.);", "float localStep=clamp(7.+at*.015,7.,98.)/length(dir*vec3(1.,top17,1.));");
  patch("lookup(p+warp*freq)", "lookup(p+warp*freq*vec3(1.,1./top17,1.))");
  patch("vec4 lookup(vec3 p){", "vec4 lookup(vec3 p){\n place17(p);");
  patch(
    "(p.y-uCloudBottom)/uCloudThickness),0.)",
    "min(1.,top17*(p.y-uCloudBottom)/uCloudThickness)),0.)",
  );
  return source.replace(
    "vec4 lookup(vec3 p){",
    "uniform highp sampler2DArray weatherCube;uniform vec2 eye17;" +
      formationGLSL +
      localFormationGLSL +
      "vec4 lookup(vec3 p){",
  );
}

// The chart of variation.js on the CPU: kilometres, and tangent vectors.
export function chartPoint(n, out = new Vector2()) {
  const pole = n.z < 0 ? -1 : 1;
  return out.set(n.x, n.y).multiplyScalar((2 * RADIUS) / (1 + pole * n.z));
}
export function chartVector(n, v, out = new Vector2()) {
  const pole = n.z < 0 ? -1 : 1,
    scale = 2 / (1 + pole * n.z),
    k = 0.5 * scale * v.z * pole;
  return out.set(v.x - n.x * k, v.y - n.y * k).multiplyScalar(scale);
}

function fromChart(p, pole) {
  const s = p.lengthSq() / (4 * RADIUS * RADIUS),
    z = (1 - s) / (1 + s);
  return new Vector3(
    (p.x * (1 + z)) / (2 * RADIUS),
    (p.y * (1 + z)) / (2 * RADIUS),
    z * pole,
  ).normalize();
}

// The host picks a pattern. Its axis is the wind at that moment and stays
// fixed afterwards: following the wind would swing distant streets around.
export function createFormations(data, size, wind) {
  const uniforms = {
    formation: { value: new Vector4(...FORMATIONS.scattered) },
    formationFrame: { value: new Vector4(1, 0, 0, 1) },
  };
  uniforms.annualShapes = {value:false};
  uniforms.meteo = {value: false};
  const axis = uniforms.formationFrame.value,
    weights = uniforms.formation.value;
  let name = "scattered";
  function shift(p) {
    const x = p.x - ANCHOR[0],
      y = p.y - ANCHOR[1],
      wrap = (t) => (t - Math.floor(t)) * size;
    const i =
        Math.floor(wrap((x * axis.x + y * axis.y) / FORMATION_SPAN_KM)) % size,
      j =
        Math.floor(wrap((y * axis.x - x * axis.y) / FORMATION_SPAN_KM)) % size,
      k = 4 * (j * size + i);
    return (
      CONTRAST *
      ((data[k] / 255 - 0.5) * weights.x +
        (data[k + 1] / 255 - 0.5) * weights.y)
    );
  }
  return {
    uniforms,
    get name() {
      return name;
    },
    choose(next, up) {
      uniforms.meteo.value = next === 'weather';
      if (next === 'weather') {
        weights.fromArray(FORMATIONS.scattered);
        axis.set(1, 0, 0, 1);
        name = next;
        return;
      }
      if (!Object.hasOwn(FORMATIONS, next))
        throw Error("Unknown cloud formation: " + next);
      const [east, north] = wind(up);
      const v = eastAt(up)
        .multiplyScalar(east)
        .addScaledVector(northAt(up), north);
      const heading = chartVector(up, v);
      if (heading.lengthSq() < 1e-6) heading.set(1, 0);
      heading.normalize();
      axis.set(heading.x, heading.y, FILL[next] ?? 0, 1 / (1 + FORMATIONS[next][3]));
      weights.fromArray(FORMATIONS[next]);
      name = next;
    },
    shift,
    wind,
    // Centre of the clearest patch within reach, when the clock is at zero.
    opening(up, reach = 24, patch = 1.5) {
      const from = chartPoint(up),
        p = new Vector2(),
        best = from.clone();
      let least = Infinity;
      for (let y = -reach; y <= reach; y += 0.75)
        for (let x = -reach; x <= reach; x += 0.75) {
          let sum = 0;
          for (const [a, b] of [
            [0, 0],
            [patch, 0],
            [-patch, 0],
            [0, patch],
            [0, -patch],
          ])
            sum += shift(p.set(from.x + x + a, from.y + y + b));
          if (sum < least) {
            least = sum;
            best.set(from.x + x, from.y + y);
          }
        }
      return fromChart(best, up.z < 0 ? -1 : 1);
    },
  };
}
