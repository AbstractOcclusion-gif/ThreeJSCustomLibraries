import * as T from 'three';
import {finishes,createStone,layout,specimen,detailFor,MAX_COUNT,LEVELS} from './shape.js';
import {seededRandom} from '../../../src/core/hash.js';
import {drop} from './drop.js';
import {saveGroup,readGroup,stoneMesh,createRockBatch} from './formation.js';
import sample from './Basalt-041.json' with {type:'json'};
import {materials} from './material.js';

const fieldCount=25;
export const rocks={
  title:'Rocks',items:finishes,
  defaults:{seed:41,kind:'coast',view:'piles',clusters:3,count:36,wet:26,auto:true,manual:6,saved:sample},
  controls(s,ui,object){
    ui.row('View','view',{stone:'Stone',scatter:'Scatter',piles:'Groups'});
    if(s.view==='piles'||s.view==='copies'){
      ui.row('Layout','clusters',{1:'1 pile',3:'3 piles'});
      if(s.view==='piles')ui.action('drop',object.busy?'Skip':'Drop');
      ui.action('copies','×25',s.view==='copies',!s.saved||object.busy);
    }
    if(s.view!=='copies'){
      if(s.view!=='stone')ui.range('Count','count',1,MAX_COUNT,1);
      ui.range('Detail','manual',0,LEVELS,.01);
      ui.action('auto','Auto',s.auto);
    }
    ui.range('Wetness','wet',0,100,1);
  },
  change(s,key){
    if(key==='manual')s.auto=false;
    if(key==='wet'||key==='manual')return 'update';
    if(key==='view')s.auto=true;
    if(['kind','seed','count','clusters'].includes(key)){
      s.saved=null;
      if(s.view==='copies')s.view='piles';
    }
  },
  validate(s){
    if(!['stone','scatter','piles','copies'].includes(s.view)||![1,3].includes(s.clusters)||
      !Number.isInteger(s.count)||s.count<1||s.count>MAX_COUNT||!Number.isFinite(s.wet)||s.wet<0||s.wet>100||
      typeof s.auto!=='boolean'||!Number.isFinite(s.manual)||s.manual<0||s.manual>LEVELS)return false;
    if(!s.saved)return s.view==='stone'||s.view==='scatter';
    readGroup(s.saved);
    return s.saved.profile===s.kind&&s.saved.seed===s.seed&&s.saved.clusters===s.clusters&&s.saved.rocks.length===s.count;
  },
  create:rockObject
};

export function stoneFloor(){
const floorMaterial=new T.MeshStandardMaterial({color:0x454947,roughness:.97,transparent:true,depthWrite:false});
floorMaterial.onBeforeCompile=s=>{
  s.vertexShader='varying vec2 vGround;\n'+s.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\n vGround=uv*2.-1.;');
  s.fragmentShader='varying vec2 vGround;\n'+s.fragmentShader.replace('#include <color_fragment>',`
  #include <color_fragment>
  diffuseColor.rgb*=.91+.18*fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.00583))));
  diffuseColor.a*=1.-smoothstep(.19,.98,length(vGround));`);
};
const ground=new T.Mesh(new T.PlaneGeometry(2,2),floorMaterial);
ground.rotation.x=-Math.PI/2;ground.receiveShadow=true;ground.renderOrder=1;return ground;

}

function rockObject(state,changed){
  const root=new T.Group(),env=new T.Color();
  const stone=createStone(state.seed,state.kind),mats=materials(state.kind);
  const single=state.view==='stone',grouped=['piles','copies'].includes(state.view);
  let sites=grouped&&state.saved?readGroup(state.saved):state.view==='scatter'?layout(state.seed,state.kind,state.count):[specimen()];
  let batch,fieldRadius,job,message=grouped&&state.saved?'Saved poses · Physics off':'';
  if(state.view==='copies'){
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
    batch=createRockBatch(state.saved,copies,1);
    root.add(batch.mesh);
    message='25 copies · Physics off';
  }
const shadeMaterial=new T.ShaderMaterial({transparent:true,depthWrite:false,
  vertexShader:'varying vec2 v; void main(){v=uv*2.-1.; gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);}',
  fragmentShader:'varying vec2 v;void main(){float a=max(0.,1.-dot(v,v));gl_FragColor=vec4(.02,.015,.009,.87*a*a);}'});
const shades=new T.InstancedMesh(new T.PlaneGeometry(1.32,1.32).rotateX(-Math.PI/2),shadeMaterial,MAX_COUNT);
shades.renderOrder=2;shades.frustumCulled=false;root.add(shades);
const groups=[],matrix=new T.Matrix4(),rotation=new T.Quaternion(),Y=new T.Vector3(0,1,0),pos=new T.Vector3(),scale=new T.Vector3();
const check=new T.Matrix4(),frustum=new T.Frustum(),ball=new T.Sphere(),viewPoint=new T.Vector3();
function tier(index){
  if(groups[index])return groups[index];
  const mesh=stoneMesh(stone,mats,index,MAX_COUNT);
  mesh.geometry.attributes.stage.setUsage(T.DynamicDrawUsage);
  mesh.count=0;mesh.frustumCulled=false;
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
  root.add(mesh);groups[index]=mesh;return mesh;
}
function upload(a,count){
  a.clearUpdateRanges();a.addUpdateRange(0,count*a.itemSize);a.needsUpdate=true;
}
function place(camera,height){
  camera.updateMatrixWorld();
  const projection=height*camera.projectionMatrix.elements[5]*.5;
  frustum.setFromProjectionMatrix(check.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
  for(const group of groups)if(group)group.count=0;
  let visible=0,triangles=0,draws=0,highest=0,contacts=0;
  if(batch){
    for(const g of groups)if(g)g.visible=false;
    shades.visible=false;
    visible=batch.mesh.count;draws=1;
    triangles=visible*batch.mesh.geometry.index.count/3;
  }
  const single=state.view==='stone',limit=batch?0:single?1:Math.min(state.count,sites.length);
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
  return {count:visible,draws,triangles,highest,shadow:true,detail:!batch,note:message};
}
  function begin(){
    state.saved=null;message='Solving contacts…';
    try{
      const scatter=layout(state.seed,state.kind,state.count);
      job=drop(stone,scatter,state,()=>{message='Falling…';changed()},(result,text)=>{
        job=null;message=text;
        if(result)state.saved=saveGroup({...state,profile:state.kind},state.wet/100,result);
        changed();
      });
    }catch{message='Worker unavailable · Load a saved group'}
  }
  if(grouped&&!state.saved)begin();
  const radius=batch?fieldRadius*1.6:single?1.05:6;
  return {root,ground:'stone',bounds:new T.Box3(new T.Vector3(-radius,0,-radius),new T.Vector3(radius,.5,radius)),
    frame(){
      const reach=batch?fieldRadius*4:single?2.29:grouped?(state.clusters===1?6.55:8.2)*Math.max(1,Math.sqrt(state.count/68)):14.25;
      const centre=new T.Vector3(0,batch?-fieldRadius*.1:single?stone.height*.365-.06:grouped?.14:-.54,0);
      const dir=single?new T.Vector3(.47,.42,1):new T.Vector3(.26,batch?1.3:grouped?.67:.89,1);
      return {centre,dir,distance:reach,fit:single?1:1.28};
    },
    get busy(){return !!job},
    get canSave(){return !grouped||!!state.saved},
    get active(){return !!job?.playing},
    action(key){
      if(key==='drop'){if(job)job.skip();else begin()}
      if(key==='auto')state.auto=!state.auto;
      if(key==='copies'){state.view=batch?'piles':'copies';return 'rebuild'}
    },
    animate(dt){
      if(!job?.playing)return false;
      sites=job.step(dt)??sites;return true;
    },
    update({camera,height,pbr}){
      mats.water.value=state.wet/100;mats.relief.value=+pbr;
      if(batch)batch.water.value=mats.water.value;
      if(state.saved)state.saved.wetness=state.wet/100;
      return place(camera,height);
    },
    dispose(){
      job?.stop();batch?.dispose();
      for(const mesh of groups)mesh?.dispose();
      stone.dispose();mats.dispose();
      shades.dispose();shades.geometry.dispose();shadeMaterial.dispose();
    }
  };
}
