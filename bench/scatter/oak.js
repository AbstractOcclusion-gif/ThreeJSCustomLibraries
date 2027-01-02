import * as T from 'three';
import {seededRandom} from '../../src/core/hash.js';
import {resolveProfile} from '../../src/trees/index.js';
import {GOLDEN,TAU} from '../botany/shape.js';
import {broadleafGeometry,fair,offset} from './broadleaf.js';
import {oakAtlas,oakStem} from './oak-atlas.js';
import {treeMesh} from './tree-mesh.js';

// Paths in metres. The leader bends through each fork. Each side shoot
// starts on a ring of the parent tube, including the lowest heavy limbs.
const HEIGHT=8, CROWN_Y=4.6;
const oak=resolveProfile({base:'oak',cards:{
  size:[.089,.133],yCompensation:1,tintJitter:.15,
  onBranches:{start:.18,minimum:17,perRadius:0,taper:.74,tipReduction:.08,
    lift:.57,rise:[-.96,1.3],sweep:2.28,aspect:.87,stem:oakStem,
    shade:[.75,1.1],innerShade:.69,normalLift:.3}
}});
function skeleton(seed,limb,detail){
  const random=seededRandom(seed),jitter=scale=>(random()-.5)*scale;
  const phase=random()*TAU,arms=[];
  const leader=[-.22,.18,.84,1.44,1.76,2.06,2.39,2.66,2.92,3.23,3.64,4.08,4.48,4.94,5.46,6.21]
    .map((y,i)=>offset(new T.Vector3(.05*y,y,-.015*y),phase+i*.76,
      i<2?0:.044+.007*i*(.5+random()),0));
  const girth=[.53,.39,.325,.31,.294,.265,.24,.215,.201,.18,.158,.135,.11,.086,.061,.024];
  const sides=detail?20:9;
  limb(leader,girth,sides,'trunk');
  // Long low scaffold branches, ascending forks, then a short rounded cap.
  const tiers=[[3,2.68,2.76],[4,2.89,3.13],[5,2.88,3.47],[6,2.96,3.8],
    [7,3.07,4.02],[8,3.05,4.38],[9,2.9,4.67],[10,2.86,5.1],
    [11,2.51,5.64],[12,2.36,5.98],[13,1.94,6.32],[14,1.46,6.82]];
  for(const [index,reach,level] of tiers){
    const base=leader[index],a=phase+index*GOLDEN+jitter(.48);
    const r=reach*(1+jitter(.2)),h=level+jitter(.52)-base.y;
    const end=offset(base,a,r,h),radius=girth[index]*(.51+.16*random());
    const path=[base,offset(base,a+jitter(.65),r*.24,h*.47),
      offset(base,a+jitter(.34),r*.53,h*.61+jitter(.39)),
      offset(base,a+jitter(.24),r*.79,h*.76+jitter(.36)),end];
    // Round the exposed bend while retaining every fork attachment ring.
    const before=path[1].clone().lerp(base,.31),after=path[1].clone().lerp(path[2],.32);
    const curve=fair([base,before,after,...path.slice(2)]);
    const limbSides=detail?10:5;
    limb(curve,
      [radius,radius*.91,radius*.8,radius*.64,radius*.39,radius*.14],limbSides,'limb');
    for(const [k,sign] of [[2,-1],[2,1],[3,random()<.5?1:-1],[4,0]]){
      const root=curve[k+1],yaw=a+sign*(1.16+jitter(.9))+jitter(.38);
      const rise=(k===2?.76:.27)+jitter(1.4),span=(k===4?.46:1.12)*(1+jitter(.43));
      // Retain the original tips. Round the twig on the way out of the fork.
      const fork=fair([root,offset(path[k],yaw+jitter(.52),span*.55,rise*.46+jitter(.39)),
        offset(path[k],yaw,span,rise)]);
      const size=radius*(k===2?.36:k===3?.24:.09);
      limb(fork,[size,size*.58,.003],4);
      arms.push(fork);
    }
  }
  for(let i=0;i<4;i++){
    const a=phase+i*GOLDEN,root=leader.at(-1);
    const fork=[root,offset(root,a,.4,.52),offset(root,a+.2,.88,1+jitter(.54))];
    limb(fork,[.013,.009,.003],4);
    arms.push(fork);
  }
  return arms;
}

const recipe={skeleton,profile:oak,height:HEIGHT,crownY:CROWN_Y};
export const oakGeometry=(seed,detail)=>broadleafGeometry(seed,detail,recipe);
export function commonOak(seed,bark){
  const detail={limbs:[]};
  return treeMesh(oakGeometry(seed,detail),oakAtlas(bark),'Common oak',.42,detail);
}
