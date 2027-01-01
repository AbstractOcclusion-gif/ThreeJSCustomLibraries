import * as T from 'three';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {onLeave} from '../../kit/page-lifecycle.js';
import {finishes,createStone,layout,specimen,detailFor,MAX_COUNT,LEVELS} from './shape.js';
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
const state={seed:41,profile:'coast',mode:'stone',sun:'day',auto:true,manual:6,wire:false,count:MAX_COUNT};
const groups=[],matrix=new T.Matrix4(),rotation=new T.Quaternion(),Y=new T.Vector3(0,1,0),pos=new T.Vector3(),scale=new T.Vector3();
const check=new T.Matrix4(),frustum=new T.Frustum(),ball=new T.Sphere(),viewPoint=new T.Vector3();
let stone,mats,sites,requested=0;
function release(){
  for(const g of groups)if(g){scene.remove(g);g.dispose()}
  groups.length=0;stone?.dispose();mats?.dispose();
}
function tier(index){
  if(groups[index])return groups[index];
  const geometry=stone.level(index);
  const a=new T.InstancedBufferAttribute(new Float32Array(MAX_COUNT*3),3).setUsage(T.DynamicDrawUsage);
  geometry.setAttribute('stage',a);
  const mesh=new T.InstancedMesh(geometry,index<2?mats.far:mats.near,MAX_COUNT);
  mesh.customDepthMaterial=mats.depth;mesh.count=0;mesh.frustumCulled=false;
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
  mesh.receiveShadow=mesh.castShadow=true;scene.add(mesh);groups[index]=mesh;return mesh;
}
function upload(a,count){
  a.clearUpdateRanges();a.addUpdateRange(0,count*a.itemSize);a.needsUpdate=true;
}
function place(){
  camera.updateMatrixWorld();
  const projection=stage.clientHeight*camera.projectionMatrix.elements[5]*.5;
  frustum.setFromProjectionMatrix(check.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
  for(const group of groups)if(group)group.count=0;
  let visible=0,triangles=0,draws=0,highest=0;
  const single=state.mode==='stone',limit=single?1:state.count;
  for(let i=0;i<limit;i++){
    const s=sites[i],diameter=Math.max(s.scale.x,s.scale.y*stone.height,s.scale.z);
    ball.center.set(s.x,stone.height*.37*s.scale.y,s.z);ball.radius=.83*diameter;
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
    rotation.setFromAxisAngle(Y,s.yaw);
    pos.set(s.x,(-stone.base-stone.height*.125)*scale.y,s.z);
    matrix.compose(pos,rotation,scale);mesh.setMatrixAt(j,matrix);
    mesh.setColorAt(j,env.setScalar(s.tint));
    mesh.geometry.attributes.stage.setXYZ(j,blend,s.phase,d);
    pos.y=.00035;shades.setMatrixAt(visible++,matrix.compose(pos,rotation,scale));
    triangles+=mesh.geometry.index.count/3;
  }
  for(const g of groups)if(g){
    g.visible=g.count>0;
    if(!g.visible)continue;
    draws++;upload(g.instanceMatrix,g.count);upload(g.instanceColor,g.count);upload(g.geometry.attributes.stage,g.count);
  }
  shades.visible=visible>0&&!state.wire;shades.count=visible;
  if(shades.visible)upload(shades.instanceMatrix,visible);
  $('#stones').textContent=visible;$('#calls').textContent=draws;$('#triangles').textContent=triangles.toLocaleString('en-US');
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
  if(!single&&sites.length===1)sites=layout(state.seed,state.profile,MAX_COUNT);
  $('#population').hidden=single;$('#quantity').textContent=state.count;
  $('#seed span').textContent=String(state.seed).padStart(3,'0');
  $('h1').textContent=finishes[state.profile].name;$('i').textContent=finishes[state.profile].label;
  $('#moisture').textContent=$('#wet').value+'%';
  mats.water.value=Number($('#wet').value)/100;
  mats.near.wireframe=mats.far.wireframe=state.wire;
  ground.visible=!state.wire;
  const [dir,color,intensity,sky]=lights[state.sun];
  key.position.set(...dir).normalize().multiplyScalar(14);key.color.set(color);key.intensity=intensity;
  ambient.intensity=sky;rim.position.set(-dir[0],3,-5);rim.intensity=state.sun==='side'?.59:1.55;
  const r=single?1.05:6;
  ground.scale.setScalar(single?2.27:8.4);
  Object.assign(key.shadow.camera,{left:-r,right:r,top:r,bottom:-r,near:3,far:25});key.shadow.camera.updateProjectionMatrix();
  request();
}
function frame(){
  const single=state.mode==='stone';
  const fit=Math.max(1,(single?1:1.28)/camera.aspect);
  orbit.target.set(0,single?stone.height*.365-.06:-.54,0);
  camera.position.copy(orbit.target).addScaledVector(single?new T.Vector3(.47,.42,1).normalize():new T.Vector3(.31,.89,1).normalize(),
    (single?2.29:14.25)*fit);
  orbit.update();request();
}
function rebuild(){
  release();
  stone=createStone(state.seed,state.profile);mats=materials(state.profile);
  sites=[specimen()];
  sync();frame();
}
function resize(){
  const {clientWidth:w,clientHeight:h}=stage;
  camera.aspect=w/h;camera.updateProjectionMatrix();renderer.setSize(w,h);frame();
}
orbit.addEventListener('change',request);
for(const button of document.querySelectorAll('button'))button.onclick=()=>{
  const data=button.dataset;
  if(data.profile){state.profile=data.profile;rebuild();return}
  if(data.mode){state.mode=data.mode;state.auto=true;sync();resize();return}
  if(data.sun)state.sun=data.sun;
  if(button.id==='seed'){state.seed++;rebuild();return}
  if(button.id==='fit')frame();
  if(button.id==='auto'){state.auto=!state.auto;state.manual=+$('#lod').value}
  if(button.matches('.wire'))state.wire=!state.wire;
  sync();
};
$('#lod').oninput=e=>{state.auto=false;state.manual=+e.target.value;sync()};
$('#count').oninput=e=>{state.count=+e.target.value;sync()};
$('#wet').oninput=sync;
rebuild();resize();
const observer=new ResizeObserver(resize);observer.observe(stage);
onLeave(()=>{
  cancelAnimationFrame(requested);observer.disconnect();release();orbit.dispose();ground.geometry.dispose();floorMaterial.dispose();
  shades.dispose();shades.geometry.dispose();shadeMaterial.dispose();key.shadow.dispose();renderer.dispose();
});
