import {onLeave} from '../kit/page-lifecycle.js';
import * as T from 'three';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {catalogue,generate} from './catalogue.js';
import {plantMaterial} from './surface.js';

const $=s=>document.querySelector(s),stage=$('main'),blow=$('#blow');
const scene=new T.Scene(),camera=new T.PerspectiveCamera(33,1,.00025,10);
const renderer=new T.WebGLRenderer({antialias:true,alpha:true});
stage.append(renderer.domElement);
const controls=new OrbitControls(camera,renderer.domElement);
controls.enablePan=false;
const sunKey=new T.DirectionalLight(),fill=new T.DirectionalLight(),ambient=new T.HemisphereLight(0xfffbe9,0x829277,1.15);
fill.position.set(1,2,-3);
scene.add(ambient,sunKey,fill,sunKey.target);
renderer.shadowMap.enabled=true;
renderer.shadowMap.type=T.PCFSoftShadowMap;
renderer.shadowMap.autoUpdate=false;
sunKey.castShadow=true;
sunKey.shadow.mapSize.set(1024,1024);
sunKey.shadow.bias=-.00043;
sunKey.shadow.radius=2;
const material=plantMaterial();
const lights={
  day:[[-2,5,3],0xfff2d6,2.38,0xe6f1ff,1.15,1.33,'#365343'],
  sunset:[[-4,1.6,1],0xffb05a,3.8,0xffdb9c,1.1,.94,'#604533'],
  rim:[[1,1,-3],0xffe6ae,4.7,0xf6f8ff,.46,1.17,'#244553']
};
let kind='daisy',seed=41,mode='macro',focus='bloom',light='day',pbr=true;
let specimen,model,box,flight,source,particles,clock=false;
const draw=()=>renderer.render(scene,camera);
function illuminate(){
  const [dir,c,i,fc,fi,ai,bg]=lights[light];
  stage.style.setProperty('--glow',bg);
  sunKey.color.set(c);sunKey.intensity=i;fill.color.set(fc);fill.intensity=fi;ambient.intensity=ai;
  const centre=box.getCenter(new T.Vector3()),radius=box.getSize(new T.Vector3()).length()*.53;
  sunKey.target.position.copy(centre);sunKey.position.set(...dir).normalize().multiplyScalar(2).add(centre);
  Object.assign(sunKey.shadow.camera,{left:-radius,right:radius,top:radius,bottom:-radius,near:2-radius,far:2+radius});
  sunKey.shadow.camera.updateProjectionMatrix();sunKey.shadow.normalBias=radius*.001;
  renderer.shadowMap.needsUpdate=true;
}
function pose(){
  const close=focus!=='plant'&&model.focus;
  const centre=close?new T.Vector3(...model.focus):box.getCenter(new T.Vector3());
  const dir=new T.Vector3(...catalogue[kind].angle);
  if(close&&kind==='fern')dir.set(.1,.18,1);
  if(!close&&kind==='dandelion')dir.y=.48;
  dir.normalize();
  const slope=Math.tan(T.MathUtils.degToRad(camera.fov*.5));
  let distance;
  if(close)distance=model.radius*1.17/(slope*Math.min(camera.aspect,1));
  else{
    const x=new T.Vector3().crossVectors(camera.up,dir).normalize(),y=new T.Vector3().crossVectors(dir,x);
    const v=new T.Vector3();distance=0;
    for(let i=0;i<model.position.length;i+=3){
      v.fromArray(model.position,i).sub(centre);
      distance=Math.max(distance,v.dot(dir)+1.16*Math.max(Math.abs(v.dot(x))/camera.aspect,Math.abs(v.dot(y)))/slope);
    }
  }
  controls.target.copy(centre);controls.minDistance=.008;controls.maxDistance=Math.max(2,distance*1.7);
  camera.position.copy(centre).addScaledVector(dir,distance);controls.update();draw();
}
function updateButtons(){
  for(const [key,val] of Object.entries({kind,mode,focus,light})){
    for(const el of document.querySelectorAll('[data-'+key+']'))el.setAttribute('aria-pressed',el.dataset[key]===val);
  }
  $('.pbr').setAttribute('aria-pressed',pbr&&mode!=='old');
  const info=catalogue[kind],index=Object.keys(catalogue).indexOf(kind)+1;
  $('h1').textContent=info.title;$('i').textContent=info.latin;
  $('.tag').textContent='Meadow   /   0'+index+' of 06';
  $('#head').textContent=info.part;
  $('[data-focus=plant]').textContent=kind==='leafLitter'?'Whole group':'Whole plant';
  $('#clock').hidden=kind!=='dandelion'||mode==='old';
  $('#head').hidden=mode==='old';
  blow.hidden=!clock;
  $('strong').textContent=(model.position.length/9).toLocaleString('en-US');
  $('#next span').textContent=String(seed).padStart(3,'0');
}
function prepare(model){
  const g=new T.BufferGeometry();
  const indexed=model.joined<model.position.length/3 && !model.fruits;
  if(indexed)g.setIndex(model.joins);
  for(const key of ['position','color','surface']){
    const vertices=model[key]??new Float32Array(model.position.length);
    if(!indexed){g.setAttribute(key,new T.Float32BufferAttribute(vertices,3));continue}
    const attribute=new T.BufferAttribute(new Float32Array(3*model.joined),3);
    for(let i=0;i<model.joins.length;i++)attribute.setXYZ(model.joins[i],vertices[3*i],vertices[3*i+1],vertices[3*i+2]);
    g.setAttribute(key,attribute);
  }
  g.computeVertexNormals();g.computeBoundingBox();
  return g;
}
function show(){
  cancelAnimationFrame(flight);delete blow.dataset.used;blow.textContent='Blow seeds';
  model=generate(kind,seed,mode,clock);particles=model.fruits;source=model.position;
  if(specimen){scene.remove(specimen);specimen.geometry.dispose()}
  const g=prepare(model);box=g.boundingBox;
  material.configure(catalogue[kind].profile,pbr&&mode!=='old');
  specimen=new T.Mesh(g,material.mat);scene.add(specimen);
  specimen.castShadow=specimen.receiveShadow=true;
  $('.pbr').disabled=mode==='old';$('.pbr').style.opacity=mode==='old'?'.42':'1';
  updateButtons();illuminate();pose();
}
function gust(){
  if(!clock)return;
  if(blow.dataset.used){show();return}
  blow.dataset.used='true';blow.textContent='Restore';
  const attr=specimen.geometry.attributes.position;
  const centre=new T.Vector3(),p=new T.Vector3(),rot=new T.Quaternion(),to=new T.Quaternion(),direction=new T.Vector3();
  const start=performance.now();
  function frame(now){
    const time=(now-start)/1000;
    for(const f of particles){
      const t=time-f.delay;
      if(t<=0||f.axis.x<-.33)continue;
      // The seeds turn until the fruit hangs beneath the plume. Horizontal drag eases them into the breeze.
      const distance=f.speed*.062*(t-.135*(1-Math.exp(-t/.135)));
      centre.copy(f.origin);
      centre.x+=distance;centre.z+=distance*f.side+.002*Math.sin(t*5+f.spin)*Math.min(t*4,1);
      centre.y+=.028*f.up*(1-Math.exp(-t*2))-.008*t+.002*(Math.sin(t*4+f.spin)-Math.sin(f.spin));
      direction.set(.22+.18*Math.cos(4*t+f.spin),1,.26*Math.sin(3*t+f.spin)).normalize();
      to.setFromUnitVectors(f.axis,direction);
      rot.identity().slerp(to,1-Math.exp(-t*5));
      for(let k=f.start;k<f.end;k++){
        p.fromArray(source,k*3).sub(f.origin).applyQuaternion(rot).add(centre);
        attr.setXYZ(k,p.x,p.y,p.z);
      }
    }
    attr.needsUpdate=true;specimen.geometry.computeVertexNormals();renderer.shadowMap.needsUpdate=true;draw();
    if(time<5.5)flight=requestAnimationFrame(frame);
  }
  flight=requestAnimationFrame(frame);
}
blow.onclick=gust;
function resize(){
  const {clientWidth:w,clientHeight:h}=stage;
  camera.aspect=w/h;camera.updateProjectionMatrix();renderer.setPixelRatio(Math.min(1.75,devicePixelRatio));renderer.setSize(w,h);
  if(specimen)pose();
}
const observer=new ResizeObserver(resize);observer.observe(stage);
controls.addEventListener('change',draw);
for(const [id,entry] of Object.entries(catalogue)){
  const b=document.createElement('button');b.dataset.kind=id;b.textContent=entry.tab??entry.title;$('.species').append(b);
}
document.querySelectorAll('button:not(#blow)').forEach(el=>el.onclick=()=>{
  const data=el.dataset;
  if(data.kind){
    kind=data.kind;clock=false;
    focus=mode==='old'||['clover','fern','leafLitter'].includes(kind)?'plant':'bloom';
  }
  if(data.mode){
    mode=data.mode;
    if(mode==='old'){focus='plant';clock=false}
  }
  if(data.focus){
    focus=data.focus;
    const was=clock;
    if(focus!=='plant')clock=focus==='clock';
    if(was===clock){updateButtons();pose();return}
  }
  if(data.light){light=data.light;illuminate();updateButtons();draw();return}
  if(el.matches('.pbr')){pbr=!pbr;material.configure(catalogue[kind].profile,pbr);updateButtons();draw();return}
  if(el.id==='next')seed++;
  show();
});
onLeave(()=>{
  observer.disconnect();cancelAnimationFrame(flight);controls.dispose();specimen.geometry.dispose();
  material.mat.dispose();sunKey.shadow.dispose();renderer.dispose();
});
resize();show();
