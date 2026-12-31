// How much of the open sky is cloud, and in what light: the ranked field and its shade, the darkness and veil of a front, and
// the hooks for both in the flight march. Everything here comes from Flyby (Flyby-project, bench/demo-flyby: weather.js,
// light.js, clock.js, weather-panel.js), where it was flown. open-sky.js adds the clouds beyond the near march.
import {Color, MathUtils, Vector3, Vector4} from 'three';
import {DayCycle} from '../day.js';
import {CUMULUS_LIGHTS, gridTexture, loadCumulus, readGrid} from './cumulus.js';
import {patternGLSL} from './cloud-patterns.js';
import {SEA_FOG} from './open-sky.js';

const {clamp, lerp, smoothstep} = MathUtils;
const SHADE = [112, 112, 36]; // texels of the shade grid: how deep under cloud, for a high, an afternoon and a low sun

// Percent coverage to isosurface distance, measured on the ranked cloud volume.
const curve = [
  434.0, 259.36, 253.63, 249.32, 244.89, 240.96, 236.3, 230.58, 223.54, 212.56, 201.28, 189.89, 179.4, 170.41, 161.9,
  153.82, 146.12, 138.47, 130.94, 124.26, 117.61, 110.59, 103.76, 100.35, 93.53, 86.71, 83.29, 76.47, 69.65, 66.24,
  59.41, 56.0, 49.18, 42.35, 35.53, 28.71, 21.88, 15.06, 8.24, 1.41, -5.41, -15.65, -22.47, -29.29, -36.12, -42.94,
  -49.76, -56.59, -63.41, -66.82, -71.46, -75.01, -78.9, -82.45, -85.67, -89.62, -94.12, -97.53, -100.94, -104.84,
  -111.18, -114.59, -120.21, -124.82, -128.24, -132.58, -135.67, -141.26, -145.29, -149.43, -155.17, -158.94, -162.78,
  -167.02, -172.38, -176.0, -181.63, -186.49, -190.91, -196.47, -203.25, -209.03, -214.19, -221.15, -227.18, -234.0,
  -240.82, -247.65, -254.71, -262.14, -270.17, -277.92, -285.72, -295.41, -307.98, -322.59, -339.77, -359.26, -377.09,
  -403.68, -562.0,
];
// Low cloud amount of each weather, in percent of the sky.
export const COVER_BY_STATE = Object.freeze({
  clear: 0,
  'cloudy 1': 17,
  'cloudy 2': 40,
  'cloudy 3': 69,
  building: 66,
  overcast: 100,
  rainy: 87,
  stormy: 96,
  foggy: 12, // over the sea its fog lies under an open sky
  snowy: 84,
});
const RESET = 1.5; // percent: a larger change in one frame keeps no old frames

// The weather's own shapes, in a layer whose height never changes: the field is baked for it.
const LAYER = 1.35;
const SHAPES = {
  'cloudy 1': [0.35, 0.52, 0.95, 1.25, 0.15],
  'cloudy 2': [0.53, 0.72, 1.35, 1.1, 0.3],
  overcast: [1, 1.35, 0.55, 0.45, 0.25],
  stormy: [0.94, 0.92, 2.15, 0.9, 0.6],
};
export const OPEN_SKY_THICKNESS = 2304 / LAYER; // m, for the sky's `thickness` setting
export const openSkyStates = (states) =>
  states.map((state) => {
    const cloud = SHAPES[state.name] ?? state.cloud;
    return {...state, cloud: [cloud[0], cloud[1], LAYER, cloud[3], cloud[4]]};
  });

// Broken clouds that darken and pile up before a storm, with clear sky between them still.
const BUILDING = {darkness: 0.5, veil: 0.00004};
// Darkness, veil, blue shift and whiteness of the front, from the weights of the weather.
export function setFront(out, w) {
  const {stormy: storm = 0, rainy: rain = 0, snowy: snow = 0, foggy: fog = 0, overcast = 0, building = 0} = w;
  return out.set(
    storm + 0.67 * rain + 0.3 * snow + 0.35 * fog + 0.48 * overcast + 0.14 * (w['cloudy 3'] ?? 0) + BUILDING.darkness * building,
    0.00027 * rain + 0.0005 * storm + 0.00039 * snow + SEA_FOG.thickness * fog + 0.00015 * overcast + BUILDING.veil * building,
    storm + 0.25 * overcast,
    0.61 * snow + fog,
  );
}

// The colour of the air under a front, as the flight material mixes it below.
const AIR = new Color(0.29, 0.4, 0.55),
  STORM_AIR = new Color(0.044, 0.075, 0.137),
  NIGHT_AIR = new Color(0.065, 0.106, 0.205),
  DAY_AIR = new Color(1, 1, 1),
  scratch = new Color();
export function frontAir(out, {front, flightLight}) {
  return out
    .copy(AIR)
    .lerp(STORM_AIR, front.value.z)
    .multiply(scratch.copy(NIGHT_AIR).lerp(DAY_AIR, flightLight.value.w));
}

const {daylight, sunset} = CUMULUS_LIGHTS;
const daySky = new Color(0.47, 0.697, 1.04),
  goldSky = new Color(0.96, 0.41, 0.26),
  blueHour = new Color(0.092, 0.135, 0.258),
  nightSky = new Color(0.012, 0.025, 0.065);
const direction = (preset) => new Vector3().copy(new DayCycle(preset).sunDir);
const afternoon = direction(daylight),
  evening = direction(sunset);

// Keep one continuous sun orbit. The cache has overhead, afternoon and
// sunset visibility. Use more overhead light when the sun faces away from
// both baked directions. Project these weights along the actual light ray.
export function updateFlightLight(day, volume) {
  const {sunDir} = day;
  const dusk = 1 - smoothstep(sunDir.y, evening.y, 0.5);
  // The horizon stays blue for a while after the direct beam disappears.
  const sun = smoothstep(sunDir.y, -0.105, evening.y);
  const twilight = 1 - smoothstep(sunDir.y, -0.072, 0.043);
  const night = 1 - smoothstep(sunDir.y, -0.18, -0.045);
  const low = dusk * smoothstep(evening.dot(sunDir), 0.55, 0.99);
  const high = (1 - dusk) * smoothstep(afternoon.dot(sunDir), 0.42, 0.97);
  volume.uniforms.flightLight.value.set(1 - high - low, high, low, sun);
  volume.uniforms.dusk.value = dusk;
  volume.horizon.value.copy(daySky).lerp(goldSky, dusk).lerp(blueHour, twilight).lerp(nightSky, night);
}

const patcher = (volume) => (a, b) => {
  if (!volume.fragmentShader.includes(a)) throw Error('Missing cloud shader hook: ' + a);
  volume.fragmentShader = volume.fragmentShader.replace(a, b);
};
// Extend the flight material with local extinction, front colour and in-cloud lightning.
function attachFront(patch) {
  patch(
    'varying vec2 screenUV;',
    'varying vec2 screenUV; uniform vec4 front,flightLight; uniform float flash; uniform sampler2D tCloudWeather; uniform float uCloudMapScale;',
  );
  patch(
    'd=c.r*870.-640.+noise*freq;',
    `d=c.r*870.-640.+noise*freq;
   vec2 weatherCell=textureLod(tCloudWeather,(p.xz+uCloudOffset*.4)/uCloudMapScale,0.).rg;
   d+=(weatherCell.r-.5)*106.+(weatherCell.g-.4)*100.*smoothstep(.52,.9,(p.y-uCloudBottom)/uCloudThickness);`,
  );
  patch(
    'if(end<=t || uCloudDensity<=0.)return;',
    `float visible=depth>=infinityDepth?range:min(range,length(ray));
 float veil=1.-exp(-visible*front.y);
 vec3 overcast=mix(vec3(.29,.40,.55),vec3(.044,.075,.137),front.z);
 overcast=mix(overcast,vec3(.53,.64,.76),front.w);
 vec3 skyTint=mix(vec3(.065,.106,.205),vec3(1.),flightLight.w);
 overcast*=skyTint;
 overcast+=vec3(.18,.24,.4)*flash;
 if(end<=t || uCloudDensity<=0.){gl_FragColor=vec4(overcast*veil,1.-veil);return;}`,
  );
  patch(
    'gl_FragColor=vec4(lit,trans);',
    `
 float dist=mix(visible,moment/max(.001,1.-trans),1.-trans);
 veil=1.-exp(-dist*front.y);
 lit*=skyTint*mix(vec3(1.),vec3(.16,.204,.30),front.x);
 lit+=vec3(.21,.32,.56)*flash*(1.-trans);
 gl_FragColor=vec4(mix(lit,overcast,veil),trans*(1.-veil));`,
  );
}

function attachSky(patch) {
  // Move an isosurface in a cached 3D field. Keep the optical density inside the cloud.
  patch(
    'uniform highp sampler3D tower, eddy;',
    'uniform highp sampler3D tower, eddy, shadeGrid; uniform float cut,amount;',
  );
  patch('if(end<=t || uCloudDensity<=0.){', 'if(end<=t || amount<=0. || uCloudDensity<=0.){');
  patch('c.x*870.-640.', 'c.x*1030.-720.-cut');
  patch('c.r*870.-640.', 'c.r*1030.-720.-cut');
  patch(
    'float direct=mix(c.b,c.a,dusk);',
    `
    float direct=dot(vec3(c.g,c.b,c.a),flightLight.xyz);
    vec4 occlusion=textureLod(shadeGrid,vec3(p.xz/span+.5,h),0.)*1030.-720.-cut;
    float shadow=dot(occlusion.rgb,flightLight.xyz);
    float sunOpen=1.-smoothstep(-52.,95.,shadow);
    float skyOpen=1.-smoothstep(-108.,120.,occlusion.r);
    float altered=smoothstep(8.,118.,abs(cut));
    float face=1.-smoothstep(-18.,143.,d);
    float bounce=mix(.046,.22,face);
    float incident=mix(bounce,.99,sunOpen)*(.67+.33*face);
    direct=mix(direct,incident,altered);`,
  );
  patch('float ambient=c.g;', 'float ambient=mix(c.g,.13+.38*skyOpen+.30*face,altered);');
  patch(
    'float skip=clamp((-raw-56.)*.9,localStep,520.);',
    'float skip=clamp((-raw-51.)*.85,localStep,460.);',
  );
}

// The volume of an open sky, for createThreeWeather's `cumulus`. Then createOpenSky (open-sky.js) once the view is there.
export async function loadOpenSky({
  fieldUrl = new URL('../../../assets/weather/cumulus/ranks.gz', import.meta.url).href,
  shadeUrl = new URL('../../../assets/weather/cumulus/shadows.gz', import.meta.url).href,
  fetch = globalThis.fetch,
  ...options
} = {}) {
  const [volume, shade] = await Promise.all([
    loadCumulus({...options, fieldUrl, fetch}),
    readGrid(shadeUrl, SHADE, fetch, options.signal),
  ]);
  const shadeGrid = gridTexture(shade, SHADE, false);
  Object.assign(volume.uniforms, {
    front: {value: new Vector4()},
    flash: {value: 0},
    flightLight: {value: new Vector4()},
    shadeGrid: {value: shadeGrid},
    cut: {value: 0},
    amount: {value: 0.4},
  });
  const patch = patcher(volume);
  attachFront(patch);
  attachSky(patch);
  const disposeVolume = volume.dispose;
  volume.dispose = () => {
    shadeGrid.dispose();
    disposeVolume();
  };
  return volume;
}

// Sets the volume to the weather and the sun of a weather system, once a frame.
export function createCloudCover(volume) {
  let percent = null,
    target,
    fadeFrom = 0;
  return {
    manual: null, // percent of the sky, or null to follow the weather
    get percent() {
      return percent;
    },
    update({weather, day}, flash = 0) {
      const w = weather.weightsByName;
      setFront(volume.uniforms.front.value, w);
      updateFlightLight(day, volume);
      volume.uniforms.flash.value = flash;
      if (target !== weather.target) {
        target = weather.target;
        fadeFrom = percent ?? COVER_BY_STATE[target];
      }
      let preset = 0;
      for (const name in w) preset += w[name] * COVER_BY_STATE[name];
      if (weather.transitioning) {
        const blend = clamp(weather.elapsed / weather.duration, 0, 1);
        preset = lerp(fadeFrom, COVER_BY_STATE[target], blend * blend * (3 - 2 * blend));
      }
      const next = clamp(this.manual ?? preset, 0, 100);
      if (next === percent) return;
      if (percent === null || Math.abs(percent - next) > RESET) volume.resetHistory();
      percent = next;
      const i = Math.floor(next);
      volume.uniforms.cut.value = lerp(curve[i], curve[Math.min(100, i + 1)], next - i);
      volume.uniforms.amount.value = next * 0.01;
    },
  };
}

// What the clouds let through, for the sea and the ground under them. Take the uniforms after createOpenSky.
export function cloudShade(volume) {
  const {shadeGrid, cut, flightLight} = volume.uniforms;
  return {
    uniforms: {shadeGrid, cut, flightLight, ...volume.patterns.uniforms},
    glsl: `
${patternGLSL}
uniform highp sampler3D shadeGrid;
uniform float cut;
uniform vec4 flightLight; // shares of the three ways, and of the day
// What the clouds of a place let through, with the light from each of three ways: up, the day's sun, the evening's.
// uv: of the clouds' tile, (x and z of the cloud base towards the sun - uCloudOffset)/8960+.5. pixel: metres that this pixel sees.
vec3 openAbove(vec2 uv,float pixel){
 vec2 form=patternAt((uv-.5)*8960.,max(0.,log2(pixel/469.)));
 vec3 rank=textureLod(shadeGrid,vec3(uv,0.),clamp(log2(pixel/80.),0.,4.)).rgb*1030.-720.-patternCut(cut,form,0.);
 float soft=min(90.,pixel*.2);
 return 1.-smoothstep(-40.-soft,66.+soft,rank);
}`,
  };
}
