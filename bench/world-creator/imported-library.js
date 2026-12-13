import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {MODEL_LIMITS,inspectGLB,validateEmbeddedModels} from '../../src/worldkit/index.js';
const FIELD={key:'size',label:'Size multiplier',min:.05,max:10,step:.05};
export function encodeModel(buffer,label,id){
  inspectGLB(buffer);const bytes=new Uint8Array(buffer);let binary='';
  for(let i=0;i<bytes.length;i+=16384)binary+=String.fromCharCode(...bytes.subarray(i,i+16384));
  return {id,label:label.slice(0,120),base64:btoa(binary)};
}
function disposeModel(scene){
  const geometries=new Set(),materials=new Set(),textures=new Set();
  scene.traverse(o=>{if(o.geometry)geometries.add(o.geometry);for(const m of [].concat(o.material??[])){materials.add(m);for(const v of Object.values(m))if(v?.isTexture)textures.add(v);}});
  for(const g of geometries)g.dispose();for(const m of materials)m.dispose();for(const t of textures){t.dispose();if(typeof ImageBitmap!=='undefined'&&t.image instanceof ImageBitmap)t.image.close();}
}
export function createImportedLibrary(registry){
  const cache=new Map();let total=0,disposed=false;
  async function prepare(models=[]){
    validateEmbeddedModels(models);
    for(const entry of models){
      if(disposed)throw Error('Library closed');
      if(cache.has(entry.id)){if(cache.get(entry.id).base64!==entry.base64)throw Error('Conflicting imported model ID');continue;}
      const bytes=Uint8Array.from(atob(entry.base64),c=>c.charCodeAt(0)),buffer=bytes.buffer;
      if(total+bytes.length>MODEL_LIMITS.sessionBytes)throw Error('Imported model session budget reached; export and reopen the editor');
      inspectGLB(buffer);
      const manager=new THREE.LoadingManager();manager.setURLModifier(url=>{if(!/^(blob:|data:)/i.test(url))throw Error('External model resources are disabled');return url;});
      const gltf=await new GLTFLoader(manager).parseAsync(buffer,'');
      if(disposed){disposeModel(gltf.scene);throw Error('Library closed');}
      const source=gltf.scene;source.updateMatrixWorld(true);
      const box=new THREE.Box3().setFromObject(source),center=box.getCenter(new THREE.Vector3()),size=box.getSize(new THREE.Vector3());
      if(box.isEmpty()||![...center.toArray(),...size.toArray()].every(Number.isFinite)||size.length()===0){disposeModel(source);throw Error('GLB has no finite visible geometry');}
      // Shared geometry/materials stay owned by the cache. Instances only own transforms.
      const normalization=1/Math.max(size.x,size.y,size.z);
      registry.register({id:entry.id,label:entry.label,category:'Imported',defaults:{size:1},fields:[FIELD],create:p=>{
        if(!Number.isFinite(p.size)||p.size<.05||p.size>10)throw Error('Invalid imported model scale');
        const group=new THREE.Group(),pivot=new THREE.Group();pivot.scale.setScalar(normalization*p.size);
        const clone=source.clone(true);clone.position.sub(new THREE.Vector3(center.x,box.min.y,center.z));pivot.add(clone);group.add(pivot);
        return {group,dispose(){group.removeFromParent();group.clear();}};
      }});
      cache.set(entry.id,{base64:entry.base64,source});total+=bytes.length;
    }
  }
  return {prepare,dispose(){disposed=true;for(const m of cache.values())disposeModel(m.source);cache.clear();}};
}
