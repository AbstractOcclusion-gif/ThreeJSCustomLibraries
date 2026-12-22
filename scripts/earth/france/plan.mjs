import {demand, source} from '../../../bench/demo-earth/france/grid.js';
const [lat, lon, heading] = process.argv.slice(2).map(Number);
console.log(
  JSON.stringify(
    demand(lat, lon, (heading * Math.PI) / 180, false).map(({t, k}) => [t.key, k, source(t, k)]),
  ),
);
