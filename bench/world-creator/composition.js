import {createWorldComposition as createComposition} from '../../src/worldkit/three/composition.js';
const TEXTURE_URLS=import.meta.glob('../../assets/terrain/{grass_ground,brown_mud_03,gravelly_sand,snow_02,mossy_rock}/{color,normal,roughness}.jpg',{eager:true,query:'?url',import:'default'});
export const textureUrl=(id,role)=>TEXTURE_URLS['../../assets/terrain/'+id+'/'+role+'.jpg'];
export function createWorldComposition(scene,stage,runtime,doc){return createComposition(scene,stage,runtime,doc,{textureUrl});}
