// Where things stand on the beach. Metres; x along it, and z from the waterline at its middle (+ to the sea).
export const VIEW = Object.freeze({fov: 50, near: .15, far: 9000, from: [-17, 2.6, -9], to: [6, .7, 12], closest: 1, farthest: 220, overGround: .35});
export const DAY = Object.freeze({hour: 17.42, sunsetAzimuth: 66});   // degrees from +X towards +Z, the sea: low and a little to the right
export const SEA = Object.freeze({waterType: 'Open ocean II', heading: 270, offFieldDepth: 40});   // the waves run to -Z
export const LIGHT = Object.freeze({shadowDistance: 150, shadowCascades: 3, airDensity: .0016});
export const SURFACE = Object.freeze({fft: {cascades: 3}});   // as the diorama: a quarter of the wave passes less
// The caustics and the foam that lasts are drawn in a square round the point looked at, however far: wide borders, so none shows.
export const WINDOWS = Object.freeze({caustics: {edgeFade: .3}, wake: {edgeFadeTexels: 48, leadMeters: Infinity}});
export const RINGS = Object.freeze({cells: 96, cellSize: .4, levels: 8, perFrame: 1});
export const GROUND_REACH = 100;   // m from the camera to the middle of the fine ground at most, so the ground under the camera stays fine enough
// [x, z, size, seed], as the shore rocks of the ocean demo: an outcrop in the surf, stones along the waterline, a few on the sand.
export const ROCKS = Object.freeze([
  [9, 12, 3.6, 3], [15.5, 14.5, 3.4, 8], [4.5, 15, 2.6, 21], [13, 19, 3.8, 34], [27, 17, 4.6, 5],
  [-3, 3.5, .9, 13], [-6, 5.5, 1.4, 34], [-4.6, 2, .45, 2], [1.4, 1, .35, 55], [18, 4, 1.1, 17], [20, 2.6, .5, 23],
  [-22, 9, 2.4, 41], [-26, 12, 3, 9], [-13, -9, .6, 7], [6, -7, .45, 11], [-11.6, -8, .3, 19],
]);
export const LIFE = Object.freeze({
  centre: [0, -52], camp: [-6, -15],
  plants: {radius: 46, treeLine: 4.6, bushLine: 3.6, grassLine: 2.7, trees: 14, bushes: 46, grass: 15000},
  fish: {from: [-14, -4, 20], to: [22, -.7, 42], counts: {sardine: 34, mackerel: 12}, size: .8},
});
export const SHOTS = Object.freeze({
  surf: {target: [8, 1, 12], radius: 24, height: 3.2, speed: .05},
  fire: {target: [-4, 1.6, -15], radius: 9, height: 1.8, speed: .09},
  bay: {target: [0, 2, 0], radius: 95, height: 34, speed: .05},
});
