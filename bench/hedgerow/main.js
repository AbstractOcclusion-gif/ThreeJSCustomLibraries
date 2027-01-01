import '../botany/studio.css';
import './page.css';
import * as T from 'three';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {onLeave,startFrameLoop} from '../kit/page-lifecycle.js';
import {createEnvironment,setEnvironmentWind} from '../../src/core/environment.js';
import {downloadJson,readJsonFile,assertPreset,presetFile} from '../../src/core/presets.js';
import {lights} from '../botany/studio.js';
import {species} from './shoot.js';
import {createStand,runs,roots} from './stand.js';

const $=s=>document.querySelector(s),stage=$('main'),schema='three-kit/hedgerow';
const state={kind:'rose',seed:41,form:'wild',view:'bush',quality:'auto',light:'day',wind:false,pbr:true};
const scene=new T.Scene(),camera=new T.PerspectiveCamera(33,1,.005,300);
const renderer=new T.WebGLRenderer({alpha:true,antialias:true});
renderer.setPixelRatio(Math.min(1.45,devicePixelRatio));
renderer.shadowMap.enabled=true;renderer.shadowMap.autoUpdate=false;renderer.shadowMap.type=T.PCFSoftShadowMap;
stage.prepend(renderer.domElement);
const controls=new OrbitControls(camera,renderer.domElement);
controls.enablePan=false;controls.maxPolarAngle=Math.PI*.51;
const sun=new T.DirectionalLight(),fill=new T.DirectionalLight(),sky=new T.HemisphereLight(0xfffbe9,0x829277);
scene.add(sun,sun.target,fill,sky);fill.position.set(1,2,-3);
sun.castShadow=true;sun.shadow.mapSize.set(1024,1024);sun.shadow.bias=-.00036;
const ground=new T.Mesh(new T.PlaneGeometry(1,1),new T.ShadowMaterial({opacity:.34,depthWrite:false}));
ground.rotation.x=-Math.PI/2;ground.receiveShadow=true;scene.add(ground);
const environment=createEnvironment();
let stand,plan,request=0,dirty=true,time=0,frames=0,last=0;
function lighting(){
  const [dir,c,i,fc,fi,ai,bg]=lights[state.light];
  stage.style.setProperty('--glow',bg);
  sun.color.set(c);sun.intensity=i;fill.color.set(fc);fill.intensity=fi;sky.intensity=ai;
  const centre=stand.bounds.getCenter(new T.Vector3()),radius=stand.bounds.getSize(new T.Vector3()).length()*.54;
  sun.target.position.copy(centre);sun.position.set(...dir).normalize().multiplyScalar(radius*2).add(centre);
  Object.assign(sun.shadow.camera,{left:-radius,right:radius,top:radius,bottom:-radius,near:radius*.5,far:radius*3.5});
  sun.shadow.camera.updateProjectionMatrix();sun.shadow.normalBias=.001*radius;
  ground.scale.setScalar(radius*6);ground.position.set(centre.x,-.012,centre.z);
  renderer.shadowMap.needsUpdate=true;
}
function frame(){
  const sprig=state.view==='sprig',garden=state.view==='garden';
  const size=stand.bounds.getSize(new T.Vector3());
  const target=sprig?stand.sprig():stand.bounds.getCenter(new T.Vector3());
  const dir=new T.Vector3(...(sprig?[.04,.42,1]:garden?[.62,1.25,1]:state.view==='corner'?[.89,.59,1]:state.view==='hedge'?[.57,.29,1]:[.22,.19,1])).normalize();
  const slope=Math.tan(camera.fov*Math.PI/360);
  const reach=sprig?.16:state.view==='bush'?.95:garden?size.z*.62:Math.max(size.x*.29,size.z*.47);
  const corner=state.view==='corner';
  const fit=corner?size.length()*.58:size.x*.54;
  const distance=Math.max(corner?size.z*.6:reach,(sprig||state.view==='bush'?reach:fit)/camera.aspect)/slope;
  controls.target.copy(target);
  camera.position.copy(target).addScaledVector(dir,distance);
  controls.minDistance=.12;controls.maxDistance=distance*5;
  controls.update();redraw();
}
function render(){
  request=0;
  if(dirty){
    dirty=false;
    if(stand.update(camera,stage.clientHeight,state.quality))renderer.shadowMap.needsUpdate=true;
    const {triangles,count,draws,fine,field,far}=stand.stats;
    $('strong').textContent=triangles.toLocaleString('en-US');
    $('#draws').textContent=draws+' plant draw'+(draws===1?'':'s');
    $('.pbr').disabled=!fine;
    $('#levels').textContent=count+' visible · '+fine+' fine · '+field+' field · '+far+' far';
  }
  stand.setWind(environment.wind,time);
  renderer.render(scene,camera);
}
function redraw(){
  dirty=true;
  if(!state.wind&&!request)request=requestAnimationFrame(render);
}
function toggleWind(){
  setEnvironmentWind(environment,state.wind?4:0,18);
  $('#status').textContent=state.wind?'Measuring…':'';
  if(state.wind){
    cancelAnimationFrame(request);request=0;last=0;frames=0;
    startFrameLoop(renderer,(dt,now)=>{
      time+=dt;render();
      if(!last)last=now;
      else frames++;
      if(now-last>=1000){
        $('#status').textContent=Math.round(1000*frames/(now-last))+' FPS';
        last=now;frames=0;
      }
    },{onHidden(){last=0;frames=0}});
  }else{
    renderer.setAnimationLoop(null);renderer.shadowMap.needsUpdate=true;redraw();
  }
}
function sync(){
  const sp=species[state.kind];
  $('h1').textContent=sp.name;$('i').textContent=sp.latin;
  $('#next span').textContent=String(state.seed).padStart(3,'0');
  for(const key of ['kind','form','view','quality','light']){
    for(const b of document.querySelectorAll('[data-'+key+']'))b.setAttribute('aria-pressed',state[key]===b.dataset[key]);
  }
  $('.pbr').setAttribute('aria-pressed',state.pbr);
  $('#wind').setAttribute('aria-pressed',state.wind);
  stand.setDetail(state.pbr);redraw();
}
function rebuild(){
  stand?.dispose();
  stand=createStand({...state,clipped:state.form==='clip',plan});
  scene.add(stand.group);
  sync();lighting();frame();
}
for(const [kind,sp] of Object.entries(species)){
  const b=document.createElement('button');b.textContent=sp.name;b.dataset.kind=kind;$('.species').append(b);
}
controls.addEventListener('change',redraw);
for(const button of document.querySelectorAll('button'))button.onclick=()=>{
  const {kind,form,view,light,quality}=button.dataset;
  if(!state.wind)$('#status').textContent='';
  if(kind){state.kind=kind;state.form=kind==='box'?'clip':'wild';rebuild();return}
  if(form){state.form=form;rebuild();return}
  if(view){
    const reuse=(view==='bush'||view==='sprig')&&!plan.runs.length;
    state.view=view;state.quality=view==='sprig'?'fine':'auto';
    if(reuse){sync();frame();return}
    plan=runs(view);rebuild();return;
  }
  if(light){state.light=light;lighting()}
  if(quality)state.quality=quality;
  if(button.id==='next'){state.seed++;rebuild();return}
  if(button.id==='wind'){state.wind=!state.wind;toggleWind()}
  if(button.classList.contains('pbr'))state.pbr=!state.pbr;
  if(button.id==='save'){
    const {kind,seed,form,view}=state;
    downloadJson('Hedge-'+kind+'-'+seed+'.json',presetFile(schema,1,{kind,seed,form,view,plan}));
  }
  if(button.id==='load')$('input').click();
  sync();
};
$('input').onchange=async e=>{
  const file=e.target.files[0];e.target.value='';
  if(!file)return;
  try{
    if(file.size>65536)throw Error();
    const data=assertPreset(await readJsonFile(file),schema,1);
    const {kind,seed,form,view}=data;
    if(typeof kind!=='string'||!Object.hasOwn(species,kind)||!Number.isSafeInteger(seed)||seed<1||
      !['wild','clip'].includes(form)||!['sprig','bush','hedge','corner','garden'].includes(view))throw Error();
    const count=roots(data.plan,form==='clip').length;
    if(count>100||((view==='sprig'||view==='bush')&&data.plan.runs.length))throw Error();
    Object.assign(state,{kind,seed,form,view,quality:view==='sprig'?'fine':'auto'});
    plan=data.plan;rebuild();
  }catch{$('#status').textContent='Invalid hedge file'}
};
function resize(){
  camera.aspect=stage.clientWidth/stage.clientHeight;camera.updateProjectionMatrix();
  renderer.setSize(stage.clientWidth,stage.clientHeight);frame();
}
plan=runs(state.view);rebuild();resize();
const observer=new ResizeObserver(resize);observer.observe(stage);
onLeave(()=>{
  renderer.setAnimationLoop(null);cancelAnimationFrame(request);observer.disconnect();stand.dispose();
  ground.material.dispose();ground.geometry.dispose();sun.shadow.dispose();controls.dispose();renderer.dispose();
});
