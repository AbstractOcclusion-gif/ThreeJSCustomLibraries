import {tile, xy} from './grid.js';

// Same 4:1 nesting as the near mesh. 3x3 remains centred on the plane
// through a turn, while heading, look and energy determine delivery order.
export const horizonLevels = [10, 8];
// Order among the other requests. The wide photograph comes early: tiles without their own
// borrow it, and it is the reference for the colours of all others.
const COST = {10: {first: 1.3, step: 2.2}, 8: {first: 3.6, step: 3.1}},
  PHOTO_AFTER = 0.2; // the elevation of the same tile
export function horizonDemand(lat, lon, heading, look, bank, speed, altitude) {
  const rows = [];
  const climb = Math.min(1, Math.max(0, altitude / 5000));
  const lead = Math.min(1, Math.max(0, speed / 300));
  const course = heading + bank * 0.35;
  for (const z of horizonLevels) {
    const [u, v] = xy(lat, lon, z);
    const nearby = [];
    for (let i = -1; i <= 1; i++)
      for (let j = -1; j <= 1; j++) {
        const x = Math.floor(u) + i,
          y = Math.floor(v) + j;
        if (y < 0 || y >= 2 ** z) continue;
        const dx = x + 0.5 - u,
          dy = y + 0.5 - v;
        const forward = dx * Math.sin(course) - dy * Math.cos(course);
        const view = dx * Math.sin(heading + look) - dy * Math.cos(heading + look);
        const score = Math.hypot(dx, dy) - (0.36 + 0.24 * lead) * forward - 0.26 * view;
        nearby.push({t: tile(z, x, y), score});
      }
    nearby.sort((a, b) => a.score - b.score);
    nearby.forEach(({t}, i) => {
      const cost = (COST[z].first + COST[z].step * i) * (1 - 0.3 * climb);
      rows.push(
        {t, k: 'dem', cost, kinds: ['terrarium']},
        {t, k: 'rgb', cost: cost + PHOTO_AFTER, kinds: ['eox']},
      );
    });
  }
  return rows;
}
