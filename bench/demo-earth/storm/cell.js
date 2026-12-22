import {MathUtils, Vector4} from 'three';

export const LIFE = 60;
export const BASE_KM = 0.52;
const flashes = [20.1, 25.8, 31, 36.2, 41.6, 46.5];
const {clamp, smoothstep} = MathUtils;

// A compressed, authored cell cycle superimposed on the 21 June background.
// All envelopes are functions of one scalar, including when seeking backwards.
export function cellAt(time, lightning = true) {
  const age = clamp(time, 0, LIFE);
  const ramp = (a, b) => smoothstep(age, a, b);
  const rise = ramp(2, 24);
  const decay = ramp(39, 59);
  const top = 2.3 + 8.45 * rise - 7.9 * decay;
  const body = (0.43 + 0.57 * ramp(0, 15)) * (1 - ramp(41, 60));
  const anvil = ramp(14, 32) * (1 - ramp(42, 60));
  const rain = ramp(17, 30) * (1 - ramp(46, 57));
  const phase = age < 14 ? 'GROWTH' : age < 23 ? 'TOWER' : age < 41 ? 'MATURE' : age < 55 ? 'DECAY' : 'CLEARING';
  let flash = 0;
  if (lightning)
    for (const t of flashes) {
      const d = age - t;
      flash = Math.max(flash, Math.exp(-Math.abs(d) * (d < 0 ? 14 : 4.7)));
    }
  return {age, top, body, anvil, rain, phase, flash: flash * rain};
}

export function cellUniforms() {
  return {cellShape: {value: new Vector4()}, cellMotion: {value: new Vector4(0, 0, -1, 0)}};
}
export function updateCell(uniforms, cell, wind) {
  const {cellShape, cellMotion} = uniforms;
  if (!cell) {
    cellMotion.value.set(0, 0, -1, 0);
    cellShape.value.setScalar(0);
    return;
  }
  cellShape.value.set(cell.top, cell.body, cell.anvil, cell.rain);
  cellMotion.value.set(wind.x * 0.001, wind.y * 0.001, cell.age, cell.flash);
}

// Distances in kilometres east, up and south from the simulated updraft.
// The rain footprint is shared with the curtain in the volume shader.
export const RAIN_RADIUS = 3.65,
  RAIN_TOP = 1.85;
export function rainAt(cell, x, y, z) {
  const r = Math.hypot(x + 0.38 * (RAIN_TOP - y), z * 0.89);
  return cell.rain * (1 - smoothstep(r, 1.35, RAIN_RADIUS)) * (1 - smoothstep(y, 0.5, RAIN_TOP));
}
