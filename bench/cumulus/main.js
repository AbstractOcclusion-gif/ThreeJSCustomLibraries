import * as THREE from 'three';
import {createWeatherSystem, DEFAULT_WEATHER_STATES} from '../../src/weather/index.js';
import {createThreeWeather} from '../../src/weather/three/index.js';
import {bundledWeatherAssets} from '../../src/weather/three/bundled-assets.js';
import {loadCumulus, CUMULUS_LIGHTS} from '../../src/weather/three/cumulus.js';
import {createOpenSky} from '../../src/weather/three/open-sky.js';
import {createHighClouds} from '../../src/weather/three/high-clouds.js';
import {createTornado} from '../../src/weather/three/tornado.js';
import {createCloudCover, loadOpenSky, openSkyStates} from '../../src/weather/three/cloud-cover.js';
import {bindResize, startFrameLoop, onLeave} from '../kit/page.js';
import {createPilot} from './manual.js';
import {place, legSeconds} from './route.js';
import {createScenery} from './scenery.js';
import {createOpenSea, SEA_FAR} from './open-sea.js';
import {bindSkyPanel} from './sky-panel.js';
import {bindPanel} from './panel.js';
import '../bench.css';
import './flight.css';

const $ = (id) => document.getElementById(id);
const FPS_WINDOW_MS = 950;
const lifetime = new AbortController();
const {signal} = lifetime;
onLeave(() => lifetime.abort());
function fail(error) {
  if (signal.aborted) return;
  $('splash').hidden = false;
  $('splash').textContent = String(error);
  console.error(error);
}

// Keep the tablet benchmark's cloudy 2 profile and 2304 m volume height.
const CLOUD_PROFILE = [0.53, 0.72, 1.35, 1.1, 0.3];
// ?classic: the volume alone, one repeating cloud field under two fixed suns.
const classic = new URLSearchParams(location.search).has('classic');
const WIND_HEADING = 20,
  CLOUD_BASE = 520; // m
const TORNADO_FROM = 0.5; // share of the stormy weather
const states = !classic ? openSkyStates(DEFAULT_WEATHER_STATES) : DEFAULT_WEATHER_STATES.map((s) => (s.name === 'cloudy 2' ? {...s, cloud: CLOUD_PROFILE} : s));
async function start() {
  const cumulus = await (classic ? loadCumulus({signal}) : loadOpenSky({signal}));
  onLeave(() => cumulus.dispose());
  const renderer = new THREE.WebGLRenderer({antialias: false, powerPreference: 'high-performance'});
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.setSize(innerWidth, innerHeight);
  document.body.prepend(renderer.domElement);
  renderer.debug.onShaderError = (gl, program, vertex, fragment) => {
    throw Error([gl.getProgramInfoLog(program), gl.getShaderInfoLog(vertex), gl.getShaderInfoLog(fragment)].join(' '));
  };
  const scene = new THREE.Scene(),
    camera = new THREE.PerspectiveCamera(62, innerWidth / innerHeight, 1, classic ? 20000 : SEA_FAR);
  const system = createWeatherSystem({
    weather: {states, initial: 'cloudy 2', seed: 17, windHeading: WIND_HEADING},
    day: {...CUMULUS_LIGHTS.daylight, moonLight: true},
  });
  const view = createThreeWeather({
    system,
    scene,
    camera,
    renderer,
    cumulus,
    ...bundledWeatherAssets(),
    sky: {
      quality: 'mobile',
      flyThrough: true,
      insideVisibility: 105,
      insideSunlight: 0.21,
      flySmoothing: 0.78,
      density: 0.016,
      detail: 0.29,
      bottom: CLOUD_BASE,
      thickness: 2304 / CLOUD_PROFILE[2],
      brightness: 5,
      ambient: 1,
      cloudDrift: 0.55,
      captureInterval: 15,
      lightingInterval: 30,
      skySaturation: 2.5,
    },
    appearance: {sunShafts: false, heightFog: false, cloudShadowStrength: 0},
    precipitation: false,
  });
  const wind = view.sky.cloudUniforms.uCloudOffset.value;
  const highClouds = classic ? null : await createHighClouds(cumulus, WIND_HEADING, {signal});
  const openSky = classic ? null : createOpenSky(cumulus, view, WIND_HEADING),
    cover = openSky && createCloudCover(cumulus),
    tornado = openSky && (await createTornado(scene, renderer, cumulus, {cloudBase: CLOUD_BASE}));
  const eye = {p: camera.position, vel: new THREE.Vector3(), heading: 0, windHeading: WIND_HEADING},
    ahead = new THREE.Vector3();
  const scenery = createScenery(scene, cumulus.uniforms, wind, openSky ? createOpenSea(cumulus, wind, CLOUD_BASE) : undefined);
  const pilot = createPilot(renderer, camera, document.querySelector('aside'), signal);
  function setBuffer() {
    const ratio = Math.min(1, devicePixelRatio, Math.sqrt(cumulus.budget.tier.pixels / (innerWidth * innerHeight)));
    if (Math.abs(ratio - renderer.getPixelRatio()) > 0.001) renderer.setPixelRatio(ratio);
  }
  const unbind = bindResize(renderer, camera, setBuffer);
  const panel = bindPanel({system, view, renderer, cumulus, scenery, setBuffer});
  if (openSky) bindSkyPanel({system, cumulus, openSky, highClouds, cover, rise});
  onLeave(() => {
    renderer.setAnimationLoop(null);
    unbind();
    pilot.dispose();
    panel.dispose();
    scenery.dispose();
    tornado?.dispose();
    openSky?.dispose();
    highClouds?.dispose();
    view.dispose();
    renderer.dispose();
  });
  const stops = [...document.querySelectorAll('[data-stop]')];
  const track = $('track');
  const ticks = Number(track.max) / (stops.length - 1);
  let playing = false,
    mark = 0,
    frames = 0,
    since = 0;
  function setState(run, manual = false) {
    playing = run;
    pilot.free = manual;
    document.body.classList.remove('cinema');
    $('play').textContent = playing ? 'Pause' : mark === stops.length - 1 ? 'Replay' : 'Fly route';
    $('manual').textContent = manual ? 'On route' : 'Free flight';
    $('manual').setAttribute('aria-pressed', String(manual));
    $('help').textContent = manual
      ? pilot.touch
        ? 'Stick to move · Drag sky to steer'
        : 'Drag to steer · WASD to move · R / F for altitude'
      : playing
        ? 'Tap the sky to hide or restore controls.'
        : 'Tap the sky to hide controls · Drag the slider to explore.';
  }
  $('play').onclick = () => {
    if (mark >= stops.length - 1) mark = 0;
    setState(!playing);
  };
  $('manual').onclick = () => setState(false, !pilot.free);
  track.oninput = () => {
    mark = Number(track.value) / ticks;
    setState(false);
  };
  stops.forEach(
    (s, j) =>
      (s.onclick = () => {
        mark = j;
        setState(false);
        cumulus.resetHistory();
      }),
  );
  function rise(height) {
    setState(false, true);
    camera.position.y = height;
    cumulus.resetHistory();
  }
  setState(false);
  document.addEventListener(
    'visibilitychange',
    () => {
      since = 0;
    },
    {signal},
  );
  function frame(dt, now) {
    if (playing) {
      mark = Math.min(stops.length - 1, mark + dt / legSeconds);
      if (mark >= stops.length - 1) setState(false);
    }
    if (pilot.free) pilot.update(dt);
    else {
      place(camera, wind, mark);
      track.value = Math.round(mark * ticks);
      stops.forEach((s, j) => s.setAttribute('aria-pressed', String(Math.abs(mark - j) < 0.005)));
    }
    system.update(dt);
    if (openSky) {
      camera.updateMatrixWorld();
      cover.update(system, view.lightningFlash);
      const weather = system.weather.weightsByName;
      highClouds.update(weather, dt, false, cumulus.uniforms.cloudBeam.value);
      openSky.update(weather, dt, false, camera, system.day.sunDir.y);
      camera.getWorldDirection(ahead);
      eye.heading = Math.atan2(-ahead.x, -ahead.z);
      tornado.update(dt, weather.stormy > TORNADO_FROM && $('twister').checked, camera, system.day.lightDir, eye);
    }
    scenery.update(camera, system.day);
    view.update(dt);
    view.render();
    if (cumulus.size.x) $('splash').hidden = true;
    if (!since) {
      since = now;
      frames = 0;
    }
    frames++;
    if (now - since >= FPS_WINDOW_MS) {
      const fps = (frames * 1000) / (now - since);
      $('fps').textContent = fps.toFixed(1) + ' FPS';
      frames = 0;
      since = now;
      if (cumulus.budget.sample(fps)) setBuffer();
    }
    $('alt').textContent = Math.round(camera.position.y) + ' m';
    $('resolution').textContent = cumulus.size.x + ' × ' + cumulus.size.y;
  }
  await view.ready;
  if (signal.aborted) return;
  startFrameLoop(renderer, (dt, now) => {
    try {
      frame(dt, now);
    } catch (error) {
      renderer.setAnimationLoop(null);
      fail(error);
    }
  });
}
start().catch(fail);
