import {cellUniforms, updateCell, cellAt, rainAt} from './cell.js';
import {cloudMass} from './volume.js';
import {DataTexture, LinearFilter, LinearMipmapLinearFilter, RGFormat, MathUtils} from 'three';
import {loadPacked} from '../../demo-flyby/coast.js';
import {weatherPoint} from '../flight/weather-field.js';
import {CUMULUS_CUT, cloudColumns} from '../flight/cover.js';

export const SPAN = 1440000,
  GRID = 1536,
  BOTTOM = 520,
  LAYER = 2304;
// Flyby weather panel calibration for the 76% isosurface.
export const STORM_CUT = -181.63,
  STORM_DEPTH = 3840;
export const SEED_X = 1660,
  SEED_Z = -460;
const {smoothstep, lerp} = MathUtils;

export function regionalMap(bytes) {
  const data = new Uint8Array(bytes);
  if (data.length !== GRID * GRID * 2) throw Error('Incorrect Gulf of Lion weather map');
  const map = new DataTexture(data, GRID, GRID, RGFormat);
  map.magFilter = LinearFilter;
  map.minFilter = LinearMipmapLinearFilter;
  map.generateMipmaps = true;
  map.needsUpdate = true;
  return map;
}

// Sample texel centres like the shader. The local sample wraps only AFTER
// deformation. The regional layer is finite and fades out well before its edge.
export function readField({data, width}, channels, channel, u, v, repeat) {
  const x = u * width - 0.5,
    z = v * width - 0.5,
    i = Math.floor(x),
    j = Math.floor(z);
  const at = (k) => (repeat ? ((k % width) + width) % width : MathUtils.clamp(k, 0, width - 1));
  const a = at(i),
    b = at(i + 1);
  const row = (k) => {
    const offset = at(k) * width;
    return lerp(data[(offset + a) * channels + channel], data[(offset + b) * channels + channel], x - i);
  };
  return lerp(row(j), row(j + 1), z - j) / 255;
}
export function localStorm(region, columns, wind, x, z, height, out) {
  const east = x - wind.x,
    south = z - wind.y;
  const u = (east + SEED_X) / SPAN + 0.5,
    v = (south + SEED_Z) / SPAN + 0.5;
  const energy = readField(region, 2, 1, u, v, false);
  const band = readField(region, 2, 0, u, v, false);
  weatherPoint(out, east, south);
  const a = out.x / 8960 + 0.5,
    b = out.y / 8960 + 0.5;
  const cover = readField(columns, 4, 0, a, b, true);
  const top = readField(columns, 4, 2, a, b, true);
  out.cover = cover;
  out.energy = energy * band;
  // Wind-blown rain reaches beyond the opaque shaft. Keep the anvil dry above.
  out.rain =
    (0.18 + 0.82 * smoothstep(out.energy, 0.2, 0.78)) *
    (0.36 + 0.64 * cover) *
    band *
    (1 - smoothstep(height, BOTTOM, BOTTOM + Math.max(0.14, top) * STORM_DEPTH * 0.65));
  out.shade = smoothstep(out.energy, 0.11, 0.84) * (1 - smoothstep(height, 900, STORM_DEPTH + BOTTOM));
  return out;
}
export async function makeField(tower, wind) {
  const region = regionalMap(await loadPacked(new URL('../maps/gulf.gz', import.meta.url)));
  const storm = cloudColumns(tower, STORM_CUT),
    normal = cloudColumns(tower, CUMULUS_CUT);
  const out = {};
  const uniforms = {...cellUniforms(), stormMass: {value: cloudMass()}};
  let cell = null;
  let active = false,
    clock = 0;
  return {
    region,
    uniforms,
    get cell() {
      return cell;
    },
    get columns() {
      return active ? storm : normal;
    },
    get active() {
      return active;
    },
    restoreClock(seconds) { clock = seconds; },
    get clock() {
      return clock;
    },
    step(on, dt, age = null, lightning = false, flow = [0, 0]) {
      active = on;
      clock += dt;
      cell = on && age != null ? cellAt(age, lightning) : null;
      if (cell) {
        // 12 simulated seconds per second of flight. Drift is anchored
        // at the rain encounter, using the June bay wind in metres/s.
        const offset = (cell.age - 41) * 12;
        wind.set(SEED_X + flow[0] * offset, SEED_Z - flow[1] * offset);
        updateCell(uniforms, cell, wind);
        return;
      }
      updateCell(uniforms, null, wind);
      // A stationary coastal front with moving cells. Integrate exactly once,
      // even in the band where both renderers are on screen.
      const translation = 540 * Math.sin(clock / 86);
      wind.set(SEED_X + translation, SEED_Z + 210 * Math.sin(clock / 110));
    },
    sample(p) {
      if (!cell) return localStorm(region.image, storm.image, wind, p.x, p.z, p.y, out);
      const x = (p.x - wind.x) * 0.001,
        y = p.y * 0.001,
        z = (p.z - wind.y) * 0.001;
      const cover = cell.body * (1 - smoothstep(Math.hypot(x, z), 2, 5));
      out.rain = rainAt(cell, x, y, z);
      out.energy = cover * cell.rain;
      out.cover = cover;
      out.shade = cover * (1 - smoothstep(y, 0.5, cell.top));
      return out;
    },
    dispose() {
      uniforms.stormMass.value.dispose();
      region.dispose();
      storm.dispose();
      normal.dispose();
    },
  };
}
