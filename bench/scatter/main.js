import '../botany/studio.css';
import '../hedgerow/page.css';
import './panel.css';
import {downloadJson,readJsonFile} from '../../src/core/presets.js';
import {onLeave} from '../kit/page-lifecycle.js';
import {families,defaultLook,encode,decode} from './library.js';
import {findTypes} from './catalogue.js';
import {cove} from './cove.js';
import {fromSource} from './baker/index.js';
import {MAX_BYTES,readAsset,writeAsset} from './baker/file.js';
import {createPanel} from './panel.js';
import {createComparison} from './compare.js';
import {studioStage} from './stage.js';

const panel=createPanel(),stage=studioStage(panel.stage,invalidate);
const comparison=createComparison(stage,panel,invalidate);
const recipes=Object.fromEntries(Object.entries(families).map(([id,f])=>[id,structuredClone(f.defaults)]));
const query=new URLSearchParams(location.search).get('family');
let family=Object.hasOwn(families,query)?query:document.body.dataset.family;
const treePreset=new URLSearchParams(location.search).get('preset')??document.body.dataset.preset;
if(family==='trees'&&Object.hasOwn(families.trees.items,treePreset))recipes.trees.kind=treePreset;
if(family==='trees'){
  const view=new URLSearchParams(location.search).get('view')??document.body.dataset.view;
  if(view&&families.trees.validate({...recipes.trees,view}))recipes.trees.view=view;
}
if(document.body.dataset.preset===cove.kind||new URLSearchParams(location.search).get('preset')===cove.kind){
  family='diorama';recipes.diorama={...cove};
}
let look={...defaultLook},object,spin=false,dirty=true,pending=0,previous=0,epoch=0,frames=0,closed=false;
const recipe=()=>recipes[family],owner=()=>families[family];
function invalidate(){
  dirty=true;
  if(!closed&&!pending)pending=requestAnimationFrame(paint);
}
function paint(now){
  const dt=previous?Math.min(.05,(now-previous)/1000):0;
  previous=now;
  comparison.begin(now);
  let counters;
  if(spin&&!comparison.active)stage.orbit.update(dt);
  if(object.active&&object.animate(dt))dirty=true;
  if(dirty){
    dirty=false;
    counters=object.update({override:comparison.mode,camera:stage.camera,renderer:stage.renderer,distance:stage.orbit.getDistance(),height:panel.stage.clientHeight,pbr:look.pbr});
    if(counters.shadow)stage.renderer.shadowMap.needsUpdate=true;
    panel.stats(counters,recipe());
  }
  stage.render(object,look.wire);
  comparison.end(counters);
  pending=0;
  if(spin||object.active||comparison.active||dirty){
    if(!epoch)epoch=now;
    else frames++;
    if(now-epoch>=1000){panel.fps(Math.round(frames*1000/(now-epoch))+' FPS');epoch=now;frames=0}
    pending=requestAnimationFrame(paint);
  }else{
    previous=frames=epoch=0;panel.fps('');
  }
}
function refresh(){
  panel.show(family,recipe(),object,look,spin);
  invalidate();
}
function rebuild(loaded){
  comparison.cancel();
  const next=owner().create(recipe(),refresh,stage.renderer,loaded);
  if(object){object.root.removeFromParent();object.dispose()}
  object=next;
  stage.scene.add(object.root);
  refresh();stage.resize();stage.illuminate(object,look);stage.frame(object);
}
function change(key,value){
  const s=recipe(),old=s[key];
  if(key==='source')panel.setFilter('all');
  s[key]=value;
  const result=owner().change(s,key,old);
  if(result==='frame'){refresh();stage.frame(object);stage.illuminate(object,look)}
  else if(result==='update')refresh();
  else rebuild();
}
let exporting=false;
async function exportAsset(s,glb=false){
  if(exporting||!(glb?object.exportGLB:object.asset))return;
  exporting=true;
  const source=object,variant=s.clip?'-clipped':s.clock?'-seed-head':'';
  const name='Scatter-'+s.kind+variant+'-'+s.seed+(glb?'.glb':'-'+s.quality+'.3kit');
  panel.report(glb?'Packing tree…':'Reading baked maps…');
  try{
    const blob=glb?new Blob([await source.exportGLB()],{type:'model/gltf-binary'}):await writeAsset(stage.renderer,source.asset,encode(family,s,look));
    const url=URL.createObjectURL(blob),a=document.createElement('a');
    a.href=url;a.download=name;a.click();
    setTimeout(()=>URL.revokeObjectURL(url),1000);
    if(object===source)panel.report('Exported · '+(blob.size/1048576).toFixed(2)+' MiB');
  }catch{panel.report('Could not export asset')}
  finally{exporting=false}
}
function action(key){
  const s=recipe();
  if(key==='bake'){
    panel.setFilter('all');recipes.baker=fromSource(family,s);family='baker';rebuild();return;
  }
  if(key==='exportAsset'||key==='glb'){exportAsset(s,key==='glb');return}
  if(key==='compare'){
    if(look.wire||!look.pbr){panel.report('Enable Relief and turn off Wireframe first');return}
    comparison.start(s,look);return;
  }
  if(key==='load'){panel.file.click();return}
  if(key==='save'){
    if(object.canSave!==false)downloadJson('Scatter-'+s.kind+'-'+s.seed+'.json',encode(family,s,look));
    return;
  }
  if(key==='seed'){change('seed',s.seed+1);return}
  if(key==='frame')stage.frame(object);
  else if(key==='spin'){spin=!spin;stage.orbit.autoRotate=spin}
  else if(key==='pbr'||key==='wire'){
    look[key]=!look[key];stage.illuminate(object,look);
  }else if(object.action?.(key)==='rebuild'){rebuild();return}
  refresh();
}
document.addEventListener('click',event=>{
  const button=event.target.closest('button');
  if(!button||button.disabled||button.closest('#comparison'))return;
  comparison.cancel();
  const [key,value]=Object.entries(button.dataset)[0];
  panel.report('');
  if(key==='filter'){
    panel.setFilter(value);
    const items=findTypes({source:recipe().source,collection:value==='all'?undefined:value});
    if(items.length&&!items.some(item=>item.kind===recipe().kind))change('kind',items[0].kind);
    else refresh();
  }
  else if(key==='action')action(value);
  else if(key==='family'){
    if(family!==value){family=value;rebuild()}
  }else if(key==='light'){look.light=value;stage.illuminate(object,look);refresh()}
  else{
    const type=typeof recipe()[key];
    change(key,type==='boolean'?value==='true':type==='number'?Number(value):value);
  }
});
document.addEventListener('input',e=>{
  const key=e.target.dataset.range;
  if(!key)return;
  comparison.cancel();
  const value=Number(e.target.value);
  document.getElementById(key).textContent=e.target.value;
  if(key==='count')return;
  recipe()[key]=value;owner().change(recipe(),key);invalidate();
  if(key==='manual')document.querySelector('[data-action=auto]').setAttribute('aria-pressed','false');
});
document.addEventListener('change',e=>{
  if(e.target.dataset.range==='count')change('count',Number(e.target.value));
});
panel.file.onchange=async e=>{
  const file=e.target.files[0];e.target.value='';
  if(!file)return;
  let loaded;
  try{
    const binary=!file.name.toLowerCase().endsWith('.json');
    if(file.size>(binary?MAX_BYTES:192*1024))throw Error('Oversized file');
    const data=binary?readAsset(await file.arrayBuffer()):null;
    loaded=data?.asset;
    const next=decode(data?data.preset:await readJsonFile(file));
    panel.setFilter('all');family=next.family;recipes[family]=next.recipe;look=next.look;
    rebuild(loaded);panel.report(loaded?'Loaded asset · no bake':'Recipe loaded');
  }catch{loaded?.dispose();panel.report('Choose a valid .3kit asset or JSON recipe')}
};
const resize=new ResizeObserver(()=>{comparison.cancel();stage.resize();stage.frame(object);invalidate()});
rebuild();resize.observe(panel.stage);
document.addEventListener('visibilitychange',()=>{if(document.hidden)comparison.cancel();previous=frames=epoch=0});
onLeave(()=>{
  closed=true;comparison.dispose();resize.disconnect();cancelAnimationFrame(pending);
  object.root.removeFromParent();object.dispose();stage.dispose();
});
