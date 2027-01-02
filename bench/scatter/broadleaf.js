import * as T from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {branchCards} from '../../src/trees/branch-cards.js';
import {build} from '../botany/shape.js';
import {prepare} from '../botany/studio.js';
import {shootRects} from './broadleaf-atlas.js';
import {woodRect} from './bark.js';

export const offset=(p,a,r,h)=>p.clone().add(new T.Vector3(r*Math.cos(a),h,r*Math.sin(a)));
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
export function fair(path){
  return path.map((p,i)=>i===0||i===path.length-1?p:
    p.clone().multiplyScalar(.5).addScaledVector(path[i-1],.25).addScaledVector(path[i+1],.25));
}

// The species owns its paths. The sweep records the exact parent and
// primary rings used by finishWood before assembling the common mesh.
function sweep(wood,caps,detail){
  return (path,radii,sides,role='twig')=>{
    if(detail&&role!=='twig'){
      const span={start:wood.model(0).joined,sides,count:path.length};
      if(role==='trunk')detail.trunk=span;
      else detail.limbs.push(span);
    }
    limb(wood,path,radii,sides,role==='twig'?null:caps);
  };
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

function foliage(arms,seed,{profile,height,crownY}){
  const out={positions:[],index:[],normal:[],uv:[],color:[]},n=new T.Vector3();
  function push(out,p,normal,uv,shade){
    // Gently round each pad and darken the interior where sprays overlap.
    n.set(p.x,p.y-crownY/height+.11,p.z).normalize().lerp(normal,.23).normalize();
    const exposure=T.MathUtils.clamp(Math.hypot(p.x,p.z,p.y-crownY/height)*2.1,0,1);
    const light=shade.g*(.54+.56*exposure);
    out.positions.push(p.x*height,p.y*height,p.z*height);
    out.normal.push(...n);out.uv.push(...uv);out.color.push(light,light,light);
  }
  arms.forEach((arm,i)=>branchCards(out,push,profile,arm.map(p=>p.clone().divideScalar(height)),
    seed*arms.length+i,y=>y,shootRects[i%shootRects.length]));
  const g=new T.BufferGeometry();
  for(const [name,data,size] of [['position',out.positions,3],['normal',out.normal,3],['uv',out.uv,2],['color',out.color,3]])
    g.setAttribute(name,new T.Float32BufferAttribute(data,size));
  g.setAttribute('leaf',new T.Float32BufferAttribute(new Float32Array(out.positions.length/3).fill(1),1));
  g.setIndex(out.index);
  return g;
}

export function broadleafGeometry(seed,detail,recipe){
  const wood=build(),caps=[];
  const arms=recipe.skeleton(seed,sweep(wood,caps,detail),Boolean(detail));
  if(detail&&recipe.trunkTile)detail.trunk.tileLength=recipe.trunkTile;
  const parts=[bark(wood,caps),foliage(arms,seed,recipe)],g=mergeGeometries(parts);
  for(const part of parts)part.dispose();
  g.computeBoundingBox();
  return g;
}
