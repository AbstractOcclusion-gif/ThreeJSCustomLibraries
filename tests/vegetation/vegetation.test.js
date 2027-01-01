import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {createGrassField, createGrassTurf, createGrassTurfQuality, GRASS_TURF_QUALITY_LEVELS, GROUND_KINDS, createSpecimens, createProceduralMeadowTree, createFreeVegetation, createGrassClumpGeometries, loadSyntyVegetation, createSyntyVariantLoader} from '../../src/vegetation/index.js';

test('free vegetation assets: atlas, clump LODs with bendWeight, procedural tree parts', () => {
 const free = createFreeVegetation();
 assert.equal(free.atlas.image.width, 384);
 assert.equal(free.grassGeometries.length, 2);
 assert.ok(free.grassGeometries.every(g => g.attributes.bendWeight && g.attributes.uv));
 const [near, far] = createGrassClumpGeometries({cards: 4});
 assert.ok(near.attributes.position.count > far.attributes.position.count);
 const parts = createProceduralMeadowTree(free.reference, {width: 1.2, asymmetry: .3});
 assert.deepEqual(parts.map(p => p.material), ['bark', 'leaf']);
 assert.ok(parts[1].foliage && parts[1].position.length > 0);
 free.dispose();
});

test('grass field adopts per-instance tint as instanceColor and leaves untinted tiles alone', () => {
 const free = createFreeVegetation();
 const scene = new THREE.Scene();
 const placements = [
  {x: 0, y: 0, z: 0, yaw: 0, scale: 1, tint: [1, .5, .5]}, {x: 1, y: 0, z: 0, yaw: 0, scale: 1},
  {x: 30, y: 0, z: 30, yaw: 0, scale: 1},
 ];
 const grass = createGrassField({scene, geometries: free.grassGeometries, map: free.atlas, color: 0x88aa55, placements, tileSize: 5});
 const meshes = scene.children.filter(o => o.isInstancedMesh);
 assert.equal(meshes.length, 4);                       // 2 tiles × 2 LODs
 const tinted = meshes.filter(m => m.instanceColor), plain = meshes.filter(m => !m.instanceColor);
 assert.equal(tinted.length, 2);
 assert.equal(plain.length, 2);
 assert.deepEqual([...tinted[0].instanceColor.array.slice(0, 6)], [1, .5, .5, 1, 1, 1]);
 grass.update(.016, {camera: new THREE.PerspectiveCamera(), windX: 1, windZ: 0, gust: .5, transmission: 1, lodDistance: 20, farDensity: .5, shadowDistance: 10, density: 1});
 assert.equal(grass.stats.visibleTiles + grass.stats.shadowTiles >= 0, true);
 grass.dispose();
 assert.equal(scene.children.length, 0);
 free.dispose();
});

test('specimens build an instanced batch per kind from procedural parts', () => {
 const free = createFreeVegetation();
 const scene = new THREE.Scene();
 const tree = createProceduralMeadowTree(free.reference);
 const specimens = createSpecimens({scene, parts: {tree}, atlas: free.atlas, atlasRects: free.atlasRects,
  placements: {tree: [{x: 0, y: 0, z: 0, yaw: 0, scale: 1}, {x: 4, y: 0, z: 0, yaw: 1, scale: 1.2}]}, profiles: {tree: {mode: 'tree', height: 7}}});
 const mesh = scene.children[0];
 assert.equal(mesh.name, 'tree');
 assert.ok(mesh.geometry.attributes.plantMotion);
 specimens.setCount(2);
 assert.equal(mesh.count, 2);
 specimens.update(.1, {windX: 2, windZ: 0, gust: 1, sweep: {x: 1, z: 0, radius: 1, speed: 3}});
 specimens.dispose();
 assert.equal(scene.children.length, 0);
 free.dispose();
});

test('synty loaders resolve every file from baseUrl through injected fetch and loader', async () => {
 const requested = [];
 const fetcher = async url => {
  requested.push(url);
  const body = url.endsWith('grass.json') ? [{position: [0, 0, 0, 1, 0, 0, 0, 1, 0], uv: [0, 0, 1, 0, 0, 1], bend: [0, 0, 1]}]
   : url.endsWith('specimens.json') ? {bush: []}
   : url.endsWith('specimen-atlas.json') ? [[0, 0, .5, 1], [.5, 0, .1, 1], [.6, 0, .1, 1], [.7, 0, .1, 1], [.8, 0, .1, 1]]
   : url.endsWith('manifest.json') ? {rectangles: {leaf: [0, 0, 1, 1]}, variants: {abc: {label: 'x', parts: [{material: 'leaf', foliage: true, offset: 0, vertices: 1}]}}}
   : null;
  if (url.endsWith('.bin')) return {ok: true, arrayBuffer: async () => new Float32Array([1, 2, 3, .5, .5]).buffer};
  return {ok: true, json: async () => body};
 };
 const loader = {loadAsync: async () => new THREE.Texture()};
 const pack = await loadSyntyVegetation({baseUrl: 'https://example.test/veg', loader, fetch: fetcher});
 assert.equal(pack.grassGeometries.length, 1);
 assert.ok(Math.abs(pack.grassGeometries[0].attributes.uv.getX(1) - .5) < 1e-9);  // mapped into the grass rect
 assert.deepEqual(Object.keys(pack.atlasRects), ['bushTrunk', 'birchTrunk', 'leaf', 'branch']);
 const variants = createSyntyVariantLoader({baseUrl: 'https://example.test/veg/', loader, fetch: fetcher});
 const entry = await variants.load('abc');
 assert.deepEqual([...entry.parts[0].position], [1, 2, 3]);
 await assert.rejects(variants.load('nope'), /Unknown/);
 assert.ok(requested.every(u => u.startsWith('https://example.test/veg/')));
 variants.dispose(); pack.dispose();
});

test('grass turf follows the camera: tiles in view, a density share of the blades, wind from the environment', () => {
 const scene = new THREE.Scene();
 const rings = [{reach: 6, density: 20, parts: 2, tile: 2}];
 const turf = createGrassTurf({scene, rings, color: '#50762e', dryColor: '#c2aa61', sample(x, z, out) { out.y = 1; out.cover = x < 0 ? 0 : 1; }});
 const camera = new THREE.PerspectiveCamera(50, 1, .1, 100);
 camera.position.set(0, 2.5, 0);
 camera.lookAt(5, 1, 0);
 turf.update(.016, {camera, environment: {wind: {x: 6, z: 0}}});
 const [mesh] = turf.group.children, perTile = 20 * 2 * 2;
 assert.ok(turf.stats.tiles > 0 && turf.stats.tiles === mesh.count);
 assert.equal(turf.stats.blades, mesh.count * perTile);
 turf.update(.016, {camera, density: .5});
 assert.equal(turf.stats.blades, mesh.count * perTile / 2);
 assert.equal(mesh.geometry.drawRange.count, perTile / 2 * 9);   // 9 indices a blade of two parts
 assert.throws(() => turf.update(.016, {camera, density: 2}), RangeError);
 camera.position.y = 100;                                           // over the ceiling: nothing is drawn
 turf.update(.016, {camera});
 assert.deepEqual(turf.stats, {tiles: 0, blades: 0, hidden: 0, activeSweeps: 0});
 assert.throws(() => createGrassTurf({scene, color: '#fff', colour: 'x'}), /not both/);
 turf.dispose();
 assert.equal(scene.children.length, 0);
});

test('grass turf draws its tiles nearest first and leaves out the ones behind a rise of the ground', () => {
 const scene = new THREE.Scene();
 const rings = [{reach: 30, density: 2, parts: 1, tile: 2}];
 // A bank 10 m high across the view, from 8 to 16 m ahead of a walker's eye.
 const turf = createGrassTurf({scene, rings, sample(x, z, out) { out.y = x >= 8 && x < 16 ? 10 : 0; }});
 const camera = new THREE.PerspectiveCamera(50, 1, .1, 100);
 camera.position.set(.5, 1.7, .5);
 camera.lookAt(20, 1.7, .5);
 turf.update(.016, {camera, horizonCulling: false});
 const [mesh] = turf.group.children, open = turf.stats.tiles;
 assert.equal(turf.stats.hidden, 0);
 const distance = k => mesh.instanceMatrix.array[k * 16 + 12] ** 2 + mesh.instanceMatrix.array[k * 16 + 14] ** 2;   // squared, exact
 for (let k = 1; k < mesh.count; k++) assert.ok(distance(k) >= distance(k - 1), `tile ${k} is drawn before a nearer one`);
 turf.update(.016, {camera});
 assert.ok(turf.stats.hidden > 0 && turf.stats.tiles + turf.stats.hidden === open);
 for (let k = 0; k < mesh.count; k++) assert.ok(mesh.instanceMatrix.array[k * 16 + 12] < 16, 'a tile behind the bank is drawn');
 assert.deepEqual(mesh.renderOrder, -1);
 turf.dispose();
});

test('grass turf quality thins the blades until the frame rate holds, the far ring first', () => {
 const quality = createGrassTurfQuality();
 assert.equal(quality.density, 1);
 let now = 0;
 for (; now < 8000; now += 50) quality.tick(now);                    // 20 frames a second: under the target of 30
 const slow = quality.density;
 assert.ok(slow < 1 && GRASS_TURF_QUALITY_LEVELS.includes(slow));
 quality.mode = 'fine';
 assert.equal(quality.density, 1);
 assert.throws(() => createGrassTurfQuality({targetFps: 60}), RangeError);
 const scene = new THREE.Scene();
 const rings = [{reach: 4, density: 20, parts: 1, tile: 2}, {reach: 8, density: 20, parts: 1, tile: 2}];
 const turf = createGrassTurf({scene, rings});
 turf.update(.016, {camera: new THREE.PerspectiveCamera(), density: .5});
 const [near, far] = turf.group.children.map(mesh => mesh.geometry.drawRange.count / mesh.geometry.index.count);
 assert.equal(far, .5);
 assert.ok(near > .7 && near < 1);
 turf.dispose();
});

test('grass turf gathers its blades into clumps without losing one', () => {
 const rings = [{reach: 4, density: 80, parts: 1, tile: 2}];
 const roots = clumping => {
  const turf = createGrassTurf({scene: new THREE.Scene(), rings, clumping, clumpSize: .5});
  const {position, blade} = turf.group.children[0].geometry.attributes, points = [];
  for (let k = 0; k < position.count; k += 3) points.push([position.getX(k), position.getZ(k)]);   // three corners a blade of one part
  for (let k = 0; k < blade.count; k++) for (const value of [blade.getY(k), blade.getZ(k), blade.getW(k)]) assert.ok(value >= 0 && value <= 1);
  turf.dispose();
  return points;
 };
 // Mean distance from a blade to its nearest neighbour: shorter once the blades stand in clumps.
 const spacing = points => points.reduce((sum, [x, z], i) => sum + Math.min(...points.map(([u, v], j) => i === j ? Infinity : Math.hypot(u - x, v - z))), 0) / points.length;
 const even = roots(0), gathered = roots(.8);
 assert.equal(gathered.length, even.length);
 assert.ok(gathered.every(([x, z]) => x >= 0 && x < 2 && z >= 0 && z < 2), 'a blade left its tile');
 assert.ok(spacing(gathered) < spacing(even) * .8);
 assert.throws(() => createGrassTurf({scene: new THREE.Scene(), rings, clumping: 2}), RangeError);
});

test('grass turf lies down under a sweep and recovers, on its own mask or a host\'s', () => {
 const rings = [{reach: 4, density: 20, parts: 1, tile: 2}], camera = new THREE.PerspectiveCamera();
 const sweep = {fromX: 0, fromZ: 0, toX: 1, toZ: 0, radius: .5};
 const bare = createGrassTurf({scene: new THREE.Scene(), rings});
 assert.throws(() => bare.addSweep(sweep), /contactArea/);
 bare.dispose();
 const turf = createGrassTurf({scene: new THREE.Scene(), rings, contactArea: {origin: [-8, -8], size: [16, 16]}});
 turf.addSweep(sweep);
 turf.update(.1, {camera, recoverySeconds: 1});
 assert.equal(turf.stats.activeSweeps, 1);
 turf.update(1, {camera, recoverySeconds: 1});
 assert.equal(turf.stats.activeSweeps, 0);
 turf.addSweep(sweep);
 turf.clear();
 turf.update(.1, {camera});
 assert.equal(turf.stats.activeSweeps, 0);
 turf.dispose();
});

test('ground scatter strews every kind on the turf\'s tiles and hands the sample its four shares', () => {
 const random = () => .5;
 for (const [name, kind] of Object.entries(GROUND_KINDS)) {
  const part = kind(random);
  assert.ok(part.position.length > 0 && part.position.length % 9 === 0 && part.color.length === part.position.length, name);
  assert.ok(part.position.every(Number.isFinite) && part.sway >= 0 && part.sway <= 1, name);
 }
 const shares = [];
 const rings = [{reach: 4, density: 20, parts: 1, tile: 2}];
 const layers = Object.keys(GROUND_KINDS).map((kind, k) => ({kind, density: 1, channel: k % 4}));
 const turf = createGrassTurf({scene: new THREE.Scene(), rings, scatter: {layers, reach: 8, tile: 4},
  sample(x, z, out) { shares.push(out.scatter.join()); out.scatter[2] = 1; }});
 const camera = new THREE.PerspectiveCamera(50, 1, .1, 100);
 camera.position.set(0, 1.7, 0);
 turf.update(.016, {camera});
 assert.ok(shares.every(share => share === '0,0,0,0'), 'the shares are not cleared between two places');
 const layer = turf.group.children.at(-1);
 assert.equal(layer.name, 'turf-layer-0');
 assert.ok(layer.count > 0);
 const {root, position, sway} = layer.geometry.attributes;
 assert.equal(root.count, position.count);
 assert.equal(sway.count, position.count);
 for (let k = 0; k < root.count; k++) assert.ok(root.getX(k) >= 0 && root.getX(k) < 4 && root.getW(k) >= 0 && root.getW(k) <= 3);
 assert.throws(() => createGrassTurf({scene: new THREE.Scene(), rings, scatter: {layers: [{kind: 'palm', density: 1}]}}), RangeError);
 turf.dispose();
});
