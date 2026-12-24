import {canopyLab} from '../forest/canopy.js';
import {restoreIndex} from '../forest/geometry.js';

// Dirty ranges are in floats, shared by the tree and form attributes. An
// invisible mesh may still have an earlier change waiting for its first draw.
export function markCrowns(batch, first, end) {
  if (end <= first) return 0;
  const pending = batch.updateRanges[0];
  if (pending) {
    first = Math.min(first, pending.start);
    end = Math.max(end, pending.start + pending.count);
  }
  batch.clearUpdateRanges();
  batch.addUpdateRange(first, end - first);
  batch.needsUpdate = true;
  return (end - first) * batch.array.BYTES_PER_ELEMENT;
}

// Both local surveys pack dimensions in 1/32 m. Only height fades with
// distance. Compare in GPU precision so a stationary fade never dirties a row.
export function surveyCrowns(mesh) {
  const g = mesh.geometry, batch = g.attributes.tree.data, target = batch.array;
  const classic = mesh.material;
  const card = classic && canopyLab.variant(classic);
  g.addEventListener('dispose', () => restoreIndex(g));
  let next = 0, first = target.length, end = 0;
  return {
    append(records, i, x, y, z, fade) {
      if (card && !canopyLab.keep(x, z, y)) return;
      const height = Math.fround(records[i + 3] / 32 * fade),
        radius = records[i + 4] / 32, tint = records[i + 5] / 32;
      const at = next;
      next += 6;
      if (target[at] === x && target[at + 1] === y && target[at + 2] === z &&
          target[at + 4] === radius && target[at + 5] === tint) {
        if (target[at + 3] === height) return;
        first = Math.min(first, at + 3);
        end = at + 4;
      } else {
        target[at] = x;
        target[at + 1] = y;
        target[at + 2] = z;
        target[at + 4] = radius;
        target[at + 5] = tint;
        first = Math.min(first, at);
        end = next;
      }
      target[at + 3] = height;
    },
    finish() {
      const count = next / 6;
      if (count && card) canopyLab.bind(mesh, classic, card);
      mesh.visible = count > 0;
      g.instanceCount = count;
      markCrowns(batch, first, end);
      next = end = 0;
      first = target.length;
      return count;
    },
  };
}
