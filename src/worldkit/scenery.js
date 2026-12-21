// Authored look settings and deterministic scatter; no renderer dependencies.
import {seededRandom} from '../core/hash.js';
export const WORLD_LOOKS=Object.freeze({
  woodland:Object.freeze({fog:0x9bbfa3,grass:0x87a14b,soil:0x805b3d,rock:0x867b65,far:0x547b70,mid:0x496a4c,near:0x304b39,topTexture:'grass_ground',soilTexture:'brown_mud_03',grassScale:1}),
  coast:Object.freeze({fog:0xaacccd,grass:0xb8ac69,soil:0xaa865b,rock:0x9a8d7b,far:0x73999c,mid:0x6d8d85,near:0x526e63,topTexture:'gravelly_sand',soilTexture:'gravelly_sand',grassScale:.3}),
  frost:Object.freeze({fog:0xc2d8e6,grass:0xd9e9eb,soil:0x788591,rock:0x8c9ca9,far:0x8aa6bd,mid:0x6d8b9b,near:0x425d72,topTexture:'snow_02',soilTexture:'mossy_rock',grassScale:.15}),
  grotto:Object.freeze({fog:0x547277,grass:0x709a79,soil:0x514b51,rock:0x677579,far:0x394b60,mid:0x344c53,near:0x283a42,topTexture:'mossy_rock',soilTexture:'mossy_rock',grassScale:.45})
});
export const WORLD_APPEARANCE=Object.freeze({theme:'woodland',density:.65,depth:1,foreground:true,textures:true});
export function resolveWorldAppearance(value={}) {
  if(!value||typeof value!=='object'||Array.isArray(value))throw Error('Invalid appearance');
  const a={...WORLD_APPEARANCE,...value};
  if(!Object.hasOwn(WORLD_LOOKS,a.theme)||!Number.isFinite(a.density)||a.density<0||a.density>1||!Number.isFinite(a.depth)||a.depth<.5||a.depth>2||typeof a.foreground!=='boolean'||typeof a.textures!=='boolean')throw Error('Invalid world appearance settings');
  return a;
}
export function scatterWorldSurface({seed,span,count,depth,heightAt,accept=()=>true}) {
  if(!Number.isSafeInteger(seed)||!Number.isSafeInteger(count)||count<0||count>5000||!span.every(Number.isFinite)||span[1]<=span[0]||!depth.every(Number.isFinite)||depth[1]<depth[0])throw Error('Invalid scatter settings');
  const random=seededRandom(seed),out=[];
  for(let i=0;i<count;i++){
    const x=span[0]+(span[1]-span[0])*random(),z=depth[0]+(depth[1]-depth[0])*random(),scale=.65+random()*.7,y=heightAt(x,z),yaw=random()*Math.PI*2;
    if(Number.isFinite(y)&&accept(x,y,z))out.push({x,y,z,scale,yaw});
  }
  return out;
}
