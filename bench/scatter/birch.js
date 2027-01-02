// Silver birch. Rising boughs carry long, hanging secondary shoots.
// The kit profile supplies the crown depth, scaffold count range and droop.
import * as T from 'three';
import {seededRandom} from '../../src/core/hash.js';
import {resolveProfile} from '../../src/trees/index.js';
import {GOLDEN,TAU} from '../botany/shape.js';
import {broadleafGeometry,fair,offset} from './broadleaf.js';
import {broadleafAtlas,shootStem} from './broadleaf-atlas.js';
import {treeMesh} from './tree-mesh.js';

const height=11.2,reach=2.65;
const profile=resolveProfile({base:'birch',cards:{
  size:[.052,.087],yCompensation:1,tintJitter:.18,
  onBranches:{start:.08,minimum:11,perRadius:0,taper:.78,tipReduction:.18,
    lift:1.55,rise:[-2.45,-.12],sweep:1.98,aspect:.78,stem:shootStem,
    shade:[.83,1.3],innerShade:.74,normalLift:.38}
}});
const taper=[1,.85,.67,.43,.22,.07];
const forks=[[2,-1],[2,1],[3,-1],[3,1],[4,-1],[5,0]];
const crownY=height*profile.crown.mainCentreY;
function skeleton(seed,limb){
  const random=seededRandom(seed),jitter=scale=>(random()-.5)*scale;
  const phase=random()*TAU,[min,max]=profile.lobes.count;
  const count=2*Math.round(T.MathUtils.lerp(min,max,random()));
  const first=height*(1-profile.crown.depth)-.65,top=height-.79;
  const levels=[-.12,.2,.93,1.82,...Array.from({length:count},(_,i)=>
    T.MathUtils.lerp(first,top,(i+jitter(.4))/count)),top];
  const leader=fair(levels.map((y,i)=>offset(new T.Vector3(.025*y,y,-.012*y),
    phase+i*.63,.018+.014*y+random()*.048,0)));
  const girth=levels.map((y,i)=>reach*profile.trunk.radiusBottom*
    (1-.92*y/top)*(i===0?1.32:i===1?1.08:1));
  limb(leader,girth,16,'trunk');
  const arms=[];
  function shoot(path,radius){
    limb(path,[radius,radius*.53,.002],4);
    arms.push(path);
  }
  for(let i=0;i<count;i++){
    const k=levels.length-1-count+i,base=leader[k],t=i/count;
    const a=phase+GOLDEN*i+jitter(.55),bend=jitter(.65);
    const span=reach*(.77+.27*Math.sin(Math.PI*t)-.61*t*t)*(1+jitter(.34));
    const rise=Math.min(1.33+.94*t+jitter(.61),height-base.y-.18);
    const radius=Math.min(girth[k]*.46,reach*profile.branches.radius*(.6+.15*random()));
    const bough=fair(taper.map((_,j)=>{
      if(!j)return base;
      const f=j/(taper.length-1);
      return offset(base,a+bend*f+jitter(.2),span*f,rise*(1.55*f-.55*f*f)+jitter(.17));
    }));
    limb(bough,taper.map(r=>radius*r),10,'limb');
    for(const [index,side] of forks){
      const root=bough[index],heading=a+bend+side*(1.06+jitter(.7))+jitter(.42);
      const length=(.52+.46*random())*(1-.5*t*t),lift=profile.branches.shoots[0].lift;
      const drop=length*(lift*2.7+jitter(.89)+.84*t*t);
      const elbow=offset(root,heading+jitter(.48),length*.51,.17+.25*drop);
      const end=offset(elbow,heading,length*.23,drop);
      shoot(fair([root,elbow,end]),radius*taper[index]*.56);
    }
  }
  for(let i=0;i<5;i++){
    const root=leader.at(-1),a=phase+i*GOLDEN;
    shoot([root,offset(root,a,.21,.33),offset(root,a,.49,.59+jitter(.3))],girth.at(-1)*.52);
  }
  return arms;
}

// A triangular blade with a pointed tip, saw-toothed margins and paired veins.
function pigment(plot,i,j,t,u,light,warm){
  const d=Math.abs(u),tooth=(t*14+.21*d)%1;
  const edge=Math.min(Math.sqrt(t/.28),(1-t)/.72)*(.91+.14*tooth);
  if(d>edge)return;
  const veins=d<.046?.28:Math.cos(TAU*(6*t-1.6*d))>.9?.15:0;
  const shade=light*(.86+.25*t+.108*Math.sign(u)-.1*u*u+veins);
  plot(i,j,(100+warm)*shade,167*shade,61*shade);
}
const leaves={pigment,width:.31,widthJitter:.095,leaves:6,leafSize:33,leafJitter:16};
const recipe={skeleton,profile,height,crownY,trunkTile:1.47};
export const birchGeometry=(seed,detail)=>broadleafGeometry(seed,detail,recipe);
export function silverBirch(seed,bark='paper'){
  const detail={limbs:[]};
  const geometry=birchGeometry(seed,detail);
  // Thin new shoots retain their bronze bark. The parent and its collar
  // keep their light colour until the limb clears the trunk.
  if(bark==='paper'){
    const {color,leaf}=geometry.attributes;
    for(let i=detail.limbs[0].start;i<leaf.count&&leaf.getX(i)<0;i++)color.setXYZ(i,.16,.093,.055);
    for(const {start,count,sides} of detail.limbs){
      for(let j=0;j<count;j++){
        const tone=T.MathUtils.lerp(1,.17,T.MathUtils.smoothstep(j,1,count-1));
        for(let i=0;i<=sides;i++)color.setXYZ(start+j*(sides+1)+i,tone,tone,tone);
      }
    }
  }
  return treeMesh(geometry,broadleafAtlas(bark,leaves),'Silver birch',.4,detail);
}
