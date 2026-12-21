// Display-only optical approximation. The backing colour comes from the
// terrain ray cache. Distortion stays in the same visible depth interval.
export function shadeWater(out,base,paths,n,w,length,light,rim,foam,fall,sediment,grid,bend,clarity){
 const i=4*n,offset=n+Math.round(bend*3)
 const j=offset>=0&&offset<paths.length/2&&Math.floor(offset/w)===Math.floor(n/w)&&
  paths[2*offset]===paths[2*n]&&paths[2*offset+1]===paths[2*n+1]?4*offset:i
 const path=length/clarity
 const t=Math.exp(-1.32*path),transmit=t**1.55
 const sky=light**5*72+rim*47+grid
 const white=Math.min(.94,Math.max(0,foam*.93+fall*.25))
 const a=1-white
 const red=base[j]*transmit+7+light*31+sediment*39
 const green=base[j+1]*t+(1-t)*136+light*70+fall*38
 const blue=base[j+2]*Math.sqrt(t)+(1-t)*172+light*43+fall*31-sediment*23
 out[i]=(red+sky)*a+white*219
 out[i+1]=(green+sky)*a+white*251
 out[i+2]=(blue+sky)*a+white*255
}
export function paintTracers(ctx,e,options,project,scale){
 const {fx,f}=e,h=f.cell,dt=.044
 ctx.lineCap='round'
 // Use actual moving liquid samples to stretch highlights down falling sheets.
 if(options.streaks){
  ctx.strokeStyle='rgba(210,254,255,.56)';ctx.lineWidth=Math.max(.7,scale*.014)
  ctx.beginPath()
  for(let i=0;i<f.particles.length;i+=2){
   const p=f.particles[i],k=fx.index(p.x,p.y)
   if(!fx.fall[k]||p.vy*h<1.6)continue
   const z=f.thickness*(.12+.72*((i*.618034)%1))
   const a=project(p.x,p.y,z),b=project(p.x-p.vx*dt,p.y-p.vy*dt,z)
   if(a&&b){ctx.moveTo(...a);ctx.lineTo(...b)}
  }
  ctx.stroke()
 }
 if(options.air){
  ctx.strokeStyle='rgba(210,254,255,.67)';ctx.lineWidth=.8
  ctx.beginPath()
  for(const p of fx.air){
   const a=project(p.x,p.y,p.z+f.thickness/2)
   if(!a)continue
   const r=Math.max(.65,p.radius*scale)
   ctx.moveTo(a[0]+r,a[1]);ctx.arc(...a,r,0,Math.PI*2)
  }
  ctx.stroke()
  ctx.strokeStyle='rgba(235,255,255,.84)';ctx.lineWidth=Math.max(1,scale*.019)
  ctx.beginPath()
  for(const p of fx.spray){
   const z=p.z+f.thickness/2,a=project(p.x,p.y,z)
   if(!a)continue
   const b=project(p.x-p.vx*.012,p.y-p.vy*.012,z)
   ctx.moveTo(...a);ctx.lineTo(...(b||a))
  }
  ctx.stroke()
 }
}
