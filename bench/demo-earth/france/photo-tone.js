import {NODES, setOf} from './harmony.js';

// A borrowed photograph must keep the grid that coloured its own mesh.
// The grid stores *square roots* of colour gains. Interpolating before
// taking that root again on a finer tile would change the tone at a join.
export function borrowTone(out, source, tile, scale) {
  const last = NODES - 1;
  for (let j = 0; j < NODES; j++) {
    const y = ((tile.y % scale) * last + j) / scale;
    const b = Math.min(Math.floor(y), last - 1), v = y - b;
    for (let i = 0; i < NODES; i++) {
      const x = ((tile.x % scale) * last + i) / scale;
      const a = Math.min(Math.floor(x), last - 1), u = x - a;
      const k = b * NODES + a, dst = out[j * NODES + i];
      for (let c = 0; c < 3; c++) {
        const north = source[k].getComponent(c) * (1 - u) + source[k + 1].getComponent(c) * u;
        const south = source[k + NODES].getComponent(c) * (1 - u) + source[k + NODES + 1].getComponent(c) * u;
        dst.setComponent(c, north * (1 - v) + south * v);
      }
    }
  }
}

export function photoTones(harmony, season) {
  let serial = 0;
  return {
    // All owners are updated in the first pass, before any child can borrow.
    update(p, seasonRevision) {
      const v = p.view, gains = v.uniforms.gains;
      if (!p.texture) {
        gains.needsUpdate = false;
        v.toneSerial = 0;
        return;
      }
      if (!v.toneSerial || v.origin !== p.origins.rgb) {
        v.origin = p.origins.rgb;
        v.photoSet = setOf(p);
        v.toneSerial = 0;
      }
      const revision = harmony.revisionOf(v.photoSet);
      const {on, strength} = harmony.tweaks;
      if (v.toneSerial && v.photoRevision === revision && v.seasonRevision === seasonRevision &&
          v.matchOn === on && v.matchStrength === strength) return;
      v.photoRevision = revision;
      v.seasonRevision = seasonRevision;
      v.matchOn = on;
      v.matchStrength = strength;
      const matched = harmony.write(gains.value, v.photoSet, p);
      gains.needsUpdate = season.apply(gains.value, p) || matched;
      v.toneSerial = ++serial;
    },
    borrow(p, above, scale) {
      const v = p.view, source = above.view;
      if (v.borrowedSerial === source.toneSerial) return;
      v.borrowedSerial = source.toneSerial;
      v.parentMatched = source.uniforms.gains.needsUpdate;
      if (v.parentMatched) borrowTone(v.uniforms.parentGains.value, source.uniforms.gains.value, p, scale);
    },
  };
}
