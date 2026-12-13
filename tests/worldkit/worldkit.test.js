import test from 'node:test';
import assert from 'node:assert/strict';
import {createWorldDocument,readWorldDocument,writeWorldDocument,createWorldRuntime,createAssetRegistry} from '../../src/worldkit/index.js';
test('world roundtrip, runtime never mutates document',()=>{
  const doc=createWorldDocument(),json=writeWorldDocument(doc),runtime=createWorldRuntime(readWorldDocument(json));
  for(let i=0;i<120;i++)runtime.step(1/120);
  assert.ok(Math.abs(runtime.water.balance)<1e-8);
  assert.ok(runtime.water.ledger.input>0);assert.ok(runtime.water.ledger.output>0);
  assert.equal(writeWorldDocument(doc),json);
  assert.equal(runtime.sample(-5,1,0).medium,'water');
  assert.equal(runtime.sample(-5,1,99).medium,'outside');
});
test('digging refreshes physical bed and keeps finite water',()=>{
  const w=createWorldRuntime(createWorldDocument()),old=w.soil.version,stored=w.water.volume;
  assert.ok(w.dig(-5,0,.4));assert.ok(w.soil.version>old);
  assert.equal(w.water.volume,stored);
  assert.ok(Math.abs(w.water.balance)<1e-8);
});
test('invalid link and overlapping spans fail before simulation',()=>{
  const d=createWorldDocument();d.links[0].to='missing';assert.throws(()=>writeWorldDocument(d));
  const e=createWorldDocument();e.water[1].x=[-2,7];assert.throws(()=>createWorldRuntime(e));
});
test('asset registry resolves versionable ids and defaults without Three',()=>{
  const r=createAssetRegistry();r.register({id:'nature.rock',label:'Rock',category:'Nature',defaults:{seed:1,size:2},create:p=>p});
  assert.deepEqual(r.instantiate({assetId:'nature.rock',params:{seed:3}}),{seed:3,size:2});
  assert.throws(()=>r.instantiate({assetId:'missing',params:{}}));assert.equal(r.list()[0].id,'nature.rock');
});

test('ordered sculpt stamps create floating land and carve it, with legacy document compatibility',()=>{
  const d=createWorldDocument();d.sculpt=[{kind:'fill',disc:[0,3.8,.65]},{kind:'dig',disc:[0,3.8,.25]}];
  const w=createWorldRuntime(readWorldDocument(writeWorldDocument(d)));
  assert.equal(w.soil.isGround(0,3.8),false);assert.equal(w.soil.isGround(.45,3.8),true);
  delete d.sculpt;assert.equal(createWorldRuntime(d).soil.isGround(.45,3.8),false);
});
