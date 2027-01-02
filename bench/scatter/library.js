import {trees} from './trees.js';
import {baker} from './baker/index.js';
import {terrain} from './terrain/index.js';
import {diorama} from './diorama.js';
import {plants} from '../botany/main.js';
import {hedges} from '../hedgerow/main.js';
import {rocks} from '../rocks/study/main.js';
import {lights} from '../botany/studio.js';
import {assertPreset,presetFile} from '../../src/core/presets.js';

export const families={plants,hedges,trees,rocks,diorama,terrain,baker};
export const SCHEMA='three-kit/scatter';
export const defaultLook={light:'day',pbr:true,wire:false};
export function encode(family,recipe,look){
  return presetFile(SCHEMA,1,{family,recipe,look});
}
export function decode(file){
  // Import the two existing authoring formats without rerunning physics.
  if(file?.schema==='three-kit/rock-group'){
    const {profile,seed,clusters,wetness,rocks:poses}=file;
    file=encode('rocks',{...rocks.defaults,kind:profile,seed,clusters,count:poses?.length,wet:wetness*100,saved:file},defaultLook);
  }else if(file?.schema==='three-kit/hedgerow'){
    const {kind,seed,form,view,plan}=assertPreset(file,'three-kit/hedgerow',1);
    file=encode('hedges',{...hedges.defaults,kind,seed,form,view,plan,quality:view==='sprig'?'fine':'auto'},defaultLook);
  }
  const {family,recipe,look}=assertPreset(file,SCHEMA,1);
  if(typeof family!=='string'||!Object.hasOwn(families,family))throw Error('Unknown family');
  const owner=families[family];
  if(typeof recipe?.kind!=='string'||!Object.hasOwn(owner.items,recipe.kind)||
    !Number.isSafeInteger(recipe.seed)||recipe.seed<1||recipe.seed>=Number.MAX_SAFE_INTEGER||
    typeof recipe.view!=='string'||!owner.validate(recipe)||
    typeof look?.light!=='string'||!Object.hasOwn(lights,look.light)||typeof look.pbr!=='boolean'||typeof look.wire!=='boolean'){
    throw Error('Invalid scatter preset');
  }
  return structuredClone({family,recipe,look});
}
export function describe(family,recipe){
  const item=families[family].items[recipe.kind];
  return {title:item.title??item.name,subtitle:item.latin??item.label};
}
