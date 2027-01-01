// What stands on the ground of the world demo: rocks (rocks module), grass (vegetation module) and trees (the
// vegetation bench's instanced EZ-Tree models), all placed from the world's own paint so they follow its biomes.
// Rocks and grass come and go around the focus; trees are laid once for the whole corridor and drawn by distance.
import * as THREE from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {createRocks} from '../../src/rocks/index.js';
import {createFreeVegetation, createGrassField, createGrassTurf, createGrassTurfQuality} from '../../src/vegetation/index.js';
import {TERRAIN_LAYERS} from '../../src/terrain/index.js';
import {hash2} from '../../src/core/hash.js';
import {loadTreeModels} from '../vegetation/conifers.js';
import {TURF_LIGHT_WINDOWS, TURF_RINGS, TURF_SHARE, createTurfPlants} from '../kit/turf.js';
import {hasTerrainTextureSet, terrainTextureUrl} from '../terrain/textures.js';

const LAYER = Object.fromEntries(TERRAIN_LAYERS.map((name, index) => [name, index]));
const TURN = Math.PI * 2;
// Rocks, per square tile of `tile` m within `reach` tiles of the focus, at most `tilesPerFrame` new tiles a frame.
// scatter: stones per tile, from grassy to rocky ground. boulders: chance of one on a tile. cliffs: one every `every` m
// along each wall, `span` m long, standing `inset` of the way up the side.
const ROCKS = {
  tile: 32, reach: 4, tilesPerFrame: 1, seed: 631,
  scatter: [2, 9], scatterSize: .8, boulderChance: .22, boulderSize: .7,
  cliffs: {every: 46, span: 15, inset: .55, size: 1.5},
  profile: {valley: 'woodland', dry: 'desert', alpine: 'alpine', mountains: 'alpine'}, fallbackProfile: 'alpine',
  repeat: .35, color: 0x8a8782, roughness: .92,   // texture repeats per metre of rock; plain colour without textures
  shadowTiles: 2,   // tiles from the focus within which the rocks cast shadows
  solidFrom: .5,    // m: a rock whose smallest side is at least this is reported as solid (the `subscribe` hook)
};
// Grass, in chunks of `chunk` m along the corridor and `half` m to each side of the route: the chunk under the focus
// and `keep` chunks each way. Candidates lie `spacing` m apart, `perFrame` of them weighed a frame.
const GRASS = {
  chunk: 48, half: 64, keep: 1, spacing: 1.15, perFrame: 450, seed: 947,
  from: .12, underTrees: .6, fill: 1.7,   // least cover that grows grass; share of the forest floor that counts; clumps per unit of cover
  waterMargin: .08, sink: .02, size: [.7, 1.6], tileSize: 16, flatColorMix: .75,
  green: '#50762e', dry: '#c2aa61',
};
// The turf, which grows the same grass as dense blades round the camera. clumping: 0 to 1. seed: share of the stems gone to
// seed on dry ground. shortest: blade length where the cover is thinnest.
const TURF = {clumping: .45, seed: .7, shortest: .5};
// Trees: candidates `spacing` m apart within `band` m of the route, kept by the forest paint, `clearance` m off the
// route. Each biome has its density and its mix of species; a species has its range of heights (m).
const TREES = {
  spacing: 8.5, band: 150, clearance: 8, seed: 389, maxSlope: .75, waterMargin: .3, grassShare: .25,
  lod: 32, impostor: 75, refreshStep: .75,   // m the camera moves between two sorts of the trees into their tiers
  heights: {'ez-oak': [9, 14], 'ez-birch': [8, 12], 'ez-spruce': [10, 17], 'ez-bush': [1.3, 2.6]},
  trunk: {'ez-oak': .035, 'ez-birch': .02, 'ez-spruce': .025},   // trunk radius per metre of height; a species left out has no trunk
  biomes: {
    valley: {density: 1, mix: {'ez-oak': .5, 'ez-birch': .3, 'ez-bush': .2}},
    dry: {density: .35, mix: {'ez-bush': .7, 'ez-oak': .3}},
    alpine: {density: .8, mix: {'ez-spruce': .7, 'ez-birch': .3}},
    mountains: {density: .6, mix: {'ez-spruce': 1}},
  },
};

// world: a corridor world. environment: the core environment (wind). report(error): where a failed load goes.
// trees: false leaves the tree models out (they are the long download of the page).
export function createWorldDressing({scene, world, renderer, environment, trees = true, report = console.error}) {
  const route = world.corridor;
  if (!route?.length) throw Error('World dressing needs a corridor world with a length');
  const biomeAt = z => world.biomes[route.sectionAt(THREE.MathUtils.clamp(z, 0, route.length - 1e-3)).biome];
  const paintAt = (x, z) => { const sample = world.sampleAt(x, z); return {sample, paint: world.paintAt(sample)}; };
  // grassKind: the dense turf round the camera, or the clump chunks along the route.
  const settings = {rocks: true, grass: true, grassKind: 'Turf', trees: true, treeLod: TREES.lod, treeImpostor: TREES.impostor};
  const stats = {rockTiles: 0, grassClumps: 0, grassBlades: 0, trees: 0, treesLoading: 0, treeTiers: [0, 0, 0]};   // tiers: full models, far models, flat cards

  // ---- Rocks
  const rockGroup = new THREE.Group(), rockMaterials = new Map(), rockTextures = [];
  rockGroup.name = 'rocks';
  scene.add(rockGroup);
  // One material per rock texture set of the biomes; a set that is not bundled gives a plain rock colour.
  function rockMaterial(biome) {
    const set = biome.textures.rock;
    if (rockMaterials.has(set)) return rockMaterials.get(set);
    const material = new THREE.MeshStandardMaterial({color: ROCKS.color, roughness: ROCKS.roughness});
    if (hasTerrainTextureSet(set)) {
      const loader = new THREE.TextureLoader();
      for (const [slot, role] of [['map', 'color'], ['normalMap', 'normal']]) {
        const texture = loader.load(terrainTextureUrl(set, role));
        texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
        texture.repeat.setScalar(ROCKS.repeat);
        if (role === 'color') texture.colorSpace = THREE.SRGBColorSpace;
        material[slot] = texture;
        rockTextures.push(texture);
      }
      material.color.set(0xffffff);
    }
    rockMaterials.set(set, material);
    return material;
  }
  const rockTiles = new Map(), rockSolids = new Map(), listeners = new Set();
  const tell = event => { for (const listener of listeners) listener(event); };
  const box = new THREE.Box3(), boxSize = new THREE.Vector3(), boxCentre = new THREE.Vector3(), turn = new THREE.Quaternion();
  function buildRockTile(column, row) {
    const {tile, scatter, cliffs} = ROCKS, x0 = column * tile, z0 = row * tile, cx = x0 + tile / 2, cz = z0 + tile / 2;
    const biome = biomeAt(cz), material = rockMaterial(biome), profile = ROCKS.profile[biome.id] ?? ROCKS.fallbackProfile;
    const seed = Math.floor(hash2(column, row, ROCKS.seed) * 1e6) + 1, parts = [], solids = [];
    // Every rock of the tile goes into one mesh: one draw call for the tile, and one per shadow cascade.
    const add = (rocks, x, z, yaw = 0) => {
      rocks.group.position.set(x, 0, z); rocks.group.rotation.y = yaw; rocks.group.updateMatrixWorld(true);
      for (const mesh of rocks.group.children) {
        parts.push(mesh.geometry.clone().applyMatrix4(mesh.matrixWorld));
        // Its box, turned as the rock is: what a host with physics makes solid.
        box.setFromBufferAttribute(mesh.geometry.getAttribute('position')).getSize(boxSize);
        if (Math.min(boxSize.x, boxSize.y, boxSize.z) < ROCKS.solidFrom) continue;
        solids.push({position: box.getCenter(boxCentre).applyMatrix4(mesh.matrixWorld).toArray(), halfExtents: boxSize.multiplyScalar(.5).toArray(), quaternion: mesh.getWorldQuaternion(turn).toArray()});
      }
      rocks.dispose();
    };
    const {paint} = paintAt(cx, cz), rocky = Math.min(1, paint.layers[LAYER.rock] * 1.5);
    add(createRocks({mode: 'scatter', environment: profile, seed, material, span: tile, size: ROCKS.scatterSize,
      count: Math.round(THREE.MathUtils.lerp(scatter[0], scatter[1], rocky)), heightAt: (x, z) => world.heightAt(cx + x, cz + z)}), cx, cz);
    if (hash2(column, row, ROCKS.seed + 1) < ROCKS.boulderChance) {
      const x = x0 + hash2(column, row, ROCKS.seed + 2) * tile, z = z0 + hash2(column, row, ROCKS.seed + 3) * tile;
      add(createRocks({mode: 'boulder', environment: profile, seed: seed + 1, material, size: ROCKS.boulderSize, heightAt: () => world.heightAt(x, z)}), x, z);
    }
    // The cliffs whose foot falls in this tile, on either wall.
    const {width, shoulder} = route.settings, offset = width / 2 + shoulder * cliffs.inset;
    for (let k = Math.ceil(z0 / cliffs.every); k * cliffs.every < z0 + tile; k++) for (const side of [-1, 1]) {
      const z = k * cliffs.every, x = route.routeX(z) + side * offset;
      if (x < x0 || x >= x0 + tile || z < 0 || z > route.length) continue;
      // The long side of a cliff runs along its local X: turned to run along the route.
      const along = Math.atan2(route.routeX(z + 1) - route.routeX(z - 1), 2);
      add(createRocks({mode: 'cliff', environment: profile, seed: seed + 2 + k * 2 + (side > 0), material, span: cliffs.span, size: cliffs.size,
        heightAt: () => world.heightAt(x, z)}), x, z, along - Math.PI / 2);
    }
    const geometry = mergeGeometries(parts);
    for (const part of parts) part.dispose();
    if (!geometry) throw Error('The rocks of a tile could not be merged');
    const mesh = new THREE.Mesh(geometry, material);
    mesh.receiveShadow = true;
    rockGroup.add(mesh);
    rockSolids.set(column + ',' + row, solids);
    tell({type: 'dressing:rocks', tile: column + ',' + row, rocks: solids});
    return mesh;
  }
  function updateRocks(focus) {
    const {tile, reach} = ROCKS, column0 = Math.floor(focus.x / tile), row0 = Math.floor(focus.z / tile);
    for (const [key, mesh] of rockTiles) {
      const [column, row] = key.split(',').map(Number), away = Math.max(Math.abs(column - column0), Math.abs(row - row0));
      mesh.castShadow = away <= ROCKS.shadowTiles;
      if (away <= reach + 1) continue;
      rockGroup.remove(mesh); mesh.geometry.dispose();
      rockTiles.delete(key);
      rockSolids.delete(key);
      tell({type: 'dressing:rocks-removed', tile: key});
    }
    let built = 0;
    // Nearest tiles first.
    for (let ring = 0; ring <= reach && built < ROCKS.tilesPerFrame; ring++) {
      for (let row = row0 - ring; row <= row0 + ring && built < ROCKS.tilesPerFrame; row++) for (let column = column0 - ring; column <= column0 + ring; column++) {
        if (Math.max(Math.abs(row - row0), Math.abs(column - column0)) !== ring) continue;
        const key = column + ',' + row;
        if (rockTiles.has(key)) continue;
        rockTiles.set(key, buildRockTile(column, row));
        if (++built >= ROCKS.tilesPerFrame) break;
      }
    }
    stats.rockTiles = rockTiles.size;
  }

  // ---- Grass
  const grassGroup = new THREE.Group(), meadow = createFreeVegetation({meadowBlades: true});
  grassGroup.name = 'grass';
  scene.add(grassGroup);
  const grassChunks = new Map(), green = new THREE.Color(GRASS.green), dry = new THREE.Color(GRASS.dry), tint = new THREE.Color();
  let grassJob = null, contactTracks = null;
  // Weighs the candidates of a chunk a few at a time, then lays its field.
  function* weighChunk(index) {
    const {chunk, half, spacing, from, size} = GRASS, placements = [], columns = Math.floor(2 * half / spacing), rows = Math.floor(chunk / spacing);
    let weighed = 0;
    for (let j = 0; j < rows; j++) for (let i = 0; i < columns; i++) {
      const z = index * chunk + (j + hash2(i, j, GRASS.seed + index)) * spacing;
      const x = route.routeX(z) - half + (i + hash2(j, i, GRASS.seed + index + 1)) * spacing;
      const {sample, paint} = paintAt(x, z), cover = Math.min(1, (paint.layers[LAYER.grass] + GRASS.underTrees * paint.layers[LAYER.forest]) * (1 - paint.sand));
      const chance = hash2(i + 7, j + 3, GRASS.seed + index + 2);
      if (cover > from && chance < cover * GRASS.fill && sample.height > world.waterLevel + GRASS.waterMargin) {
        tint.lerpColors(dry, green, paint.moisture);
        placements.push({x, y: sample.height - GRASS.sink, z, yaw: chance * TURN * 7, scale: THREE.MathUtils.lerp(size[0], size[1], hash2(i, j, GRASS.seed + 5) * cover), tint: tint.toArray()});
      }
      if (++weighed % GRASS.perFrame === 0) yield;
    }
    grassChunks.set(index, layChunk(placements));
  }
  const layChunk = placements => ({placements, clumps: placements.length, field: placements.length ? createGrassField({scene: grassGroup,
    geometries: meadow.grassGeometries, map: meadow.atlas, color: 0xffffff, placements, tileSize: GRASS.tileSize, flatColorMix: GRASS.flatColorMix,
    ...(contactTracks && {contactTracks, followTracks: true})}) : null});
  function updateGrass(dt, camera, focus) {
    const here = Math.floor(focus.z / GRASS.chunk), last = Math.floor((route.length - 1) / GRASS.chunk);
    for (const [index, {field}] of grassChunks) {
      if (Math.abs(index - here) <= GRASS.keep + 1) continue;
      field?.dispose();
      grassChunks.delete(index);
    }
    if (!grassJob) {
      const wanted = [0, ...Array.from({length: GRASS.keep}, (_, step) => [step + 1, -step - 1]).flat()].map(step => here + step)
        .find(index => index >= 0 && index <= last && !grassChunks.has(index));
      if (wanted !== undefined) grassJob = weighChunk(wanted);
    }
    if (grassJob?.next().done) grassJob = null;
    for (const {field, clumps} of grassChunks.values()) { stats.grassClumps += clumps; field?.update(dt, {camera, environment}); }
  }

  // ---- Turf
  const cleared = [];   // craters, {x, z, radius}: no grass stands there any more
  // What the turf finds at a point: the cover the clumps are weighed by, drier where the paint is; flowers on moist ground,
  // seed stems on dry, ferns and dead leaves on the forest floor. Stones are the rocks module's.
  function turfGround(x, z, out) {
    out.cover = 0;
    if (z < 0 || z > route.length - 1 || Math.abs(x - route.routeX(z)) > GRASS.half) { out.y = world.heightAt(x, z); return; }
    const {sample, paint} = paintAt(x, z), open = 1 - paint.sand;
    out.y = sample.height - GRASS.sink;
    out.scatter[TURF_SHARE.woodFloor] = paint.layers[LAYER.forest] * open;
    const cover = Math.min(1, (paint.layers[LAYER.grass] + GRASS.underTrees * paint.layers[LAYER.forest]) * open);
    if (cover <= GRASS.from || sample.height <= world.waterLevel + GRASS.waterMargin) return;
    for (const hole of cleared) if (Math.hypot(hole.x - x, hole.z - z) <= hole.radius) return;
    out.cover = Math.min(1, cover * GRASS.fill);
    out.grow = THREE.MathUtils.lerp(TURF.shortest, 1, cover);
    out.dry = 1 - paint.moisture;
    out.scatter[TURF_SHARE.flowers] = out.cover * paint.moisture;
    out.scatter[TURF_SHARE.seed] = out.cover * TURF.seed * out.dry;
  }
  const budget = createGrassTurfQuality(), groundPlants = createTurfPlants({stones: false});
  let turf = null;
  function resetTurf() { turf?.dispose(); turf = null; }
  // shortcut: the turf lies down only on a host's track mask (followTracks); its own mask would have to follow the corridor. Upgrade when a demo sweeps the world grass without tracks.
  const layTurf = () => createGrassTurf({scene, quality: budget, sample: turfGround, rings: TURF_RINGS.Light, windows: TURF_LIGHT_WINDOWS,
    color: GRASS.green, dryColor: GRASS.dry, clumping: TURF.clumping, layers: groundPlants.layers(),
    ...(contactTracks && {contactTracks, followTracks: true})});

  // ---- Trees
  const treeGroup = new THREE.Group(), species = [], trunks = [];
  treeGroup.name = 'trees';
  scene.add(treeGroup);
  if (trees) {
    const {spacing, band, clearance} = TREES, items = Object.fromEntries(Object.keys(TREES.heights).map(name => [name, []]));
    for (let j = 0; j * spacing < route.length; j++) for (let i = 0; i * spacing < band * 2; i++) {
      const z = (j + hash2(i, j, TREES.seed)) * spacing, x = route.routeX(z) - band + (i + hash2(j, i, TREES.seed + 1)) * spacing;
      if (Math.abs(x - route.routeX(z)) < clearance) continue;
      const rule = TREES.biomes[biomeAt(z).id];
      if (!rule) continue;
      const {sample, paint} = paintAt(x, z);
      const cover = rule.density * (paint.layers[LAYER.forest] + TREES.grassShare * paint.layers[LAYER.grass]);
      if (hash2(i + 11, j + 5, TREES.seed + 2) >= cover || sample.slope > TREES.maxSlope || sample.height < world.waterLevel + TREES.waterMargin) continue;
      // The species: drawn by its share of the biome's mix.
      let draw = hash2(i + 3, j + 17, TREES.seed + 3), name;
      for (const [candidate, share] of Object.entries(rule.mix)) { name = candidate; if ((draw -= share) < 0) break; }
      const [low, high] = TREES.heights[name], list = items[name], h = THREE.MathUtils.lerp(low, high, hash2(i, j, TREES.seed + 4));
      list.push({x, y: sample.height, z, h, variant: list.length});
      if (TREES.trunk[name]) trunks.push({x, y: sample.height, z, h, radius: h * TREES.trunk[name]});
    }
    for (const [profile, list] of Object.entries(items)) {
      if (!list.length) continue;
      stats.treesLoading++;
      loadTreeModels({scene: treeGroup, profile, items: list, environment, renderer, distanceTest: true, lights: scene}).then(plants => {
        if (disposed) { plants.dispose(); return; }
        // The modelled tiers cast shadows; the flat cards do not.
        plants.group.traverse(mesh => { if (mesh.isInstancedMesh && !mesh.material.isMeshBasicMaterial) mesh.castShadow = true; });
        species.push({plants, count: list.length});
        stats.trees += list.length;
      }).catch(error => report(new Error(`Could not load the ${profile} trees: ${error.message}`))).finally(() => { stats.treesLoading--; });
    }
  }

  let disposed = false, sortedTrees = false;
  const sortedAt = new THREE.Vector3(Infinity, Infinity, Infinity), sortedFor = {lod: 0, impostor: 0};
  return {
    settings, stats, groundPlants, resetTurf, budget,
    // Hooks for a host with physics. trunks: where the trees stand, [{x, y, z, h, radius}] (m). subscribe(listener) hears
    // 'dressing:rocks' ({tile, rocks: [{position, halfExtents, quaternion}]}: the boxes of a tile's larger rocks) as each
    // tile is laid, the tiles already laid first, and 'dressing:rocks-removed' ({tile}); it returns unsubscribe.
    trunks,
    subscribe(listener) {
      listeners.add(listener);
      for (const [tile, rocks] of rockSolids) listener({type: 'dressing:rocks', tile, rocks});
      return () => listeners.delete(listener);
    },
    // Hook: the ground within radius m of (x, z) was blown away (a crater): the grass that stood there is gone.
    clearGrass(x, z, radius) {
      cleared.push({x, z, radius});
      turf?.refresh();
      for (const [index, chunk] of grassChunks) {
        const kept = chunk.placements.filter(site => Math.hypot(site.x - x, site.z - z) > radius);
        if (kept.length === chunk.placements.length) continue;
        chunk.field?.dispose();
        grassChunks.set(index, layChunk(kept));
      }
    },
    probed: [rockGroup, treeGroup],   // what the light probes are meant for: the things that stand on the ground
    // Hook: something passed through the grass. The grass tool lays its blades along the sweep and lets them recover.
    sweep(stretch) {
      if (!settings.grass || settings.grassKind !== 'Clumps' || contactTracks) return;
      for (const {field} of grassChunks.values()) field?.addSweep(stretch);
    },
    // Hook: the grass follows a ground's track mask (the All tools demo's recipe), so its blades stay down wherever the
    // ground is marked. The chunks already laid are laid again with it; null returns them to sweeps.
    followTracks(mask) {
      contactTracks = mask ?? null;
      resetTurf();
      for (const {field} of grassChunks.values()) field?.dispose();
      grassChunks.clear();
      grassJob = null;
    },
    update(dt, camera, focus, now) {
      const turfed = settings.grass && settings.grassKind === 'Turf';
      const clumps = settings.grass && !turfed;
      if (grassGroup.visible && !clumps) for (const {field} of grassChunks.values()) field?.clear();
      rockGroup.visible = settings.rocks; grassGroup.visible = clumps; treeGroup.visible = settings.trees;
      stats.grassClumps = 0;
      if (settings.rocks) updateRocks(focus);
      if (grassGroup.visible) updateGrass(dt, camera, focus);
      stats.grassBlades = 0;
      if (turfed) {
        turf ??= layTurf();
        turf.update(dt, {now, camera, environment});
        stats.grassBlades = turf.stats.blades;
      } else if (turf) turf.group.visible = false;
      if (settings.trees) {
        // The trees are sorted into their tiers again only once the camera has moved, or a species has come in.
        const moved = camera.position.distanceTo(sortedAt) >= TREES.refreshStep || sortedFor.lod !== settings.treeLod || sortedFor.impostor !== settings.treeImpostor || sortedTrees !== species.length;
        for (const {plants, count} of species) {
          plants.update(dt);
          if (moved) plants.updateDistance(camera, settings.treeLod, count, Math.max(settings.treeLod, settings.treeImpostor));
        }
        if (moved) {
          stats.treeTiers = species.reduce(([near, far, cards], {plants}) => [near + plants.nearCount + plants.transitionCount, far + plants.farCount, cards + plants.impostorCount], [0, 0, 0]);
        }
        if (moved) { sortedAt.copy(camera.position); sortedFor.lod = settings.treeLod; sortedFor.impostor = settings.treeImpostor; sortedTrees = species.length; }
      }
    },
    dispose() {
      disposed = true;
      for (const mesh of rockTiles.values()) mesh.geometry.dispose();
      for (const material of rockMaterials.values()) material.dispose();
      for (const texture of rockTextures) texture.dispose();
      for (const {field} of grassChunks.values()) field?.dispose();
      turf?.dispose();
      meadow.atlas.dispose(); for (const geometry of meadow.grassGeometries) geometry.dispose();
      for (const {plants} of species) plants.dispose();
      scene.remove(rockGroup, grassGroup, treeGroup);
    },
  };
}
