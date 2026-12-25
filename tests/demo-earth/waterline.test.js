import test from 'node:test';
import assert from 'node:assert/strict';
import {coastMask, buildShelf, MAX_DEPTH} from '../../bench/demo-earth/coast/shelf.js';
import {GRID, SIDE, tile} from '../../bench/demo-earth/france/grid.js';
import {waySize, wayAtlasSize, wayBorder} from '../../bench/demo-earth/france/ways.js';
import {bedAt} from '../../bench/demo-earth/living/bed.js';
import {Shelves} from '../../bench/demo-earth/coast/stream.js';

const count = SIDE ** 2, step = 3.5, centre = 64 * SIDE;
const index = (x, y = 64) => x + y * SIDE;
function strip(width = 6, level = 0) {
  const valid = new Uint8Array(count).fill(1), h = new Float32Array(count);
  const pixels = new Uint8Array(count * 4), fresh = new Uint8Array(count);
  for (let k = 0; k < count; k++) {
    const x = k % SIDE, y = Math.floor(k / SIDE);
    const island = x === 80 && y === 64;
    fresh[k] = x >= 50 + width && x < 98 && y > 30 && y < 98 && !island;
    h[k] = x < 50 ? 0 : fresh[k] ? level : 0.28;
    pixels.set(x < 50 || fresh[k] ? [30,95,111,255] : [223,191,148,255], k * 4);
  }
  return {dem: {h, valid, min: 0, max: 0.28}, pixels, fresh};
}
test('Closed sea-level basins and a dry low spot do not seed oceans. A connected inlet stays open', () => {
  for (const width of [1, 6]) for (const photo of [false, true]) {
    const {dem, pixels} = strip(width);
    dem.h[index(110)] = -0.02;
    dem.valid[index(10)] = 0;
    const mask = () => coastMask(dem, null, photo ? pixels : null, step);
    const initial = mask();
    assert.equal(initial[index(10)], 0);
    assert.equal(initial[index(49)], 1);
    for (const x of [50, 77, 80, 110]) assert.equal(initial[index(x)], 2);
    for (let x = 50; x < 50 + width; x++) {
      dem.h[index(x)] = 0;
      pixels.set([30,95,111,255], 4 * index(x));
    }
    assert.equal(mask()[index(77)], 1);
  }
});
test('A surveyed freshwater cell wins even below mesh resolution and at a river mouth', () => {
  for (const width of [0,1,6]) for (const photo of [false,true]) {
    const {dem, pixels, fresh} = strip(width);
    const mask = coastMask(dem, null, photo ? pixels : null, step, fresh);
    assert.equal(mask[index(77)], 2);
    assert.equal(mask[index(49)], 1);
    const shelf = buildShelf({span: step * GRID, masks: {4: mask}, pixels, heights: dem.h});
    assert.equal(shelf.data[4 * index(77)], 0);
    assert.equal(shelf.surface[index(77)], 0);
  }
});
const basis = {normal: x => ({x: 1, y: Math.tan(x * Math.PI / 180), z: 0})};
function atlas() {
  const data = new Uint8Array(wayAtlasSize ** 2 * 4).fill(255);
  for (let y = 0; y < waySize; y++) for (let x = 184; x < 226; x++)
    data[4 * ((y + wayBorder) * wayAtlasSize + x + wayBorder) + 1] = 0;
  return {image: {data, width: wayAtlasSize}};
}
test('Near-zero fresh contact, exposed sand and a pending ocean update use only the displayed bed', () => {
  const {dem, pixels} = strip(6, .18);
  const mask = coastMask(dem, null, pixels, step);
  const shelf = buildShelf({span: step * GRID, masks: {4: mask}, heights: dem.h});
  const p = {dem, view: {shelf, group: {visible: true}}, shelf: {...shelf, data: shelf.data.slice().fill(255)}};
  const parent = {view: {ways: atlas(), group: {visible: true}}};
  const stream = {point: (a,b,z) => z === 16 ? [p,b/GRID,.5] : [parent,(128+b)/waySize,.375]};
  const floor = bedAt(() => 0, stream, null, basis);
  assert.equal(floor(77,0), -4);
  assert.equal(floor(53,0), 0);
  assert.ok(Math.abs(floor(40,0) + shelf.data[4*(centre+40)] * MAX_DEPTH / 255) < 1e-5);
  assert.ok(floor(49.25,0) < 0 && floor(49.25,0) > floor(49,0));
  assert.equal(floor(49.75,0), 0);
});
test('The uploaded atlas protects the same pond in the parent and child in either arrival order', () => {
  for (const early of [false,true]) {
    const pages = new Map(), shelves = new Shelves();
    const make = (z,x,y) => {
      const t = tile(z,x,y), {dem,pixels} = strip(0);
      dem.h.fill(0);
      const p = {...t,page:t.key,dem,rgb:{shelfPixels:pixels},retrieved:{dem:1,rgb:1},view:{}};
      pages.set(p.page,p);
      shelves.changed(pages,p,'dem');
      return p;
    };
    const base=make(14,8332,6034);
    function arrive() {
      base.view.ways=atlas();
      shelves.changed(pages,base,'ways');
    }
    if (early) arrive();
    const child=make(16,33329,24137);
    if (!early) arrive();
    const s={pages,serial:0,jobs:new Map(),stats:{},worker:{postMessage({ticket,kind,t}){
      s.jobs.get(ticket).resolve(kind==='waterline' ?
        {mask:coastMask(t.dem,t.ocean,t.pixels,t.step,t.fresh)} : buildShelf(t));
    }}};
    for (let i=0;i<10;i++) shelves.run(s);
    assert.equal(base.shoreMask[index(51,48)],2);
    assert.equal(child.shoreMask[index(76)],2);
    assert.equal(child.shoreMask[index(40)],1);
  }
});
test('A warm, shallow mapped pond keeps its level. An existing deep floor is not cut twice', () => {
  const {dem, pixels, fresh} = strip(1, .18);
  const wet = index(53), sounding = index(45);
  pixels.set([225,196,160,255], 4*wet);
  dem.h[sounding] = -12;
  const mask = coastMask(dem, null, pixels, step, fresh);
  const shelf = buildShelf({span: step*GRID, masks:{4:mask}, heights:dem.h, pixels});
  assert.equal(shelf.surface[wet],dem.h[wet]);
  assert.equal(shelf.surface[sounding],0);
  assert.equal(dem.h[sounding],-12);
  assert.ok(Math.abs(shelf.data[4*sounding]*MAX_DEPTH/255-12) < MAX_DEPTH/255);
});

test('The live bank retains a single dry DEM column between mesh vertices and through a four-tile corner', () => {
  for (const gap of [false,true]) {
    const wet = new Uint8Array(count).fill(1);
    const strip = wet.slice();
    for(let i=1;i<count;i+=SIDE) strip[i]=2;
    const south = buildShelf({span:step*GRID,masks:{4:strip,3:wet,1:strip,0:gap?null:wet},heights:new Float32Array(count)});
    const north = buildShelf({span:step*GRID,masks:{4:strip,3:gap?null:wet,7:strip,6:wet},heights:new Float32Array(count)});
    assert.equal(south.distance[0],north.distance[GRID*SIDE]);
    assert.deepEqual([...south.data.slice(0,12)].filter((_,i)=>i%4===3).map(v=>v>128),[true,false,true]);
    assert.ok(south.distance[GRID]>0);
  }
});
