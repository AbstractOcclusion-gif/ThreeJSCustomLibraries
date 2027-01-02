// Finish the existing sweeps in metres. Only the trunk and its primary limbs
// get collars. Secondary shoots and all leaf card anchors stay where they grew.
import * as T from 'three';
import {woodRect} from './bark.js';
const V=T.Vector3,TAU=2*Math.PI;
const trunkTile=2.35, flare=1.38, seat=.09, shoulder=.48;
const vec=(a,i)=>new V().fromBufferAttribute(a,i);

export function finishWood(g,trunk,limbs){
  const {position,normal,uv,leaf}=g.attributes;
  const fineUV=new T.BufferAttribute(new Float32Array(position.count*2),2);
  g.setAttribute('uv1',fineUV);
  const [u,,width]=woodRect;
  const collar=new T.BufferAttribute(new Float32Array(position.count*3),3);
  g.setAttribute('collar',collar);
  for(let i=0;i<position.count;i++){
    if(leaf.getX(i)<0)fineUV.setXY(i,(uv.getX(i)-u)/width,uv.getY(i));
    else fineUV.setXY(i,.5,.5);
  }
  const faces=[],skin=[],skip=new Set(),seams=new Map(),extras=[];
  const point=i=>vec(position,i);
  function paint(i,s,t){
    uv.setXY(i,u+s*width,t);
    fineUV.setXY(i,s,t);
  }
  function extra(p,n,s,t,tint=1,blend=[0,0,0]){
    const i=position.count+extras.length;
    extras.push({position:p.toArray(),normal:n.toArray(),uv:[u+s*width,t],uv1:[s,t],collar:blend,color:[tint,tint,tint],leaf:[-1]});
    return i;
  }
  function rings({start,sides,count}){
    let distance=0,previous;
    return Array.from({length:count},(_,r)=>{
      const ids=Array.from({length:sides+1},(_,j)=>start+r*(sides+1)+j);
      const centre=ids.slice(0,-1).reduce((p,i)=>p.add(point(i)),new V()).divideScalar(sides);
      if(previous)distance+=centre.distanceTo(previous);
      previous=centre;
      return {ids,centre,distance};
    });
  }
  const stem=rings(trunk),stemEnd=trunk.start+trunk.count*(trunk.sides+1);
  const onStem=i=>i>=trunk.start&&i<stemEnd;
  const limbsByRoot=limbs.map(info=>({...info,path:rings(info)}));
  const wraps=trunk.conifer?4:2,span=trunk.sides/wraps;
  const stemLength=trunk.tileLength??(trunk.conifer?stem.at(-1).distance*.085:trunkTile);
  const limbLength=path=>Math.min(trunkTile,TAU*point(path[0].ids[0]).distanceTo(path[0].centre)*2.65);
  // Keep the density of long grain independent of the number of segments.
  // Split the circumference into wraps with coincident borders.
  for(const {ids,centre,distance} of stem){
    const v=distance/stemLength;
    for(const [j,i] of ids.entries()){
      const n=point(i).sub(centre).normalize();
      normal.setXYZ(i,...n);
      paint(i,j&&j%span===0?1:(j%span)/span,v);
      if(j>0&&j<trunk.sides&&j%span===0)seams.set(i,extra(point(i),n,0,v));
    }
  }
  for(const {path,sides,start} of limbsByRoot){
    const grainLength=limbLength(path);
    const phase=(start*(Math.sqrt(5)-1)/2)%1;
    for(const [r,{ids,centre,distance}] of path.entries()){
      const axis=path[Math.min(r+1,path.length-1)].centre.clone().sub(path[Math.max(r-1,0)].centre).normalize();
      const across=point(ids[0]).sub(centre),radius=across.length();
      across.normalize();
      const around=new V().crossVectors(axis,across).normalize();
      for(const [j,i] of ids.entries()){
        let n=point(i).sub(centre).normalize();
        if(trunk.conifer){
          // Undo the unequal vertical scale of the crown on the limb cross-section.
          const angle=TAU*j/sides;
          n=across.clone().multiplyScalar(Math.cos(angle)).addScaledVector(around,Math.sin(angle));
          position.setXYZ(i,...centre.clone().addScaledVector(n,radius));
        }
        normal.setXYZ(i,...n);
        paint(i,j/sides,phase+distance/grainLength);
        if(!r)skip.add(i);
      }
    }
  }
  const stemSide=i=>(i-trunk.start)%(trunk.sides+1);
  for(let k=0;k<g.index.count;k+=3){
    const a=g.index.getX(k),b=g.index.getX(k+1),c=g.index.getX(k+2);
    if(skip.has(a)||skip.has(b)||skip.has(c))continue;
    if(onStem(a)&&onStem(b)&&onStem(c)){
      const tri=new T.Triangle(point(a),point(b),point(c));
      const ids=[a,b,c];
      const second=Math.min(...ids.map(stemSide))%span===0&&ids.some(i=>seams.has(i));
      skin.push({tri,ids:[a,b,c],second});
      if(second)for(const [j,i] of ids.entries())if(seams.has(i))ids[j]=seams.get(i);
      faces.push(...ids);
    }else faces.push(a,b,c);
  }

  const ray=new T.Ray(),hit=new V(),weights=new V();
  function contact(origin,dir){
    ray.set(origin,dir);
    let best;
    for(const {tri,ids,second} of skin){
      if(!ray.intersectTriangle(tri.a,tri.b,tri.c,false,hit))continue;
      const d=hit.distanceTo(origin);
      if(best&&d>=best.d)continue;
      tri.getBarycoord(hit,weights);
      const n=new V();
      let s=0,t=0;
      ids.forEach((id,j)=>{
        const weight=weights.getComponent(j);
        n.addScaledVector(vec(normal,id),weight);
        s+=weight*(second&&seams.has(id)?0:fineUV.getX(id));
        t+=weight*fineUV.getY(id);
      });
      best={d,n:n.normalize(),s,t};
    }
    return best;
  }
  function bridge(a,b){
    for(let i=1;i<a.length;i++){
      if(trunk.conifer)faces.push(a[i-1],a[i],b[i-1],a[i],b[i],b[i-1]);
      else faces.push(a[i-1],b[i-1],a[i],a[i],b[i-1],b[i]);
    }
  }
  const joints=[];
  for(const {path,sides} of limbsByRoot){
    const grainLength=limbLength(path);
    const [root,bend]=path,axis=bend.centre.clone().sub(root.centre).normalize();
    const radius=point(root.ids[0]).distanceTo(root.centre),v=fineUV.getY(root.ids[0]);
    const centreHit=contact(root.centre,axis);
    // A steep leader can still be buried at its first elbow. Keep the
    // original strip if the entire collar cannot fit before that elbow.
    let samples,spread;
    if(centreHit)for(const scale of [flare,1.21,1.08]){
      spread=scale;
      samples=root.ids.map(i=>{
        const radial=point(i).sub(root.centre);
        const start=root.centre.clone().addScaledVector(radial,spread);
        return {start,radial,join:contact(start,axis)};
      });
      if(samples.every(({join})=>join&&join.d+radius*.12<bend.distance))break;
      samples=null;
    }
    if(!samples){
      bridge(root.ids,bend.ids);
      continue;
    }
    function blend(projection,weight){
      // Unwrap about this joint so a collar may cross either trunk seam.
      const offset=projection.s-centreHit.s;
      return [centreHit.s+offset-Math.round(offset),projection.t,weight];
    }
    const rows=[[],[],[]];
    samples.forEach(({start,radial,join},j)=>{
      const {d,n}=join,side=radial.clone().normalize(),s=j/sides;
      const collar=start.addScaledVector(axis,d);
      // Bury the lip slightly and ease its normal out from the parent.
      const foot=collar.clone().addScaledVector(axis,-seat*radius);
      const travel=Math.min(shoulder*radius,(bend.distance-d)*.85);
      const roll=collar.clone().addScaledVector(radial,(1-spread)*.53).addScaledVector(axis,.23*travel);
      const project=scale=>contact(root.centre.clone().addScaledVector(radial,scale),axis)??join;
      const neck=collar.clone().addScaledVector(radial,1-spread).addScaledVector(axis,travel);
      const t=v+d/grainLength;
      rows[0].push(extra(foot,n,s,t-.18*radius/grainLength,1,blend(join,1)));
      rows[1].push(extra(roll,n.clone().lerp(side,.46).normalize(),s,t,1.025,blend(project(1+(spread-1)*.47),.78)));
      rows[2].push(extra(neck,side,s,t+travel/grainLength,1,blend(project(1),0)));
    });
    bridge(root.ids,rows[0]);bridge(rows[0],rows[1]);bridge(rows[1],rows[2]);bridge(rows[2],bend.ids);
    joints.push({centre:root.centre.clone().addScaledVector(axis,centreHit.d),axis,radius,normal:centreHit.n,rows});
  }
  for(const [key,attr] of Object.entries(g.attributes)){
    const size=attr.itemSize,values=new Float32Array((position.count+extras.length)*size);
    values.set(attr.array);
    extras.forEach((e,j)=>values.set(e[key],(position.count+j)*size));
    g.setAttribute(key,new T.BufferAttribute(values,size));
  }
  g.setIndex(faces);g.computeBoundingBox();
  // Choose an unobstructed low joint. The view tracks the actual seed.
  joints.sort((a,b)=>a.centre.y-b.centre.y);
  const low=joints.slice(0,trunk.conifer?6:2);
  const joint=low.sort((a,b)=>b.normal.z-a.normal.z)[0];
  const base=stem[0].centre,lower=stem[trunk.conifer?stem.length-1:1].centre;
  const target=base.clone().lerp(lower,trunk.conifer?.05:.9);
  if(!trunk.conifer)target.lerp(stem[2].centre,.62);
  const radius=point(stem[trunk.conifer?0:2].ids[0]).distanceTo(trunk.conifer?base:stem[2].centre);
  return {joint,joints,target,radius};
}
