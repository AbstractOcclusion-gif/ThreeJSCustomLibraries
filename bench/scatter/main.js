import '../botany/studio.css';
import '../hedgerow/page.css';
import './panel.css';
import {downloadJson,readJsonFile} from '../../src/core/presets.js';
import {onLeave} from '../kit/page-lifecycle.js';
import {families,defaultLook,encode,decode} from './library.js';
import {cardRecipe} from './shelf.js';
import {createGallery} from './gallery.js';
import {cove} from './cove.js';
import {fromSource} from './baker/index.js';
import {MAX_BYTES,readAsset,writeAsset} from './baker/file.js';
import {createPanel} from './panel.js';
import {createComparison} from './compare.js';
import {studioStage} from './stage.js';

const panel=createPanel(),edits=new Map();
const gallery=createGallery(card=>{
  openEditor(card.family,edits.get(card.id)??cardRecipe(card));
},()=>panel.file.click());
let stage,comparison,family,current;
let look={...defaultLook},object,spin=false,dirty=true,pending=0,previous=0,epoch=0,frames=0,closed=false;
const owner=()=>families[family];
function invalidate(){
  dirty=true;
  if(object&&!closed&&!pending)pending=requestAnimationFrame(paint);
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
    if(counters.track)stage.frame(object,true);
    if(counters.shadow)stage.renderer.shadowMap.needsUpdate=true;
    panel.stats(counters,current);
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
  if(!object)return;
  panel.show(family,current,object,look,spin);
  invalidate();
}
function release(){
  if(!object)return;
  object.root.removeFromParent();
  object.dispose();
  object=null;current=null;
}
function browse(){
  comparison?.cancel();
  release();
  if(stage){
    stage.renderer.renderLists.dispose();
    spin=stage.orbit.autoRotate=false;
  }
  cancelAnimationFrame(pending);
  previous=frames=epoch=pending=0;
  panel.fps('');
  gallery.show();
}
function openEditor(id,settings,nextLook=look,loaded){
  if(!stage){
    stage=studioStage(panel.stage,invalidate);
    comparison=createComparison(stage,panel,invalidate);
    resize.observe(panel.stage);
  }
  comparison.cancel();
  const next=families[id].create(settings,refresh,stage.renderer,loaded);
  if(current!==settings)panel.reset();
  release();
  object=next;family=id;current=settings;look=nextLook;
  if(id!=='baker')edits.set(id+'/'+settings.kind,settings);
  stage.scene.add(object.root);
  gallery.hide();
  refresh();stage.resize();stage.illuminate(object,look);stage.frame(object);
}
function rebuild(){openEditor(family,current)}
function change(key,value){
  const s=current,old=s[key];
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
  const phase=family==='baker'&&s.age!==undefined?'-age-'+s.age:'';
  const name='Scatter-'+s.kind+variant+phase+'-'+s.seed+(glb?'.glb':'-'+s.quality+'.3kit');
  panel.report(glb?'Packing tree…':'Reading baked maps…');
  try{
    const blob=glb?new Blob([await source.exportGLB()],{type:'model/gltf-binary'}):await writeAsset(stage.renderer,source.asset,encode(family,s,look));
    const url=URL.createObjectURL(blob),a=document.createElement('a');
    a.href=url;a.download=name;a.click();
    setTimeout(()=>URL.revokeObjectURL(url),1000);
    if(object===source)panel.report('Exported · '+(blob.size/1048576).toFixed(2)+' MiB');
  }catch{if(object===source)panel.report('Could not export asset')}
  finally{exporting=false}
}
function action(key){
  const s=current;
  if(key==='library'){browse();return}
  if(key==='bake'){
    openEditor('baker',fromSource(family,s));return;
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
  if(!object||!button||button.disabled||button.closest('#comparison, #library'))return;
  comparison.cancel();
  const [key,value]=Object.entries(button.dataset)[0];
  panel.report('');
  if(key==='action')action(value);
  else if(key==='light'){look.light=value;stage.illuminate(object,look);refresh()}
  else{
    const type=typeof current[key];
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
  if(key==='age')object.life?.pause();
  current[key]=value;owner().change(current,key);invalidate();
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
    if(closed){loaded?.dispose();return}
    openEditor(next.family,next.recipe,next.look,loaded);
    panel.report(loaded?'Loaded asset · no bake':'Recipe loaded');
  }catch{
    loaded?.dispose();
    (object?panel:gallery).report('Choose a valid .3kit asset or JSON recipe');
  }
};
const resize=new ResizeObserver(()=>{
  if(!object)return;
  comparison.cancel();stage.resize();stage.frame(object);invalidate();
});
function start(){
  const params=new URLSearchParams(location.search),data=document.body.dataset;
  const query=params.get('family'),preset=params.get('preset')??data.preset;
  if(preset===cove.kind)return openEditor('diorama',{...cove});
  const id=Object.hasOwn(families,query)?query:data.family;
  if(!id)return browse();
  const s=structuredClone(families[id].defaults);
  const view=params.get('view')??data.view;
  if(id==='plants'&&view==='life'){
    s.view=view;families.plants.change(s,'view');
  }
  if(id==='trees'){
    if(Object.hasOwn(families.trees.items,preset))s.kind=preset;
    if(view&&families.trees.validate({...s,view}))s.view=view;
  }
  openEditor(id,s);
}
start();
document.addEventListener('visibilitychange',()=>{if(document.hidden)comparison?.cancel();previous=frames=epoch=0});
onLeave(()=>{
  closed=true;comparison?.dispose();resize.disconnect();cancelAnimationFrame(pending);
  release();stage?.dispose();
});
