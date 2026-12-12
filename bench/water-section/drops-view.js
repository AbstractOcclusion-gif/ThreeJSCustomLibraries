// The drops of a water section (water on its way through dug ground), drawn as soft discs just behind the cut,
// wide and faint enough to run into each other: a full tunnel reads as one body of water.
import * as THREE from 'three';
import {createSoftDiscTexture} from '../../src/particles/water/index.js';

// size: the disc's width, in drop radii. hardness: the share of it that is full colour (the rest fades out).
const LOOK = Object.freeze({color: 0x3c8a8c, opacity: .6, size: 4.5, hardness: .15, texture: 64});
const BEHIND_CUT = 1;   // drop radii between the cut and the discs

// drops: section.drops. camera: the page's (a perspective one, its lens kept). front: z of the cut. Returns {update() (once per frame), dispose()}.
export function createDropsView({scene, camera, drops, front}) {
  const {capacity, radius} = drops.settings, position = new THREE.BufferAttribute(new Float32Array(capacity * 3), 3);
  const geometry = new THREE.BufferGeometry().setAttribute('position', position);
  const map = createSoftDiscTexture(THREE, LOOK.texture, LOOK.hardness);
  const material = new THREE.PointsMaterial({map, color: LOOK.color, opacity: LOOK.opacity, 
    // Points are sized for a lens of 90 degrees: the camera's own scale brings the size back to metres.
    size: radius * LOOK.size * camera.projectionMatrix.elements[5], transparent: true, depthWrite: false});
  const points = new THREE.Points(geometry, material);
  points.frustumCulled = false;   // its points move every frame
  scene.add(points);
  return {
    update() {
      const at = position.array, z = front - radius * BEHIND_CUT;
      for (let i = 0; i < drops.count; i++) { at[i * 3] = drops.x[i]; at[i * 3 + 1] = drops.y[i]; at[i * 3 + 2] = z; }
      geometry.setDrawRange(0, drops.count);
      position.needsUpdate = true;
    },
    dispose() { scene.remove(points); geometry.dispose(); material.dispose(); map.dispose(); },
  };
}
