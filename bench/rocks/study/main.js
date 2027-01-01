import * as T from 'three';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {onLeave} from '../../kit/page-lifecycle.js';
import {finishes,createStone,layout,specimen,detailFor,MAX_COUNT,LEVELS} from './shape.js';
import {downloadJson,readJsonFile} from '../../../src/core/presets.js';
import {seededRandom} from '../../../src/core/hash.js';
import {drop} from './drop.js';
import {saveGroup,readGroup,stoneMesh,createRockBatch} from './formation.js';
import sample from './Basalt-041.json';
import {materials} from './material.js';

const $=s=>document.querySelector(s),stage=$('main');
const scene=new T.Scene(),camera=new T.PerspectiveCamera(33,1,.005,180);
const renderer=new T.WebGLRenderer({antialias:true,alpha:true});
renderer.setPixelRatio(Math.min(1.6,devicePixelRatio));
renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFSoftShadowMap;
renderer.shadowMap.autoUpdate=false;
stage.prepend(renderer.domElement);
const orbit=new OrbitControls(camera,renderer.domElement);
orbit.enablePan=false;orbit.maxPolarAngle=Math.PI*.489;orbit.minDistance=.53;orbit.maxDistance=84;
const key=new T.DirectionalLight(),rim=new T.DirectionalLight(0xffefd7,1.3);
const ambient=new T.HemisphereLight(0xe4efff,0x89715c,1.07);
scene.add(key,key.target,rim,ambient);
key.castShadow=true;key.shadow.mapSize.set(1024,1024);key.shadow.bias=-.0003;key.shadow.normalBias=.0025;
const lights={day:[[-4,6,3],0xffefd9,2.38,1.22],gold:[[-5,2,1],0xffb360,3.55,.88],side:[[4,1,-1.8],0xffedcc,3.12,.93]};
const env=new T.Color();
const floorMaterial=new T.MeshStandardMaterial({color:0x454947,roughness:.97,transparent:true,depthWrite:false});
floorMaterial.onBeforeCompile=s=>{
  s.vertexShader='varying vec2 vGround;\n'+s.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\n vGround=uv*2.-1.;');
  s.fragmentShader='varying vec2 vGround;\n'+s.fragmentShader.replace('#include <color_fragment>',`
  #include <color_fragment>
  diffuseColor.rgb*=.91+.18*fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.00583))));
  diffuseColor.a*=1.-smoothstep(.19,.98,length(vGround));`);
};
const ground=new T.Mesh(new T.PlaneGeometry(2,2),floorMaterial);
ground.rotation.x=-Math.PI/2;ground.receiveShadow=true;ground.renderOrder=1;scene.add(ground);
const shadeMaterial=new T.ShaderMaterial({transparent:true,depthWrite:false,
  vertexShader:'varying vec2 v; void main(){v=uv*2.-1.; gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);}',
  fragmentShader:'varying vec2 v;void main(){float a=max(0.,1.-dot(v,v));gl_FragColor=vec4(.02,.015,.009,.87*a*a);}'});
const shades=new T.InstancedMesh(new T.PlaneGeometry(1.32,1.32).rotateX(-Math.PI/2),shadeMaterial,MAX_COUNT);
shades.renderOrder=2;shades.frustumCulled=false;scene.add(shades);
const state={seed:41,profile:'coast',mode:'piles',clusters:3,sun:'day',auto:true,manual:6,wire:false,count:36};
const groups=[],matrix=new T.Matrix4(),rotation=new T.Quaternion(),Y=new T.Vector3(0,1,0),pos=new T.Vector3(),scale=new T.Vector3();
const check=new T.Matrix4(),frustum=new T.Frustum(),ball=new T.Sphere(),viewPoint=new T.Vector3();
let stone,mats,sites,requested=0,scatter,job,batch,saved,lastGroup;
const grouped=()=>state.mode==='piles';
const fieldCount=25;
function clearBatch(){
  batch?.dispose();batch=null;
}
function stopDrop(){
  job?.stop();job=null;
}
function release(){
  clearBatch();stopDrop();
  for(const g of groups)if(g){scene.remove(g);g.dispose()}
  groups.length=0;stone?.dispose();mats?.dispose();
}
function tier(index){
  if(groups[index])return groups[index];
  const mesh=stoneMesh(stone,mats,index,MAX_COUNT);
  mesh.geometry.attributes.stage.setUsage(T.DynamicDrawUsage);
  mesh.count=0;mesh.frustumCulled=false;
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
  scene.add(mesh);groups[index]=mesh;return mesh;
}
function upload(a,count){
  a.clearUpdateRanges();a.addUpdateRange(0,count*a.itemSize);a.needsUpdate=true;
}
function place(){
  camera.updateMatrixWorld();
  const projection=stage.clientHeight*camera.projectionMatrix.elements[5]*.5;
  frustum.setFromProjectionMatrix(check.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
  for(const group of groups)if(group)group.count=0;
  let visible=0,triangles=0,draws=0,highest=0,contacts=0;
  if(batch){
    for(const g of groups)if(g)g.visible=false;
    shades.visible=false;
    visible=batch.mesh.count;draws=1;
    triangles=visible*batch.mesh.geometry.index.count/3;
  }
  const single=state.mode==='stone',limit=batch?0:single?1:Math.min(state.count,sites.length);
  for(let i=0;i<limit;i++){
    const s=sites[i],diameter=Math.max(s.scale.x,s.scale.y*stone.height,s.scale.z);
    ball.center.set(s.x,s.y??stone.height*.37*s.scale.y,s.z);ball.radius=.83*diameter;
    if(!frustum.intersectsSphere(ball))continue;
    const z=-viewPoint.copy(ball.center).applyMatrix4(camera.matrixWorldInverse).z;
    const auto=detailFor(projection*diameter/Math.max(.01,z));
    // For scatter the slider is a ceiling so a distant pebble never pays macro cost.
    const d=state.auto?auto:single?state.manual:Math.min(state.manual,auto);
    if(d<=0)continue;
    highest=Math.max(highest,d);
    const index=Math.min(LEVELS-1,Math.ceil(d)-1),mesh=tier(index),j=mesh.count++;
    const blend=T.MathUtils.smoothstep(d-index,0,1),growth=index===0?blend:1;
    scale.copy(s.scale).multiplyScalar(growth);
    if(s.quaternion)rotation.copy(s.quaternion);else rotation.setFromAxisAngle(Y,s.yaw);
    pos.set(s.x,s.y??(-stone.base-stone.height*.125)*scale.y,s.z);
    matrix.compose(pos,rotation,scale);mesh.setMatrixAt(j,matrix);
    mesh.setColorAt(j,env.setScalar(s.tint));
    mesh.geometry.attributes.stage.setXYZ(j,blend,s.phase,d);
    visible++;
    const contact=s.y===undefined?1:1-T.MathUtils.smoothstep(s.y,stone.height*s.scale.y*.54,diameter*.84);
    if(contact>0){
      if(s.quaternion)rotation.identity();
      pos.y=.00035;shades.setMatrixAt(contacts++,matrix.compose(pos,rotation,scale.multiplyScalar(contact)));
    }
    triangles+=mesh.geometry.index.count/3;
  }
  for(const g of groups)if(g){
    g.visible=g.count>0;
    if(!g.visible)continue;
    draws++;upload(g.instanceMatrix,g.count);upload(g.instanceColor,g.count);upload(g.geometry.attributes.stage,g.count);
  }
  shades.visible=contacts>0&&!state.wire;shades.count=contacts;
  if(shades.visible)upload(shades.instanceMatrix,contacts);
  $('#stones').textContent=visible;$('#calls').textContent=draws;$('#triangles').textContent=triangles.toLocaleString('en-US');
  if(batch)return;
  if(state.auto)$('#lod').value=highest;
  $('#value').textContent=state.auto?Math.round(highest/LEVELS*100)+'%':Math.round(state.manual/LEVELS*100)+'%'+(single?'':' cap');
  $('.note').hidden=visible!==0;
}
function paint(){
  requested=0;place();
  renderer.shadowMap.needsUpdate=true;
  renderer.render(scene,camera);
}
function request(){if(!requested)requested=requestAnimationFrame(paint)}
function sync(){
  const single=state.mode==='stone';
  for(const key of ['profile','mode','sun'])for(const b of document.querySelectorAll('[data-'+key+']'))
    b.setAttribute('aria-pressed',b.dataset[key]===state[key]);
  $('#auto').setAttribute('aria-pressed',state.auto);$('.wire').setAttribute('aria-pressed',state.wire);
  $('#tools').hidden=!grouped();
  for(const b of document.querySelectorAll('[data-clusters]'))b.setAttribute('aria-pressed',+b.dataset.clusters===state.clusters);
  $('#save').disabled=$('#field').disabled=!saved||!!job;
  $('#field').setAttribute('aria-pressed',!!batch);
  $('#drop').textContent=job?'Skip':'Drop';
  $('#lod').disabled=$('#auto').disabled=!!batch;
  if(batch){$('#value').textContent='32 tri / rock';$('#lod').value=2}
  $('#count').value=state.count;
  if(!state.auto&&!batch)$('#lod').value=state.manual;
  $('#population').hidden=single;$('#quantity').textContent=state.count;
  $('#seed span').textContent=String(state.seed).padStart(3,'0');
  $('h1').textContent=finishes[state.profile].name;$('i').textContent=finishes[state.profile].label;
  $('#moisture').textContent=$('#wet').value+'%';
  mats.water.value=Number($('#wet').value)/100;
  mats.near.wireframe=mats.far.wireframe=state.wire;
  if(batch){
    batch.mesh.material.wireframe=state.wire;
    batch.water.value=mats.water.value;
  }
  ground.visible=!state.wire;
  const [dir,color,intensity,sky]=lights[state.sun];
  key.position.set(...dir).normalize().multiplyScalar(batch?fieldRadius*3:14);key.color.set(color);key.intensity=intensity;
  ambient.intensity=sky;rim.position.set(-dir[0],3,-5);rim.intensity=state.sun==='side'?.59:1.55;
  const r=batch?fieldRadius*1.6:single?1.05:6;
  ground.scale.setScalar(batch?fieldRadius*2.5:single?2.27:8.4);
  Object.assign(key.shadow.camera,{left:-r,right:r,top:r,bottom:-r,near:3,far:batch?fieldRadius*5:25});key.shadow.camera.updateProjectionMatrix();
  request();
}
function frame(){
  const single=state.mode==='stone';
  if(grouped()){
    const far=batch?fieldRadius*4:(state.clusters===1?6.55:8.2)*Math.max(1,Math.sqrt(state.count/68));
    const distance=far*Math.max(1,1.3/camera.aspect);
    orbit.maxDistance=Math.max(84,distance*2);
    camera.far=Math.max(180,distance*3);camera.updateProjectionMatrix();
    orbit.target.set(0,batch?-fieldRadius*.1:.14,0);
    camera.position.copy(orbit.target).addScaledVector(new T.Vector3(.26,batch?1.3:.67,1).normalize(),distance);
    orbit.update();request();return;
  }
  const fit=Math.max(1,(single?1:1.28)/camera.aspect);
  orbit.target.set(0,single?stone.height*.365-.06:-.54,0);
  camera.position.copy(orbit.target).addScaledVector(single?new T.Vector3(.47,.42,1).normalize():new T.Vector3(.31,.89,1).normalize(),
    (single?2.29:14.25)*fit);
  orbit.update();request();
}
let fieldRadius;
function toggleField(){
  if(batch){
    clearBatch();$('#status').value='Saved poses · Physics off';
  }else{
    const random=seededRandom(state.seed);
    const radius=Math.max(...sites.map(s=>Math.hypot(s.x,s.z)+s.scale.length()*.5));
    const side=Math.sqrt(fieldCount);
    fieldRadius=radius*side;
    const copies=Array.from({length:fieldCount},(_,i)=>{
      const scale=.54+.46*random(),jitter=()=>radius*(1-scale)*(2*random()-1);
      return {
        x:(i%side-(side-1)/2)*radius*2+jitter(),
        z:(Math.floor(i/side)-(side-1)/2)*radius*2+jitter(),
        yaw:random()*Math.PI*2,scale
      };
    });
    batch=createRockBatch(saved,copies,1);
    scene.add(batch.mesh);
    $('#status').value='25 copies · Physics off';
  }
  sync();frame();
}
function beginDrop(){
  stopDrop();clearBatch();saved=null;
  if(!scatter||scatter.length<state.count)scatter=layout(state.seed,state.profile,state.count);
  $('#status').value='Solving contacts…';
  try{
    job=drop(stone,scatter,state,list=>{
      sites=list;$('#status').value='Falling…';request();
    },(result,message)=>{
      job=null;
      if(result){
        sites=result;lastGroup=saved=saveGroup(state,mats.water.value,sites);
      }
      $('#status').value=message;sync();
    });
  }catch{
    $('#status').value='Worker unavailable · Load a saved group';
  }
  sync();frame();
}
function rebuild(recipe){
  release();
  stone=createStone(state.seed,state.profile);mats=materials(state.profile);
  scatter=null;sites=[specimen()];saved=null;
  if(grouped()&&!recipe&&lastGroup?.seed===state.seed&&lastGroup.profile===state.profile&&
    lastGroup.clusters===state.clusters&&lastGroup.rocks.length===state.count)recipe=lastGroup;
  if(recipe){
    sites=readGroup(recipe);lastGroup=saved=recipe;
    $('#status').value='Saved poses · Physics off';
  }else if(grouped()){beginDrop();return}
  else if(state.mode==='scatter')sites=scatter=layout(state.seed,state.profile,MAX_COUNT);
  sync();frame();
}
function loadGroup(recipe){
  readGroup(recipe);
  const {seed,profile,clusters,wetness,rocks}=recipe;
  Object.assign(state,{mode:'piles',seed,profile,clusters,count:rocks.length,auto:true});
  $('#wet').value=Math.round(wetness*100);
  rebuild(recipe);
}
function resize(){
  const {clientWidth:w,clientHeight:h}=stage;
  camera.aspect=w/h;camera.updateProjectionMatrix();renderer.setSize(w,h);frame();
}
orbit.addEventListener('change',request);
for(const button of document.querySelectorAll('button'))button.onclick=()=>{
  const data=button.dataset;
  if(button.id==='load'){$('#file').click();return}
  if(button.id==='save'){
    downloadJson('Stone-'+state.profile+'-'+state.seed+'.json',saveGroup(state,mats.water.value,sites));return;
  }
  if(button.id==='field'){toggleField();return}
  if(button.id==='drop'){
    if(job){job.skip();$('#status').value='Skipping to rest…'}else beginDrop();
    return;
  }
  if(data.clusters){if(state.clusters!==+data.clusters){state.clusters=+data.clusters;beginDrop()}return}
  if(data.profile){if(state.profile!==data.profile){state.profile=data.profile;rebuild()}return}
  if(data.mode){
    if(data.mode===state.mode)return;
    state.mode=data.mode;state.auto=true;rebuild();return;
  }
  if(data.sun)state.sun=data.sun;
  if(button.id==='seed'){state.seed++;rebuild();return}
  if(button.id==='fit')frame();
  if(button.id==='auto'){state.auto=!state.auto;state.manual=+$('#lod').value}
  if(button.matches('.wire'))state.wire=!state.wire;
  sync();
};
$('#lod').oninput=e=>{state.auto=false;state.manual=+e.target.value;sync()};
$('#count').oninput=e=>{
  $('#quantity').textContent=e.target.value;
  if(!grouped()){state.count=+e.target.value;sync()}
};
$('#count').onchange=e=>{
  if(grouped()){state.count=+e.target.value;beginDrop()}
};
$('#file').onchange=async e=>{
  const file=e.target.files[0];e.target.value='';
  if(!file)return;
  try{
    if(file.size>128*1024)throw Error('Oversized preset');
    loadGroup(await readJsonFile(file));
  }catch{$('#status').value='Invalid group · Choose a Stone JSON file'}
};
$('#wet').oninput=sync;
loadGroup(sample);resize();
const observer=new ResizeObserver(resize);observer.observe(stage);
onLeave(()=>{
  cancelAnimationFrame(requested);observer.disconnect();release();orbit.dispose();ground.geometry.dispose();floorMaterial.dispose();
  shades.dispose();shades.geometry.dispose();shadeMaterial.dispose();key.shadow.dispose();renderer.dispose();
});
