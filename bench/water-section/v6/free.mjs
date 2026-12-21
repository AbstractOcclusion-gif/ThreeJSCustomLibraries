import {drum,fraction,instruments} from './bodies.mjs'

// A node is a circular hull fixed to a point on the Creator centreline.
// Distances transport torque between nodes. The rigid beam also projects
// onto its least-squares line after each contact pass.
const POLICY={passes:7,maxVelocity:5.4,maxStep:.28,drag:3.3,spring:66,gripDamping:10}
function constrain(a,b,length){
 const dx=b.x-a.x,dy=b.y-a.y,d=Math.hypot(dx,dy)||1
 const k=(d-length)/d,wa=b.mass/(a.mass+b.mass),wb=1-wa
 a.x+=dx*k*wa;a.y+=dy*k*wa;b.x-=dx*k*wb;b.y-=dy*k*wb
}
function rigid(nodes,gap){
 let x=0,y=0,m=0,c=0
 for(let i=0;i<nodes.length;i++){
  const p=nodes[i];x+=p.x*p.mass;y+=p.y*p.mass;m+=p.mass;c+=i*p.mass
 }
 x/=m;y/=m;c/=m
 let u=0,v=0
 for(let i=0;i<nodes.length;i++){
  const p=nodes[i];u+=(p.x-x)*(i-c)*p.mass;v+=(p.y-y)*(i-c)*p.mass
 }
 const a=Math.atan2(v,u)
 for(let i=0;i<nodes.length;i++){
  nodes[i].x=x+(i-c)*gap*Math.cos(a);nodes[i].y=y+(i-c)*gap*Math.sin(a)
 }
}
export function freeRig(domain,scene,model){
 const f=domain.fluid,h=f.cell,beam=scene==='beam',animal=!!model
 const length=animal?model.length*model.scale:beam?2.16:4.08
 const n=animal?Math.ceil(length/.49)+1:beam?4:7,gap=length/(n-1)
 const nodes=Array.from({length:n},(_,i)=>{
  const u=i/(n-1),r=animal?Math.max(.19,model.radius(u)):beam?.42:.35
  const p=drum(6+(u-.5)*length*Math.cos(.26),5.3+(u-.5)*length*Math.sin(.26),r,720,'link')
  p.u=u;p.vx=.32;p.vy=(u-.5)*1.6
  return p
 })
 // A separate shell disk transfers its weight to the dorsal attachment.
 const station=model?.dna?.organStation??.52,anchor=Math.round(station*(n-1))
 const shell=model?.dna?.shellGrowth?drum(nodes[anchor].x-.19,nodes[anchor].y+.79,.43,950,'shell'):null
 if(shell)shell.u=station
 const hulls=shell?[...nodes,shell]:nodes
 const rig=instruments(domain,'free',hulls)
 Object.assign(rig,{spine:nodes,mood:'Curious',free:true,beam,animal,family:model?.family,grip:null,angle:0,omega:0,roll:0,wet:0})
 const from=nodes[0],to=nodes[n-1]
 const angle=()=>Math.atan2(to.y-from.y,to.x-from.x)
 rig.angle=angle()
 rig.kick=()=>{for(const p of hulls){p.vy+=6*(p.u-.5)+1.2;p.vx-=1.3*(p.y-nodes[n>>1].y)}}
 rig.step=({gravity=9.81,bulk=720,flex=.54,drive=.45}={})=>{
  const dt=f.dt;rig.elapsed+=dt;rig.read()
  let total=0,wet=0
  for(const p of hulls){
   p.oldX=p.x;p.oldY=p.y
   const density=bulk*(p===shell?1.5:beam?.68+.64*p.u:animal&&p===to?1.18:1)
   const area=Math.PI*p.r*p.r
   p.mass=density*area*f.thickness
   // Neighbouring surface probes ignore isolated spray via a median.
   let water=rig.localLevel(p.x,p.r)
   if(!water)water=rig.level
   p.wet=fraction(p.y,p.r,water);wet+=area*p.wet;total+=area
   const flow=rig.current(p.x,p.y,p.r)
   const k=POLICY.drag*p.wet
   p.vx+=(flow.x-p.vx)*dt*k
   p.vy+=dt*(gravity*(1000*p.wet/density-1)+k*(flow.y-p.vy))
   if(rig.grip?.node===p){
    p.vx+=dt*(POLICY.spring*(rig.grip.x-p.x)-POLICY.gripDamping*p.vx)
    p.vy+=dt*(POLICY.spring*(rig.grip.y-p.y)-POLICY.gripDamping*p.vy)
   }
   const fac=Math.min(1,POLICY.maxVelocity/(Math.hypot(p.vx,p.vy)||1))
   p.x+=p.vx*dt*fac;p.y+=p.vy*dt*fac
  }
  rig.wet=wet/total
  for(let pass=0;pass<POLICY.passes;pass++){
   if(beam)rigid(nodes,gap)
   else{
    for(let i=1;i<n-1;i++){
     const a=nodes[i-1],p=nodes[i],b=nodes[i+1]
     const phase=p.u*7-rig.elapsed*5
     const bend=animal?drive*Math.sin(phase)*gap*.18:0
     const stiffness=.015+(1-flex)*.14
     const dx=((a.x+b.x)*.5-p.x-bend*(b.y-a.y)/(2*gap))*stiffness
     const dy=((a.y+b.y)*.5-p.y+bend*(b.x-a.x)/(2*gap))*stiffness
     p.x+=dx;p.y+=dy
     const ratio=p.mass/(a.mass+b.mass)
     a.x-=dx*ratio;a.y-=dy*ratio;b.x-=dx*ratio;b.y-=dy*ratio
    }
    for(let j=1;j<n;j++){
     const i=pass%2?j:n-j
     constrain(nodes[i-1],nodes[i],gap)
    }
    if(shell){
     const a=nodes[anchor-1],b=nodes[anchor+1],p=nodes[anchor]
     const len=Math.max(.01,Math.hypot(b.x-a.x,b.y-a.y))
     const offset=p.r*.85+shell.r
     const dx=p.x-(b.y-a.y)*offset/len-shell.x,dy=p.y+(b.x-a.x)*offset/len-shell.y
     const share=p.mass/(p.mass+shell.mass)
     shell.x+=share*dx;shell.y+=share*dy
     p.x-=(1-share)*dx;p.y-=(1-share)*dy
    }
    for(let i=0;i<n;i++)for(let j=i+2;j<n;j++){
     const a=nodes[i],b=nodes[j],min=Math.min(a.r+b.r+.035,(j-i)*gap*.94)
     if(Math.hypot(a.x-b.x,a.y-b.y)<min)constrain(a,b,min)
    }
   }
   for(const p of hulls){
    const R=p.r+.105
    p.x=Math.max(.4+R,Math.min(11.6-R,p.x))
    p.y=Math.max(.55+R,Math.min(7.7-R,p.y))
   }
  }
  let factor=1
  for(const p of hulls)factor=Math.min(factor,POLICY.maxStep*h/(Math.hypot(p.x-p.oldX,p.y-p.oldY)||1e-8))
  for(const p of hulls){
   p.x=p.oldX+factor*(p.x-p.oldX);p.y=p.oldY+factor*(p.y-p.oldY)
   p.vx=(p.x-p.oldX)/dt;p.vy=(p.y-p.oldY)/dt
  }
  rig.commitMotion()
  const a=angle(),da=Math.atan2(Math.sin(a-rig.angle),Math.cos(a-rig.angle))
  rig.angle=a;rig.omega=da/dt;rig.roll+=da
  rig.mood=to.wet>.8?'Scared':Math.abs(to.vy)>2?'Alert':rig.grip?'Annoyed':rig.wet>.15?'Happy':'Curious'
 }
 return rig
}
