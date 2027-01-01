import {TAU,GOLDEN,O,move,tint,mix,bell,leaf,stem,build,tissue} from './shape.js';
const {sin,cos,PI,abs,sqrt}=Math;
export function fern(random,detail){
  const ornaments=build(),{grid,tube,model}=ornaments;
  const turn=random()*TAU;
  // A lower tessellation must not change the random sequence of the next frond.
  const blueprints=Array.from({length:7},(_,i)=>[.39+.09*random()-.029*i,.155+.028*i]);
  for(let i=0;i<7;i++){
    const a=turn+GOLDEN*i,[l,h]=blueprints[i];
    const hue=mix([.025,.116,.016],[.175,.354,.021],i/8);
    const spine=t=>move(O,a,l*t**1.56,h*sin(t*2.35)+.017*t,.025*bell(t));
    tube(spine,t=>.0044*(1-.944*t),t=>tint(stem,.31+.64*t),detail?27:9,detail?5:3);
    const pairs=detail?22:11;
    for(let k=0;k<pairs;k++)for(const side of [-1,1]){
      const f=(k+(side>0?.38:0))/pairs,s=.155+f*.835;
      const length=(.012+.085*bell(.09+.9*f)**.79)*(1-.43*f)*(.88+.21*random());
      const angle=a+side*(1.34-f*.71+random()*.13),lift=.02*(1-f)+random()*.006;
      const width=(detail?.008:.016)*(.66+.62*f),value=.79+.44*random();
      grid(detail?22:2,detail?2:1,tissue.blade,(t,u)=>{
        const teeth=detail?(.84+.16*cos(t*PI*22)):1;
        const w=width*(.03+.97*bell(t**.8)**.58)*teeth;
        return move(spine(s),angle,length*t+abs(u)*w*.38,lift*t+.012*bell(t)*length/.08+u*w*.34*side,
          u*w+.007*t*t*side);
      },(t,u)=>tint(hue,value*(.45+.35*s+.41*t)*(.95+u*.14)));
    }
  }
  // Young crozier. Separate hairs follow the spiral so it also reads from behind.
  const a=.12,base=[-.092,.369,.115],radius=.039;
  const curl=t=>{
    const angle=t*TAU*1.52,r=radius*(1-.89*t);
    return move(base,a,-r*cos(angle),r*sin(angle));
  };
  const path=t=>move(O,a,-.131*(1-(1-t)**2),base[1]*t, .098*t);
  const end=path(1);
  const coil=t=>curl(t).map((v,i)=>v+end[i]-curl(0)[i]);
  tube(path,t=>.0066-.002*t,t=>tint(stem,.34+.61*t),detail?18:6,detail?8:4);
  tube(coil,t=>.0046-.002*t,t=>tint(stem,.91+.25*t),detail?58:16,detail?9:3);
  const shoots=detail?54:10;
  for(let k=0;k<shoots;k++){
    const t=k/shoots,s=k%2?-1:1,angle=t*TAU*1.52,len=.014*(1-.65*t);
    grid(detail?6:2,detail?2:1,tissue.blade,(v,u)=>{
      const r=len*v*.62;
      return move(coil(t),a,-r*cos(angle)+.005*u*sin(angle)*bell(v),r*sin(angle)+.005*u*cos(angle)*bell(v),s*len*v);
    },v=>mix([.077,.197,.013],[.43,.57,.038],v));
  }
  if(detail){
    // Downy hairs and rust-coloured scales along the young stipe.
    const {tri,set}=ornaments;
    set(tissue.silk);
    const fuzz=[.75,.65,.29];
    for(let i=0;i<1080;i++){
      const s=random(),angle=random()*TAU,sprout=s<.44;
      const t=sprout?.58+s*.95:(s-.44)/.56,p=sprout?path(t):coil(t);
      const r=sprout?.0066-.002*t:.0046-.002*t;
      const extent=.00055+random()*.00185;
      const wide=i%9===0?.00029:.000045;
      const hair=(len,w)=>sprout?move(p,angle,r+len,len,w):
        move(p,a,-cos(t*TAU*1.52)*(r+len)*cos(angle)+sin(t*TAU*1.52)*w,
          sin(t*TAU*1.52)*(r+len)*cos(angle)+cos(t*TAU*1.52)*w,(r+len)*sin(angle));
      tri(hair(-.00029,-wide),hair(-.00029,wide),hair(extent,extent*.35),
        [.195,.095,.01],[.28,.19,.04],fuzz);
    }
  }
  return model(.5,{focus:move(end,a,.035,0),radius:.057});
}

export function seedStalk(random,detail){
  const {tube,grid,tri,model,set}=build();
  const h=.5+.35*random(),a=random()*TAU,lean=.05+.08*random();
  const spine=t=>move(O,a,lean*t*t,h*t,.024*bell(t)),straw=[.74,.44,.126],glint=[1,.845,.412];
  tube(spine,t=>.0023-.00176*t,t=>mix(leaf,straw,.23+.61*t),detail?22:5,detail?7:3);
  for(let j=0;j<3;j++){
    const yaw=a+j*GOLDEN,s=.23+j*.21;
    grid(detail?17:4,2,tissue.blade,(t,u)=>move(spine(s),yaw,.134*t**1.6,.083*bell(t)+.027*t+u*.002,u*.005*(1-t*t)),
      (t,u)=>tint(mix(leaf,straw,t*.82),.9+.15*u));
  }
  const count=detail?68:27;
  for(let i=0;i<count;i++){
    const f=i/count,s=.784+f*.202,base=spine(s),yaw=a+i*GOLDEN;
    const angle=.3+.32*bell(f)+.16*random(),length=.012+.005*random(),w=detail?.00175:.003;
    const hue=mix(straw,glint,.19+.42*random());
    const loc=(r,u=0,v=0)=>move(base,yaw,r*sin(angle)+v*cos(angle),r*cos(angle)-v*sin(angle),u);
    for(const side of (detail?[-1,1]:[1])){
      grid(detail?6:2,detail?4:2,tissue.husk,(t,u)=>{
        const width=w*bell(t)**.66;
        return loc(t*length,u*width,side*width*(1-.84*u*u));
      },(t,u)=>tint(mix([.246,.129,.027],hue,t**.53),1-.26*abs(u)));
    }
    set(tissue.silk);
    const hairs=detail?13:2;
    for(let k=0;k<hairs;k++){
      const phi=k*GOLDEN,reach=length*(1.64+random()*1.57);
      const x=cos(phi)*.004*random(),z=sin(phi)*.006*random();
      const p=loc(length*.76,x*.24,z*.24),tip=loc(reach,x,z+.003);
      const width=detail?.000145:.00024;
      tri(move(p,yaw,0,0,-width),move(p,yaw,0,0,width),tip,hue,hue,glint);
    }
  }
  return model(1,{focus:spine(.92),radius:h*.155});
}

export function leafLitter(random,detail){
  const {tube,grid,model}=build();
  const tones=[[.69,.211,.024],[.335,.063,.012],[.64,.35,.035],[.257,.104,.022]];
  let focus;
  for(let i=0;i<4;i++){
    const yaw=[.29,2.78,4.76,3.98][i],a=yaw+(random()-.5)*.8;
    const root=move(O,yaw+1.4,.019+random()*.021,.014+.005*i);
    const l=.068+random()*.026,width=.019+.007*random(),roll=random()*.015;
    const mid=t=>move(root,a,l*t,.007*bell(t)+.016*t**4,.007*t*t);
    if(!i)focus=mid(.5);
    tube(t=>move(root,a,.032*(t-1),.006*(t-1)),t=>.00066+.00037*t,
      t=>tint(tones[i],.41+.28*t),detail?4:1,detail?5:3);
    grid(detail?52:10,detail?10:2,tissue.dry,(t,u)=>{
      const lobes=i%2?.94+.06*cos(38*PI*t):.78+.22*cos(10*PI*t+.67*u);
      const w=width*(.004+bell(t)**.62)*lobes*(.8+.41*t);
      return move(mid(t),a,u*u*w*.22,u*u*w*(.26+.21*cos(t*11))+u*(roll-.006)*bell(t)+.002*abs(u)*sin(t*19),u*w);
    },(t,u)=>tint(tones[i],(.58+.48*sqrt(t))*(1-.29*u*u+.13*cos(13*t+2*u))));
    if(detail)tube(t=>move(mid(t),a,0,.00022),t=>.00059*(1-.94*t),t=>mix([.29,.109,.024],[.74,.442,.17],t),17,4);
  }
  return model(0,{focus,radius:.058});
}
