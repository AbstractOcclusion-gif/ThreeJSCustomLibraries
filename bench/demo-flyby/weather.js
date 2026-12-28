import {attachCityGlow} from './city-glow.js';
import {CLEAR_WIND} from './sea-state.js';
import {makeCover, attachSky, sunlight} from './light.js';
import {createWeatherSystem, DEFAULT_WEATHER_STATES} from '../../src/weather/index.js';
import {createThreeWeather} from '../../src/weather/three/index.js';
import {bundledWeatherAssets} from '../../src/weather/three/bundled-assets.js';
import * as T from 'three';
import {CUMULUS_LIGHTS} from '../../src/weather/three/cumulus.js';
// Darkness, veil, blue shift and whiteness of the front, from the preset weights.
export function setFront(out, w, bankActive) {
  const {stormy: storm, rainy: rain, snowy: snow, foggy: fog} = w;
  return out.set(
    storm + 0.67 * rain + 0.3 * snow + 0.35 * fog + 0.48 * w.overcast + 0.14 * w['cloudy 3'],
    0.00027 * rain + 0.0005 * storm + 0.00039 * snow + 0.0028 * (bankActive ? 0 : fog) + 0.00015 * w.overcast,
    storm + 0.25 * w.overcast,
    0.61 * snow + fog,
  );
}
const drops = {count: 1380, radius: 19, height: 25};
export async function makeWeather({scene, camera, renderer, volume, signal, localWeather}) {
  // Keep the weather bench profiles, remapping layer height into the fixed flight cache.
  const cloudShapes = {
    'cloudy 1': [0.35, 0.52, 0.95, 1.25, 0.15],
    'cloudy 2': [0.53, 0.72, 1.35, 1.1, 0.3],
    overcast: [1, 1.35, 0.55, 0.45, 0.25],
    stormy: [0.94, 0.92, 2.15, 0.9, 0.6],
  };
  const states = DEFAULT_WEATHER_STATES.map((s) => ({
    ...s,
    wind: s.name === 'clear' ? CLEAR_WIND : s.wind,
    cloud: cloudShapes[s.name] ?? s.cloud,
  }));
  states.push({
    ...states.find((s) => s.name === 'overcast'),
    name: 'snowy',
    temperature: -4,
    snow: 1,
    rain: 0,
    wind: 5,
    visibility: 900,
    density: 0.6,
    sunlight: 0.3,
    next: {overcast: 2, clear: 1},
  });

  const flightStates = states.map((s) => ({...s, cloud: [s.cloud[0], s.cloud[1], 1.35, s.cloud[3], s.cloud[4]]}));
  const system = createWeatherSystem({
    weather: {states: flightStates, initial: 'cloudy 2', seed: 17, windHeading: 20},
    day: {...CUMULUS_LIGHTS.sunset, moonLight: true},
  });
  const weather = system.weather;
  // Extend the flight material with local extinction, front colour and in-cloud lightning.
  const front = {value: new T.Vector4()},
    flash = {value: 0};
  Object.assign(volume.uniforms, {front, flash, flightLight: {value: new T.Vector4()}});
  volume.fragmentShader = volume.fragmentShader
    .replace(
      'varying vec2 screenUV;',
      'varying vec2 screenUV; uniform vec4 front,flightLight; uniform float flash; uniform sampler2D tCloudWeather; uniform float uCloudMapScale;',
    )
    .replace(
      'd=c.r*870.-640.+noise*freq;',
      `d=c.r*870.-640.+noise*freq;
   vec2 weatherCell=textureLod(tCloudWeather,(p.xz+uCloudOffset*.4)/uCloudMapScale,0.).rg;
   d+=(weatherCell.r-.5)*106.+(weatherCell.g-.4)*100.*smoothstep(.52,.9,(p.y-uCloudBottom)/uCloudThickness);`,
    )
    .replace(
      'if(end<=t || uCloudDensity<=0.)return;',
      `float visible=depth>=infinityDepth?range:min(range,length(ray));
 float veil=1.-exp(-visible*front.y);
 vec3 overcast=mix(vec3(.29,.40,.55),vec3(.044,.075,.137),front.z);
 overcast=mix(overcast,vec3(.53,.64,.76),front.w);
 vec3 skyTint=mix(vec3(.065,.106,.205),vec3(1.),flightLight.w);
 overcast*=skyTint;
 overcast+=vec3(.18,.24,.4)*flash;
 if(end<=t || uCloudDensity<=0.){gl_FragColor=vec4(overcast*veil,1.-veil);return;}`,
    )
    .replace(
      'gl_FragColor=vec4(lit,trans);',
      `
 float dist=mix(visible,moment/max(.001,1.-trans),1.-trans);
 veil=1.-exp(-dist*front.y);
 lit*=skyTint*mix(vec3(1.),vec3(.16,.204,.30),front.x);
 lit+=vec3(.21,.32,.56)*flash*(1.-trans);
 gl_FragColor=vec4(mix(lit,overcast,veil),trans*(1.-veil));`,
    );
  const shadows = await makeCover(volume, signal);
  attachSky(volume);
  await attachCityGlow(volume);
  localWeather?.attachDrops(drops);
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  document.getElementById('strikes').checked = !reduced;
  const view = createThreeWeather({
    system,
    scene,
    camera,
    renderer,
    cumulus: volume,
    ...bundledWeatherAssets(),
    sky: {
      quality: 'mobile',
      flyThrough: true,
      insideVisibility: 105,
      insideSunlight: 0.21,
      flySmoothing: 0.78,
      density: 0.016,
      detail: 0.29,
      bottom: 520,
      thickness: 2304 / 1.35,
      brightness: 5,
      ambient: 1,
      cloudDrift: 0.55,
      captureInterval: 15,
      lightingInterval: 30,
      skySaturation: 2.5,
      lightningStrength: reduced ? 0 : 1.55,
      lightningInterval: 8,
    },
    appearance: {
      sunShafts: false,
      heightFog: false,
      cloudShadowStrength: 0,
      lensRain: false, // Flyby uses the aircraft and camera relative impact field.
      hemiIntensity: 1.8,
    },
    precipitation: localWeather ? false : drops,
  });

  return {view, system, weather, front, flash, shadows};
}
