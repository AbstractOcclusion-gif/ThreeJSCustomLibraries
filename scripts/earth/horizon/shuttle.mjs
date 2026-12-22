/** Deterministic cache stress. Real reads, validation and geometry. Mock GPU and bitmap clock. */
import fs from 'node:fs';
import {strict as assert} from 'node:assert';
import {indexPack} from '../../../bench/demo-earth/survey/format.js';
import {pageCache} from '../../../bench/demo-earth/horizon/cache.js';
import {decodePage} from '../../../bench/demo-earth/horizon/format.js';
import {horizonField, sweep} from '../../../bench/demo-earth/horizon/field.js';
import {routes} from '../../../bench/demo-earth/horizon/route.js';
import {nav} from '../../../bench/demo-earth/navigation.js';
import {CAP, POOL} from '../../../bench/demo-earth/horizon/demand.js';
const root = process.argv[2];
const pack = await indexPack(new Blob([fs.readFileSync(root + '/Thore-Horizon.earthpack')]));
let work,
  closed = 0,
  stopped = 0,
  now = 0;
const clock = performance;
Object.defineProperty(globalThis, 'performance', {value: {now: () => now}, configurable: true});
class MockWorker {
  postMessage(input) {
    work = {...input, owner: this};
  }
  terminate() {
    stopped++;
  }
}
async function run(guided, cycles) {
  const core = horizonField(pack.m.horizon),
    s = nav();
  const cache = pageCache(pack, core, {domElement: {height: 600}, initTexture() {}}, MockWorker);
  let holds = 0,
    missing = 0,
    peakBytes = 0,
    first = null,
    revisit = null,
    evicted = false,
    low = Infinity;
  const result = [],
    history = [];
  const [sample] = routes.full;
  for (let lap = 0; lap < cycles; lap++) {
    let prev = null,
      maxCPU = 0,
      maxGPU = 0;
    for (let i = -80; i <= 7400; i++) {
      const t = Math.max(0, i / 10);
      sample(s, t);
      if (!guided) s.future = null;
      now += 100;
      if (work) {
        const {file, start, row, token, owner} = work;
        work = null;
        const data = await decodePage(file, start, row, false);
        data.photo = {
          width: 516,
          height: 516,
          close() {
            closed++;
          },
        };
        owner.onmessage({data: {data, token}});
      }
      const stats = cache.tick(s, 0.1);
      const p = core.point(s.up);
      if (i >= 0) {
        const c = sweep(core, prev || p, p, 0.1);
        if (!c) missing++;
        else {
          low = Math.min(low, s.km * 1000 - c.high);
          if (c.minimum > s.km * 1000) holds++;
        }
        prev = p;
      }
      if (i === 70 || i === 7260) {
        const page = core.pages.get('-1,-1');
        assert.ok(page);
        const signature = JSON.stringify([
          p,
          s.roll,
          s.km,
          core.level(-4, -162),
          core.maximum(-4, -162),
          page.parts,
          page.trees.length,
          page.town.length,
        ]);
        if (!first) first = signature;
        else assert.equal(first, signature);
        if (i === 7260) revisit = signature;
      }
      if (i === 3230 && !core.pages.has('-1,-1')) evicted = true;
      if (i % 100 === 0 || i === 1450 || i === 7260)
        history.push([
          lap,
          t,
          stats.active,
          stats.bytes,
          stats.gpu,
          stats.cpu,
          stats.pending,
          stats.evicted,
          stats.reloaded,
        ]);
      peakBytes = Math.max(peakBytes, stats.inflight);
      maxCPU = Math.max(maxCPU, stats.cpu);
      maxGPU = Math.max(maxGPU, stats.gpu);
      assert.ok(stats.pages <= CAP && stats.cpu <= POOL && stats.gpu <= POOL);
    }
    const {pages, bytes, cpu, gpu, evicted: out, reloaded, pending, cancelled} = cache.stats;
    const summary = {
      lap,
      pages,
      cpu,
      gpu,
      maxCPU,
      maxGPU,
      bytes,
      out,
      reloaded,
      pending,
      cancelled,
      missing,
      holds,
      low,
    };
    console.log(summary);
    result.push(summary);
  }
  cache.dispose();
  work = null;
  assert.equal(core.pages.size, 0);
  assert.ok(evicted && revisit === first && holds === 0 && missing === 0);
  return {result, first, revisit, evicted, peakBytes, closed, stopped, history};
}
const results = {predicted: await run(true, 3), moving: await run(false, 1)};
Object.defineProperty(globalThis, 'performance', {value: clock});
fs.writeFileSync(root + '/checks/shuttle.json', JSON.stringify(results));
