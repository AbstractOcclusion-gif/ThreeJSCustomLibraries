// Light inside the clouds: Universe's model (demo-earth/weather/cloud-light.js), after Tailfin by Felix Yang (MIT licence,
// github.com/felixpy/tailfin): light that met one droplet, a few or many leaves in its own directions, the shade fills
// with the colours of the real sky and the sea, and a low sun warms the bases more than the tops. Arithmetic only.
import {MathUtils, Vector2, Vector3} from 'three';
const {smoothstep, lerp} = MathUtils;

// Asymmetry and share of the three lobes of light that met one droplet. The first is limited: a real one is brighter
// than the screen and the bloom can take.
const ONCE = [
    [0.83, 0.38],
    [0.44, 0.36],
    [-0.33, 0.26],
  ],
  BRIGHTEST = 8,
  FEW = [0.3, 0.61],
  SHARES = [0.45, 0.5, 0.14]; // seen from the side with full sun the sum stays what it was, so exposure holds
const lobe = (g, mu) => (1 - g * g) / (1 + g * g - 2 * g * mu) ** 1.5; // 1 if even all around
const ONCE_SIDE = ONCE.reduce((sum, [g, w]) => sum + w * lobe(g, 0), 0),
  FEW_SIDE = 1 - FEW[1] + FEW[1] * lobe(FEW[0], 0);
const NEAR_SUN = [1.33, 1.36, 1.42],
  NEAR_DUSK_GAIN = 1.3, // the cached light follows two suns. Away from both it reads low at dusk
  NEAR_SKY = 1.25,
  BASE_SHARE = 0.62; // of the sky that a base sees, close to the horizon
const TINT_BASE = [0.86, 0.66, 0.5],
  TINT_TOP = [1.1, 1.03, 0.92],
  LOW_SUN = [-0.035, 0.18];
const TOP_VIEW = 0.32, // sine of elevation of the mean sky above a top
  FACING = {lead: 0.035, power: 0.3}, // the side of a tower faces the sun long after the sea has lost it
  BETWEEN = 0.5, // of the cover greys the sky seen from a top
  SHADED_SEA = 0.8, // of the cover keeps the sun from the water below
  SEA = [0.03, 0.055, 0.08], // light it returns
  SEA_GAIN = 6;
// Universe's sky (demo-earth/weather/sky-light.js), away from the sun: by night, by day and at dusk, clear and covered.
const NIGHT = [0.0026, 0.0048, 0.012],
  DAY = [0.41, 0.56, 0.74],
  DUSK = [0.62, 0.24, 0.055],
  ZENITH = [0.26, 0.46, 0.84], // of the horizon
  COVERED_NIGHT = [0.002, 0.003, 0.006],
  COVERED_DAY = [0.4, 0.45, 0.52];
const RISE = [-0.093, 0.27], // sine of the sun's elevation from night to day
  DUSK_IN = [-0.12, 0.025],
  DUSK_OUT = [0.025, 0.31],
  CLIMB = [0, 0.55], // sine of the view's elevation from the horizon's colour to the zenith's
  COVER = 0.8,
  GLOOM = 0.5,
  MEAN_DUSK = 0.22; // of its glow, away from the sun
// What the air above the clouds takes from the sun straight overhead, for red, green and blue: the molecules above 3 km
// and a little dust. Clear-air values at sea level, 8 km to thin out.
const AIR = [0.0058, 0.0135, 0.0331].map((perKm) => perKm * 8 * Math.exp(-3 / 8) + 0.02);

function skyLight(out, height, mu, cover, gloom) {
  const day = smoothstep(mu, ...RISE),
    dusk = smoothstep(mu, ...DUSK_IN) * (1 - smoothstep(mu, ...DUSK_OUT)),
    up = smoothstep(height, ...CLIMB);
  const channel = (c) => {
    const horizon = lerp(NIGHT[c], DAY[c], day) + MEAN_DUSK * dusk * DUSK[c],
      clear = horizon * lerp(1, ZENITH[c], up);
    return lerp(clear, lerp(COVERED_NIGHT[c], COVERED_DAY[c], day), COVER * cover) * lerp(1, GLOOM, gloom);
  };
  return out.set(channel(0), channel(1), channel(2));
}
// Air along the way to a sun at this height, against one overhead (Kasten and Young, 1989).
function airMass(mu) {
  const degrees = MathUtils.radToDeg(Math.asin(MathUtils.clamp(mu, 0, 1)));
  return 1 / (Math.sin(MathUtils.degToRad(degrees)) + 0.50572 * (degrees + 6.07995) ** -1.6364);
}

// The side of a fold towards the sun against the other one, from the field a little way on.
const RELIEF = {reach: 170, slope: 0.75, shaded: 0.42, sunny: 1.3}; // m, field units per m, shares of the light
const NOISE_IN_LIGHT = 0.005; // the fine noise shapes the edges. In the light it only made stains

const f = (x) => x.toFixed(4),
  v = (c) => `vec3(${c.map(f).join(',')})`;
// The sun on a cloud, before the share that reaches a sample.
export const CLOUD_SUN = `cloudBeam*${v(NEAR_SUN)}*(1.+${f(NEAR_DUSK_GAIN)}*dusk)`;
// The same for a pass that marches nothing: the sun and the plain sky on a cloud, with cloudShare as lightShare there.
export const CLOUD_SOURCES = `vec3 cloudSun=mix(mix(vec3(1.,.959,.86),vec3(1.1,.48,.175),dusk)*uCloudBrightness*.285,${CLOUD_SUN},cloudShare);
 vec3 cloudAir=mix(vec3(.285,.448,.79),vec3(.245,.20,.43),dusk)*uCloudAmbient;`;
const glsl = `
uniform vec2 cloudLook; // warmth of a low sun, share of this model
uniform vec3 cloudTop,cloudBase,cloudGround,cloudBeam,skyEdge;
float cloudLobe(float g,float mu){return (1.-g*g)/pow(1.+g*g-2.*g*mu,1.5);}
// By the droplets met: one, a few, many. One reading for a whole ray.
vec3 cloudPhase(float mu){
 float once=${f(ONCE[0][1])}*min(cloudLobe(${f(ONCE[0][0])},mu),${f(BRIGHTEST)})+
   ${f(ONCE[1][1])}*cloudLobe(${f(ONCE[1][0])},mu)+${f(ONCE[2][1])}*cloudLobe(${f(ONCE[2][0])},mu);
 float few=${f(1 - FEW[1])}+${f(FEW[1])}*cloudLobe(${f(FEW[0])},mu);
 return vec3(${f(SHARES[0] / ONCE_SIDE)}*once,${f(SHARES[1] / FEW_SIDE)}*few,${f(SHARES[2])});
}
// open: share of the sun that reaches the sample. h: 0 at the base, 1 at the top.
float cloudSun(vec3 phase,float open,float mass,float h){
 return phase.x*open*open*open*(1.-.3*mass)+phase.y*open*(.72+.28*h)+phase.z*sqrt(open)*(.4+.6*h);
}
// here, sunward: the field at a sample and that many metres towards the sun.
float cloudRelief(float here,float sunward,float metres){
 return mix(${f(RELIEF.sunny)},${f(RELIEF.shaded)},smoothstep(-${f(RELIEF.slope)},${f(RELIEF.slope)},(sunward-here)/metres));
}
vec3 cloudWarmth(float h){return mix(vec3(1.),mix(${v(TINT_BASE)},${v(TINT_TOP)},h),cloudLook.x);}
vec3 cloudShade(float h){return mix(cloudBase+cloudGround*(1.-h)*(1.-h),cloudTop,h);}
float cloudScatter(float direct,float mass,float h,float forward,vec3 lobes,float share){
 return mix(direct*(.43+.64*direct)*(.98+forward*1.6)*(.72+.28*mass),cloudSun(lobes,direct,mass,h),share);
}
vec3 cloudSky(vec3 sky,float ambient,float h,float share){
 return mix(sky,${f(NEAR_SKY)}*cloudShade(h),share)*(.13+.64*ambient+.25*h);
}
`;

// Changes the light of the march (cumulus-march.js), not its shapes.
export const RELIEF_REACH = RELIEF.reach;
export function relight(source) {
  const patch = (a, b) => {
    if (!source.includes(a)) throw Error('Missing cloud light hook: ' + a);
    source = source.replace(a, b);
  };
  patch('varying vec2 screenUV;', 'varying vec2 screenUV;' + glsl);
  patch(
    ' float trans=1.,moment=0.,lastStep=0.;',
    ` // At night the front keeps its own faint colours.
 float lightShare=cloudLook.y*flightLight.w;
 vec3 lobes=cloudPhase(mu);
 solar=mix(solar/(.98+forward*1.6),${CLOUD_SUN},lightShare);
 // The far clouds sink into the same colour as the sea and the edge of the dome.
 mist=skyEdge;
 float trans=1.,moment=0.,lastStep=0.;`,
  );
  patch(
    'float scatter=direct*(.43+.64*direct)*clamp(1.-noise*.014,.46,1.55);',
    `float sunward=lookup(p+sunDirection*${f(RELIEF.reach)}).x*1030.-720.-cutHere;
   direct*=mix(1.,cloudRelief(raw,sunward,${f(RELIEF.reach)}),lightShare);
   float scatter=cloudScatter(direct,mass,h,forward,lobes,lightShare)*clamp(1.-noise*mix(.014,${f(NOISE_IN_LIGHT)},lightShare),.46,1.55);`,
  );
  patch('vec3 shade=sky*(.13+.64*ambient+.25*h);', 'vec3 shade=cloudSky(sky,ambient,h,lightShare);');
  patch('shade+=solar*scatter*(.72+.28*mass);', 'shade+=solar*scatter*mix(vec3(1.),cloudWarmth(h),lightShare);');
  return source;
}

// horizon: the uniform with the colour of the sky's edge.
export function createCloudLight(horizon) {
  const look = new Vector2(0, 1);
  const colours = Object.fromEntries(
    ['cloudTop', 'cloudBase', 'cloudGround', 'cloudBeam'].map((k) => [k, new Vector3()]),
  );
  const uniforms = {cloudLook: {value: look}, skyEdge: horizon};
  for (const k in colours) uniforms[k] = {value: colours[k]};
  return {
    uniforms,
    // mu: sine of the sun's elevation. cover, gloom: 0 to 1, of the low clouds and of the front.
    update(mu, cover, gloom) {
      look.x = 1 - smoothstep(mu, ...LOW_SUN);
      const between = BETWEEN * cover;
      skyLight(colours.cloudTop, TOP_VIEW, mu, between, gloom);
      skyLight(colours.cloudBase, 0, mu, cover, gloom).multiplyScalar(BASE_SHARE);
      const mass = airMass(mu);
      colours.cloudBeam
        .set(...AIR.map((tau) => Math.exp(-tau * mass)))
        .multiplyScalar(Math.max(0, mu + FACING.lead) ** FACING.power);
      colours.cloudGround
        .set(...SEA)
        .multiply(colours.cloudBeam)
        .multiplyScalar((1 - SHADED_SEA * cover) * Math.max(0, mu) * SEA_GAIN);
    },
  };
}
