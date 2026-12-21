import {mobileSuite} from './mobile-suite.mjs'
import {waterBudget} from './optics.mjs'
import {hideActor} from './actor-gpu.mjs'
import {motionView} from './motion.mjs'
import {threadedView} from './worker-view.mjs'
import {pacing} from './pacing.mjs'
import {comparison} from './gate-view.mjs'
import {volumeView} from './ray.mjs'
import {readings} from './measure.mjs'
import {diffuse} from './viscosity.mjs'
import {experiment} from './experiment.mjs'
import {view} from './view.mjs'
const $=id=>document.getElementById(id),canvas=document.querySelector('canvas'),classic=view(canvas),volume=volumeView(canvas)
function rendererName(){
 if(isGate()||$('camera').value!=='volume')return 'Canvas'
 if(!renderInfo?.accelerated)return $('gpu').checked?'CPU fallback':'CPU'
 return $('temporal').checked?'GPU + temporal':'GPU'
}
const budget=waterBudget()
const waterScale=()=>$('adaptive').checked?budget.scale:1
const opticsLabel=()=>[Math.round(waterScale()*100)+'%',...['clearWater','reflections','shafts','combine','ripples','surfaceSmooth','waves'].filter(id=>$(id).checked)].join(' ')
for(const id of ['adaptive','clearWater','reflections','shafts','combine','ripples','surfaceSmooth','waves'])$(id).onchange=()=>{
 if(id==='adaptive')budget.reset()
 meter.reset();dirty=true
}
const meter=pacing($('profile'),$('test'),$('hud'),$('report'))
$('profile').onchange=()=>{meter.reset();dirty=true}
$('test').onclick=()=>{
 if(meter.testing){meter.reset();return}
 run(true)
 const name=$('scene').value==='creature'?$('species').value:$('scene').value
 meter.start([name,opticsLabel(),thread?'Worker':'Main',$('motionInfo').textContent,rendererName(),Math.round(1/e.f.dt)+' Hz',$('cell').value+' m',$('camera').value,canvas.clientWidth+'×'+canvas.clientHeight].join(' · '))
}
document.addEventListener('visibilitychange',()=>{
 if(document.hidden)suite.stop("Interrupted · tab hidden")
 interpolation?.reset();volume.hide();meter.reset();lastFrame=performance.now();owed=0;dirty=true
 if(document.hidden&&e?.rig?.free)e.rig.grip=null
})
document.addEventListener('input',()=>{if(meter.testing)meter.reset()})
let display=classic,renderInfo=null
let interpolation,lastDelivery=0
function smoothing(){
 return running&&$('smooth').checked&&!e.rig?.grip&&(!e.rig||e.rig.free)&&!e.rest.stats.all
}
let thread=null,workerCost=0,lastPaint=0,lastSimPaint=0,manualSteps=0,workerFailed=false
let tabletDam=false
let openedAt=0,e,running=false,cursor=null,last=null,owed=0,ms=0,fps=0,dirty=true,lastFrame=performance.now(),stats=0
let pulling=null,charging=false,previousScene=null
const cfg={},gates=comparison(canvas)
const isGate=()=>$('bench').value==='gates'
const gateOptions=()=>({offset:$('offset').checked,cross:$('cross').checked,side:$('sideGate').checked})
$('bench').onchange=()=>{
 document.querySelector('main').classList.toggle('gates',isGate())
 $('gateInfo').hidden=!isGate()
 reset()
}
$('cross').onchange=$('offset').onchange=()=>{run(false);gates.reset()}
$('sideGate').onchange=()=>dirty=true
for(const [id,title,min,max,step,value] of [
 ['bulk','Mean density · kg/m³',300,1250,10,720],['flex','Flexibility',0,1,.05,.54],['drive','Body wave',0,1,.05,.45],['threshold','Release · kPa',6,32,.5,16],['density','A · kg/m³',180,1300,10,460],['foamStrength','Foam intensity',0,2,.1,1.35],['waveStrength','Wave strength',0,1.5,.05,1],['clarity','Clarity',.4,2,.1,1],['yaw','Depth angle',-.8,.8,.05,.4],['pitch','Elevation',0,.85,.05,.45],['slice','Front cut',0,.85,.05,0],['radius','Brush radius · m',.24,1,.02,.46],['speed','Time scale',.1,1.5,.1,.7],['gravity','Gravity · m/s²',1,20,.1,9.8],
 ['drag','Wall drag proxy · s⁻¹',0,1.5,.05,0],['nu','Viscosity proxy · m²/s',0,.3,.01,0],['spring','Spring · m³/s',0,3,.1,0],['drain','Drain · m³/s',0,3,.1,0]]){
 const div=document.createElement('div')
 div.innerHTML='<label for="'+id+'">'+title+'<output></output></label><input id="'+id+'" type="range" min="'+min+'" max="'+max+'" step="'+step+'" value="'+value+'">'
 if(id==='radius')div.className='brushSize'
 $(['threshold','density','bulk','flex','drive'].includes(id)?'rigSliders':'controls').append(div)
 const set=()=>{cfg[id]=+$(id).value;div.querySelector('output').value=cfg[id];dirty=true}
 $(id).oninput=set;set()
}
const layers=['air','streaks','wetness','froth']
for(const id of layers)$(id).onchange=()=>dirty=true
function setRate(value){
 for(const id of ['spring','drain']){$(id).value=value;$(id).oninput()}
}
function run(on){interpolation?.reset();lastPaint=performance.now();lastSimPaint=e?.time||0;meter.reset();lastFrame=performance.now();running=on;$('play').textContent=on?'Ⅱ Pause':'▶ Run';owed=0;dirty=true}
function reset(){
 hideActor();lastDelivery=0;thread?.close();thread=null;workerCost=manualSteps=lastSimPaint=0;lastPaint=performance.now()
 pulling=null;charging=false;run(false);openedAt=0;cursor=last=null;ms=0
 volume.hide()
 if(isGate()){gates.reset();return}
 const scene=$('scene').value
 $('drag').value=scene==='vessels'?.45:scene==='dam'?.65:0;$('drag').oninput()
 e?.rig?.creator?.dispose()
 const animal=scene==='creature',family=$('species').value
 $('species').hidden=!animal
 const model=animal?{...Wormer.factory(family),family}:null
 e=experiment(scene,+$('cell').value,model)
 if(tabletDam&&scene==='dam')e.f.dt=1/96
 const code=$('solverCode')?.textContent
 const coupled=!e.rig||e.rig.free
 $('actorSwitch').hidden=$('combineSwitch').hidden=!animal
 $('smooth').disabled=!coupled
 $('thread').disabled=!coupled||!code
 // The worker needs only the physical radii and shell attachment.
 const anatomy=animal?{family,length:model.length,scale:model.scale,radii:e.rig.spine.map(p=>p.r),
  dna:{organStation:model.dna.organStation,shellGrowth:model.dna.shellGrowth}}:null
 $('sleep').disabled=!!e.rig
 if(coupled&&code&&$('thread').checked){
  try{
   thread=threadedView(code,scene,e,(cost,steps)=>{
    const now=performance.now()
    if(smoothing()&&steps&&lastDelivery)interpolation.begin(now,Math.min(70,now-lastDelivery))
    else interpolation.reset()
    lastDelivery=now
    dirty=true;workerCost+=cost
    if(steps)ms=cost/steps
    $('msg').textContent=e.status
   },()=>{
    suite.stop('Interrupted · worker reset');workerFailed=true;$('thread').checked=false;reset()
    $('msg').textContent='Worker unavailable. Scene reset on main thread.'
   },anatomy,()=>{if(smoothing())interpolation.capture()})
   e=thread.view
  }catch{workerFailed=true;$('thread').checked=false}
 }
 interpolation=motionView(e)
 if(animal){
  e.rig.creator=Wormer.mountWormer(family)
  e.rig.drawState={}
 }
 const falls=scene==='falls',rig=e.rig
 if(rig||previousScene==='snail'||previousScene==='bodies')setRate(0)
 previousScene=scene
 document.querySelector('main').classList.toggle('guided',!!rig)
 $('bodyPanel').hidden=!rig
 if(rig){
  $('rigName').textContent=rig.gate?'Pressure chamber':'Displacement tank'
  $('rigHint').textContent=rig.gate?'Build pressure starts the spring. At the threshold the latch releases and the spring stops. Reset to try again.':'Run to drop both drums. Drag either vertically and release. A has adjustable density. B is fixed at 1,420 kg/m³.'
  $('threshold').parentElement.hidden=!rig.gate
  $('density').parentElement.hidden=rig.gate||rig.free
  $('bulk').parentElement.hidden=!rig.free
  $('flex').parentElement.hidden=!rig.free||rig.beam
  $('drive').parentElement.hidden=!rig.animal
  $('overlayLabel').hidden=!rig.free
  if(rig.free){
   $('rigName').textContent=rig.animal?family:rig.beam?'Rigid beam':'Hinged chain'
   $('rigHint').textContent='Grab any part and throw it. Spin applies an impulse. The red end of the beam is heavier. '+(rig.animal?'The head reacts to immersion. Body wave controls joint motion.':'')
  }
  $('rigRead').textContent=''
 }

 $('play').classList?.toggle('primary',falls||scene==='bodies')
 $('drill').classList?.toggle('primary',!falls&&scene!=='bodies')
 $('drill').textContent=falls?'Feed on':scene==='tank'?'Raise floor':'Drill'
 $('open').disabled=scene==='tank';$('drill').disabled=false
 $('open').textContent={falls:'Feed off',cave:'Open tunnel',dam:'Breach dam',vessels:'Connect bases',tank:'Sealed'}[scene]
 $('hint').textContent={falls:'Run releases a finite reservoir. Feed on sets the spring and drain to 2 m³/s. Feed off closes both. Reset keeps the rate sliders.',cave:'Cut from the left pool to the empty shaft. Arrival is measured below 2 m inside the lower basin.',dam:'Break the wall near the floor. Arrival is measured at x = 6.5 m.',vessels:'Open a low passage and compare the two levels.',tank:'Watch for drift or add a spring and a drain.'}[scene]
 if(rig){
  $('drill').textContent=rig.gate?'Build pressure':'Push A down'
  $('open').textContent=rig.gate?'Latch off':'Release A'
 }
 if(rig?.free){
  $('play').classList.add('primary');$('drill').classList.remove('primary')
  $('drill').textContent='Spin';$('open').textContent='Dive'
 }
 $('msg').textContent=''
}
$('hulls').onchange=()=>dirty=true
$('species').onchange=$('reset').onclick=reset
$('scene').onchange=$('cell').onchange=()=>{tabletDam=false;reset()}
// Match the speed ceiling of the reference grid (0.45 cells per tick).
// The burst begins after shader warmup, so it is included in both measurements.
function damTrial(tablet){
 tabletDam=tablet
 $('scene').value='dam'
 $('cell').value=tablet?'.2':'.16'
 $('camera').value='volume'
 $('profile').value='mobile'
 reset()
 setRate(0)
 for(const [id,value] of [['speed',.7],['gravity',9.8],['nu',0]]){
  $(id).value=value;$(id).oninput()
 }
 run(true)
 meter.start(()=>[tablet?'Tablet':'Reference',opticsLabel(),thread?'Worker':'Main',rendererName(),e.f.nx+'×'+e.f.ny,
  Math.round(1/e.f.dt)+' Hz',canvas.clientWidth+'×'+canvas.clientHeight].join(' · '),
  ()=>{openedAt=e.time;e.breach();dirty=true})
}
$('thread').onchange=()=>{workerFailed=false;reset()}
$('actorGL').onchange=$('actorGPU').onchange=$('smooth').onchange=()=>{
 interpolation?.reset();dirty=true
}
$('sleep').onchange=()=>{dirty=true}
$('tablet').onclick=()=>damTrial(true)
$('reference').onclick=()=>damTrial(false)
$('play').onclick=()=>run(!running)
$('open').onclick=()=>{
 if(e.rig?.free){if(thread)thread.impulse('dive');else for(const p of e.rig.bodies)p.vy=-4;run(true);return}
 if(e.rig){
  if(e.rig.gate){e.rig.manual=true}else e.rig.bodies[0].target=null
  run(true);return
 }
 if($('scene').value==='falls'){setRate(0);dirty=true;return}if(!e.first)openedAt=e.time;e.breach();run(true)}
$('drill').onclick=()=>{
 if(e.rig?.free){if(thread)thread.impulse('kick');else e.rig.kick();run(true);return}
 if(e.rig){
  if(e.rig.gate){charging=true;$('spring').value=3;$('spring').oninput()}
  else e.rig.bodies[0].target=1.6
  run(true);return
 }
 if($('scene').value==='falls'){setRate(2);run(true);return}
 if(!e.first)openedAt=e.time
 if($('scene').value==='tank')e.plug(6,.6,cfg.radius)
 else e.drill(cfg.radius)
 run(true)
}
$('step').onclick=()=>{run(false);if(thread)manualSteps++;else tick()}
$('waterGL').onchange=$('gpu').onchange=$('temporal').onchange=()=>{volume.hide();dirty=true;meter.reset()}
$('quality').onchange=$('camera').onchange=$('wire').onchange=()=>dirty=true
function tick(){
 if(isGate()){gates.step(gateOptions());return}
 const start=performance.now()
 diffuse(e.domain,cfg.nu)
 const before=e.status
 e.spring.rate=cfg.spring;e.drain.rate=cfg.drain
 e.step(cfg)
 if(e.rig?.gate&&!e.rig.latched){
  if(charging){setRate(0);e.spring.rate=0;charging=false}
  $('drill').disabled=$('open').disabled=true
 }
 if(before!==e.status||e.job)$('msg').textContent=e.status
 ms=ms ? .9*ms+.1*(performance.now()-start):performance.now()-start
}
function stroke(event){
 if(isGate())return
 const xy=display.pick(event),r=cfg.radius
 if(e.rig?.free){if(e.rig.grip){e.rig.grip.x=xy[0];e.rig.grip.y=xy[1]}return}
 if(e.rig){if(pulling)pulling.target=xy[1];return}
 cursor={xy,r};dirty=true
 if(last){
  const n=Math.max(1,Math.ceil(Math.hypot(xy[0]-last[0],xy[1]-last[1])/(r*.4))),old=e.rejected
  for(let i=1;i<=n;i++)e.edit(...xy.map((v,k)=>last[k]+(v-last[k])*i/n),r,$('brush').value==='fill')
  $('msg').textContent=old===e.rejected?'':'Water occupies this area.'
  last=xy
 }
}
canvas.onpointerdown=ev=>{if(isGate()||suite.active)return;
 if($('tapWater').checked&&display===volume){
  $('ripples').checked=true
  const hit=volume.tap(e,ev,cfg)
  if(hit&&!running)run(true)
  $('msg').textContent=hit?'':'Tap closer to the surface.'
  dirty=true;return
 }
 canvas.setPointerCapture(ev.pointerId);last=display.pick(ev)
 if(e.rig){
  if(e.rig.free){
   const distance=p=>Math.hypot(last[0]-p.x,last[1]-p.y)
   const node=e.rig.bodies.reduce((a,b)=>distance(a)<distance(b)?a:b)
   if(distance(node)<node.r+.34){e.rig.grip={node,x:last[0],y:last[1]};run(true)}
  }else if(!e.rig.gate){
   pulling=e.rig.bodies.find(b=>Math.hypot(last[0]-b.x,last[1]-b.y)<b.r+.18)
   if(pulling){pulling.target=last[1];run(true)}
  }
  last=null;return
 }
 if($('brush').value==='plug'){e.plug(...last,cfg.radius);last=null;run(true);return}
 if(!e.first&&e.domain.terrainVersion===1)openedAt=e.time;stroke(ev)}
canvas.onpointermove=stroke
canvas.onpointerup=canvas.onpointercancel=canvas.onlostpointercapture=()=>{if(e?.rig?.free)e.rig.grip=null;if(pulling)pulling.target=null;pulling=null;last=cursor=null;dirty=true}
canvas.onpointerleave=()=>{cursor=null;dirty=true}
window.onresize=()=>{meter.reset();dirty=true}
function metrics(saddles){
 const f=e.f,left=f.particles.filter(p=>p.x*f.cell<6).length*f.unit
 let speed=0,pressure=0
 for(const p of f.particles)speed=Math.max(speed,Math.hypot(p.vx,p.vy)*f.cell)
 for(const p of f.pressure)pressure=Math.max(pressure,p*f.cell*f.cell)
 const m=readings(f),fmt=n=>n.toFixed(2)
 let bodyStats={}
 if(e.rig){
  const r=e.rig,[a,b]=r.bodies
  if(r.free){
   bodyStats={'Angle':fmt(r.angle*180/Math.PI)+'°','Spin':fmt(r.omega)+' rad/s','Wet hulls':fmt(100*r.wet)+'%','Nodes':r.bodies.length}
   $('rigRead').textContent=(r.animal?r.mood+' · ':'')+(r.grip?'Held':'Free')+' · '+Math.round(r.roll*180/Math.PI)+'° accumulated'
  }else if(r.gate){
   bodyStats={'Gate Δp':fmt(r.head)+' kPa','Latch':r.latched?'Sealed':'Open','Release':r.release?fmt(r.release)+' s':'—'}
   $('rigRead').textContent=r.latched?'Waiting · '+fmt(r.head)+' / '+cfg.threshold+' kPa':(r.manual?'Manual':'Automatic')+' release at '+fmt(r.releaseHead)+' kPa'
  }else{
   bodyStats={'A immersed':fmt(a.wet*100)+'%','B immersed':fmt(b.wet*100)+'%','Lift A':fmt(a.lift/1000)+' kN','Displaced':fmt(r.displaced)+' m³'}
   $('rigRead').textContent='Rise '+fmt((r.level-r.initial)*100)+' cm · predicted '+fmt(r.expected*100)+' cm in a closed tank'
  }
 }
 $('metrics').innerHTML=Object.entries({...bodyStats,'Time':fmt(e.time)+' s','Volume':fmt(f.volume)+' m³','Left / right · m³':fmt(left)+' / '+fmt(f.volume-left),'In / out · m³':fmt(f.input)+' / '+fmt(f.output),'Error · m³':f.error.toExponential(1),'Arrival':e.first?fmt(e.first-openedAt)+' s':'—','Peak speed':fmt(speed)+' m/s','Est. peak p':fmt(pressure)+' kPa','RMS · m/s':m.rms.toFixed(5),'Surface L/R · m':fmt(m.left)+' / '+fmt(m.right),'Sweeps':f.iterUsed||0,'Residual · s⁻¹':(f.residual||0).toFixed(4),'Density MAE':fmt(100*m.densityError)+'%',...(renderInfo?{'Visual m³':fmt(renderInfo.volume),'View ms':fmt(renderInfo.ms)}:{}),
 'Bubbles':e.fx.air.length,'Spray':e.fx.spray.length,'Bursts':e.fx.impacts,...($('scene').value==='cave'?{'Low basin m³':fmt(f.particles.filter(e.inBasin).length*f.unit)}:{}),'Particles':f.particles.length,'Saddles':saddles,'Step':fmt(ms)+' ms','FPS':running?Math.round(fps):'Paused'}).map(([k,v])=>'<div>'+k+'<strong>'+v+'</strong></div>').join('')
}
function frame(now){
 if(document.hidden){requestAnimationFrame(frame);return}
 const dt=Math.max(.001,(now-lastFrame)/1000);lastFrame=now;if(!thread)fps=.92*fps+.08/dt
 if(isGate()){
  if(running){
   owed=Math.min(owed+dt,6*gates.dt)
   while(owed>=gates.dt){tick();owed-=gates.dt}
  }
  if(running||dirty){
   const s=gates.paint(gateOptions())
   if(dirty||now-stats>160){
    $('metrics').innerHTML='<div>Time<strong>'+s.time.toFixed(2)+' s</strong></div><div>Max error · m³<strong>'+s.error.toExponential(1)+'</strong></div><div>3 solves<strong>'+s.cost.toFixed(2)+' ms</strong></div>'
    stats=now
   }
   dirty=false
  }
  requestAnimationFrame(frame);return
 }
 e.spring.rate=cfg.spring;e.drain.rate=cfg.drain
 cfg.sleep=$('sleep').checked&&!e.rig
 const started=performance.now(),before=e.time
 if(running){
  owed=Math.min(owed+dt*cfg.speed,6*e.f.dt)
  if(!thread)while(owed>=e.f.dt){
   const blend=owed<2*e.f.dt&&smoothing()
   if(blend)interpolation.capture()
   tick();owed-=e.f.dt
   if(blend)interpolation.begin(0,1)
  }
 }
 if(thread){
  const steps=running?Math.floor(owed/e.f.dt):manualSteps
  if(thread.submit(steps,cfg)){
   if(running)owed-=steps*e.f.dt
   else manualSteps=0
  }
 }
 if((running&&(!thread||interpolation.active))||dirty){
  const drawing=performance.now(),preset=meter.tier()
  const camera=$('camera').value,aim=e.job?{xy:[e.job.x,e.job.y],r:e.job.r}:cursor
  if(e.rig?.free)e.rig.overlay=$('hulls').checked
  if(e.rig?.animal)e.rig.useGPU=$('actorGPU').checked
  const shown=smoothing()?interpolation.sample(thread?performance.now():owed/e.f.dt):e
  display=camera==='volume'?volume:classic
  if(display!==volume&&renderInfo)volume.hide()
  renderInfo=display===volume?display.paint(shown,{ ...cfg,preset,
   surfaceSmooth:$('surfaceSmooth').checked,waveStrength:$('waves').checked?cfg.waveStrength:0,renderScale:waterScale(),ripples:$('ripples').checked,clearWater:$('clearWater').checked,shafts:$('shafts').checked,
   reflections:$('reflections').checked,combine:$('combine').checked,gpu:$('gpu').checked,temporal:$('temporal').checked,air:$('air').checked,wetness:$('wetness').checked,streaks:$('streaks').checked,foamStrength:$('froth').checked?cfg.foamStrength:0,quality:+$('quality').value},$('wire').checked,aim):null
  const count=renderInfo?renderInfo.saddles:display.paint(shown,camera,$('wire').checked,aim,preset)
  const actor=e.rig?.drawState
  const description=(actor?(actor.gpu?'Three.js GPU':'CPU mesh')+' · ':'')+($('smooth').checked&&!$('smooth').disabled?'Interpolation on':'Direct')
  if($('motionInfo').textContent!==description)$('motionInfo').textContent=description
  const pixels=renderInfo?.accelerated?' · '+Math.round(renderInfo.width*waterScale())+'×'+Math.round(renderInfo.height*waterScale())+(renderInfo.combined?' · combined':''):''
  const label=rendererName()+' · '+Math.round(1/e.f.dt)+' Hz'+pixels
  if($('backend').textContent!==label)$('backend').textContent=label
  const {resting,regions,sleeping}=e.rest.stats
  const mode=thread?'Worker':workerFailed?'Main fallback':'Main'
  const note=mode+(e.rig?' · coupled body':cfg.sleep?' · '+sleeping+'/'+regions+' pools asleep · '+resting+' particles':' · sleep off')
  if($('sleepInfo').textContent!==note)$('sleepInfo').textContent=note
  const span=Math.max(.001,(now-lastPaint)/1000)
  if(thread)fps=.92*fps+.08/span
  const sampledScale=waterScale()
  const submitCost=performance.now()-drawing
  const adapting=$('adaptive').checked&&renderInfo?.accelerated
  if(running&&adapting&&!meter.testing)budget.observe(thread?span:dt)
  if(running)meter.sample(thread?span:dt,thread?e.time-lastSimPaint:e.time-before,thread?workerCost:drawing-started,performance.now()-drawing,cfg.speed,display===volume&&!adapting)
  const sample=suite.active&&running?{
   ms:1000*(thread?span:dt),advance:thread?e.time-lastSimPaint:e.time-before,
   physics:thread?workerCost:drawing-started,submit:submitCost,target:cfg.speed,
   scale:renderInfo?.accelerated?sampledScale:1,hz:Math.round(1/e.f.dt),grid:e.f.nx+'×'+e.f.ny,
   error:e.f.error,arrival:e.first?e.first-openedAt:null,particles:e.f.particles.length,asleep:e.rest.stats.all,
   renderer:rendererName()+(actor?actor.gpu?' + GPU creature':' + CPU mesh':''),worker:!!thread}:null
  lastPaint=now;lastSimPaint=e.time;workerCost=0
  $('startup').hidden=true
  if(now-stats>350||!running){metrics(count);stats=now}
  dirty=false
  if(sample)suite.record(sample)
 }
 requestAnimationFrame(frame)
}
if(typeof Wormer==='undefined'){
 const entry=$('scene').querySelector('[value=creature]');entry.disabled=true;entry.textContent='Creature pool · build with Wormer';if($('scene').value==='creature')$('scene').value='dam'
}
const suite=mobileSuite($,scene=>{
 $('scene').value=scene
 if(scene==='creature')$('species').value='Caterpillar'
 tabletDam=scene==='dam'
 $('cell').value=tabletDam?'.2':'.16'
 $('camera').value='volume';$('profile').value='mobile'
 budget.reset();reset();setRate(0)
 for(const [id,value] of Object.entries({speed:.7,gravity:9.8,nu:0,bulk:720,flex:.54,drive:.45,yaw:.4,pitch:.45,slice:0,clarity:1,foamStrength:1.35})){
  $(id).value=value;$(id).oninput()
 }
 run(true)
},scene=>{
 openedAt=e.time
 if(scene==='dam')e.breach()
 if(scene==='cave')e.drill(.46)
 if(scene==='falls')setRate(2)
 if(scene==='creature'){if(thread)thread.impulse('kick');else e.rig.kick()}
 dirty=true
},()=>run(false),typeof Wormer!=='undefined')
const startSuite=passes=>{
 const flags=['thread','sleep','gpu','temporal','adaptive','combine','actorGPU','smooth','clearWater','shafts','reflections','ripples','surfaceSmooth','waves','wire','hulls',...layers]
 $('tapWater').checked=false
 suite.start(passes,{waveStrength:cfg.waveStrength,viewport:[canvas.clientWidth,canvas.clientHeight],dpr:devicePixelRatio,
  flags:Object.fromEntries(flags.map(id=>[id,$(id).checked]))})
}
$('quickRun').onclick=()=>startSuite(1)
$('longRun').onclick=()=>startSuite(5)
$('stopRun').onclick=()=>suite.stop()
$('exportRun').onclick=suite.download
document.addEventListener('input',()=>suite.stop('Interrupted · setting changed'),true)
document.addEventListener('click',ev=>{
 if(ev.target.closest?.('button')&&!['exportRun','stopRun'].includes(ev.target.id))suite.stop()
},true)
window.addEventListener('resize',()=>{
 if(suite.active&&canvas.clientWidth!==suite.report.settings.viewport[0])suite.stop('Interrupted · width changed')
})
reset();requestAnimationFrame(frame)
