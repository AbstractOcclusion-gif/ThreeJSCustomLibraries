import {SECTION_RIPPLES} from './ripple-profile.js'
// Adapt the existing section's signed wave to a closed, finite ribbon.
// Sample once per vertex. The edges stay on the cut, including in troughs.
const MAX_HEIGHT=.065,BANK_DEPTH=.18,EDGE_CELLS=2,RESPONSE=.023,FADE_SECONDS=.7
const CORE=.3,RIM=.56
const smooth=x=>x<=0?0:x>=1?1:x*x*(3-2*x)
export function poolDisplacement(section,basin,z,columns,rows){
 const {ripples}=section,{position,normal}=section.water.surface.geometry.attributes
 const stride=columns+1,count=stride*(rows+1),dz=(z[1]-z[0])/rows
 const values=new Float32Array(count),weight=new Float32Array(count)
 const edge=EDGE_CELLS*ripples.cell
 let remaining=0,dirty=false
 function splash(x,d,power){
  remaining=SECTION_RIPPLES.activeSeconds
  // A raised rim returns the core's impulse locally. Cosine stamp
  // integrals scale with radius squared. Keep the centre kick unchanged.
  const share=(CORE/RIM)**2,kick=power/(1-share)
  ripples.splash(x,d,-kick*share,RIM)
  ripples.splash(x,d,kick,CORE)
 }
 function reset(){
  if(!dirty)return
  for(let i=0;i<count;i++){
   position.setY(i,0);normal.setXYZ(i,0,1,0)
  }
  position.needsUpdate=normal.needsUpdate=true
  values.fill(0);dirty=false
 }
 function update(dt,strength){
  remaining=Math.max(0,remaining-dt)
  if(!ripples.active||!remaining||!strength){reset();return false}
  const dx=(basin.x[1]-basin.x[0])/columns
  const response=1-Math.exp(-dt/RESPONSE)
  const gain=strength*smooth(remaining/FADE_SECONDS)
  let sum=0,total=0
  for(let i=0;i<=columns;i++){
   const x=position.getX(i)
   const depth=basin.level-basin.bedAt(x)
   const bank=smooth(Math.min(i,columns-i)*dx/edge)*smooth(depth/BANK_DEPTH)
   for(let j=0,k=i;j<=rows;j++,k+=stride){
    const mask=bank*smooth(Math.min(j,rows-j)*dz/edge)
    const h=mask?ripples.heightAt(x,position.getZ(k)):0
    weight[k]=mask
    const target=mask*MAX_HEIGHT*Math.tanh(gain*h/MAX_HEIGHT)
    values[k]+=response*(target-values[k])
    sum+=values[k];total+=mask
   }
  }
  // Remove the bias from shore tapering and soft limiting. The four
  // boundaries are zero so this is also the integral of the triangle mesh.
  const bias=total?sum/total:0
  for(let k=0;k<count;k++){
   values[k]-=bias*weight[k]
   position.setY(k,values[k])
  }
  for(let j=0,k=0;j<=rows;j++)for(let i=0;i<=columns;i++,k++){
   const sx=(values[k+(i<columns?1:0)]-values[k-(i?1:0)])/(dx*(i&&i<columns?2:1))
   const sz=(values[k+(j<rows?stride:0)]-values[k-(j?stride:0)])/(dz*(j&&j<rows?2:1))
   const inv=1/Math.sqrt(1+sx*sx+sz*sz)
   normal.setXYZ(k,-sx*inv,inv,-sz*inv)
  }
  position.needsUpdate=normal.needsUpdate=dirty=true
  return true
 }
 function height(x,d){
  const u=Math.min(columns,Math.max(0,columns*(x-basin.x[0])/(basin.x[1]-basin.x[0])))
  const v=Math.min(rows,Math.max(0,(d-z[0])/dz))
  const i=Math.min(columns-1,Math.floor(u)),j=Math.min(rows-1,Math.floor(v))
  const k=j*stride+i,a=u-i,b=v-j
  return (1-b)*((1-a)*values[k]+a*values[k+1])+b*((1-a)*values[k+stride]+a*values[k+stride+1])
 }
 return {splash,update,height}
}
