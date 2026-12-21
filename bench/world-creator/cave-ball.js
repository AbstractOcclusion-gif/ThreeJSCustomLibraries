// The controller consumes the same clock, soil and flow as the Creator.
// Velocities in metres/second. Digging always uses the runtime transaction.
export function caveBall(runtime,doc,reshape,asyncEdits){
 const water=runtime.experimentalFluid,soil=runtime.soil,radius=.23
 const spawn={x:-3.6,y:1.98},p={radius}
 const normal={},directions=Array.from({length:16},(_,i)=>[Math.cos(i*Math.PI/8),Math.sin(i*Math.PI/8)])
 const probes=[[0,0],...directions.filter((_,i)=>!(i%2)).map(([x,y])=>[x*.66,y*.66])]
 const [left,right]=doc.bounds.x,[bottom,top]=doc.bounds.y
 const brush=doc.settings.digRadius,step=1/120
 let facingX=.707,facingY=-.707,ground=false,kick=false,nextDig=0,nextWake=0,last,acc=0
 function reset(){
  Object.assign(p,spawn,{vx:0,vy:0,wet:0,angle:0})
  last=water.fluid.time;ground=kick=false;acc=nextDig=nextWake=0
 }
 reset()
 function collide(){
  ground=false
  for(let pass=0;pass<4;pass++){
   let depth=0,px,py,nx=0,ny=0
   for(const [a,b] of directions){
    const x=p.x+a*radius,y=p.y+b*radius,d=soil.valueAt(x,y)
    if(d>depth){depth=d;px=x;py=y}
   }
   if(!depth)break
   soil.outward(px,py,normal)
   nx=normal.x;ny=normal.y
   if(nx*nx+ny*ny<.5)break
   const push=Math.min(radius,depth+.0005)
   p.x+=nx*push;p.y+=ny*push
   const vn=Math.min(0,nx*p.vx+ny*p.vy)
   p.vx-=nx*vn;p.vy-=ny*vn
   if(ny>.45)ground=true
  }
  if(p.y<bottom+radius){p.y=bottom+radius;p.vy=0;ground=true}
  if(p.y>top-radius){p.y=top-radius;p.vy=0}
  if(p.x<left+radius||p.x>right-radius){p.x=Math.max(left+radius,Math.min(right-radius,p.x));p.vx=0}
 }
 function advance(input){
  const now=water.fluid.time
  acc+=Math.max(0,Math.min(.15,now-last));last=now
  if(acc<step-1e-8)return
  const length=Math.hypot(input.x,input.y),x=input.x/Math.max(1,length),y=input.y/Math.max(1,length)
  if(length>.15){facingX=input.x/length;facingY=input.y/length}
  if(input.dig&&now>=nextDig){
   const dx=p.x+facingX*(radius+.18),dy=p.y+facingY*(radius+.18)
   if(dx>left+brush&&dx<right-brush&&dy>bottom+brush&&dy<top-brush&&runtime.dig(dx,dy,brush)&&!asyncEdits())reshape()
   nextDig=now+.085
  }
  let wet=0,fx=0,fy=0
  for(const [a,b] of probes){
   const s=water.sample(p.x+a*radius,p.y+b*radius)
   wet+=s.fraction;fx+=s.vx*s.fraction;fy+=s.vy*s.fraction
  }
  if(wet>0){fx/=wet;fy/=wet}
  wet/=probes.length
  const entering=wet>.12&&p.wet<=.12,exiting=wet<=.12&&p.wet>.12
  const speed=Math.hypot(p.vx,p.vy)
  if(entering||exiting||(wet>.12&&now>=nextWake&&length>.2&&speed>.45)){
   const depth=doc.settings.thickness*.5-radius-.025
   const handled=water.pools?.swim(p.x,p.y,depth,entering,speed,exiting)
   if(!handled&&entering)runtime.splash(p.x,p.y,.52)
   nextWake=now+.17
  }
  p.wet=wet
  while(acc>=step-1e-8){
   acc-=step
   if(y>.5&&!kick&&ground&&wet<.25)p.vy=4.8
   kick=y>.5
   p.vx+=step*(x*13+3.1*wet*fx-p.vx*(ground?5:1.7+2.6*wet))
   p.vy+=step*(input.dig&&y>0?(1-wet)*y*22:0)
   p.vy+=step*(doc.settings.gravity*(wet/.75-1)+wet*(y*18+fy*3.1-p.vy*4.4))
   const speed=Math.hypot(p.vx,p.vy)
   if(speed>6){p.vx*=6/speed;p.vy*=6/speed}
   p.x+=step*p.vx;p.y+=step*p.vy;collide()
   p.angle-=step*p.vx/radius
  }
 }
 return {p,advance,reset}
}
