import {mkdir,writeFile} from 'node:fs/promises';
import {createStone,layout,finishes} from './shape.js';
import {piles,bodies,collider} from './piles.js';
import {settle} from './settle.js';
import {applyPose} from './drop.js';
import {saveGroup,readGroup} from './formation.js';

// Bake the example library outside the scene. The study also ships the
// three-pile basalt recipe so the first frame needs no physics.
const output=new URL('../../../dist/groups/',import.meta.url);
await mkdir(output,{recursive:true});
const seed=41,count=36;
for(const [profile,{name}] of Object.entries(finishes)){
  const stone=createStone(seed,profile),hull=collider(stone);
  const scatter=layout(seed,profile,count);
  for(const clusters of [1,3]){
    const list=piles(scatter,count,clusters,seed,hull);
    const result=settle({hull,items:bodies(list)});
    if(result.sleeping!==count)throw Error('Unsettled group for '+profile);
    applyPose(list,result.frames.at(-1));
    const data=saveGroup({seed,profile,clusters},.26,list);
    readGroup(data);
    const file=name+'-041-'+clusters+(clusters===1?'-pile':'-piles')+'.json';
    console.log(file,result.sleeping,'asleep after',result.steps,'steps');
    await writeFile(new URL(file,output),JSON.stringify(data)+'\n');
  }
  stone.dispose();
}
