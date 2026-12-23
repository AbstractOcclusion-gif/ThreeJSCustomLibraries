import {makeFrontages} from '../france/finish.js';

// Both survey bakes encode wall quads as two triangles followed by roof
// triangles. Recover the perimeter, dropping splits along the roof ridge.
// The live renderer still decides which footprints can take decorations.
export function surveyLots(town, dx = 0, dz = 0) {
  const records = [],
    lots = [],
    outline = [],
    styles = [];
  let ceiling = -Infinity;
  for (let i = 0; i < town.length;) {
    const kind = town[i + 8];
    if (kind !== 1 && kind !== 3) {
      i += 27;
      continue;
    }
    const start = i,
      ring = [];
    let top = Infinity,
      ridge = -Infinity;
    while (i + 53 < town.length && town[i + 8] === kind && town[i + 35] === kind) {
      ring.push([dx + town[i] / 32, dz + town[i + 2] / 32]);
      top = Math.min(top, town[i + 46] / 32);
      ridge = Math.max(ridge, town[i + 46] / 32);
      i += 54;
    }
    if (i === start) {
      i += 27;
      continue;
    }
    if (town[i + 8] !== 2 || ring.length < 4 || ring.length > 8) continue;
    const corners = ring.filter(([x, z], k) => {
      const [a, b] = ring[(k + ring.length - 1) % ring.length],
        [c, d] = ring[(k + 1) % ring.length];
      return Math.abs((x - a) * (d - b) - (z - b) * (c - a)) > 0.065 * Math.hypot(c - a, d - b);
    });
    if (corners.length !== 4) continue;
    const [[ax, az], [bx, bz], [cx, cz]] = corners;
    const w = Math.hypot(bx - ax, bz - az) / 2,
      d = Math.hypot(cx - bx, cz - bz) / 2;
    const height = top - town[start + 1] / 32 - 2;
    if (height < 2.2 || height > 90) continue;
    const angle = -Math.atan2(bz - az, bx - ax);
    const p = outline.length;
    for (const pair of corners) outline.push(...pair);
    records.push([p, p + 8, 0]);
    lots.push(
      (ax + cx) / 2,
      top,
      (az + cz) / 2,
      angle + (w < d ? Math.PI / 2 : 0),
      Math.max(w, d),
      Math.min(w, d),
      height,
      ridge - top,
    );
    styles.push(
      town[i + 5],
      town[i + 6],
      town[i + 7],
      kind === 1 ? 1 : 0,
      town[start + 5],
      town[start + 6],
      town[start + 7],
      Math.max(1, Math.round(height / 3)),
      49,
      81,
      74,
      kind === 3 ? 3 : 0,
      0,
      0,
      0,
      0,
    );
    ceiling = Math.max(ceiling, ridge);
  }
  return {records, ceiling, lots: new Float32Array(lots), outline, styles: new Uint8Array(styles)};
}

// One owner per survey, using the same distance budget and detail batches
// as streamed towns. Hold no references to evicted page geometry.
export function surveyFrontages(group, u, horizon) {
  const renderer = makeFrontages(),
    cache = new WeakMap();
  const wet = {value: 0};
  return {
    update(page, houses, state, forward, level) {
      if (!page || !houses?.visible || state.trimEnabled === false) {
        renderer.update(null, state, forward, level);
        return;
      }
      let entry = cache.get(page);
      if (!entry || entry.view.town !== houses) {
        const map = surveyLots(page.town, horizon ? page.x * 500 : 0, horizon ? page.z * 500 : 0);
        entry = {
          map,
          view: {group, town: houses, uniforms: {...u, localWet: wet}, local: (v) => v, curved: horizon},
        };
        cache.set(page, entry);
      }
      wet.value = (state.sky?.rain || 0) * (1 - (state.sky?.weights?.snowy || 0));
      renderer.update(entry, state, forward, level);
    },
    dispose: renderer.reset,
  };
}
