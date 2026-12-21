import {DataTexture, LinearFilter, MathUtils, Vector3} from 'three';
const {smoothstep, clamp} = MathUtils;
export const SIDE = 256,
  CELL = 24,
  LEFT = -4096,
  NORTH = -1600;
export const ZONES = [
  {name: 'Upper valley', x: -2750, z: 2110, rx: 1010, rz: 1550, level: 196},
  {name: 'Lower valley', x: -900, z: 1130, rx: 1040, rz: 1480, level: 109},
  {name: 'Sea inlet', x: 775, z: -185, rx: 1240, rz: 665, level: 59},
];
const cellIndex = (x, z) => Math.floor((x - LEFT) / CELL) + SIDE * Math.floor((z - NORTH) / CELL);

// Each seed floods only the connected part of its catchment under the
// specified elevation. The grid never follows the eye or the wind.
export function bakeZones(ground) {
  const count = SIDE * SIDE;
  const h = new Float32Array(count);
  const bytes = new Uint8ClampedArray(count * 4);
  const queue = new Int32Array(count);
  const at = (i) => [((i % SIDE) + 0.5) * CELL + LEFT, (Math.floor(i / SIDE) + 0.5) * CELL + NORTH];
  for (let i = 0; i < count; i++) {
    h[i] = Math.max(0, ground(...at(i)));
    bytes[i * 4 + 3] = h[i];
  }
  ZONES.forEach(({x, z, rx, rz, level}, channel) => {
    const seen = new Uint8Array(count);
    let start = 0,
      end = 0;
    function enter(i) {
      if (i < 0 || i >= count || seen[i]) return;
      seen[i] = 1;
      if (h[i] >= level) return;
      const [u, v] = at(i);
      const r = ((u - x) / rx) ** 2 + ((v - z) / rz) ** 2;
      if (r >= 1) return;
      const edge = 1 - smoothstep(r, 0.24, 1);
      const rim = ground(u - 144, v) + ground(u + 144, v) + ground(u, v - 144) + ground(u, v + 144);
      const shelter = smoothstep(rim * 0.25 - h[i], 0, 46);
      const depth = smoothstep(level - h[i], 0, level * 0.46);
      bytes[i * 4 + channel] = 255 * edge * depth * (channel === 2 ? 1 : 0.72 + 0.28 * shelter);
      queue[end++] = i;
    }
    enter(cellIndex(x, z));
    while (start < end) {
      const i = queue[start++];
      if (i % SIDE) enter(i - 1);
      if (i % SIDE < SIDE - 1) enter(i + 1);
      enter(i - SIDE);
      enter(i + SIDE);
    }
  });
  const map = new DataTexture(new Uint8Array(bytes.buffer), SIDE, SIDE);
  map.minFilter = map.magFilter = LinearFilter;
  map.needsUpdate = true;
  return map;
}

export function zoneStrength(texture, eye, mask, base, falloff) {
  const {x, y, z} = eye;
  if (x < LEFT || x >= LEFT + CELL * SIDE || z < NORTH || z >= NORTH + CELL * SIDE) return 0;
  // Use the same cell centres and filtering as the cloud pass for the
  // foreground approximation. A nearest lookup would pop every 24 m.
  const u = clamp((x - LEFT) / CELL - 0.5, 0, SIDE - 1),
    v = clamp((z - NORTH) / CELL - 0.5, 0, SIDE - 1);
  const a = Math.floor(u),
    b = Math.floor(v),
    fx = u - a,
    fz = v - b;
  const k = 4 * (a + b * SIDE),
    dx = a < SIDE - 1 ? 4 : 0,
    dz = b < SIDE - 1 ? 4 * SIDE : 0;
  const bytes = texture.image.data;
  let amount = 0;
  for (let i = 0; i < 3; i++) {
    const top = ZONES[i].level + base - 7 + (falloff - 48) * 0.7;
    const upper = MathUtils.lerp(bytes[k + i], bytes[k + i + dx], fx);
    const lower = MathUtils.lerp(bytes[k + i + dz], bytes[k + i + dz + dx], fx);
    const density = (MathUtils.lerp(upper, lower, fz) / 255) * mask.getComponent(i);
    amount += density * (1 - smoothstep(y, top - falloff, top + falloff * 0.3));
  }
  return clamp(amount, 0, 1);
}
export function zoneUniforms() {
  return {
    zoneMap: {value: null},
    zoneMask: {value: new Vector3(1, 1, 1)},
    zoneSteps: {value: 0},
    zoneSigma: {value: 0},
  };
}
