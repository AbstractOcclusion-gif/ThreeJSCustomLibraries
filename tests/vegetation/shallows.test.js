import test from 'node:test';
import assert from 'node:assert/strict';
import {Matrix4,Vector3,Raycaster} from 'three';
import {cove} from '../../bench/scatter/cove.js';
import {diorama} from '../../bench/scatter/diorama.js';
import {encode,decode,defaultLook} from '../../bench/scatter/library.js';

for(const quality of ['field','fine'])test('cove attachments, stable scopes and map eviction in '+quality,()=>{
  const s=decode(encode('diorama',{...cove,quality},defaultLook)).recipe;
  const obj=diorama.create(s),targets=new Set();
  let active;
  const renderer={getRenderTarget:()=>active,setRenderTarget:t=>active=t,render(){
    const t=active;targets.add(t);t.addEventListener('dispose',()=>targets.delete(t));
  }};
  const sample=override=>obj.update({renderer,pbr:true,distance:4,override});
  const all=sample('live');
  const [, ,slabs,,,grass,lettuce,fans]=obj.root.children;
  assert.equal(all.draws,8);assert.ok(grass.count>1);
  const down=new Raycaster(new Vector3(),new Vector3(0,-1,0)),m=new Matrix4();
  for(const mesh of [lettuce,fans])for(let i=0;i<mesh.count;i++){
    mesh.getMatrixAt(i,m);
    const p=new Vector3().setFromMatrixPosition(m);
    down.ray.origin.set(p.x,1,p.z);
    const [hit]=down.intersectObject(slabs,false);
    assert.ok(hit&&hit.point.y>=p.y&&hit.point.y-p.y<.01);
  }
  for(const view of ['garden','blades','folds','quartz']){
    s.view=view;
    assert.ok(obj.frame().centre.toArray().every(Number.isFinite));
  }
  const transforms=obj.root.children.slice(2).map(mesh=>mesh.instanceMatrix.array.slice());
  const parts=['plants','rocks','ground'].map(scope=>{
    s.scope=scope;
    const live=sample('live'),baked=sample('baked');
    assert.equal(baked.draws,live.draws);
    assert.equal(baked.triangles,live.triangles);
    assert.ok(baked.activeBytes>0);
    assert.equal(live.activeBytes,0);
    return live;
  });
  assert.equal(parts.reduce((n,p)=>p.triangles+n,0),all.triangles);
  assert.equal(targets.size,7);
  for(const [i,mesh] of obj.root.children.slice(2).entries())assert.deepEqual(mesh.instanceMatrix.array,transforms[i]);
  obj.dispose();assert.equal(targets.size,0);
});

test('both banks and the cove can share a diorama session',()=>{
  const s={...diorama.defaults};
  for(const kind of ['shallows','berries','meadow','shallows']){
    s.kind=kind;diorama.change(s,'kind');
    assert.ok(diorama.validate(s));assert.equal(s.view,'garden');
    const obj=diorama.create(s);
    assert.ok(obj.frame().centre);obj.dispose();
  }
  for(const change of [{wet:-1},{scope:'grass'},{mode:'other'},{view:'stones'},{quality:'auto'}])
    assert.equal(diorama.validate({...cove,...change}),false);
});
