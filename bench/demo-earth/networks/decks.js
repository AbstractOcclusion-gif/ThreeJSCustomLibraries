// Adapted for the Collioure pack from AbstractOcclusion-gif/InvestorsJourney
// src/world/ at 42f6671. Geometry is in metres relative to the regional origin.
import * as THREE from 'three';
const POINT = {x: 0, y: 1, z: 2, bottom: 3}; // bridges.json pointFields order
const DECK_COLORS = {asphalt: 0x4a4a4c, gravel: 0x958e80, dirt: 0x7a6852, grass: 0x6f7550, wood: 0x8a6a48};
const STONE_COLOR = 0xa39d92; // parapets, sides and underside: weathered concrete / stone
// Cross-section loop (across offset, height) at one deck vertex, clockwise in (across, up): left outer wall, parapet top,
// inner wall, carriageway (index 3 -> 4, drawn in the road surface colour), right parapet, right outer wall, underside.
// Clockwise means the outward normal of an edge (du, dy) is (-dy, du).
function profile(halfWidth, parapetWidth, parapetHeight, top, bottom) {
  const h = halfWidth,
    o = halfWidth + parapetWidth,
    crest = top + parapetHeight;
  return [
    [-o, bottom],
    [-o, crest],
    [-h, crest],
    [-h, top],
    [h, top],
    [h, crest],
    [o, crest],
    [o, bottom],
  ];
}
const CARRIAGEWAY_EDGE = 3;

export function deckGeometry(deck, parapetWidth, parapetHeight) {
  const pts = deck.points,
    half = deck.widthM / 2;
  // THREE.Color(hex) is already converted from sRGB to the linear working space by ColorManagement.
  const deckTint = new THREE.Color(DECK_COLORS[deck.surface] ?? DECK_COLORS.asphalt);
  const stoneTint = new THREE.Color(STONE_COLOR);
  const frames = pts.map((p, i) => {
    const a = pts[Math.max(0, i - 1)],
      b = pts[Math.min(pts.length - 1, i + 1)];
    const dx = b[POINT.x] - a[POINT.x],
      dz = b[POINT.z] - a[POINT.z],
      len = Math.hypot(dx, dz) || 1;
    return {p, along: new THREE.Vector3(dx / len, 0, dz / len), across: new THREE.Vector3(-dz / len, 0, dx / len)};
  });
  const rings = frames.map(({p, across}) =>
    profile(half, parapetWidth, parapetHeight, p[POINT.y], p[POINT.bottom]).map(
      ([u, y]) => new THREE.Vector3(p[POINT.x] + across.x * u, y, p[POINT.z] + across.z * u),
    ),
  );
  const position = [],
    normal = [],
    tint = [];
  const push = (vertices, n, color) => {
    for (const v of vertices) {
      position.push(v.x, v.y, v.z);
      normal.push(n.x, n.y, n.z);
      tint.push(color.r, color.g, color.b);
    }
  };
  const shape = profile(half, parapetWidth, parapetHeight, 0, -1),
    sides = shape.length;
  for (let i = 0; i + 1 < rings.length; i++) {
    const across = frames[i].across
      .clone()
      .add(frames[i + 1].across)
      .normalize();
    for (let k = 0; k < sides; k++) {
      const k1 = (k + 1) % sides,
        du = shape[k1][0] - shape[k][0],
        dy = shape[k1][1] - shape[k][1],
        len = Math.hypot(du, dy) || 1;
      const n = across
        .clone()
        .multiplyScalar(-dy / len)
        .add(new THREE.Vector3(0, du / len, 0));
      const a = rings[i][k],
        b = rings[i][k1],
        c = rings[i + 1][k1],
        d = rings[i + 1][k];
      push([a, b, c, a, c, d], n, k === CARRIAGEWAY_EDGE ? deckTint : stoneTint);
    }
  }
  // Abutment faces close the solid at real deck ends; a tile-edge cut continues in the neighbouring tile, so it stays open.
  const cap = (ring, outward) => {
    const contour = shape.map(([u, y]) => new THREE.Vector2(u, y));
    for (const [i, j, k] of THREE.ShapeUtils.triangulateShape(contour, []))
      push([ring[i], ring[j], ring[k]], outward, stoneTint);
  };
  if (!deck.startCut) cap(rings[0], frames[0].along.clone().negate());
  if (!deck.endCut) cap(rings[rings.length - 1], frames[frames.length - 1].along);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  geometry.setAttribute('tint', new THREE.Float32BufferAttribute(tint, 3));
  geometry.computeBoundingSphere();
  return geometry;
}

/** Deck top height (lab world y) at world x,z, or null off every deck. Few decks per site: a bounding-box scan is enough. */
export class DeckLookup {
  constructor(bridges) {
    const parapet = bridges ? bridges.parapetWidthM : 0;
    this.decks = (bridges ? bridges.bridges : []).map((deck) => {
      const reach = deck.widthM / 2 + (deck.parapetWidthM ?? parapet);
      const xs = deck.points.map((p) => p[POINT.x]),
        zs = deck.points.map((p) => p[POINT.z]);
      return {
        deck,
        reach,
        minX: Math.min(...xs) - reach,
        maxX: Math.max(...xs) + reach,
        minZ: Math.min(...zs) - reach,
        maxZ: Math.max(...zs) + reach,
      };
    });
  }

  surfaceAt(wx, wz) {
    let best = null;
    for (const {deck, reach, minX, maxX, minZ, maxZ} of this.decks) {
      if (wx < minX || wx > maxX || wz < minZ || wz > maxZ) continue;
      const pts = deck.points;
      for (let i = 0; i + 1 < pts.length; i++) {
        const a = pts[i],
          b = pts[i + 1],
          dx = b[POINT.x] - a[POINT.x],
          dz = b[POINT.z] - a[POINT.z];
        const lengthSq = dx * dx + dz * dz || 1;
        const t = ((wx - a[POINT.x]) * dx + (wz - a[POINT.z]) * dz) / lengthSq;
        // Interior joints are shared by two segments: t in [0, 1] on either covers them; outside the ends is not deck.
        if (t < 0 || t > 1) continue;
        if (Math.hypot(wx - a[POINT.x] - t * dx, wz - a[POINT.z] - t * dz) > reach) continue;
        const y = a[POINT.y] + (b[POINT.y] - a[POINT.y]) * t;
        if (best === null || y > best) best = y;
      }
    }
    return best;
  }
}
