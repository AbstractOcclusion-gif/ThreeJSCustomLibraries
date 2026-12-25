import {BufferAttribute} from 'three';
import {id} from './grid.js';

const CLAY=[[166,87,56],[186,103,71],[151,77,57],[194,125,86],[141,87,70]];
const SLATE=[[108,108,111],[101,108,119],[137,119,107],[113,119,122],[125,104,96]];
const LIME=[[224,205,172],[199,157,120],[232,218,191],[200,170,152],[211,192,158],[189,141,108]];
const COOL=[[191,183,165],[210,202,189],[166,160,151],[186,147,121],[205,190,170]];
const WOOD=[[49,91,97],[108,62,54],[77,97,76],[67,80,112],[110,105,90]];
export const PHOTO_SIDE=128;
export function houseStyle(key,latitude,usage) {
  let hash=2166136261;
  for(const c of String(key))hash=Math.imul(hash^c.charCodeAt(0),16777619)>>>0;
  // Broad climate prior only. Local observations carry more weight.
  const warm=hash%100<Math.min(83,Math.max(14,62+(44-Math.abs(latitude))*7));
  const factory=usage==='Industriel';
  const roof=factory?[156,162,165]:(warm?CLAY:SLATE)[(hash>>>8)%5];
  const walls=warm?LIME:COOL;
  return {roof,wall:factory?[177,175,166]:walls[(hash>>>16)%walls.length],wood:WOOD[hash%5]};
}

// Only use samples safely inside the polygon. Exclude ambiguous borders,
// courtyards, deep shade, vegetation, water and nearly white road surfaces.
export function roofSample(pixels,u,v,outline,start,end,x,z,metres) {
  if(!pixels||u<.02||v<.02||u>.98||v>.98)return null;
  const samples=[];
  for(let j=-1;j<=1;j++)for(let i=-1;i<=1;i++){
    const a=Math.floor(u*PHOTO_SIDE)+i,b=Math.floor(v*PHOTO_SIDE)+j;
    const px=x+(a+.5-u*PHOTO_SIDE)*metres,pz=z+(b+.5-v*PHOTO_SIDE)*metres;
    let inside=false;
    for(let k=start,l=end-2;k<end;l=k,k+=2){
      const x0=outline[k],z0=outline[k+1],dx=outline[l]-x0,dz=outline[l+1]-z0;
      if((z0>pz)!==(outline[l+1]>pz)&&px<x0+(pz-z0)*dx/dz)inside=!inside;
      const t=Math.max(0,Math.min(1,((px-x0)*dx+(pz-z0)*dz)/Math.max(.0001,dx*dx+dz*dz)));
      if((px-x0-t*dx)**2+(pz-z0-t*dz)**2<metres*metres*.25){inside=false;break;}
    }
    if(!inside)continue;
    const k=4*(a+b*PHOTO_SIDE),r=pixels[k],g=pixels[k+1],blue=pixels[k+2];
    if(pixels[k+3]<245||r<66||r>229||g>r*1.07||blue>r*1.11||g>210||blue<31)continue;
    samples.push([r,g,blue]);
  }
  if(samples.length<4)return null;
  const rgb=[0,1,2].map(c=>samples.map(s=>s[c]).sort((a,b)=>a-b)[samples.length>>1]);
  const agree=samples.filter(s=>s.every((n,i)=>Math.abs(n-rgb[i])<25)).length;
  return agree<4?null:{rgb,weight:Math.min(.78,agree*.093)};
}

export function paintBatch(map,geometry) {
  const pigment=new Uint8Array(map.town.length/9*4);
  const attr=new BufferAttribute(pigment,4,true);
  geometry.setAttribute('pigment',attr);
  const done=new Uint8Array(map.count);
  function colour(i,photo) {
    const [, , , , ,start,end]=map.records[i];
    for(let j=start;j<end;j++){
      const roof=map.town[j*9+8]===2;
      if(photo&&!roof)continue;
      const offset=16*i+(roof?0:4);
      for(let c=0;c<3;c++){
        const prior=map.styles[offset+c];
        pigment[4*j+c]=photo?Math.round(prior+(photo.rgb[c]-prior)*photo.weight):prior;
      }
      pigment[4*j+3]=map.styles[16*i+8];
    }
  }
  for(let i=0;i<map.count;i++)colour(i);
  // One bounded sweep per new child. Retain the accepted colour on eviction.
  let checked=0;
  return (page,pages)=>{
    if(page.z!==15||checked===15)return false;
    for(let child=0;child<4;child++){
      if(checked&(1<<child))continue;
      const a=child%2,b=child>>1;
      const pixels=pages.get(id(16,2*page.x+a,2*page.y+b))?.rgb?.roofPixels;
      if(!pixels)continue;
      checked|=1<<child;
      let dirty=false;
      for(let i=0;i<map.count;i++){
        const [start,end,flags]=map.records[i];
        if(done[i]||(flags&6))continue;
        const x=map.lots[8*i],z=map.lots[8*i+2];
        const u=1+2*x/page.span-a,v=1+2*z/page.span-b;
        if(u<0||u>=1||v<0||v>=1)continue;
        done[i]=1;
        const photo=roofSample(pixels,u,v,map.outline,start,end,x,z,page.span/(2*PHOTO_SIDE));
        if(photo){colour(i,photo);dirty=true;}
      }
      if(dirty)attr.needsUpdate=true;
      return true;
    }
    return false;
  };
}
