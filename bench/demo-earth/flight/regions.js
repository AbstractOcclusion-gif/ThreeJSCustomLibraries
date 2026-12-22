import {positionView} from './atlantic.js';

// Each tour has its own local sun and camera path. Unrecognised packs use
// their geographic centre and a daylight inspection view.
const volcano = {
  view: [38.423, -28.342, 3.45, 62, 321],
  hours: 6,
  title: 'Circle Pico',
  seconds: 48,
  sample(s, t) {
    const theta = (t / 48) * 2 * Math.PI - 0.72;
    const radius = 5 + 0.7 * Math.cos(theta);
    positionView(s, [
      38.468 - (radius * Math.cos(theta)) / 111,
      -28.399 - (radius * Math.sin(theta)) / 87,
      3.55 + 0.24 * Math.cos(theta),
      68,
      (theta * 180) / Math.PI,
    ]);
  },
};

const valley = {
  view: [43.452, 2.608, 2.35, 54, 312],
  hours: 1,
  title: 'Thoré valley',
  seconds: 42,
  sample(s, t) {
    const u = Math.min(1, t / 42);
    const sweep = Math.sin(Math.PI * u);
    positionView(s, [
      43.46 + 0.016 * u + 0.002 * sweep,
      2.49 + 0.16 * u,
      2.95 - 0.86 * sweep,
      34 + 14 * sweep,
      83 - 9 * Math.sin(2 * Math.PI * u),
    ]);
  },
};

export function excursion(name) {
  if (name === 'Pico · Açores') return volcano;
  if (name === 'Lacabarède · Thoré' || name === 'Thoré · Horizon') return valley;
}
