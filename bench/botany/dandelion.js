import * as T from 'three';
import {TAU,GOLDEN,O,move,tint,mix,leaf,stem,sun,honey,build,tissue} from './shape.js';
export function dandelion(random,detail,clock=false,parts){
  const {tri,strip,set,model}=build();
  const theta=TAU*random(),height=.12+random()*.08;
  const tip=move(O,theta,.015,height);
  const tilt=.3;
  // Optional organ boundaries for the living preview. Record the original vertices
  // without changing the random stream, geometry or static scatter templates.
  const {position}=model(.6);
  if(parts)Object.assign(parts,{tip,tilt,theta,leaves:[],rays:[]});
  function head(a,r,h,w=0){
    const [x,y,z]=move(O,a,r,h,w);
    return [tip[0]+x,tip[1]+y*Math.cos(tilt)-z*Math.sin(tilt),tip[2]+z*Math.cos(tilt)+y*Math.sin(tilt)];
  }
  // One curved tapering scape.
  const sides=detail?9:4,steps=detail?10:2;
  for(let i=0;i<sides;i++){
    const rows=[];
    for(let j=0;j<=steps;j++){
      const t=j/steps,p=move(O,theta,.015*t*t,height*t,.008*Math.sin(Math.PI*t)),r=.00225-.00085*t;
      rows.push([move(p,TAU*i/sides,r,0),move(p,TAU*(i+1)/sides,r,0),tint(stem,(.34+.65*Math.sin(t*2.7))*(.85+.22*Math.cos(i*TAU/sides)))]);
    }
    strip(rows);
  }
  set(tissue.blade);
  // Lobes along a folded blade. The larger teeth point back toward the root.
  for(let j=0;j<10;j++){
    const a=theta+GOLDEN*j+.15*random(),length=.071+.068*random(),arch=.011+.021*random(),lift=.004+random()**3*.04;
    const curl=(random()-.5)*.043,phase=random(),width=.009+.008*random(),shade=.63+.52*random();
    if(parts)parts.leaves.push({start:position.length/3,angle:a,length});
    const spine=t=>move(O,a,t*length,arch*Math.sin(t*Math.PI)+lift*t,curl*t*t);
    const ribs=detail?23:4;
    for(const sign of [-1,1]){
      const rows=[];
      for(let i=0;i<=ribs;i++){
        const t=i/ribs,tooth=detail&&i%3===2&&t>.13&&t<.87;
        const w=width*(tooth?1.16:.70)*Math.pow(Math.sin(Math.PI*t),.8)*(.44+t);
        const mid=spine(t),edge=move(mid,a,tooth?-.66*w:0,w*(.18+.43*Math.sin(phase*TAU+6*t+sign)),sign*w);
        rows.push([mid,edge,tint(leaf,shade*(.24+.78*t**.5)*(sign>0?1:.78)*(tooth?1.2:1))]);
      }
      strip(rows);
    }
    if(detail){
      const vein=[];
      for(let i=0;i<=ribs;i++){
        const t=i/ribs,p=spine(t),w=.00085*(1-t);
        vein.push([move(p,a,0,.00036,-w),move(p,a,0,.00036,w),tint(stem,.74)]);
      }
      strip(vein);
    }
  }
  if(parts)parts.head=position.length/3;
  if(clock){
    set(tissue.silk);
    // One seed, beak and radial crown of filaments per attachment point on the seed head.
    const headCentre=new T.Vector3(...tip).add(new T.Vector3(0,.004,0)),fruits=[];
    const scale=.0036,core=new T.IcosahedronGeometry(scale,2);
    const v=core.attributes.position;
    for(let i=0;i<v.count;i+=3){
      const pt=k=>new T.Vector3().fromBufferAttribute(v,i+k).add(headCentre).toArray();
      tri(pt(0),pt(1),pt(2),tint([.52,.38,.15],.65+random()*.4));
    }
    core.dispose();
    const count=detail?162:52,filaments=detail?32:8;
    const silk=[.92,.94,.85],straw=[.48,.29,.12],nut=[.18,.076,.022];
    for(let i=0;i<count;i++){
      const y=1-1.89*(i+.5)/count,a=GOLDEN*i+random()*.05,radial=Math.sqrt(1-y*y);
      const axis=new T.Vector3(radial*Math.cos(a),y,radial*Math.sin(a));
      const u=new T.Vector3(-Math.sin(a),0,Math.cos(a)),w=new T.Vector3().crossVectors(axis,u);
      const loc=(r,x=0,z=0)=>headCentre.clone().addScaledVector(axis,r).addScaledVector(u,x).addScaledVector(w,z).toArray();
      const start=position.length/3,reach=.016+random()*.0018,fan=.0036+random()*.0011;
      const waist=.0056,at=.0077,thick=detail?.00037:.00062;
      for(let j=0;j<3;j++){
        const point=k=>loc(waist,Math.cos(TAU*k/3)*thick,Math.sin(TAU*k/3)*thick);
        tri(loc(.0034),point(j),point(j+1),nut,straw,nut);
        tri(point(j),point(j+1),loc(at),nut,straw,straw);
      }
      const beam=detail?.000064:.00014;
      strip([[loc(at,-beam),loc(at,beam),straw],[loc(reach,-beam*.57),loc(reach,beam*.57),silk]]);
      if(detail)strip([[loc(at,0,-beam),loc(at,0,beam),straw],[loc(reach,0,-beam*.57),loc(reach,0,beam*.57),silk]]);
      for(let j=0;j<filaments;j++){
        const phi=TAU*(j+random()*.78)/filaments,dx=Math.cos(phi),dz=Math.sin(phi),length=fan*(.67+random()*.45);
        const loft=.0015+random()*.0017,base=(detail?.000053:.0002)*(.72+random()*.6);
        const fibre=(t,edge)=>loc(reach+loft*t*(.64+.36*t),dx*t*length-dz*edge,dz*t*length+dx*edge);
        const c=tint(silk,.71+random()*.36);
        tri(fibre(0,-base),fibre(0,base),fibre(1,0),c,c,tint(silk,1.3));
        if(detail&&j%3===0)tri(fibre(.48,-base*.59),fibre(.48,base*.59),fibre(.98,base*4),c,c,silk);
      }
      fruits.push({start,end:position.length/3,delay:random()*.85+(1-axis.x)*.14,speed:.7+.72*random(),spin:random()*TAU,
        up:.44+random()*.34,side:random()-.5,axis,origin:new T.Vector3(...loc(reach))});
    }
    return model(.6,{fruits,focus:headCentre.toArray(),radius:.022});
  }
  // Green involucre immediately under the bloom.
  const bracts=detail?26:9;
  for(let i=0;i<bracts;i++){
    const a=TAU*i/bracts,h=i%2?.001:-.007;
    const left=head(a,.004,-.002,-.00165),right=head(a,.004,-.002,.00165);
    tri(head(a,.001,-.006),left,right,tint(leaf,.45),leaf);
    tri(left,head(a,.009,h),right,leaf,stem,leaf);
  }
  set(tissue.petal);
  // Golden-angle packing. The outer florets open outwards, the inner ones stay upright.
  const count=detail?186:30;
  for(let i=0;i<count;i++){
    const t=Math.sqrt((i+.4)/count),a=GOLDEN*i+theta+.09*random(),spread=t**1.8;
    if(parts)parts.rays.push({start:position.length/3,spread});
    const length=(.005+.019*spread)*(.9+.16*random()),width=(.00046+.00065*t)*(detail?1:2.55);
    const bend=(random()-.5)*.003, rise=(.012-.009*spread)*(.87+.25*random());
    const hue=mix(honey,sun,.18+.78*t),light=.83+.31*random();
    const at=(s,w=0)=>head(a,.004*t+(length-.004*t)*s, rise*s+.0028*Math.sin(s*Math.PI)*t-.0014*(1-s),bend*s*s+w);
    const rows=[],segments=detail?4:1;
    for(let j=0;j<=segments;j++){
      const s=j/segments,w=width*(.36+.72*Math.sqrt(s));
      rows.push([at(s,-w),at(s,w),tint(mix(honey,hue,s),light*(.32+.72*s))]);
    }
    strip(rows);
    if(detail){
      const [l,r,c]=rows[segments],mid=mix(l,r,.5);
      tri(l,at(1.045,-width*.54),mid,c); tri(mid,at(1.04,width*.5),r,c);
      const base=at(.64),end=head(a,.004*t+length*.28,rise+.0012);
      tri(move(base,a,0,0,-.00015),end,move(base,a,0,0,.00015),honey,[1,.86,.16],honey);
    }
  }
  if(parts)parts.pollen=position.length/3;
  set(tissue.pollen);
  // The tightly rolled florets in the centre are much shorter than the outer rays.
  const centreCount=detail?86:10;
  for(let i=0;i<centreCount;i++){
    const t=Math.sqrt((i+.5)/centreCount),a=GOLDEN*i,r=.0061*t,h=.0129+.0015*(random()-.5)-.001*t;
    const w=detail?.00055:.0019;
    const root=head(a,r*.5,.003),l=head(a,r,h,-w),b=head(a,r+w,h+.00033),q=head(a,r,h,w);
    const gold=tint(honey,.73+.59*random());
    tri(root,l,q,tint(honey,.43),gold,gold);
    tri(l,b,q,gold,tint(sun,1.05),gold);
    if(detail){tri(l,head(a,r-w,h+.00045),q,sun,tint(honey,1.32),gold);tri(root,b,q,honey,sun,gold)}
  }
  return model(.6,{focus:move(tip,0,0,.006),radius:.027});
}
