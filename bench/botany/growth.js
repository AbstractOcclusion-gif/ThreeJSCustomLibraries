import * as T from 'three';
import {prepare} from './studio.js';

// Pack only visible organs into one non-indexed mesh. Geometry is allocated once
// for playback. The Baker reads exactly the same active prefix for a still.
const channels=['position','color','surface'];
export function growthBuffer(capacity){
  const arrays=Object.fromEntries(channels.map(key=>[key,new Float32Array(capacity*3)]));
  let count=0;
  return {
    ...arrays,
    get count(){return count},
    reset(){count=0},
    append(source,start,end){
      const offset=count*3;
      for(const key of channels)arrays[key].set(source[key].subarray(start*3,end*3),offset);
      count+=end-start;
      return offset;
    },
    snapshot(){
      return prepare(Object.fromEntries(channels.map(k=>[k,arrays[k].subarray(0,count*3)])));
    }
  };
}
export function template(model){
  return Object.fromEntries(channels.map(k=>[k,new Float32Array(model[k])]));
}
export function growthGeometry(pose){
  const geometry=new T.BufferGeometry();
  for(const key of [...channels,'normal']){
    const data=pose[key]??new Float32Array(pose.position.length);
    geometry.setAttribute(key,new T.BufferAttribute(data,3).setUsage(T.DynamicDrawUsage));
  }
  const a=new T.Vector3(),b=new T.Vector3(),c=new T.Vector3(),normal=new T.Vector3();
  function commit(){
    const {position,normal:n}=geometry.attributes;
    geometry.setDrawRange(0,pose.count);
    // computeVertexNormals visits the entire capacity, including dormant seeds.
    for(let i=0;i<pose.count;i+=3){
      a.fromBufferAttribute(position,i);
      b.fromBufferAttribute(position,i+1);
      c.fromBufferAttribute(position,i+2);
      T.Triangle.getNormal(a,b,c,normal);
      for(let j=i;j<i+3;j++)n.setXYZ(j,normal.x,normal.y,normal.z);
    }
    for(const attr of Object.values(geometry.attributes)){
      attr.clearUpdateRanges();
      attr.addUpdateRange(0,pose.count*3);
      attr.needsUpdate=true;
    }
  }
  return {geometry,commit};
}

// Retain the current pose while orbiting, relighting or switching playback speed.
export function livingMesh(growth,recipe){
  const {geometry,commit}=growthGeometry(growth.pose);
  geometry.boundingBox=growth.bounds;
  geometry.boundingSphere=growth.bounds.getBoundingSphere(new T.Sphere());
  let age;
  function update(){
    const next=growth.poseAge?.(recipe.age)??recipe.age;
    if(age===next)return false;
    age=next;
    growth.sample(age);
    commit();
    return true;
  }
  update();
  return {geometry,update,frame(dir){
    if(recipe.follow)return {dir,centre:growth.focalPoint,radius:growth.focusRadius};
    const sphere=geometry.boundingSphere;
    return {dir,centre:sphere.center,radius:sphere.radius};
  }};
}
