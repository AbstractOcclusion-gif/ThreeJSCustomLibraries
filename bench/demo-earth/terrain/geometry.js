import {BufferGeometry, InterleavedBuffer, InterleavedBufferAttribute, Mesh, BufferAttribute} from 'three';
import {meshIndices, STRIDE} from './patch.js';
const indices = meshIndices();
export function makeMesh(tile, buffer, material) {
  const geom = new BufferGeometry(),
    data = new InterleavedBuffer(buffer, STRIDE);
  geom.setIndex(new BufferAttribute(indices, 1));
  for (const [name, n, offset] of [
    ['position', 3, 0],
    ['normal', 3, 3],
    ['uv', 2, 6],
    ['coarse', 4, 8],
  ])
    geom.setAttribute(name, new InterleavedBufferAttribute(data, n, offset));
  const mesh = new Mesh(geom, material);
  mesh.frustumCulled = false;
  mesh.userData = {tile, bytes: buffer.byteLength + indices.byteLength};
  mesh.onBeforeRender = (_r, _s, _c, _g, active = material) => {
    material.uniforms.patchLevel.value = tile.z;
    material.uniforms.lod.value.set(mesh.userData.refine ?? 1, mesh.userData.distance ?? 0);
    active.uniformsNeedUpdate = true;
  };
  return mesh;
}
export function disposeMesh(mesh) {
  mesh.removeFromParent();
  mesh.geometry.dispose();
}
