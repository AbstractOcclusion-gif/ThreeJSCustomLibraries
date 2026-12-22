import assert from 'node:assert/strict';
import {Leg, length} from '../../../bench/demo-earth/aviation/leg.js';
import fs from 'node:fs';
import {indexPack} from '../../../bench/demo-earth/survey/format.js';
import {decodePage, key} from '../../../bench/demo-earth/horizon/format.js';
import {horizonField} from '../../../bench/demo-earth/horizon/field.js';
const root = process.argv[2];
const pack = await indexPack(new Blob([fs.readFileSync(root + '/Thore-Horizon.earthpack')]));
const core = horizonField(pack.m.horizon),
  pages = core.pages;
for (const row of pack.m.horizon.pages) {
  const a = await decodePage(pack.file, pack.start, row, false);
  pages.set(key(a.x, a.z), {x: a.x, z: a.z, ground: a.ground, safety: a.safety, topo: a.topo});
}
assert.ok(pack.m.horizon.full);
const trials = [];
for (const speed of [56, 45, 68]) {
  const f = new Leg();
  f.aim = speed;
  const neutral = {x: 0, y: 0, throttle: 0};
  let agl = Infinity,
    clear = Infinity,
    cross = 0,
    stalls = 0,
    assists = 0,
    bank = 0;
  for (let i = 0; i < 15000 && !f.arrived; i++) {
    f.advance(1 / 30, neutral, core);
    const {x, y, z} = f.sim.pos;
    agl = Math.min(agl, y - core.level(x, z));
    clear = Math.min(clear, y - core.maximum(x, z, 24));
    cross = Math.max(cross, Math.abs(f.cross));
    bank = Math.max(bank, (Math.abs(f.bank) * 180) / Math.PI);
    if (f.block) assists++;
    if (f.sim.stall) stalls++;
  }
  trials.push({
    speed,
    agl,
    clear,
    cross,
    bank,
    assists,
    stalls,
    arrived: f.arrived,
    time: f.time,
    position: f.sim.pos.toArray(),
  });
  assert.ok(f.arrived && clear >= 30 && stalls === 0);
}
console.log(JSON.stringify({length, pages: pages.size, trials}, null, 2));
