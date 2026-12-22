import {TilesRendererBase} from '../vendor/nasa/src/core/renderer/tiles/TilesRendererBase.js';
import {LRUCache} from '../vendor/nasa/src/core/renderer/utilities/LRUCache.js';
import {PriorityQueue} from '../vendor/nasa/src/core/renderer/utilities/PriorityQueue.js';
import {DownloadPriorityQueue} from '../vendor/nasa/src/core/renderer/utilities/DownloadPriorityQueue.js';
import {children, roots, MESH_BUDGET, MAX_TILES, REQUESTS, ERROR_PX, LAST_LEVEL} from './projection.js';
import {makeMesh, disposeMesh} from './geometry.js';

function node(patch) {
  return {
    patch,
    refine: 'REPLACE',
    geometricError: patch.error,
    boundingVolume: {sphere: [...patch.center.toArray(), patch.radius]},
    content: {uri: patch.id + '.grid'},
    children: [],
  };
}
// Use the upstream engine's real traversal, parent replacement, queues and eviction.
// The in-memory content adapter avoids comparing GLB/network costs with worker grids.
class OfflineTiles extends TilesRendererBase {
  constructor(provider, material) {
    super('https://offline.invalid/earth/tileset.json');
    this.provider = provider;
    this.material = material;
    this.generated = 0;
    this.evicted = 0;
    this.draw = [];
    this.lruCache = Object.assign(new LRUCache(), {
      unloadPriorityCallback: this.lruCache.unloadPriorityCallback,
      minSize: Math.floor(MAX_TILES * 0.75),
      maxSize: MAX_TILES,
      maxBytesSize: MESH_BUDGET,
      minBytesSize: MESH_BUDGET * 0.75,
      autoMarkUnused: false,
    });
    this.downloadQueue = Object.assign(new DownloadPriorityQueue(), {
      priorityCallback: this.downloadQueue.priorityCallback,
      maxJobsPerOrigin: REQUESTS,
    });
    this.parseQueue = Object.assign(new PriorityQueue(), {
      priorityCallback: this.parseQueue.priorityCallback,
      maxJobs: REQUESTS,
    });
    this.errorTarget = ERROR_PX;
    this.loadAncestors = true;
    this.maxTilesProcessed = Infinity;
  }
  async loadRootTileset() {
    const root = {
      refine: 'REPLACE',
      geometricError: 1e6,
      boundingVolume: {sphere: [0, 0, 0, 6380]},
      children: roots().map(node),
    };
    const set = {root, asset: {version: '1.1'}, geometricError: 1e6};
    await this.preprocessTileset(set, this.rootURL);
    return set;
  }
  ensureChildrenArePreprocessed(tile, force) {
    if (tile.patch && tile.patch.z < LAST_LEVEL && tile.children.length === 0 && this.view) {
      const m = this.view.measure(tile.patch, {});
      if (m.inView && m.error > this.errorTarget) tile.children = children(tile.patch).map(node);
    }
    super.ensureChildrenArePreprocessed(tile, force);
  }
  calculateTileViewError(tile, out) {
    if (tile.patch) this.view.measure(tile.patch, out);
    else Object.assign(out, {inView: true, error: Infinity, distanceFromCamera: 0});
  }
  async fetchData(url) {
    // Virtual 3D Tiles content names are tile addresses, never HTTP requests.
    return new URL(url).pathname.split('/').pop();
  }
  async parseTile(name, tile, extension, url, signal) {
    if (name !== tile.content.uri) throw Error('Incorrect terrain address');
    const {buffer, epoch} = await this.provider.request(tile.patch, signal);
    if (signal.aborted) return;
    const mesh = makeMesh(tile.patch, buffer, this.material);
    mesh.userData.epoch = epoch;
    tile.engineData.scene = mesh;
    this.resourceTracker.track(tile, mesh, {bytes: mesh.userData.bytes, dispose: disposeMesh});
    this.generated++;
  }
  disposeTile(tile) {
    if (tile.engineData.scene) this.evicted++;
    super.disposeTile(tile);
    tile.engineData.scene = null;
  }
  step(view) {
    this.view = view;
    this.update();
    this.draw.length = 0;
    for (const tile of this.visibleTiles) if (tile.engineData.scene) this.draw.push(tile.engineData.scene);
    // Retire cold implicit subdivisions only after all descendant content has left the LRU.
    if (this.root && this.frameCount % 90 === 0) {
      const prune = (t) => {
        let occupied = this.lruCache.has(t) || t.traversal?.lastFrameVisited >= this.frameCount - 120;
        for (const kid of t.children) if (prune(kid)) occupied = true;
        if (!occupied && t.patch) t.children.length = 0;
        return occupied;
      };
      prune(this.root);
    }
    return {
      draw: this.draw,
      bytes: this.lruCache.cachedBytes,
      generated: this.generated,
      evicted: this.evicted,
      queue: this.loadingTiles.size,
      cached: this.stats.loaded,
    };
  }
}
export const nasaTree = (provider, material) => new OfflineTiles(provider, material);
