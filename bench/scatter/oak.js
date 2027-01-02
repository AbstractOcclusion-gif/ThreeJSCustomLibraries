import * as T from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {seededRandom} from '../../src/core/hash.js';
import {branchCards} from '../../src/trees/branch-cards.js';
import {resolveProfile} from '../../src/trees/index.js';
import {build,GOLDEN,TAU} from '../botany/shape.js';
import {prepare} from '../botany/studio.js';
import {oakAtlas,oakStem,shootRects,woodRect} from './oak-atlas.js';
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
const offset=(p,a,r,h)=>p.clone().add(new T.Vector3(r*Math.cos(a),h,r*Math.sin(a)));
function limb(g,path,radii,sides,caps){
  const n=path.length-1;
  g.tube(t=>{
    const i=Math.min(n-1,Math.floor(t*n));
    return path[i].clone().lerp(path[i+1],t*n-i).toArray();
  },t=>radii[Math.round(t*n)],()=>[1,1,1],n,sides);
  // A continuation can lie entirely inside the parent's open end. Close
  // its last ring with a fan using the existing vertices, minus the UV seam.
  if(caps){
    const first=g.model(0).joined-(sides+1);
    for(let i=1;i<sides-1;i++)caps.push(first,first+i+1,first+i);
  }
}

// A uniform smoothing pass rounds the entire exposed span. Keep both
// endpoints and all fork rings, including the pair at the outer elbow.
function fair(path){
  return path.map((p,i)=>i===0||i===path.length-1?p:
    p.clone().multiplyScalar(.5).addScaledVector(path[i-1],.25).addScaledVector(path[i+1],.25));
}

function skeleton(seed,wood,caps,detail){
  const random=seededRandom(seed),jitter=scale=>(random()-.5)*scale;
  const phase=random()*TAU,arms=[];
  const leader=[-.22,.18,.84,1.44,1.76,2.06,2.39,2.66,2.92,3.23,3.64,4.08,4.48,4.94,5.46,6.21]
    .map((y,i)=>offset(new T.Vector3(.05*y,y,-.015*y),phase+i*.76,
      i<2?0:.044+.007*i*(.5+random()),0));
  const girth=[.53,.39,.325,.31,.294,.265,.24,.215,.201,.18,.158,.135,.11,.086,.061,.024];
  const sides=detail?20:9;
  if(detail)detail.trunk={start:0,sides,count:leader.length};
  limb(wood,leader,girth,sides,caps);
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
    if(detail)detail.limbs.push({start:wood.model(0).joined,sides:limbSides,count:curve.length});
    limb(wood,curve,
      [radius,radius*.91,radius*.8,radius*.64,radius*.39,radius*.14],limbSides,caps);
    for(const [k,sign] of [[2,-1],[2,1],[3,random()<.5?1:-1],[4,0]]){
      const root=curve[k+1],yaw=a+sign*(1.16+jitter(.9))+jitter(.38);
      const rise=(k===2?.76:.27)+jitter(1.4),span=(k===4?.46:1.12)*(1+jitter(.43));
      // Retain the original tips. Round the twig on the way out of the fork.
      const fork=fair([root,offset(path[k],yaw+jitter(.52),span*.55,rise*.46+jitter(.39)),
        offset(path[k],yaw,span,rise)]);
      const size=radius*(k===2?.36:k===3?.24:.09);
      limb(wood,fork,[size,size*.58,.003],4);
      arms.push(fork);
    }
  }
  for(let i=0;i<4;i++){
    const a=phase+i*GOLDEN,root=leader.at(-1);
    const fork=[root,offset(root,a,.4,.52),offset(root,a+.2,.88,1+jitter(.54))];
    limb(wood,fork,[.013,.009,.003],4);
    arms.push(fork);
  }
  return arms;
}

function bark(wood,caps){
  const g=prepare(wood.model(0)),{surface}=g.attributes;
  g.setIndex([...g.index.array,...caps]);
  const uv=new T.BufferAttribute(new Float32Array(surface.count*2),2);
  const [u,v,w,h]=woodRect;
  for(let i=0;i<surface.count;i++)uv.setXY(i,u+(1+surface.getX(i))*.5*w,v+h*surface.getY(i));
  g.deleteAttribute('surface');
  g.setAttribute('uv',uv);
  g.setAttribute('leaf',new T.Float32BufferAttribute(new Float32Array(surface.count).fill(-1),1));
  return g;
}

function foliage(arms,seed){
  const out={positions:[],index:[],normal:[],uv:[],color:[]},n=new T.Vector3();
  function push(out,p,normal,uv,shade){
    // Gently round each pad and darken the interior where sprays overlap.
    n.set(p.x,p.y-CROWN_Y/HEIGHT+.11,p.z).normalize().lerp(normal,.23).normalize();
    const exposure=T.MathUtils.clamp(Math.hypot(p.x,p.z,p.y-CROWN_Y/HEIGHT)*2.1,0,1);
    const light=shade.g*(.54+.56*exposure);
    out.positions.push(p.x*HEIGHT,p.y*HEIGHT,p.z*HEIGHT);
    out.normal.push(...n);out.uv.push(...uv);out.color.push(light,light,light);
  }
  arms.forEach((arm,i)=>branchCards(out,push,oak,arm.map(p=>p.clone().divideScalar(HEIGHT)),
    seed*arms.length+i,y=>y,shootRects[i%shootRects.length]));
  const g=new T.BufferGeometry();
  for(const [name,data,size] of [['position',out.positions,3],['normal',out.normal,3],['uv',out.uv,2],['color',out.color,3]])
    g.setAttribute(name,new T.Float32BufferAttribute(data,size));
  g.setAttribute('leaf',new T.Float32BufferAttribute(new Float32Array(out.positions.length/3).fill(1),1));
  g.setIndex(out.index);
  return g;
}

export function oakGeometry(seed,detail){
  const wood=build(),caps=[],arms=skeleton(seed,wood,caps,detail);
  const parts=[bark(wood,caps),foliage(arms,seed)],g=mergeGeometries(parts);
  for(const part of parts)part.dispose();
  g.computeBoundingBox();
  return g;
}
export function commonOak(seed,bark){
  const detail={limbs:[]};
  return treeMesh(oakGeometry(seed,detail),oakAtlas(bark),'Common oak',.42,detail);
}
