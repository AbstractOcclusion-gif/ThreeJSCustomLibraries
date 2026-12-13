// Bench adapters: existing procedural generators plus a decorative bridge prefab.
import * as THREE from 'three';
import {createRocks,ROCK_DEFAULTS,ROCK_PROFILES} from '../../src/rocks/index.js';
import {LeavedTrees} from '../../src/trees/index.js';
import {createAssetRegistry} from '../../src/worldkit/index.js';
import {seededRandom} from '../../src/core/hash.js';
import {createImportedLibrary} from './imported-library.js';
const choices=values=>values.map(v=>[v,v]);
const SIZE={key:'size',label:'Size multiplier',min:.25,max:3,step:.05};
const SEED={key:'seed',label:'Seed',min:0,max:65535,step:1};
const LOOK=Object.freeze({rock:0x858573,wood:0x91623d,rail:0x63442e,planks:12});
function validate(p){if(!Number.isFinite(p.size)||p.size<.25||p.size>3||!Number.isSafeInteger(p.seed)||p.seed<0||p.seed>65535)throw Error('Asset size or seed out of range');}
export function createWorldLibrary(stage) {
  const registry=createAssetRegistry(),rock=new THREE.MeshStandardMaterial({color:LOOK.rock,roughness:.9}),wood=new THREE.MeshStandardMaterial({color:LOOK.wood,roughness:.85}),rail=new THREE.MeshStandardMaterial({color:LOOK.rail,roughness:.9});
  registry.register({id:'nature.rock',label:'Procedural rock',category:'Nature',defaults:{...ROCK_DEFAULTS,environment:'woodland',mode:'boulder',size:.7},fields:[{key:'environment',label:'Environment',choices:choices(Object.keys(ROCK_PROFILES))},{key:'mode',label:'Mode',choices:choices(['stone','boulder','scatter','cliff'])},SIZE,SEED],create:p=>{validate(p);return createRocks({...p,material:rock});}});
  for(const kind of ['tree','bush'])registry.register({id:'nature.'+kind,label:kind==='tree'?'Leaved tree':'Leaved bush',category:'Nature',defaults:{size:1,seed:1},fields:[SIZE,SEED],create:p=>{
    validate(p);const group=new THREE.Group(),trees=new LeavedTrees({scene:group,profile:kind});
    trees.setEnvironment(stage.environment);trees.place([{x:0,y:0,z:0,r:p.size,h:p.size,variant:p.seed%trees.profile.variants,yaw:p.seed*.618}],1);
    return {group,update:dt=>trees.update(dt),dispose(){group.removeFromParent();trees.dispose();}};
  }});
  registry.register({id:'structure.wood-bridge',label:'Wood bridge',category:'Structures',defaults:{size:1,seed:1},fields:[SIZE],create:p=>{
    validate(p);const group=new THREE.Group(),length=3*p.size,width=1.2,plank=new THREE.BoxGeometry(length/LOOK.planks*.92,.12,width),post=new THREE.BoxGeometry(.11,.7,.11),beam=new THREE.BoxGeometry(length,.11,.11);
    for(let i=0;i<LOOK.planks;i++){const mesh=new THREE.Mesh(plank,wood);mesh.position.x=(i+.5)/LOOK.planks*length-length/2;group.add(mesh);}
    for(const z of [-width/2,width/2]){for(const x of [-length/2,0,length/2]){const mesh=new THREE.Mesh(post,rail);mesh.position.set(x,.35,z);group.add(mesh);}const mesh=new THREE.Mesh(beam,rail);mesh.position.set(0,.66,z);group.add(mesh);}
    return {group,platforms:[{center:[0,0,0],half:[length/2,.06,width/2]}],dispose(){group.removeFromParent();plank.dispose();post.dispose();beam.dispose();}};
  }});
  const stem=new THREE.MeshStandardMaterial({color:0xe9d2a3,roughness:.7}),cap=new THREE.MeshStandardMaterial({color:0xc96b45,roughness:.55}),rootMaterial=new THREE.MeshStandardMaterial({color:0x735037,roughness:.88});
  registry.register({id:'nature.mushrooms',label:'Mushroom cluster',category:'Nature',defaults:{size:1,seed:1},fields:[SIZE,SEED],create:p=>{
    validate(p);const random=seededRandom(p.seed),group=new THREE.Group(),geometries=[];
    for(let i=0;i<5;i++){const h=(.3+random()*.5)*p.size,r=h*.4,x=(random()-.5)*p.size,z=(random()-.5)*p.size;
      const stalk=new THREE.CylinderGeometry(r*.2,r*.27,h,8),crown=new THREE.SphereGeometry(r,12,8,0,Math.PI*2,0,Math.PI*.57);geometries.push(stalk,crown);
      const a=new THREE.Mesh(stalk,stem),b=new THREE.Mesh(crown,cap);a.position.set(x,h/2,z);b.position.set(x,h,z);b.scale.y=.68;group.add(a,b);
    }return {group,dispose(){group.removeFromParent();for(const g of geometries)g.dispose();}};
  }});
  registry.register({id:'nature.root',label:'Curved roots',category:'Nature',defaults:{size:1,seed:1},fields:[SIZE,SEED],create:p=>{
    validate(p);const random=seededRandom(p.seed),group=new THREE.Group(),geometries=[];
    for(let i=0;i<4;i++){const sign=i%2?1:-1,length=(.7+random()*1.5)*p.size;
      const curve=new THREE.CatmullRomCurve3([new THREE.Vector3(0,.35*p.size,0),new THREE.Vector3(sign*length*.4,.12*p.size,(random()-.5)*p.size),new THREE.Vector3(sign*length,-.2*p.size,(random()-.5)*p.size)]);
      const geometry=new THREE.TubeGeometry(curve,12,(.055+random()*.05)*p.size,7,false);geometries.push(geometry);group.add(new THREE.Mesh(geometry,rootMaterial));
    }return {group,dispose(){group.removeFromParent();for(const g of geometries)g.dispose();}};
  }});
  const imported=createImportedLibrary(registry);
  return {registry,prepare:imported.prepare,dispose(){imported.dispose();rock.dispose();wood.dispose();rail.dispose();stem.dispose();cap.dispose();rootMaterial.dispose();}};
}
