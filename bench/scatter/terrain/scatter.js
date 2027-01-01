import * as T from 'three';
import {seededRandom} from '../../../src/core/hash.js';
import {prepare} from '../../botany/studio.js';
import {catalogue,generate} from '../../botany/catalogue.js';
import {plantMaterial} from '../../botany/surface.js';
import {breeze} from '../../botany/breeze.js';
import {createStone,finishes} from '../../rocks/study/shape.js';
import {stoneMesh} from '../../rocks/study/formation.js';
import {materials} from '../../rocks/study/material.js';
import {bakeObject} from '../baker/bake.js';
import {HALF,profiles,pathX} from './land.js';

const counts={plants:92,rocks:54};
const stoneLevel={far:1,field:2,fine:3};
const sizes={clover:1.55,daisy:1.09,seedStalk:.82};
export function createPatch({seed,kind},field,lod,isStone,wind,group){
  const {rock,plant}=group??profiles[kind],count=group?.sites.length??(isStone?counts.rocks:counts.plants);
  const close=!!group&&lod==='fine';
  const random=seededRandom(seed+(isStone?91:37)),level=group?(close?5:3):stoneLevel[lod];
  const plain=new T.MeshStandardMaterial({roughness:.83,vertexColors:!isStone,side:isStone?T.FrontSide:T.DoubleSide,
    color:isStone?finishes[rock].color:0xffffff});
  let mesh,depth,stone,surface,disposeSource;
  if(isStone){
    stone=createStone(seed,rock);
    surface=materials(rock);
    mesh=stoneMesh(stone,surface,level,count);
    disposeSource=()=>{stone.dispose();surface.dispose()};
  }else{
    const geometry=prepare(generate(plant,seed,lod==='far'?'old':close?'macro':'field'));
    surface=plantMaterial();
    mesh=new T.InstancedMesh(geometry,surface.mat,count);
    depth=new T.MeshDepthMaterial({depthPacking:T.RGBADepthPacking,side:T.DoubleSide});
    for(const material of [plain,surface.mat,depth])breeze(material,wind);
    mesh.customDepthMaterial=depth;
    disposeSource=()=>{geometry.dispose();surface.mat.dispose();depth.dispose()};
  }
  mesh.castShadow=mesh.receiveShadow=true;
  const original=mesh.geometry,live=mesh.material;
  const obj=new T.Object3D(),color=new T.Color();
  // Stable placements across LOD and material switches. Keep the centre
  // open, with occasional loose scree on the track and flowers at its lip.
  for(let i=0;i<count;i++){
    if(group){
      const {x,y,z,scale,yaw,tint=1}=group.sites[i];
      obj.scale.setScalar(scale);obj.rotation.y=yaw;
      const base=isStone?(stone.base+stone.height*group.burial)*scale:0;
      obj.position.set(x,(y??field.heightAt(x,z))-base,z);
      obj.updateMatrix();mesh.setMatrixAt(i,obj.matrix);mesh.setColorAt(i,color.setScalar(tint));
      if(isStone)original.attributes.stage.setXYZ(i,1,0,level+1);
      continue;
    }
    const z=(random()*2-1)*(HALF-.13),side=random()<.5?-1:1;
    const edge=pathX(z),width=HALF-.14-side*edge;
    const t=isStone?.12+random()*.87:.29+.69*random();
    const x=edge+side*t*width;
    const scale=isStone?.036+.28*Math.pow(random(),3):sizes[plant]*(.55+random()*.58);
    obj.scale.setScalar(scale);
    obj.position.set(x,field.heightAt(x,z)-(isStone?(stone.base+stone.height*.22)*scale:.006),z);
    obj.rotation.y=random()*Math.PI*2;
    obj.updateMatrix();mesh.setMatrixAt(i,obj.matrix);
    mesh.setColorAt(i,color.setScalar(.72+.42*random()));
    if(isStone)original.attributes.stage.setXYZ(i,1,0,level+1);
  }
  let baked;
  return {mesh,scope:isStone?'rocks':'plants',
    select(renderer,mode,detail,wet=0){
      if(mode==='baked'&&!baked&&renderer){
        baked=bakeObject(renderer,original,{rock:isStone?rock:null,profile:catalogue[plant]?.profile,wind,close});
      }
      if(isStone){surface.relief.value=+detail;surface.water.value=wet}
      else surface.configure(catalogue[plant].profile,detail);
      baked?.configure(detail,wet);
      const atlas=mode==='baked'&&baked;
      mesh.geometry=atlas?baked.geometry:original;
      mesh.material=atlas?baked.material:mode==='plain'?plain:live;
    },
    get bytes(){return baked?.bytes??0},
    dispose(){baked?.dispose();disposeSource();plain.dispose();mesh.dispose()}
  };
}
