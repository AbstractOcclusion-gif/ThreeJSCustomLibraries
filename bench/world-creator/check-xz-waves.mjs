import assert from 'node:assert/strict'
import {BufferAttribute} from 'three'
import {createRipples} from '../../src/water/ripples.js'
import {poolDisplacement} from '../../src/worldkit/three/pool-displacement.js'
import {sectionRippleOptions} from '../../src/worldkit/three/ripple-profile.js'

// Real section field, sampled on the same grid layout as a Creator ribbon.
const cell=.1,columns=48,rows=20,count=(columns+1)*(rows+1)
function pond(){
 const ripples=createRipples({origin:[-cell,-1-cell],size:[columns+2,rows+2],cell,
  closed:true,...sectionRippleOptions(cell,'enhanced')})
 ripples.mask(()=>true)
 const position=new BufferAttribute(new Float32Array(count*3),3)
 const normal=new BufferAttribute(new Float32Array(count*3),3)
 for(let j=0,k=0;j<=rows;j++)for(let i=0;i<=columns;i++,k++){
  position.setXYZ(k,i*cell,0,j*cell-1);normal.setXYZ(k,0,1,0)
 }
 const section={ripples,water:{surface:{geometry:{attributes:{position,normal}}}}}
 const wave=poolDisplacement(section,{x:[0,columns*cell],level:0,bedAt:()=>-.6},[-1,1],columns,rows)
 function frame(dt){
  ripples.update(dt)
  const active=wave.update(dt,.8)
  let sum=0,lo=0,hi=0,slope=0
  for(let j=0,k=0;j<=rows;j++)for(let i=0;i<=columns;i++,k++){
   const h=position.getY(k)
   if(!i||!j||i===columns||j===rows)assert.equal(h,0)
   assert.ok(Math.abs(Math.hypot(normal.getX(k),normal.getY(k),normal.getZ(k))-1)<1e-6)
   sum+=h;lo=Math.min(lo,h);hi=Math.max(hi,h)
   slope=Math.max(slope,Math.abs(normal.getX(k)))
  }
  assert.ok(Math.abs(sum/count)<1e-8)
  return {lo,hi,slope,active}
 }
 return {wave,frame,ripples}
}
for(const hz of [30,40,60]){
 const a=pond(),b=pond()
 a.wave.splash(2.4,0,.36)
 let far=0,lo=0,hi=0,steep=0
 for(let k=0;k<hz;k++){
  const q=a.frame(1/hz)
  assert.ok(q.active)
  lo=Math.min(lo,q.lo);hi=Math.max(hi,q.hi);steep=Math.max(steep,q.slope)
  const h=Math.abs(a.wave.height(3.6,0))
  if(!k)assert.ok(h<.0002)
  far=Math.max(far,h)
 }
 assert.ok(lo<-.01&&hi>.003&&far>.001&&steep>.05)
 assert.equal(b.frame(1).active,false)
 for(const x of [1.2,2,2.4,3.8])a.wave.splash(x,.2,.3)
 let last
 for(let i=0;i<10*hz;i++)last=a.frame(1/hz)
 assert.deepEqual(last,{lo:0,hi:0,slope:0,active:false})
 console.log({hz,lo,hi,far,steep})
 a.ripples.dispose();b.ripples.dispose()
}
