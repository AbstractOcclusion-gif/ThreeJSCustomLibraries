import * as T from 'three';
import {leavedTreeGeometry,resolveProfile} from '../../src/trees/index.js';
import {hash2} from '../../src/core/hash.js';
import {HEDGE_DEFAULTS} from '../../src/boundaries/index.js';
import {shoot,species,stemHeight} from './shoot.js';

const UP=new T.Vector3(0,1,0),V=T.Vector3;
const RADIUS=HEDGE_DEFAULTS.widthM/2,HEIGHT=HEDGE_DEFAULTS.heightM;
const SCALE=new V(RADIUS,HEIGHT,RADIUS);
const TWIG_VARIANTS=7;
const MACRO_RADIUS=.26,LINING_RADIUS=.4; // metres around the inspection point
const LEVELS=['far','field','fine'];
// Retain the kit's woody skeleton and noisy crown. Each leaf card is a
// placement frame for a spray, never a texture or an extra draw.
function template(seed,clipped,far,fine){
  const profile=resolveProfile({
    base:'hawthorn',trunk:{sides:far?3:5},branches:{count:10,origin:[-.015,0],radius:.026,tipRadius:.006},
    crown:{mainRadius:.62,mainCentreY:.63,fixedSquash:.51},
    lobes:{count:[8,9],spread:1.04,offset:[.34,.73],radius:[.34,.46],drop:[-.28,.39],dropShare:.46,baseY:.49},
    core:{detail:far?0:1,radiusShare:far?1.02:fine?0:.5,shade:far?.71:.37},
    cards:{perUnitArea:clipped?26:21,sink:.03}
  });
  return leavedTreeGeometry(profile,seed);
}
// A sheared hedge expands the same branching plant towards a rounded box.
// Map the envelope only, leaving the blades and flowers undistorted.
function prune(p){
  const x=p.x/RADIUS,y=(p.y-HEIGHT*.51)/(HEIGHT*.46),z=p.z/RADIUS;
  const r=Math.hypot(x,y,z),k=Math.max(.001,Math.abs(x),Math.abs(y),Math.abs(z));
  const f=Math.min(.92,r*1.14)/k;
  return p.set(x*f*RADIUS,HEIGHT*(.51+y*f*.46),z*f*RADIUS);
}
function anchors(geometry,seed,kind,clipped){
  const {position,normal,color,leaf}=geometry.attributes;
  const points=[],wood=[],sprays=[];
  const count=leaf.array.reduce((n,id)=>n+Number(id===1),0)/4;
  const topCount=Math.round(count*.18);
  for(let i=0;i<position.count;i++){
    const p=new V().fromBufferAttribute(position,i).multiply(SCALE),id=leaf.getX(i);
    if(clipped&&id!==1){
      const h=p.y;
      prune(p);
      if(id<0&&h<.15){p.x*=.05;p.y=h;p.z*=.05}
    }
    points.push(p);
    if(id===-1)wood.push(p);
    if(id!==1)continue;
    for(let j=1;j<4;j++)p.add(new V().fromBufferAttribute(position,i+j).multiply(SCALE));
    p.multiplyScalar(.25);
    const n=new V().fromBufferAttribute(normal,i);
    const k=sprays.length;
    if(clipped){
      // Pruning promotes outward shoots all over the exposed faces. Spread
      // the same shoot count over the four walls and the top of the hedge.
      const offset=hash2(k,seed,92)-.5;
      const along=((k*.618034+seed*.139)%1-.5)*HEDGE_DEFAULTS.widthM;
      if(k<topCount){
        p.set(along,HEIGHT-.1+offset*.035,((k+.5)/topCount-.5)*HEDGE_DEFAULTS.widthM);
        n.set(offset,1,hash2(k,seed,83)-.5);
      }else{
        const side=(k-topCount)%4,angle=side*Math.PI/2;
        const h=((k-topCount+.5+offset*4)/(count-topCount));
        p.set(along,.12+(HEIGHT-.23)*h,RADIUS-.09+.042*offset).applyAxisAngle(UP,angle);
        n.set(offset,.17+.39*hash2(k,seed,56),1).applyAxisAngle(UP,angle);
      }
    }else n.y=n.y*.59+.45;
    n.normalize();
    const turn=hash2(k,seed,71)*Math.PI*2;
    const q=new T.Quaternion().setFromUnitVectors(UP,n).multiply(new T.Quaternion().setFromAxisAngle(UP,turn));
    const scale=(clipped && kind!=='box' ? .88 : 1)*(.78+.46*hash2(k,seed,4));
    const origin=p.clone().addScaledVector(n,(clipped?-.043:-.052)*scale);
    const end=origin.clone().addScaledVector(n,scale*stemHeight(kind));
    const bloom=!!species[kind].fruit&&hash2(k,seed,3)<species[kind].chance&&n.y>-.1;
    const shade=color.getX(i)*(.91+.42*hash2(k,seed,24));
    sprays.push({origin,n,q,scale,end,shade,bloom,variant:k%TWIG_VARIANTS});
    i+=3;
    points.push(null,null,null);
  }
  return {points,wood,sprays};
}
function writer(vertices){
  const position=new Float32Array(vertices*3),color=new Float32Array(vertices*3),surface=new Float32Array(vertices*3);
  const index=[];
  let count=0;
  function point(p,c,u=0,v=0,t=0){
    const j=count*3;
    p.toArray(position,j);color.set(c,j);surface[j]=u;surface[j+1]=v;surface[j+2]=t;
    return count++;
  }
  function finish(){
    if(count!==vertices)throw Error('Crown vertex count mismatch');
    const g=new T.BufferGeometry();
    for(const [key,data] of Object.entries({position,color,surface}))g.setAttribute(key,new T.BufferAttribute(data,3));
    g.setIndex(index);g.computeVertexNormals();g.computeBoundingBox();g.computeBoundingSphere();
    return g;
  }
  return {point,index,finish,get count(){return count}};
}

export function crown(kind,seed,clipped,level){
  if(!Object.hasOwn(species,kind)||!LEVELS.includes(level))throw Error('Unknown shrub or detail');
  const far=level==='far',fine=level==='fine',base=template(seed,clipped,far,fine);
  const {points,wood,sprays}=anchors(base,seed,kind,clipped);
  const {leaf,color}=base.attributes,green=species[kind].leaf;
  const cache=new Map();
  let focus,score=-Infinity;
  for(const s of sprays){
    const rank=s.end.z+.14*s.end.y+(s.bloom?1.1:0)+.19*s.n.z;
    if(rank>score){score=rank;focus=s.end}
  }
  // A cut face exposes the older foliage behind each tip. Reuse the
  // field sprays there instead of adding a second layer of detailed leaves.
  const outside=sprays.length;
  if(clipped&&fine){
    for(let i=0;i<outside;i++){
      const s=sprays[i],origin=s.origin.clone().addScaledVector(s.n,-.19);
      const q=s.q.clone().multiply(new T.Quaternion().setFromAxisAngle(UP,1.67));
      sprays.push({...s,origin,q,inner:true,shade:s.shade*.64,bloom:false,scale:1.28});
    }
  }
  let total=points.length-outside*4;
  for(const s of sprays){
    if(far){if(s.variant<3||s.bloom)total+=3;continue}
    const distance=s.end.distanceToSquared(focus);
    const detailed=fine&&(!s.inner||distance<LINING_RADIUS**2);
    const macro=detailed&&!s.inner&&distance<MACRO_RADIUS**2;
    const key=s.variant+(s.bloom?TWIG_VARIANTS:0)+(macro?2*TWIG_VARIANTS:0)+(detailed?4*TWIG_VARIANTS:0);
    if(!cache.has(key))cache.set(key,shoot(kind,s.variant,detailed,s.bloom,macro));
    s.mesh=cache.get(key);
    total+=s.mesh.attributes.position.count+3;
  }
  const out=writer(total),map=new Uint32Array(points.length);
  for(let i=0;i<points.length;i++){
    const id=leaf.getX(i);
    if(id===1)continue;
    const shade=color.getX(i)*(.83+.29*hash2(i,seed,31));
    const c=id<0?[color.getX(i),color.getY(i),color.getZ(i)]:green.map(v=>v*shade);
    map[i]=out.point(points[i],c);
  }
  for(const i of base.index.array)if(leaf.getX(i)!==1)out.index.push(map[i]);
  base.dispose();
  const p=new V(),c=[0,0,0];
  for(const s of sprays){
    const {origin,end,q,shade}=s;
    const j=out.count;
    if(far){
      if(s.variant>=3&&!s.bloom)continue;
      const side=new V(s.bloom?.043:.093,0,0).applyQuaternion(q);
      const tint=s.bloom?(kind==='rose'?[.96,.4,.48]:kind==='fire'?[.82,.094,.007]:[.89,.83,.76]):green.map(v=>v*shade);
      if(s.bloom)origin.lerp(end,.48);
      out.point(p.copy(origin).sub(side),tint);out.point(end,tint);out.point(p.copy(origin).add(side),tint);
    }else{
      // Connect every spray to the closest real limb in the template.
      let nearest=wood[0],distance=Infinity;
      for(const root of wood){
        const d=root.distanceToSquared(origin);
        if(d<distance){nearest=root;distance=d}
      }
      const bark=[.082,.041,.016],side=new V(.004,0,0).applyQuaternion(q);
      out.point(p.copy(nearest).sub(side),bark);out.point(origin,bark);out.point(p.copy(nearest).add(side),bark);
      const {position,color,surface}=s.mesh.attributes,offset=out.count;
      for(let i=0;i<position.count;i++){
        p.fromBufferAttribute(position,i).multiplyScalar(s.scale).applyQuaternion(q).add(origin);
        c[0]=color.getX(i)*shade;c[1]=color.getY(i)*shade;c[2]=color.getZ(i)*shade;
        out.point(p,c,surface.getX(i),surface.getY(i),surface.getZ(i));
      }
      if(s.mesh.index)for(const i of s.mesh.index.array)out.index.push(offset+i);
      else for(let i=0;i<position.count;i++)out.index.push(offset+i);
    }
    out.index.push(j,j+1,j+2);
  }
  for(const g of cache.values())g.dispose();
  const geometry=out.finish();
  geometry.userData.focus=focus.toArray();
  return geometry;
}
