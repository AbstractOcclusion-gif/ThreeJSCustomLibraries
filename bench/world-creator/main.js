import {createWorldDocument,createWorldRuntime,readWorldDocument,writeWorldDocument,resolveWorldAppearance,MODEL_LIMITS,validateEmbeddedModels} from '../../src/worldkit/index.js';
import {createFixedStep} from '../../src/core/fixed-step.js';
import {startFrameLoop,onLeave} from '../kit/page-lifecycle.js';
import {createWorldView} from './view.js';
import {createEditor} from './editor.js';
import {encodeModel} from './imported-library.js';
import './style.css';
const $=id=>document.getElementById(id),copy=d=>JSON.parse(JSON.stringify(d));
const view=createWorldView($('canvas'),$('appearance')),fixed=createFixedStep(),history=[],future=[];
const HISTORY_LIMIT=40;let doc=createWorldDocument(),runtime=null,playing=false,traversing=false,readAt=0,loading=false;
function report(message=''){$('error').textContent=message;$('error').hidden=!message;}
function setTraversing(value){if(value===traversing)return;if(value){view.startTraversal();traversing=true;$('workspace').classList.add('hide-inspector');setPlaying(true);}else{view.stopTraversal();traversing=false;$('workspace').classList.remove('hide-inspector');setPlaying(false);}$('traverse').textContent=traversing?'Exit explore':'Explore';$('traverse').classList.toggle('active',traversing);$('hint').textContent=traversing?'Arrows / stick: move and swim · Space / Jump · E / Dig: carve · R: respawn':'Tap the cross-section to edit · pan and zoom with the controls.';}
function setPlaying(value){playing=value;$('play').textContent=playing?'Pause':'Simulate';$('play').classList.toggle('active',playing);fixed.reset();}
function rebuild(next){const candidate=createWorldRuntime(next);view.replace(candidate,next);setTraversing(false);runtime=candidate;doc=next;setPlaying(false);report();}
function syncLook(){const a=resolveWorldAppearance(doc.appearance);for(const key of ['theme','density','depth'])$(key).value=a[key];for(const key of ['foreground','textures'])$(key).checked=a[key];}
function updateButtons(){syncLook();$('undo').disabled=!history.length;$('redo').disabled=!future.length;}
function commit(next){const previous=doc;rebuild(next);history.push(previous);if(history.length>HISTORY_LIMIT)history.shift();future.length=0;editor.refresh();updateButtons();}
const editor=createEditor({getDoc:()=>doc,commit,registry:view.library,report});
function attempt(fn){try{fn();}catch(e){report(e.message);console.error(e);}}
rebuild(doc);editor.refresh();updateButtons();
$('play').onclick=()=>setPlaying(!playing);
$('traverse').onclick=()=>attempt(()=>setTraversing(!traversing));
$('reset').onclick=()=>attempt(()=>rebuild(doc));
$('apply-look').onclick=()=>attempt(()=>commit({...doc,appearance:{theme:$('theme').value,density:Number($('density').value),depth:Number($('depth').value),foreground:$('foreground').checked,textures:$('textures').checked}}));
$('undo').onclick=()=>attempt(()=>{if(!history.length)return;const next=history.at(-1),previous=doc;rebuild(next);history.pop();future.push(previous);editor.refresh();updateButtons();});
$('redo').onclick=()=>attempt(()=>{if(!future.length)return;const next=future.at(-1),previous=doc;rebuild(next);future.pop();history.push(previous);editor.refresh();updateButtons();});
$('toggle').onclick=()=>$('workspace').classList.toggle('hide-inspector');
$('save').onclick=()=>attempt(()=>{const url=URL.createObjectURL(new Blob([writeWorldDocument(doc)],{type:'application/json'})),a=document.createElement('a');a.href=url;a.download=doc.id+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);});
$('load').onclick=()=>$('file').click();
async function importTask(fn){if(loading)return;loading=true;const panel=$('inspector');panel.inert=true;try{await fn();}catch(e){report(e.message);}finally{loading=false;panel.inert=false;}}
$('file').onchange=()=>importTask(async()=>{try{const file=$('file').files[0];if(!file)return;if(file.size>MODEL_LIMITS.bytes*2)throw Error('World file is too large');const next=readWorldDocument(await file.text());await view.prepareModels(next.models);commit(next);}finally{$('file').value='';}});
$('add-model').onclick=()=>$('model-file').click();
$('model-file').onchange=()=>importTask(async()=>{try{const file=$('model-file').files[0];if(!file)return;if(file.size>MODEL_LIMITS.bytes)throw Error('GLB is too large');const id='imported.'+Array.from(crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,'0')).join(''),model=encodeModel(await file.arrayBuffer(),file.name,id),next={...doc,models:[...(doc.models??[]),model]};validateEmbeddedModels(next.models);await view.prepareModels(next.models);commit(next);editor.selectAsset(id);}finally{$('model-file').value='';}});
function frame(){view.setCamera(Number($('pan').value),Number($('zoom').value));}
$('pan').oninput=$('zoom').oninput=frame;
let pointer=null,stroke=null;
const canvas=view.renderer.domElement;
canvas.addEventListener('pointerdown',event=>{if(loading||pointer||!event.isPrimary)return;pointer=[event.clientX,event.clientY];if(!playing&&!traversing&&['dig','fill'].includes(editor.tool())){const p=view.pick(event);if(p){stroke=[p];canvas.setPointerCapture(event.pointerId);}}});
canvas.addEventListener('pointermove',event=>{if(!stroke||!event.isPrimary)return;const p=view.pick(event);if(!p)return;const last=stroke.at(-1),distance=Math.hypot(p[0]-last[0],p[1]-last[1]),spacing=Math.max(doc.settings.cell,editor.digRadius()*.45);if(distance>=spacing){const count=Math.min(100,Math.floor(distance/spacing));for(let i=1;i<=count&&stroke.length<500;i++)stroke.push([last[0]+(p[0]-last[0])*i/count,last[1]+(p[1]-last[1])*i/count]);}});
canvas.addEventListener('pointercancel',()=>{pointer=null;stroke=null;});
view.renderer.domElement.addEventListener('pointerup',event=>attempt(()=>{
  if(loading){pointer=null;stroke=null;return;}
  if(stroke){const points=stroke;stroke=null;pointer=null;editor.stroke(points);return;}
  if(!pointer||Math.hypot(event.clientX-pointer[0],event.clientY-pointer[1])>12){pointer=null;return;}pointer=null;
  const p=view.pick(event);if(!p)return;const [x,y]=p;
  if(x<doc.bounds.x[0]||x>doc.bounds.x[1]||y<doc.bounds.y[0]||y>doc.bounds.y[1])return;
  if(traversing){view.splash(x);return;}
  if(playing){if(editor.tool()==='dig'){if(runtime.dig(x,y,editor.digRadius()))view.reshape();}else view.splash(x);return;}
  editor.place(x,y);
}));
startFrameLoop(view.renderer,(dt,now)=>{
  if(traversing)view.updateInput();
  if(playing)fixed.advance(dt,step=>{runtime.step(step);if(traversing)view.stepTraversal(step);});
  view.render(dt);
  if(now-readAt>200){readAt=now;const l=runtime.water.ledger;$('status').textContent=(traversing?(playing?'EXPLORING':'PAUSED'):playing?'SIMULATING':'EDIT')+' · Stored '+l.stored.toFixed(3)+' m³ · Cavities '+l.cavities.toFixed(3)+' m³ · In '+l.input.toFixed(3)+' · Out '+l.output.toFixed(3)+' · Error '+(l.balance*1e6).toFixed(3)+' mL';}
});
document.body.dataset.ready='true';
onLeave(()=>{view.renderer.setAnimationLoop(null);view.dispose();});
