// Four leafy shoot cutouts plus a bark strip in the same mipmapped texture.
// Local V grows from the parent stem. Leave room at the edges for filtering.
import {atlasWidth,atlasHeight,barkAtlas} from './bark.js';
import {bell} from '../botany/shape.js';
import {seededRandom} from '../../src/core/hash.js';

// The space around each cell also keeps very coarse mips below the
// alpha threshold when a branch is seen almost edge-on against the sky.
const CELL=384,SIDE=atlasHeight,EDGE=8,BARK_X=880;
const PITCH_X=BARK_X/2,PITCH_Y=SIDE/2;
const SHOOT_SEED=410;
export const shootStem=12/CELL;
export const shootRects=[0,1,2,3].map(i=>[
  ((i%2+.5)*PITCH_X-CELL/2)/atlasWidth,((Math.floor(i/2)+.5)*PITCH_Y-CELL/2)/SIDE,CELL/atlasWidth,CELL/SIDE
]);

// Both species use the same local leaf coordinates and stem placement.
// A species supplies the margin, venation and pigment at each sample.
function makeBlade(plot,random,{width,widthJitter,phaseRange,pigment}){
  return ([x,y],angle,length,light)=>{
    const dx=Math.cos(angle),dy=Math.sin(angle),w=length*(width+widthJitter*random());
    const roll=(random()-.5)*.24,warm=18*random(),phase=phaseRange?phaseRange*random():0;
    const cx=x+.5*dx*length,cy=y+.5*dy*length,r=Math.ceil(.65*length);
    for(let j=Math.floor(cy-r);j<=cy+r;j++)for(let i=Math.floor(cx-r);i<=cx+r;i++){
      const t=((i-x)*dx+(j-y)*dy)/length;
      if(t<0||t>1)continue;
      const u=((j-y)*dx-(i-x)*dy)/w-roll*bell(t);
      pigment(plot,i,j,t,u,light,warm,phase);
    }
  };
}

function shoot(plot,random,style){
  const {leaves,leafSize,leafJitter}=style;
  const blade=makeBlade(plot,random,style);
  const {sin,PI}=Math;
  function twig(a,b,r){
    const dx=b[0]-a[0],dy=b[1]-a[1],steps=Math.ceil(Math.hypot(dx,dy));
    for(let i=0;i<=steps;i++){
      const t=i/steps,x=Math.round(a[0]+t*dx),y=Math.round(a[1]+t*dy),w=r*(1-.64*t);
      for(let j=-Math.ceil(w);j<=w;j++)for(let k=-Math.ceil(w);k<=w;k++)
        if(j*j+k*k<=w*w+.5)plot(x+j,y+k,98+8*k,82+6*k,42);
    }
  }
  const start=[CELL/2,shootStem*CELL],lean=(random()-.5)*65;
  const stem=t=>[start[0]+lean*t+7*sin(6*t),start[1]+298*t];
  for(let n=0;n<8;n++)twig(stem(n/8),stem((n+1)/8),3.7-.34*n);
  for(let n=0;n<11;n++){
    const t=.14+.075*n,sign=n%2?1:-1,a=stem(t);
    const b=[a[0]+sign*(.83+.28*random())*(120-85*t*t),a[1]+30+43*random()];
    twig(a,b,1.9);
    const heading=Math.atan2(b[1]-a[1],b[0]-a[0]);
    for(let k=0;k<leaves;k++){
      const f=.07+(.91/(leaves-1))*k,p=a.map((v,i)=>v+(b[i]-v)*f);
      blade(p,heading+(k%2?1:-1)*(.46+random()),leafSize+leafJitter*random(),.58+.24*f+.35*random());
    }
    blade(b,heading,leafSize+4+leafJitter*.5*random(),.9+.25*random());
  }
  for(let k=0;k<7;k++)blade(stem(.81+k*.03),PI/2+(random()-.5)*2,leafSize+5+leafJitter*.5*random(),.78+.34*random());
}

export function broadleafAtlas(type,style){
  const data=new Uint8ClampedArray(atlasWidth*SIDE*4);
  function put(x,y,r,g,b,a=255){
    const i=4*(y*atlasWidth+x);
    data[i]=r;data[i+1]=g;data[i+2]=b;data[i+3]=a;
  }
  for(let y=0;y<SIDE;y++)for(let x=0;x<BARK_X;x++)put(x,y,91,135,49,0);
  for(const [i,[u,v]] of shootRects.entries()){
    shoot((x,y,r,g,b)=>{
      if(x>=EDGE&&y>=EDGE&&x<CELL-EDGE&&y<CELL-EDGE)put(Math.round(u*atlasWidth)+x,v*SIDE+y,r,g,b);
    },seededRandom(SHOOT_SEED+i),style);
  }
  return barkAtlas(data,type);
}
