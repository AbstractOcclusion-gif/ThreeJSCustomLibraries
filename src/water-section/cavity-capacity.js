// Connected underground cells belong to a finite basin only when all their open mouths
// belong to that same basin. Shared tunnels and external outlets are conduits, not storage.
// Bucketed minimax flood: a cell starts filling only when the hydraulic head reaches
// the highest cell along its lowest accessible path. Sub-cell filling is linear.
// No trapped-water/air-pressure model; draining is reversible in this approximation.
const SIDES = [[1,0],[-1,0],[0,1],[0,-1]];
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
