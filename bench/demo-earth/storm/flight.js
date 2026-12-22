import {makeTrack} from '../flight/track.js';
import {LIFE} from './cell.js';

// Time, kilometres, east/south metres, tilt from nadir and compass course.
// The second half passes through the southern flank and into the port.
export const chase = makeTrack([
  [0, 340, 5000, 9000, 2, 5],
  [5, 86, 3900, 16900, 12, -2],
  [10, 23, 1800, 23200, 50, -2],
  [16, 8.4, -5100, 17600, 79, 22],
  [23, 7, -9100, 14500, 85, 40],
  [29, 10.7, -5900, 10500, 75, 37],
  [34, 7.6, 0, 6100, 81, 18],
  [38, 3.4, 2030, 1310, 68, -7],
  [42, 0.41, 1800, 110, 66, -102],
  [47, 0.085, 750, 350, 79, -92],
  [53, 0.024, 430, 409, 86, -82],
  [LIFE, 0.004, 330, 415, 88, -83],
]);
export const cellViews = {
  growth: [16, 4, 8.5, true],
  anvil: [18, 29, 8.5, false],
  curtain: [20, 34, 8.5, false],
  electric: [22, 30.6, 19.08, true],
  stormSpace: [4.8, 29, 8.5, false],
  clearing: [53, 51, 8.5, true],
};
