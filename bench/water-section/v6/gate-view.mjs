import {flume} from './gates.mjs'
// Same clock and boundary conditions for all three layer counts.
export function comparison(canvas){
 const ctx=canvas.getContext('2d')
 let tanks=[],cost=0
 function reset(){tanks=[1,4,8].map(n=>flume(n));cost=0}
 function step(opts){
  const t=performance.now()
  for(const tank of tanks)tank.step(opts)
  cost=.9*cost+.1*(performance.now()-t)
 }
 function paint(opts){
  const w=canvas.clientWidth,H=canvas.clientHeight,dpr=Math.min(devicePixelRatio,2)
  if(canvas.width!==Math.floor(w*dpr)||canvas.height!==Math.floor(H*dpr)){
   canvas.width=w*dpr;canvas.height=H*dpr
  }
  ctx.setTransform(dpr,0,0,dpr,0,0);ctx.fillStyle='#0a1a25';ctx.fillRect(0,0,w,H)
  const margin=14,dx=(w-2*margin)/48,band=H/3,bar=band-61
  const label=(s,x,y,color='#b5d8de')=>{
   ctx.fillStyle=color;ctx.font=(w<480?'11':'13')+'px system-ui';ctx.fillText(s,x,y)
  }
  let error=0
  for(const [index,tank] of tanks.entries()){
   const snap=tank.snapshot(),y=index*band,top=y+30
   const rows=opts.side?tank.ny:tank.nz,dy=bar/rows
   label(tank.nz===1?'1 layer · averaged':tank.nz+' depth layers',margin,y+19,'#9bffe3')
   const text=(snap.arrival?'Arrival '+snap.arrival.toFixed(2)+' s':'Waiting')+'   /   '+snap.downstream.toFixed(3)+' m³'
   label(text,w-margin-ctx.measureText(text).width,y+19)
   for(let j=0;j<rows;j++)for(let i=0;i<tank.nx;i++){
    const amount=opts.side?snap.section[(rows-1-j)*tank.nx+i]:snap.columns[(rows-1-j)*tank.nx+i]/2.2
    const a=Math.min(1,Math.sqrt(Math.max(0,amount)))
    ctx.fillStyle=a<.005?'#192e3c':'rgb('+Math.round(15+76*a)+','+Math.round(86+153*a)+','+Math.round(147+89*a)+')'
    ctx.fillRect(margin+i*dx,top+j*dy,dx+.35,dy+.35)
   }
   for(const gate of tank.edges){
    const x=margin+gate*dx
    for(let j=0;j<rows;j++){
     const opening=opts.side?.5:tank.opening(gate,rows-1-j,opts.offset)
     ctx.fillStyle=opening===0?'#ffba73':opening===1?'#edfafa33':'#ffba7380'
     ctx.fillRect(x-2.5,top+j*dy,5,dy+.3)
    }
   }
   ctx.strokeStyle='#385363';ctx.strokeRect(margin,top,w-2*margin,bar)
   label(opts.side?'Depth average':tank.nz===1?'Gate position lost':'Rear ↑     Front ↓',margin,top+bar+17,'#90adbb')
   const readout='Across centre  '+snap.across.toFixed(2)+' m³'
   label(readout,w-margin-ctx.measureText(readout).width,top+bar+17,'#90adbb')
   error=Math.max(error,Math.abs(snap.error))
  }
  return {time:tanks[0].snapshot().time,cost,error}
 }
 reset()
 return {reset,step,paint,dt:tanks[0].dt}
}
