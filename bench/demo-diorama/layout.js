// The block of coast. The mesh is 2 units long, cliff towards -Z and sea towards +Z; everything else is in metres.
export const MESH = Object.freeze({scale: 26, level: -.115, metalness: 0, heightCell: .12});   // level: of the sea, in the mesh's own units
// The water, as shares of the mesh's half size: a little inside its cut sides, so the rock frames it.
export const BLOCK = Object.freeze({halfX: .965, front: .915, back: -.35, floor: -.985});
export const SHORE = Object.freeze({half: 34, inset: .93, outside: -10, resolution: 512});   // inset: share of the mesh the ground is trusted to; beyond, its edge goes on. outside: m, ground where its ragged edge has none
export const SURF = Object.freeze({amplitude: .55, bandDepth: 5, period: 7, crestLength: 60, swashAmplitude: 1});
// The surface is only drawn over the block: rings out to its corners, and three cascades of waves instead of four.
export const SURFACE = Object.freeze({clipmap: {gridResolution: 64, finestCellMeters: .25, outerRadiusMeters: 40}, fft: {cascades: 3}});
export const SEA = Object.freeze({waterType: 'Coastal 1C', heading: 270, density: .55, bodyLight: .35});
export const DAY = Object.freeze({hour: 15.6, sunAzimuth: 38, weather: 'clear'});   // degrees from +X towards +Z
export const LIGHT = Object.freeze({shadowDistance: 130, airDensity: .0004, scanSeconds: 2});
export const VIEW = Object.freeze({fov: 38, near: .3, far: 9000, from: [46, 19, 50], to: [0, -4, 4], closest: 6, farthest: 260});
export const SHOTS = Object.freeze({
  turn: {target: [0, -4, 3], radius: 66, height: 22, speed: .08},
  waves: {target: [0, 0, 9], radius: 30, height: 7, speed: .06},
  cut: {target: [0, -5, 14], radius: 38, height: -1, speed: .05},
});
