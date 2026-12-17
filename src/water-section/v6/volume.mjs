// Display density in XY grid units, sampled across physical depth. No changes
// to the projected particle ledger. Resting particles occupy every slice.
export function liquidField(f,layers=16,pool={},excluded=null){
 const detail=2,w=f.nx*detail+1,h=f.ny*detail+1,size=w*h
 if(pool.data?.length!==size*layers||pool.weights?.length!==layers){
  pool.data=new Float32Array(size*layers)
  pool.weights=new Float64Array(layers)
  pool.phaseY=new Float64Array(layers)
  pool.top=new Int32Array(w)
  pool.base=new Float64Array(size)
  pool.cosine=new Float64Array(size)
  pool.sine=new Float64Array(size)
  for(let z=0;z<layers;z++){
   const a=(z+.5)/layers*Math.PI*2
   pool.weights[z]=Math.sin(a)+.42*Math.cos(2*a)
   pool.phaseY[z]=Math.cos(a)+.42*Math.sin(2*a)
  }
  pool.bins=new Uint32Array(257)
 }
 const {data,weights,bins,phaseY,base,cosine,sine}=pool
 data.fill(0);base.fill(0);cosine.fill(0);sine.fill(0);bins.fill(0)
 const count=f.particles.length-(excluded?.size??0)
 const target=excluded?.size?count*f.unit:f.volume
 let speedSum=0
 const radius=1.28*detail,normalization=3*detail*detail/(Math.PI*radius*radius*f.ppc)
 for(const p of f.particles){
  if(excluded?.has(p))continue
  const x=p.x*detail,y=p.y*detail
  const speed=Math.hypot(p.vx,p.vy)*f.cell
  speedSum+=speed*speed
  // The transverse variation is visual. Two oblique modes are phase locked
  // to the moving interface. Renormalise the kernel across depth.
  const amp=Math.min(.18,speed*.06),phase=.9*p.x*f.cell+1.6*p.y*f.cell
  // Stretch the density support along rapid trajectories. Scale kernel
  // weight by the reciprocal stretch to keep the integrated mass stable.
  const stretch=1+Math.min(1.05,Math.max(0,speed-1.6)*.24)
  const ux=speed?p.vx*f.cell/speed:0,uy=speed?p.vy*f.cell/speed:0
  const factor=1-1/(stretch*stretch),reach=radius*stretch
  // Angle addition separates the transverse modes into two coefficients.
  // Both basis functions sum to zero across the 4+ evenly spaced slices.
  const C=amp*Math.cos(phase),S=amp*Math.sin(phase)
  for(let j=Math.max(0,Math.ceil(y-reach));j<=Math.min(h-1,y+reach);j++)
   for(let i=Math.max(0,Math.ceil(x-reach));i<=Math.min(w-1,x+reach);i++){
    const parallel=(x-i)*ux+(y-j)*uy
    const r=1-((x-i)**2+(y-j)**2-factor*parallel*parallel)/(radius*radius)
    if(r<=0)continue
    const a=normalization*r*r/stretch,k=i+j*w
    base[k]+=a;cosine[k]+=a*C;sine[k]+=a*S
   }
 }
 let filled=0
 const step=f.cell/detail
 // Rock holds no particles, so the kernel sum fades toward every bank
 // and bed. Divide by the open share of the support, for this policy only.
 if(f.restPolicy==='refined-rest'){
  if(pool.openVersion!==f.soil.version||pool.open?.length!==size){
   pool.open=openSupport(f.soil,w,h,step,radius);pool.openVersion=f.soil.version
  }
  for(let k=0;k<size;k++)if(base[k]){
   const gain=1/Math.max(MIN_OPEN,pool.open[k])
   base[k]*=gain;cosine[k]*=gain;sine[k]*=gain
  }
 }
 const quiet=Math.max(0,1-speedSum/(Math.max(1,count)*.12**2))
 if(quiet)calmSurface(base,w,h,pool.top,f.soil,step,quiet*quiet*(3-2*quiet))
 for(let j=0;j<h;j++)for(let i=0;i<w;i++){
  const index=i+j*w,solid=!base[index]||onRock(f.soil,i,j,step)
  if(solid)continue
  for(let z=0,k=index;z<layers;z++,k+=size){
    data[k]=base[index]+cosine[index]*weights[z]+sine[index]*phaseY[z]
    bins[Math.min(256,Math.round(data[k]*256))]++
  }
 }
 // Fit a bounded display threshold to the ledger. This changes neither
 // particle positions nor the set of supported voxels.
 const unit=step*step*f.thickness/layers
 let low=.25,high=.7,threshold
 for(let n=0;n<10;n++){
  threshold=(low+high)*.5;filled=0
  for(let i=1;i<=256;i++)filled+=bins[i]*Math.min(1,Math.max(0,(i/256-threshold)*3+.5))
  if(filled*unit>target)low=threshold
  else high=threshold
 }
 return {w,h,data,layers,step,threshold,volume:filled*step*step*f.thickness/layers}
}

// A stationary particle bed still has a grainy isosurface. Equalise only
// the top band of a continuous, nearly level pool, preserving each row's
// density sum. Stop at rock, dry gaps, steps or shallow isolated droplets.
function calmSurface(base,w,h,top,soil,step,blend){
 top.fill(-1)
 for(let i=0;i<w;i++){
  for(let j=2,k=i+2*w;j<h-3;j++,k+=w){
   if(base[k]<.48)continue
   if(base[k+w]>.48&&base[k+2*w]>.48&&!onRock(soil,i,j,step))top[i]=j
   break
  }
 }
 for(let a=0;a<w;){
  if(top[a]<0){a++;continue}
  let b=a+1,lo=top[a],hi=lo
  while(b<w&&top[b]>=0&&Math.max(hi,top[b])-Math.min(lo,top[b])<=2){
   lo=Math.min(lo,top[b]);hi=Math.max(hi,top[b]);b++
  }
  if(b-a>=6)for(let j=lo-2;j<=hi+2;j++){
   let total=0,clear=true
   for(let i=a;i<b;i++){
    if(onRock(soil,i,j,step)){clear=false;break}
    total+=base[j*w+i]
   }
   if(clear)for(let i=a;i<b;i++){
    const k=j*w+i
    base[k]+=blend*(total/(b-a)-base[k])
   }
  }
  a=b
 }
}

const MIN_OPEN=.3
// Kernel-weighted share of each sample's support that is not rock.
function openSupport(soil,w,h,step,radius){
 const reach=Math.floor(radius),rock=new Uint8Array(w*h),open=new Float32Array(w*h)
 for(let j=0;j<h;j++)for(let i=0;i<w;i++)rock[i+j*w]=+onRock(soil,i,j,step)
 for(let j=0;j<h;j++)for(let i=0;i<w;i++){
  let all=0,free=0
  for(let b=-reach;b<=reach;b++)for(let a=-reach;a<=reach;a++){
   const r=1-(a*a+b*b)/(radius*radius)
   if(r<=0)continue
   all+=r*r
   const x=i+a,y=j+b
   if(x>=0&&y>=0&&x<w&&y<h&&!rock[x+y*w])free+=r*r
  }
  open[i+j*w]=free/all
 }
 return open
}

function onRock(soil,i,j,step){return soil.isGround(soil.origin[0]+i*step,soil.origin[1]+soil.size[1]*soil.cell-j*step)}
