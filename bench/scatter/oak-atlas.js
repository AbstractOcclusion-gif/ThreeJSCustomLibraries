// Four leafy shoot cutouts plus a bark strip in the same mipmapped texture.
// Local V grows from the parent stem. Leave room at the edges for filtering.
import * as T from 'three';
import {seededRandom} from '../../src/core/hash.js';
import {createDataTexture} from '../../src/core/data-texture.js';
import {bell} from '../botany/shape.js';

// The space around each cell also keeps very coarse mips below the
// alpha threshold when a branch is seen almost edge-on against the sky.
const CELL=384,SIDE=1024,EDGE=8,BARK_X=880;
const PITCH_X=BARK_X/2,PITCH_Y=SIDE/2;
const SHOOT_SEED=410,WOOD_SEED=126;
export const oakStem=12/CELL;
export const shootRects=[0,1,2,3].map(i=>[
  ((i%2+.5)*PITCH_X-CELL/2)/SIDE,((Math.floor(i/2)+.5)*PITCH_Y-CELL/2)/SIDE,CELL/SIDE,CELL/SIDE
]);
export const woodRect=[(BARK_X+EDGE)/SIDE,EDGE/SIDE,(SIDE-BARK_X-2*EDGE)/SIDE,1-2*EDGE/SIDE];

function shoot(plot,random){
  const {sin,cos,abs,PI}=Math;
  function twig(a,b,r){
    const dx=b[0]-a[0],dy=b[1]-a[1],steps=Math.ceil(Math.hypot(dx,dy));
    for(let i=0;i<=steps;i++){
      const t=i/steps,x=Math.round(a[0]+t*dx),y=Math.round(a[1]+t*dy),w=r*(1-.64*t);
      for(let j=-Math.ceil(w);j<=w;j++)for(let k=-Math.ceil(w);k<=w;k++)
        if(j*j+k*k<=w*w+.5)plot(x+j,y+k,98+8*k,82+6*k,42);
    }
  }
  function blade([x,y],angle,length,light){
    const dx=cos(angle),dy=sin(angle),width=length*(.22+.115*random());
    const roll=(random()-.5)*.24,warm=18*random(),phase=1.5*random();
    const cx=x+.5*dx*length,cy=y+.5*dy*length,r=Math.ceil(.65*length);
    // Opposite rounded lobes, a bent midrib and angled lateral veins.
    for(let j=Math.floor(cy-r);j<=cy+r;j++)for(let i=Math.floor(cx-r);i<=cx+r;i++){
      const t=((i-x)*dx+(j-y)*dy)/length;
      if(t<0||t>1)continue;
      const u=((j-y)*dx-(i-x)*dy)/width-roll*bell(t);
      const rib=10*PI*t+phase+.7*u;
      const edge=bell(t)**.54*(.59+.7*t)*(.81+.19*cos(rib));
      if(abs(u)>edge)continue;
      const veins=abs(u)<.045?.29:cos(rib-2.7*abs(u))>.92?.10:0;
      const shade=light*(.83+.24*t+.105*Math.sign(u)-.12*u*u+veins);
      plot(i,j,(99+warm)*shade,156*shade,58*shade);
    }
  }
  const start=[CELL/2,oakStem*CELL],lean=(random()-.5)*65;
  const stem=t=>[start[0]+lean*t+7*sin(6*t),start[1]+298*t];
  for(let n=0;n<8;n++)twig(stem(n/8),stem((n+1)/8),3.7-.34*n);
  for(let n=0;n<11;n++){
    const t=.14+.075*n,sign=n%2?1:-1,a=stem(t);
    const b=[a[0]+sign*(.83+.28*random())*(120-85*t*t),a[1]+30+43*random()];
    twig(a,b,1.9);
    const heading=Math.atan2(b[1]-a[1],b[0]-a[0]);
    for(let k=0;k<8;k++){
      const f=.07+.13*k,p=a.map((v,i)=>v+(b[i]-v)*f);
      blade(p,heading+(k%2?1:-1)*(.46+random()),39+24*random(),.58+.24*f+.35*random());
    }
    blade(b,heading,43+12*random(),.9+.25*random());
  }
  for(let k=0;k<7;k++)blade(stem(.81+k*.03),PI/2+(random()-.5)*2,44+12*random(),.78+.34*random());
}

export function oakAtlas(){
  const data=new Uint8ClampedArray(SIDE*SIDE*4);
  function put(x,y,r,g,b,a=255){
    const i=4*(y*SIDE+x);
    data[i]=r;data[i+1]=g;data[i+2]=b;data[i+3]=a;
  }
  for(let y=0;y<SIDE;y++)for(let x=0;x<BARK_X;x++)put(x,y,91,135,49,0);
  for(const [i,[u,v]] of shootRects.entries()){
    shoot((x,y,r,g,b)=>{
      if(x>=EDGE&&y>=EDGE&&x<CELL-EDGE&&y<CELL-EDGE)put(u*SIDE+x,v*SIDE+y,r,g,b);
    },seededRandom(SHOOT_SEED+i));
  }
  const grain=seededRandom(WOOD_SEED),{sin,cos,abs}=Math;
  for(let y=0;y<SIDE;y++)for(let x=BARK_X;x<SIDE;x++){
    const u=x+2.6*sin(.026*y+.09*x)+1.4*cos(.052*y+.16*x)+.7*sin(.29*x+.09*y);
    const ridge=abs(sin(.195*u+cos(.12*u+.016*y)));
    const crack=abs(sin(.63*u+sin(.029*y+.21*x)));
    const lichen=Math.max(0,sin(.055*x+.09*y)+cos(.084*u-.04*y)-1.4);
    const s=(.46+.58*ridge**.45-.34*(1-crack)**5)*(.76+.36*grain())+.22*lichen;
    put(x,y,128*s,111*s+13*lichen,90*s);
  }
  return createDataTexture(new Uint8Array(data.buffer),SIDE,SIDE,{filter:'mipmap',colorSpace:T.SRGBColorSpace,flipY:false});
}
