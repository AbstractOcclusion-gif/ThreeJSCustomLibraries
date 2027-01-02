import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {families,decode,encode,defaultLook} from './library.js';

const camera=new T.PerspectiveCamera(33,1.3,.001,200);
camera.position.set(1,2,4);camera.lookAt(0,.6,0);
const view={camera,height:500,pbr:true};
for(const [id,family] of Object.entries(families))test(id+' survives a shared recipe round trip and releases its model',()=>{
  const data=encode(id,structuredClone(family.defaults),{...defaultLook,light:'sunset'});
  const loaded=decode(JSON.parse(JSON.stringify(data)));
  assert.equal(loaded.look.light,'sunset');
  assert.deepEqual(loaded.recipe,data.recipe);
  const object=family.create(loaded.recipe,()=>{});
  const stats=object.update(view);
  assert.ok(stats.count>0&&stats.triangles>0&&stats.draws>0);
  assert.ok(object.frame().centre.toArray().every(Number.isFinite));
  const owned=new Set();
  object.root.traverse(node=>{if(node.geometry)owned.add(node.geometry)});
  for(const g of owned)g.addEventListener('dispose',()=>owned.delete(g));
  object.dispose();assert.equal(owned.size,0);
});

test('legacy saved groups and hedge layouts load with no active simulation',()=>{
  const rock=decode(families.rocks.defaults.saved);
  assert.equal(rock.recipe.saved.rocks.length,36);
  const group=families.rocks.create(rock.recipe,()=>{});
  assert.equal(group.busy,false);group.dispose();
  const shrub=decode({...families.hedges.defaults,schema:'three-kit/hedgerow',version:1});
  assert.equal(shrub.family,'hedges');
  assert.equal(shrub.recipe.kind,'rose');
});
test('bad files are rejected before creating meshes',()=>{
  const data=encode('plants',families.plants.defaults,defaultLook);
  for(const bad of [{version:9},{look:{}},{family:'__proto__'},{recipe:{...data.recipe,kind:'missing'}},
    {recipe:{...data.recipe,seed:-1}},{recipe:{...data.recipe,quality:'old',view:'clock'}}]){
    assert.throws(()=>decode({...data,...bad}));
  }
});

for(const [kind,expected] of [['cedarGeometry',[48,2023]],['spruceGeometry',[53,1780]]]){
test(kind+' seats wood inside the taper and every needle card on its stem', async()=>{
  const geometry=(await import('./cedar.js'))[kind];
  const vec=()=>new T.Vector3(),a=vec(),b=vec(),anchor=vec(),closest=vec();
  const stride=6; // pentagonal ring and UV seam
  for(const seed of [1,2,3,7,17,40,41,42,99,124,800,8192]){
    const g=geometry(seed),{position:p,leaf}=g.attributes;
    const trunk=p.count-2*stride;
    const bottom=p.getY(trunk),top=p.getY(trunk+1);
    const low=p.getX(trunk),high=p.getX(trunk+1);
    const centre=start=>{
      const c=vec();
      for(let j=0;j<stride-1;j++)c.add(a.fromBufferAttribute(p,start+j));
      return c.divideScalar(stride-1);
    };
    let path=[new T.Line3(new T.Vector3(0,bottom,0),new T.Vector3(0,top,0))],limbs=0,cards=0;
    for(let i=0;i<trunk;){
      if(leaf.getX(i)<0){
        for(let j=i;j<i+stride;j++){
          const v=a.fromBufferAttribute(p,j),r=T.MathUtils.lerp(low,high,(v.y-bottom)/(top-bottom));
          assert.ok(v.y>bottom&&v.y<top&&Math.hypot(v.x,v.z)<r*Math.cos(Math.PI/(stride-1)), 'seat '+seed);
        }
        const start=centre(i),bend=centre(i+stride),tip=centre(i+2*stride);
        path=[new T.Line3(start,bend),new T.Line3(bend,tip)];
        i+=3*stride;limbs++;
      }else{
        a.fromBufferAttribute(p,i).lerp(b.fromBufferAttribute(p,i+1),.5);
        b.fromBufferAttribute(p,i+2).lerp(closest.fromBufferAttribute(p,i+3),.5);
        anchor.lerpVectors(a,b,.034);
        assert.ok(path.some(line=>line.closestPointToPoint(anchor,true,closest).distanceTo(anchor)<1e-5),'spray '+seed);
        i+=4;cards++;
      }
    }
    assert.ok(limbs>35&&cards>1500);
    if(seed===41)assert.deepEqual([limbs,cards],expected);
    g.dispose();
  }
});
}
