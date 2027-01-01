import {readFileSync} from 'node:fs';
import {createStone,layout} from './shape.js';
import {collider,piles,bodies} from './piles.js';
import {settle} from './settle.js';
import {createRockBatch} from './formation.js';

const file=readFileSync(new URL('./Basalt-041.json',import.meta.url),'utf8');
const {profile,seed,clusters,rocks}=JSON.parse(file);
const count=rocks.length;
const placements=Array.from({length:25},(_,i)=>({x:(i%5)*6,z:Math.floor(i/5)*6,yaw:i}));
function measure(label,run){
  run();
  const times=[];
  for(let i=0;i<5;i++){
    const start=performance.now();
    run();
    times.push(performance.now()-start);
  }
  console.log(label,times.sort((a,b)=>a-b)[2].toFixed(2),'ms median');
}
measure('Static kit layout only',()=>layout(seed,profile,count));
measure('Fresh layout, colliders and drop',()=>{
  const stone=createStone(seed,profile),hull=collider(stone);
  const items=bodies(piles(layout(seed,profile,count),count,clusters,seed,hull));
  const result=settle({hull,items});
  if(result.sleeping!==count)throw Error('Did not settle');
  stone.dispose();
});
for(const copies of [1,25]){
  measure('Parse, create and dispose '+copies*count+' saved instances at 32 triangles each',()=>{
    createRockBatch(JSON.parse(file),placements.slice(0,copies),1).dispose();
  });
}
