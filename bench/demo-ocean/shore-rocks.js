// Rocks on the test island's south beach: some on the sand, some in the swash, some standing in the surf.
import * as THREE from 'three';
import {createRocks} from '../../src/rocks/index.js';
import {applyShoreWetness} from '../../src/terrain/index.js';

const TEXTURES = import.meta.glob('../../assets/terrain/rock_wall_02/{color,normal}.jpg', {eager: true, query: '?url', import: 'default'});
const BURIAL = .42;   // share of each rock in the sand: past its widest ring, so no undercut shows
const LOOK = {roughness: .92, repeat: .35, tint: [2.5, 2.3, 2]};   // texture repeats per metre; the texture is dark, the beach is pale
// [x, z, size, seed]: metres in the world, times the kit's boulder.
const LAYOUT = [
  [7, -127, 3.4, 3], [13, -124.8, 3.7, 8], [2, -125.4, 2.9, 21], [21, -120.5, 4.6, 5],   // in the surf
  [-4, -136.5, .8, 13], [-9.5, -133, 1.3, 34], [-6.8, -135, .45, 2], [-2.6, -137.6, .3, 55],   // in the swash
  [-13, -145, 1.1, 7], [2.5, -143.5, .5, 11], [-11, -143.4, .35, 19],   // on the sand
];

// Returns {group, dispose}. coast: {collisionHeightAt(x, z), subscribe?(listener)}; the rocks follow it when it is built again.
export function createShoreRocks({scene, ocean, coast, layout = LAYOUT}) {
  const loader = new THREE.TextureLoader(), material = new THREE.MeshStandardMaterial({color: new THREE.Color(...LOOK.tint), roughness: LOOK.roughness});
  for (const [slot, role] of [['map', 'color'], ['normalMap', 'normal']]) {
    const texture = material[slot] = loader.load(TEXTURES[`../../assets/terrain/rock_wall_02/${role}.jpg`]);
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    texture.repeat.setScalar(LOOK.repeat);
    if (role === 'color') texture.colorSpace = THREE.SRGBColorSpace;
  }
  applyShoreWetness(material, ocean.shoreBinding);
  const group = new THREE.Group();
  let parts = [];
  scene.add(group);
  function clear() { for (const part of parts) part.dispose(); parts = []; }
  function build() {
    clear();
    for (const [x, z, size, seed] of layout) {
      const rock = createRocks({mode: 'boulder', environment: 'coast', burial: BURIAL, size, seed, material, heightAt: () => coast.collisionHeightAt(x, z) ?? 0});
      rock.group.position.set(x, 0, z);
      group.add(rock.group);
      parts.push(rock);
    }
    ocean.setRocks(group);
  }
  build();
  const unsubscribe = coast.subscribe?.(build);
  return {group, dispose() {
    unsubscribe?.();
    ocean.setRocks(null);
    clear();
    group.removeFromParent();
    material.map.dispose(); material.normalMap.dispose(); material.dispose();
  }};
}
