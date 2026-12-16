import {gpuActor} from './actor-gpu.mjs'
import {meshView} from './mesh-view.mjs'
let raster,lastRig,lastTime,root
export function prepareActor(ctx,r,project,scale,composite){
  if(!r.creator)throw Error('Missing Wormer bridge')
  if(lastRig!==r||lastTime!==r.elapsed){
   root=r.creator.pose(r.spine,r.elapsed,r.mood||'Curious')
   lastRig=r;lastTime=r.elapsed
  }
  r.drawState??={}
  const triangles=gpuActor(ctx,r,root,project,scale,composite)
  r.drawState.gpu=triangles!==null
  r.drawState.triangles=triangles
  r.drawState.prepared=composite&&triangles!==null
  return triangles
}
export function paintFree(ctx,r,project,scale){
 const nodes=r.bodies
 ctx.save();ctx.lineJoin='round';ctx.lineCap='round'
 if(r.animal){
  const triangles=r.drawState?.prepared?r.drawState.triangles:prepareActor(ctx,r,project,scale,false)
  r.drawState.prepared=false
  if(triangles===null)raster??=meshView()
  r.drawState.triangles=triangles??raster(ctx,r.creator,root,project,scale,r.level)
  r.triangles=r.drawState.triangles
 }else{
  const path=()=>{
   ctx.beginPath()
   for(let i=0;i<nodes.length;i++){
    const p=project(nodes[i].x,nodes[i].y)
    i?ctx.lineTo(...p):ctx.moveTo(...p)
   }
  }
  path();ctx.strokeStyle='#102239';ctx.lineWidth=scale*(r.beam?.85:.25);ctx.stroke()
  if(r.beam){
   ctx.strokeStyle='#c37e40';ctx.lineWidth=scale*.75;ctx.stroke()
   ctx.strokeStyle='#ffc772';ctx.lineWidth=scale*.39;ctx.stroke()
  }
  for(const [i,p] of nodes.entries()){
   const [x,y]=project(p.x,p.y),rad=p.r*scale
   ctx.save();ctx.translate(x,y)
   const next=nodes[i+1]||p,prev=nodes[i-1]||p
   ctx.rotate(-Math.atan2(next.y-prev.y,next.x-prev.x))
   const disc=(f,fill)=>{ctx.beginPath();ctx.arc(0,0,rad*f,0,Math.PI*2);ctx.fillStyle=fill;ctx.fill()}
   disc(.99,'#173440');disc(.89,i===nodes.length-1?'#e2663d':r.beam?'#efb75f':i%2?'#99e3d6':'#f9d689')
   disc(.52,'#284957');disc(.31,'#def8e8')
   ctx.fillStyle='#153645';ctx.fillRect(-rad*.18,-rad*.04,rad*.36,rad*.08)
   ctx.restore()
  }
 }
 if(r.overlay||r.grip){
  ctx.strokeStyle='#fff9bfba';ctx.lineWidth=1.3
  for(const p of nodes){
   if(!r.overlay&&p!==r.grip?.node)continue
   ctx.beginPath();ctx.arc(...project(p.x,p.y),p.r*scale,0,Math.PI*2);ctx.stroke()
  }
  if(r.grip){ctx.beginPath();ctx.moveTo(...project(r.grip.x,r.grip.y));ctx.lineTo(...project(r.grip.node.x,r.grip.node.y));ctx.stroke()}
 }
 ctx.restore()
}
