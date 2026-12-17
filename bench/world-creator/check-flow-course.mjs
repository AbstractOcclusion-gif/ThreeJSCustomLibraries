import assert from 'node:assert/strict'
import {createFlowCourse} from './flow-course.js'
import {createExperimentalWorldFluid} from '../../src/worldkit/experimental-fluid-runtime.js'
import {createBedProfile,createSoil} from '../../src/water-section/soil.js'
import {createHeightProfile,validateWorldDocument} from '../../src/worldkit/document.js'
import {worldSurface} from '../../src/water-section/v6/world-surface.mjs'
import {spillEdges,fitWindow,visibleHead} from '../../src/water-section/v6/spill-edge.mjs'

// A flat saddle, sharp peak and reversed ceiling. A nearby bank that
// doesn't meet this sill mustn't inherit its head limit.
const edges=spillEdges([[0,0,1,1],[1,1,2,1],[2,1,3,0],[3,0,4,1],[4,1,5,0],
 [8,0,7,1],[7,1,6,0]],.2)
assert.deepEqual(edges,[{left:1,right:2,y:1},{left:4,right:4,y:1}])
for(const x of [[0,1],[2,3],[3,4],[4,5]])assert.equal(fitWindow(()=>x,edges,{x,level:.99},.2).lip,1)
assert.equal(fitWindow(()=>[0,.4],edges,{x:[0,1],level:1},.2).lip,Infinity)
assert.equal(visibleHead(1,1,.2,5,.01),.9875)
assert.equal(visibleHead(.9,1,.2,5,.01),.9)

function run(mode,rate=.4){
 const doc={...createFlowCourse(mode,rate),fluidRest:'refined-rest'}
 validateWorldDocument(doc)
 const soil=createSoil({origin:[-6,-4],size:[60,40],cell:doc.settings.cell,heightAt:createHeightProfile(doc.terrain)})
 const water=createExperimentalWorldFluid({doc,soil,bed:createBedProfile(soil,4),createSoil,anchors:doc.fluidAnchors})
 const f=water.fluid,view=worldSurface(water.domain,water.effects)
 function play(seconds,frame=6){
  const count=seconds*120/frame
  let fits=0,hits=0,min=Infinity,max=-Infinity,last
  for(let i=0;i<count;i++){
   for(let j=0;j<frame;j++)water.step()
   assert.ok(Math.abs(water.balance)<1e-8)
   const s=view.surface()
   last=s.fits?.find(q=>q.x[0]<-1)
   if(!last)continue
   fits++
   if(last.impact)hits++
   assert.ok(Number.isFinite(last.level)&&last.level<last.lip)
   if(f.time>=2){min=Math.min(last.level,min);max=Math.max(last.level,max)}
  }
  return {last,fits,hits,count,min,max}
 }
 return {water,f,play}
}
for(const frame of [5,6,8]){
 const {water,f,play}=run('steady')
 const s=play(frame===5?60:12,frame)
 console.log('Steady',120/frame,'Hz',s.fits,s.hits,'range mm',1000*(s.max-s.min),water.ledger)
 assert.equal(s.fits,s.count)
 assert.ok(s.max-s.min<.01&&s.hits>30)
 assert.ok(f.input>4.7&&f.input===f.output&&water.volume===f.initial)
 water.setBoundaryOpen('spring',false)
 play(2)
 assert.ok(f.output>f.input+.7)
 water.setBoundaryOpen('drain',false)
 const volume=water.volume
 play(3)
 assert.equal(water.volume,volume)
}
{
 const {water,f,play}=run('rim')
 const s=play(5)
 assert.ok(s.last.locked&&Math.abs(s.last.lip-.38)<1e-6&&s.min>.367&&s.max<.368&&s.max-s.min<1e-5)
 assert.ok(!f.particles.some(p=>p.x>35))
 console.log('Freeboard mm',1000*(s.last.lip-s.last.level))
 water.setBoundaryOpen('spring',true)
 const flood=play(6)
 assert.ok(!flood.last&&f.particles.some(p=>p.x>35))
}
{
 const {water,f,play}=run('rim')
 play(3)
 assert.ok(water.dig(.8,.35,.45))
 const cut=play(6)
 assert.ok(!cut.last||cut.last.level<.35)
 assert.ok(f.particles.some(p=>p.x>35)&&water.volume===f.initial)
}
{
 const {water,f,play}=run('cascade')
 const lowerVolume=f.particles.filter(p=>p.x>35).length*f.unit
 play(25)
 console.log('Cascade',water.ledger)
 assert.ok(f.input>9.9&&f.input===f.output&&water.volume===f.initial)
 assert.ok(f.output>lowerVolume&&f.particles.some(p=>p.x>35))
}
{
 const {water,f,play}=run('dry')
 play(1)
 assert.equal(f.output,0)
 play(11)
 console.log('Dry start',water.ledger)
 assert.ok(f.output>0&&f.output<f.input)
}
// A cut near the cell boundary previously left the apparent head
// almost 10 cm above the new crest after 25 seconds.
{
 const {water,f,play}=run('rim')
 play(2)
 assert.ok(water.dig(.75,.4,.36))
 const {last}=play(11)
 assert.ok(last&&Math.abs(last.lip-.25215)<.001)
 assert.ok(last.lip-last.level>=.012&&last.lip-last.level<.025)
 assert.ok(f.particles.filter(p=>p.x>35).length>40&&water.volume===f.initial)
}
// A single brush can leave two peaks. Test the final outlet against
// the authored soil and require real transfer before the fit returns.
for(const [x,y,minCrossed] of [[.65,.4,80],[1,.5,5]]){
 const {water,f,play}=run('rim')
 play(2)
 assert.ok(water.dig(x,y,.43))
 const segments=[]
 water.soil.outline((a,b,c,d)=>segments.push([a,b,c,d]))
 const peaks=spillEdges(segments,f.cell).filter(q=>q.left>0&&q.right<1.6)
 assert.equal(peaks.length,2)
 const lip=Math.max(...peaks.map(q=>q.y))
 const {last}=play(20,12)
 const crossed=f.particles.filter(p=>water.domain.toWorld(p.x,p.y)[0]>1).length
 assert.ok(last&&Math.abs(last.lip-lip)<1e-5&&lip-last.level>=.012)
 assert.ok(crossed>=minCrossed&&water.volume===f.initial)
 console.log('Cut',x,y,'clearance mm',1000*(lip-last.level),'particles across',crossed)
}
for(const rate of [.2,.6,.8]){
 const {f,play}=run('steady',rate)
 const s=play(6,5)
 assert.ok(f.input>0&&f.input===f.output)
 // The 0.60 jet used to mobilise most of the bed. The surface fit
 // now survives that load. The 0.80 stress case still releases it.
 assert.equal(!!s.last,rate<=.6)
 if(rate===.6){
  const sustained=play(3,5)
  assert.ok(sustained.hits>10&&sustained.fits===sustained.count)
 }
}


// Measure physical velocity in the bottom 20 cm of the flat bed. The
// fixed window excludes the airborne jet and the lower catch basin.
for(const [rate,maxSpeed] of [[.4,.16],[.6,.27],[.8,.38]]){
 const {water,f}=run('steady',rate)
 let n=0,energy=0,deepest=0
 for(let tick=1;tick<=1200;tick++){
  water.step()
  if(tick<=240||tick%6)continue
  for(const p of f.particles){
   const [x,y]=water.domain.toWorld(p.x,p.y)
   if(x>=-1.2||y>=-.8)continue
   n++
   energy+=(p.vx*p.vx+p.vy*p.vy)*f.cell*f.cell
  }
  for(const p of water.effects.air)deepest=Math.max(deepest,p.y*f.cell-water.domain.top)
 }
 const rms=Math.sqrt(energy/n)
 console.log('Bed velocity and bubble depth',{rate,rms,deepest})
 assert.ok(rms>0&&rms<maxSpeed)
 assert.ok(deepest>0&&deepest<.35)
 assert.ok(water.effects.impacts>20&&f.input===f.output&&Math.abs(water.balance)<1e-8)
}

// The physical fallback is used before the XZ ribbon exists. Check
// the instantaneous kick separately from subsequent pressure transport.
{
 const {water,f}=run('steady')
 const entry=-.03
 assert.ok(water.splash(-2.95,entry,.52))
 assert.ok(f.particles.some(p=>p.vy<0))
 for(const p of f.particles){
  const [,y]=water.domain.toWorld(p.x,p.y)
  if(y<entry-.23)assert.equal(p.vx*p.vx+p.vy*p.vy,0)
 }
}
