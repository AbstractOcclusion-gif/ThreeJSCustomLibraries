import {basePreset, mixtures} from './mixtures.js';
import {MathUtils, Vector3, Vector4} from 'three';
import {createWeatherSystem} from '../../../src/weather/index.js';
import {COVER_BY_STATE} from '../../demo-flyby/weather-panel.js';
import {setFront} from '../../demo-flyby/weather.js';
import {eastAt, northAt, RADIUS, REGION_CENTER} from '../navigation.js';
import {BOTTOM} from '../storm/field.js';
import {transitionOf, checkTransition, installTransition} from './preset-snapshot.js';
import {mistChance, snowShare} from './regime.js';

const {smoothstep, clamp, damp, lerp} = MathUtils;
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
// Cloud base in metres above the sea. Higher up the low band would run into the middle one.
const BASE = {lowest: 200, highest: 3000};
// The base belongs to the place below the aircraft. From orbit one value cannot
// serve the whole disc, and Collioure keeps the sky that Flyby 17 built for it.
const LIFT_KM = [18, 31],
  COAST_KM = [18, 52],
  JUMP_KM = 40;
// The distant march stops at the tallest archived cloud within its reach.
const REACH_KM = [90, 200],
  BEARINGS = 6;

// Weights of the presets that resemble the archived conditions at one place.
export function juneWeights(c, sun, morning) {
  const stormy = smoothstep(c.rain, RAIN.storm, RAIN.severe),
    rainy = smoothstep(c.rain, RAIN.start, RAIN.full) * (1 - stormy),
    dry = 1 - rainy - stormy;
  const overcast = smoothstep(c.low, 0.8, 1) * dry,
    broken = smoothstep(c.low, 0.5, 0.75) * (dry - overcast);
  const snowy = rainy * snowShare(c.temperature ?? Infinity);
  return {
    rainy: rainy - snowy,
    stormy,
    overcast,
    'cloudy 3': broken,
    foggy: mistChance(c, sun, morning),
    snowy,
  };
}

export function createSkyState(atlas, states, localWeather) {
  const {weather} = createWeatherSystem({weather: {states, initial: 'cloudy 2', seed: 17}});
  const weights = Object.fromEntries(weather.names.map((n) => [n, 0])),
    front = new Vector4();
  const tweaks = {
    manual: false,
    cover: 40,
    rain: 1,
    rainLock: false,
    rainValue: 0,
    gloom: 1,
    realBase: true,
    base: BOTTOM,
  };
  const names = [...weather.names, ...Object.keys(mixtures).filter(key => weather.names.includes(mixtures[key].base))];
  const seen = new Vector3();
  let restoring = null,
    resume = false;
  let source = JUNE,
    wait = 0,
    fresh = true,
    here = null,
    baseAnchor = null,
    baseUTC,
    anchoredBase,
    aim = {...weights};
  const probe = new Vector3();
  const share = (up) => 1 - clamp(atlas.regime(up)[3], 0, 0.9);
  function tallest(up) {
    const east = eastAt(up),
      north = northAt(up);
    let top = share(up);
    for (const km of REACH_KM)
      for (let k = 0; k < BEARINGS; k++) {
        const a = (2 * Math.PI * k) / BEARINGS;
        probe
          .copy(up)
          .addScaledVector(east, (Math.cos(a) * km) / RADIUS)
          .addScaledVector(north, (Math.sin(a) * km) / RADIUS);
        top = Math.max(top, share(probe.normalize()));
      }
    return top;
  }
  const sky = {
    tweaks,
    names,
    weights,
    front,
    dusk: 0,
    rain: 0,
    storm: 0,
    // Local cloud amount from 0 to 1, or null to read the archive everywhere.
    amount: null,
    get localLow() { return here?.low; },
    get dewSpreadC() { return source === JUNE ? here?.spread : undefined; },
    get source() {
      return source;
    },
    get formation() {
      return mixtures[source]?.formation ?? FORMATION_OF[source] ?? (source === JUNE ? 'weather' : 'scattered');
    },
    snapshot() {
      // Shore warmup can leave a rainy controller behind even in clear
      // archived weather. Only an explicit preset owns local transitions.
      const planet = transitionOf(weather);
      const local = names.includes(source)
        ? localWeather.target === basePreset(source)
          ? transitionOf(localWeather)
          : planet
        : null;
      return {source, locks: {...tweaks}, planet, local};
    },
    checkSnapshot(data) {
      checkTransition(data.planet, states);
      if (names.includes(data.source)) {
        checkTransition(data.local, states);
        if (basePreset(data.source) !== data.planet.target || basePreset(data.source) !== data.local.target)
          throw Error('Preset and transition disagree');
      } else if (data.local !== null) throw Error('Unexpected local preset');
    },
    restore(data, instant) {
      restoring = instant
        ? null
        : {elapsed: 0, weights: {...weights}, rain: sky.rain, amount: sky.amount, base: sky.base};
      source = data.source;
      Object.assign(tweaks, data.locks);
      installTransition(weather, data.planet);
      if (data.local) installTransition(localWeather, data.local);
      fresh = resume = true;
    },
    get replaying() {
      return !!atlas.clock?.replaying;
    },
    get restoring() {
      return !!restoring;
    },
    choose(next) {
      if (next !== JUNE && next !== FRONT && !names.includes(next)) throw Error('Unknown weather: ' + next);
      restoring = null;
      const instant = source === JUNE || source === FRONT;
      source = next;
      fresh = true;
      next = basePreset(next);
      if (COVER_BY_STATE[next] !== undefined) {
        weather.transitionTo(next, {seconds: instant ? 0 : SECONDS});
        localWeather.transitionTo(next, {seconds: SECONDS});
      } else localWeather.transitionTo('cloudy 2', {seconds: SECONDS});
    },
    // Metres above the sea, as drawn.
    base: BOTTOM,
    update(s, dt, sun, clockJump = false) {
      if (resume) {
        clockJump = true;
        resume = false;
      }
      wait -= dt;
      const jumped = clockJump || seen.distanceTo(s.up) * RADIUS > JUMP_KM;
      if (s.atlanticView || (s.marine57 && seen.distanceToSquared(s.up) > 1e-14) || jumped || fresh || wait <= 0) {
        wait = READ_EVERY;
        here = atlas.explain(s.up);
        aim = juneWeights(here, sun.dot(s.up), eastAt(s.up).dot(sun) > 0);
        // Keep heavy sub-freezing precipitation from reverting to liquid rain.
        if (atlas.uniforms.datedWeather?.value && aim.stormy) {
          const frozen = aim.stormy * snowShare(here.temperature);
          aim.snowy += frozen;
          aim.stormy -= frozen;
        }
        if (atlas.uniforms.meteo.value) atlas.uniforms.formationFrame.value.w = tallest(s.up);
      }
      seen.copy(s.up);
      const real = clamp(here.ground + here.above, BASE.lowest, BASE.highest),
        away = smoothstep(s.up.distanceTo(REGION_CENTER) * RADIUS, ...COAST_KM) * (1 - smoothstep(s.km, ...LIFT_KM)),
        base = s.storm || s.flybyPass ? BOTTOM : lerp(BOTTOM, tweaks.realBase ? real : tweaks.base, away);
      if (s.marine57 && tweaks.realBase) {
        // Use one ASL base across this 7 km transect. Even a small lift
        // evaluated at the moving eye displaces the entire sunset shadow.
        const anchor = s.marine57.anchor;
        const utc = atlas.clock.validUtcMs;
        if (anchor !== baseAnchor || baseUTC !== utc || clockJump || fresh) {
          const origin = atlas.explain(anchor);
          baseAnchor = anchor;
          baseUTC = utc;
          anchoredBase = clamp(origin.ground + origin.above, BASE.lowest, BASE.highest);
        }
        sky.base = anchoredBase;
      } else sky.base = jumped || s.atlanticView ? base : damp(sky.base, base, 1 / FOLLOW, dt);

      if (COVER_BY_STATE[basePreset(source)] !== undefined) {
        weather.update(dt);
        Object.assign(weights, weather.weightsByName);
        sky.amount = weather.names.reduce((sum, n) => sum + weights[n] * COVER_BY_STATE[n], 0) / 100;
        sky.rain = clamp(weather.rain, 0, 1);
        const mix = mixtures[source];
        if (mix) {
          const share = weights[mix.base];
          for (const n of weather.names)
            weights[n] += share * ((mix.weights[n] ?? 0) - Number(n === mix.base));
          sky.amount += share * (mix.cover - COVER_BY_STATE[mix.base]/100);
          sky.rain = lerp(sky.rain, mix.wet, share);
        }
      } else {
        for (const n in weights)
          weights[n] = fresh || clockJump || restoring ? (aim[n] ?? 0) : damp(weights[n], aim[n] ?? 0, 1 / FOLLOW, dt);
        sky.amount = null;
        sky.rain = clamp((weights.rainy + weights.snowy) * 0.65 + weights.stormy, 0, 1);
      }
      fresh = false;
      if (tweaks.manual) sky.amount = tweaks.cover / 100;
      sky.rain = tweaks.rainLock ? tweaks.rainValue : clamp(sky.rain * tweaks.rain, 0, 1);
      if (restoring) {
        const from = restoring;
        from.elapsed += dt;
        if (from.elapsed >= SECONDS) restoring = null;
        else {
          const t = smoothstep(from.elapsed, 0, SECONDS);
          const cover = here.low;
          if (from.amount != null || sky.amount != null)
            sky.amount = lerp(from.amount ?? cover, sky.amount ?? cover, t);
          sky.rain = lerp(from.rain, sky.rain, t);
          sky.base = lerp(from.base, base, t);
          for (const n in weights) weights[n] = lerp(from.weights[n], weights[n], t);
        }
      }
      atlas.uniforms.cloudLift.value = (sky.base - BOTTOM) / 1000;
      // Mixtures and replay blends use the same weights as the sky.
      // Archive coverage alone says nothing about surface wind.
      sky.presetWind = source === JUNE || source === FRONT ? null
        : weather.states.reduce((sum, state) => sum + weights[state.name] * state.wind, 0);
      sky.storm = weights.stormy;
      setFront(front, weights, true).multiplyScalar(tweaks.gloom);
    },
  };
  return sky;
}
