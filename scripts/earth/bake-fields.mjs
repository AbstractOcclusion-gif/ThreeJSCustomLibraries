// InvestorsJourney RoadField segment projection + WaterNetwork downstream
// distance. Bake in metres and store one north-first image for both engines.
import {readFileSync, writeFileSync} from 'node:fs';
import {gzipSync} from 'node:zlib';
const N = 2048,
  step = 8000 / N,
  count = N * N;
const flowDistance = new Float32Array(count).fill(22);
const road = new Float32Array(count).fill(5),
  river = road.slice();
const rgba = new Uint8ClampedArray(count * 4);
const encode = (d) => Math.round((d + 10) * 17);
const index = (x) => Math.max(0, Math.min(N - 1, Math.floor((x + 4000) / step)));
const coord = (i) => (i + 0.5) * step - 4000;
const TAU = Math.PI * 2;
const features = JSON.parse(readFileSync('strokes.json', 'utf8'));
for (const feature of features) {
  const {surface, points, widthM} = feature;
  const seasonal = surface === 'grass',
    wet = surface === 'dirt' || seasonal;
  const edge = wet ? river : road;
  const h = widthM / 2,
    reach = h + 5 + step;
  let run = 0;
  for (let s = 1; s < points.length; s++) {
    const [ax, az] = points[s - 1],
      [bx, bz] = points[s],
      dx = bx - ax,
      dz = bz - az,
      len = Math.hypot(dx, dz);
    if (!len) continue;
    const i0 = index(Math.min(ax, bx) - reach),
      i1 = index(Math.max(ax, bx) + reach);
    const j0 = index(Math.min(az, bz) - reach),
      j1 = index(Math.max(az, bz) + reach);
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) {
        const k = j * N + i,
          x = coord(i) - ax,
          z = coord(j) - az;
        const t = Math.max(0, Math.min(1, (x * dx + z * dz) / (len * len)));
        const d = Math.hypot(x - dx * t, z - dz * t) - h;
        if (!feature.virtual && d < edge[k]) edge[k] = d;
        if (d >= flowDistance[k]) continue;
        if (wet) {
          flowDistance[k] = d;
          const phase = ((run + len * t) * TAU) / 48;
          rgba[4 * k + 2] = 128 + Math.cos(phase) * (seasonal ? 34 : 126);
          rgba[4 * k + 3] = 128 + Math.sin(phase) * (seasonal ? 34 : 126);
        }
      }
    run += len;
  }
}
for (let i = 0; i < count; i++) {
  rgba[i * 4] = encode(road[i]);
  rgba[i * 4 + 1] = encode(river[i]);
  if (flowDistance[i] >= 22) rgba[i * 4 + 2] = rgba[i * 4 + 3] = 128;
}
writeFileSync(
  new URL('../../bench/demo-earth/maps/networks.gz', import.meta.url),
  gzipSync(rgba, {level: 9, mtime: 0}),
);
