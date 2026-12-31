// The island demo. The mesh is about 1.9 units across, a peak in a ring of sand on a shelf of rock; everything else is in metres.
export const MESH = Object.freeze({scale: 85, level: -.139, metalness: 0, heightCell: .3});   // level: of the sea, in the mesh's own units
// The sand under and around the mesh. inner: from there out, shares of the mesh's radius. depth: under the shelf, showing in its holes and
// round its rocks. edge: where it starts to fall, to `deep` at `outer`. swell: m its dunes rise, `dune` m apart.
export const SEABED = Object.freeze({inner: .45, edge: .84, outer: 2.4, depth: 6.5, deep: 40, swell: .7, dune: 14, seed: 5, rings: 70, segments: 180, color: 0xb59a78, roughness: 1});
export const SHORE = Object.freeze({half: 130, resolution: 768});   // the slope is well under way at its border
export const SURF = Object.freeze({amplitude: 1.1, bandDepth: 5, period: 8, crestLength: 80});
export const SEA = Object.freeze({waterType: 'Open ocean II', heading: 270});   // the waves run to -Z
export const WAKE = Object.freeze({leadMeters: 26});   // the camera turns round the peak: the foam stays on the shore in front of it
export const DAY = Object.freeze({hour: 15.8, sunAzimuth: 35, weather: 'clear'});   // degrees from +X towards +Z
export const LIGHT = Object.freeze({shadowDistance: 260, airDensity: .0006, scanSeconds: 2});
export const VIEW = Object.freeze({fov: 45, near: .3, far: 9000, from: [72, 24, 112], to: [0, 5, 0], closest: 2, farthest: 700, overGround: .6});
export const SHOTS = Object.freeze({
  turn: {target: [0, 6, 0], radius: 135, height: 36, speed: .04},
  beach: {target: [0, 1, 32], radius: 28, height: 4.5, speed: .06},
  peak: {target: [0, 17, -10], radius: 58, height: 25, speed: .05},
  high: {target: [0, 0, 0], radius: 70, height: 150, speed: .03},
});
