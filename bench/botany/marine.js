// Centimetre-scale holdfasts and metre-space fronds. Field and Fine share
// growth decisions. Extra rows add folds without resampling the organism.
import {build,move,tissue,tint,mix,GOLDEN,TAU,O,bell} from './shape.js';
const {sin,cos,PI}=Math;
const foot=[.05,.024,.009],sheath=[.56,.46,.18];
function holdfast(g,fine,colour){
  const reach=.017;
  g.tube(t=>[0,.021*t,0],t=>.003+.009*(1-t)**2,()=>colour,fine?6:2,fine?10:5);
  for(let i=0;i<6;i++){
    const a=GOLDEN*i;
    g.tube(t=>move(O,a,reach*t,.0006+.009*(1-t)**2,.002*sin(PI*t)),t=>.003*(1-.82*t),()=>colour,fine?4:1,3);
  }
}

export function posidonia(random,fine){
  const g=build(),blades=11;
  holdfast(g,fine,tint(sheath,.43));
  let focus;
  for(let i=0;i<blades;i++){
    const age=i/blades,a=i*GOLDEN+.38*random(),phase=random()*TAU;
    const length=.32+.22*random(),half=.005+.003*random(),arc=.33+1.93*age;
    const twist=(random()-.5)*4,olive=mix([.065,.24,.036],[.205,.204,.023],age);
    function blade(t,u){
      const ragged=age>.65?.065*(.5+.5*cos(u*10+phase)):.008*u*u;
      const s=t-t**10*ragged,w=u*half*(1-.23*t**9),roll=twist*s+.27*sin(5*s+phase);
      const out=.01*age+length*(1-cos(s*arc))/arc+.014*s*sin(phase+s*7);
      return move(O,a,out+w*sin(roll)+.001*u*u,length*sin(s*arc)/arc,w*cos(roll)+.02*s*sin(4*s+phase));
    }
    g.grid(fine?26:9,fine?8:2,tissue.ribbon,blade,(t,u)=>{
      const green=tint(olive,(.68+.46*t)*(1+.11*u*u));
      const tip=mix(green,[.38,.207,.04],age*t**8);
      return mix(tip,sheath,Math.max(0,1-7*t));
    });
    if(i===4)focus=blade(.71,0);
  }
  return g.model(1,{focus,radius:.105});
}

export function lettuce(random,fine){
  const g=build(),sheets=6;
  holdfast(g,fine,[.099,.122,.016]);
  let focus;
  for(let i=0;i<sheets;i++){
    const a=GOLDEN*i+.3*random(),p=random()*TAU,l=.13+.072*random(),spread=.32+.16*i;
    const base=mix([.014,.135,.022],[.093,.372,.012],random());
    function sheet(t,u){
      const lip=u*u+t**5,ruffle=sin(14*t+6*u+p)+.44*sin(27*t-12*u+p);
      const width=.002+.064*bell(.81*t)**.86;
      const across=width*u*(1+.115*ruffle);
      const curl=width*(.31*sin(5*u+p+3*t)+.14*lip*ruffle+.45*u*u);
      const edge=l*t**5*(.047*sin(6*u+p)+.021*sin(13*u+p)-.093*u*u);
      return move(O,a,.003+l*spread*t*t*.63+curl,.01+l*t*(1-.28*spread*t)+edge,across);
    }
    g.grid(fine?26:10,fine?24:8,tissue.sheet,sheet,(t,u)=>
      tint(mix([.026,.061,.006],base,Math.sqrt(t)),.93+.47*u**4+.23*t**4));
    if(i===3)focus=sheet(.67,0);
  }
  return g.model(1,{focus,radius:.083});
}

export function redFan(random,fine){
  const g=build(),wine=[.14,.005,.018],ruby=[.57,.026,.067];
  holdfast(g,fine,foot);
  // A fork inherits the exact centre of its parent's grid row.
  function fork(origin,a,length,width,depth,plane){
    const kink=random()-.5,phase=TAU*random();
    const point=(t,u)=>{
      const w=width*(1-.77*t)*u,turn=a+.33*t*kink;
      const lateral=length*t*sin(turn)+w*cos(turn);
      const rise=length*t*cos(turn)-w*sin(turn);
      return move(origin,plane,lateral,rise,length*t*(.14*sin(phase+4*t)+.24*kink)+.35*w*u);
    };
    const rows=fine?12:4;
    g.grid(rows,fine?4:2,tissue.fan,point,(t,u)=>{
      const tone=depth===3?mix(foot,wine,t):mix(wine,ruby,(1-depth/3)*(.26+.68*t));
      return tint(tone,.76+.34*u*u);
    });
    if(!depth)return;
    for(const side of [-1,1]){
      const at=side===1?1:.75;
      fork(point(at,0),a*.79+side*(.28+random()*.55),length*(.6+.25*random()),width*.71,depth-1,plane+.26*kink);
    }
    if(depth===2)fork(point(.5,0),a-.84,length*.56,width*.52,0,plane-.18);
  }
  for(const a of [-.79,0,.79])fork([0,.009,0],a,.078,.006,3,random()*.48-.24);
  return g.model(1,{focus:[0,.13,0],radius:.092});
}
