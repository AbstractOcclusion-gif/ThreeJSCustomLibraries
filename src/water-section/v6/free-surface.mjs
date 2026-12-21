// Heights below the top in half-cell samples. Relax only open banks of
// supported liquid. Equal and opposite transfers preserve the sum of heads.
const MAX_SLOPE=1.15,RELAXATION=.24,PASSES=3
export function relaxFreeSurface(field,w,h,step,domain,soil,cache,calm){
 const {labels}=cache
 // Sparse scratch indexed by the first submerged node in each column.
 if(cache.head?.length!==field.length){
  cache.head=new Float32Array(field.length)
  cache.flux=new Float32Array(field.length)
  cache.next=new Int32Array(field.length)
 }
 const {head,flux,next,queue}=cache
 let count=0
 const rock=(i,j)=>soil.isGround(domain.left+i*step,domain.top-j*step)
 for(let j=2;j<h-2;j++)for(let i=1,k=w*j+1;i<w-1;i++,k++){
  if(field[k]<0||field[k-w]>=0||calm[k]||!labels[k])continue
  if(field[k+w]<0||field[k+2*w]<0||field[k-2*w]>=0)continue
  const y=j-field[k]/(field[k]-field[k-w])
  if(rock(i,j-1)||rock(i,y-.5)||rock(i,y+.5))continue
  head[k]=y;queue[count++]=k
 }
 // Compute links once. A steep lip, dry gap, split component or
 // intervening solid terminates the stencil, even in a stacked cave.
 for(let n=0;n<count;n++){
  const k=queue[n],x=k%w+.5
  for(let m=k+1-w;m<=k+1+w;m+=w){
   if(!head[m]||labels[k]!==labels[m])continue
   const middle=(head[k]+head[m])/2
   if(Math.abs(head[k]-head[m])>=MAX_SLOPE||rock(x,middle)||rock(x,middle+.5))continue
   next[k]=m;break
  }
 }
 for(let pass=0;pass<PASSES;pass++){
  for(let n=0;n<count;n++){
   const k=queue[n],m=next[k]
   if(!m)continue
   const slope=head[m]-head[k]
   const transfer=RELAXATION*slope*Math.max(0,1-(slope/MAX_SLOPE)**2)
   flux[k]+=transfer;flux[m]-=transfer
  }
  for(let n=0;n<count;n++){
   const k=queue[n]
   head[k]+=flux[k];flux[k]=0
  }
 }
 for(let n=0;n<count;n++){
  const k=queue[n],j=Math.floor(k/w),y=head[k]
  // Move the zero crossing before triangulation so cut and shell agree.
  // Keep the density gradient for adjacent, unfiltered triangles.
  const scale=field[k]-field[k-w],original=j-field[k]/scale
  if(Math.abs(y-original)>1e-6){
   for(let row=Math.min(j,Math.ceil(y))-1;row<=Math.max(j,Math.ceil(y));row++){
    field[k+(row-j)*w]=(row-y)*scale
   }
  }
  head[k]=next[k]=0
 }
}
