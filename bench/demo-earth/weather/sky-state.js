import {MathUtils, Vector4} from 'three';
import {createWeatherSystem} from '../../../src/weather/index.js';
import {COVER_BY_STATE} from '../../demo-flyby/weather-panel.js';
import {setFront} from '../../demo-flyby/weather.js';
import {eastAt} from '../navigation.js';
import {mistChance} from './regime.js';

const {smoothstep, clamp, damp} = MathUtils;
// Two sources describe the same sky: the June archive, read at the aircraft, or
// one of the library's weather presets, everywhere. Both end as preset weights,
// so fog, rain, gloom and light follow one path.
export const JUNE = 'june',
  FRONT = 'front';
// Each preset asks for one of the cloud arrangements of formations.js.
export const FORMATION_OF = Object.freeze({
  clear: 'scattered',
  'cloudy 1': 'scattered',
  'cloudy 2': 'scattered',
  'cloudy 3': 'mixed',
  overcast: 'closed',
  foggy: 'scattered',
  rainy: 'closed',
  stormy: 'mixed',
  snowy: 'closed',
});
const SECONDS = 6,
  READ_EVERY = 0.25,
  FOLLOW = 1.2;
// Rain in mm/h. The archive is an hourly mean over 50 km, showers inside it are stronger.
const RAIN = {start: 0.1, full: 2, storm: 4, severe: 8};

// Weights of the presets that resemble the archived conditions at one place.
export function juneWeights(c, sun, morning) {
  const stormy = smoothstep(c.rain, RAIN.storm, RAIN.severe),
    rainy = smoothstep(c.rain, RAIN.start, RAIN.full) * (1 - stormy),
    dry = 1 - rainy - stormy;
  const overcast = smoothstep(c.low, 0.8, 1) * dry,
    broken = smoothstep(c.low, 0.5, 0.75) * (dry - overcast);
  return {rainy, stormy, overcast, 'cloudy 3': broken, foggy: mistChance(c, sun, morning), snowy: 0};
}

export function createSkyState(atlas, states, localWeather) {
  const {weather} = createWeatherSystem({weather: {states, initial: 'cloudy 2', seed: 17}});
  const weights = Object.fromEntries(weather.names.map((n) => [n, 0])),
    front = new Vector4();
  const tweaks = {manual: false, cover: 40, rain: 1, gloom: 1};
  let source = JUNE,
    wait = 0,
    fresh = true,
    aim = {...weights};
  const sky = {
    tweaks,
    names: weather.names,
    weights,
    front,
    dusk: 0,
    rain: 0,
    storm: 0,
    // Local cloud amount from 0 to 1, or null to read the archive everywhere.
    amount: null,
    get source() {
      return source;
    },
    get formation() {
      return FORMATION_OF[source] ?? (source === JUNE ? 'weather' : 'scattered');
    },
    choose(next) {
      if (next !== JUNE && next !== FRONT && !weather.names.includes(next))
        throw Error('Unknown weather: ' + next);
      const instant = source === JUNE || source === FRONT;
      source = next;
      fresh = true;
      if (COVER_BY_STATE[next] !== undefined) {
        weather.transitionTo(next, {seconds: instant ? 0 : SECONDS});
        localWeather.transitionTo(next, {seconds: SECONDS});
      } else localWeather.transitionTo('cloudy 2', {seconds: SECONDS});
    },
    update(s, dt, sun) {
      if (COVER_BY_STATE[source] !== undefined) {
        weather.update(dt);
        Object.assign(weights, weather.weightsByName);
        sky.amount = weather.names.reduce((sum, n) => sum + weights[n] * COVER_BY_STATE[n], 0) / 100;
        sky.rain = clamp(weather.rain, 0, 1);
      } else {
        wait -= dt;
        if (fresh || wait <= 0) {
          wait = READ_EVERY;
          aim = juneWeights(atlas.explain(s.up), sun.dot(s.up), eastAt(s.up).dot(sun) > 0);
        }
        for (const n in weights)
          weights[n] = fresh ? (aim[n] ?? 0) : damp(weights[n], aim[n] ?? 0, 1 / FOLLOW, dt);
        fresh = false;
        sky.amount = null;
        sky.rain = clamp(weights.rainy * 0.65 + weights.stormy, 0, 1);
      }
      if (tweaks.manual) sky.amount = tweaks.cover / 100;
      sky.rain = clamp(sky.rain * tweaks.rain, 0, 1);
      sky.storm = weights.stormy;
      setFront(front, weights, true).multiplyScalar(tweaks.gloom);
    },
  };
  return sky;
}
