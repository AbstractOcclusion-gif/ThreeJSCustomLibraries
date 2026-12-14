import test from 'node:test';
import assert from 'node:assert/strict';
import {createWaterSection, createSoil, findHollows, findPass, WATER_SECTION_DEFAULTS, WATER_SECTION_FIELDS, validateWaterSection} from '../../src/water-section/index.js';

const STEP = 1 / 120;
// A V-shaped hollow 4 m wide and 2 m deep, its bottom at `floor`.
const hollow = (centre, floor) => x => floor + Math.abs(x - centre);
// An upper pond full to its sill, spilling toward +x into an empty pool 3 m below.
function cascade(settings) {
  const section = createWaterSection(settings);
  const upper = section.addBasin({id: 'upper', x: [0, 4], bedAt: hollow(2, 3), level: 4.5});
  const lower = section.addBasin({id: 'lower', x: [5, 9], bedAt: hollow(7, 0)});
  const spill = section.addSpill({id: 'fall', from: upper, to: lower, at: 4, sill: 4.5});
  return {section, upper, lower, spill};
}

test('a basin turns a level into a volume and back, scaled by the thickness', () => {
  const section = createWaterSection({thickness: 2});
  const basin = section.addBasin({id: 'pond', x: [0, 4], bedAt: hollow(2, 0), columns: 400, level: 1});
  assert.ok(Math.abs(basin.volume - 2) < 1e-3);   // a 2 m wide, 1 m deep triangle, 2 m thick
  assert.ok(Math.abs(basin.surfaceWidth - 2) < .02);
  basin.add(.5);
  const refilled = section.addBasin({id: 'copy', x: [0, 4], bedAt: hollow(2, 0), columns: 400, volume: basin.volume});
  assert.ok(Math.abs(refilled.level - basin.level) < 1e-9);
  const held = basin.volume;
  assert.equal(basin.add(-100), -held);   // it gives no more than it holds
  assert.equal(basin.volume, 0);
  assert.equal(basin.level, basin.floor);
});

test('nothing goes over the sill until the water stands above it', () => {
  const {section, upper, lower, spill} = cascade();
  for (let step = 0; step < 240; step++) section.step(STEP);
  assert.equal(spill.rate, 0);
  assert.equal(lower.volume, 0);
  section.pour(upper, .2);
  section.step(STEP);
  assert.ok(spill.rate > 0 && spill.head > 0 && spill.lipSpeed > 0);
});

test('falling water lands after its fall time, and the section keeps its volume', () => {
  const {section, upper, lower, spill} = cascade();
  const fall = Math.sqrt(2 * (4.5 - lower.level) / WATER_SECTION_DEFAULTS.gravity);
  section.pour(upper, .5);
  let landedAt = null;
  for (let step = 1; step <= 2400; step++) {
    section.step(STEP);
    if (landedAt === null && lower.volume > 0) landedAt = step * STEP;
    assert.ok(Math.abs(section.balance) < 1e-9, `balance ${section.balance} at step ${step}`);
  }
  assert.ok(Math.abs(landedAt - fall) < 2 * STEP, `landed at ${landedAt}, fall ${fall}`);
  assert.ok(upper.level >= 4.5 - 1e-9, 'the sill keeps the pond full');
  assert.ok(lower.volume > .4, 'most of what was poured has gone over (the last of it thins out slowly)');
  assert.ok(spill.impact.x > 4, 'the sheet is thrown past the lip');
});

test('a pool that rises above the sill evens out with the pond instead of passing it', () => {
  const section = createWaterSection();
  const upper = section.addBasin({id: 'upper', x: [0, 4], bedAt: hollow(2, 0), level: 1.9});
  const lower = section.addBasin({id: 'lower', x: [4, 8], bedAt: hollow(6, 0), level: 1.2});
  section.addSpill({id: 'notch', from: upper, to: lower, at: 4, sill: 1});
  let gap = upper.level - lower.level;
  for (let step = 0; step < 6000; step++) {
    section.step(STEP);
    const next = upper.level - lower.level;
    assert.ok(next >= -1e-9 && next <= gap + 1e-9, `gap went from ${gap} to ${next}`);
    gap = next;
  }
  assert.ok(gap < .01);
  assert.ok(Math.abs(section.balance) < 1e-9);
});

test('a pipe evens two basins out without passing the level, and its gate shuts it', () => {
  const section = createWaterSection();
  const high = section.addBasin({id: 'high', x: [0, 4], bedAt: hollow(2, 0), level: 1.8});
  const low = section.addBasin({id: 'low', x: [4, 8], bedAt: hollow(6, 0), level: .6});
  const pipe = section.addPipe({id: 'pipe', from: low, to: high, height: .3, bore: .05});
  pipe.open = 0;
  for (let step = 0; step < 240; step++) section.step(STEP);
  assert.equal(pipe.rate, 0);
  assert.ok(Math.abs(high.level - 1.8) < 1e-9, 'a shut gate passes nothing');
  pipe.open = 1;
  let gap = high.level - low.level;
  for (let step = 0; step < 6000; step++) {
    section.step(STEP);
    const next = high.level - low.level;
    assert.ok(next >= -1e-9 && next <= gap + 1e-9, `gap went from ${gap} to ${next}`);
    gap = next;
  }
  assert.ok(gap < 1e-3);
  assert.ok(pipe.rate <= 0, 'it ran from `to` to `from`: the higher basin was `to`');
  assert.ok(Math.abs(section.balance) < 1e-9);
  assert.throws(() => { pipe.open = 2; }, /open is 0 to 1/);
});

test('a pipe fills an empty basin from its mouth up, and passes nothing from a mouth left dry', () => {
  const section = createWaterSection();
  const full = section.addBasin({id: 'full', x: [0, 4], bedAt: hollow(2, 0), level: 1.5});
  const empty = section.addBasin({id: 'empty', x: [4, 8], bedAt: hollow(6, 0)});
  section.addPipe({id: 'pipe', from: full, to: empty, height: 1, bore: .05});
  for (let step = 0; step < 12000; step++) section.step(STEP);
  assert.ok(full.level >= 1 - 1e-9, 'the pipe takes nothing from under its mouth');
  assert.ok(empty.volume > 0 && empty.level <= full.level + 1e-9);
  assert.ok(Math.abs(section.balance) < 1e-9);
});

test('a spill half open lets half the flow over', () => {
  const rateAt = open => { const {section, upper, spill} = cascade(); spill.open = open; section.pour(upper, .2); section.step(STEP); return spill.rate; };
  assert.ok(Math.abs(rateAt(.5) / rateAt(1) - .5) < 1e-9);
  assert.equal(rateAt(0), 0);
});

// Ground at 3 m with two square pits: an upper one (bed at 2, x 1 to 3) full to 2.9, a lower one (bed at 0, x 5 to 7).
function pits(lowLevel, floodOptions) {
  const soil = createSoil({origin: [0, -1], size: [160, 100], heightAt: x => x > 1 && x < 3 ? 2 : x > 5 && x < 7 ? 0 : 3});
  const section = createWaterSection();
  const bedAt = x => soil.floorAt(x, 3.9);
  const upper = section.addBasin({id: 'upper', x: [1, 3], bedAt, level: 2.9});
  const lower = section.addBasin({id: 'lower', x: [5, 7], bedAt, level: lowLevel});
  const flood = section.setSoil(soil, floodOptions);
  return {soil, section, upper, lower, flood};
}
// Steps the section for `seconds`, checking the ledger and that the lower pit never gives water to the upper one.
function run(section, lower, seconds) {
  let most = lower.volume;
  for (let step = 0; step < 120 * seconds; step++) {
    section.step(STEP);
    assert.ok(Math.abs(section.balance) < 1e-6, `balance ${section.balance}`);
    assert.ok(lower.volume >= most - 1e-9, 'the lower pit never loses water');
    most = lower.volume;
  }
}

test('soil: digging opens the ground, and the floor under a point follows', () => {
  const soil = createSoil({origin: [0, 0], size: [160, 60], heightAt: x => (x > 1 && x < 3) || (x > 5 && x < 7) ? 1 : 2});
  assert.ok(soil.isGround(4, 1.5) && !soil.isGround(4, 2.5));
  assert.ok(Math.abs(soil.floorAt(4, 2.9) - 2) < .03);
  assert.equal(soil.dig(4, 2.9, .2), false, 'digging the air changes nothing');
  const before = soil.version;
  assert.equal(soil.dig(4, 2, .4), true);
  assert.equal(soil.version, before + 1);
  assert.ok(!soil.isGround(4, 1.8) && Math.abs(soil.floorAt(4, 2.9) - 1.6) < .06);
  let stretches = 0;
  soil.outline((x0, y0, x1, y1) => { stretches++; const mx = (x0 + x1) / 2, my = (y0 + y1) / 2, n = .02 / Math.hypot(x1 - x0, y1 - y0); assert.ok(soil.valueAt(mx + (y1 - y0) * n, my - (x1 - x0) * n) > soil.valueAt(mx - (y1 - y0) * n, my + (x1 - x0) * n), 'ground on the right'); });
  assert.ok(stretches > 100);
});

test('a tunnel under both surfaces brings two pits to one level, and no further', () => {
  const {soil, section, upper, lower, flood} = pits(1);
  run(section, lower, 2);
  assert.equal(flood.rate, 0, 'no way through, nothing moves');
  for (let y = 2; y > .5; y -= .1) soil.dig(2.6, y, .36);        // a shaft down from the upper pit's bed
  for (let x = 2.6; x <= 5.2; x += .1) soil.dig(x, .5, .36);     // and across, into the lower pit under its water
  section.dug();
  run(section, lower, 60);
  assert.ok(flood.joined(upper, lower));
  assert.ok(Math.abs(upper.level - lower.level) < 1e-3, `levels ${upper.level} and ${lower.level}`);
  assert.ok(lower.level > 1.2);
});

test('a hole dug into a pit from under empties it into the lower one', () => {
  const {soil, section, upper, lower} = pits(.3);
  for (let x = 5.2; x >= 2; x -= .1) soil.dig(x, .4 - Math.sin((5.2 - x) / 3.2 * Math.PI) * .9, .36);   // from the lower pit, sagging under the ground
  for (let y = .4; y <= 2.1; y += .1) soil.dig(2, y, .36);                                              // then up, through the upper pit's bed
  section.dug();
  run(section, lower, 60);
  assert.ok(Math.abs(upper.level - lower.level) < 1e-3, `levels ${upper.level} and ${lower.level}`);
  assert.ok(upper.level < 2, 'the upper pit stands empty above its bed');
});

test('a tunnel that opens in the air over a pit pours into it, down to its mouth', () => {
  const {soil, section, upper, lower, flood} = pits(.3);
  for (let x = 2.9; x <= 5.2; x += .1) soil.dig(x, 2.4 - (x - 2.9) * .2, .2);   // from the upper pit's side, down to the lower pit's wall
  section.dug();
  section.step(STEP);
  const pour = flood.pours[0];
  assert.equal(pour.to, lower);
  assert.ok(pour.rate > 0 && pour.sill > lower.level && pour.fallSeconds > 0 && pour.impact.x > 5);
  run(section, lower, 60);
  assert.ok(upper.level < 2.35 && upper.level > 2.1, `the upper pit stands at the tunnel's mouth: ${upper.level}`);
  assert.equal(flood.pours[0].rate, 0);
});

test('a dead end floods and takes nothing', () => {
  const {soil, section, upper, lower, flood} = pits(.3);
  soil.dig(3.3, 2.3, .35); soil.dig(3.7, 1.9, .35);
  section.dug();
  const before = upper.volume;
  run(section, lower, 5);
  assert.equal(upper.volume, before);
  assert.ok(flood.wet.some(owner => owner === 1), 'its cells are flooded by the upper pit');
});

test('a reach carries what is poured in down to its basin: deeper and faster with more flow', () => {
  const section = createWaterSection({thickness: 3});
  const basin = section.addBasin({id: 'pond', x: [0, 4], bedAt: () => 0});
  const reach = section.addReach({id: 'stream', x: [-5, 0], bedAt: x => -x * .2, to: basin});
  assert.equal(reach.direction, 1);
  const settle = flow => { for (let step = 0; step < 120 * 30; step++) { section.pour(reach, flow * STEP); section.step(STEP); } return {depth: reach.depth, speed: reach.speed}; };
  const low = settle(.15);
  assert.ok(Math.abs(reach.rate - .15) < 5e-3, `it gives what it takes: ${reach.rate}`);
  // Uniform flow: flow = thickness x depth x run x root(g x slope x depth).
  assert.ok(Math.abs(3 * low.depth * 1.5 * Math.sqrt(9.81 * .2 * low.depth) - .15) < 5e-3);
  assert.ok(Math.abs(reach.surfaceAt(-2) - (.4 + low.depth)) < 1e-9 && Math.abs(reach.level - (1 + low.depth)) < 1e-9);
  const high = settle(.6);
  assert.ok(high.depth > low.depth && high.speed > low.speed);
  for (let step = 0; step < 120 * 120; step++) section.step(STEP);
  assert.ok(reach.volume < .02, `with no source it runs out: ${reach.volume}`);
  assert.ok(Math.abs(section.balance) < 1e-9 && basin.volume > 20);
  assert.throws(() => section.addReach({id: 'flat', x: [1, 1], bedAt: () => 0, to: basin}), RangeError);
});

test('a sea keeps its level, takes and gives through a tunnel, and its swell dies on the beach', () => {
  const soil = createSoil({origin: [0, -3], size: [240, 120], heightAt: x => x > 1 && x < 3 ? 0 : x > 6 ? 2 - (x - 6) * .6 : 2});
  const section = createWaterSection();
  const bedAt = x => soil.floorAt(x, 2.9);
  const pit = section.addBasin({id: 'pit', x: [1, 3], bedAt, level: 1.8});
  const sea = section.addSea({id: 'sea', x: [6, 12], bedAt, level: .5});
  section.setSoil(soil);
  for (let x = 2.9; x <= 9.2; x += .1) soil.dig(x, .3 - (x - 2.9) * .12, .25);   // from the pit's foot to under the sea
  for (let y = -.45; y <= .2; y += .1) soil.dig(9.2, y, .25);                    // and up through its bed
  section.dug();
  const step = seconds => { for (let i = 0; i < 120 * seconds; i++) { section.step(STEP); assert.ok(Math.abs(section.balance) < 1e-6, `balance ${section.balance}`); } };
  step(60);
  assert.equal(sea.level, .5);
  assert.ok(Math.abs(pit.level - .5) < 1e-3 && sea.taken > 2, `the pit ran down to the sea: ${pit.level}, ${sea.taken}`);
  sea.level = 1.2;   // the tide comes in
  step(60);
  assert.ok(Math.abs(pit.level - 1.2) < 1e-3 && sea.taken < 2, `and the tide fills it back: ${pit.level}`);
  assert.equal(sea.surfaceAt(7), 1.2, 'no swell on the dry beach');
  let highest = -Infinity, lowest = Infinity;
  for (let i = 0; i < 120 * 8; i++) { section.step(STEP); const height = sea.surfaceAt(11.5); highest = Math.max(highest, height); lowest = Math.min(lowest, height); }
  assert.ok(highest > 1.25 && highest <= 1.2 + sea.settings.swell + 1e-9 && lowest < 1.15, `the swell at sea: ${lowest} to ${highest}`);
});

test('pour and drain are counted, and a drain takes no more than there is', () => {
  const {section, lower} = cascade();
  assert.equal(section.pour(lower, .3), .3);
  assert.equal(section.drain(lower, 1), .3);
  assert.equal(section.poured, .3);
  assert.equal(section.drained, .3);
  assert.ok(Math.abs(section.balance) < 1e-12);
  assert.throws(() => section.pour(lower, -1), /0 or more/);
});

test('settings and parts are checked by name', () => {
  validateWaterSection(WATER_SECTION_DEFAULTS);
  assert.deepEqual(Object.keys(WATER_SECTION_FIELDS), Object.keys(WATER_SECTION_DEFAULTS));
  assert.throws(() => createWaterSection({thickness: 0}), /thickness/);
  assert.throws(() => createWaterSection({depth: 1}), /Unknown water section setting: depth/);
  const {section, upper, lower} = cascade();
  assert.throws(() => section.addBasin({id: 'upper', x: [0, 1], bedAt: () => 0}), /Duplicate/);
  assert.throws(() => section.addBasin({id: 'flat', x: [1, 0], bedAt: () => 0}), /x is \[from, to\]/);
  assert.throws(() => section.addSpill({id: 'loop', from: upper, to: upper, at: 0, sill: 0}), /two basins/);
  assert.throws(() => section.addSpill({id: 'side', from: upper, to: lower, at: 0, sill: 0, direction: 0}), /direction/);
  assert.throws(() => section.step(0), /dt above 0/);
});

test('explicit source and void are metered and a void cannot remove absent water', () => {
  const section=createWaterSection();
  const pool=section.addBasin({id:'pool',x:[0,2],bedAt:()=>0});
  const source=section.addSource({id:'tap',to:pool,rate:2});
  const sink=section.addSink({id:'void',from:pool,rate:1});
  section.step(.5);
  assert.equal(pool.volume,.5);
  assert.equal(source.total,1); assert.equal(sink.total,.5);
  source.open=0; sink.rate=10; section.step(.5);
  assert.equal(pool.volume,0); assert.equal(sink.total,1);
  assert.equal(section.ledger.input,1); assert.equal(section.ledger.output,1);
  assert.equal(section.balance,0);
  assert.throws(()=>{source.rate=Infinity;}); assert.throws(()=>{sink.open=2;});
});
test('opt-in dead end capacity lowers a finite basin without losing water', () => {
  const soil=createSoil({origin:[0,-1],size:[160,100],heightAt:x=>x>1&&x<3?2:3});
  const section=createWaterSection();
  const basin=section.addBasin({id:'pond',x:[1,3],bedAt:x=>soil.floorAt(x,3.9),level:2.9});
  section.setSoil(soil,{storeCavities:true});
  const initial=basin.volume, level=basin.level;
  soil.dig(3.05,2.4,.36); soil.dig(3.45,2.4,.36); soil.dig(3.8,2.4,.36);
  section.dug(); section.step(STEP);
  assert.ok(basin.cavityVolume>0); assert.ok(basin.level<level);
  assert.equal(basin.volume,initial); assert.ok(Math.abs(section.balance)<1e-9);
});

// W02 — passage storage (opt-in). m3 of water the flood draws in dug ground: a soil cell across the section, per wet cell.
const drawnInGround = (flood, soil, thickness) => flood.wet.reduce((cells, owner) => cells + (owner ? 1 : 0), 0) * soil.cell ** 2 * thickness;
const ROW_SPEED = 1;   // m/s: a level moving faster than this between two steps has jumped, not flowed

test('soil: a reader is told which columns changed since it last looked', () => {
  const soil = createSoil({origin: [0, 0], size: [160, 60], heightAt: () => 2});
  assert.deepEqual(soil.changedSince(-1), [0, 160], 'a first reader takes the whole width');
  assert.equal(soil.changedSince(soil.version), null);
  const seen = soil.version;
  soil.dig(4, 2, .4);
  const [from, to] = soil.changedSince(seen);
  assert.ok(from <= (4 - .4) / soil.cell && to >= (4 + .4) / soil.cell && to - from < 30, `columns ${from} to ${to}`);
  soil.dig(6, 2, .2);
  assert.ok(soil.changedSince(seen)[1] >= (6 + .2) / soil.cell, 'both digs since then');
  assert.ok(soil.changedSince(seen + 1)[0] > to - 30 && soil.changedSince(seen + 1)[0] >= (6 - .2) / soil.cell - 2, 'only the second since the first');
  for (let dig = 0; dig < 40; dig++) soil.dig(1 + dig * .1, 2, .2);
  assert.deepEqual(soil.changedSince(seen), [0, 160], 'too far behind: the whole width');
});

test('passage storage: a tunnel under both pits holds its water once, and the pits come to one level', () => {
  const {soil, section, upper, lower} = pits(1, {storePassages: true}), flood = section.flood, {thickness} = section.settings, started = section.volume;
  for (let y = 2; y > .5; y -= .1) soil.dig(2.6, y, .36);
  for (let x = 2.6; x <= 5.2; x += .1) soil.dig(x, .5, .36);
  section.dug(); section.step(STEP);
  let before = [upper.level, lower.level];
  for (let step = 0; step < 120 * 60; step++) {
    section.step(STEP);
    assert.ok(Math.abs(section.balance) < 1e-9, `balance ${section.balance}`);
    const now = [upper.level, lower.level];
    assert.ok(now.every((level, index) => Math.abs(level - before[index]) < ROW_SPEED * STEP), `levels moved from ${before} to ${now} in one step`);
    before = now;
  }
  assert.ok(flood.joined(upper, lower) && Math.abs(upper.level - lower.level) < 1e-3, `levels ${upper.level} and ${lower.level}`);
  assert.ok(Math.abs(section.volume - started) < 1e-9);
  const drawn = drawnInGround(flood, soil, thickness), stored = section.ledger.cavities;
  assert.ok(stored > 1 && Math.abs(drawn - stored) < .05 * stored, `drawn ${drawn}, stored ${stored}`);
});

test('passage storage: a tunnel open to the air fills from its pit, and gives the water back as the pit empties', () => {
  const {soil, section, upper, lower} = pits(.2, {storePassages: true}), flood = section.flood, {thickness} = section.settings;
  const level = upper.level, held = upper.volume;
  for (let x = 2.9; x <= 4.9; x += .1) soil.dig(x, 2.3, .25);   // through the wall, opening over the lower pit
  section.dug(); section.step(STEP);
  assert.ok(upper.level < level, 'the tunnel took its water from the pit');
  assert.ok(Math.abs(upper.volume - held) < .01, 'and it is still the pit\'s water');
  const drawn = drawnInGround(flood, soil, thickness), row = 2 * soil.cell * thickness;   // m3 in one row of cells along the 2 m tunnel
  assert.ok(upper.cavityVolume > 0 && Math.abs(drawn - upper.cavityVolume) < row, `drawn ${drawn}, stored ${upper.cavityVolume}`);
  run(section, lower, 60);
  assert.ok(upper.cavityVolume < row && drawnInGround(flood, soil, thickness) < row, 'drained down to the tunnel floor');
  assert.ok(Math.abs(section.balance) < 1e-9);
});

// W03 — hollows of a bed.
test('hollows: a bed is cut at its crests, small bumps apart, and its ends are walls', () => {
  const bedAt = x => x < 2 ? 3 - x : x < 4 ? 1 + (x - 2) : x < 7 ? 3 - (x - 4) : x < 7.5 ? (x - 7) * .1 : .05 - (x - 7.5) * .1;   // two hollows, and a 5 cm bump in the second
  const hollows = findHollows({bedAt, x: [0, 9], step: .1});
  assert.equal(hollows.length, 2);
  assert.ok(Math.abs(hollows[0].x[1] - 4) < 1e-9 && hollows[0].x[1] === hollows[1].x[0], 'they meet at the crest');
  assert.ok(Math.abs(hollows[0].low - 2) < 1e-9 && Math.abs(hollows[0].floor - 1) < 1e-9);
  assert.ok(hollows[1].low >= 8.9 && hollows[1].x[1] === 9, 'the bump is part of the second hollow, down to the end wall');
  assert.equal(findHollows({bedAt, x: [0, 9], step: .1, prominence: 0}).length, 3, 'every crest counts without a prominence');
  assert.deepEqual(findHollows({bedAt: () => 1, x: [0, 4], step: .1}).map(hollow => hollow.x), [[0, 4]], 'flat ground is one hollow');
  const pass = findPass({bedAt, from: 2, to: 7, step: .1});
  assert.ok(Math.abs(pass.at - 4) < 1e-9 && Math.abs(pass.sill - 3) < 1e-9);
  assert.throws(() => findHollows({bedAt, x: [3, 3], step: .1}));
});

test('a spill follows its lip when the ground under it moves', () => {
  const {section, upper, lower, spill} = cascade();
  section.step(STEP);
  assert.equal(spill.rate, 0, 'full to the sill, nothing over it');
  spill.moveTo(3.5, 4);
  section.step(STEP);
  assert.ok(spill.rate > 0 && spill.at === 3.5 && spill.sill === 4 && Math.abs(spill.head - .5) < .01);
  assert.throws(() => spill.moveTo(NaN, 4));
  for (let step = 0; step < 120 * 30; step++) section.step(STEP);
  assert.ok(Math.abs(upper.level - 4) < .02 && lower.volume > 0 && Math.abs(section.balance) < 1e-9);
});

// W03b–W06 — the pieces derived pools are built from.
test('a basin keeps its water when its span changes, and stands higher by what is put in it', () => {
  const section = createWaterSection(), basin = section.addBasin({id: 'b', x: [0, 4], bedAt: () => 0, level: 1});
  const held = basin.volume;
  basin.respan([0, 2]);
  assert.ok(Math.abs(basin.level - 2) < 1e-6 && basin.volume === held && basin.x[1] === 2);
  basin.setDisplaced(1);
  assert.ok(Math.abs(basin.level - 2.5) < 1e-6 && basin.volume === held, `level ${basin.level}`);
  basin.setDisplaced(0);
  assert.ok(Math.abs(basin.level - 2) < 1e-6);
  assert.throws(() => basin.respan([2, 2]));
  assert.throws(() => basin.setDisplaced(-1));
});

test('a spill with a reach under it sends its water down the reach, which can follow the lip', () => {
  const section = createWaterSection(), bedAt = x => x < 2 ? 4 : x < 6 ? 4 - (x - 2) : 0;
  const upper = section.addBasin({id: 'upper', x: [0, 2], bedAt: () => 3, level: 4.5}), lower = section.addBasin({id: 'lower', x: [6, 10], bedAt});
  const run = section.addReach({id: 'run', x: [0, 10], bedAt, to: lower});
  const spill = section.addSpill({id: 'rim', from: upper, to: lower, via: run, at: 2, sill: 4, direction: 1});
  run.moveTo(2, 6);
  for (let step = 0; step < 60; step++) section.step(STEP);
  assert.ok(run.volume > 0 && run.speed > 0 && spill.inFlight === 0 && lower.volume > 0, 'the water is on the slope and arriving');
  assert.ok(run.surfaceAt(4) > bedAt(4) && run.surfaceAt(8) === bedAt(8), 'drawn between its ends only');
  assert.ok(Math.abs(section.balance) < 1e-9);
  assert.throws(() => run.moveTo(6, 2), 'a reach does not turn round');
  assert.throws(() => section.remove(run), 'not while it holds water');
  for (let step = 0; step < 120 * 120; step++) section.step(STEP);
  section.remove(spill);
  assert.ok(!section.spills.includes(spill) && Math.abs(section.balance) < 1e-9);
});

test('a source with a supply stops when it has given it', () => {
  const section = createWaterSection(), basin = section.addBasin({id: 'b', x: [0, 4], bedAt: () => 0});
  const spring = section.addSource({id: 'spring', to: basin, rate: 1, supply: .25});
  for (let step = 0; step < 120; step++) section.step(STEP);
  assert.ok(Math.abs(basin.volume - .25) < 1e-12 && spring.supply === 0 && spring.actualRate === 0 && Math.abs(section.balance) < 1e-12);
});

test('a basin added after the soil is flooded with the others', () => {
  const {soil, section} = pits(1, {storePassages: true}), before = section.flood;
  const late = section.addBasin({id: 'late', x: [7, 7.9], bedAt: x => soil.floorAt(x, 3.9)});
  assert.ok(section.flood !== before && section.basins.includes(late));
  section.step(STEP);
  assert.ok(Math.abs(section.balance) < 1e-9);
});
