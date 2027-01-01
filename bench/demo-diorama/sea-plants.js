export const SURF = Object.freeze({amplitude: .55, bandDepth: 5, period: 7, crestLength: 60, swashAmplitude: 1});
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

// Shared horizontal flow in the field's wind units. The cross-wave takes
// 1.7 swell cycles. Hosts may add a steady current or supply their wave period.
export function seaFlow(out,time,current,period=SURF.period){
  const {push,across}=ALGAE.sway,phase=time*2*Math.PI/period;
  out.x=(current?.x??0)+push*across*Math.sin(phase/1.7);
  out.z=(current?.z??0)-push*Math.sin(phase);
  return out;
}
