import '../botany/studio.css';
import '../hedgerow/page.css';
import './panel.css';
import {downloadJson,readJsonFile} from '../../src/core/presets.js';
import {onLeave} from '../kit/page-lifecycle.js';
import {families,defaultLook,encode,decode} from './library.js';
import {createPanel} from './panel.js';
import {createComparison} from './compare.js';
import {studioStage} from './stage.js';

const panel=createPanel(),stage=studioStage(panel.stage,invalidate);
const comparison=createComparison(stage,panel,invalidate);
const recipes=Object.fromEntries(Object.entries(families).map(([id,f])=>[id,structuredClone(f.defaults)]));
const query=new URLSearchParams(location.search).get('family');
let family=Object.hasOwn(families,query)?query:document.body.dataset.family;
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
function rebuild(){
  comparison.cancel();
  if(object){object.root.removeFromParent();object.dispose()}
  object=owner().create(recipe(),refresh);
  stage.scene.add(object.root);
  refresh();stage.resize();stage.illuminate(object,look);stage.frame(object);
}
function change(key,value){
  const s=recipe(),old=s[key];
  s[key]=value;
  const result=owner().change(s,key,old);
  if(result==='frame'){refresh();stage.frame(object)}
  else if(result==='update')refresh();
  else rebuild();
}
function action(key){
  const s=recipe();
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
  if(key==='action')action(value);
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
  try{
    if(file.size>192*1024)throw Error('Oversized file');
    const next=decode(await readJsonFile(file));
    family=next.family;recipes[family]=next.recipe;look=next.look;
    rebuild();panel.report('Recipe loaded');
  }catch{panel.report('Invalid recipe · Choose a Scatter, Stone or Hedge JSON file')}
};
const resize=new ResizeObserver(()=>{comparison.cancel();stage.resize();stage.frame(object);invalidate()});
rebuild();resize.observe(panel.stage);
document.addEventListener('visibilitychange',()=>{if(document.hidden)comparison.cancel();previous=frames=epoch=0});
onLeave(()=>{
  closed=true;comparison.dispose();resize.disconnect();cancelAnimationFrame(pending);
  object.root.removeFromParent();object.dispose();stage.dispose();
});
