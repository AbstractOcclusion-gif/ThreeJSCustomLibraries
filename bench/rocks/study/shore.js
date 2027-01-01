import {applyShoreWetness} from '../../../src/terrain/wetness.js';

// Install the host hook once per shared material. It needs the original
// roughness chunk. Let the mineral/tissue shader replace that chunk last,
// so the ocean modifies the finished surface, never the input pigment.
const bound=new WeakSet();
export function bindShore(material,shoreBinding,settings){
  if(bound.has(material))throw Error('Shore already bound');
  const paint=material.onBeforeCompile,key=material.customProgramCacheKey();
  material.onBeforeCompile=()=>{};
  try{applyShoreWetness(material,shoreBinding,settings)}
  catch(error){material.onBeforeCompile=paint;throw error}
  const shore=material.onBeforeCompile;
  material.onBeforeCompile=function(shader,renderer){
    shore.call(this,shader,renderer);
    paint.call(this,shader,renderer);
  };
  material.customProgramCacheKey=()=>key+'|shore-wetness';
  bound.add(material);
  return material;
}
