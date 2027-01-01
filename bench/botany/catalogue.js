import {GROUND_KINDS} from '../../src/vegetation/ground-kinds.js';
import {seededRandom} from '../../src/core/hash.js';
import {dandelion} from './dandelion.js';
import {daisy,clover} from './flowers.js';
import {fern,seedStalk,leafLitter} from './understory.js';

export const catalogue={
  daisy:{make:daisy,title:'Daisy',latin:'Leucanthemum vulgare',part:'Flower',profile:'oxeyeDaisy',angle:[.19,1.08,.86]},
  clover:{tab:'Clover',make:clover,title:'White clover',latin:'Trifolium repens',part:'Flower',profile:'whiteClover',angle:[.29,.97,.78]},
  fern:{tab:'Fern',make:fern,title:'Wood fern',latin:'Dryopteris filix-mas',part:'Fiddlehead',profile:'woodFern',angle:[.21,.64,1]},
  seedStalk:{make:seedStalk,title:'Seed stalk',latin:'Hordeum murinum',part:'Ear',profile:'barley',angle:[.19,.25,1]},
  leafLitter:{tab:'Litter',make:leafLitter,title:'Leaf litter',latin:'Autumn study · mixed leaves',part:'Veins',profile:'oak',angle:[.15,1.82,.79]},
  dandelion:{make:dandelion,title:'Dandelion',latin:'Taraxacum officinale',part:'Bloom',profile:'dandelion',angle:[.26,.84,.79]}
};
// The original is the kit's live field generator. The two study modes use the same metre-scale contract.
export function generate(kind,seed,mode,clock=false){
  const random=seededRandom(seed);
  if(mode==='old')return GROUND_KINDS[kind](random);
  return catalogue[kind].make(random,mode==='macro',clock&&kind==='dandelion');
}
