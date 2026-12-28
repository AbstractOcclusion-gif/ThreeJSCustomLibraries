import * as T from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';

// The library's EZ-Tree oak (assets/trees, the editor's LOD2 export) as a
// template for the forest's near trees: one unit tall and one unit in
// radius, with the attributes forest.js already scales, sways and lights.
const OAK = new URL('../../assets/trees/ez-oak-lod2.glb', import.meta.url);
// forest.js reads any vertex colour whose red and blue differ as wood.
const WOOD = [1, 1, 0],
  FOLIAGE = [1, 1, 1];
export const CROWN = {
  reach: 0.85, // share of the leaves inside the planted radius; the few long boughs overhang it
  spread: 1.7, // leaf cards grown about their centres, so the light LOD2 crown reads as closed
  sway: 2, // wind reaches the crown, not the foot
  corners: 4, // EZ-Tree writes each leaf card as four vertices in a row
};

// branches, leaves: the model's two geometries. repeat: the bark texture's
// own UV scale, baked in because the forest shader samples plain UVs.
export function treeTemplate(branches, leaves, repeat) {
  const leaf = leaves.attributes.position;
  if (leaf.count % CROWN.corners) throw Error('EZ-Tree leaves are not four-cornered cards');
  let height = 0;
  const reaches = new Float32Array(leaf.count);
  for (let i = 0; i < leaf.count; i++) {
    height = Math.max(height, leaf.getY(i));
    reaches[i] = Math.hypot(leaf.getX(i), leaf.getZ(i));
  }
  const radius = reaches.sort()[Math.floor((leaf.count - 1) * CROWN.reach)];
  const centre = new T.Vector3(),
    corner = new T.Vector3();
  function part(source, card, scale) {
    const count = source.attributes.position.count,
      position = source.attributes.position.clone(),
      uv = source.attributes.uv.clone();
    const sway = new Float32Array(count),
      flag = new Float32Array(count).fill(card),
      color = new Float32Array(count * 3);
    if (card)
      for (let i = 0; i < count; i += CROWN.corners) {
        centre.set(0, 0, 0);
        for (let k = 0; k < CROWN.corners; k++) centre.add(corner.fromBufferAttribute(position, i + k));
        centre.divideScalar(CROWN.corners);
        for (let k = 0; k < CROWN.corners; k++) {
          corner
            .fromBufferAttribute(position, i + k)
            .sub(centre)
            .multiplyScalar(CROWN.spread)
            .add(centre);
          position.setXYZ(i + k, corner.x, corner.y, corner.z);
        }
      }
    for (let i = 0; i < count; i++) {
      position.setXYZ(i, position.getX(i) / radius, position.getY(i) / height, position.getZ(i) / radius);
      uv.setXY(i, uv.getX(i) * scale.x, uv.getY(i) * scale.y);
      sway[i] = Math.max(0, position.getY(i)) ** CROWN.sway;
      color.set(card ? FOLIAGE : WOOD, i * 3);
    }
    const geometry = new T.BufferGeometry();
    geometry.setAttribute('position', position);
    geometry.setAttribute('normal', source.attributes.normal.clone());
    geometry.setAttribute('uv', uv);
    geometry.setAttribute('color', new T.BufferAttribute(color, 3));
    geometry.setAttribute('sway', new T.BufferAttribute(sway, 1));
    geometry.setAttribute('leaf', new T.BufferAttribute(flag, 1));
    geometry.setIndex(source.index.clone());
    return geometry;
  }
  const pieces = [part(branches, 0, repeat), part(leaves, 1, {x: 1, y: 1})];
  const template = mergeGeometries(pieces);
  for (const piece of pieces) piece.dispose();
  return template;
}

export async function loadEzTree() {
  const response = await fetch(OAK);
  if (!response.ok) throw Error('EZ-Tree oak could not load');
  const {scene} = await new GLTFLoader().parseAsync(await response.arrayBuffer(), '');
  const parts = {};
  scene.traverse((node) => {
    if (node.isMesh) parts[node.material.name] = node;
  });
  const {branches, leaves} = parts;
  if (!branches?.material.map || !leaves?.material.map) throw Error('EZ-Tree oak has no textured branches and leaves');
  const bark = branches.material.map,
    foliage = leaves.material.map;
  bark.wrapS = bark.wrapT = T.RepeatWrapping;
  return {
    template: treeTemplate(branches.geometry, leaves.geometry, bark.repeat),
    bark,
    foliage,
    enabled: true,
    dispose() {
      // Free every map and buffer of the loaded model, not only the two in use.
      scene.traverse((node) => {
        if (!node.isMesh) return;
        node.geometry.dispose();
        for (const value of Object.values(node.material)) if (value?.isTexture) value.dispose();
        node.material.dispose();
      });
    },
  };
}
