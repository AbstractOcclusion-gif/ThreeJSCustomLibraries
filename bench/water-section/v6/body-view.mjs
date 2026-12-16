import {paintFree} from './free-view.mjs'
// The chamber is a side cut. Each disk is the front cap of a full-depth drum.
export function paintBodies(ctx,rig,project,scale){
 if(!rig)return
 if(rig.free)return paintFree(ctx,rig,project,scale)
 for(const b of rig.bodies){
  const [x,y]=project(b.x,b.y),radius=scale*b.r
  ctx.save();ctx.translate(x,y);ctx.scale(radius,radius)
  const circle=(x,y,r,color)=>{
   ctx.fillStyle=color;ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);ctx.fill()
  }
  const line=(points,color,w)=>{
   ctx.beginPath();ctx.moveTo(...points[0]);for(const p of points.slice(1))ctx.lineTo(...p)
   ctx.strokeStyle=color;ctx.lineWidth=w;ctx.lineCap='round';ctx.stroke()
  }
  const cork=b.name==='Cork',rim=cork?'#ffe5ac':rig.gate?'#c9ffde':'#c3d6e5'
  circle(0,0,1.02,'#142433');circle(0,0,.98,rim)
  const face=ctx.createLinearGradient(-.6,-1,.4,1)
  face.addColorStop(0,cork?'#edb860':rig.gate?'#226c68':'#6789a2')
  face.addColorStop(1,cork?'#a9532e':rig.gate?'#0c262f':'#213243')
  circle(0,0,.89,face)
  if(rig.gate){
   const tilt=Math.min(.52,Math.abs(b.vx)*.08)
   ctx.rotate(tilt)
   const shell='#f39048',skin='#c5ef89'
   line([[-.66,.44],[.28,.44],[.47,.08]],skin,.26)
   circle(-.19,.015,.52,'#69362a');circle(-.19,.015,.46,shell)
   const spiral=[]
   for(let a=0;a<10;a+=.1)spiral.push([-.19+.039*a*Math.cos(a),.015+.039*a*Math.sin(a)])
   line(spiral,'#773826',.066)
   circle(.45,.1,.25,skin)
   for(const sign of [-1,1]){
    const ex=.43+sign*.16-tilt*.46,ey=-.41+sign*.06
    line([[.44,.05],[ex,ey]],skin,.072)
    circle(ex,ey,.145,'#f8ffed');circle(ex+.042,ey,.073,'#13253b')
   }
   if(tilt>.1)circle(.54,.18,.087,'#26323a')
   else line([[.43,.17],[.53,.21],[.61,.14]],'#293a33',.045)
  }else{
   if(cork)for(let i=-2;i<=2;i++){
    const v=i*.305,u=Math.sqrt(.74-v*v)
    line([[-u,v],[u,v]],'#99532d',.03)
   }
   for(let i=0;i<6;i++)circle(.72*Math.sin(i*Math.PI/3),.72*Math.cos(i*Math.PI/3),.055,rim)
   circle(0,0,.5,'#122531');circle(0,0,.39,cork?'#ffd17f':'#b0c7d8')
   ctx.font='bold .32px system-ui';ctx.textAlign='center';ctx.textBaseline='middle'
   ctx.fillStyle='#132838';ctx.fillText(cork?'A':'B',0,0)
  }
  ctx.beginPath();ctx.arc(0,0,.97,0,Math.PI*2);ctx.clip()
  const wl=(b.y-(rig.gate?rig.downstream:rig.level))/b.r
  ctx.fillStyle='#18bcec46';ctx.fillRect(-1,wl,2,Math.max(0,1-wl))
  if(wl<1&&wl>-1)line([[-1,wl],[1,wl]],'#bff7ff',.04)
  ctx.restore()
 }
}
