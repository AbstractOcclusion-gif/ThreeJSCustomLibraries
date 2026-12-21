import {MathUtils} from 'three';
import {MIX} from '../sound/mixer.js';

export const channels = {
  master: ['Master', 0.79],
  music: ['Music', 0.44],
  sfx: ['Engine', MIX.sfx],
  wind: ['Wind', MIX.ambience],
  weather: ['Weather', 0.56],
  ocean: ['Ocean', 0.61],
};
const unit = (value) => MathUtils.clamp(value, 0, 1);

// Map normalized flight RPM to the recorded piston engine's cruise pitch.
// Keep wind on the wings even when the pilot cuts power in a dive.
export function flightMix(sim, air, weather, sea, nose, ground = 0) {
  const rpm = unit(sim.rpm);
  const speed = unit(sim.speed / 142);
  const gale = unit(weather.wind / 23);
  const gust = unit(0.34 * air.rough + 0.09 * Math.abs(air.force));
  const buffet = unit(0.94 * sim.buffet + gust * 0.64);
  const distance = Math.max(0, sim.pos.y);
  const near = Math.exp(-distance / 115) * (1 - MathUtils.smoothstep(ground, 0, 36));
  const rough = MathUtils.smoothstep(sea.combined, 1.5, 9);
  // Crossfade the two independent surf beds at constant power.
  const ocean = near * (0.1 + 0.29 * unit(sea.combined / 2.5) + 0.24 * rough);
  return {
    rate: 0.51 + 0.71 * rpm,
    engine: (0.38 + 0.25 * rpm) * (nose ? 1.06 : 1),
    engineHz: (nose ? 1850 : 2950) + rpm * 1750,
    slipstream: 0.085 + 0.3 * speed ** 2 + 0.1 * gale + 0.085 * gust,
    windHz: 1300 + 5200 * speed + 1600 * gust,
    buffet: 0.45 * buffet,
    rain: 0.4 * unit(weather.rain),
    waves: ocean * Math.sqrt(1 - rough),
    breakers: ocean * Math.sqrt(rough),
  };
}
