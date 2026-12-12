import test from 'node:test';
import assert from 'node:assert/strict';
import {createWaterSection, WATER_SECTION_DEFAULTS, WATER_SECTION_FIELDS, validateWaterSection} from '../../src/water-section/index.js';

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
