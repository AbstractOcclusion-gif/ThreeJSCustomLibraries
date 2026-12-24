import {wrapX} from './grid.js';
import {BAKE_ZOOM, bakedGain, hasBakedGain} from './colour-bake.js';

// One colour across providers. IGN, PNOA and Sentinel photograph the same ground with
// another exposure, white balance and season. Sentinel is the one source that covers
// both sides of every border, so its broad colour at zoom 10 is the reference. Every
// other photograph is multiplied by a gain that varies over kilometres, which moves
// its cast and leaves hedges, roofs and roads as sharp as they were.
//
// A cell is the ground of one zoom 16 tile. A node is a corner of a zoom 14 tile.
export const LOW = {10: 64, 12: 16, 14: 4, 16: 1}; // cells along the side of a photograph
export const NODES = 5; // gains along the side of a drawn tile
const REFERENCE = 'EOX',
  CELLS_PER_NODE = 4,
  REACH = 7, // cells, about 3 km in France
  // Of the average gain of a set. IGN is far brighter than Sentinel: France asks for
  // 0.32, 0.44 and 0.34 at the median. Below a quarter the bytes of a photograph run out.
  LIMITS = [0.25, 1.8],
  LOCAL = 1.2, // how far one place may depart from that average
  PRIOR = 12, // cells of the average that stand behind every node
  ENOUGH = 0.25, // of a cell must be usable
  EASE = 1.4; // 1/s
export const HARMONY_TWEAKS = {on: true, strength: 0.9};

export const providerOf = (page) => page.origins?.rgb?.replace('Cache · ', '') ?? '';
// Small scales often come from another mosaic of the same provider, with other colours.
export const setOf = (page) => {
  const name = providerOf(page);
  return name && name + (page.z <= 12 ? ' far' : ' near');
};
const clamp = (v, [a, b]) => Math.min(b, Math.max(a, v));

// Mean colour of the usable pixels of each cell, in the squared colours that the
// shaders light, with the usable share. Water, clouds, snow and gaps say nothing
// about the cast of the land around them.
export function lowColours(pixels, side, cells) {
  const out = new Float32Array(4 * cells * cells),
    n = side / cells;
  for (let y = 0; y < side; y++)
    for (let x = 0; x < side; x++) {
      const i = 4 * (y * side + x),
        r = pixels[i] / 255,
        g = pixels[i + 1] / 255,
        b = pixels[i + 2] / 255,
        top = Math.max(r, g, b);
      if (top < 0.05 || Math.min(r, g, b) > 0.86 || (b > r * 1.12 && b > g * 0.97)) continue;
      const k = 4 * (Math.floor(y / n) * cells + Math.floor(x / n));
      out[k] += r * r;
      out[k + 1] += g * g;
      out[k + 2] += b * b;
      out[k + 3]++;
    }
  for (let k = 0; k < out.length; k += 4) {
    const count = out[k + 3];
    if (count) for (let c = 0; c < 3; c++) out[k + c] /= count;
    out[k + 3] = count / (n * n);
  }
  return out;
}

// Each map has one zoom. Wrapped columns are always in [0, 65535].
const key = (x, y) => y * 65536 + x;
const sumRecord = () => ({ref:[0,0,0],own:[0,0,0],weight:0});
function accumulate(s,w,low,k,sum,count){
  s.weight+=w;
  for(let c=0;c<3;c++){
    s.ref[c]+=w*low[k+c];
    s.own[c]+=(w*sum[c])/count;
  }
}
export function createHarmony() {
  const tweaks = {...HARMONY_TWEAKS},
    fields = new Map(); // set → {mean, nodes: Map(node → {aim, gain})}
  // Decoded samples are immutable. Detect replacement at the same
  // coordinates as well as a load or eviction, without pinning bitmaps.
  const inputs = new Map(), changed = new Set();
  let revision = 0,
    bake = null;
  // The bake already holds the gains over this photograph: nothing to solve for it.
  const covered = (set, p) => {
    if (!bake) return false;
    const scale = 2 ** (BAKE_ZOOM - p.z);
    return hasBakedGain(bake, set, Math.round((p.x + 0.5) * scale), Math.round((p.y + 0.5) * scale));
  };
  function updateInputs(pages) {
    changed.clear();
    for (const [at, old] of inputs) {
      if (!pages.get(at)?.rgb?.low) {
        if (!old.covered) changed.add(old.set);
        inputs.delete(at);
      }
    }
    for (const [at, p] of pages) {
      const low = p.rgb?.low;
      if (!low) continue;
      const old = inputs.get(at);
      if (old?.low === low && old.origin === p.origins?.rgb) continue;
      if (old && !old.covered) changed.add(old.set);
      const set = setOf(p),
        known = covered(set, p);
      inputs.set(at, {low, set, origin: p.origins?.rgb, covered: known});
      if (!known) changed.add(set);
    }
    return changed.size > 0;
  }

  function solve(pages) {
    // All mosaics depend on the broad reference. A local change only
    // affects one provider at one scale, including its shared mean.
    const allSets = changed.has(REFERENCE + ' far');
    const reference = new Map(),
      photos = new Map();
    for (const p of pages.values()) {
      if (p.z === 10 && p.rgb?.low && providerOf(p) === REFERENCE) reference.set(key(p.x, p.y), p.rgb.low);
    }
    // With no reference, retain the previous gains. A local-only pack
    // should not rebuild thousands of unused cell sums on each arrival.
    if (!reference.size) return;
    for (const p of pages.values()) {
      const low = p.rgb?.low,
        name = providerOf(p);
      if (!low || !name) continue;
      if (p.z < 12 || name === REFERENCE || !reference.has(key(p.x >> (p.z - 10), p.y >> (p.z - 10)))) continue;
      const set = setOf(p);
      if ((!allSets && !changed.has(set)) || covered(set, p)) continue;
      const cells = photos.get(set) ?? photos.set(set, new Map()).get(set),
        n = LOW[p.z];
      for (let j = 0; j < n; j++)
        for (let i = 0; i < n; i++) {
          const k = 4 * (j * n + i);
          if (low[k + 3] < ENOUGH) continue;
          const x = p.x * n + i,
            y = p.y * n + j,
            at = key(x, y),
            cell = cells.get(at) ?? cells.set(at, {x, y, sum: [0, 0, 0], count: 0}).get(at);
          for (let c = 0; c < 3; c++) cell.sum[c] += low[k + c];
          cell.count++;
        }
    }
    for (const [name, cells] of photos) {
      const field = fields.get(name) ?? fields.set(name, {mean: null, nodes: new Map()}).get(name),
        sums = new Map(),
        all = {ref: [0, 0, 0], own: [0, 0, 0], weight: 0};
      for (const {x, y, sum, count} of cells.values()) {
        const low = reference.get(key(x >> 6, y >> 6)),
          k = 4 * ((y & 63) * 64 + (x & 63));
        if (!low || low[k + 3] < ENOUGH) continue;
        accumulate(all, 1, low, k, sum, count);
        for (let b = Math.ceil((y + 0.5 - REACH) / CELLS_PER_NODE); b * CELLS_PER_NODE < y + 0.5 + REACH; b++)
          for (
            let a = Math.ceil((x + 0.5 - REACH) / CELLS_PER_NODE);
            a * CELLS_PER_NODE < x + 0.5 + REACH;
            a++
          ) {
            const w =
              (1 - Math.abs(a * CELLS_PER_NODE - x - 0.5) / REACH) *
              (1 - Math.abs(b * CELLS_PER_NODE - y - 0.5) / REACH);
            const at = key(wrapX(14, a), b);
            let bucket = sums.get(at);
            if (!bucket) sums.set(at, bucket = sumRecord());
            accumulate(bucket, w, low, k, sum, count);
          }
      }
      // Without a reference keep what is known: a gap in the network is not a change of colour.
      if (!all.weight) continue;
      field.mean = all.ref.map((v, c) => clamp(v / all.own[c], LIMITS));
      for (const [at, s] of sums) {
        const aim = s.ref.map((v, c) => {
          const prior = (PRIOR * all.own[c]) / all.weight;
          return (
            field.mean[c] *
            clamp((v + prior * field.mean[c]) / (s.own[c] + prior) / field.mean[c], [1 / LOCAL, LOCAL])
          );
        });
        const node = field.nodes.get(at);
        if (node) node.aim = aim;
        else field.nodes.set(at, {aim, gain: field.ready ? [...aim] : [1, 1, 1]});
      }
      for (const at of field.nodes.keys()) if (!sums.has(at)) field.nodes.delete(at);
      field.ready = true;
      field.moving = true;
      counters.mosaics++;
    }
  }

  const counters = {solves:0, mosaics:0, writes:0, solveMs:0, skipped:0};
  const get = (name, field, x, y) => {
    const column = wrapX(14, x);
    return (bake && bakedGain(bake, name, column, y)) ?? field.nodes.get(key(column, y))?.gain ?? field.mean;
  };
  return {
    tweaks, counters,
    get revision() {
      return revision;
    },
    revisionOf(name) {
      return fields.get(name)?.revision ?? 0;
    },
    // Gains solved ahead of time, see colour-bake.js. They stand wherever they exist and
    // the solver fills the rest.
    load(data) {
      bake = data;
      inputs.clear();
      for (const [name, {mean}] of Object.entries(data.sets)) {
        const field = fields.get(name) ?? fields.set(name, {mean: null, nodes: new Map()}).get(name);
        field.mean ??= mean;
        field.revision = ++revision;
      }
    },
    // Every solved node as [column, row, gain], for scripts/earth/bake-colour.mjs.
    snapshot() {
      return Object.fromEntries(
        [...fields].map(([name, field]) => [
          name,
          {mean: field.mean, nodes: [...field.nodes].map(([at, node]) => [at % 65536, Math.floor(at / 65536), node.aim])},
        ]),
      );
    },
    update(pages, dt) {
      if(!tweaks.on || tweaks.strength===0) {
        counters.skipped++;
        return;
      }
      if (updateInputs(pages)) {
        const start = performance.now();
        solve(pages);
        counters.solves++;
        counters.solveMs+=performance.now()-start;
      }
      const k = 1 - Math.exp(-EASE * dt);
      for (const field of fields.values()) {
        if (!field.moving) continue;
        field.moving = false;
        field.revision = ++revision;
        for (const {aim, gain} of field.nodes.values())
          for (let c = 0; c < 3; c++) {
            gain[c] += (aim[c] - gain[c]) * k;
            if (Math.abs(aim[c] - gain[c]) > 0.002) field.moving = true;
            else gain[c] = aim[c];
          }
      }
    },
    // Gains for a photograph of one set over the ground of tile p, row by row from the
    // north-west. They multiply a colour before it is squared, hence the root.
    write(out, name, p) {
      counters.writes++;
      const field = fields.get(name),
        active = tweaks.on && tweaks.strength > 0 && !!field?.mean;
      const scale = 2 ** (14 - p.z);
      for (let j = 0; j < NODES; j++)
        for (let i = 0; i < NODES; i++) {
          const x = (p.x + i / (NODES - 1)) * scale,
            y = (p.y + j / (NODES - 1)) * scale,
            to = out[j * NODES + i];
          if(!active){to.set(1,1,1);continue}
          // Fetch each node once for all channels, including at the date line.
          const a=Math.floor(x),b=Math.floor(y),u=x-a,v=y-b;
          const nw=get(name,field,a,b),ne=u&&get(name,field,a+1,b),
            sw=v&&get(name,field,a,b+1),se=u&&v&&get(name,field,a+1,b+1);
          for(let c=0;c<3;c++){
            let g=nw[c]*(1-u)*(1-v);
            if(u)g+=ne[c]*u*(1-v);
            if(v)g+=sw[c]*(1-u)*v;
            if(u&&v)g+=se[c]*u*v;
            to.setComponent(c, Math.sqrt(g)**tweaks.strength);
          }
        }
      return active;
    },
  };
}
