// The soil of a section: what is ground and what is open, as a field of numbers on a grid over the play plane (x
// along, y up). A node holds about how far it is inside the ground (above 0) or out of it (below 0), in m, so the
// ground's outline is where the field crosses 0, and it runs smoothly between the nodes. Digging lowers the field
// inside a disc. Pure data: a host draws it and builds its colliders from outline().
export const SOIL_DEFAULTS = Object.freeze({cell: .05});   // m between two nodes
const SCAN_SHARE = .5;   // step of a scan down a column, as a share of a cell
const JOURNAL = 32;      // edits remembered for changedSince(): a reader further behind is given the whole width

// origin: [x, y] of the lowest left node (m). size: [columns, rows] of cells. heightAt(x) -> the ground's height at
// the start (m). Outside the grid everything is ground.
export function createSoil({origin, size, heightAt, cell = SOIL_DEFAULTS.cell}) {
  if (!Array.isArray(origin) || !origin.every(Number.isFinite)) throw new RangeError('Soil origin is [x, y]');
  if (!Array.isArray(size) || !size.every(count => Number.isInteger(count) && count >= 2)) throw new RangeError('Soil size is [columns, rows], whole numbers of at least 2');
  if (!(cell > 0)) throw new RangeError('Soil cell is above 0');
  if (typeof heightAt !== 'function') throw new TypeError('Soil heightAt(x) is a function');
  const [left, bottom] = origin, [columns, rows] = size, across = columns + 1;
  const field = new Float32Array(across * (rows + 1));
  for (let column = 0; column <= columns; column++) {
    const height = heightAt(left + column * cell);
    for (let row = 0; row <= rows; row++) field[row * across + column] = height - (bottom + row * cell);
  }
  let version = 0;
  const journal = [];   // {version, from, to}: the node columns each of the last edits changed
  const changed = (from, to) => { version++; journal.push({version, from, to}); if (journal.length > JOURNAL) journal.shift(); };

  // The field between its nodes; ground (a large value) outside the grid.
  function valueAt(x, y) {
    const gx = (x - left) / cell, gy = (y - bottom) / cell;
    if (gx < 0 || gy < 0 || gx > columns || gy > rows) return cell * Math.max(columns, rows);
    const column = Math.min(Math.floor(gx), columns - 1), row = Math.min(Math.floor(gy), rows - 1), u = gx - column, v = gy - row, at = row * across + column;
    return (field[at] * (1 - u) + field[at + 1] * u) * (1 - v) + (field[at + across] * (1 - u) + field[at + across + 1] * u) * v;
  }

  return {
    origin: Object.freeze([left, bottom]), size: Object.freeze([columns, rows]), cell, field,
    get version() { return version; },   // grows with every dig that changed something
    // The node columns [from, to] changed since `seen` (a version read earlier): null when nothing did. What stands
    // on the field (a flood, a collider) reads only those again.
    changedSince(seen) {
      if (seen >= version) return null;
      if (!journal.length || journal[0].version > seen + 1) return [0, columns];
      let from = columns, to = 0;
      for (const edit of journal) if (edit.version > seen) { from = Math.min(from, edit.from); to = Math.max(to, edit.to); }
      return [from, to];
    },
    valueAt,
    isGround: (x, y) => valueAt(x, y) > 0,
    // The way out of the ground at a point: the unit direction in which the field falls fastest, written to `out`.
    outward(x, y, out) {
      const dx = valueAt(x - cell, y) - valueAt(x + cell, y), dy = valueAt(x, y - cell) - valueAt(x, y + cell), length = Math.hypot(dx, dy) || 1;
      out.x = dx / length; out.y = dy / length;
      return out;
    },
    // The ground under a point: going down from (x, from), the height where the ground starts (from itself when it
    // starts in the ground).
    floorAt(x, from) {
      let above = valueAt(x, from);
      if (above > 0) return from;
      for (let y = from - cell * SCAN_SHARE; y >= bottom; y -= cell * SCAN_SHARE) {
        const here = valueAt(x, y);
        if (here > 0) return y + cell * SCAN_SHARE * here / (here - above);
        above = here;
      }
      return bottom;
    },
    // Opens a disc of `radius` m around (x, y). Returns whether it changed anything.
    dig(x, y, radius) {
      if (![x, y].every(Number.isFinite) || !(radius > 0)) throw new RangeError('Soil dig needs a finite point and a radius above 0');
      const reach = radius + cell, first = Math.max(0, Math.floor((x - reach - left) / cell)), last = Math.min(columns, Math.ceil((x + reach - left) / cell));
      let edited = false;
      for (let row = Math.max(0, Math.floor((y - reach - bottom) / cell)); row <= Math.min(rows, Math.ceil((y + reach - bottom) / cell)); row++) {
        for (let column = first; column <= last; column++) {
          const at = row * across + column, carved = Math.hypot(left + column * cell - x, bottom + row * cell - y) - radius;
          if (carved < field[at]) { field[at] = carved; edited = edited || carved < 0 || field[at] > 0; }
        }
      }
      if (edited) changed(first, last);
      return edited;
    },
    // Lower the sky-facing surface at selected grid columns. A shallow press
    // must not open a cave roof: require a solid cell below the target, and
    // continuous solid material up to the old top. The field below this band
    // remains untouched. Targets are absolute heights, never a new heightfield.
    lowerSurfaceColumns(edits) {
      let count=0,first=columns,last=0;
      for(const {column,from,to} of edits){
        if(!Number.isInteger(column)||column<0||column>columns||![from,to].every(Number.isFinite)||to>=from||to<bottom+cell||from>bottom+rows*cell)continue;
        const lo=Math.max(0,Math.floor((to-bottom)/cell)-1),hi=Math.min(rows,Math.ceil((from-bottom)/cell)+1);
        let supported=true;
        for(let row=lo;row<=rows&&bottom+row*cell<from-cell*1e-6;row++)if(field[row*across+column]<=0){supported=false;break;}
        if(!supported)continue;
        let edited=false;
        for(let row=lo;row<=hi;row++){
          const at=row*across+column,cap=Math.fround(to-(bottom+row*cell));
          if(cap<field[at]){field[at]=cap;edited=true;}
        }
        if(edited){count++;first=Math.min(first,column);last=Math.max(last,column);}
      }
      if(count)changed(first,last);
      return count;
    },
    // Add solid material with the same continuous field used by digging.
    fill(x, y, radius) {
      if (![x,y,radius].every(Number.isFinite) || radius <= 0) throw new RangeError('Soil fill needs a finite disc');
      const reach=radius+cell,first=Math.max(0,Math.floor((x-reach-left)/cell)),last=Math.min(columns,Math.ceil((x+reach-left)/cell)); let edited=false;
      for(let row=Math.max(0,Math.floor((y-reach-bottom)/cell));row<=Math.min(rows,Math.ceil((y+reach-bottom)/cell));row++) {
        for(let column=first;column<=last;column++){
          const at=row*across+column, added=radius-Math.hypot(left+column*cell-x,bottom+row*cell-y);
          if(added>field[at] && (added>0 || field[at]>-cell)){field[at]=added;edited=true;}
        }
      }
      if(edited)changed(first,last);
      return edited;
    },
    // The ground's outline, cell by cell: visit(x0, y0, x1, y1) for each stretch of it, the ground on the right of
    // the way from the first point to the second.
    outline(visit) {
      const xs = [0, 0, 0, 0], ys = [0, 0, 0, 0];
      for (let row = 0; row < rows; row++) for (let column = 0; column < columns; column++) {
        const at = row * across + column, a = field[at], b = field[at + 1], c = field[at + across + 1], d = field[at + across];
        const inside = (a > 0) + (b > 0) + (c > 0) + (d > 0);
        if (inside === 0 || inside === 4) continue;
        const x = left + column * cell, y = bottom + row * cell;
        let count = 0;
        // Where the outline crosses the cell's edges: bottom, right, top, left.
        if ((a > 0) !== (b > 0)) { xs[count] = x + cell * a / (a - b); ys[count++] = y; }
        if ((b > 0) !== (c > 0)) { xs[count] = x + cell; ys[count++] = y + cell * b / (b - c); }
        if ((c > 0) !== (d > 0)) { xs[count] = x + cell * d / (d - c); ys[count++] = y + cell; }
        if ((d > 0) !== (a > 0)) { xs[count] = x; ys[count++] = y + cell * a / (a - d); }
        for (let i = 0; i + 1 < count; i += 2) {
          // The ground is where the field rises: on the right of the stretch when the cell's own slope, at its middle,
          // points that way.
          const dx = xs[i + 1] - xs[i], dy = ys[i + 1] - ys[i], u = ((xs[i] + xs[i + 1]) / 2 - x) / cell, v = ((ys[i] + ys[i + 1]) / 2 - y) / cell;
          if (dx === 0 && dy === 0) continue;   // the outline only touches a node here
          const slopeX = (b - a) * (1 - v) + (c - d) * v, slopeY = (d - a) * (1 - u) + (c - b) * u;
          if (dy * slopeX - dx * slopeY > 0) visit(xs[i], ys[i], xs[i + 1], ys[i + 1]);
          else visit(xs[i + 1], ys[i + 1], xs[i], ys[i]);
        }
      }
    },
  };
}

// Cached sky-facing bed profile. Refresh after changing the soil.
export function createBedProfile(soil, top = soil.origin[1] + soil.size[1] * soil.cell) {
  const [left] = soil.origin, [columns] = soil.size, bed = new Float32Array(columns + 1);
  const refresh = () => { for (let column = 0; column <= columns; column++) bed[column] = soil.floorAt(left + column * soil.cell, top); };
  refresh();
  return {
    refresh,
    bedAt(x) {
      const at = Math.min(Math.max((x - left) / soil.cell, 0), columns), column = Math.min(Math.floor(at), columns - 1), share = at - column;
      return bed[column] * (1 - share) + bed[column + 1] * share;
    },
  };
}

