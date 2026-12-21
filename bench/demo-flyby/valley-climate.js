import {DataTexture, LinearFilter, MathUtils, Vector4} from 'three';
import {REGION} from './coast.js';

const {clamp, smoothstep, lerp} = MathUtils;
export const GRID = 512,
  PITCH = REGION / GRID;
const ceiling = 510;

// Relative humidity at the weather state's reference temperature. The
// underlying weather adapter supplies temperature and wind, but no humidity.
// These are editable scene presets, not measured conditions in Collioure.
const moisture = {
  clear: 77,
  'cloudy 1': 82,
  'cloudy 2': 85,
  'cloudy 3': 88,
  overcast: 91,
  rainy: 96,
  stormy: 94,
  foggy: 99,
  snowy: 90,
};
export const newClimate = () => ({humidity: null, offset: 0, forcing: new Vector4(), possible: false});

// Invert the liquid-water saturation curve at fixed vapour pressure.
// https://www.weather.gov/media/epz/wxcalc/rhTdFromWetBulb.pdf
const vapour = (t) => (17.67 * t) / (243.5 + t);
export function dewPoint(t, rh) {
  const v = vapour(t) + Math.log(clamp(rh, 1, 100) / 100);
  return (243.5 * v) / (17.67 - v);
}

export function updateClimate(state, weather, day) {
  const w = weather.weightsByName;
  let humidity = 0;
  for (const key in moisture) humidity += moisture[key] * (w[key] || 0);
  const ref = weather.temperature;
  const rh = state.humidity ?? humidity;
  const dew = dewPoint(ref, rh);
  const hour = day.hour;
  // The heat released overnight is greatest just before sunrise. Use clock
  // time instead of a simulation accumulator so time jumps are reversible.
  const night = hour < 12 ? hour + 24 : hour;
  const darkness = 0.21 * smoothstep(night, 18, 24) + 0.79 * smoothstep(night, 28.2, 30.18);
  const sun = clamp(day.sunDir.y, 0, 1);
  const wet = (w.foggy || 0) + 0.58 * (w.rainy || 0) + 0.42 * (w.stormy || 0);
  const mixing = smoothstep(weather.wind, 4, 19);
  const cooling = darkness * (hour > 12 ? 1 : 1 - smoothstep(hour, 6.6, 10.6)) * (1 - 0.83 * mixing);
  const heating = smoothstep(sun, 0.075, 0.8) * (1 - 0.86 * wet - 0.36 * (w.overcast || 0));
  const air = ref + state.offset - 1.6 * cooling + 3.1 * heating;
  state.air = air;
  state.dew = Math.min(air, dew);
  state.referenceRH = rh;
  state.rh = clamp(100 * Math.exp(vapour(dew) - vapour(air)), 0, 100);
  // At each terrain sample subtract local cooling and add direct heating.
  // Only morning sun uses the baked eastern horizon.
  const deficit = air - dew + mixing * 1.35 - wet * 1.38;
  const cold = 4.8 * cooling;
  state.forcing.set(deficit, cold, 4.1 * heating, hour < 12 ? sun : smoothstep(sun, 0, 0.2));
  state.possible = cold - deficit > -1.05;
  return state;
}

// One terrain bake for the entire TerraSketch region. No catchment centres,
// radii or named zones. Opposing high ground distinguishes a valley from a
// tilted plane. The wider ring detects broad floors and sheltered inlets.
export function bakeValleys(ground) {
  const count = GRID * GRID,
    h = new Float32Array(count),
    bytes = new Uint8ClampedArray(count * 4);
  const world = (i) => (i + 0.5) * PITCH - REGION * 0.5;
  for (let z = 0; z < GRID; z++) for (let x = 0; x < GRID; x++) h[z * GRID + x] = ground(world(x), world(z));
  const at = (i) => Math.max(0, h[i]);
  const border = 24;
  const axes = [1, GRID, GRID + 1, GRID - 1];
  for (let z = border; z < GRID - border; z++)
    for (let x = border; x < GRID - border; x++) {
      const i = x + z * GRID,
        y = at(i),
        j = i * 4;
      bytes[j + 3] = y / 2;
      if (y >= 430) continue;
      let walls = 0,
        bowl = 0,
        coast = 0;
      for (let k = 0; k < 4; k++) {
        const step = axes[k];
        const a = at(i + step * 6),
          b = at(i - step * 6),
          c = at(i + step * 17),
          d = at(i - step * 17);
        const paired = Math.max(Math.min(a, b), 0.76 * Math.min(c, d) + 0.24 * y) - y;
        walls = Math.max(walls, paired);
        bowl += 0.65 * (a + b) + 0.35 * (c + d);
        coast += Number(a > 0) + Number(b > 0) + Number(c > 0) + Number(d > 0);
      }
      const sea = h[i] <= 0;
      const relief = bowl / 8 - y;
      const slope = Math.hypot(at(i + 1) - at(i - 1), at(i + GRID) - at(i - GRID)) / (2 * PITCH);
      const concave = smoothstep(relief, 1, 56),
        enclosed = smoothstep(walls, 5, 95);
      const pocket = (0.54 * enclosed + 0.46 * concave) * (1 - smoothstep(slope, 0.16, 0.48));
      // Coastal moisture requires water as well as land. Flat farmland
      // at low elevation should not look like the open mouth of a bay.
      const marine = smoothstep(coast, 0, 4) * (sea ? 1 : smoothstep(16 - coast, 0, 3)) * (0.7 + 0.24 * concave);
      const edge = smoothstep(Math.min(x, z, GRID - 1 - x, GRID - 1 - z) - border, 0, 9);
      const strength =
        (sea ? marine : Math.max(pocket, marine * 0.77 * (1 - smoothstep(y, 2, 48)))) *
        edge *
        (1 - smoothstep(y, 310, 430));
      // Height is a blend of the surrounding rim and the floor. Avoid draping
      // a fixed depth of fog over every slope.
      const level = sea ? 28 + 54 * strength : y + 19 + Math.min(113, Math.max(0, relief) * 0.58 + strength * 64);
      // Approximate the horizon along the low morning sun's path on Flyby's
      // fixed day arc. Stored as sine of elevation for a cheap shadow test.
      let horizon = 0;
      for (let r = 2; r <= 24; r *= 2) {
        const rise = at(i + r * GRID + Math.round(0.59 * r)) - y;
        horizon = Math.max(horizon, rise / (r * PITCH * 1.16));
      }
      bytes[j] = 255 * strength;
      bytes[j + 1] = Math.min(445, level) / 2;
      bytes[j + 2] = (255 * horizon) / Math.sqrt(1 + horizon * horizon);
    }
  // Soften the discrete shoreline and narrow breaks between nearby low
  // cells. Keep the floor and horizon intact. Reuse the height scratchpad.
  for (let i = 0; i < count; i++) h[i] = bytes[4 * i];
  for (let i = GRID + 1; i < count - GRID - 1; i++) {
    if (h[i] > 0) bytes[i * 4] = 0.64 * h[i] + 0.09 * (h[i - GRID] + h[i + GRID] + h[i - 1] + h[i + 1]);
  }
  const map = new DataTexture(new Uint8Array(bytes.buffer), GRID, GRID);
  map.minFilter = map.magFilter = LinearFilter;
  map.needsUpdate = true;
  return map;
}

// Match bilinear texture coordinates and the shader's saturation test for
// near-aircraft attenuation. The noisy 3D boundary stays on the GPU.
export function localMist(texture, eye, forcing, base, fall) {
  const u = eye.x / PITCH + GRID / 2 - 0.5,
    v = eye.z / PITCH + GRID / 2 - 0.5;
  if (u < 0 || v < 0 || u >= GRID - 1 || v >= GRID - 1) return 0;
  const x = Math.floor(u),
    z = Math.floor(v),
    offset = (z * GRID + x) * 4;
  const bytes = texture.image.data;
  function fetch(c) {
    const k = offset + c,
      row = k + GRID * 4;
    return lerp(lerp(bytes[k], bytes[k + 4], u - x), lerp(bytes[row], bytes[row + 4], u - x), v - z) / 255;
  }
  const capacity = fetch(0);
  const exposure = smoothstep(forcing.w - fetch(2), -0.02, 0.13);
  const margin = forcing.y * (0.24 + 0.76 * capacity) - forcing.x - forcing.z * exposure;
  const liquid = smoothstep(margin, -1.05, 1.18);
  const top = clamp(lerp(fetch(3), fetch(1), 0.2 + 0.8 * liquid) * ceiling + base - 7 + (fall - 48) * 0.7, -400, 445);
  return capacity * liquid * (1 - smoothstep(eye.y, top - fall, top + fall * 0.3)) * (1 - smoothstep(eye.y, 448, 510));
}
