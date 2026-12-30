import {SIM_WINDOW_DEFAULTS} from '../../src/water/index.js';

// The block of coast. The mesh is 2 units long, cliff towards -Z and sea towards +Z; everything else is in metres.
export const MESH = Object.freeze({scale: 26, level: -.115, metalness: 0, heightCell: .12});   // level: of the sea, in the mesh's own units
// The water, as shares of the mesh's half size: a little inside its cut sides, so the rock frames it.
export const BLOCK = Object.freeze({halfX: .965, front: .915, back: -.35, floor: -.985});
export const SHORE = Object.freeze({half: 34, inset: .93, outside: -10, resolution: 512});   // inset: share of the mesh the ground is trusted to; beyond, its edge goes on. outside: m, ground where its ragged edge has none
export const SURF = Object.freeze({amplitude: .55, bandDepth: 5, period: 7, crestLength: 60, swashAmplitude: 1});
// Keep the fade outside the glass, including the half-texel shift when the window snaps.
// The wave solver uses a grid Laplacian: scale its coefficient by the squared cell-size ratio.
const halfSizeMeters = 18, resolution = 128;
const wakeCell = 2 * halfSizeMeters / resolution;
const referenceCell = 2 * SIM_WINDOW_DEFAULTS.halfSizeMeters / SIM_WINDOW_DEFAULTS.resolution;
const wake = Object.freeze({resolution, halfSizeMeters, edgeFadeTexels: 4, waveSpeed: SIM_WINDOW_DEFAULTS.waveSpeed * (referenceCell / wakeCell) ** 2});
// The surface is only drawn over the block: 8, 16 and 32 m half-spans cover the 16.5 m half-block with room for wave displacement.
export const SURFACE = Object.freeze({wake, clipmap: {gridResolution: 64, finestCellMeters: .25, outerRadiusMeters: 32}, fft: {cascades: 3}});
export const CAUSTICS = Object.freeze({halfSize: 34, ripples: 3.5, rippleSpeed: .5});   // the light on the ground and in the beams: fine lines, calmer than the ripples
export const SEA = Object.freeze({waterType: 'Coastal 1C', heading: 270, density: .55, bodyLight: .35});
// The skiff. floating: share of the hull's height in the buoyant box. drift: m/s2 the wind and the current push it with, x and z.
// ring: where the rope is tied, shares of its height and length.
export const SKIFF = Object.freeze({length: 4.6, floating: .6, drift: Object.freeze([.2, -.13]), ring: Object.freeze([.86, .49]),
  buoyancy: Object.freeze({buoyancy: 2.5, waveDriftStrength: .5, waterAngularDamping: 10}), ripples: Object.freeze({rippleRadiusScale: 6, displaceScale: .6})});
// Its anchor. scope: m in the plane before the rope pulls. lean: 0 lies flat, 1 half up.
export const ANCHOR = Object.freeze({position: Object.freeze([-8.5, 20.5]), length: 1.1, thickness: .05, lean: .45, scope: 5, stiffness: 1.2, damping: .8, seenFrom: 300,
  look: Object.freeze({color: 0x7a5c48, metalness: .35, roughness: .85}), rope: Object.freeze({segments: 14, slack: 1.05, gravity: 2.5, damping: .03, friction: .8})});
// The reef fish. scale: the world they swim in is this many times smaller. size: of the fish in it. floor: m between two heights, and how many of them a rock is felt from.
export const REEF = Object.freeze({counts: Object.freeze({sardine: 38, mackerel: 8, barracuda: 2, blue_tang: 5, yellow_tang: 7, clownfish: 6}), size: 1, scale: 1.7, from: Object.freeze([-14.7, -11, 10.5]), to: Object.freeze([14.7, -1.3, 22.8]),
  floor: Object.freeze({cell: .5, reach: 2}),
  // The fish the kit has no profile for, each from the nearest it has. depth: -0 at the surface, -1 on the ground.
  species: Object.freeze({
    sardine: {like: 'roach', size: .85, speed: 1.5, depth: -.3, rough: .3, metal: 1},
    mackerel: {like: 'roach', size: 1.35, speed: 1.7, depth: -.45, rough: .3, metal: .8},
    barracuda: {like: 'pike', size: 2.8, speed: 1.1, depth: -.4, rough: .35, metal: .8},
  })});
// Sea plants, each kind a field of the kit's grass. on: 'sand' (smooth ground) or 'rock'. depth: m of water, from and to. patch: m across,
// and how much stays bare (-1..1). scale: smallest, and what is added at most. column: of the atlas.
export const ALGAE = Object.freeze({
  seed: 7, tileSize: 24,   // m: group plants on each side of the reef into one draw per kind
  ground: Object.freeze({reach: .6, sand: .3, cliff: 1.5, sunk: .06, inset: .5}),   // m: how far round a plant the ground is felt, and what it may rise there
  kinds: Object.freeze({
    posidonia: {count: 230, on: 'sand', depth: [1.6, 11], patch: {size: 4.5, bare: -.12}, scale: [.75, .6], column: 0, ribbons: {blades: 9, rows: 4, height: .95, halfWidth: .022, lean: .34, root: .12}},
    wrack: {count: 150, on: 'rock', depth: [.9, 7], patch: {size: 3, bare: 0}, scale: [.7, .6], column: 1, cards: {height: .75, width: .5, cards: 3}},
    red: {count: 60, on: 'rock', depth: [2.5, 11], patch: {size: 2.5, bare: .1}, scale: [.6, .6], column: 2, cards: {height: .7, width: .42, cards: 3}},
    lettuce: {count: 100, on: 'rock', depth: [.7, 4], patch: {size: 2, bare: .1}, scale: [.6, .5], column: 3, cards: {height: .5, width: .42, cards: 3}},
  }),
  sway: Object.freeze({pace: .4, push: 9, across: .35, gust: 1.2, view: Object.freeze({transmission: .5, lodDistance: 38, farDensity: .8, shadowDistance: 0, recoverySeconds: 2.6})}),
  touch: Object.freeze({radius: 1.3, length: 1.2, slip: 8}),   // m; px a finger may slip and still tap
});
export const DAY = Object.freeze({hour: 15.6, sunAzimuth: 38, weather: 'clear'});   // degrees from +X towards +Z
export const LIGHT = Object.freeze({shadowBlend: .04, airDensity: .0004, objectCaustics: .55});
export const VIEW = Object.freeze({fov: 38, near: .3, far: 9000, from: [46, 19, 50], to: [0, -4, 4], closest: 6, farthest: 260});
export const SHOTS = Object.freeze({
  turn: {target: [0, -4, 3], radius: 66, height: 22, speed: .08},
  waves: {target: [0, 0, 9], radius: 30, height: 7, speed: .06},
  boat: {target: [-3, -1, 15], radius: 17, height: 4, speed: .06},
  reef: {target: [-2, -4.5, 17], radius: 15, height: -.5, speed: .16, arc: [Math.PI / 2, .55]},
  cut: {target: [0, -5, 14], radius: 38, height: -1, speed: .05},
});
