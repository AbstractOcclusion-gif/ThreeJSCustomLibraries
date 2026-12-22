import fs from 'node:fs';
import {indexPack} from '../../../bench/demo-earth/survey/format.js';
import {decodePage, key} from '../../../bench/demo-earth/horizon/format.js';
import {horizonField, sweep} from '../../../bench/demo-earth/horizon/field.js';
import {routes} from '../../../bench/demo-earth/horizon/route.js';
import {nav} from '../../../bench/demo-earth/navigation.js';
const root = process.argv[2];
const pack = await indexPack(new Blob([fs.readFileSync(root + '/Thore-Horizon.earthpack')]));
const core = horizonField(pack.m.horizon),
  pages = core.pages;
let edge = 0,
  peak = 0,
  slopes = 0,
  decoded = [];
for (const row of pack.m.horizon.pages) {
  const a = await decodePage(pack.file, pack.start, row, false);
  pages.set(key(a.x, a.z), {x: a.x, z: a.z, ground: a.ground, safety: a.safety, topo: a.topo});
  decoded.push([a.x, a.z, a.parts, a.trees.length / 6, row[3], a.readMs, a.decodeMs]);
}
for (const p of pages.values())
  for (const [dx, dz] of [
    [1, 0],
    [0, 1],
  ]) {
    const q = pages.get(key(p.x + dx, p.z + dz));
    if (!q) continue;
    edge++;
    for (let i = 0; i < 257; i++) {
      const j = dx ? i * 257 : i,
        k = j + (dx ? 256 : 256 * 257);
      peak = Math.max(peak, Math.abs(p.ground[k] - q.ground[j]) / 32);
      for (const offset of [2, 3])
        slopes = Math.max(slopes, Math.abs(p.topo[4 * k + offset] - q.topo[4 * j + offset]));
    }
  }
console.log({edge, peak, slopes});
let paths = {};
for (const name of ['full', 'boundary', 'saint']) {
  const [fn, start, end] = routes[name],
    s = nav(),
    rows = [];
  let agl = Infinity,
    margin = Infinity,
    correction = 0,
    dist = 0,
    maxSpeed = 0,
    prior;
  for (let i = start * 30; i <= end * 30; i++) {
    const t = i / 30;
    fn(s, t);
    if (s.km > 2) break;
    const p = core.point(s.up),
      alt = s.km * 1000;
    const a = sweep(core, prior || p, p, 1 / 30);
    if (!a) throw Error('Missing ' + name + ' ' + t);
    if (prior) dist += Math.hypot(p.x - prior.x, p.z - prior.z);
    prior = p;
    agl = Math.min(agl, alt - a.ground);
    margin = Math.min(margin, alt - a.high);
    maxSpeed = Math.max(a.speed, maxSpeed);
    correction = Math.max(correction, a.minimum - alt);
    if (i % 15 === 0)
      rows.push(
        [
          t,
          p.x,
          p.z,
          alt,
          a.ground,
          a.high,
          dist,
          (Math.atan2(s.north.dot(core.east), -s.north.dot(core.south)) * 180) / Math.PI,
          a.speed,
          s.roll,
        ].map((x) => +x.toFixed(3)),
      );
  }
  console.log(name, {agl, margin, correction, dist, maxSpeed});
  paths[name] = rows;
}
fs.writeFileSync(root + '/checks/profile.json', JSON.stringify({paths, decoded, edge, peak, slopes}));
