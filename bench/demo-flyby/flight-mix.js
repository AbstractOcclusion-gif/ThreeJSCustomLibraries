import {MathUtils} from 'three';
import {MIX} from '../sound/mixer.js';

export const channels = {
  master: ['Master', MIX.master],
  music: ['Music', 0.39],
  sfx: ['Engine', MIX.sfx],
  wind: ['Wind', MIX.ambience],
  weather: ['Weather', 0.63],
  ocean: ['Ocean', 0.68],
};
const unit = (value) => MathUtils.clamp(value, 0, 1);

// Map normalized flight RPM to the recorded piston engine's cruise pitch.
// Keep wind on the wings even when the pilot cuts power in a dive.
export function flightMix(sim, air, weather, sea, nose) {
  const rpm = unit(sim.rpm);
  const speed = unit(sim.speed / 142);
  const gale = unit(weather.wind / 23);
  const gust = unit(0.34 * air.rough + 0.09 * Math.abs(air.force));
  const buffet = unit(0.94 * sim.buffet + gust * 0.64);
  const distance = Math.max(0, sim.pos.y);
  const near = Math.exp(-distance / 115);
  const rough = MathUtils.smoothstep(sea.combined, 1.5, 9);
  return {
    rate: 0.51 + 0.71 * rpm,
    engine: (0.25 + 0.41 * rpm) * (nose ? 1.14 : 1),
    engineHz: (nose ? 1850 : 2950) + rpm * 1750,
    slipstream: 0.035 + 0.38 * speed ** 2 + 0.13 * gale + 0.12 * gust,
    windHz: 1300 + 5200 * speed + 1600 * gust,
    buffet: 0.56 * buffet,
    rain: 0.45 * unit(weather.rain),
    waves: near * (0.1 + 0.34 * unit(sea.combined / 2.5)) * (1 - rough),
    breakers: near * 0.84 * rough,
  };
}
