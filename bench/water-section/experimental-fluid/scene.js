import {Fluid} from '../../../src/water-section/experimental-fluid/fluid.js';
export function makeScene(){let f=new Fluid(),{nx:N,ny:M}=f;for(let y=0;y<M;y++)for(let x=0;x<N;x++){
  // Upper reservoir, lower receiving cave, and a raised solid plug between them.
  const open=(y<12)||(x>5&&x<43&&y<33)||(x>50&&x<89&&y>35&&y<53)||(x>73&&x<81&&y<47);
  f.solid[y*N+x]=(!open||x===0||x===N-1||y===0||y===M-1)?1:0;
 }for(let y=17;y<33;y++)for(let x=7;x<43;x++)for(let j=0;j<2;j++)for(let i=0;i<2;i++)f.add(x+.25+i*.5,y+.25+j*.5);f.sealInitial();return f;}
export function openChannel(f){for(let i=0;i<=36;i++){let t=i/36;f.dig(41+17*t,29+15*t,2.4);}}
