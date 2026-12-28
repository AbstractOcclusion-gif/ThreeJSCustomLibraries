// Exclude whole masonry sections where the static flight strips would
// obstruct the graded road. Restore their original index on return to Fly.
export function openPassage(scene, network) {
  const restore = [],
    hit = {};
  for (const [name, size] of [
    ['Walls', 18],
    ['Bridges', 36],
  ]) {
    const mesh = scene.getObjectByName(name);
    if (!mesh) continue;
    const old = mesh.geometry,
      points = old.attributes.position;
    const kept = [];
    for (let i = 0; i < points.count; i += size) {
      let blocked = false;
      for (let j = i; j < i + size; j++) {
        const x = points.getX(j),
          z = points.getZ(j);
        if (x < 620 || !network.project(x, z, hit)) continue;
        if (
          hit.r < hit.w + (name === 'Bridges' ? 1.3 : 0.24) &&
          points.getY(j) > hit.h - 0.6 &&
          points.getY(j) < hit.h + 3.1
        ) {
          blocked = true;
          break;
        }
      }
      if (!blocked) for (let k = i; k < i + size; k++) kept.push(k);
    }
    const g = old.clone();
    g.setIndex(kept);
    mesh.geometry = g;
    restore.push(() => {
      mesh.geometry = old;
      g.dispose();
    });
  }
  return () => restore.forEach((fn) => fn());
}
