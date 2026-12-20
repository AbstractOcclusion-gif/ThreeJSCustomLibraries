// Optional flight volume. One instance per view, owned and disposed by its caller.
// The grid is X/Z/height. RGB stores distance, sky access and daylight. A is sunset light.
import * as THREE from 'three';
import {CUMULUS_MARCH, MARCH_RANGE} from './cumulus-march.js';
export const CUMULUS_LIGHTS = Object.freeze({
  daylight: Object.freeze({auto: false, maxElevation: 65, hour: 15.7, noonAzimuth: 100}),
  sunset: Object.freeze({auto: false, maxElevation: 65, hour: 17.55, noonAzimuth: 140}),
});
const FIELD = [224, 224, 72],
  FLOW = [48, 48, 48];
const MODES = {eco: 0, auto: 2, fine: 5};
// Cloud resolution along each axis, steps per ray and suggested host pixel budget.
const TIERS = [
  [0.21, 34, 560000],
  [0.27, 38, 730000],
  [0.34, 44, 900000],
  [0.41, 48, 900000],
  [0.5, 56, 900000],
  [0.62, 64, 900000],
].map(([share, steps, pixels]) => Object.freeze({share, steps, pixels}));
const FPS = {urgent: 19, low: 27, high: 39, slowWindows: 2, fastWindows: 3};

// Call sample once per second with measured FPS. Ignore the first window after resizing.
export function createFlightBudget(initial = 'auto') {
  let level, mode, slow, fast, warming;
  function select(index) {
    level = index;
    slow = fast = 0;
    warming = true;
  }
  function setMode(name) {
    if (!Object.hasOwn(MODES, name)) throw Error('Unknown flight mode: ' + name);
    mode = name;
    select(MODES[name]);
  }
  setMode(initial);
  return {
    setMode,
    get mode() {
      return mode;
    },
    get tier() {
      return TIERS[level];
    },
    sample(fps) {
      if (mode !== 'auto' || !Number.isFinite(fps) || fps <= 0) return false;
      if (warming) {
        warming = false;
        return false;
      }
      slow = fps < FPS.low ? slow + 1 : 0;
      fast = fps > FPS.high ? fast + 1 : 0;
      if ((slow >= FPS.slowWindows || fps < FPS.urgent) && level > 0) select(level - 1);
      else if (fast >= FPS.fastWindows && level < TIERS.length - 1) select(level + 1);
      else return false;
      return true;
    },
  };
}
async function readGrid(url, dims, fetch, signal) {
  const res = await fetch(url, {signal});
  if (!res.ok) throw Error('Cloud grid ' + res.status + ': ' + url);
  let bytes = new Uint8Array(await res.arrayBuffer());
  const expected = dims.reduce((n, d) => n * d, 4);
  // Some static hosts already decoded the gzip content.
  if (bytes.length !== expected && bytes[0] === 31 && bytes[1] === 139) {
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
    bytes = new Uint8Array(await new Response(stream).arrayBuffer());
  }
  if (bytes.length !== expected) throw Error('Invalid cloud grid size: ' + url);
  return bytes;
}
function texture(data, dims, verticalWrap) {
  const grid = new THREE.Data3DTexture(data, ...dims);
  grid.format = THREE.RGBAFormat;
  grid.minFilter = grid.magFilter = THREE.LinearFilter;
  grid.wrapS = grid.wrapT = THREE.RepeatWrapping;
  grid.wrapR = verticalWrap ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  grid.needsUpdate = true;
  return grid;
}
export async function loadCumulus({
  fieldUrl = new URL('../../../assets/weather/cumulus/light.rgba.gz', import.meta.url).href,
  flowUrl = new URL('../../../assets/weather/cumulus/flow.rgba', import.meta.url).href,
  fetch = globalThis.fetch,
  signal,
  mode = 'auto',
} = {}) {
  const budget = createFlightBudget(mode);
  signal?.throwIfAborted();
  const [field, flow] = await Promise.all([
    readGrid(fieldUrl, FIELD, fetch, signal),
    readGrid(flowUrl, FLOW, fetch, signal),
  ]);
  signal?.throwIfAborted();
  const tower = texture(field, FIELD, false),
    eddy = texture(flow, FLOW, true);
  const uniforms = {tower: {value: tower}, eddy: {value: eddy}, elapsed: {value: 0}, dusk: {value: 0}};
  const horizon = {value: new THREE.Color(0.47, 0.697, 1.04)};
  let disposed = false,
    revision = 0;
  return {
    budget,
    uniforms,
    horizon,
    maxDistance: MARCH_RANGE,
    fragmentShader: CUMULUS_MARCH,
    size: new THREE.Vector2(),
    turbulence: true,
    get revision() {
      return revision;
    },
    resetHistory() {
      revision++;
    },
    setLight(name, day) {
      if (!Object.hasOwn(CUMULUS_LIGHTS, name)) throw Error('Unknown cumulus light: ' + name);
      day.configure(CUMULUS_LIGHTS[name]);
      uniforms.dusk.value = Number(name === 'sunset');
      if (uniforms.dusk.value) horizon.value.setRGB(0.96, 0.41, 0.26);
      else horizon.value.setRGB(0.47, 0.697, 1.04);
      revision++;
    },
    update(dt) {
      if (disposed) throw Error('Cumulus volume is disposed');
      if (this.turbulence) uniforms.elapsed.value += dt;
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      tower.dispose();
      eddy.dispose();
    },
  };
}
