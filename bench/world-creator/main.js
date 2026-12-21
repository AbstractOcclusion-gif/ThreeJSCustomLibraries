import {createFlowCourse} from './flow-course.js'
import {installFlowControls} from './flow-controls.js'
import {waterPerformance} from './water-performance.js';
import {createWorldDocument,createWorldRuntime,readWorldDocument,writeWorldDocument,resolveWorldAppearance,MODEL_LIMITS,validateEmbeddedModels,WORLD_SURFACES,resolveWorldEnvironment} from '../../src/worldkit/index.js';
import {createFixedStep} from '../../src/core/fixed-step.js';
import {startFrameLoop,onLeave} from '../kit/page-lifecycle.js';
import {createWorldView} from './view.js';
import {createEditor} from './editor.js';
import {encodeModel} from './imported-library.js';
import {mountWorldInteraction} from './interaction.js';
import {bindRippleGesture} from '../ripple-gesture.js';
import {createSoftGroundCourse} from './soft-ground-course.js';
import {createFrozenPondCourse} from './frozen-pond-course.js';
import {createFluidCaveCourse,FLUID_CAVE_STAMPS} from './fluid-cave-course.js';
import {WATER_EXPERIMENTS} from './water-experiments.js';
import './style.css';
const $=id=>document.getElementById(id),copy=d=>JSON.parse(JSON.stringify(d));
const view=createWorldView($('canvas'),$('appearance')),fixed=createFixedStep(),history=[],future=[];
const MM_PER_HOUR=3.6e6;   // mm/h in one m/s
const rainRate=()=>Math.max(0,Number($('rain').value)||0)/MM_PER_HOUR;
const HISTORY_LIMIT=40;let doc=createWorldDocument(),runtime=null,waterSolver='legacy',playing=false,traversing=false,readAt=0,loading=false,interaction=null,rippleGesture=null;
const fluidPerf=waterPerformance(view,report,()=>attempt(()=>{
 const resume=playing;rebuild(doc.waterBackend==='experimental-fluid'?{...doc,fluidRest:fluidPerf.rest}:doc);updateButtons();setPlaying(resume)
}));
function report(message=''){$('error').textContent=message;$('error').hidden=!message;}
function setTraversing(value){if(value===traversing)return;if(value){view.startTraversal();traversing=true;$('workspace').classList.add('hide-inspector');setPlaying(true);}else{view.stopTraversal();traversing=false;$('workspace').classList.remove('hide-inspector');setPlaying(false);}$('traverse').textContent=traversing?'Exit explore':'Explore';$('traverse').classList.toggle('active',traversing);$('hint').textContent=traversing?'Arrows / stick: move and swim · Space / Jump · E / Dig: carve · R: respawn':'Tap the cross-section to edit · pan and zoom with the controls.';}
function setPlaying(value){rippleGesture?.cancel();interaction?.cancel();playing=value;$('play').textContent=playing?'Pause':'Simulate';$('play').classList.toggle('active',playing);fixed.reset();}
function rebuild(next){
  rippleGesture?.cancel();
  interaction?.cancel();
  const candidate=createWorldRuntime(next,{
    storePassages:waterSolver!=='legacy',
    derivePools:waterSolver==='pools',
  });
  if(candidate.weather)candidate.weather.rain=rainRate();
  view.replace(candidate,next);
  setTraversing(false);
  runtime=candidate;
  doc=next;
  setPlaying(false);
  report();
  fluidPerf.attach(runtime,doc);
}
function syncLook(){const a=resolveWorldAppearance(doc.appearance);for(const key of ['theme','density','depth'])$(key).value=a[key];for(const key of ['foreground','textures'])$(key).checked=a[key];}
function syncEnvironment(){const a=resolveWorldEnvironment(doc.environment);$('physical-surface').value=a.surface;$('wind-speed').value=a.windSpeed;$('wind-heading').value=a.windHeading;}
for(const [id,s] of Object.entries(WORLD_SURFACES))$('physical-surface').add(new Option(s.label,id));
function updateButtons(){
  syncLook();
  syncEnvironment();
  $('undo').disabled=!history.length;
  $('redo').disabled=!future.length;
  const exp=!!runtime.experimentalFluid;
  $('fluid-tools').hidden=!exp;
  for(const id of ['water-solver','rain','traverse','water-quality','ripple-mode'])$(id).disabled=exp;
  $('water-experiment').value=Object.hasOwn(WATER_EXPERIMENTS,doc.id)?doc.id:'';
  syncFluidButtons();
}
function syncFluidButtons(){for(const [id,b] of [['fluid-source','spring'],['fluid-drain','drain']]){const v=runtime?.experimentalFluid?.domain.boundaries.get(b);$(id).disabled=!v;$(id).textContent=(b==='spring'?'Spring':'Drain')+' '+(v?.enabled?'on':'off');}const course=doc.id==='fluid-cave-course'&&!!runtime?.experimentalFluid;$('fluid-open').disabled=!course;$('fluid-skylight').disabled=!course;}
function commit(next){const previous=doc;rebuild(next);history.push(previous);if(history.length>HISTORY_LIMIT)history.shift();future.length=0;editor.refresh();updateButtons();}
const editor=createEditor({getDoc:()=>doc,commit,registry:view.library,report,onSelection:view.selectAsset});
function attempt(fn){try{fn();}catch(e){report(e.message);console.error(e);}}
rebuild(doc);editor.refresh();updateButtons();
$('play').onclick=()=>setPlaying(!playing);
$('traverse').onclick=()=>attempt(()=>setTraversing(!traversing));
$('reset').onclick=()=>attempt(()=>{rebuild(doc);updateButtons();});
for(const [id,{label}] of Object.entries(WATER_EXPERIMENTS))$('water-experiment').add(new Option(label,id));
$('water-experiment').onchange=()=>attempt(()=>{const experiment=WATER_EXPERIMENTS[$('water-experiment').value];if(!experiment)return;commit(experiment.create());$('hint').textContent=experiment.hint;});
$('ice-course').onclick=()=>attempt(()=>{commit(createFrozenPondCourse());$('hint').textContent='Frozen pond · Explore, jump onto ice, or choose Break ice and Simulate.';});
$('fluid-course').textContent='WaterKit V6.9P3b · Fluid cave';
$('fluid-course').onclick=()=>attempt(()=>{commit({...createFluidCaveCourse(),fluidRest:fluidPerf.rest});$('tool').value='dig';$('tool').dispatchEvent(new Event('change'));setPlaying(true);$('hint').textContent='V6.9P3b · Steer to swim. Hold DIG to burrow. Up jumps on land. R respawns.';});
const flowPanel=installFlowControls((mode,rate,drainRate)=>attempt(()=>{
 commit({...createFlowCourse(mode,rate,drainRate),fluidRest:fluidPerf.rest})
 $('tool').value=mode==='plug'?'dig':'ripple';$('tool').dispatchEvent(new Event('change'));setPlaying(true)
 $('hint').textContent='Reload a preset to apply rates. Linked, Backflow and Plug start closed. Dig through the centre of Plug to release water.'
}))
function fluidStroke(points,kind='dig',radius=doc.settings.digRadius){if(!runtime?.experimentalFluid)return;let changed=false;for(const [x,y] of points){const [l,r]=doc.bounds.x,[b,t]=doc.bounds.y;if(x<l||x>r||y<b||y>t)continue;changed=runtime[kind](x,y,radius)||changed;}if(changed){if(!fluidPerf.asyncEdits)view.reshape();}else if(kind==='fill')report('No fill applied (occupied by water or already solid).');}
for(const [id,key] of [['fluid-open','tunnel'],['fluid-skylight','skylight']])$(id).onclick=()=>attempt(()=>{if(!runtime?.experimentalFluid||doc.id!=='fluid-cave-course')return;fluidStroke(FLUID_CAVE_STAMPS[key].map(p=>p.slice(0,2)),'dig',FLUID_CAVE_STAMPS[key][0][2]);setPlaying(true);});
for(const [id,key] of [['fluid-source','spring'],['fluid-drain','drain']])$(id).onclick=()=>attempt(()=>{const b=runtime?.experimentalFluid?.domain.boundaries.get(key);if(!b)return;runtime.setBoundaryOpen(key,!b.enabled);syncFluidButtons();setPlaying(true);});
$('soft-ground-course').onclick=()=>attempt(()=>{commit(createSoftGroundCourse());$('hint').textContent='Soft-ground course · Explore to leave ruts in mud, snow and sand · Reset clears the simulation.';});
$('apply-look').onclick=()=>attempt(()=>commit({...doc,appearance:{theme:$('theme').value,density:Number($('density').value),depth:Number($('depth').value),foreground:$('foreground').checked,textures:$('textures').checked}}));
$('apply-environment').onclick=()=>attempt(()=>commit({...doc,environment:{surface:$('physical-surface').value,windSpeed:Number($('wind-speed').value),windHeading:Number($('wind-heading').value)}}));
$('undo').onclick=()=>attempt(()=>{if(!history.length)return;const next=history.at(-1),previous=doc;rebuild(next);history.pop();future.push(previous);editor.refresh();updateButtons();});
$('redo').onclick=()=>attempt(()=>{if(!future.length)return;const next=future.at(-1),previous=doc;rebuild(next);future.pop();history.push(previous);editor.refresh();updateButtons();});
$('toggle').onclick=()=>$('workspace').classList.toggle('hide-inspector');
$('ripple-mode').onchange=()=>attempt(()=>{const previous=view.rippleMode;view.setRippleMode($('ripple-mode').value);try{rebuild(doc);}catch(e){view.setRippleMode(previous);$('ripple-mode').value=previous;throw e;}});
// Session policies of the running simulation, never written to the document.
$('rain').oninput=()=>attempt(()=>{if(runtime.weather)runtime.weather.rain=rainRate();});
$('water-solver').onchange=()=>attempt(()=>{const previous=waterSolver;waterSolver=$('water-solver').value;try{rebuild(doc);}catch(e){waterSolver=previous;$('water-solver').value=previous;throw e;}});
$('water-quality').onchange=()=>attempt(()=>{const previous=view.waterQuality;view.setWaterQuality($('water-quality').value);try{rebuild(doc);}catch(e){view.setWaterQuality(previous);$('water-quality').value=previous;throw e;}});
$('save').onclick=()=>attempt(()=>{const url=URL.createObjectURL(new Blob([writeWorldDocument(doc)],{type:'application/json'})),a=document.createElement('a');a.href=url;a.download=doc.id+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);});
$('load').onclick=()=>$('file').click();
async function importTask(fn){if(loading)return;loading=true;const panel=$('inspector');panel.inert=true;try{await fn();}catch(e){report(e.message);console.error(e);}finally{loading=false;panel.inert=false;}}
$('file').onchange=()=>importTask(async()=>{try{const file=$('file').files[0];if(!file)return;if(file.size>MODEL_LIMITS.bytes*2)throw Error('World file is too large');const next=readWorldDocument(await file.text());await view.prepareModels(next.models);commit(next);}finally{$('file').value='';}});
$('add-model').onclick=()=>$('model-file').click();
$('model-file').onchange=()=>importTask(async()=>{try{const file=$('model-file').files[0];if(!file)return;if(file.size>MODEL_LIMITS.bytes)throw Error('GLB is too large');const id='imported.'+Array.from(crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,'0')).join(''),model=encodeModel(await file.arrayBuffer(),file.name,id),next={...doc,models:[...(doc.models??[]),model]};validateEmbeddedModels(next.models);await view.prepareModels(next.models);commit(next);editor.selectAsset(id);}finally{$('model-file').value='';}});
const camera={pan:()=>Number($('pan').value),zoom:()=>Number($('zoom').value),set(p,z){$('pan').value=p;$('zoom').value=z;view.setCamera(this.pan(),this.zoom());}};
$('pan').oninput=$('zoom').oninput=()=>camera.set(camera.pan(),camera.zoom());
$('zoom-in').onclick=()=>camera.set(camera.pan(),Math.min(4,camera.zoom()+.25));
$('zoom-out').onclick=()=>camera.set(camera.pan(),Math.max(1,camera.zoom()-.25));
$('camera-home').onclick=()=>camera.set(.5,1);
const toolHints={select:'Tap an object to select · drag to move at its existing depth.',navigate:'Drag to pan · use zoom buttons, slider or mouse wheel.',terrain:'Tap to add or change a terrain control point.',dig:'Drag to carve soil · one undo per stroke.',fill:'Drag to add soil · one undo per stroke.',rock:'Tap to place the chosen library asset.',surface:'Tap to paint a physical surface interval.', 'break-ice':'Simulate, then tap a frozen pond to open a breach.',ripple:'Touch, drag or hold on water to create ripples. Does not edit the world.'};
$('tool').addEventListener('change',()=>{rippleGesture?.cancel();interaction?.cancel();if(!playing&&!traversing)$('hint').textContent=toolHints[editor.tool()]??'Tap the cross-section to edit.';});
interaction=mountWorldInteraction({canvas:view.renderer.domElement,view,editor,getDoc:()=>doc,mode:()=>traversing?'explore':playing?'simulate':'edit',loading:()=>loading,camera,report,
 liveBrush:()=>!!runtime?.experimentalFluid&&playing&&['dig','fill'].includes(editor.tool()),
 simulateStroke(points){fluidStroke(points,editor.tool(),editor.digRadius());},
 simulate(x,y,mode){
   if(mode==='explore'){view.splash(x);return;}
   const tool=editor.tool();
   if(tool==='break-ice'){view.breakIce(x);return;}
   if(tool==='dig'||tool==='fill'){
     if(runtime.experimentalFluid)fluidStroke([[x,y]],tool,editor.digRadius());
     else if(runtime[tool](x,y,editor.digRadius()))view.reshape();
     return;
   }
   view.splash(x,0,1,y);
 }
});
// Existing distance/hold gesture owns the pointer in capture phase, before editor tools.
const rippleControls={enabled:true};
rippleGesture=bindRippleGesture(view.renderer.domElement,rippleControls,event=>!loading&&!traversing&&editor.tool()==='ripple'?view.pickWater(event):null,(p,strength)=>view.splash(p.x,p.z,strength,p.y));
startFrameLoop(view.renderer,(dt,now)=>{
  rippleGesture.update(dt);
  if(traversing)view.updateInput();
  if(playing)fixed.advance(dt,step=>{runtime.step(step);if(traversing)view.stepTraversal(step);});
  if(traversing)view.flushTerrainContacts();
  fluidPerf.frame();view.render(dt);
  if(now-readAt>200){
    readAt=now;
    flowPanel(runtime,doc);
    const l=runtime.water.ledger;
    $('status').textContent=[
      traversing?(playing?'EXPLORING':'PAUSED'):playing?'SIMULATING':'EDIT',
      'Stored '+l.stored.toFixed(3)+' m³',
      runtime.experimentalFluid?'V6.9P3b · '+runtime.experimentalFluid.fluid.particles.length+' particles':'Cavities '+l.cavities.toFixed(3)+' m³',
      'In '+l.input.toFixed(3),'Out '+l.output.toFixed(3),'Error '+(l.balance*1e6).toFixed(3)+' mL',
      traversing&&view.surfaceReading(),
      'Ripples '+view.activeRipples,'Tracks '+runtime.getSurfaceContactStats().stamps,view.iceReading()
    ].filter(Boolean).join(' · ');
  }
});
document.body.dataset.ready='true';
onLeave(()=>{fluidPerf.close();rippleGesture.dispose();interaction.dispose();view.renderer.setAnimationLoop(null);view.dispose();});
