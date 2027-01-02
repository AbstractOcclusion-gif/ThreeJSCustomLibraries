// One periodic relief field per bark type, in texture space. The colour strip
// shares the existing shoot atlas. The linear normal tile uses its own UV set.
import * as T from 'three';
import {seededRandom} from '../../src/core/hash.js';
import {createDataTexture} from '../../src/core/data-texture.js';

export const atlasWidth=1600,atlasHeight=1024;
const W=384,H=atlasHeight,pad=8,left=atlasWidth-W-pad;
export const woodRect=[left/atlasWidth,0,W/atlasWidth,1];
export const barkTypes={
  furrowed:{title:'Furrowed',seed:126,cells:[22,10],warp:1,depth:5.2,base:[133,119,99],heart:[56,40,31]},
  plated:{title:'Plated',seed:191,cells:[14,21],warp:.72,depth:4.7,base:[128,113,102],heart:[62,42,33]},
  paper:{title:'Paper',seed:683,depth:2.4,base:[221,216,205],heart:[52,43,38]},
  scaly:{title:'Scaly',seed:337,cells:[23,43],warp:.48,depth:3.2,base:[138,103,81],heart:[67,40,31]}
};
const clamp=x=>Math.max(0,Math.min(1,x));
const smooth=x=>x*x*(3-2*x);
const mix=(a,b,t)=>a+(b-a)*t;

// Repeat both axes, including the displacement of the plate edges.
function field(random,w,h){
  const grid=Float32Array.from({length:w*h},()=>random()-.5);
  return (u,v)=>{
    const x=(u+1)*w,y=(v+1)*h,i=Math.floor(x),j=Math.floor(y);
    const a=i%w,b=(i+1)%w,c=(j%h)*w,d=((j+1)%h)*w,t=smooth(x-i);
    return mix(mix(grid[a+c],grid[b+c],t),mix(grid[a+d],grid[b+d],t),smooth(y-j));
  };
}
function plates(random,w,h){
  const sites=Float32Array.from({length:w*h*3},random);
  return (u,v,p)=>{
    const x=(1+u)*w,y=(1+v)*h,ix=Math.floor(x),iy=Math.floor(y);
    let first=Infinity,next=Infinity;
    for(let j=iy-1;j<=iy+1;j++)for(let i=ix-1;i<=ix+1;i++){
      const k=3*((j%h)*w+i%w);
      const dx=x-i-.1-.8*sites[k],dy=y-j-.1-.8*sites[k+1],d=dx*dx+dy*dy;
      if(d<first){next=first;first=d;p.tone=sites[k+2]-.5;p.y=dy}
      else if(d<next)next=d;
    }
    return Math.sqrt(next)-Math.sqrt(first);
  };
}
function fissures(data,relief,type){
  const {seed,cells,warp,depth,base,heart}=barkTypes[type],random=seededRandom(seed);
  const lichen=[164,166,130];
  const block=plates(random,...cells),plate={};
  const drift=field(random,7,9),bend=field(random,19,32),chip=field(random,69,117);
  const weather=field(random,8,21),fibre=field(random,142,58),grit=field(random,219,371);
  const fine=plates(random,cells[0]*2,cells[1]*3),fleck={};
  for(let y=0;y<H;y++)for(let x=0;x<W;x++){
    const u=x/W,v=y/H,grain=random()-.5,broad=drift(u,v),mid=bend(u,v),small=chip(u,v);
    const s=u+warp*(.059*broad+.022*mid+.009*small+.003*grit(u,v));
    const t=v+.048*weather(u,v)+.018*small+.003*grain;
    const edge=block(s,t,plate),hair=fine(s,t,fleck),line=fibre(s,t),dust=grit(u,v);
    const crack=clamp(1-edge/(.20+.12*mid)),split=clamp(1-hair/.115)*clamp(.53+mid+line);
    const ledge=type==='scaly'?plate.y*.45:type==='plated'?plate.tone*.33:line*.16;
    const wear=weather(s,t),moss=smooth(clamp((wear+.36*small+.34*dust+.22*grain-.27)*4));
    const groove=clamp(1-Math.abs(line+.28*small)*8)*clamp(.65+mid+grain*.4);
    const surface=1-crack*crack-.53*split-.23*groove;
    relief[y*W+x]=depth*(surface*.57+ledge+line*.16+small*.19+dust*.14+grain*.093+.18*broad);
    const tint=.96+.32*plate.tone+.19*line+.17*small+.18*dust+.26*grain+.21*broad;
    const i=4*(y*atlasWidth+left+x);
    for(let c=0;c<3;c++){
      const albedo=mix(heart[c],base[c],clamp(surface))*tint;
      data[i+c]=mix(albedo,lichen[c],.68*moss);
    }
    data[i+3]=255;
  }
}

// Papery bands cross the stem. Broken horizontal lenticels and lifted
// margins deform the same field used for the normal tile.
function paper(data,relief,{seed,depth,base,heart}){
  const random=seededRandom(seed);
  const clouds=field(random,7,17),curl=field(random,6,40),bands=field(random,4,162);
  const scars=field(random,14,192),flecks=field(random,53,460),rough=field(random,97,181);
  const knots=field(random,6,26),rust=[167,116,76],fibres=field(random,19,664);
  for(let y=0;y<H;y++)for(let x=0;x<W;x++){
    const u=x/W,v=y/H,grain=random()-.5,weather=clouds(u,v),noise=rough(u,v);
    const t=v+.008*curl(u,v)+.0015*noise+.0006*grain;
    const line=bands(u,t),cut=scars(u,t),fine=flecks(u,t);
    const mark=smooth(clamp((cut+.18*fine+.06*grain-.27)*10));
    const wound=smooth(clamp((knots(u,t)+.25*noise+.13*grain+.17*line-.37)*7));
    const peeling=smooth(clamp((line+.25*cut+.08*fine-.32)*9));
    const hair=fibres(u,t),scratch=clamp((hair+.23*noise-.24)*6);
    const dark=clamp(.91*mark+.99*wound+.4*peeling+.44*scratch);
    const pale=1+.14*weather+.12*line+.11*grain+.09*fine+.08*noise+.09*hair;
    const i=4*(y*atlasWidth+left+x);
    for(let c=0;c<3;c++){
      const pigment=mix(base[c]*pale,rust[c],peeling);
      data[i+c]=mix(pigment,heart[c]*(1+.8*noise),dark);
    }
    data[i+3]=255;
    relief[y*W+x]=depth*(.13*line+.085*fine+.063*grain-.15*scratch-.55*mark-.65*wound+.62*peeling);
  }
}

function paint(data,type){
  const relief=new Float32Array(W*H);
  if(type==='paper')paper(data,relief,barkTypes[type]);
  else fissures(data,relief,type);
  // Wrap the horizontal gutter before mip generation. V wraps in the sampler.
  const normals=new Uint8Array(W*H*4);
  for(let y=0;y<H;y++){
    const row=y*W,a=4*(y*atlasWidth+left);
    data.copyWithin(a-pad*4,a+(W-pad)*4,a+W*4);
    data.copyWithin(a+W*4,a,a+pad*4);
    for(let x=0;x<W;x++){
      const dx=(relief[row+(x+W-1)%W]-relief[row+(x+1)%W])*.5;
      const dy=(relief[((y+H-1)%H)*W+x]-relief[((y+1)%H)*W+x])*.5;
      const k=127.5/Math.sqrt(1+dx*dx+dy*dy),i=(row+x)*4;
      normals[i]=128+dx*k;normals[i+1]=128+dy*k;normals[i+2]=128+k;normals[i+3]=255;
    }
  }
  // Cards have constant UV1. Give external GLB viewers a neutral texel too.
  for(const x of [W/2-1,W/2])for(const y of [H/2-1,H/2])
    normals.set([128,128,255,255],4*(y*W+x));
  return normals;
}
// Rebuild constructs the next tree before disposing the previous one. Keep
// at most one live pair as a source for Seed, with no idle texture cache.
let current;
export function barkAtlas(data,type){
  let pixels;
  if(current?.type===type){
    const from=current.map.image.data;
    for(let y=0;y<H;y++){
      const i=4*(y*atlasWidth+left-pad);
      data.set(from.subarray(i,i+4*(W+2*pad)),i);
    }
    pixels=current.pixels;
  }else pixels=paint(data,type);
  const normalMap=createDataTexture(pixels,W,H,{filter:'mipmap',wrap:T.RepeatWrapping,flipY:false});
  normalMap.channel=1;
  const map=createDataTexture(new Uint8Array(data.buffer),atlasWidth,H,{filter:'mipmap',colorSpace:T.SRGBColorSpace,flipY:false});
  map.wrapT=T.RepeatWrapping;
  current={type,pixels,map};
  map.addEventListener('dispose',()=>{if(current?.map===map)current=null});
  return {map,normalMap};
}
