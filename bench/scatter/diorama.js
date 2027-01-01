import {cove,coveControls,createCove,validCove} from './cove.js';
import * as T from 'three';
import {seededRandom} from '../../src/core/hash.js';
import {createEnvironment,setEnvironmentWind} from '../../src/core/environment.js';
import {createGrassTurf} from '../../src/vegetation/turf.js';
import {layout,makeRun} from '../../src/boundaries/index.js';
import {catalogue,generate} from '../botany/catalogue.js';
import {plantMaterial} from '../botany/surface.js';
import {prepare} from '../botany/studio.js';
import {createStand} from '../hedgerow/stand.js';
import {createRockBatch} from '../rocks/study/formation.js';
import basalt from '../rocks/study/Basalt-041.json' with {type:'json'};

const RADIUS=1.65;
const views={garden:'Whole scene',flowers:'Flowers',stones:'Stones'};
const settings={
  shallows:{name:'Mediterranean Shallows',tab:'Shallows',label:'Ribbon meadow · quartz strand'},
  meadow:{name:'Rose bank',label:'Dog rose · basalt · meadow flowers',shrub:'rose'},
  berries:{name:'Berry bank',label:'Firethorn · basalt · woodland edge',shrub:'fire'}
};

// One metre-scale tile. The same ground function supplies blade roots and
// the soil colour, leaving a short, dry clearing through the rock pile.
function ground(x,z,out){
  const r=Math.hypot(x,z);
  const clearing=T.MathUtils.smoothstep(Math.hypot(x+.1,(z-.24)*1.5),.35,.95);
  const edge=1-T.MathUtils.smoothstep(r,RADIUS-.12,RADIUS-.05);
  out.y=0;out.cover=(.12+.88*clearing)*edge;
  out.dry=.07+.21*(1-clearing)+.09*Math.sin(x*5+z*2);
  out.grow=(.74+.23*Math.cos(x*7-z*3))*(.4+.6*clearing);
}
function plinth(stones){
  const g=new T.CylinderGeometry(RADIUS,RADIUS-.095,.28,112,9),pos=g.attributes.position;
  const colours=[],brown=new T.Color(0x513626),lawn=new T.Color(0x50602b),shade=new T.Color(),field={};
  for(let i=0;i<pos.count;i++){
    const x=pos.getX(i),z=pos.getZ(i),y=pos.getY(i)-.14;
    const grain=.86+.19*Math.sin(x*167+z*39)*Math.cos(62*z-y*94);
    ground(x,z,field);
    const moss=T.MathUtils.smoothstep(y+.027*Math.sin(16*x+z*9),-.084,-.014);
    shade.copy(brown).lerp(lawn,moss*(.46+.54*field.cover)).multiplyScalar(grain*(1+y*1.72));
    colours.push(shade.r,shade.g,shade.b);
  }
  g.setAttribute('color',new T.Float32BufferAttribute(colours,3));
  // Carry contact shade from the settled stones into a small top grid.
  const matrix=new T.Matrix4(),spot=new T.Vector3(),scale=new T.Vector3();
  const top=new T.RingGeometry(0,RADIUS,112,30).rotateX(-Math.PI/2);
  const pts=top.attributes.position,rgb=[];
  const contacts=[];
  for(let i=0;i<stones.count;i++){
    stones.getMatrixAt(i,matrix);
    spot.setFromMatrixPosition(matrix);scale.setFromMatrixScale(matrix);
    if(spot.y<.46*scale.y)contacts.push([spot.x,spot.z,Math.max(scale.x,scale.z)*.58]);
  }
  for(let i=0;i<pts.count;i++){
    const x=pts.getX(i),z=pts.getZ(i);
    ground(x,z,field);
    let ao=1;
    for(const [a,b,r] of contacts){
      const d=((a-x)**2+(b-z)**2)/(r*r);
      if(d<2)ao*=.18+.82*T.MathUtils.smoothstep(d,.08,2);
    }
    const grain=.86+.19*Math.sin(x*13+z*9)*Math.cos(22*z);
    shade.copy(brown).lerp(lawn,.19+.76*field.cover).multiplyScalar(ao*grain);
    rgb.push(shade.r,shade.g,shade.b);
  }
  const combined=new T.BufferGeometry();
  combined.setAttribute('position',new T.Float32BufferAttribute([...pos.array,...pts.array],3));
  combined.setAttribute('color',new T.Float32BufferAttribute([...colours,...rgb],3));
  combined.setAttribute('normal',new T.Float32BufferAttribute([...g.attributes.normal.array,...top.attributes.normal.array],3));
  for(let i=0;i<pts.count;i++)combined.attributes.position.setY(i+pos.count,.14);
  const indices=g.index.array;
  const [side,,base]=g.groups;
  combined.setIndex([...indices.slice(0,side.count),...indices.slice(base.start),...Array.from(top.index.array,i=>i+pos.count)]);
  g.dispose();top.dispose();
  const mat=new T.MeshStandardMaterial({vertexColors:true,roughness:1});
  mat.onBeforeCompile=shader=>{
    shader.vertexShader='varying vec3 vSoil;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\n vSoil=position;');
    shader.fragmentShader='varying vec3 vSoil;\n'+shader.fragmentShader.replace('#include <color_fragment>',`
      #include <color_fragment>
      vec3 cell=fract(floor(vSoil*235.)*vec3(.113,.173,.159));
      cell+=dot(cell,cell.zyx+18.);
      float gravel=fract(cell.x*(cell.y+cell.z));
      float layer=sin(vSoil.y*110.+sin(vSoil.x*14.+vSoil.z*18.));
      diffuseColor.rgb*=.69+.51*gravel+.43*step(.91,gravel)+.09*layer;
    `);
  };
  const mesh=new T.Mesh(combined,mat);
  mesh.position.y=-.146;mesh.receiveShadow=true;
  return mesh;
}
function patch(kind,seed,centres,random){
  const geo=prepare(generate(kind,seed,'field')),surface=plantMaterial();
  const mesh=new T.InstancedMesh(geo,surface.mat,centres.reduce((n,c)=>n+c[2],0));
  const plant=new T.Object3D();
  let i=0;
  for(const [x,z,count,radius,scale] of centres)for(let k=0;k<count;k++){
    const angle=random()*2*Math.PI,r=Math.sqrt(random())*radius;
    plant.position.set(x+r*Math.cos(angle),0,z+r*Math.sin(angle));
    plant.rotation.y=random()*2*Math.PI;
    plant.scale.setScalar((.73+.54*random())*scale);
    plant.updateMatrix();mesh.setMatrixAt(i++,plant.matrix);
  }
  mesh.castShadow=mesh.receiveShadow=true;
  return {mesh,configure(enabled){surface.configure(catalogue[kind].profile,enabled)}};
}

export const diorama={
  title:'Diorama',items:settings,
  defaults:{kind:'meadow',view:'garden',seed:41,wind:false,quality:'field'},
  controls(s,ui){
    if(s.kind===cove.kind)return coveControls(s,ui);
    ui.row('View','view',views);
    ui.row('Detail','quality',{field:'Field',fine:'Fine'});
    ui.row('Motion','wind',{false:'Still',true:'Breeze'});
  },
  change(s,key){
    if(key==='kind'){
      s.view='garden';
      if(s.kind===cove.kind)Object.assign(s,{scope:cove.scope,mode:cove.mode,wet:cove.wet,caustics:cove.caustics,wind:true});
    }
    if(s.kind===cove.kind&&['mode','scope','wet'].includes(key))return 'update';
    if(key==='view')return 'frame';
    if(key==='wind')return 'update';
  },
  validate:s=>s.kind===cove.kind?validCove(s):Object.hasOwn(views,s.view)&&['field','fine'].includes(s.quality)&&typeof s.wind==='boolean',
  create(s){
    if(s.kind===cove.kind)return createCove(s);
    const root=new T.Group(),env=createEnvironment(),random=seededRandom(s.seed);
    const fine=s.quality==='fine';
    const stones=createRockBatch(basalt,[{x:-.1,y:-.024,z:.21,yaw:.14,scale:.43}],fine?3:2);
    const soil=plinth(stones.mesh);
    const hedge=createStand({kind:settings[s.kind].shrub,seed:s.seed,clipped:false,variants:1,fineLimit:2,
      plan:layout([makeRun('hedge',[[-.49,-.80],[.86,-.80]])])});
    const plants=[
      patch('daisy',s.seed,[[.8,.56,10,.35,1.64],[-1.01,-.2,7,.35,1.48]],random),
      patch('clover',s.seed,[[.19,1.13,13,.32,1.34],[-.99,.62,8,.28,1.4]],random),
      patch('dandelion',s.seed,[[-.63,1.03,7,.31,1.35],[1.24,-.05,4,.21,1.32]],random),
      patch('fern',s.seed,[[1.04,-.43,2,.19,1.25],[-1.05,.23,2,.17,1.15],[.39,-.47,2,.15,1.15]],random)
    ];
    root.add(soil,stones.mesh,hedge.group,...plants.map(p=>p.mesh));
    const turf=createGrassTurf({scene:root,sample:ground,seed:s.seed,height:.165,width:.005,
      rings:[{reach:18,tile:.65,density:fine?1550:1040,parts:2}],windows:[{size:20,cell:.08},{size:40,cell:.2}],
      color:0x42691f,dryColor:0x9b883e,receiveShadow:true,clumping:.23,clumpSize:.15});
    let time=0,camera;
    function move(dt){
      time+=dt;hedge.setWind(env.wind,time);
      turf.update(dt,{camera,environment:env,horizonCulling:false});
    }
    return {
      root,bounds:new T.Box3(new T.Vector3(-RADIUS,-.3,-RADIUS),new T.Vector3(RADIUS,1.76,RADIUS)),
      frame(){
        if(s.view==='flowers')return {centre:new T.Vector3(-.44,.2,1.02),dir:new T.Vector3(.05,.42,1),radius:.46};
        if(s.view==='stones')return {centre:new T.Vector3(-.1,.10,.25),dir:new T.Vector3(.29,.64,1),radius:.86};
        return {centre:new T.Vector3(0,.52,0),dir:new T.Vector3(.34,.51,1),radius:1.55,width:1.91};
      },
      get active(){return s.wind},
      animate(dt){if(camera)move(dt);return false},
      update(view){
        camera=view.camera;setEnvironmentWind(env,s.wind?3.5:0,26);move(0);
        hedge.setDetail(view.pbr);
        const shadow=hedge.update(camera,view.height,s.quality);
        let triangles=soil.geometry.index.count/3+hedge.stats.triangles+turf.stats.blades*3+stones.mesh.count*stones.mesh.geometry.index.count/3;
        let count=hedge.stats.count+stones.mesh.count;
        for(const p of plants){
          p.configure(view.pbr);
          count+=p.mesh.count;triangles+=p.mesh.count*(p.mesh.geometry.index?.count??p.mesh.geometry.attributes.position.count)/3;
        }
        return {triangles,count,draws:2+hedge.stats.draws+plants.length+Number(turf.stats.tiles>0),
          shadow,detail:true,note:turf.stats.blades.toLocaleString('en-US')+' turf blades submitted'};
      },
      dispose(){
        turf.dispose();hedge.dispose();stones.dispose();soil.geometry.dispose();soil.material.dispose();
        for(const {mesh} of plants){mesh.geometry.dispose();mesh.material.dispose();mesh.dispose()}
        root.clear();
      }
    };
  }
};
