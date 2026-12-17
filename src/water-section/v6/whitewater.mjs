import {FluidEffects} from '../experimental-fluid/effects.js'

// Cell velocities use grid units, positive down. Only the effects clock owns
// these tracers. They never enter source, sink or liquid-volume accounting.
const WATER_FX={impact:1.55,fall:1.2,foamRadius:1.9,maxAir:220,maxRipples:42,airRise:.48,diveLength:.14,submergedDecay:6}
export class Whitewater extends FluidEffects{
 constructor(domain){
  super(domain,{foamDecay:.64,foamGain:2.8,sprayRate:32})
  this.air=[];this.ripples=[];this.impacts=0;this.seed=17
  this.inflow=new Float32Array(this.n)
  this.fall=new Float32Array(this.n)
  this.ripple=new Float32Array(this.n)
  this.charge=0
 }
 random(){
  this.seed=(Math.imul(this.seed,1664525)+1013904223)>>>0
  return this.seed/4294967296
 }
 burst(k,power){
  const f=this.domain.fluid,h=f.cell,r=()=>this.random()
  const x=k%f.nx+.5,y=Math.floor(k/f.nx)+.5
  this.impacts++
  this.deposit(x,y,WATER_FX.foamRadius,.35*power)
  if(this.ripples.length<WATER_FX.maxRipples)this.ripples.push({x,y,age:0,power})
  for(let i=0;i<6;i++){
   const side=r()*2-1,z=(r()-.5)*f.thickness
   const ax=x+side*.4,ay=y+.2
   if(this.air.length<WATER_FX.maxAir&&!f.blocked(ax,ay)&&this.mass[this.index(ax,ay)])
    this.air.push({x:ax,y:ay,entryY:ay,z,radius:.009+r()*.02,life:.65+r()*1.25,down:power*(.5+r())})
   // Eject from a nearby air interface. Never launch through a roof.
   const lip=x+Math.sign(side)*(1+r()*1.7)
   let sy=y
   for(let j=0;j<3&&this.mass[this.index(lip,sy)]&&!f.blocked(lip,sy-.5);j++)sy-=.5
   if(this.spray.length<this.settings.particleLimit&&!f.blocked(lip,sy)&&!this.mass[this.index(lip,sy)]&&this.mass[this.index(lip,sy+.6)])
    this.spray.push({x:lip,y:sy,z,vx:this.vx[k]*.22+side*power*2.7/h,vy:-(1.4+r()*2.2)*power/h,life:.32+r()*.45})
  }
 }
 step(dt){
  const f=this.domain.fluid,h=f.cell,N=f.nx
  // Track an incoming jet even when the pressure solve brakes it abruptly.
  this.inflow.set(this.vy)
  super.step(dt)
  const refined=f.restPolicy==='refined-rest'
  const submerged=refined?Math.exp(-dt*WATER_FX.submergedDecay):1
  this.ripple.fill(0);this.fall.fill(0)
  for(let k=N;k<this.n-N;k++){
   if(!this.mass[k])continue
   if(!this.interface[k])this.foam[k]*=submerged
   const speed=this.vy[k]*h
   const above=Math.max(this.inflow[k-N],this.vy[k-N])*h
   if(this.interface[k]&&speed>WATER_FX.fall)
    this.fall[k]=Math.min(1,(speed-WATER_FX.fall)/3)
   const loss=above-speed
   if(above<WATER_FX.impact||loss<.8||!this.mass[k-N]||!this.interface[k-N]&&!this.interface[k]&&!this.interface[k+1]&&!this.interface[k-1])continue
   // Require a receiving sheet or solid bed below the braking jet.
   const below=k+N
   const pool=this.mass[below]>=2&&this.mass[below-1]&&this.mass[below+1]&&
    this.mass[below+N]&&this.vy[below]*h<.9
   if(!pool&&!f.solid[below])continue
   const power=Math.min(1.35,loss/3)
   this.foam[k]=Math.min(1,this.foam[k]+power*dt*12)
   this.charge+=dt*power*27
   if(this.charge>=1){this.charge--;this.burst(k,power)}
  }
  for(let i=this.air.length-1;i>=0;i--){
   const p=this.air[i],k=this.index(p.x,p.y)
   p.life-=dt;p.down*=Math.exp(-dt*5)
   // Bubbles slip out of the downward jet as they descend. Preserve
   // lateral advection and the full rising current on their return.
   let down=this.vy[k]*h+p.down
   if(refined&&down>0){
    const depth=Math.max(0,p.y-p.entryY)*h/WATER_FX.diveLength
    down/=1+depth*depth
   }
   const x=p.x+this.vx[k]*dt,y=p.y+dt*(down-WATER_FX.airRise)/h
   const m=this.index(x,y)
   if(p.life<=0||m<0||!this.mass[m]||f.blocked(x,y)){
    if(this.mass[k]&&this.interface[k])this.foam[k]=Math.min(1,this.foam[k]+.055)
    this.air.splice(i,1)
   }else{p.x=x;p.y=y}
  }
  for(let i=this.ripples.length-1;i>=0;i--){
   const p=this.ripples[i];p.age+=dt
   if(p.age>.85){this.ripples.splice(i,1);continue}
   for(const dir of [-1,1]){
    const x=p.x+dir*p.age*1.95/h
    if(f.blocked(x,p.y))continue
    for(let j=-2;j<=2;j++){
     const k=this.index(x,p.y+j)
     if(k>=0&&this.interface[k])this.ripple[k]+=p.power*Math.exp(-3*p.age)
    }
   }
  }
 }
}
