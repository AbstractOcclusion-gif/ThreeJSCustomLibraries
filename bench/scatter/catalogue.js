import {catalogue} from '../botany/catalogue.js';
import {validAge} from '../botany/lifecycle.js';
import {species} from '../hedgerow/shoot.js';
import {finishes} from '../rocks/study/shape.js';

// Identity follows the generator. Placement and membership never change a file key.
export const sources={plants:catalogue,hedges:species,rocks:finishes};
export const collections={
  shallows:{title:'Mediterranean Shallows',types:['plants/posidonia','plants/lettuce','plants/redFan','rocks/schist','rocks/limestone','rocks/slab']},
  pebbles:{title:'Beach pebbles',types:['rocks/coast','rocks/schist','rocks/limestone']}
};
const entries=Object.entries(sources).flatMap(([source,items])=>
  Object.entries(items).map(([kind,item])=>({
    type:source+'/'+kind,source,kind,title:item.title??item.name,
    revision:'B02',motion:source==='rocks'?'fixed':'breeze',
    biomes:[],habitats:[],...item.site
  })));

export function findTypes({type,source,collection,biome,habitat}={}){
  if(collection&&!Object.hasOwn(collections,collection))return [];
  return entries.filter(e=>(!type||e.type===type)&&(!source||e.source===source)&&
    (!collection||collections[collection].types.includes(e.type))&&
    (!biome||e.biomes.includes(biome))&&(!habitat||e.habitats.includes(habitat)));
}

export function validSnapshot({source,kind,age,clock}){
  return age===undefined||(!clock&&validAge(age)&&source==='plants'&&!!catalogue[kind]?.life);
}

export function prototypeKey({source,kind,seed,quality,clock,clip,age}){
  const [entry]=findTypes({type:source+'/'+kind});
  if(!entry||!validSnapshot({source,kind,age,clock})||!Number.isSafeInteger(seed)||seed<1||!['field','fine'].includes(quality)||
    (clock&&kind!=='dandelion')||(clip&&source!=='hedges'))throw Error('Invalid prototype');
  const form=age!==undefined?'age-'+age:clock?'seed-head':clip?'clipped':'natural';
  return [entry.type,entry.revision,seed,form,quality].join('/');
}
