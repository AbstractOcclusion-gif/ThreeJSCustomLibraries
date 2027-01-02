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

test('oak forks share parent ring centres and leaf cards start on their own fork',async()=>{
  const {oakGeometry}=await import('./oak.js');
  const {oakStem}=await import('./oak-atlas.js');
  for(const seed of [1,2,3,7,17,40,41,42,99,124,800,8192]){
    const g=oakGeometry(seed),{position:p,leaf}=g.attributes;
    assert.ok(g.index.count/3<=3782);
    for(const attr of Object.values(g.attributes))assert.ok(attr.array.every(Number.isFinite));
    let index=0;
    const point=i=>new T.Vector3().fromBufferAttribute(p,i);
    // The botany sweep duplicates its UV seam. Average the unique ring.
    const tube=(rings,sides)=>Array.from({length:rings},()=>{
      const centre=new T.Vector3();
      for(let j=0;j<sides;j++)centre.add(point(index+j));
      index+=sides+1;
      return centre.divideScalar(sides);
    });
    const leader=tube(16,9),forks=[];
    function fork(root){
      const [a,b,c]=tube(3,4);
      assert.ok(a.distanceTo(root)<1e-5);
      forks.push([new T.Line3(a,b),new T.Line3(b,c)]);
    }
    for(let i=3;i<15;i++){
      const branch=tube(6,5);
      assert.ok(branch[0].distanceTo(leader[i])<1e-5);
      for(const k of [3,3,4,5])fork(branch[k]);
    }
    for(let i=0;i<4;i++)fork(leader.at(-1));
    assert.ok(leaf.getX(index-1)<0&&leaf.getX(index)>0);
    for(const path of forks)for(let k=0;k<17;k++,index+=4){
      const anchor=point(index).lerp(point(index+1),.5)
        .lerp(point(index+2).lerp(point(index+3),.5),oakStem);
      assert.ok(path.some(line=>line.closestPointToPoint(anchor,true,new T.Vector3()).distanceTo(anchor)<1e-5));
    }
    assert.equal(index,p.count);
    g.dispose();
  }
});

// Coincident centrelines alone do not catch a twig nested inside an
// open tube. Check actual triangle contact in the exported topology.
test('oak branch surfaces meet the parent wood at all 64 joints',async()=>{
  const {oakGeometry}=await import('./oak.js');
  const ray=new T.Ray(),hit=new T.Vector3();
  function crosses(face,other){
    return face.some((a,i)=>{
      const b=face[(i+1)%3];
      ray.origin.copy(a);
      ray.direction.subVectors(b,a);
      return ray.intersectTriangle(...other,false,hit)&&hit.distanceToSquared(a)<=a.distanceToSquared(b);
    });
  }
  for(const seed of [1,2,3,7,17,40,41,42,99,124,800,8192]){
    const g=oakGeometry(seed),{position,leaf}=g.attributes;
    const faces=[];
    for(let i=0;i<g.index.count&&leaf.getX(g.index.getX(i))<0;i+=3){
      faces.push(Array.from({length:3},(_,k)=>g.index.getX(i+k)));
    }
    let start=0;
    function wood(rings,sides,parent){
      const end=start+rings*(sides+1);
      const part=faces.filter(([a])=>a>=start&&a<end)
        .map(row=>row.map(i=>new T.Vector3().fromBufferAttribute(position,i)));
      if(parent)assert.ok(part.some(a=>parent.some(b=>crosses(a,b)||crosses(b,a))),
        'open joint at vertex '+start+' of seed '+seed);
      start=end;
      return part;
    }
    const trunk=wood(16,9);
    for(let i=0;i<12;i++){
      const branch=wood(6,5,trunk);
      for(let j=0;j<4;j++)wood(3,4,branch);
    }
    for(let j=0;j<4;j++)wood(3,4,trunk);
    assert.ok(leaf.getX(start)>0);
    g.dispose();
  }
});

test('paired oak maps and one draw survive Seed and recipe reload and dispose on exit',()=>{
  const recipe={...families.trees.defaults,kind:'oak'};
  const data=decode(JSON.parse(JSON.stringify(encode('trees',recipe,defaultLook))));
  const object=families.trees.create(data.recipe);
  const {geometry,material}=object.root;
  assert.equal(object.update(view).draws,1);
  assert.equal(geometry.index.count/3,5234);
  assert.equal(object.root.wood.joints.length,12);
  assert.equal(material.normalMap.channel,1);
  assert.equal(material.normalMap.colorSpace,T.NoColorSpace);
  const {data:pixels,width,height}=material.map.image;
  let coverage=0;
  for(let i=3;i<pixels.length;i+=4)coverage+=pixels[i];
  assert.ok(coverage/(width*height*255)<material.alphaTest,'no opaque last mip across a grazing card');
  const released=new Set();
  for(const item of [geometry,material,material.map,material.normalMap])item.addEventListener('dispose',()=>released.add(item));
  const next=families.trees.create({...recipe,seed:42});
  assert.notDeepEqual(next.root.geometry.attributes.position.array,geometry.attributes.position.array);
  next.dispose();object.dispose();
  assert.equal(released.size,4);
});

test('D06 accepts old tree recipes and rejects bad bark settings before rendering',()=>{
  const legacy={seed:41,kind:'oak',view:'tree'};
  const load=changes=>decode(encode('trees',{...legacy,...changes},defaultLook)).recipe;
  assert.deepEqual(load({}),legacy);
  for(const bad of [{strength:161},{strength:-1},{strength:'0'},{bark:'constructor'},{bark:null}]){
    assert.throws(()=>load(bad));
  }
  const s=load({view:'trunk',bark:'plated',strength:65});
  const tree=families.trees.create(s);
  tree.update(view);
  assert.equal(tree.root.material.normalScale.x,.65);
  tree.update({...view,pbr:false});
  assert.equal(tree.root.material.normalScale.x,0);
  tree.dispose();
});

test('D06 collars follow the trunk, leave the cards alone and close their UV seams',async()=>{
  const {finishWood}=await import('./tree-wood.js');
  const {oakGeometry}=await import('./oak.js');
  const {cedarGeometry,spruceGeometry}=await import('./cedar.js');
  const {birchGeometry}=await import('./birch.js');
  for(const grow of [oakGeometry,cedarGeometry,spruceGeometry,birchGeometry]){
    for(const seed of [1,2,3,7,17,40,41,42,99,124,800,8192]){
      const detail={limbs:[]},g=grow(seed,detail);
      const cards=geometry=>{
        const {position,leaf}=geometry.attributes;
        return position.array.filter((_,i)=>leaf.getX(Math.floor(i/3))>0);
      };
      const before=cards(g);
      const {joints,joint}=finishWood(g,detail.trunk,detail.limbs);
      assert.deepEqual(cards(g),before);
      assert.ok(joint&&joints.length>=detail.limbs.length-1);
      if(seed===41||grow===birchGeometry)assert.equal(joints.length,detail.limbs.length);
      assert.ok(g.index.count/3<11000);
      for(const attr of Object.values(g.attributes))assert.ok(attr.array.every(Number.isFinite));
      const {position,normal,uv1,collar}=g.attributes;
      const read=(attr,i)=>new T.Vector3().fromBufferAttribute(attr,i);
      for(const {rows,axis} of joints){
        for(const [k,row] of rows.entries()){
          const a=row[0],b=row.at(-1);
          assert.ok(read(position,a).distanceTo(read(position,b))<1e-5);
          assert.ok(read(normal,a).dot(read(normal,b))>.999);
          assert.equal(uv1.getX(a),0);assert.equal(uv1.getX(b),1);
          for(const i of row){
            assert.ok(Math.abs(read(normal,i).length()-1)<1e-5);
            if(k===0)assert.equal(collar.getZ(i),1);
            if(k===2)assert.equal(collar.getZ(i),0);
          }
        }
        for(const [j,i] of rows[0].entries()){
          const neck=read(position,rows[2][j]);
          assert.ok(neck.sub(read(position,i)).dot(axis)>0);
        }
      }
      g.dispose();
    }
  }
});

test('D07 birch places each hanging shoot on a bough and every leaf spray on its shoot',async()=>{
  const {birchGeometry}=await import('./birch.js');
  const {shootStem}=await import('./broadleaf-atlas.js');
  for(const seed of [1,3,41,42]){
    const detail={limbs:[]},g=birchGeometry(seed,detail);
    const {position,leaf}=g.attributes,point=i=>new T.Vector3().fromBufferAttribute(position,i);
    let cursor=0;
    function sweep(sides,count){
      return Array.from({length:count},()=>{
        const centre=new T.Vector3();
        for(let i=0;i<sides;i++)centre.add(point(cursor++));
        cursor++; // repeated UV edge
        return centre.divideScalar(sides);
      });
    }
    const leader=sweep(detail.trunk.sides,detail.trunk.count),shoots=[];
    function checkShoot(parent){
      const [a,b,c]=sweep(4,3);
      assert.ok(a.distanceTo(parent)<1e-5);
      shoots.push([new T.Line3(a,b),new T.Line3(b,c)]);
    }
    for(const limb of detail.limbs){
      assert.equal(cursor,limb.start);
      const bough=sweep(limb.sides,limb.count);
      assert.ok(leader.some(p=>p.distanceTo(bough[0])<1e-5));
      for(const ring of [2,2,3,3,4,5])checkShoot(bough[ring]);
    }
    for(let i=0;i<5;i++)checkShoot(leader.at(-1));
    assert.equal(leaf.getX(cursor),1);
    for(const lines of shoots)for(let k=0;k<11;k++,cursor+=4){
      const anchor=point(cursor).lerp(point(cursor+1),.5)
        .lerp(point(cursor+2).lerp(point(cursor+3),.5),shootStem);
      assert.ok(lines.some(line=>line.closestPointToPoint(anchor,true,new T.Vector3()).distanceTo(anchor)<1e-5));
    }
    assert.equal(cursor,position.count);
    g.dispose();
  }
});

test('silver birch keeps its paper bark through recipe reload, seed changes and disposal',()=>{
  const recipe={...families.trees.defaults,kind:'birch',view:'fork'};
  const data=decode(JSON.parse(JSON.stringify(encode('trees',recipe,defaultLook))));
  const tree=families.trees.create(data.recipe),stats=tree.update(view);
  assert.equal(stats.draws,1);
  assert.equal(stats.note,'Paper bark');
  assert.equal(stats.triangles,9748);
  assert.equal(tree.root.wood.joints.length,22);
  assert.ok(tree.frame().distance>0);
  const {map,normalMap}=tree.root.material;
  const next=families.trees.create({...recipe,seed:42});
  assert.equal(normalMap.image.data,next.root.material.normalMap.image.data);
  assert.notEqual(normalMap,next.root.material.normalMap);
  assert.ok(normalMap.image.data.some((v,i)=>i%4===0&&Math.abs(v-128)>35));
  const released=new Set();
  for(const item of [map,normalMap])item.addEventListener('dispose',()=>released.add(item));
  tree.dispose();
  assert.equal(released.size,2);
  assert.equal(next.update(view).draws,1);
  next.dispose();
});
