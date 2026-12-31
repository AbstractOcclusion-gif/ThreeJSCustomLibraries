// A ribbon: a cross-section swept along a route, as plain triangle data. The road surface, its kerbs, its barriers,
// its underside and the strip of ground beside it are all ribbons with different sections; the same data draws the
// part (three.js) and collides it (a physics host's mesh). No Three, no physics.
// section: [{offset, height, ground}] from the left edge to the right one. offset: m to the left of the centre line;
// height: m above the road surface, along the road's own up. ground: true takes the height from the host's ground
// instead, heightAt(x, z), with `height` added to it: a verge that lies on a terrain.
// from, to: m along the route, for a part that covers a stretch of it (to < from on a circuit runs through the start).
// Returns {positions (x, y, z), uvs (u: 0 at the left edge to 1 at the right; v: m along the route), indices, rows,
// columns}. Faces are wound to face the road's up when the section runs left to right.
export function createRibbon(route, {section, from = 0, to = route?.length, heightAt} = {}) {
  if (typeof route?.frame !== 'function') throw TypeError('A ribbon needs a route');
  if (!Array.isArray(section) || section.length < 2 || !section.every(point => Number.isFinite(point?.offset) && Number.isFinite(point.height)))
    throw RangeError('A ribbon section is two or more points {offset, height}');
  if (section.some(point => point.ground) && typeof heightAt !== 'function') throw TypeError('A ribbon section on the ground needs heightAt(x, z)');
  if (!Number.isFinite(from) || !Number.isFinite(to)) throw RangeError('A ribbon runs from one distance to another');
  const whole = from === 0 && to === route.length;
  const span = whole ? route.length : route.closed ? ((to - from) % route.length + route.length) % route.length || route.length : to - from;
  if (!(span > 0)) throw RangeError('A ribbon needs some length');
  const steps = Math.max(1, Math.round(span / route.spacing)), rows = steps + 1, columns = section.length;
  // Across: the share of the section's own length at each point.
  const across = [0];
  for (let j = 1; j < columns; j++) across.push(across[j - 1] + Math.hypot(section[j].offset - section[j - 1].offset, section[j].height - section[j - 1].height));
  const positions = new Float32Array(rows * columns * 3), uvs = new Float32Array(rows * columns * 2), indices = new Uint32Array(steps * (columns - 1) * 6);
  const frame = {position: {}, tangent: {}, left: {}, up: {}};
  for (let i = 0; i < rows; i++) {
    const distance = from + span * i / steps;
    // The last row of a whole circuit is the first one again: the frame wraps by itself.
    route.frame(distance, frame);
    const {position: p, left: l, up: u} = frame;
    for (let j = 0; j < columns; j++) {
      const {offset, height, ground} = section[j], at = (i * columns + j) * 3;
      const x = p.x + l.x * offset, z = p.z + l.z * offset;
      if (ground) { positions[at] = x; positions[at + 1] = heightAt(x, z) + height; positions[at + 2] = z; }
      else { positions[at] = x + u.x * height; positions[at + 1] = p.y + l.y * offset + u.y * height; positions[at + 2] = z + u.z * height; }
      uvs[(i * columns + j) * 2] = across[j] / across[columns - 1];
      uvs[(i * columns + j) * 2 + 1] = distance;
    }
  }
  for (let i = 0, k = 0; i < steps; i++) for (let j = 0; j < columns - 1; j++) {
    const a = i * columns + j, b = a + 1, c = a + columns, d = c + 1;
    indices[k++] = a; indices[k++] = b; indices[k++] = c;
    indices[k++] = b; indices[k++] = d; indices[k++] = c;
  }
  return {positions, uvs, indices, rows, columns};
}

// Several ribbons as one mesh, for a collider made of the road and what stands beside it.
export function mergeRibbons(ribbons) {
  const positions = new Float32Array(ribbons.reduce((sum, ribbon) => sum + ribbon.positions.length, 0));
  const indices = new Uint32Array(ribbons.reduce((sum, ribbon) => sum + ribbon.indices.length, 0));
  let vertex = 0, index = 0;
  for (const ribbon of ribbons) {
    positions.set(ribbon.positions, vertex * 3);
    for (const i of ribbon.indices) indices[index++] = i + vertex;
    vertex += ribbon.positions.length / 3;
  }
  return {positions, indices};
}
