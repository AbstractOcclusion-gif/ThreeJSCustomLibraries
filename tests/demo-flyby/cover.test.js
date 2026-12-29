import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {PerspectiveCamera, Scene} from 'three';
import {admitLonePlants, decodeCover, growTile, rootHeight} from '../../bench/demo-flyby/cover.js';
import {createUnderstory} from '../../bench/demo-flyby/understory.js';
import {createForest, clearRoad, crownRadius} from '../../bench/demo-flyby/forest.js';
import {decodeCoast} from '../../bench/demo-flyby/coast.js';
import {createRoadSampler} from '../../bench/demo-flyby/networks.js';
import {gradeRoads} from '../../bench/demo-flyby/road-grade.js';
import {landscapeViews} from '../../bench/demo-flyby/landscape-panel.js';

const asset = (name) =>
  Uint8Array.from(gunzipSync(readFileSync(new URL('../../bench/demo-flyby/assets/' + name + '.gz', import.meta.url))))
    .buffer;
const world = decodeCoast(asset('collioure'));
const sample = createRoadSampler(asset('networks'));
gradeRoads(world, sample);
const field = decodeCover(asset('cover'), asset('crowns'));
function view(id) {
  const camera = new PerspectiveCamera(60, 1.66, 0.65, 22000);
  const [x, z, height, tx, tz, aim] = landscapeViews[id];
  camera.position.set(x, world.heightAt(x, z) + height, z);
  camera.lookAt(tx, world.heightAt(tx, tz) + aim, tz);
  return camera;
}

test('mask, hedge and stand grids are bounded and georeferenced', () => {
  assert.throws(() => decodeCover(new ArrayBuffer(16)), /cover/);
  assert.equal(field.zone(5000, 1000), 0);
  assert.equal(field.height(5000, 1000), -0.5);
  assert.equal(field.crown(9999, -9999), null);
  assert.ok(field.hedges.size > 500);
  let count = 0;
  for (let x = 2028; x <= 2232; x += 12)
    for (let z = 2160; z <= 2328; z += 12) {
      const tree = field.crown(x, z);
      if (!tree) continue;
      assert.ok(tree.x >= x && tree.x < x + 12 && tree.z >= z && tree.z < z + 12 && tree.h >= 3.5);
      if (field.stand(tree.x, tree.z) === 1) count++;
    }
  assert.ok(count > 5);
});
test('plant roots interpolate the two clipmap triangles exactly', () => {
  const hill = {heightAt: (x, z) => x * z};
  assert.equal(rootHeight(hill, 0.25, 0.25, 1), 0);
  assert.equal(rootHeight(hill, 0.75, 0.75, 1), 0.5);
  assert.equal(rootHeight(hill, -0.5, -0.5, 1), 0);
});
test('photo-fitted rows follow the measured phase and exclude the road, lots and sea', () => {
  const grow = (f, w = world, b = null) => growTile(-95, 177, f, w, b, sample, 1.5, false);
  const matched = {...field, photoRows: true};
  const rows = grow(matched).filter((p) => p.kind === 'vines');
  assert.ok(rows.length > 10);
  assert.deepEqual(
    rows,
    grow(matched).filter((p) => p.kind === 'vines'),
  );
  assert.notDeepEqual(
    rows,
    grow(field).filter((p) => p.kind === 'vines'),
  );
  const road = {};
  for (const p of rows) {
    const line = (-31 * p.x + 33 * p.z) / 80 + 8 / 256;
    assert.ok(Math.abs(line - Math.round(line)) < 1e-6);
    assert.ok(!sample(p.x, p.z, road) || road.distance >= road.half + 0.85);
    assert.ok(field.zone(p.x, p.z) >= 32);
  }
  assert.equal(grow(matched, world, {surface: () => ({})}).length, 0);
  assert.equal(grow(matched, {heightAt: () => -1}).length, 0);
});
test('grass, scrub, hedges and vineyard batches cull, obey switches, reuse buffers and dispose', () => {
  const scene = new Scene(),
    f = {...field, grass: true, vines: true, hedgesOn: true, scrub: true, lidar: true, photoRows: true};
  const plants = createUnderstory(scene, world, null, sample, f, {}, {}, '', 1.5, {level: 3});
  const [grass, bush] = scene.children.map((m) => m.geometry);
  const roots = grass.attributes.root;
  const camera = view('verge');
  plants.update(camera);
  assert.ok(grass.instanceCount > 100 && bush.instanceCount > 0);
  const last = roots.version;
  plants.update(camera);
  assert.equal(roots.version, last);
  f.grass = false;
  plants.update(camera);
  assert.equal(grass.instanceCount, 0);
  for (const kind of ['scrub', 'vines', 'hedgesOn']) {
    for (const name of ['scrub', 'vines', 'hedgesOn']) f[name] = name === kind;
    plants.update(view(kind === 'scrub' ? 'verge' : 'vine'));
    assert.ok(bush.instanceCount > 0 && bush.instanceCount <= 3600, kind);
  }
  camera.position.y = 2000;
  plants.update(camera);
  assert.equal(bush.instanceCount, 0);
  assert.equal(grass.attributes.root, roots);
  plants.dispose();
  assert.equal(scene.children.length, 0);
});
test('stand switch removes pine impostors at rest and the canopy pass stays bounded', () => {
  const f = {...field, peaks: true, lidar: true, species: true};
  const trees = createForest(world, {}, '', {}, null, f),
    camera = view('pine');
  trees.update(camera);
  const pine = trees.group.children[0].geometry;
  assert.ok(pine.instanceCount > 0 && pine.instanceCount <= 2200);
  f.species = false;
  trees.update(camera);
  assert.equal(pine.instanceCount, 0);
  trees.dispose();
});

test('lone plants fill cells without a mapped treetop and stay off roads', () => {
  const lone = {...decodeCover(asset('cover'), asset('crowns'), asset('lone-plants')), peaks: true, lonePlants: true};
  const open = decodeCoast(asset('collioure'));
  const bare = open.canopy;
  admitLonePlants(open, lone);
  gradeRoads(open, sample);
  const road = {};
  let plants = 0,
    cleared = 0;
  for (let x = -2004; x < 2004; x += 12)
    for (let z = -996; z < 3000; z += 12) {
      const plant = lone.crown(x, z),
        mapped = field.crown(x, z);
      if (mapped) assert.deepEqual([plant.x, plant.z, plant.h, plant.lone], [mapped.x, mapped.z, mapped.h, false]);
      if (!plant?.lone) continue;
      plants++;
      assert.ok(plant.h >= 1.5 && plant.h <= 20);
      if (sample(plant.x, plant.z, road) && road.distance < road.half) {
        cleared++;
        assert.equal(open.canopy(plant.x, plant.z), 0);
      }
    }
  assert.ok(plants > 5000 && cleared > 0);
  lone.lonePlants = false;
  assert.equal(open.canopy(-1000, 2050), bare(-1000, 2050));
  for (let x = -996; x < 0; x += 12) assert.ok(!lone.crown(x, 2052)?.lone);
});

test('trees slide back until the whole crown is clear of the carriageway', () => {
  // A straight road along x, 3 m either side of z = 0.
  const roadGap = (x, z, out) => (Object.assign(out, {x, z: 0, distance: Math.abs(z)}), Math.abs(z) - 3);
  for (const [x, z, h, stand] of [[10, 4.5, 17, 3], [-37, -5, 12, 1], [250, 6, 9, 0]]) {
    const spot = {x, z};
    assert.ok(clearRoad({roadGap}, spot, h, stand));
    assert.equal(Math.sign(spot.z), Math.sign(z));
    assert.ok(roadGap(spot.x, spot.z, {}) >= crownRadius(spot.x, spot.z, h, stand));
  }
  const far = {x: 5, z: 40};
  assert.ok(clearRoad({roadGap}, far, 17, 0));
  assert.deepEqual(far, {x: 5, z: 40});
  assert.equal(clearRoad({roadGap: (x, z, out) => (Object.assign(out, {x, z: z - 1, distance: 1}), -1)}, {x: 0, z: 0}, 17, 0), false);
});
