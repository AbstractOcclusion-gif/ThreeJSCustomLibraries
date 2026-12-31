// The cloud circuit's centre line: points in metres from its start line, which faces +Z. A long straight, a climbing
// left sweep, a fast downhill right, a chicane, a rising hairpin and the way back. Pure data: the race tests drive it.
export const CLOUD_CIRCUIT = Object.freeze({
 points: Object.freeze([
  [0, 0, 0], [0, 0, 120], [10, 4, 240], [60, 12, 340], [160, 18, 400], [270, 14, 380], [340, 4, 300], [350, -6, 190],
  [300, -14, 100], [220, -18, 60], [160, -12, -10], [190, -4, -100], [280, 4, -160], [330, 12, -260], [290, 18, -360],
  [190, 16, -400], [90, 8, -360], [30, 2, -260], [5, 0, -130],
 ]),
 // Where the start line stands in the sky (m): among the tops of the cloud field.
 origin: Object.freeze([-170, 1540, 900]),
 route: Object.freeze({bankSpeed: 30, maxBank: .42, bankSmoothing: 40}),
 road: Object.freeze({width: 14, kerb: 1, rail: .78, fence: 2.6, deck: .9}),   // guardrails and catch fences on both sides: the sky is below
 laps: 3,
});
export const cloudCircuitPoints = () => CLOUD_CIRCUIT.points.map(point => point.map((value, axis) => value + CLOUD_CIRCUIT.origin[axis]));
