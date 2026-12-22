import {positionView} from '../flight/atlantic.js';
import {makeTrack} from '../flight/track.js';
import {direction, ORBIT} from '../navigation.js';
export const valley = direction(43.469598517, 2.58165484);
export const here = (s) => s.up.dot(valley) > 0.999995;
export function place(s, x, z, km, tilt, bearing) {
  positionView(s, [
    43.469598517 - z * 0.000008995 + x * 0.0000000477,
    2.58165484 + x * 0.00001235272 + z * 0.00000006545,
    km,
    (tilt * 180) / Math.PI,
    (bearing * 180) / Math.PI,
  ]);
}
// Time in seconds, height in km MSL, Lambert offsets, tilt and bearing.
const route = makeTrack(
  [
    [0, ORBIT, 0, 0, 0, 0],
    [6, 2250, -18000, 0, 0, 0],
    [13, 315, -16200, -940, 3, 35],
    [19, 58, -7800, -850, 7, 70],
    [25, 12, -3680, -410, 16, 83],
    [31, 4.7, -1540, -230, 21, 88],
    [36, 2.1, -791, -179, 26, 88],
    [41, 1.28, -622, -160, 36, 90],
    [47, 0.822, -564, -155, 51, 89],
    [53, 0.486, -470, -156, 65, 91],
    [59, 0.405, -336, -158, 70, 95],
    [66, 0.385, -166, -158, 75, 92],
    [72, 0.392, -34, -162, 73, 118],
    [78, 0.402, 65, -109, 68, 155],
    [83, 0.393, 103, 1, 69, 137],
    [89, 0.398, 222, 52, 75, 91],
    [96, 0.384, 344, 33, 78, 79],
    [100, 0.356, 421, 21, 82, 85],
    [102, 0.356, 449, 25, 81, 104],
    [107, 0.409, 529, 63, 73, 172],
    [113, 0.468, 513, 173, 68, 250],
    [120, 0.462, 323, 169, 68, 302],
    [129, 0.431, 77, 91, 72, 304],
    [135, 0.433, -94, -29, 72, 295],
    [139, 0.496, -222, -92, 59, 274],
    [144, 0.852, -404, -136, 42, 242],
    [149, 2.7, -561, -101, 19, 183],
    [155, 24, -528, 0, 4, 91],
    [162, 665, -321, 0, 1, 21],
    [170, ORBIT, 0, 0, 0, 0],
  ],
  place,
);
export function homePose(s, t) {
  route(s, t);
  const bank = (centre, width) => Math.exp(-(((t - centre) / width) ** 2));
  s.roll = 0.12 * bank(74, 5) - 0.14 * bank(86, 5) + 0.19 * bank(108, 6) - 0.11 * bank(140, 5);
}
export function valleyLoop(s, t) {
  homePose(s, t + 53);
}
export function bridgeView(s) {
  place(s, -111, -249, 0.459, 1.13, 2.38);
}
export function meadow(s) {
  place(s, 424, 21, 0.354, 1.46, 4.71);
}

// Leave the village under the deck, climb west through it towards Mazamet,
// then turn and look back over the valley.
export const SEA = {seconds: 64, cover: 0.62};
export const seaClimb = makeTrack(
  [
    [0, 0.47, 420, 20, 80, 268],
    [8, 0.5, -180, 0, 84, 268],
    [24, 1.18, -1500, -40, 82, 266],
    [34, 1.42, -2350, -90, 80, 262],
    [42, 1.45, -2950, -190, 79, 250],
    [52, 1.45, -3300, -500, 79, 160],
    [58, 1.45, -3150, -720, 80, 92],
    [64, 1.45, -2700, -760, 80, 86],
  ],
  place,
);

// Under broken cloud, looking towards a low sun.
export function shaftView(s) {
  place(s, -300, -60, 0.47, 1.66, 1.27);
}
