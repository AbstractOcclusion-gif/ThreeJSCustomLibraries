// Shared pure contact-deformation calibration. The heightfield and section soil
// retain ownership of their geometry, collision and displaced-material handling.
export const SNOW_DEFAULTS = Object.freeze({
  driftDepth: 0.31, // mean undisturbed depth on flat ground
  driftVariation: 0.12, // drifts add or remove up to this much
  driftSize: 7, // width of a drift across the wind
  driftHeading: 35, // degrees the wind blows along: 0 = +X, 90 = +Z; drifts stretch this way
  coverFrom: 0.015, // the ground shows through below this depth
  coverFull: 0.11, // fully covered from this depth
  packedShare: 0.4, // share of the fresh depth left under a fully packed track: lower sinks deeper (needs snowTrackRims)
  rimShare: 0.5, // share of the displaced snow pushed up around a track
  rimMaxRise: 0.12, // highest a rim may stand above the deepest fresh drift
});

export const CONTACT_SURFACES = Object.freeze({
  mud: {print: 0.06, impact: 0.29, rimShare: 0.35, chip: {color: 0x59412d, bounce: 0, groundMotion: {stick: true}}},
  sand: {
    print: 0.09,
    impact: 0.24,
    rimShare: 0.6,
    chip: {color: 0xcdb78d, bounce: 0, groundMotion: {slope: 0.1, drag: 8, spin: 0.45}},
  },
  snow: {
    print: 0.12,
    impact: 0.45,
    load: 0.7,
    impactLoad: 1,
    chip: {color: 0xd9e4e9, bounce: 0.12, groundMotion: {slope: 0.1, drag: 8, spin: 0.45}},
  },
});
export const TERRAIN_CONTACT=Object.freeze({printSpacing:.24,cooldown:.24,impactSpeed:2.7,printDepthShare:.36,falloffStart:.15});
export function contactFalloff(distanceShare){
 const t=Math.max(0,Math.min(1,(distanceShare-TERRAIN_CONTACT.falloffStart)/(1-TERRAIN_CONTACT.falloffStart)));
 return 1-t*t*(3-2*t);
}
export function packedSnowHeight(soil,packed,fresh,load,falloff){
 return soil+packed+(fresh-packed)*(1-load*falloff);
}
