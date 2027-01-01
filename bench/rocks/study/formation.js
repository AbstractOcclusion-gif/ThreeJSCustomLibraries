import * as T from 'three';
import {presetFile,assertPreset} from '../../../src/core/presets.js';
import {createStone,finishes,MAX_COUNT,LEVELS} from './shape.js';
import {materials} from './material.js';

// Only final local transforms and appearance travel to a scene. No worker,
// collision data or generation of a new scatter layout on the loading path.
const SCHEMA='three-kit/rock-group',VERSION=1;
export function saveGroup({profile,seed,clusters},wetness,sites){
  const rocks=sites.map(s=>[s.x,s.y,s.z,...s.quaternion.toArray(),...s.scale.toArray(),s.tint,s.phase]);
  return presetFile(SCHEMA,VERSION,{profile,seed,clusters,wetness,rocks});
}
export function readGroup(data){
  const {profile,seed,clusters,wetness,rocks}=assertPreset(data,SCHEMA,VERSION);
  if(typeof profile!=='string'||!Object.hasOwn(finishes,profile)||!Number.isSafeInteger(seed)||seed<1||
    ![1,3].includes(clusters)||!Number.isFinite(wetness)||wetness<0||wetness>1||
    !Array.isArray(rocks)||!rocks.length||rocks.length>MAX_COUNT)throw Error('Invalid group settings');
  return rocks.map(row=>{
    if(!Array.isArray(row)||row.length!==12||!row.every(Number.isFinite)||
       row.some(n=>Math.abs(n)>128)||row[1]<0||row[1]>16||
       Math.abs(Math.hypot(...row.slice(3,7))-1)>.0001||
       row.slice(7,11).some(n=>n<=0||n>4))throw Error('Invalid stone pose');
    const [x,y,z]=row;
    return {x,y,z,quaternion:new T.Quaternion().fromArray(row,3),scale:new T.Vector3().fromArray(row,7),tint:row[10],phase:row[11]};
  });
}
export function stoneMesh(stone,mats,index,capacity){
  const geometry=stone.level(index);
  const a=new T.InstancedBufferAttribute(new Float32Array(capacity*3),3);
  geometry.setAttribute('stage',a);
  const mesh=new T.InstancedMesh(geometry,index<2?mats.far:mats.near,capacity);
  mesh.customDepthMaterial=mats.depth;
  mesh.receiveShadow=mesh.castShadow=true;
  return mesh;
}

// One static batch per recipe, host tile and LOD. Positive uniform scale
// and yaw keep the original contact plane and preserve stone proportions.
export function createRockBatch(recipe,placements=[{}],level=2){
  if(!Number.isInteger(level)||level<0||level>=LEVELS||!placements.length)throw Error('Invalid rock batch');
  const sites=readGroup(recipe);
  const transforms=placements.map(({x=0,y=0,z=0,yaw=0,scale=1})=>{
    if(![x,y,z,yaw,scale].every(Number.isFinite)||scale<=0)throw Error('Invalid placement');
    return new T.Matrix4().makeRotationY(yaw).scale(new T.Vector3(scale,scale,scale)).setPosition(x,y,z);
  });
  const stone=createStone(recipe.seed,recipe.profile),mats=materials(recipe.profile);
  mats.water.value=recipe.wetness;
  const mesh=stoneMesh(stone,mats,level,sites.length*transforms.length);
  const local=new T.Matrix4(),point=new T.Vector3(),color=new T.Color();
  let i=0;
  for(const transform of transforms)for(const site of sites){
    local.compose(point.set(site.x,site.y,site.z),site.quaternion,site.scale);
    mesh.setMatrixAt(i,local.premultiply(transform));
    mesh.setColorAt(i,color.setScalar(site.tint));
    mesh.geometry.attributes.stage.setXYZ(i++,1,site.phase,level+1);
  }
  mesh.computeBoundingSphere();
  return {mesh,water:mats.water,dispose(){mesh.removeFromParent();mesh.dispose();mats.dispose();stone.dispose()}};
}
