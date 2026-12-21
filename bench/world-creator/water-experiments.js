// Water experiments: small worlds for the W-series checks, each an ordinary document for the shared runtime.
// Pick the solver, then Simulate; Stored and Error in the status bar are the conservation ledger.
import {createWorldDocument} from '../../src/worldkit/index.js';

const TWO_HOLLOWS = [[-12, 2], [-9, 2], [-7, 0], [-3, 0], [-1, 2], [1, 2], [3, -1], [7, -1], [9, 2], [12, 2]];   // a pond's hollow and a lower one, a ridge between
const CLIFF = [[-12, 3], [-9, 3], [-7, 1.5], [-3, 1.5], [-1, 3], [0, 3], [.6, -1.5], [7, -1.5], [9, 2], [12, 2]];   // a high hollow over a drop
const POND = {id: 'pond', kind: 'basin', x: [-9, -1], level: 1.5}, LOW_POOL = {id: 'pool', kind: 'basin', x: [1, 9], level: -.5};
const U_TUNNEL = {down: -4, up: 4, floor: -2.2, radius: .35, spacing: .2};   // from under the pond, across, up under the pool
const uTunnel = () => {
  const digs = [], {down, up, floor, radius, spacing} = U_TUNNEL;
  for (let y = 0; y >= floor; y -= spacing) digs.push([down, y, radius]);
  for (let x = down; x <= up; x += spacing) digs.push([x, floor, radius]);
  for (let y = floor; y <= -1; y += spacing) digs.push([up, y, radius]);
  return digs;
};
const world = (id, parts) => ({...createWorldDocument(), id, terrain: TWO_HOLLOWS, water: [], links: [], boundaries: [], objects: [], digs: [], sculpt: [], ...parts});

export const WATER_EXPERIMENTS = Object.freeze({
  'closed-pond': {label: '1 · Closed pond', hint: 'Nothing in, nothing out: Stored must not change, whatever you dig or fill.',
    create: () => world('closed-pond', {water: [POND]})},
  'inflow-outflow': {label: '2 · Inflow and outflow', hint: 'A spring of 100 L/s and a drain of 50 L/s: Stored follows In minus Out.',
    create: () => world('inflow-outflow', {water: [POND], boundaries: [{id: 'spring', kind: 'source', target: 'pond', rate: .1, open: 1}, {id: 'drain', kind: 'sink', target: 'pond', rate: .05, open: 1}]})},
  'two-reservoirs': {label: '3 · Two connected reservoirs', hint: 'A pipe at 0.3 m joins a high pond and a low pool: they even out, or the pond stops at the pipe.',
    create: () => world('two-reservoirs', {water: [POND, LOW_POOL], links: [{id: 'pipe', kind: 'pipe', from: 'pond', to: 'pool', height: .3, bore: .05, open: 1}]})},
  'dig-channel': {label: '4 · Dig a channel to a dry hollow', hint: 'Solver: Pools from the terrain. Dig across the ridge or under it: the stream runs down and fills the hollow.',
    create: () => world('dig-channel', {water: [POND]})},
  'u-vessels': {label: '7 · U-shaped communicating vessels', hint: 'A tunnel under both: the levels meet. Passage storage shows the water the tunnel holds.',
    create: () => world('u-vessels', {water: [POND, LOW_POOL], digs: uTunnel()})},
  'waterfall': {label: '8 · Overflow down a drop', hint: 'Solver: Pools from the terrain. The spring overfills the high pond; it leaves over its rim into the basin below.',
    create: () => world('waterfall', {terrain: CLIFF, water: [{id: 'pond', kind: 'basin', x: [-9, -1], level: 2.9}], boundaries: [{id: 'spring', kind: 'source', target: 'pond', rate: .3, open: 1}]})},
});
