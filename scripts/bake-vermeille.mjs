// IGN BD TOPO field in Flyby coordinates (Lambert-93 metres east and south).
// Guide points select the through lane, including the direction around islands.
// They also span gaps where the nearest-segment field omits elevated roads.
import {readFileSync, writeFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {decodeCoast} from '../bench/demo-flyby/coast.js';
import {createRoadSampler} from '../bench/demo-flyby/networks.js';
import {gradeRoads} from '../bench/demo-flyby/road-grade.js';
import old from '../bench/demo-flyby/assets/drive-profile.json' with {type: 'json'};
const asset = (name) => new URL('../bench/demo-flyby/assets/' + name, import.meta.url);
const read = (name) => Uint8Array.from(gunzipSync(readFileSync(asset(name + '.gz')))).buffer;
const world = decodeCoast(read('collioure')),
  sample = createRoadSampler(read('networks'));
gradeRoads(world, sample);
const guide = [
  old.main[0].slice(0, 2),
  [620, 784],
  [635, 792],
  [654, 789],
  [681, 773],
  [699, 770],
  [718, 774],
  [735, 791],
  [744, 811],
  [747, 853],
  [755, 871],
  [777, 880],
  [790, 877],
  [810, 854],
  [840, 824],
  [872, 813],
  [895, 813],
  [1060, 838],
  [1150, 850],
  [1280, 843],
  [1350, 844],
  [1368, 846],
  [1372, 855],
  [1387, 864],
  [1465, 924],
  [1570, 986],
  [1652, 1033],
  [1662, 1044],
  [1661, 1078],
  [1669, 1091],
  [1808, 1177],
  [1837, 1231],
  [1860, 1281],
  [1857, 1316],
  // Quai and town centre. Take the west side of the small square.
  [1690, 1570],
  [1682, 1585],
  [1686, 1602],
  [1712, 1622],
  [1706, 1633],
  [1711, 1644],
  [1725, 1649],
  [1802, 1706],
  [1814, 1714],
  [1823, 1710],
  [1835, 1686],
  [1850, 1678],
  [1896, 1688],
  [1923, 1675],
  [1942, 1679],
  [1952, 1692],
  [1950, 1714],
  [1957, 1726],
  [1958, 1755],
  [1960, 1775],
  [2026, 1895],
  [2032, 1910],
  [2029, 1937],
  [2022, 1957],
  [2001, 1968],
  [1898, 1969],
  [1730, 1990],
  [1673, 1995],
  [1653, 1998],
  [1640, 2024],
  [1615, 2027],
  [1599, 2044],
  [1597, 2063],
  [1608, 2083],
  [1628, 2093],
  [1650, 2085],
  [1662, 2060],
  [1680, 2054],
  // D914 towards Paulilles.
  [1740, 2050],
  [1820, 2030],
  [1914, 2000],
  [1956, 1998],
  [1993, 2011],
  [2032, 2031],
  [2068, 2039],
  [2132, 2017],
  [2159, 2019],
  [2207, 2043],
  [2275, 2025],
  [2298, 2027],
  [2362, 2051],
  [2410, 2055],
  [2510, 2092],
  [2580, 2111],
  [2595, 2120],
  [2597, 2138],
  [2579, 2180],
  [2574, 2242],
  [2552, 2288],
  [2503, 2307],
  [2492, 2329],
  [2488, 2373],
  [2507, 2414],
  [2573, 2459],
  [2601, 2534],
  [2650, 2584],
  [2655, 2628],
  [2641, 2664],
  [2586, 2691],
  [2513, 2686],
  [2500, 2703],
  [2511, 2725],
  [2583, 2738],
  [2725, 2742],
  [2781, 2740],
  [2858, 2783],
  [2942, 2831],
  [2961, 2874],
  [2988, 3023],
  [2964, 3121],
  [2932, 3161],
  [2910, 3160],
  [2900, 3167],
  [2903, 3180],
  [2916, 3186],
  [2923, 3208],
  [2955, 3292],
  [2947, 3340],
  [2907, 3401],
  [2857, 3438],
  [2832, 3465],
  [2830, 3500],
  // Descent to the north end of the Banyuls waterfront.
  [2836, 3580],
  [2835, 3720],
  [2821, 3770],
  [2755, 3834],
  [2732, 3882],
  [2730, 3940],
  [2741, 3982],
  [2809, 4095],
  [2822, 4150],
  [2824, 4190],
  [2814, 4244],
  [2790, 4288],
  [2790, 4377],
  [2807, 4427],
  [2856, 4476],
  [2980, 4552],
  [3190, 4677],
  [3220, 4686],
  [3292, 4668],
  [3442, 4673],
  [3468, 4686],
  [3482, 4717],
  [3449, 4804],
  [3383, 4913],
  [3380, 4960],
  [3397, 4990],
  [3440, 4997],
  [3485, 4974],
  [3523, 4925],
  [3555, 4908],
  [3586, 4920],
  [3623, 4952],
  [3670, 4981],
  [3707, 4998],
];
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
function space(line, step) {
  const out = [line[0]];
  let left = step;
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1],
      b = line[i],
      d = dist(a, b);
    for (; left < d; left += step) out.push(a.map((x, j) => x + ((b[j] - x) * left) / d));
    left -= d;
  }
  if (dist(out.at(-1), line.at(-1)) < step * 0.48) out.pop();
  out.push(line.at(-1));
  return out;
}
function blur(values, radius) {
  return values.map((p, i) => {
    const sum = p.map(() => 0);
    let total = 0;
    for (let j = Math.max(0, i - radius); j <= Math.min(values.length - 1, i + radius); j++) {
      const weight = radius + 1 - Math.abs(j - i);
      values[j].forEach((v, k) => (sum[k] += weight * v));
      total += weight;
    }
    return sum.map((x) => x / total);
  });
}
let line = space(guide, 1);
for (let pass = 0; pass < 4; pass++) {
  const snapped = line.map(([x, z], i) => {
    const h = {},
      a = line[Math.max(0, i - 5)],
      b = line[Math.min(line.length - 1, i + 5)],
      d = dist(a, b);
    let point = [x, z],
      score = Infinity;
    for (let k = -10; k <= 10; k += 2) {
      if (
        !sample(x - (k * (b[1] - a[1])) / d, z + (k * (b[0] - a[0])) / d, h) ||
        h.rail ||
        h.level < 0.75 ||
        h.half < 1.6
      )
        continue;
      const err = Math.hypot(h.x - x, h.z - z) + (1 - h.level) * 17;
      if (err < score && err < (pass ? 4 : 11)) {
        score = err;
        point = [h.x, h.z];
      }
    }
    return point;
  });
  line = space(blur(snapped, pass === 3 ? 6 : 5), 1);
  line[0] = guide[0];
  line[line.length - 1] = guide.at(-1);
}
// Smooth roundabout approaches before tessellation. Keep the shared
// D02 endpoint fixed. Leave enough curve radius for the outside tyre.
for (let pass = 0; pass < 2; pass++) {
  const gentle = blur(line, 12);
  line = line.map((v, i) =>
    i < 13 || i > line.length - 14
      ? v.map((u, k) => u + ((gentle[i][k] - u) * Math.min(i, line.length - 1 - i)) / 14)
      : gentle[i],
  );
}
const final = blur(line, 13);
const stations = space(
  line.map((p, i) => (p[0] > 2890 && p[0] < 2940 && p[1] > 3140 && p[1] < 3200 ? final[i] : p)),
  3.8,
);
const packed = stations.map(([x, z], i) => {
  const h = {};
  const ok = sample(x, z, h) && !h.rail && h.level >= 0.75 && h.distance < 5;
  const w = ok ? Math.max(2.4, Math.min(3.5, h.half)) : 3;
  return [x, z, world.heightAt(x, z), w];
});
const smooth = blur(packed, 6),
  width = blur(packed, 3);
const strip = packed.map(([x, z], i) => [x, z, Math.max(2.3, smooth[i][2] + 0.16), width[i][3]]);
// Suppress the terrain steps where the road cuts across a ridge.
// Constrain the longitudinal slope in both directions before filtering.
strip[0] = old.main[0];
for (let step = 0; step < 2; step++) {
  for (let i = 1; i < strip.length; i++) {
    const a = strip[i - 1],
      b = strip[i],
      limit = 0.115 * dist(a, b);
    b[2] = Math.min(b[2], a[2] + limit);
  }
  strip.reverse();
}
const grade = blur(strip, 5);
for (let i = 1; i < strip.length; i++) {
  const p = strip[i],
    t = Math.min(1, i / 9);
  p[2] = (1 - t) * (old.main[0][2] + 0.035 * i) + t * grade[i][2];
  p[3] = (1 - t) * old.main[0][3] + t * p[3];
}

const round = (n) => Math.round(n * 1000) / 1000;
const result = strip.slice(1).map((p) => p.map(round));

console.log('Vermeille stations', result.length);

// Quayside branch from the east basin back to the small square.
// The seven shared vertices of the mouth span a 23 m arc.
const fork = result.findIndex(([x, z]) => Math.hypot(x - 1709.95, z - 1632.59) < 1);
if (fork < 2) throw Error('Check Port-Vendres fork against the new alignment');

// Reduce the cross slope through the turning apron so the kerb opening
// and the first section of the side road meet at the same elevation.
for (let j = -9; j <= 9; j++) {
  const p = result[fork + j];
  const t = Math.min(1, Math.max(0, (Math.abs(j) - 2) / 7));
  p[2] = round(result[fork][2] + (p[2] - result[fork][2]) * (0.12 + 0.88 * t * t * (3 - 2 * t)));
}
writeFileSync(asset('vermeille.json'), JSON.stringify(result) + '\n');
const pier = space(
  blur(
    space(
      [
        [2020, 1515],
        [1995, 1517],
        [1950, 1524],
        [1898, 1545],
        [1880, 1565],
        [1823, 1643],
        [1805, 1667],
        [1790, 1673],
        [1782, 1670],
        [1756, 1653],
        [1739, 1640],
        [1727, 1634],
        [1714, 1632],
      ],
      1,
    ),
    5,
  ),
  3,
);
const wharf = pier.map(([x, z], i) => {
  const h = {};
  if (i > 2 && i < pier.length - 6 && sample(x, z, h) && h.level >= 0.75 && !h.rail && h.distance < 4) {
    x = h.x;
    z = h.z;
  }
  return [x, z, Math.max(2.4, world.heightAt(x, z) + 0.16), 2.6];
});
const dock = blur(wharf, 2);
const lip = result[fork][2] - 0.06;
dock.forEach((v, i) => {
  const t = Math.max(0, Math.min(1, 1 - (dock.length - 3 - i) / 13));
  v[2] = v[2] * (1 - t) + lip * t;
});
writeFileSync(asset('quay.json'), JSON.stringify({fork, points: dock.map((p) => p.map(round))}) + '\n');
