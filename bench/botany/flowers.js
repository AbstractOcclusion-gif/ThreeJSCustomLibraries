import {TAU,GOLDEN,O,move,tint,mix,bell,leaf,stem,sun,honey,build,tissue} from './shape.js';
const ivory=[.96,.935,.84],rose=[.76,.203,.32];
const {sin,cos,sqrt,PI,abs}=Math;

// Tilt a flower face towards the light. The rays and every disc floret share this frame.
function face(tip,angle){
  return (a,r,h,w=0)=>{
    const [x,y,z]=move(O,a,r,h,w);
    return [tip[0]+x,tip[1]+y*cos(angle)-z*sin(angle),tip[2]+z*cos(angle)+y*sin(angle)];
  };
}
export function daisy(random,detail){
  const {tri,grid,tube,set,model}=build();
  const turn=random()*TAU,height=.13+.1*random(),tip=move(O,turn,.02,height);
  const head=face(tip,.42);
  tube(t=>move(O,turn,.02*t*t,height*t,-.009*bell(t)),t=>.0018-.00066*t,
    t=>tint(stem,.37+.54*t),detail?12:3,detail?9:4);
  for(let i=0;i<8;i++){
    const a=turn+i*GOLDEN,l=.045+.04*random(),arch=.006+.015*random();
    grid(detail?20:4,2,tissue.blade,(t,u)=>{
      const w=.009*bell(t)**.5*(.28+1.23*t)*(.93+.07*cos(t*PI*18));
      return move(O,a,l*t,arch*bell(t)+.003*t+abs(u)*w*.36,u*w);
    },(t,u)=>tint(leaf,(.32+.7*t)*(1+.17*u)));
  }
  const bracts=detail?22:9;
  for(let i=0;i<bracts;i++){
    const a=i*TAU/bracts;
    grid(detail?4:1,1,tissue.stalk,(t,u)=>head(a,.001+t*.012,-.005+t*.004,.002*u*(1-.96*t)),t=>tint(leaf,.55+t));
  }
  // Two overlapping whorls with cupped rays, split tips and a blush on the outer face.
  const rays=detail?34:22;
  for(let i=0;i<rays;i++){
    const a=TAU*(i+.22*random())/rays+turn,top=i%2;
    const length=.022+.006*random()-.002*top,width=(detail?.00348:.005)*(.86+.28*random());
    const drop=.009*random()-.007+.003*top,curl=random()*.004,bend=(random()-.5)*.004;
    const pink=random()**3*.62,light=.85+.22*random();
    grid(detail?10:3,detail?6:2,tissue.petal,(t,u)=>{
      const w=width*(.42+.66*bell(t*.78)**.6),ridge=.0002*cos(u*PI*2);
      const scallop=.00135*(u*u+.32*cos(u*PI*3))*t**6;
      return head(a,.006+t*length-scallop,drop*t*t+.004*bell(t)+curl*t**5+.0013*u*u*t+ridge-.001, w*u+bend*t*t);
    },(t,u)=>tint(mix(ivory,rose,pink*t**4),light*(.48+.55*sqrt(t))*(1-.05*u*u)));
  }
  // A continuous cushion below golden-angle packed pollen tubes.
  const dome=r=>.002+.005*sqrt(Math.max(0,1-r*r));
  grid(5,detail?30:14,tissue.pollen,(t,u)=>head(u*PI,t*.0106,dome(t)-.0012),t=>mix(honey,sun,t*.45));
  const discs=detail?256:40;
  set(tissue.pollen);
  for(let i=0;i<discs;i++){
    const r=sqrt((i+.5)/discs),a=GOLDEN*i,rad=r*.0103,h=dome(r)+random()*.00072;
    const w=detail?.00055:.00135,base=head(a,rad,h-.0021),centre=head(a,rad,h-.0003);
    const gold=tint(mix(honey,sun,.18+.67*r),.72+random()*.58);
    const edge=k=>move(head(a,rad,h),a+k*TAU/5,w,.00016*sin(3*k));
    if(!detail){tri(base,edge(1),edge(4),honey,gold,gold);continue}
    for(let k=0;k<5;k++){
      const l=edge(k),q=edge(k+1);
      tri(base,l,q,tint(honey,.4),gold,gold);
      tri(l,centre,q,tint(gold,1.3),tint(honey,.45),gold);
      if(k%2===0&&r>.32)tri(l,mix(l,q,.5),move(l,a,.00015,.0005),gold,gold,[1,.84,.09]);
    }
  }
  return model(.7,{focus:head(0,0,.002),radius:.035});
}

export function clover(random,detail){
  const {grid,tube,model}=build();
  const turn=random()*TAU;
  for(let i=0;i<5;i++){
    const a=turn+GOLDEN*i,root=move(O,a,.0007*random(),0);
    const spread=random(),l=.022+.024*spread,h=.044+.032*random(),phase=TAU*random();
    // A small chance of a lucky leaflet on the foremost stem, stable at both detail levels.
    const count=i===0&&spread<.04?4:3;
    const path=t=>move(root,a,l*t*t,h*t,.007*bell(t));
    tube(path,t=>.00112-.0005*t,t=>tint(stem,.28+.54*t),detail?8:2,detail?5:3);
    for(let k=0;k<count;k++){
      const yaw=a+k*TAU/count+.12*random(),length=.021+.008*random(),width=.009+.004*random();
      const incline=.015*random()-.006-.004*cos(yaw);
      const shade=.78+.49*random();
      grid(detail?18:4,detail?8:2,tissue.clover,(t,u)=>{
        const w=width*bell(t)**.48*(.56+.86*t)*(1+.018*cos(26*PI*t));
        return move(path(1),yaw,length*t-.002*t**7*cos(u*PI),
          .0048*bell(t)+incline*t+.003*abs(u)*bell(t)+.0014*u*sin(phase+3*t),u*w);
      },(t,u)=>tint([.038,.213,.042],shade*(.46+.64*sqrt(t))*(1+.13*u)));
    }
  }
  // A ball of pea flowers. Older outer florets droop and blush at their bases.
  const stalk=t=>move(O,turn,.009*t,.103*t,.012*bell(t)),centre=stalk(1);
  tube(stalk,t=>.00135-.00037*t,t=>tint(stem,.44+.5*t),detail?10:3,detail?7:4);
  const count=detail?82:34;
  for(let i=0;i<count;i++){
    const a=i*GOLDEN+turn,y=1-1.82*(i+.5)/count,r=sqrt(1-y*y);
    const length=.012+random()*.003,age=(1-y)/2,w=detail?.00235:.003;
    const hue=mix(ivory,[.97,.45,.53],age**2*.95+random()*.14),pale=tint(hue,.85+.22*random());
    const loc=(s,v,b)=>move(centre,a,s*r-b*y,s*y+b*r,v);
    for(let k=0;k<(detail?3:1);k++){
      const side=k===0?0:k===1?1:-1;
      grid(detail?(side?5:8):2,detail?(side?2:4):1,tissue.petal,(t,u)=>{
        const span=w*(.17+.95*bell(t**1.52)**.49);
        const bend=side?-.0008*t:.0035*t*t-.0014*u*u*t;
        return loc(.002+(length-(side?.0019:0))*t-.0007*u*u*t**4,side*.0012*t+u*span*(side?.53:1),bend-.002*age*t*t);
      },t=>tint(mix([.41,.107,.116],pale,t**.74),.62+.52*t));
    }
  }
  return model(.4,{focus:move(centre,0,0,-.002),radius:.022});
}
