// Connected underground cells belong to a finite basin only when all their open mouths
// belong to that same basin. Shared tunnels and external outlets are conduits, not storage.
// Bucketed minimax flood: a cell starts filling only when the hydraulic head reaches
// the highest cell along its lowest accessible path. Sub-cell filling is linear.
// No trapped-water/air-pressure model; draining is reversible in this approximation.
const SIDES = [[1,0],[-1,0],[0,1],[0,-1]];
const UNREACHED = -1, NOBODY = -1;
const OWNERS = 127;         // a cell names its owner in a signed byte
const SETTLE_PASSES = 4;   // after a change of soil: the cells follow the levels, and the levels the cells, this many times at most

// Passage storage: every dug cell a basin's water can reach is part of a basin's capacity, from the level that first
// reaches it (the same bucketed minimax flood, run from each basin's own mouths, exterior outlets and shared tunnels
// included). A cell several basins reach belongs to one of them at a time: the one that fills it most. When it
// passes to another, the water in it passes with it, so the cell holds its water once and no level moves.
// As below: sub-cell filling is linear, a pocket behind a sill gives its water back when the level leaves the sill.
// kinds: the flood's cell kinds (live). columnsOf(basin) -> [first, last]: the columns of cells its own water stands in.
// Returns {assign() (after the soil changed), settle() (every step)}; its buffers are made once.
export function createPassageCapacity({basins, soil, thickness, kinds, columnsOf, DUG, SKY}) {
  if (basins.length > OWNERS) throw new RangeError('Passage storage keeps at most ' + OWNERS + ' basins');
  const [columns, rows] = soil.size, [, bottom] = soil.origin, {cell} = soil, count = columns * rows, volume = cell * cell * thickness;
  const dug = new Int32Array(count), shared = new Int32Array(count);   // the dug cells; those more than one basin reaches
  const reach = basins.map(() => new Int16Array(count));               // per basin: the row at which its water reaches a dug cell
  const owner = new Int8Array(count).fill(NOBODY);                     // per dug cell: the basin whose capacity it is part of
  const owned = basins.map(() => new Int32Array(rows));                // per basin: its cells, counted by the row that reaches them
  const buckets = Array.from({length: rows}, () => []);                // cells waiting, by the row that reaches them
  const heights = new Float64Array(basins.length), fills = new Float64Array(basins.length), changed = new Uint8Array(basins.length);
  let dugCount = 0, sharedCount = 0;
  const give = (at, to) => { owner[at] = to; owned[to][reach[to][at]]++; changed[to] = 1; };
  const take = at => { const from = owner[at]; owned[from][reach[from][at]]--; changed[from] = 1; };
  function publish() {
    basins.forEach((basin, index) => {
      if (changed[index]) basin.setCavityCapacity?.(Array.from(owned[index], (cells, row) => ({volume: cells * volume, bottom: bottom + row * cell, height: cell})).filter(part => part.volume > 0));
    });
    changed.fill(0);
  }
  return {
    assign() {
      dugCount = sharedCount = 0;
      for (let at = 0; at < count; at++) if (kinds[at] === DUG) dug[dugCount++] = at; else owner[at] = NOBODY;
      basins.forEach((basin, index) => {
        const rowOf = reach[index], [first, last] = columnsOf(basin);
        const offer = (at, row) => { if (rowOf[at] === UNREACHED || row < rowOf[at]) { rowOf[at] = row; buckets[row].push(at); } };
        for (let i = 0; i < dugCount; i++) rowOf[dug[i]] = UNREACHED;
        // Its mouths: the dug cells beside the open air its own water stands in.
        for (let i = 0; i < dugCount; i++) {
          const at = dug[i], c = at % columns, r = (at - c) / columns;
          if (c + 1 >= first && c + 1 <= last && kinds[at + 1] === SKY) offer(at, r);
          if (c - 1 >= first && c - 1 <= last && kinds[at - 1] === SKY) offer(at, r);
          if (c < first || c > last) continue;
          if (r + 1 < rows && kinds[at + columns] === SKY) offer(at, r + 1);
          if (r > 0 && kinds[at - columns] === SKY) offer(at, r);
        }
        for (let row = 0; row < rows; row++) {
          const waiting = buckets[row];
          for (let i = 0; i < waiting.length; i++) {
            const at = waiting[i];
            if (rowOf[at] !== row) continue;
            const c = at % columns, r = (at - c) / columns;   // r is at most `row`: only a cell above raises the level
            if (c + 1 < columns && kinds[at + 1] === DUG) offer(at + 1, row);
            if (c > 0 && kinds[at - 1] === DUG) offer(at - 1, row);
            if (r > 0 && kinds[at - columns] === DUG) offer(at - columns, row);
            if (r + 1 < rows && kinds[at + columns] === DUG) offer(at + columns, Math.max(row, r + 1));
          }
          waiting.length = 0;
        }
        owned[index].fill(0);
      });
      // A cell one basin reaches is that basin's. A shared one stays with its owner while that one still reaches it;
      // a new one waits for settle().
      for (let i = 0; i < dugCount; i++) {
        const at = dug[i], before = owner[at];
        let reachers = 0, only = NOBODY;
        for (let b = 0; b < basins.length; b++) if (reach[b][at] !== UNREACHED) { reachers++; only = b; }
        owner[at] = NOBODY;
        if (reachers > 1) shared[sharedCount++] = at;
        if (reachers === 1) give(at, only);
        else if (reachers > 1 && before !== NOBODY && reach[before][at] !== UNREACHED) give(at, before);
      }
      changed.fill(1);
      publish();
      for (let pass = 0; pass < SETTLE_PASSES && this.settle(); pass++);
    },
    // Returns whether a cell changed hands.
    settle() {
      let moved = false;
      for (let b = 0; b < basins.length; b++) heights[b] = (basins[b].level - bottom) / cell;
      for (let i = 0; i < sharedCount; i++) {
        const at = shared[i], holder = owner[at];
        let most = -1, fullest = NOBODY;
        for (let b = 0; b < basins.length; b++) {
          if (reach[b][at] === UNREACHED) continue;
          const fill = fills[b] = Math.min(1, Math.max(0, heights[b] - reach[b][at]));
          if (fill > most) { most = fill; fullest = b; }
        }
        if (holder !== NOBODY && !(most > fills[holder])) continue;
        if (holder !== NOBODY) { basins[fullest].add(-basins[holder].add(-volume * fills[holder])); take(at); }
        give(at, fullest); moved = true;
      }
      publish();
      return moved;
    },
  };
}

export function assignCavityCapacity({basins, soil, thickness, kind, DUG, SKY}) {
  const [columns, rows] = soil.size, [left, bottom] = soil.origin, {cell} = soil;
  const count = columns * rows, types = new Uint8Array(count), visited = new Uint8Array(count);
  const levels = new Int32Array(count); levels.fill(rows);
  const bands = basins.map(() => new Float64Array(rows));
  for (let r=0;r<rows;r++) for(let c=0;c<columns;c++) types[r*columns+c]=kind(c,r);
  function neighbors(at, visit) {
    const c=at%columns,r=(at-c)/columns;
    for(const [dc,dr] of SIDES) {
      const x=c+dc,y=r+dr;
      if(x>=0&&x<columns&&y>=0&&y<rows) visit(y*columns+x,x,y);
    }
  }
  for(let start=0;start<count;start++) {
    if(types[start]!==DUG||visited[start]) continue;
    const queue=[start], mouths=[], owners=new Set(); let exterior=false;
    visited[start]=1;
    for(let i=0;i<queue.length;i++) {
      const at=queue[i];
      neighbors(at,(next,c,r)=>{
        if(types[next]===DUG&&!visited[next]) {visited[next]=1;queue.push(next);}
        if(types[next]!==SKY) return;
        const x=left+(c+.5)*cell;
        const candidates=basins.map((b,j)=>x>=b.x[0]&&x<=b.x[1]?j:-1).filter(j=>j>=0);
        if(candidates.length!==1) exterior=true;
        for(const j of candidates) owners.add(j);
        mouths.push([at,Math.max(r,Math.floor(at/columns))]);
      });
    }
    if(exterior||owners.size!==1) continue;
    const owner=owners.values().next().value;
    if(!basins[owner].setCavityCapacity) continue;
    const buckets=Array.from({length:rows},()=>[]);
    for(const [at,r] of mouths) if(r<levels[at]) {levels[at]=r;buckets[r].push(at);}
    for(let r=0;r<rows;r++) for(let i=0;i<buckets[r].length;i++) {
      const at=buckets[r][i]; if(levels[at]!==r) continue;
      bands[owner][r]+=cell*cell*thickness;
      neighbors(at,(next,c,y)=>{
        if(types[next]!==DUG) return;
        const level=Math.max(r,y);
        if(level<levels[next]) {levels[next]=level;buckets[level].push(next);}
      });
    }
  }
  basins.forEach((basin,i)=>basin.setCavityCapacity?.(Array.from(bands[i],(volume,r)=>({volume,bottom:bottom+r*cell,height:cell})).filter(b=>b.volume>0)));
}
