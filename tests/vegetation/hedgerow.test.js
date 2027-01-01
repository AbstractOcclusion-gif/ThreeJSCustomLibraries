import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {crown} from '../../bench/hedgerow/crown.js';
import {species} from '../../bench/hedgerow/shoot.js';
import {createStand,roots,runs} from '../../bench/hedgerow/stand.js';

for(const kind of Object.keys(species))test(kind+' keeps one inspection target across detail levels',()=>{
  let focus,count=0;
  for(const level of ['far','field','fine']){
    const g=crown(kind,41,kind==='box',level);
    const n=g.attributes.position.count;
    for(const attr of Object.values(g.attributes)){
      assert.equal(attr.count,n);
      assert.ok(attr.array.every(Number.isFinite));
    }
    assert.ok(g.index.array.every(i=>i<n));
    assert.ok(g.index.count>count);
    count=g.index.count;
    if(focus)assert.deepEqual(g.userData.focus,focus);
    focus=g.userData.focus;
    assert.ok(g.boundingBox.containsPoint(new T.Vector3(...focus)));
    g.dispose();
  }
});
test('saved boundary routes reproduce all 100 placements and use the ground sampler',()=>{
  const plan=runs('garden'),list=roots(plan,false);
  assert.equal(list.length,100);
  assert.deepEqual(roots(JSON.parse(JSON.stringify(plan)),false),list);
  assert.equal(roots(runs('hedge'),true).length,10);
  assert.equal(roots(runs('corner'),false).length,9);
  const a=crown('rose',41,false,'field'),b=crown('rose',41,false,'field'),c=crown('rose',42,false,'field');
  assert.deepEqual(a.attributes.position.array,b.attributes.position.array);
  assert.notDeepEqual(a.attributes.position.array,c.attributes.position.array);
  a.dispose();b.dispose();c.dispose();
  const options={kind:'rose',seed:41,clipped:false,plan};
  const stand=createStand({...options,sampleGround:()=>2});
  const camera=new T.PerspectiveCamera(33,1,.005,300);
  camera.position.set(0,40,40);camera.lookAt(0,2,0);
  assert.ok(stand.update(camera,480,'auto'));
  assert.equal(stand.stats.count,100);
  assert.equal(stand.stats.far,100);
  assert.equal(stand.stats.draws,2);
  assert.ok(stand.stats.triangles<80000);
  const m=new T.Matrix4();
  for(const mesh of stand.group.children){
    mesh.getMatrixAt(0,m);
    assert.equal(m.elements[13],2);
  }
  assert.equal(stand.update(camera,480,'auto'),false);
  stand.update(camera,480,'fine');
  assert.equal(stand.stats.fine,1);
  assert.ok(stand.stats.field<=10);
  assert.equal(stand.stats.fine+stand.stats.field+stand.stats.far,100);
  camera.lookAt(0,80,80);stand.update(camera,480,'auto');
  assert.equal(stand.stats.draws,0);
  let disposed=0;
  const count=stand.group.children.length;
  for(const mesh of stand.group.children)mesh.geometry.addEventListener('dispose',()=>disposed++);
  stand.dispose();assert.equal(disposed,count);
  assert.equal(stand.group.children.length,0);
});
