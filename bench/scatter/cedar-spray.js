// One reusable shoot and a separate strip of fissured bark. The first row
// of the texture is the root of the spray. UVs include a clear gutter.
import * as T from 'three';
import {seededRandom} from '../../src/core/hash.js';
import {createDataTexture} from '../../src/core/data-texture.js';

const SIDE=512, BARK=128, GAP=48, WIDTH=SIDE+GAP+BARK, EDGE=6;
export const sprayRect=[0,0,SIDE/WIDTH,1];
export const barkRect=[(SIDE+GAP+EDGE)/WIDTH,EDGE/SIDE,(BARK-2*EDGE)/WIDTH,1-2*EDGE/SIDE];
const BARK_SEED=191, BUD_SEED=71;
const pairs=11, buds=12, needles=10;
export function cedarAtlas(){
  const data=new Uint8Array(WIDTH*SIDE*4);
  const random=seededRandom(BUD_SEED);
  function put(x,y,r,g,b,a){
    const i=4*(y*WIDTH+x);
    data[i]=r;data[i+1]=g;data[i+2]=b;data[i+3]=a;
  }
  // Rasterise tapered needles in texture space. Keep coloured RGB at the
  // cutout boundary so trilinear filtering does not add a black outline.
  function stroke(x,y,dx,dy,radius,tip,rgb){
    const length2=dx*dx+dy*dy;
    const minX=Math.max(EDGE,Math.floor(Math.min(x,x+dx)-radius-1));
    const maxX=Math.min(SIDE-EDGE,Math.ceil(Math.max(x,x+dx)+radius+1));
    const minY=Math.max(EDGE,Math.floor(Math.min(y,y+dy)-radius-1));
    const maxY=Math.min(SIDE-EDGE,Math.ceil(Math.max(y,y+dy)+radius+1));
    for(let j=minY;j<=maxY;j++)for(let i=minX;i<=maxX;i++){
      const along=Math.max(0,Math.min(1,((i-x)*dx+(j-y)*dy)/length2));
      const d=Math.hypot(i-x-along*dx,j-y-along*dy);
      const alpha=Math.min(1,radius+(tip-radius)*along+.5-d);
      if(alpha>0)put(i,j,...rgb,Math.max(data[4*(j*WIDTH+i)+3],Math.round(alpha*255)));
    }
  }
  function tuft(x,y,heading,size,light){
    for(let n=0;n<needles;n++){
      const angle=heading+(random()-.5)*3.3, length=size*(.52+.55*random());
      const c=light*(.60+.49*random());
      stroke(x,y,Math.cos(angle)*length,Math.sin(angle)*length,1.34,.10,
        [Math.round(151*c),Math.round(203*c),Math.round(207*c)]);
    }
  }
  const base=SIDE/2;
  stroke(base,10,-4,SIDE-42,6,1,[119,96,72]);
  for(let i=0;i<pairs;i++)for(const sign of [-1,1]){
    const f=i/pairs, y=42+f*363+sign*7;
    const dx=sign*(188-148*f**1.5)*(.69+.40*random()), dy=57+43*random();
    const x=base-4*y/SIDE;
    stroke(x,y,dx,dy,2.7,.7,[115,115,91]);
    for(let k=1;k<=buds;k++){
      const t=k/buds, xx=x+t*dx, yy=y+t*dy;
      const offset=(k%2?1:-1)*(.46+.28*random());
      const branch=Math.atan2(dy,dx)+offset;
      const reach=(1-.6*t)*(31+25*random());
      const a=reach*Math.cos(branch), b=reach*Math.sin(branch);
      stroke(xx,yy,a,b,1.3,.6,[108,132,116]);
      tuft(xx,yy,branch,18,.77+.15*f);
      tuft(xx+a,yy+b,branch,16+12*random(),.88+.12*t);
    }
  }
  for(let y=42;y<SIDE-27;y+=10)tuft(base-4,y,Math.PI/2,24,.92);
  // Colour in the transparent border texels keeps silhouettes clean at low mip levels.
  for(let y=0;y<SIDE;y++)for(let x=0;x<SIDE;x++)if(!data[(y*WIDTH+x)*4+3])put(x,y,105,143,148,0);
  const grain=seededRandom(BARK_SEED);
  for(let y=0;y<SIDE;y++)for(let i=0;i<BARK;i++){
    const u=i+2*Math.sin(y*.045+i*.13)+Math.sin(y*.11+i*.32);
    const furrow=Math.abs(Math.sin(u*.39+Math.cos(u*.18)));
    const s=(.42+.54*furrow)*(.65+.44*grain())+.06*Math.sin(y*.17);
    put(SIDE+GAP+i,y,140*s,112*s,91*s,255);
  }
  return createDataTexture(data,WIDTH,SIDE,{filter:'mipmap',colorSpace:T.SRGBColorSpace,flipY:false});
}
