import assert from 'node:assert/strict'
import {Scene} from 'three'
import {createWorldRuntime} from '../../src/worldkit/index.js'
import {worldSurface} from '../../src/water-section/v6/world-surface.mjs'
import {waterfallFX} from '../../src/worldkit/three/waterfall-fx.js'
import {createFlowCourse} from './flow-course.js'

for(const [mode,rate] of [['steady',.2],['wall',.2],['wall',.4],['ledge',.8],['curve',.4],['deep',.4],['pockets',.4]]){
 const doc={...createFlowCourse(mode,rate),fluidRest:'refined-rest'}
 const live=createWorldRuntime(doc).experimentalFluid,control=createWorldRuntime(doc).experimentalFluid
 const {fluid:f,domain,effects}=live,scene=new Scene(),view={}
 const surface=worldSurface(domain,effects)
 const fx=waterfallFX(scene,live,view,f.thickness/2),{mesh}=fx,g=mesh.geometry
 let frames=0,drawn=0,peak=0,cost=0,landings=0
 // Check the central, visible part of each streak in the low-rate fall.
 // This tests geometry coverage, leaving final colour to the renderer.
 function checkSteady(count){
  const {position,ink}=g.attributes
  let foam=false,mist=false
  const rows=new Set()
  for(let k=0;k<count;k+=6){
   const tone=ink.getW(k)
   if(tone>1){
    const height=position.getY(k)
    if(tone>1.9){
     assert(Math.abs(height)<.2,'foam left the receiving pool')
     foam=true
    }else mist=true
    continue
   }
   if(ink.getZ(k)<.2||Math.abs(position.getX(k)+2.95)>.6)continue
   const start=position.getY(k),end=position.getY(k+2)
   for(let j=3;j<=22;j++){
    const t=(start-j/10)/(start-end)
    if(t>.25&&t<.9)rows.add(j)
   }
  }
  assert(rows.size>=18,'low-rate strand interrupted')
  if(foam&&mist)landings++
 }
 function compare(){
  assert.deepEqual(f.particles,control.fluid.particles)
  assert.deepEqual(live.ledger,control.ledger)
  assert.deepEqual(f.rest.stats,control.fluid.rest.stats)
  assert.deepEqual(f.pressure,control.fluid.pressure)
  assert.deepEqual(effects.spray,control.effects.spray)
  assert.deepEqual(effects.foam,control.effects.foam)
  assert.equal(effects.seed,control.effects.seed)
 }
 try{
  for(let i=1;i<=480;i++){
   live.step();control.step()
   if(i%6)continue
   view.surface=surface.surface()
   const t=performance.now()
   fx.update(1)
   cost+=performance.now()-t
   const count=g.drawRange.count
   assert.equal(mesh.visible,count>0)
   assert(count<=512*6&&count%6===0)
   for(const a of Object.values(g.attributes))assert(a.array.subarray(0,count*a.itemSize).every(Number.isFinite))
   const version=g.attributes.position.version
   fx.update(1)
   assert.equal(g.attributes.position.version,version,'pause')
   if(mode==='steady'){
    if(i>180)checkSteady(count)
   }else if(i%120===0){
    fx.update(0)
    assert(!mesh.visible&&g.drawRange.count===0)
    fx.update(1.5)
    assert.equal(mesh.visible,count>0)
   }
   if(count)drawn++
   peak=Math.max(peak,count/6);frames++
   if(i%60===0)compare()
   if(i===240&&mode==='wall'){
    for(const w of [live,control])assert(w.dig(.05,0,.4))
    view.surface=surface.surface()
    const before=g.attributes.position.version
    fx.update(1.5)
    assert(!mesh.visible||before<g.attributes.position.version,'stale geometry after digging')
   }
  }
  if(mode==='pockets'||mode==='deep')assert.equal(peak,0)
  else assert(drawn>frames/2)
  if(mode==='steady')assert(landings>=30,'missing foam and mist')
  if(mode==='wall'){
   for(const w of [live,control])w.setBoundaryOpen('spring',false)
   for(let i=0;i<360;i++){live.step();control.step()}
   view.surface=surface.surface();fx.update()
   compare()
   assert(!mesh.visible,'stale trail after shutoff')
  }
  console.log(mode,rate,{drawn,frames,peak,ms:cost/frames})
 }finally{fx.dispose();assert.equal(scene.children.length,0)}
}
