// Sea fish of 500 to 1100 triangles for the flock of a demo: the aquarium's own have 6000, too many for a tablet.
import {FISH_SPECIES} from '../../src/flocking/index.js';

// Those the flock has no profile for, each from the nearest it has. depth: -0 at the surface, -1 on the ground.
const OWN = {
  sardine: {like: 'roach', size: .85, speed: 1.5, depth: -.3, rough: .3, metal: 1},
  mackerel: {like: 'roach', size: 1.35, speed: 1.7, depth: -.45, rough: .3, metal: .8},
  barracuda: {like: 'pike', size: 2.8, speed: 1.1, depth: -.4, rough: .35, metal: .8},
};
// For createFishFlock: sardine, mackerel, barracuda, blue_tang, yellow_tang and clownfish.
export const LIGHT_FISH = Object.freeze({
  modelsUrl: new URL('../../assets/diorama/reef-fish.json', import.meta.url).href,
  species: {...FISH_SPECIES, ...Object.fromEntries(Object.entries(OWN).map(([key, {like, ...own}]) => [key, {...FISH_SPECIES[like], ['aff_' + key]: FISH_SPECIES[like].pred ? 0 : 1, ...own, key}]))},
});
