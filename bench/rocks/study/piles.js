import {Quaternion, Euler} from 'three';
import {seededRandom} from '../../../src/core/hash.js';

// A clipped footprint keeps flat faces to rest on and very few distinct
// edge directions in the separating-axis tests. Fit once per source rock.
export function collider(stone){
  const g=stone.level(2);
  g.computeBoundingBox();
  const {min,max}=g.boundingBox;
  const sides=6,vertices=[],faces=[];
  const ring=Array.from({length:sides},(_,i)=>i);
  const xRadius=(max.x-min.x)*.46,zRadius=(max.z-min.z)*.46;
  for(const height of [min.y,max.y])for(const i of ring){
    const a=2*Math.PI*i/sides;
    vertices.push([xRadius*Math.cos(a),height*.9,zRadius*Math.sin(a)]);
  }
  faces.push(ring,ring.map(i=>i+sides).reverse());
  for(const i of ring){
    const j=(i+1)%sides;
    faces.push([i,i+sides,j+sides,j]);
  }
  return {vertices,faces};
}

const CENTRES=[[0,0],[-1.28,-.48],[1.14,-.56],[.02,.92]];
const LEADER_WIDTH=[1.22,1,.76];
const DROP_GAP=.32,SEPARATION=.025,MIN_WIDTH=.21;
export function piles(sites,count,clusters,seed,hull){
  const random=seededRandom(seed),list=[];
  for(let i=0;i<count;i++){
    const source=sites[i],scale=source.scale.clone();
    const [cx,cz]=CENTRES[clusters===1?0:i%clusters+1];
    const width=Math.max(scale.x,scale.z);
    const leader=i<clusters;
    scale.multiplyScalar((leader?LEADER_WIDTH[i]:Math.max(MIN_WIDTH,width))/width);
    const radius=Math.max(...hull.vertices.map(([x,y,z])=>Math.hypot(x*scale.x,y*scale.y,z*scale.z)));
    const quaternion=new Quaternion().setFromEuler(new Euler(random()-.5,source.yaw,random()-.5,'YXZ'));
    const direction=random()*Math.PI*2;
    const spread=clusters===1?1.06:.68;
    const offset=leader?0:Math.sqrt(random())*spread;
    const x=cx+Math.cos(direction)*offset,z=cz+Math.sin(direction)*offset;
    // Lowest free vertical slot at this x,z. Circumscribed spheres make
    // initial clearance independent of each rock's pitch and roll.
    let y=DROP_GAP+radius+random()*.16;
    const spans=[];
    for(const other of list){
      const h2=(radius+other.radius+SEPARATION)**2-(other.x-x)**2-(other.z-z)**2;
      if(h2>0)spans.push([other.y-Math.sqrt(h2),other.y+Math.sqrt(h2)]);
    }
    for(const [low,high] of spans.sort((a,b)=>a[0]-b[0]))if(y>low&&y<high)y=high;
    list.push({...source,x,y,z,quaternion,scale,radius});
  }
  return list;
}
export function bodies(list){
  return list.map(({x,y,z,scale,quaternion})=>({x,y,z,size:scale.toArray(),turn:quaternion.toArray()}));
}
