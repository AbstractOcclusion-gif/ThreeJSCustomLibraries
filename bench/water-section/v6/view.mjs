import {paintBodies} from './body-view.mjs'
import {contour} from './contour.mjs'
import {depth} from './experiment.mjs'
import {reconstructSurface} from '../../../src/water-section/experimental-fluid/surface.js'
export function view(canvas){
 const ctx=canvas.getContext('2d')
 let scale,cx,cy,cache,key,prev,mesh,liquid
 const project=(x,y,z=0)=>{const k=18/(18+z);return [cx+scale*(x-6+.38*z)*k,cy-scale*(y-4+.55*z)*k]}
 const pick=event=>{const box=canvas.getBoundingClientRect();return [6+(event.clientX-box.left-cx)/scale,4-(event.clientY-box.top-cy)/scale]}
 const gradient=(a,b)=>{const g=ctx.createLinearGradient(0,cy-scale*4,0,cy+scale*4);g.addColorStop(0,a);g.addColorStop(1,b);return g}
 function polygon(path,points){
  path.moveTo(...points[0]);for(let i=1;i<points.length;i++)path.lineTo(...points[i]);path.closePath()
 }
 function paint(e,mode,wire,cursor,preset){
  const {f,soil,domain,fx}=e,h=f.cell,z=mode==='perspective'?depth:0
  const w=canvas.clientWidth,H=canvas.clientHeight,dpr=Math.min(devicePixelRatio,preset==='eco'?1:preset==='mobile'?1.25:2)
  const id=[w,H,dpr,z,mode,wire,domain.terrainVersion].join()
  if(key!==id||prev!==e.domain){
   prev=e.domain;key=id;canvas.width=w*dpr;canvas.height=H*dpr;ctx.scale(dpr,dpr)
   scale=Math.min(w/13.25,H/9.3);cx=w/2-z*.12*scale;cy=H/2+z*.2*scale
   mesh=contour(soil)
   const face=new Path2D(),wall=new Path2D(),rim=new Path2D()
   for(const poly of mesh.faces)polygon(face,poly.map(([x,y])=>project(x,y)))
   for(const [a,b] of mesh.edges){
    polygon(wall,[project(...a),project(...b),project(...b,z),project(...a,z)])
    rim.moveTo(...project(...a));rim.lineTo(...project(...b))
   }
   cache={face,wall,rim};liquid=null
  }
  ctx.clearRect(0,0,w,H)
  const {face,wall,rim}=cache
  ctx.fillStyle=gradient('#234457','#071622');ctx.fillRect(0,0,w,H)
  ctx.strokeStyle='#93c4cd16';ctx.lineWidth=1
  for(let i=0;i<=12;i++){ctx.beginPath();ctx.moveTo(...project(i,0));ctx.lineTo(...project(i,8));ctx.stroke()}
  for(let i=0;i<=8;i++){ctx.beginPath();ctx.moveTo(...project(0,i));ctx.lineTo(...project(12,i));ctx.stroke()}
  ctx.fillStyle=gradient('#749583','#384552');ctx.fill(wall,'evenodd')
  if(!liquid||liquid.t!==e.time){
   const {edges}=reconstructSurface(f,{detail:2})
   const body=new Path2D(),sides=new Path2D(),surface=new Path2D(),froth=new Path2D()
   // Oriented edges form trapezoids to a common baseline, integrated by winding.
   for(let i=0;i<edges.length;i+=4){
    const x=edges[i],y=edges[i+1],u=edges[i+2],v=edges[i+3]
    const a=project(x*h,8-y*h),b=project(u*h,8-v*h)
    polygon(body,[a,b,project(u*h,0),project(x*h,0)])
    if(mode==='section')continue
    // Hide extruded surfaces under a roof. A projected sheet must not
    // show through the terrain on the far side of the tunnel.
    if(z&&u>x&&!f.blocked(x,y-1)&&!f.blocked(x,y-2)){
     let reach=z
     for(let dz=h;dz<=z;dz+=h){
      if(soil.isGround(x*h+.38*dz,8-y*h+.55*dz)){reach=dz-h;break}
     }
     polygon(sides,[a,b,project(u*h,8-v*h,reach),project(x*h,8-y*h,reach)])
    }
    if(u>x){surface.moveTo(...a);surface.lineTo(...b)}
    if(fx.sample(x,y).foam>.12){froth.moveTo(...a);froth.lineTo(...b)}
   }
   liquid={body,sides,surface,froth,t:e.time}
  }
  ctx.fillStyle='#56e7dbb0';ctx.fill(liquid.sides)
  ctx.fillStyle=gradient('#3ecae5d9','#075796dc');ctx.fill(liquid.body,'evenodd')
  ctx.lineWidth=1.6;ctx.strokeStyle='#a5fff8';ctx.stroke(liquid.surface)
  ctx.lineWidth=3;ctx.strokeStyle='#e2ffff';ctx.stroke(liquid.froth)
  ctx.fillStyle='#defeff'
  for(const p of fx.spray)ctx.fillRect(...project(p.x*h,8-p.y*h),2,2)
  if(mode==='pressure'){
   for(let k=0;k<f.kind.length;k++)if(f.kind[k]===1){
    const t=Math.max(0,Math.min(1,f.pressure[k]*h*h/40))
    ctx.fillStyle='hsl('+(215-175*t)+' 80% 56%)'
    ctx.fillRect(...project(k%f.nx*h,8-Math.floor(k/f.nx)*h),scale*h+.35,scale*h+.35)
   }
  }
  if(mode==='section')for(const p of f.particles){
   const [x,y]=project(p.x*h,8-p.y*h)
   ctx.fillStyle='#85ecff';ctx.fillRect(x-1,y-1,2,2)
   ctx.strokeStyle='#ecfaff99';ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x+p.vx*h*scale*.075,y+p.vy*h*scale*.075);ctx.stroke()
  }
  ctx.fillStyle=gradient('#456257','#172734');ctx.fill(face)
  ctx.lineWidth=1.6;ctx.strokeStyle='#abc49e';ctx.stroke(rim)
  if(wire){
   ctx.lineWidth=.65;ctx.strokeStyle='#ddffdc60';ctx.stroke(face);ctx.stroke(wall)
   ctx.strokeStyle='#ff9363';ctx.lineWidth=2
   for(const {i,j} of mesh.flags)ctx.strokeRect(...project(i*h,(j+1)*h),h*scale,h*scale)
  }
  paintBodies(ctx,e.rig,project,scale)
  for(const b of [e.spring,e.drain]){
   ctx.beginPath();ctx.arc(...project(b.x,b.y),6,0,Math.PI*2);ctx.strokeStyle=b===e.spring?'#86fce6':'#ffb680';ctx.lineWidth=2;ctx.stroke()
   if(b.rate){ctx.fillStyle=ctx.strokeStyle;ctx.fill()}
  }
  if(cursor){ctx.beginPath();ctx.arc(...project(...cursor.xy),cursor.r*scale,0,Math.PI*2);ctx.strokeStyle='#ffe2a6';ctx.lineWidth=1.5;ctx.stroke()}
  return mesh.flags.length
 }
 return {paint,pick}
}
