// Level: a circuit in the clouds. The Cumulus page's sky (the flight volume the camera can cross, its sea far below
// and its balloons), with a banked road hung among the cloud tops. The clouds drift through the circuit with the wind.
import {createWeatherSystem, DEFAULT_WEATHER_STATES} from '../../../src/weather/index.js';
import {createThreeWeather} from '../../../src/weather/three/index.js';
import {bundledWeatherAssets} from '../../../src/weather/three/bundled-assets.js';
import {loadCumulus, CUMULUS_LIGHTS} from '../../../src/weather/three/cumulus.js';
import {createRoadSections, createRoute} from '../../../src/track/index.js';
import {createScenery} from '../../cumulus/scenery.js';
import {CLOUD_PROFILE, CUMULUS_APPEARANCE, CUMULUS_SKY, WIND_HEADING} from '../../kit/cumulus-sky.js';
import {createRaceLight} from '../light.js';
import {createRaceFrame} from '../frame.js';
import {CLOUD_CIRCUIT, cloudCircuitPoints} from './clouds-route.js';

const WEATHER = 'cloudy 2', SEED = 17;
const SHADOW_DISTANCE = 90;   // m from the camera the sun's shadows reach: the cars around the player
const CAMERA = {near: .5, far: 20000};   // m, as the Cumulus page
const PLAIN_UNDER = 22;   // fps under which, with the clouds already at their cheapest, the frame gives up its grade and bloom

export const level = {
 id: 'clouds', title: 'Cloud circuit', blurb: 'Three laps of a banked road among the cloud tops.',
 async create({renderer, scene, camera}) {
  const cumulus = await loadCumulus();
  const states = DEFAULT_WEATHER_STATES.map(state => state.name === WEATHER ? {...state, cloud: CLOUD_PROFILE} : state);
  const system = createWeatherSystem({weather: {states, initial: WEATHER, seed: SEED, windHeading: WIND_HEADING}, day: {...CUMULUS_LIGHTS.daylight, moonLight: true}});
  const view = createThreeWeather({system, scene, camera, renderer, cumulus, ...bundledWeatherAssets(), sky: CUMULUS_SKY, appearance: CUMULUS_APPEARANCE, precipitation: false});
  const scenery = createScenery(scene, cumulus.uniforms, view.sky.cloudUniforms.uCloudOffset.value);
  const light = createRaceLight({renderer, scene, weatherView: view, distance: SHADOW_DISTANCE}), frame = createRaceFrame({renderer, scene, camera, weatherView: view});
  camera.near = CAMERA.near; camera.far = CAMERA.far; camera.updateProjectionMatrix();
  await view.ready;
  return {
   route: createRoute(cloudCircuitPoints(), CLOUD_CIRCUIT.route),
   sections: createRoadSections(CLOUD_CIRCUIT.road),
   road: CLOUD_CIRCUIT.road, laps: CLOUD_CIRCUIT.laps,
   colliders: [], race: {}, cameraCollision: false,
   // The share of the screen's pixels the cloud march can afford, as the Cumulus page sets its buffer.
   pixelRatio: () => Math.min(1, devicePixelRatio, Math.sqrt(cumulus.budget.tier.pixels / (innerWidth * innerHeight))),
   // Once a second, with the measured frame rate: true when the cloud budget changed tier.
   sample(fps) {
    if (cumulus.budget.level === 0 && fps < PLAIN_UNDER) frame.spend({post: false});
    return cumulus.budget.sample(fps);
   },
   // After a camera cut (a car put back on the road).
   cut() { cumulus.resetHistory(); },
   update(dt) { system.update(dt); scenery.update(camera, system.day); view.update(dt); },
   render(dt) { light.render(dt, camera, view.environment.sun.direction); frame.draw(dt); },
   dispose() { frame.dispose(); light.dispose(); scenery.dispose(); view.dispose(); cumulus.dispose(); },
  };
 },
};
