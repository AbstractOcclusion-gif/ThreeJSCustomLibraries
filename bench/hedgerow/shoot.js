// Local shoot axes: +Y out of the parent branch, X across, Z towards the viewer.
import {build,tissue,TAU,GOLDEN,mix,tint,bell,move} from '../botany/shape.js';
import {prepare} from '../botany/studio.js';
import {seededRandom} from '../../src/core/hash.js';

export const species={
  rose:{name:'Dog rose',latin:'Rosa canina',optics:'wildRose',leaf:[.061,.177,.026],length:.087,width:.033,fruit:'rose',chance:.105},
  thorn:{name:'Hawthorn',latin:'Crataegus monogyna',optics:'shrub',leaf:[.093,.204,.023],length:.075,width:.038,fruit:'white',chance:.17},
  fire:{name:'Firethorn',latin:'Pyracantha coccinea',optics:'shrub',leaf:[.038,.133,.037],length:.082,width:.023,fruit:'berry',chance:.2},
  box:{name:'Boxwood',latin:'Buxus sempervirens',optics:'box',leaf:[.088,.205,.034],length:.065,width:.027,chance:0}
};
const {cos,sin,PI,abs}=Math;
const gold=[.97,.46,.017],bark=[.13,.061,.022],twig=[.19,.25,.037];
function globe(g,p,r,c,kind,rows,sides){
  g.grid(rows,sides,kind,(t,u)=>move(p,u*PI,r*bell(t),-r*cos(PI*t)),t=>tint(c,.6+.5*t));
}
function blossom(g,tip,angle,white,near){
  const r=white?.023:.053;
  const ivory=[.96,.89,.73],pink=[1,.165,.343];
  for(let k=0;k<5;k++){
    const a=angle+k*TAU/5+.065*sin(k*7.7);
    g.grid(near?6:2,near?5:1,tissue.petal,(t,u)=>{
      const w=r*(.06+(.56+.067*cos(k*8))*bell(t*.9)**.58);
      const notch=(u*u*.16+.055*cos(2*PI*u)+.014*sin(u*15+k))*t**4;
      const lift=.26*t+.16*u*u+.079*bell(t)*sin(u*5+k)+.23*cos(k*4)*t;
      return move(tip,a,r*(t-notch),lift*r,u*w);
    },(t,u)=>tint(white?ivory:mix(ivory,pink,.13+.68*t*t+.06*u),.69+.38*t));
  }
  globe(g,tip,r*.23,gold,tissue.pollen,near?4:2,near?8:4);
  if(!near)return;
  for(let i=0;i<14;i++){
    const a=i*GOLDEN;
    const end=move(tip,a,r*(.2+.11*bell(i/14)),r*(.29+.09*sin(i*7)));
    g.set(tissue.pollen);
    g.tri(move(tip,a,.1*r,0,-.018*r),end,move(tip,a,.1*r,0,.018*r),ivory);
    globe(g,end,r*.049,i%3?gold:[.59,.18,.016],tissue.pollen,2,3);
  }
}
function cluster(g,kind,tip,turn,near){
  if(kind==='rose'){blossom(g,tip,turn,false,near);return}
  const berries=kind==='berry',count=berries?9:5;
  for(let i=0;i<count;i++){
    const a=turn+i*GOLDEN;
    const p=move(tip,a,.014*Math.sqrt(i),.022+.018*cos(1.7*i));
    if(near)g.tube(t=>mix(tip,p,t),()=>.0009,()=>twig,1,3);
    else g.tri(move(tip,a,0,0,-.002),p,move(tip,a,0,0,.002),twig);
    if(berries){
      const size=.013+.003*sin(i*6.79);
      globe(g,p,size,[.89,.054+.056*bell(i/count),.005],tissue.petal,near?7:2,near?10:4);
      if(near)globe(g,move(p,a,0,size*.94),size*.215,[.045,.013,.004],tissue.stalk,2,4);
    }else blossom(g,p,a,true,near);
  }
}
export const stemHeight=kind=>kind==='box'?.137:.175;
export function shoot(kind,variant,near,bloom,macro=false){
  const sp=species[kind],random=seededRandom(117+variant*739);
  const g=build(),turn=random()*TAU;
  const height=stemHeight(kind);
  const path=t=>[.028*bell(t)*cos(turn),t*height,.028*bell(t)*sin(turn)];
  if(macro)g.tube(path,t=>.003-.0018*t,t=>mix(bark,twig,t),4,3);
  else g.strip([0,.5,1].map(t=>[move(path(t),0,-.003,0),move(path(t),0,.003,0),twig]));
  if(!near){
    // Wide, folded sprays preserve the canopy outline at field distance.
    for(let i=0;i<5;i++){
      const a=turn+i*GOLDEN;
      const p=path(.18+.165*i),c=tint(sp.leaf,.68+.13*i);
      const left=move(p,a,.053,.036,-.048),right=move(p,a,.053,.042,.048);
      const tip=move(p,a,.115,.056);
      g.tri(p,left,right,tint(c,.6),c,c);
      g.tri(left,tip,right,c,tint(c,1.3),c);
    }
    if(bloom){
      const c=kind==='fire'?[.86,.09,.006]:kind==='thorn'?[1,.92,.79]:[.97,.46,.56];
      globe(g,path(1),kind==='rose'?.041:.047,c,tissue.petal,2,4);
    }
    return prepare(g.model(1));
  }
  const pairs=kind==='box'?4:3;
  for(let i=0;i<pairs*2+Number(!bloom);i++){
    const pair=Math.floor(i/2),top=pair===pairs;
    const t0=top?1:.17+.74*pair/pairs+.05*(i%2);
    const p=path(t0),a=turn+pair*(kind==='rose'?.27:1.55)+PI*(i%2)+.32*random();
    const length=sp.length*(.78+.48*random()),width=sp.width*(.84+.3*random());
    const slope=top?.91:.17+.53*random(),roll=random()-.5;
    const shade=.43+.53*t0+.39*random();
    const color=mix(sp.leaf,[.285,.36,.038],t0**4*.32);
    const lobes=kind==='thorn',rounded=kind==='box';
    g.grid(macro?(lobes?9:6):3,2,tissue.blade,(t,u)=>{
      const margin=lobes?1-.44*abs(sin(t*PI*3.4))**5:1-.06*cos(11*PI*t);
      const w=width*(.026+bell(t)**(rounded?.45:.74)*margin*(rounded?.59+.72*t:1));
      const y=slope*t*length+length*(.20*bell(t)-.13*t*t)+w*(abs(u)*.32+u*roll);
      return move(p,a,t*length*(top?.48:1),y,u*w);
    },(t,u)=>tint(color,shade*(.57+.56*t+.09*u)));
  }
  if(bloom)cluster(g,sp.fruit,path(1),turn,macro);
  return prepare(g.model(1));
}
