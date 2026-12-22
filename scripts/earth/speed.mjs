// Exercise the real demand, queue, cancellation and commit code with a virtual
// clock and fixed end-to-end delivery times. No requests, GPU or flight physics.
import {build} from 'esbuild';
import {Buffer} from 'node:buffer';

const built = await build({
  entryPoints: ['bench/demo-earth/france/stream.js'],
  format: 'esm',
  write: false,
  bundle: true,
  platform: 'node',
  plugins: [
    {
      name: 'simulated-delivery',
      setup(b) {
        b.onResolve({filter: /worker&inline$/}, () => ({path: 'test', namespace: 'mock'}));
        b.onLoad({filter: /.*/, namespace: 'mock'}, () => ({
          contents: 'export default class {terminate(){}}',
        }));
      },
    },
  ],
});
const {Stream} = await import(
  'data:text/javascript;base64,' + Buffer.from(built.outputFiles[0].contents).toString('base64')
);
let clock = 0;
const original = {performance, setTimeout, clearTimeout};
const timers = new Map();
let serial = 0;
function test(kmh, delay, adapt) {
  const f = {
    lat: 43.4696,
    lon: 2.58165,
    heading: Math.PI * 0.907,
    look: 0,
    bank: 0,
    jet: true,
    sim: {pos: {y: 850}, speed: kmh / 3.6, vel: {y: 0}},
  };
  const stream = new Stream({adapt, online: true, horizon: !process.argv.includes('--local')});
  let calls = 0,
    fine = 0,
    regional = 0,
    stalls = 0,
    samples = 0,
    cancels = 0;
  stream.load = function (row, p) {
    const controller = new AbortController();
    calls++;
    this.pending.set(row.key, controller);
    const timer = setTimeout(() => {
      this.pending.delete(row.key);
      const value = row.k === 'rgb' ? {image: {close() {}}} : {};
      this.ready.push({...row, p, value, size: 0});
      this.pump();
    }, delay);
    controller.signal.onabort = () => {
      cancels++;
      clearTimeout(timer);
      this.pending.delete(row.key);
    };
  };
  const start = clock;
  for (let frame = 0; frame < 30 * 200; frame++) {
    const next = start + (frame * 1000) / 30;
    for (;;) {
      let at = Infinity,
        key;
      for (const [k, v] of timers)
        if (v.at < at) {
          at = v.at;
          key = k;
        }
      if (at > next) break;
      clock = at;
      const job = timers.get(key);
      timers.delete(key);
      job.fn();
    }
    clock = next;
    stream.update(f);
    stream.commit();
    const page = (z) => stream.point(f.lat, f.lon, z)[0];
    const root = page(12),
      middle = page(14),
      close = page(16);
    if (frame >= 600) {
      samples++;
      if (!root?.dem) stalls++;
      else {
        if (middle?.dem && close?.dem && close?.rgb) fine++;
        if (root.rgb || (middle?.dem && (middle.rgb || (close?.dem && close.rgb)))) regional++;
      }
    }
    if (root?.dem) {
      const step = f.sim.speed / (30 * 111195);
      f.lat += Math.cos(f.heading) * step;
      f.lon += (Math.sin(f.heading) * step) / Math.cos((f.lat * Math.PI) / 180);
    }
  }
  stream.dispose();
  timers.clear();
  clock += 5000;
  return [
    kmh,
    delay,
    adapt ? 'auto' : 'full',
    +((100 * fine) / samples).toFixed(1),
    +((100 * regional) / samples).toFixed(1),
    +(stalls / 30).toFixed(1),
    calls,
    cancels,
  ];
}
try {
  globalThis.performance = {now: () => clock};
  globalThis.setTimeout = (fn, ms) => {
    timers.set(++serial, {fn, at: clock + ms});
    return serial;
  };
  globalThis.clearTimeout = (k) => timers.delete(k);
  console.log('kmh delayMs mode finePct anyPhotoPct rootHoldSec calls cancels');
  for (const delay of [300, 800, 1500]) {
    for (const speed of [360, 540, 720, 900, 1200, 1800]) {
      console.log(...test(speed, delay, false));
      if (speed > 918) console.log(...test(speed, delay, true));
    }
  }
} finally {
  Object.assign(globalThis, original);
}
