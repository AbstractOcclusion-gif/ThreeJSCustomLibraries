import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {PlaneGeometry, BufferAttribute} from 'three';
import {features} from '../../bench/demo-earth/france/vectors.js';
import {tile, GRID, SIDE, heights} from '../../bench/demo-earth/france/grid.js';
import {rasterWays} from '../../bench/demo-earth/france/ways.js';
import {CELLS, BASE_VERTICES, MAX_EXTRA} from '../../bench/demo-earth/france/road-mesh.js';
import {gradePage} from '../../bench/demo-earth/france/road-grade.js';
import {interpolateEdges, roadOffset, roadSurfaces} from '../../bench/demo-earth/france/road-surface.js';
import {terrainBounds, selectTerrain} from '../../bench/demo-earth/france/visibility.js';

const span = 448;
const dry = () => new Uint8Array(256*256*4).fill(255);
function hillside(base=280) {
  return heights(Float32Array.from({length:SIDE**2},(_,i)=>
    base + (.06*(i%SIDE)+.12*Math.floor(i/SIDE))*span/GRID).buffer);
}
function input(kind=0,width=8) {
  return {span, scale:2,ox:0,oy:0,dem:hillside(),ways:dry(),lines:[0,.25,.5,.25,width,kind]};
}
function terrain() {
  const g=new PlaneGeometry(1,1,CELLS+2,CELLS+2);
  for (const [k,n] of [['initialHeight',3],['metres',1],['bedDrop',1]])
    g.setAttribute(k,new BufferAttribute(new Float32Array(BASE_VERTICES*n),n));
  for (let k=0;k<BASE_VERTICES;k++)
    g.attributes.uv.setXY(k, (k%(CELLS+3)-1)/CELLS, (Math.floor(k/(CELLS+3))-1)/CELLS);
  terrainBounds(g,CELLS);
  return g;
}
function sample(result) {
  const uv = new BufferAttribute(new Float32Array(result.grade.length/3*2),2);
  uv.array.set(terrain().attributes.uv.array);
  interpolateEdges(uv,result.pairs);
  const view = {land:{geometry:{attributes:{uv},userData:{road:result}}},uniforms:{roadBlend:{value:1}}};
  return (x,y)=>roadOffset(view,x/span,y/span);
}

test('Benching removes crossfall, keeps the uphill grade and eases off at the shoulder',()=>{
  const delta=sample(gradePage(input()));
  const road=(x,y)=>280+x*.06+y*.12+delta(x,y);
  assert.ok(Math.abs((road(336,224)-road(112,224))-.06*224)<.001);
  assert.ok(Math.abs(road(224,227.5)-road(224,220.5))<.055);
  assert.ok(Math.abs(delta(224,224)+.105)<.001);
  assert.equal(delta(224,238),0);
  assert.equal(delta(0,224),0);
  assert.equal(delta(448,224),0);
  assert.ok(delta(224,220.5)>0 && delta(224,227.5)<0);
});
test('Footpaths receive less cut than tracks. A junction does not compound excavation',()=>{
  const foot=sample(gradePage(input(1,2))),track=sample(gradePage(input(2,3.5)));
  assert.ok(foot(224,224)>track(224,224) && foot(224,224)<0);
  const options=input();
  options.lines.push(.25,0,.25,.5,8,0);
  const delta=sample(gradePage(options));
  assert.ok(Math.abs(delta(224,224)+.105)<.001);
});
test('Water, missing data and low coastal ground veto the cut independently of paint',()=>{
  const o=input();
  for(let i=0;i<256*256;i++)if(i%256>=60 && i%256<68)o.ways[4*i+1]=100;
  const delta=sample(gradePage(o));
  assert.equal(delta(224,224),0);
  assert.ok(delta(112,224)<0);
  o.dem.valid.fill(0);
  assert.ok(!gradePage(o).grade);
  o.dem=heights(new Float32Array(SIDE*SIDE).fill(1.5).buffer);
  assert.ok(!gradePage(o).grade);
});
test('Only eligible at-grade ways reach the cut pass. Stairs keep their paint',()=>{
  function strokes(o,osm) {
    const layer={length:1,feature:()=>({properties:o,extent:100,type:2,loadGeometry:()=>[[{x:0,y:52},{x:100,y:52}]]})};
    const lines=[];
    const paint=rasterWays({[osm?'transportation':'troncon_de_route']:layer},900,osm,lines);
    return {paint,lines};
  }
  assert.ok(strokes({nature:'Escalier'},false).paint);
  for (const p of [{nature:'Escalier'},{position_par_rapport_au_sol:1},{nature:'Chemin',franchissement:'Pont'}])
    assert.equal(strokes(p,false).lines.length,0);
  for (const p of [{class:'path',subclass:'steps'},{class:'primary',bridge:1},{class:'track',brunnel:'tunnel'}])
    assert.equal(strokes(p,true).lines.length,0);
  assert.equal(strokes({class:'path'},true).lines[5],1);
  assert.equal(strokes({nature:'Chemin'},false).lines[5],2);
});
function topology(road) {
  const {index,grade,starts,pairs}=road;
  const count=grade.length/3;
  assert.ok(count>BASE_VERTICES && count<=BASE_VERTICES+MAX_EXTRA);
  assert.equal(index.length,6*((CELLS+2)**2+pairs.length/2));
  assert.equal(starts.at(-1),index.length);
  assert.ok(grade.every(Number.isFinite));
  const edges=new Map();
  for(let i=0;i<index.length;i++){
    const a=index[i],b=index[i%3===2?i-2:i+1];
    assert.ok(a<count && b<count && a!==b);
    const key=Math.min(a,b)*count+Math.max(a,b);
    edges.set(key,(edges.get(key)||0)+1);
  }
  let boundary=0;
  for(const n of edges.values()) {
    if(n===1)boundary++;
    else assert.equal(n,2);
  }
  assert.equal(boundary,4*(CELLS+2));
}
test('Real IGN neighbourhood and diagonal global track have a closed interior and unchanged rim',()=>{
  const t=tile(15,16635,11979), dem=hillside();
  const map=features(Uint8Array.from(readFileSync('tests/demo-earth/fixtures/st-pons.pbf')).buffer,t,dem);
  for(let oy=0;oy<2;oy++)for(let ox=0;ox<2;ox++)
    topology(gradePage({dem,span:t.span/2,ways:map.ways,lines:map.roadLines,ox,oy,scale:2}));
  topology(gradePage({...input(),scale:1,span:1760,ways:new Uint8Array(512**2*4).fill(255),lines:[-.2,.07,1.1,.94,5,2]}));
});
test('A resident map grades once, supports camera culling, fades out and rejects stale jobs',()=>{
  const o=input(),view={land:{geometry:terrain()},uniforms:{roadBlend:{value:0}}};
  const p={page:'16/0/0',z:16,x:0,y:0,span,dem:o.dem,view};
  const pages=new Map([[p.page,p],['14/0/0',{view:{quarters:[o.ways]}}],['15/0/0',{map:{roadLines:o.lines,ways:o.ways}}]]);
  const stream={pages,jobs:new Map(),worker:{postMessage(){}},stats:{},serial:0};
  const run=roadSurfaces(),result=gradePage(o);
  run(stream,true,.1);
  stream.jobs.get(1).resolve(result);
  run(stream,true,.1);
  run(stream,true,1);
  assert.equal(view.uniforms.roadBlend.value,1);
  assert.equal(stream.serial,1);
  const g=view.land.geometry;
  let region=0;
  const half={intersectsBox:()=>region++%2===0};
  assert.ok(selectTerrain(g,CELLS,half,0));
  assert.ok(g.drawRange.count<result.index.length);
  selectTerrain(g,CELLS,{intersectsBox:()=>true},0);
  assert.deepEqual(g.index.array,result.index);
  run(stream,false,1);
  assert.equal(view.uniforms.roadBlend.value,0);
  assert.equal(view.land.geometry.index.count,6*(CELLS+2)**2);
  run(stream,true,.01);
  pages.delete(p.page);
  stream.jobs.get(2).resolve(result);
  run(stream,true,.01);
  assert.ok(!view.land.geometry.userData.road);
});
