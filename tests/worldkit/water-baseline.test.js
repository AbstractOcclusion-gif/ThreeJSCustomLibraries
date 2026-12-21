// W01 baseline: what the shared water runtime does today, recorded before the conservation work changes anything.
// Each fixture is a document, a fixed step and a step count, so a later solver can be compared one variable at a time.
// Fixtures named KNOWN GAP record behaviour the W series is meant to change behind an opt-in: they pin the legacy
// path, they are not a statement that the behaviour is right. See docs/WATER-W01-W02.md.
import test from 'node:test';
import assert from 'node:assert/strict';
import {createWorldDocument, createWorldRuntime} from '../../src/worldkit/index.js';

const RATES = Object.freeze([30, 60, 120]);   // Hz: the fixed steps a host may run the section at
const RESIDUAL = 1e-9;                        // m3: the most a ledger may drift (W acceptance target; today about 1e-12)
const VOLUME = 1e-6;                          // m3: recorded volumes are compared this closely
const LEVEL = 1e-6;                           // m: and recorded levels
const BANK = 2;                               // m: the land between and around the two hollows
// Two hollows 4 m wide, the left one a pond, the right one lower, with a ridge between them.
const HOLLOWS = Object.freeze([[-12, BANK], [-9, BANK], [-7, 0], [-3, 0], [-1, BANK], [1, BANK], [3, -1], [7, -1], [9, BANK], [12, BANK]]);
const POND = Object.freeze({id: 'pond', kind: 'basin', x: [-9, -1], level: 1.5});
const EMPTY_POOL = Object.freeze({id: 'pool', kind: 'basin', x: [1, 9], level: -1});
// A passage dug through the ridge, under the pond's level, opening over the right hollow.
const TUNNEL = Object.freeze({from: -2.6, to: 2.6, spacing: .2, height: 1, radius: .4});
const TUNNEL_FLOOR = TUNNEL.height - TUNNEL.radius;

const hollows = (water, boundaries = []) => createWorldRuntime({...createWorldDocument(), id: 'w01-hollows', terrain: HOLLOWS.map(point => [...point]),
  water: water.map(part => ({...part, x: [...part.x]})), links: [], boundaries, objects: [], digs: [], sculpt: []});
const digTunnel = runtime => { for (let x = TUNNEL.from; x <= TUNNEL.to; x += TUNNEL.spacing) runtime.dig(x, TUNNEL.height, TUNNEL.radius); };
// Steps `seconds` at `rate` Hz; returns the largest ledger residual seen on the way.
function run(runtime, rate, seconds) {
  let worst = 0;
  for (let step = 0; step < rate * seconds; step++) { runtime.step(1 / rate); worst = Math.max(worst, Math.abs(runtime.water.balance)); }
  return worst;
}
// m3 of water the flood view draws in dug ground: one soil cell, across the section, per wet cell.
const drawnInGround = runtime => runtime.flood.wet.reduce((cells, owner) => cells + (owner ? 1 : 0), 0) * runtime.soil.cell ** 2 * runtime.water.settings.thickness;

test('baseline: the default world keeps its ledger at 30, 60 and 120 Hz', () => {
  const STORED = 21.167425817366, POURED = 3, DRAINED = 1.5, SECONDS = 60;
  for (const rate of RATES) {
    const runtime = createWorldRuntime(createWorldDocument());
    assert.ok(run(runtime, rate, SECONDS) < RESIDUAL, `residual at ${rate} Hz`);
    const {stored, input, output} = runtime.water.ledger;
    assert.ok(Math.abs(stored - STORED) < VOLUME, `stored at ${rate} Hz: ${stored}`);
    assert.ok(Math.abs(input - POURED) < VOLUME && Math.abs(output - DRAINED) < VOLUME, `source and sink totals at ${rate} Hz`);
  }
});

test('baseline: a dug passage empties a pond into an authored basin down to the passage floor, the same at every rate', () => {
  const POOL_LEVEL = .08656386, SECONDS = 60, EARLY = 5, CONVERGENCE = 1e-3;   // m between the 60 and 120 Hz pond levels after EARLY s
  const early = {};
  for (const rate of RATES) {
    const runtime = hollows([POND, EMPTY_POOL]), pond = runtime.parts.get('pond'), pool = runtime.parts.get('pool'), started = runtime.water.volume;
    digTunnel(runtime);
    let worst = run(runtime, rate, EARLY);
    early[rate] = pond.level;
    worst = Math.max(worst, run(runtime, rate, SECONDS - EARLY));
    assert.ok(worst < RESIDUAL, `residual at ${rate} Hz`);
    assert.ok(Math.abs(runtime.water.volume - started) < RESIDUAL, 'a closed section keeps its volume');
    assert.ok(Math.abs(pond.level - TUNNEL_FLOOR) < LEVEL, `pond at ${rate} Hz: ${pond.level}`);
    assert.ok(Math.abs(pool.level - POOL_LEVEL) < LEVEL, `pool at ${rate} Hz: ${pool.level}`);
  }
  assert.ok(Math.abs(early[60] - early[120]) < CONVERGENCE, `pond after ${EARLY} s: ${early[60]} at 60 Hz, ${early[120]} at 120 Hz`);
});

test('baseline, KNOWN GAP: water dug toward a hollow with no authored basin does not move, and the flooded passage is not stored', () => {
  const DRAWN = 7.68, SECONDS = 20;   // m3 the flood view shows in the passage
  const runtime = hollows([POND]), pond = runtime.parts.get('pond'), before = pond.volume;
  digTunnel(runtime);
  assert.ok(run(runtime, 60, SECONDS) < RESIDUAL);
  assert.equal(pond.volume, before, 'nothing left the pond');
  assert.equal(runtime.flood.pours[0].to, null, 'the passage mouth has nowhere to pour');
  assert.equal(runtime.sample(5, -.9).medium, 'air', 'the hollow stays dry');
  assert.ok(Math.abs(drawnInGround(runtime) - DRAWN) < VOLUME, `drawn in the ground: ${drawnInGround(runtime)}`);
  assert.equal(runtime.water.ledger.cavities, 0, 'none of it is in the ledger');
});

test('baseline, KNOWN GAP: a basin does not overflow its banks', () => {
  const SPRING = 2, SECONDS = 30, LEVEL_REACHED = 4.052294922;   // m3/s into the pond; m it stands at afterwards
  const runtime = hollows([POND], [{id: 'spring', kind: 'source', target: 'pond', rate: SPRING, open: 1}]), pond = runtime.parts.get('pond');
  assert.ok(run(runtime, 60, SECONDS) < RESIDUAL);
  assert.ok(Math.abs(pond.level - LEVEL_REACHED) < LEVEL, `level: ${pond.level}`);
  assert.ok(pond.level > BANK, 'the water stands above the land around it');
});

test('baseline, KNOWN GAP: a wall filled across a basin leaves one level on both sides', () => {
  const WALL = Object.freeze({x: -5, from: -.2, to: 2.4, spacing: .2, radius: .5}), POURED = 3;
  const runtime = hollows([{...POND, level: 1}]), pond = runtime.parts.get('pond');
  for (let y = WALL.from; y <= WALL.to; y += WALL.spacing) runtime.soil.fill(WALL.x, y, WALL.radius);
  runtime.bed.refresh(); runtime.water.dug();
  const before = pond.level;
  assert.ok(runtime.bed.bedAt(WALL.x) > before, 'the wall stands out of the water');
  runtime.water.pour(pond, POURED);
  assert.ok(pond.level > before);
  assert.equal(runtime.sample(WALL.x - 2, .5).medium, 'water');
  assert.equal(runtime.sample(WALL.x + 2, .5).medium, 'water', 'the far side rose with it');
  assert.ok(Math.abs(runtime.water.balance) < RESIDUAL);
});

test('W02 passage storage, opt-in: the flooded passage holds the pond\'s water; off, the baseline above stands', () => {
  const SECONDS = 20;
  const runtime = createWorldRuntime({...createWorldDocument(), id: 'w02-hollows', terrain: HOLLOWS.map(point => [...point]), water: [{...POND, x: [...POND.x]}],
    links: [], boundaries: [], objects: [], digs: [], sculpt: []}, {storePassages: true}), pond = runtime.parts.get('pond'), before = pond.volume, level = pond.level;
  digTunnel(runtime);
  assert.ok(run(runtime, 60, SECONDS) < RESIDUAL);
  assert.ok(Math.abs(pond.volume - before) < RESIDUAL, 'the water is still the pond\'s');
  assert.ok(pond.level < level - .2, `the pond gave the passage its water: ${level} to ${pond.level}`);
  const row = (TUNNEL.to - TUNNEL.from) * runtime.soil.cell * runtime.water.settings.thickness;   // m3 in one row of cells along the passage
  const drawn = drawnInGround(runtime), stored = runtime.water.ledger.cavities;
  assert.ok(stored > 3 * row && Math.abs(drawn - stored) < row, `drawn ${drawn}, stored ${stored}`);
});

// W03 derived pools, opt-in: the three gaps above, with the basins taken from the hollows of the bed.
const derived = (water, boundaries = []) => createWorldRuntime({...createWorldDocument(), id: 'w03-hollows', terrain: HOLLOWS.map(point => [...point]),
  water: water.map(part => ({...part, x: [...part.x]})), links: [], boundaries, objects: [], digs: [], sculpt: []}, {derivePools: true});

test('W03 derived pools: the default world starts and runs as its authored basins do', () => {
  const SECONDS = 60, START = 1e-3, AFTER = 1e-3;   // m3 between the two starts (a wider span, the same 64 bed samples); m between levels afterwards
  const legacy = createWorldRuntime(createWorldDocument()), pools = createWorldRuntime(createWorldDocument(), {derivePools: true});
  assert.ok(Math.abs(legacy.water.volume - pools.water.volume) < START, `stored ${legacy.water.volume} and ${pools.water.volume}`);
  assert.ok(run(legacy, 60, SECONDS) < RESIDUAL && run(pools, 60, SECONDS) < RESIDUAL);
  for (const id of ['pond', 'pool']) assert.ok(Math.abs(legacy.parts.get(id).level - pools.parts.get(id).level) < AFTER, `${id}: ${legacy.parts.get(id).level} and ${pools.parts.get(id).level}`);
  assert.ok(pools.water.basins.length > legacy.water.basins.length, 'the dry hollows are basins too');
});

test('W03 derived pools: water dug toward a dry hollow fills it', () => {
  const SECONDS = 60;
  const runtime = derived([POND]), pond = runtime.parts.get('pond'), started = runtime.water.volume;
  digTunnel(runtime);
  assert.ok(run(runtime, 60, SECONDS) < RESIDUAL);
  assert.ok(Math.abs(pond.level - TUNNEL_FLOOR) < LEVEL, `the pond stands on the passage floor: ${pond.level}`);
  assert.equal(runtime.sample(5, -.95).medium, 'water', 'the hollow holds water');
  assert.ok(Math.abs(runtime.water.volume - started) < RESIDUAL, 'and it is the pond\'s');
});

test('W03 derived pools: a pond overflows its bank into the next hollow, and no further than the weir needs', () => {
  const SPRING = .2, SECONDS = 120, HEAD = .15;   // m3/s into the pond; m of water a 3 m wide crest needs at most to pass it
  const runtime = derived([POND], [{id: 'spring', kind: 'source', target: 'pond', rate: SPRING, open: 1}]), pond = runtime.parts.get('pond');
  let highest = 0;
  for (let step = 0; step < 60 * SECONDS; step++) { runtime.step(1 / 60); highest = Math.max(highest, pond.level); assert.ok(Math.abs(runtime.water.balance) < RESIDUAL); }
  assert.ok(highest > BANK && highest < BANK + HEAD, `highest level ${highest}`);
  assert.equal(runtime.sample(5, -.95).medium, 'water', 'the overflow gathered in the next hollow');
});

test('W03 derived pools: a channel dug through the rim lowers the pass, and the pond follows it down', () => {
  const CHANNEL = Object.freeze({from: -1.6, to: 1.6, top: 2.2, floor: 1.2, spacing: .2, radius: .3}), SECONDS = 120;
  const runtime = derived([POND]), pond = runtime.parts.get('pond'), rim = runtime.water.spills[0];
  assert.ok(Math.abs(rim.sill - BANK) < .05, `the pass starts on the bank: ${rim.sill}`);
  for (let x = CHANNEL.from; x <= CHANNEL.to; x += CHANNEL.spacing) for (let y = CHANNEL.top; y >= CHANNEL.floor; y -= CHANNEL.spacing) runtime.dig(x, y, CHANNEL.radius);
  assert.ok(rim.sill < POND.level, `the pass is under the pond's level now: ${rim.sill}`);
  assert.ok(run(runtime, 60, SECONDS) < RESIDUAL);
  assert.ok(pond.level < rim.sill + .05 && pond.level >= rim.sill - LEVEL, `pond ${pond.level}, pass ${rim.sill}`);
  assert.equal(runtime.sample(5, -.95).medium, 'water');
});

test('W03b derived pools: a wall filled across a pond parts it, and each side keeps its own level', () => {
  const WALL = Object.freeze({x: -5, from: -.2, to: 2.4, spacing: .2, radius: .5}), POURED = 3;
  const runtime = derived([{...POND, level: 1}]), pond = runtime.parts.get('pond'), started = runtime.water.volume, pools = runtime.water.basins.length, drawn = runtime.topology;
  for (let y = WALL.from; y <= WALL.to; y += WALL.spacing) runtime.fill(WALL.x, y, WALL.radius);
  assert.equal(runtime.water.basins.length, pools + 1);
  assert.ok(runtime.topology > drawn, 'the host is told to draw the pools again');
  assert.ok(Math.abs(runtime.water.volume - started) < RESIDUAL, 'the wall pushed the water up, it lost none');
  const other = runtime.water.basins.at(-1), level = other.level;
  assert.ok(pond.level > 1 && Math.abs(pond.level - level) < .05, `both sides rose: ${pond.level} and ${level}`);
  runtime.water.pour(pond, POURED);
  assert.ok(run(runtime, 60, 5) < RESIDUAL);
  assert.ok(pond.level > level + .2 && Math.abs(other.level - level) < LEVEL, `poured side ${pond.level}, other side ${other.level}`);
});

test('W03b derived pools: a pit dug under the level behind a bank stays dry', () => {
  const runtime = derived([{...POND, level: 1.8}]), pond = runtime.parts.get('pond'), level = pond.level;
  for (let y = 1.8; y >= .2; y -= .2) runtime.dig(.2, y, .3);
  assert.ok(run(runtime, 60, 2) < RESIDUAL);
  assert.equal(runtime.sample(.2, .5).medium, 'air');
  assert.ok(Math.abs(pond.level - level) < .01, `the pond kept its level: ${pond.level}`);
});

test('W04 streams: overflow runs down the ground as water with depth and speed, counted on the way', () => {
  const SPRING = .3, SECONDS = 40;
  const runtime = derived([{...POND, level: 1.95}], [{id: 'spring', kind: 'source', target: 'pond', rate: SPRING, open: 1}]);
  assert.ok(run(runtime, 60, SECONDS) < RESIDUAL);
  const stream = runtime.water.reaches.find(reach => reach.volume > 0);
  assert.ok(stream && stream.depth > .01 && stream.speed > .3, `depth ${stream?.depth}, speed ${stream?.speed}`);
  const there = runtime.sample(2, runtime.bed.bedAt(2) + .005);
  assert.ok(there.medium === 'water' && there.flow > 0, 'a body on the slope stands in running water');
  assert.equal(runtime.water.spills.reduce((sum, spill) => sum + spill.inFlight, 0), 0, 'none of it is thrown through the air');
});

test('W05 displacement: a body under water raises its basin by its volume over the free surface, and frees it on leaving', () => {
  const BODY = .9;   // m3 under the surface
  const runtime = derived([{...POND, level: 1}]), pond = runtime.parts.get('pond');
  runtime.step(1 / 60);
  const level = pond.level, held = pond.volume;
  runtime.displace('body', -5, BODY); runtime.step(1 / 60);
  assert.ok(Math.abs(pond.level - level - BODY / (pond.surfaceWidth * runtime.water.settings.thickness)) < 1e-3, `rise ${pond.level - level}`);
  assert.equal(pond.volume, held, 'it holds the same water');
  runtime.displace('body', -5, 0); runtime.step(1 / 60);
  assert.ok(Math.abs(pond.level - level) < LEVEL && Math.abs(runtime.water.balance) < RESIDUAL);
});

test('W06 boundaries: rain, evaporation and a finite spring are all in the ledger', () => {
  const RAIN = 1e-5, EVAPORATION = 1e-4, SUPPLY = 1, SECONDS = 60;   // m/s of depth; m3 the spring holds
  const runtime = derived([{...POND, level: 1}], [{id: 'spring', kind: 'source', target: 'pond', rate: .5, open: 1, supply: SUPPLY}]);
  const [left, right] = [HOLLOWS[0][0], HOLLOWS.at(-1)[0]];
  runtime.weather.rain = RAIN;
  assert.ok(run(runtime, 60, SECONDS) < RESIDUAL);
  assert.ok(Math.abs(runtime.water.ledger.input - SUPPLY - RAIN * (right - left) * runtime.water.settings.thickness * SECONDS) < VOLUME, `input ${runtime.water.ledger.input}`);
  assert.equal(runtime.parts.get('spring').supply, 0);
  runtime.weather.rain = 0; runtime.weather.evaporation = EVAPORATION;
  assert.ok(run(runtime, 60, SECONDS) < RESIDUAL && runtime.water.ledger.output > 0);
});

test('W12 water experiments: every one is a valid document that keeps its ledger in all three solvers', async () => {
  const {WATER_EXPERIMENTS} = await import('../../bench/world-creator/water-experiments.js');
  for (const [id, experiment] of Object.entries(WATER_EXPERIMENTS)) for (const policy of [{}, {storePassages: true}, {derivePools: true}]) {
    const runtime = createWorldRuntime(experiment.create(), policy);
    assert.ok(run(runtime, 60, 30) < RESIDUAL, `${id} ${JSON.stringify(policy)}: balance ${runtime.water.balance}`);
  }
});
