import * as T from 'three';
import {HEDGE_DEFAULTS,layout,makeRun,validateLayout,walkRun} from '../../src/boundaries/index.js';
import {hash2} from '../../src/core/hash.js';
import {plantMaterial} from '../botany/surface.js';
import {species} from './shoot.js';
import {crown} from './crown.js';

const {spacingM,heightM,widthM,tintJitter}=HEDGE_DEFAULTS;
const MAX_FIELD=10,FIELD_PX=54,FINE_PX=285,VARIANTS=2;
const up=new T.Vector3(0,1,0);
export function runs(view){
  const n=10,length=(n-.5)*spacingM;
  const lines={
    hedge:[[[-length/2,0],[length/2,0]]],
    corner:[[[-3,1],[1,1],[1,-3]]],
    garden:Array.from({length:n},(_,i)=>{
      const z=2*widthM*(i-(n-1)/2);
      return [[-length/2,z],[length/2,z]];
    })
  };
  return layout((lines[view]??[]).map(points=>makeRun('hedge',points)));
}
export function roots(plan,clipped){
  const out=[];
  for(const run of validateLayout(plan,{kinds:['hedge']})){
    walkRun(run.points,spacingM,({x,z,yaw})=>{
      const jitter=hash2(x,z,27)-.5;
      out.push({x,z,yaw:yaw+(clipped?0:jitter*.98),
        height:clipped?1:1+.24*jitter,tint:1+tintJitter*(2*hash2(x,z,21)-1)});
    });
  }
  if(!out.length)out.push({x:0,z:0,yaw:0,height:1,tint:1});
  return out;
}

// Add one common displacement to the lit and depth passes. Every vertex
// on a junction follows the same wave, including the adjoining branch.
function breeze(material,time){
  const original=material.onBeforeCompile,cache=material.customProgramCacheKey();
  material.customProgramCacheKey=()=>cache+'-hedgerow';
  material.onBeforeCompile=(shader,renderer)=>{
    original.call(material,shader,renderer);
    shader.uniforms.bushWind=time;
    shader.vertexShader='uniform vec3 bushWind;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      vec3 point=(instanceMatrix*vec4(position,1.)).xyz;
      float sway=max(0.,position.y);
      float wave=sin(bushWind.z*1.3+point.x*.8+point.z*.6);
      float flutter=sin(bushWind.z*3.1+dot(point,vec3(7.,9.,5.)));
      vec2 bend=bushWind.xy*sway*(.004*wave+.00088*flutter);
      transformed += transpose(mat3(instanceMatrix))*vec3(bend.x,0.,bend.y);`);
  };
}

// A tile owns its templates. No object or draw is allocated per bush.
export function createStand({kind,seed,clipped,plan,sampleGround=()=>0}){
  const items=roots(plan,clipped),group=new T.Group(),batches=new Map(),bounds=new T.Box3();
  const fine=plantMaterial();
  const plain=new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide});
  // The cheap tier gets a stable, object-space stipple. Fade subpixel
  // mottling before it starts sparkling during a camera move.
  const distant=plain.clone();
  distant.onBeforeCompile=shader=>{
    shader.vertexShader='varying vec3 vShrub;\n'+shader.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\n vShrub=position;');
    shader.fragmentShader='varying vec3 vShrub;\n'+shader.fragmentShader.replace('#include <color_fragment>',`
      #include <color_fragment>
      vec3 cell=vShrub*14.;
      float amount=1.-smoothstep(.6,2.,length(fwidth(cell)));
      vec3 h=fract(floor(cell)*vec3(.1031,.11369,.13787));
      h+=dot(h,h.yzx+19.19);
      float leaf=fract((h.x+h.y)*h.z);
      diffuseColor.rgb*=mix(1.,.51+leaf,amount);
    `);
  };
  const depth=new T.MeshDepthMaterial({depthPacking:T.RGBADepthPacking,side:T.DoubleSide});
  const wind={value:new T.Vector3()};
  for(const mat of [fine.mat,plain,distant,depth])breeze(mat,wind);
  for(const [i,s] of items.entries()){
    const y=sampleGround(s.x,s.z);
    s.variant=i%VARIANTS;s.center=new T.Vector3(s.x,y+heightM*s.height*.5,s.z);
    s.transform=new T.Matrix4().compose(new T.Vector3(s.x,y,s.z),new T.Quaternion().setFromAxisAngle(up,s.yaw),new T.Vector3(1,s.height,1));
    s.sphere=new T.Sphere(s.center,1.21*s.height);
    s.colour=new T.Color().setScalar(s.tint);
    bounds.expandByPoint(s.center);
  }
  bounds.expandByVector(new T.Vector3(.84,.9,.84));
  function batch(level,variant){
    const key=level+variant;
    if(!batches.has(key)){
      const g=crown(kind,seed+variant,clipped,level);
      const mesh=new T.InstancedMesh(g,level==='fine'?fine.mat:level==='far'?distant:plain,items.length);
      mesh.name=key;mesh.customDepthMaterial=depth;mesh.castShadow=mesh.receiveShadow=true;
      mesh.frustumCulled=false;mesh.visible=false;mesh.count=0;
      group.add(mesh);batches.set(key,mesh);
    }
    return batches.get(key);
  }
  const visible=[],projected=new T.Vector3(),clip=new T.Matrix4(),frustum=new T.Frustum();
  const stats={count:0,triangles:0,draws:0,far:0,field:0,fine:0};
  function update(camera,viewport,quality){
    camera.updateMatrixWorld();
    frustum.setFromProjectionMatrix(clip.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
    visible.length=0;
    for(const s of items){
      s.next=null;
      if(!frustum.intersectsSphere(s.sphere))continue;
      projected.copy(s.center).applyMatrix4(camera.matrixWorldInverse);
      const px=heightM*s.height*viewport*camera.projectionMatrix.elements[5]/(2*Math.max(.05,-projected.z));
      s.score=px/(1+.24*Math.hypot(projected.x,projected.y));
      s.pixels=px;
      visible.push(s);
    }
    visible.sort((a,b)=>b.score-a.score);
    for(const [i,s] of visible.entries()){
      const auto=quality==='auto';
      const near=quality==='fine'||(auto&&s.pixels>FINE_PX);
      const medium=quality!=='far'&&(!auto||s.pixels>FIELD_PX);
      s.next=i===0&&near?'fine':i<MAX_FIELD&&medium?'field':'far';
    }
    if(!items.some(s=>s.next!==s.level))return false;
    for(const mesh of batches.values()){mesh.count=0;mesh.visible=false}
    stats.triangles=stats.draws=stats.far=stats.field=stats.fine=0;
    stats.count=visible.length;
    for(const s of items){
      s.level=s.next;
      if(!s.level)continue;
      const mesh=batch(s.level,s.variant);
      mesh.setMatrixAt(mesh.count,s.transform);mesh.setColorAt(mesh.count++,s.colour);
      stats[s.level]++;stats.triangles+=mesh.geometry.index.count/3;
    }
    for(const mesh of batches.values())if(mesh.count){
      mesh.visible=true;mesh.instanceMatrix.needsUpdate=mesh.instanceColor.needsUpdate=true;
      stats.draws++;
    }
    return true;
  }
  return {group,bounds,stats,update,
    sprig(){return new T.Vector3().fromArray(batch('fine',0).geometry.userData.focus)},
    setDetail(enabled){fine.configure(species[kind].optics,enabled)},
    setWind({x,z},time){wind.value.set(x,z,time)},
    dispose(){
      group.removeFromParent();
      for(const mesh of batches.values()){mesh.geometry.dispose();mesh.dispose()}
      group.clear();batches.clear();plain.dispose();distant.dispose();fine.mat.dispose();depth.dispose();
    }
  };
}
