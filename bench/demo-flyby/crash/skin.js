import * as T from 'three';
import {parts} from './airframe.js';

// Flight 17 uses shared material batches. Partition indexed triangles in
// aircraft space, preserving normals and atlas UVs, without altering the GLB.
function section(name, x, y, z, span) {
  if (name.startsWith('haleror') || z > 2.65) return 'tail';
  if (name.startsWith('xtras_4') || name.startsWith('xtras_3')) return 'engine';
  if (name === 'xtras_2_xtra_0' && y < -0.49) return 'gear';
  if (name === 'xtras_2_Altbody_0' && z > -0.95 && y < -0.43) return 'gear';
  if (span > 0.77 && z < 1.2) return x < 0 ? 'port' : 'starboard';
  return 'cabin';
}
export function splitSkin(model, profile) {
  const layout = profile?.parts ?? parts;
  const groups = {},
    geometries = [],
    materials = [];
  for (const key of Object.keys(layout)) {
    groups[key] = new T.Group();
    groups[key].name = key;
  }
  const inv = new T.Matrix4();
  model.updateWorldMatrix(true, true);
  inv.copy(model.parent.matrixWorld).invert();
  model.traverse((mesh) => {
    if (!mesh.isMesh || mesh.userData.trim || mesh.name === 'Propeller exposure') return;
    const g = mesh.geometry.clone().applyMatrix4(new T.Matrix4().multiplyMatrices(inv, mesh.matrixWorld));
    const v = g.attributes.position,
      indices = g.index.array,
      bins = {};
    for (let i = 0; i < indices.length; i += 3) {
      const a = indices[i],
        b = indices[i + 1],
        c = indices[i + 2];
      const mean = (get) => (get.call(v, a) + get.call(v, b) + get.call(v, c)) / 3;
      const span = Math.max(Math.abs(v.getX(a)), Math.abs(v.getX(b)), Math.abs(v.getX(c)));
      const key = (profile?.section ?? section)(mesh.name, mean(v.getX), mean(v.getY), mean(v.getZ), span);
      (bins[key] ??= []).push(a, b, c);
    }
    let mat = mesh.material;
    if (profile && mat.transparent) {
      mat = mat.clone();
      mat.opacity = 1;
      mat.transparent = false;
      mat.depthWrite = true;
      materials.push(mat);
    }
    if (Array.isArray(mat)) {
      mat = mat[0].clone();
      mat.transparent = false;
      mat.opacity = 1;
      materials.push(mat);
    }
    for (const [key, triangles] of Object.entries(bins)) {
      const geo = new T.BufferGeometry();
      for (const [name, attr] of Object.entries(g.attributes)) geo.setAttribute(name, attr);
      geo.setIndex(triangles);
      geometries.push(geo);
      const m = new T.Mesh(geo, mat);
      m.position.fromArray(layout[key].center).negate();
      groups[key].add(m);
    }
  });
  return {
    groups,
    dispose() {
      for (const group of Object.values(groups)) group.removeFromParent();
      for (const resource of [...geometries, ...materials]) resource.dispose();
    },
  };
}
