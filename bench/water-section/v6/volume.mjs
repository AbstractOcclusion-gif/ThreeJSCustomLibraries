// Display density in XY grid units, sampled across physical depth. No changes
// to the projected particle ledger. Resting particles occupy every slice.
export function liquidField(f,layers=16,pool={}){
 const detail=2,w=f.nx*detail+1,h=f.ny*detail+1,size=w*h
 if(pool.data?.length!==size*layers||pool.weights?.length!==layers){
  pool.data=new Float32Array(size*layers)
  pool.weights=new Float64Array(layers)
  pool.phaseY=new Float64Array(layers)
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
 base.fill(0);cosine.fill(0);sine.fill(0);bins.fill(0)
 const radius=1.28*detail,normalization=3*detail*detail/(Math.PI*radius*radius*f.ppc)
 for(const p of f.particles){
  const x=p.x*detail,y=p.y*detail
  const speed=Math.hypot(p.vx,p.vy)*f.cell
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
 for(let j=0;j<h;j++)for(let i=0;i<w;i++){
  const index=i+j*w,solid=!base[index]||f.soil.isGround(i*step,8-j*step)
  for(let z=0,k=i+j*w;z<layers;z++,k+=size){
   if(solid)data[k]=0
   else {
    data[k]=base[index]+cosine[index]*weights[z]+sine[index]*phaseY[z]
    bins[Math.min(256,Math.round(data[k]*256))]++
   }
  }
 }
 // Fit a bounded display threshold to the ledger. This changes neither
 // particle positions nor the set of supported voxels.
 const unit=step*step*f.thickness/layers
 let low=.25,high=.7,threshold
 for(let n=0;n<10;n++){
  threshold=(low+high)*.5;filled=0
  for(let i=1;i<=256;i++)filled+=bins[i]*Math.min(1,Math.max(0,(i/256-threshold)*3+.5))
  if(filled*unit>f.volume)low=threshold
  else high=threshold
 }
 return {w,h,data,layers,step,threshold,volume:filled*step*step*f.thickness/layers}
}
