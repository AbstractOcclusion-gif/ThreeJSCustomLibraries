import * as T from 'three';
import {createGrassClumpGeometries} from '../../src/vegetation/free-assets.js';

// A mass of fine blades under six individually curved tips. Keep the
// existing meadow blade topology and two instance buffers. UV.x < 0
// denotes a solid tip, so this still renders in one grass draw.
export function grassPatches(meadow, root, variant) {
  const [planes, spare] = createGrassClumpGeometries({rect: [0, 0, 1, 1], height: 1, width: 1.55, cards: 3});
  const positions = Array.from(planes.attributes.position.array);
  const uv = Array.from(planes.attributes.uv.array);
  const bends = Array.from(planes.attributes.bendWeight.array);
  const indices = bends.map((_, i) => i);
  const p = meadow.attributes.position;
  for (let blade = 0; blade < 6; blade++) {
    const start = bends.length;
    const height = 1.04 + 0.095 * (blade % 3);
    for (const k of [0, 1, 4, 5, 6]) {
      const i = blade * 8 + k;
      const x = p.getX(i),
        z = p.getZ(i);
      const mid = k === 6 ? i + 1 : k % 2 ? i - 1 : i + 1;
      // Narrow the ribbon about its own centre without narrowing the fan.
      positions.push(0.7 * x + 0.3 * p.getX(mid), p.getY(i) * height, 0.7 * z + 0.3 * p.getZ(mid));
      uv.push(-1, 0);
      bends.push(meadow.attributes.bendWeight.getX(i));
    }
    for (const i of [0, 1, 2, 1, 3, 2, 2, 3, 4]) indices.push(start + i);
  }
  planes.dispose();
  spare.dispose();
  const g = new T.InstancedBufferGeometry();
  g.setIndex(indices);
  g.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
  g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
  g.setAttribute('bendWeight', new T.Float32BufferAttribute(bends, 1));
  g.setAttribute('root', root);
  g.setAttribute('variant', variant);
  return g;
}
