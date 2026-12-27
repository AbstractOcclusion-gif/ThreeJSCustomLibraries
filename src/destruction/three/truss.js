import * as T from 'three';
import {TRUSS_SECTIONS, trussCorners, trussFaceNormal} from '../truss-library.js';

// The steel of a truss as it is really put together: closed chords with rows of rivets, laces of paired angles with
// battens between them, gusset plates bolted over every joint, sleeves where two modules meet, pierced plates.
// 'joints' is the same without rivets and bolts, 'plain' keeps one box per member, for a distance.
const DETAILS = ['full', 'joints', 'plain'];
const STEEL = {
  rivet: {radius: 0.05, height: 0.035, pitch: 0.62, sides: 6},
  gusset: {along: 1.2, across: 0.95, corner: 0.26, thick: 0.05, share: 0.2},  // m on a 0.46 m chord, scaled with the chord; at most this share of the bay and of the face
  sleeve: {length: 1.05, wider: 0.09, pitch: 0.24},
  batten: {pitch: 1.6, length: 0.34, thick: 0.03},
  plate: {thick: 0.05, holes: 0.34, margin: 0.12, segments: [22, 8]},     // holes: radius as a share of the free height
};
const CHORD_WIDTH = TRUSS_SECTIONS.chord.width;
const TONE = {chord: 1, tie: 0.86, lace: 0.8, gusset: 1.12, bolt: 0.7, plate: 0.94};
const vec = p => new T.Vector3(...p);

// Collects triangles. uv runs in metres along and across a part, with a third value on the faces of a bar: how far
// across from the middle, and the fourth half the width of that face. tone is its shade.
const NO_EDGE = 9;                   // m: half width given to faces whose edges are not known
function createBuilder(rivets) {
  const position = [], normal = [], uv = [], edge = [], tone = [], n = new T.Vector3(), ab = new T.Vector3(), ac = new T.Vector3();
  function triangle(a, b, c, ua, ub, uc, shade) {
    n.crossVectors(ab.subVectors(b, a), ac.subVectors(c, a)).normalize();
    for (const [p, q] of [[a, ua], [b, ub], [c, uc]]) {
      position.push(p.x, p.y, p.z);
      normal.push(n.x, n.y, n.z);
      uv.push(q[0], q[1]);
      edge.push(q[2] ?? 0, q[3] ?? NO_EDGE);
      tone.push(shade, shade, shade);
    }
  }
  const quad = (a, b, c, d, u, shade) => { triangle(a, b, c, u[0], u[1], u[2], shade); triangle(a, c, d, u[0], u[2], u[3], shade); };
  return {
    // A bar from a to b with a rectangular section, x and y its axes.
    bar(a, b, x, y, width, height, shade, ends = false) {
      const ring = p => [[1, 1], [-1, 1], [-1, -1], [1, -1]].map(([i, j]) => p.clone().addScaledVector(x, (i * width) / 2).addScaledVector(y, (j * height) / 2));
      const p = ring(a), q = ring(b), length = a.distanceTo(b), around = [0, width, width + height, 2 * width + height, 2 * (width + height)];
      const flip = ab.crossVectors(x, y).dot(ac.subVectors(b, a)) < 0;
      for (let i = 0; i < 4; i++) {
        const j = (i + 1) % 4, half = (i % 2 ? height : width) / 2, u = [[0, around[i], -half, half], [0, around[i + 1], half, half], [length, around[i + 1], half, half], [length, around[i], -half, half]];
        flip ? quad(p[j], p[i], q[i], q[j], [u[1], u[0], u[3], u[2]], shade) : quad(p[i], p[j], q[j], q[i], u, shade);
      }
      if (!ends) return;
      const e = [[0, 0], [0, 0.1], [0.1, 0.1], [0.1, 0]];
      flip ? (quad(p[0], p[1], p[2], p[3], e, shade), quad(q[3], q[2], q[1], q[0], e, shade)) : (quad(p[3], p[2], p[1], p[0], e, shade), quad(q[0], q[1], q[2], q[3], e, shade));
    },
    // A flat plate round `at`, its outline and holes as [x, y] in metres, `thick` along the normal.
    plate(at, x, y, normalAxis, outline, holes, thick, shade) {
      const flip = ab.crossVectors(x, y).dot(normalAxis) < 0 ? -1 : 1;
      const contour = outline.map(([i, j]) => new T.Vector2(i, j)), cuts = holes.map(h => h.map(([i, j]) => new T.Vector2(i, j)));
      if (T.ShapeUtils.area(contour) < 0) contour.reverse();
      for (const cut of cuts) if (T.ShapeUtils.area(cut) > 0) cut.reverse();
      const all = [contour, ...cuts].flat(), place = (p, k) => at.clone().addScaledVector(x, p.x).addScaledVector(y, p.y).addScaledVector(normalAxis, (k * thick) / 2);
      const top = all.map(p => place(p, 1)), low = all.map(p => place(p, -1)), u = all.map(p => [p.x, p.y]);
      for (const [a, b, c] of T.ShapeUtils.triangulateShape(contour, cuts)) {
        const [i, j] = flip > 0 ? [b, c] : [c, b];
        triangle(top[a], top[i], top[j], u[a], u[i], u[j], shade);
        triangle(low[a], low[j], low[i], u[a], u[j], u[i], shade);
      }
      let first = 0;
      for (const loop of [contour, ...cuts]) {
        loop.forEach((_, k) => {
          const a = first + k, b = first + ((k + 1) % loop.length), e = [[0, 0], [0.1, 0], [0.1, 0.05], [0, 0.05]];
          flip > 0 ? quad(low[a], low[b], top[b], top[a], e, shade) : quad(low[b], low[a], top[a], top[b], e, shade);
        });
        first += loop.length;
      }
    },
    rivet(at, x, y, out, radius) {
      if (!rivets) return;
      const {sides, height} = STEEL.rivet, foot = [], cap = [], k = radius / STEEL.rivet.radius, e = [0, 0];
      const turn = ab.crossVectors(x, y).dot(out) < 0 ? -1 : 1;
      for (let i = 0; i < sides; i++) {
        const a = (turn * i * Math.PI * 2) / sides, c = Math.cos(a) * radius, s = Math.sin(a) * radius;
        foot.push(at.clone().addScaledVector(x, c).addScaledVector(y, s));
        cap.push(at.clone().addScaledVector(x, c * 0.7).addScaledVector(y, s * 0.7).addScaledVector(out, height * k));
      }
      for (let i = 0; i < sides; i++) quad(foot[i], foot[(i + 1) % sides], cap[(i + 1) % sides], cap[i], [e, e, e, e], TONE.bolt);
      for (let i = 1; i < sides - 1; i++) triangle(cap[0], cap[i], cap[i + 1], e, e, e, TONE.bolt);
    },
    build() {
      const geometry = new T.BufferGeometry();
      for (const [name, data, size] of [['position', position, 3], ['normal', normal, 3], ['uv', uv, 2], ['color', tone, 3], ['edge', edge, 2]]) geometry.setAttribute(name, new T.Float32BufferAttribute(data, size));
      // Where each point stands in the whole truss: the finish keeps to it when a piece moves.
      geometry.setAttribute('rest', geometry.getAttribute('position').clone());
      return geometry;
    },
  };
}
const octagon = (x, y, cut) => [[x - cut, y], [cut - x, y], [-x, y - cut], [-x, cut - y], [cut - x, -y], [x - cut, -y], [x, cut - y], [x, y - cut]];
const circle = (x, y, radius, segments) => Array.from({length: segments}, (_, i) => [x + radius * Math.cos((i / segments) * Math.PI * 2), y + radius * Math.sin((i / segments) * Math.PI * 2)]);

function createDrafter(definition, detail) {
  const truss = definition.metadata?.truss;
  if (!truss) throw Error('Not a truss: use createTrussAssembly');
  if (!DETAILS.includes(detail)) throw Error('Truss detail is full, joints or plain');
  const full = detail !== 'plain', outline = trussCorners(truss.module), sides = outline.length, {nodes, members} = definition;
  const chordOf = node => TRUSS_SECTIONS[truss.module.chord].width * Math.sqrt(node.size);
  // Outward normal of a face at a node, in the axes of the structure.
  const faceNormal = (node, face) => {
    const [x, y] = trussFaceNormal(outline, face);
    return vec(node.side).multiplyScalar(x).addScaledVector(vec(node.up), y).normalize();
  };
  const touching = nodes.map(() => []);
  for (const m of members) { touching[m.a].push(m); touching[m.b].push(m); }

  // One member, or the part of it from one share of its length to another. Laces under a pierced plate are not drawn.
  function member(out, m, from = 0, to = 1) {
    const A = nodes[m.a], B = nodes[m.b], start = vec(A.position), end = vec(B.position), along = end.clone().sub(start), length = along.length();
    along.divideScalar(length);
    const section = TRUSS_SECTIONS[m.section], size = Math.sqrt((A.size + B.size) / 2), width = section.width * size, height = section.height * size;
    const p = start.clone().addScaledVector(along, length * from), q = start.clone().addScaledVector(along, length * to), shade = TONE[m.role];
    const up = (m.role === 'chord' || m.face < 0 ? vec(A.up).add(vec(B.up)) : faceNormal(A, m.face).add(faceNormal(B, m.face)));
    if (Math.abs(up.dot(along)) > 0.98 * up.length()) up.copy(vec(A.along));
    up.addScaledVector(along, -up.dot(along)).normalize();
    const side = new T.Vector3().crossVectors(along, up);
    if (section.shape !== 'angles' || !full) {
      out.bar(p, q, side, up, width, section.shape === 'angles' ? Math.max(height, width * 0.45) : height, shade, full);
    } else {
      // Two angles back to back, held apart by battens.
      const leg = height * 0.28;
      for (const k of [-1, 1]) {
        const edge = side.clone().multiplyScalar(k * (width / 2 - leg / 2));
        out.bar(p.clone().add(edge), q.clone().add(edge), side, up, leg, height, shade);
        const lip = side.clone().multiplyScalar(k * (width / 2 - width * 0.17)).addScaledVector(up, height / 2 - leg / 2);
        out.bar(p.clone().add(lip), q.clone().add(lip), side, up, width * 0.34, leg, shade);
      }
      const free = length * (to - from), battens = Math.max(1, Math.round(free / STEEL.batten.pitch));
      for (let i = 0; i < battens; i++) {
        const at = p.clone().addScaledVector(along, (free * (i + 0.5)) / battens).addScaledVector(up, height / 2);
        out.plate(at, along, side, up, [[1, 1], [-1, 1], [-1, -1], [1, -1]].map(([x, y]) => [(x * STEEL.batten.length) / 2, (y * width) / 2]), [], STEEL.batten.thick, TONE.gusset);
      }
    }
    if (m.role !== 'chord' || !full || section.shape !== 'box') return;
    // Two rows of rivets down each outer face of a chord.
    const radius = STEEL.rivet.radius * Math.sqrt(width / CHORD_WIDTH), corner = m.a % sides, count = Math.floor((length * (to - from)) / STEEL.rivet.pitch);
    for (const face of [corner, (corner + sides - 1) % sides]) {
      const normal = faceNormal(A, face).add(faceNormal(B, face));
      normal.addScaledVector(along, -normal.dot(along)).normalize();
      const row = new T.Vector3().crossVectors(along, normal);
      for (let i = 0; i < count; i++) for (const k of [-1, 1]) {
        const at = p.clone().addScaledVector(along, (i + 0.5) * STEEL.rivet.pitch).addScaledVector(normal, width / 2).addScaledVector(row, k * width * 0.33);
        out.rivet(at, along, row, normal, radius);
      }
    }
  }
  // What sits on a joint: a gusset over each face with bolts towards every member that ends there, and a sleeve at a splice.
  function joint(out, index) {
    const node = nodes[index];
    if (!full || node.open) return;
    const at = vec(node.position), along = vec(node.along), chord = chordOf(node), k = chord / CHORD_WIDTH, corner = index % sides, g = STEEL.gusset, radius = STEEL.rivet.radius * Math.sqrt(k);
    const faces = [corner, (corner + sides - 1) % sides];
    if (truss.module.web !== 'plate') for (const face of faces) {
      const normal = faceNormal(node, face), across = new T.Vector3().crossVectors(normal, along), other = nodes[face === corner ? index - corner + ((corner + 1) % sides) : index - corner + face];
      if (across.dot(vec(other.position).sub(at)) < 0) across.negate();
      const chordRow = touching[index].find(m => m.role === 'chord'), bay = vec(nodes[chordRow.a].position).distanceTo(vec(nodes[chordRow.b].position));
      const x = Math.min(g.along * k, bay * g.share), y = Math.max(chord * 0.75, Math.min(g.across * k, vec(other.position).distanceTo(at) * g.share)), face0 = at.clone().addScaledVector(normal, chord / 2 + g.thick * k * 0.5);
      // The plate reaches inwards over the laces, not outwards past the chord.
      const middle = face0.clone().addScaledVector(across, y - chord * 0.62);
      out.plate(middle, along, across, normal, octagon(x, y, Math.min(g.corner * k, y * 0.4)), [], g.thick * k, TONE.gusset);
      const top = face0.clone().addScaledVector(normal, g.thick * k * 0.5);
      for (const i of [-0.82, -0.5, 0.5, 0.82]) for (const j of [-0.26, 0.26]) out.rivet(top.clone().addScaledVector(along, i * x).addScaledVector(across, j * chord), along, across, normal, radius);
      for (const m of touching[index]) {
        if (m.role === 'chord' || m.face !== face) continue;
        const dir = vec(nodes[m.a === index ? m.b : m.a].position).sub(at);
        dir.addScaledVector(normal, -dir.dot(normal)).normalize();
        const beside = new T.Vector3().crossVectors(normal, dir), span = TRUSS_SECTIONS[m.section].width * k * 0.3;
        for (const i of [0.72, 1.05]) for (const j of [-1, 1]) out.rivet(top.clone().addScaledVector(dir, i * y * 1.15).addScaledVector(beside, j * span), along, across, normal, radius);
      }
    }
    if (!node.splice) return;
    const wide = chord + STEEL.sleeve.wider * 2 * k, half = (STEEL.sleeve.length * k) / 2, up = vec(node.up), side = vec(node.side);
    out.bar(at.clone().addScaledVector(along, -half), at.clone().addScaledVector(along, half), side, up, wide, wide, TONE.gusset, true);
    for (const [normal, row] of [[up, side], [side, up]]) for (const s of [-1, 1]) {
      const face = normal.clone().multiplyScalar(s);
      for (const i of [-1.5, -0.5, 0.5, 1.5]) for (const j of [-1, 1]) out.rivet(at.clone().addScaledVector(face, wide / 2).addScaledVector(along, i * STEEL.sleeve.pitch * k).addScaledVector(row, j * wide * 0.32), along, row, face, radius);
    }
  }
  // A pierced plate between two chords, over one bay.
  function pierced(out, station, face) {
    const a = nodes[station * sides + face], b = nodes[station * sides + ((face + 1) % sides)];
    const next = (station + 1) * sides < nodes.length ? station + 1 : 0, c = nodes[next * sides + face], d = nodes[next * sides + ((face + 1) % sides)];
    const corners = [a, b, d, c].map(n => vec(n.position)), at = corners.reduce((sum, p) => sum.add(p), new T.Vector3()).multiplyScalar(0.25);
    const normal = faceNormal(a, face).add(faceNormal(c, face)).normalize(), x = corners[3].clone().add(corners[2]).sub(corners[0]).sub(corners[1]);
    x.addScaledVector(normal, -x.dot(normal)).normalize();
    const y = new T.Vector3().crossVectors(normal, x), flat = corners.map(p => { const r = p.sub(at); return [r.dot(x), r.dot(y)]; });
    const deep = Math.abs(flat[1][1] - flat[0][1]), long = Math.abs(flat[2][0] - flat[1][0]), radius = STEEL.plate.holes * deep, count = Math.max(1, Math.floor(long / (radius * 2 + STEEL.plate.margin * deep * 2)));
    const holes = Array.from({length: count}, (_, i) => circle(((i + 0.5) / count - 0.5) * long, 0, radius, STEEL.plate.segments[full ? 0 : 1]));
    const thick = STEEL.plate.thick, skin = at.clone().addScaledVector(normal, chordOf(a) / 2 + thick / 2);
    out.plate(skin, x, y, normal, flat, holes, thick, TONE.plate);
    if (!full) return;
    const outer = skin.clone().addScaledVector(normal, thick / 2), rivets = Math.floor(long / 0.34);
    for (let i = 0; i < rivets; i++) for (const s of [-1, 1]) out.rivet(outer.clone().addScaledVector(x, ((i + 0.5) / rivets - 0.5) * long).addScaledVector(y, s * (deep / 2 - 0.05)), x, y, normal, STEEL.rivet.radius * 0.7);
  }
  const plates = members.filter(m => m.plate && m.a % sides === m.face);
  return {full, nodes, members, member, joint, pierced: out => { for (const m of plates) pierced(out, Math.floor(m.a / sides), m.face); }};
}

// The whole truss as one geometry in metres: position, normal, uv (metres along and across a part), color (its shade),
// edge and rest for applySteelFinish.
export function createTrussGeometry(definition, {detail = 'full'} = {}) {
  const out = createBuilder(detail === 'full'), draft = createDrafter(definition, detail);
  for (const m of draft.members) if (!m.plate) draft.member(out, m);
  draft.nodes.forEach((_, i) => draft.joint(out, i));
  draft.pierced(out);
  return out.build();
}

// The same steel on a running simulation (createBendableStructure): each bar follows its body, each joint its hub.
// Pierced plates have no body of their own there, so the laces that carry them are drawn instead.
export function createThreeTrussView({system, scene, material}) {
  const draft = createDrafter(system.definition, 'full'), pieces = [];
  const piece = (body, draw) => { const out = createBuilder(true); draw(out); const geometry = out.build(); if (geometry.getAttribute('position').count) pieces.push({body, geometry}); };
  for (const member of system.members) member.segments.forEach((segment, i) => piece(segment.body, out => draft.member(out, member.row, i / member.segments.length, (i + 1) / member.segments.length)));
  system.hubs.forEach((body, i) => piece(body, out => draft.joint(out, i)));
  const vertices = pieces.reduce((sum, p) => sum + p.geometry.getAttribute('position').count, 0);
  const own = material ? null : new T.MeshStandardMaterial({color: 0x9aa3ad, metalness: 0.55, roughness: 0.5, vertexColors: true});
  const mesh = new T.BatchedMesh(pieces.length, vertices, 0, material ?? own), pose = new T.Matrix4(), rest = new T.Matrix4(), one = new T.Vector3(1, 1, 1), at = new T.Vector3(), turn = new T.Quaternion();
  const read = (body, out) => out.compose(at.copy(body.position), turn.copy(body.quaternion), one);
  mesh.castShadow = mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  for (const p of pieces) {
    p.geometry.applyMatrix4(rest.copy(read(p.body, pose)).invert());
    p.id = mesh.addInstance(mesh.addGeometry(p.geometry));
    p.geometry.dispose();
    delete p.geometry;
  }
  scene.add(mesh);
  const view = {
    mesh,
    update() { for (const p of pieces) mesh.setMatrixAt(p.id, read(p.body, pose)); },
    dispose() { scene.remove(mesh); mesh.dispose(); own?.dispose(); },
  };
  view.update();
  return view;
}
