import {Journey, beyond} from '../../../bench/demo-earth/france/flight.js';
import {tile, id, xy, at, source, heights} from '../../../bench/demo-earth/france/grid.js';
import {readFileSync, writeFileSync, mkdirSync, existsSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
const dir = process.argv[2];
if (!dir) throw Error('Provide an empty fixture directory or a previous trace directory');
mkdirSync(dir, {recursive: true});
const live = process.argv.includes('--fetch');
let last = 0;
const pages = new Map(),
  history = [],
  requests = [];
const stream = {
  pages,
  update({lat, lon}) {
    const tag = xy(lat, lon, 14)
      .map((v) => Math.floor(4 * v))
      .join();
    if (this.tag === tag) return;
    this.tag = tag;
    const keep = new Set();
    for (const z of [12, 14]) {
      const [u, v] = xy(lat, lon, z),
        r = z === 12 ? 0.49 : 0.38;
      for (let y = Math.floor(v - r); y <= v + r; y++)
        for (let x = Math.floor(u - r); x <= u + r; x++) {
          const t = tile(z, x, y);
          keep.add(t.key);
          if (pages.has(t.key)) continue;
          const path = dir + '/' + t.key.replaceAll('/', '_') + '.dem';
          if (!existsSync(path) && live) {
            const url = source(t, 'dem');
            awaitWait(Math.max(0, last + 450 - Date.now()));
            last = Date.now();
            execFileSync('curl', ['-fsS', '--max-time', '30', url, '-o', path]);
            requests.push(url);
          }
          if (existsSync(path)) {
            const b = readFileSync(path);
            pages.set(t.key, {...t, origins: {dem: 'record'}, dem: heights(Uint8Array.from(b).buffer)});
          }
        }
    }
    for (const key of pages.keys()) if (!keep.has(key)) pages.delete(key);
  },
  sample(lat, lon) {
    for (const z of [14, 12]) {
      const [u, v] = xy(lat, lon, z),
        x = Math.floor(u),
        y = Math.floor(v),
        p = pages.get(id(z, x, y)),
        h = at(p?.dem, u - x, v - y);
      if (Number.isFinite(h)) return {h, z, p};
    }
  },
};
function awaitWait(ms) {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}
const journey = new Journey(
  {lat: beyond[0][0], lon: beyond[0][1], heading: 92, route: beyond.slice(1), agl: 260},
  stream,
);
let stage = 0,
  turn,
  end = 0;
for (let i = 0; i < 26000; i++) {
  const stick = {x: 0, y: 0, throttle: 0};
  if (stage === 0 && journey.distance > 42500) {
    stage++;
    turn = journey.time;
  }
  if (stage === 1) {
    stick.x = 0.65;
    if (journey.time - turn > 11) {
      stage++;
      journey.route = [];
      journey.rejoin();
      stick.x = 0;
    }
  }
  if (stage === 2 && journey.distance > 53500) {
    stage++;
    journey.direct(...beyond[0]);
  }
  journey.advance(0.1, stick);
  if (i % 100 === 0) {
    const f = journey;
    const row = [
      Math.round(f.distance),
      f.lat,
      f.lon,
      f.sim.pos.y,
      f.ground,
      f.shifts,
      f.block,
      f.forced,
      f.heading,
      f.destination,
      f.auto,
      pages.size,
    ];
    console.log(JSON.stringify(row));
    history.push(row);
  }
  if (journey.holds > 1) throw Error('Hold after ' + journey.distance + ' metres');
  if (stage === 3 && journey.remaining < 400 && journey.distance > 95000) end++;
  if (stage === 3 && end === 1) {
    stage++;
    journey.direct(...beyond[5]);
  }
  if (stage === 4 && journey.distance >= 105000) break;
}
writeFileSync(
  dir + '/trace.json',
  JSON.stringify(
    {
      history,
      requests,
      distance: journey.distance,
      rebases: journey.shifts,
      clamps: journey.forced,
      holds: journey.holds,
      seconds: journey.time,
    },
    null,
    2,
  ),
);
