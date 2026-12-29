import {test, after} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {PerspectiveCamera, Vector3} from 'three';
import {decodeDistrict, templateFor, typeFor, buildingOptions} from '../../bench/demo-flyby/district.js';
import {TYPES} from '../../bench/demo-flyby/true-colours.js';
import {decodeWalls, packSkin, skinFor} from '../../bench/demo-flyby/wall-skins.js';
import {createBuildings} from '../../bench/demo-flyby/buildings.js';
import {createVillage} from '../../bench/demo-flyby/village.js';
import {decodeCoast} from '../../bench/demo-flyby/coast.js';
import {createRoadSampler} from '../../bench/demo-flyby/networks.js';
import {gradeRoads} from '../../bench/demo-flyby/road-grade.js';
import {landscapeViews} from '../../bench/demo-flyby/landscape-panel.js';
import {polygonBody, polygonHit} from '../../bench/demo-flyby/footprint.js';

const asset = (name) => readFileSync(new URL('../../bench/demo-flyby/assets/' + name, import.meta.url));
const packed = (name) => Uint8Array.from(gunzipSync(asset(name + '.gz'))).buffer;
const world = decodeCoast(packed('collioure'));
gradeRoads(world, createRoadSampler(packed('networks')));
const facts = Uint8Array.from(asset('facts.bin')).buffer;
const options = decodeDistrict(packed('district'), facts);
const data = Uint8Array.from(asset('colours.bin')),
  original = data.slice();
const lots = new Int16Array(Uint8Array.from(asset('buildings.bin')).buffer);
const buildings = createBuildings(),
  budget = {level: 3};
const village = createVillage(lots, world, {}, '', buildings, {
  district: options,
  data,
  architecture: {enabled: true, budget},
});
const [far, near] = village.mesh.children;
const camera = new PerspectiveCamera(60, 1.7, 0.65, 22000);
function view(id) {
  const [x, z, h, tx, tz, aim] = landscapeViews[id];
  camera.position.set(x, Math.max(0, world.heightAt(x, z)) + h, z);
  camera.lookAt(tx, Math.max(0, world.heightAt(tx, tz)) + aim, tz);
  village.update(camera);
}
function change(flags) {
  Object.assign(options, flags);
  options.version++;
  village.update(camera);
}
function lot(i) {
  const x = lots[i * 8] / 4,
    z = lots[i * 8 + 1] / 4;
  return buildings.near(x, z).find((b) => b.x === x && b.z === z);
}
const allFlags = (on) => Object.fromEntries(buildingOptions.map((id) => [id, on]));
after(() => village.dispose());

test('district matches the N07 lots, distinguishes mixed use, and preserves holes', () => {
  assert.throws(() => decodeDistrict(new ArrayBuffer(16)), /district/);
  assert.throws(() => decodeDistrict(packed('district').slice(0, -2)), /Truncated/);
  const rec = options.records;
  assert.equal(rec.length, lots.length / 8);
  assert.equal(rec.filter((b) => b.sizes.length > 1).length, 10);
  assert.equal(rec.filter((b) => b.height > 0).length, 6450);
  assert.equal(new Set(rec.map(templateFor)).size, 8);
  assert.equal(templateFor(rec[839]), 'mixed');
  assert.equal(templateFor(rec[2955]), 'hall');
  assert.equal(templateFor({use: 0, area: 25, height: 3}), 'annex');
  assert.equal(templateFor({use: 1, area: 200, height: 17, floors: 5}), 'apartments');
});

test('age, homes and light structures pick the building type', () => {
  assert.throws(() => decodeDistrict(packed('district'), new ArrayBuffer(8)), /facts/);
  const counts = {};
  for (const r of options.records) {
    const type = typeFor(r, templateFor(r));
    counts[type] = (counts[type] ?? 0) + 1;
  }
  for (const type of Object.keys(TYPES)) assert.ok(counts[type] > 50, type + ' ' + counts[type]);
  assert.equal(typeFor({age: 1, homes: 1}, 'house'), 'fisher');
  assert.equal(typeFor({age: 3, homes: 12}, 'house'), 'block');
  assert.equal(typeFor({age: 0, homes: 0}, 'house'), null);
  assert.equal(typeFor({age: 1, homes: 0}, 'chapel'), null);
});

test('wall skins follow the tax file, old render shows its stone', () => {
  const walls = decodeWalls(packed('walls'));
  assert.equal(walls.image.depth, 6);
  assert.throws(() => decodeWalls(new ArrayBuffer(4)), /wall skins/);
  walls.dispose();
  assert.deepEqual(skinFor({wall: 1, age: 1}, 'fisher', 0.1), {top: 'schist', under: 'schist', mode: 'bare'});
  assert.deepEqual(skinFor({wall: 1, age: 1}, 'fisher', 0.9), {top: 'lime', under: 'schist', mode: 'worn'});
  assert.equal(skinFor({wall: 5, age: 5}, 'villa', 0.1).mode, 'plain');
  assert.equal(skinFor({wall: 0, age: 0}, 'shed', 0.1), null);
  assert.equal(packSkin(null), 0);
  // The skin rides on the roof covering byte without changing it.
  view('oldTown');
  change(allFlags(true));
  const table = near.material.uniforms.lotTable.value.image.data;
  let skins = new Set();
  for (let i = 7; i < near.geometry.attributes.building.getX(near.geometry.attributes.building.count - 1) * 16; i += 16) {
    skins.add(Math.floor(table[i]));
    const roof = (table[i] % 1) * 255;
    assert.ok(Math.abs(roof - Math.round(roof)) < 0.01 && roof < 8);
  }
  assert.ok(skins.size > 6);
});

test('open courtyard stays empty in collision, debris and the actual roof triangles', () => {
  view('yard');
  const building = lot(4703);
  assert.equal(buildings.surface(1777.5, 1729.25), null);
  assert.ok(!polygonHit(building, 1777.5, 1729.25, 18));
  const {points, triangles} = building.hull;
  const body = polygonBody(building);
  assert.equal(body.shapes.length, triangles.length / 3);
  for (let i = 0; i < triangles.length; i += 3) {
    const [a, b, c] = Array.from(triangles.subarray(i, i + 3), (k) => points[k]);
    assert.ok(polygonHit(building, (a[0] + b[0] + c[0]) / 3, (a[1] + b[1] + c[1]) / 3));
  }
  assert.equal(building.rise, 0);
  assert.equal(building.top, 28.6);
  change({footprints: false});
  assert.ok(buildings.surface(1777.5, 1729.25));
  assert.equal(near.visible, false);
  change({footprints: true});
  assert.equal(buildings.surface(1777.5, 1729.25), null);
  assert.equal(near.visible, true);
});

test('roof contacts track measured crest and changing pitch even at rest', () => {
  view('port');
  const b = lot(2955);
  const crest = () => b.top + b.rise;
  assert.equal(crest(), 14.4);
  const p = new Vector3(b.x, b.top, b.z);
  const y = buildings.surface(p.x, p.z).y;
  assert.ok(Math.abs(y - crest()) < 0.01);
  assert.equal(polygonHit(b, p.x, p.z, y + 0.05), null);
  assert.ok(polygonHit(b, p.x, p.z, y - 0.05).normal.y > 0.9);
  const rise = b.rise;
  change({roofTypes: false});
  assert.notEqual(b.rise, rise);
  assert.ok(Math.abs(crest() - 14.4) < 0.001);
  change({roofLevels: false});
  assert.ok(Math.abs(crest() - 14.4) > 0.01);
  change({roofTypes: true, roofLevels: true});
  assert.equal(crest(), 14.4);
});

test('palette bytes, storey data and usage controls remain independent', () => {
  view('shops');
  const i = 839;
  const attr = near.geometry.attributes;
  // Adjoining buildings share wall endpoints. Select by location and eave.
  const table = near.material.uniforms.lotTable.value.image.data;
  const b = lot(i),
    [x, z] = b.outline[0];
  let v = 0;
  while (
    v < attr.position.count &&
    (Math.abs(attr.position.getX(v) - x) > 0.001 ||
      Math.abs(attr.position.getZ(v) - z) > 0.001 ||
      Math.abs(table[attr.building.getX(v) * 16] - b.top) > 0.001)
  )
    v++;
  assert.ok(v < attr.position.count);
  const j = attr.building.getX(v),
    tableWall = table.slice(j * 16 + 8, j * 16 + 11);
  assert.deepEqual(
    Array.from(tableWall, (a) => Math.round(a * 255)),
    Array.from(data.slice(i * 16 + 4, i * 16 + 7)),
  );
  assert.equal(data[i * 16 + 11], 2);
  const y = lot(i).top;
  change({storeys: false});
  assert.equal(data[i * 16 + 7], original[i * 16 + 7]);
  assert.equal(lot(i).top, y);
  change({templates: false, storeys: true});
  assert.equal(data[2955 * 16 + 11], original[2955 * 16 + 11]);
  assert.equal(data[i * 16 + 7], options.records[i].floors);
  change(allFlags(false));
  assert.deepEqual(data, original);
  assert.equal(near.visible, false);
  change(allFlags(true));
  assert.equal(data[2955 * 16 + 11], 7);
  assert.equal(data[2955 * 16 + 3], 7);
});

test('near batch reuses its index buffer, respects Eco at rest and leaves three pads available', () => {
  budget.level = 3;
  view('oldTown');
  const index = near.geometry.index;
  const version = index.version,
    all = near.geometry.drawRange.count;
  assert.ok(all > 0 && far.geometry.instanceCount > 0);
  village.update(camera);
  assert.equal(index.version, version);
  budget.level = 0;
  village.update(camera);
  assert.equal(index, near.geometry.index);
  assert.ok(near.geometry.drawRange.count < all);
  for (const active of [false, true]) {
    change(allFlags(active));
    assert.equal(buildings.pads.length, 3);
    for (const pad of buildings.pads) {
      assert.equal(buildings.surface(pad.x, pad.z).building, pad);
      assert.equal(pad.rise, 0);
    }
  }
  camera.position.y = 3500;
  village.update(camera);
  assert.equal(near.visible, false);
  assert.equal(far.visible, false);
});

test('quay observations change only the matched bays and can be removed separately', () => {
  view('quay');
  change(allFlags(true));
  const south = (i) =>
    lot(i)
      .hull.edges.filter((e) => e.c > 0.98 && e.span > 1.45)
      .map((e) => e.bays);
  assert.deepEqual(south(2012).sort(), [1, 3]);
  assert.ok(south(1999).includes(4));
  for (const id of [2214, 2212]) assert.ok(lot(id).hull.edges.some((e) => e.bays === 3), 'lot ' + id);
  assert.deepEqual(Array.from(data.slice(2214 * 16 + 4, 2214 * 16 + 11)), [226, 204, 140, 2, 42, 50, 95]);
  assert.ok(lot(2440).hull.edges.some((e) => e.role === 8 && e.door === 1));
  const outline = lot(2012).outline,
    y = lot(2012).top;
  change({frontageUse: false});
  assert.ok(south(1999).includes(4));
  assert.equal(near.geometry.attributes.openings.getX(lot(2440).hull.edges.find((e) => e.role === 8).quads[0]), 8);
  change({quayCounts: false});
  assert.ok(near.geometry.attributes.openings.array.every((n) => n === 0));
  assert.equal(lot(2012).outline, outline);
  assert.equal(lot(2012).top, y);
  change({frontageUse: true});
  assert.equal(lot(2955).hull.edges.filter((e) => e.door > 0).length, 1);
  change(allFlags(true));
});

test('nothing stands out of a house over a carriageway, and most fronts keep their balconies', () => {
  const fronts = new Set();
  for (let x = -1000; x < 1000; x += 30)
    for (let z = 0; z < 2000; z += 30)
      for (const b of buildings.near(x, z)) for (const edge of b.hull?.facades ?? []) fronts.add(edge);
  const plain = [...fronts].filter((edge) => edge.overRoad);
  assert.ok(plain.length > 0 && plain.length < fronts.size * 0.1);
  for (const e of fronts) if (world.roadGap(e.x + 1.3 * e.s, e.z + 1.3 * e.c) < -0.5) assert.ok(e.overRoad);
});
