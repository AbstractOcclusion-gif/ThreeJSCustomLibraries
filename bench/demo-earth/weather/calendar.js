import {gunzipSync} from 'three/addons/libs/fflate.module.js';
import {readAir} from './air.js';
import {MIDNIGHT, WEATHER_DAYS} from './source-time.js';

// Same six times and face orientations as June. Keep the four extra days
// compressed. Only the selected day occupies the shared GPU array.
const FACES = 6, SLOTS = 6, N = 193, S = 96, C = 97;
const SLAB = N*N*4, FIELD = C*C*4, FLOW = S*S*4, COUNT = FACES*SLOTS;
const urls = [
  () => new URL('../maps/2024-01-11.gz', import.meta.url),
  () => new URL('../maps/2024-03-20.gz', import.meta.url),
  () => new URL('../maps/2024-09-18.gz', import.meta.url),
  () => new URL('../maps/2024-12-21.gz', import.meta.url),
];

export async function loadCalendar() {
  const packed = await Promise.all(urls.map(async url => {
    const response = await fetch(url());
    if (!response.ok) throw Error('Weather archive unavailable');
    const bytes = new Uint8Array(await response.arrayBuffer());
    return bytes;
  }));
  return (day, target) => {
    const index = WEATHER_DAYS.indexOf(day);
    if (day === MIDNIGHT || index < 0) throw Error('Unknown weather day');
    // A server can apply Content-Encoding even to an already gzipped asset.
    const file = packed[index];
    const raw = file[0] === 31 && file[1] === 139 ? gunzipSync(file) : file;
    const air = readAir(raw.slice(COUNT * (FIELD + 3*FLOW)), C);
    // Expand 97 nodes onto the existing 193 texel grid without changing
    // corners, edge samples or downstream texture and shader contracts.
    for (let face = 0; face < COUNT; face++) {
      const start = face*SLAB;
      for (let j = 0; j < C; j++) {
        const row = start + j*2*N*4, src = face*FIELD+j*C*4;
        for (let i = 0; i < C; i++) {
          const at = row+i*8, k = src+i*4;
          for (let c = 0; c < 4; c++) {
            target[at+c] = raw[k+c];
            if (i) target[at+c-4] = (raw[k+c-4]+raw[k+c]+1)>>1;
          }
        }
        if (j) for (let i = row; i < row+4*N; i++)
          target[i-4*N] = (target[i-8*N]+target[i]+1)>>1;
      }
      for (let group = 0; group < 3; group++) {
        const k = COUNT*FIELD + (face%6 + 6*group + Math.floor(face/6)*18)*FLOW;
        const to = (COUNT+face)*SLAB + 4*(group === 2 ? S*N : group*S);
        for (let j = 0; j < S; j++) {
          const at = k + 4*j*S;
          target.set(raw.subarray(at, at+4*S), to+4*j*N);
        }
      }
    }
    return air;
  };
}
