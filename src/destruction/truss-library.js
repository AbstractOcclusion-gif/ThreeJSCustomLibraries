import {validateStructure} from './definitions.js';

// Truss modules that bolt together along any path: straight girders, arches, rings, towers. The result is an ordinary
// structure definition in metres, so every sample, driver and view of the destruction tool takes it.
// Steel sections, in metres. force (N) and moment (Nm) are game adaptations, like those of the transmission tower.
export const TRUSS_SECTIONS = Object.freeze({
  chord: Object.freeze({shape: 'box', width: 0.46, height: 0.46, massPerMetre: 60, force: 1.4e6, moment: 9e5}),
  lace: Object.freeze({shape: 'angles', width: 0.32, height: 0.12, massPerMetre: 14, force: 4e5, moment: 2e5}),
  tie: Object.freeze({shape: 'angles', width: 0.36, height: 0.14, massPerMetre: 18, force: 5e5, moment: 2.4e5}),
  tube: Object.freeze({shape: 'box', width: 0.15, height: 0.15, massPerMetre: 16, force: 4e5, moment: 1.6e5}),
  rod: Object.freeze({shape: 'bar', width: 0.08, height: 0.08, massPerMetre: 6, force: 2e5, moment: 6e4}),
});
// corners: 4 = box, 3 = triangle. bays: panels in one module. web, cap: how the upright and the lying faces are laced,
// 'cross', 'single' or 'plate' (a pierced plate, carried by a cross of laces in the simulation).
// length is nominal: the path decides how long a module really is.
export const TRUSS_MODULES = Object.freeze({
  boxGirder: Object.freeze({label: 'Box girder', corners: 4, bays: 2, length: 12, width: 5.8, height: 7.9, web: 'cross', cap: 'single', diaphragm: true, chord: 'chord', lace: 'lace', tie: 'tie'}),
  bridgeGirder: Object.freeze({label: 'Bridge girder', corners: 4, bays: 3, length: 9, width: 3, height: 3, web: 'single', cap: 'cross', diaphragm: false, chord: 'chord', lace: 'lace', tie: 'tie'}),
  pierced: Object.freeze({label: 'Pierced plate girder', corners: 4, bays: 3, length: 7.5, width: 1.5, height: 2, web: 'plate', cap: 'single', diaphragm: false, chord: 'tube', lace: 'rod', tie: 'rod'}),
  tower: Object.freeze({label: 'Tower section', corners: 4, bays: 1, length: 6, width: 5.8, height: 5.8, web: 'cross', cap: 'cross', diaphragm: false, chord: 'chord', lace: 'lace', tie: 'tie'}),
  light: Object.freeze({label: 'Light girder', corners: 3, bays: 8, length: 12, width: 1.2, height: 1.04, web: 'single', cap: 'single', diaphragm: false, chord: 'tube', lace: 'rod', tie: 'rod'}),
});
const LEAST_MEMBER = 0.5;            // m: the solver takes no shorter one
const HUB_METRES = 0.7;               // a gusset joint weighs as much as this length of its chord
const INSET = 0.12;                  // share of a member left free of its collider at either end

const add = (a, b, k = 1) => a.map((v, i) => v + b[i] * k);
const sub = (a, b) => a.map((v, i) => v - b[i]);
const dot = (a, b) => a.reduce((sum, v, i) => sum + v * b[i], 0);
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (v, what) => {
  const length = Math.hypot(...v);
  if (!(length > 1e-9)) throw Error(`Truss path has no ${what}`);
  return v.map(x => x / length);
};
// The outline of a module, as [side, up] in metres, going round from corner to corner.
export const trussCorners = ({corners, width, height}) =>
  corners === 3
    ? [[0, (height * 2) / 3], [-width / 2, -height / 3], [width / 2, -height / 3]]
    : [[width / 2, height / 2], [-width / 2, height / 2], [-width / 2, -height / 2], [width / 2, -height / 2]];
// Outward normal of the face between a corner and the next, as [side, up].
export function trussFaceNormal(outline, face) {
  const [p, q] = [outline[face], outline[(face + 1) % outline.length]], n = [q[1] - p[1], p[0] - q[0]];
  const out = n[0] * (p[0] + q[0]) + n[1] * (p[1] + q[1]) < 0 ? -1 : 1, length = Math.hypot(...n);
  return n.map(v => (v * out) / length);
}
export const straightPath = (length, elevation = 0) => t => ({position: [(t - 0.5) * length, elevation, 0], up: [0, 1, 0]});
export const archPath = (span, rise, elevation = 0) => {
  const radius = (span * span) / (8 * rise) + rise / 2, half = Math.asin(span / 2 / radius) * (rise > span / 2 ? -1 : 1) + (rise > span / 2 ? Math.PI : 0);
  return t => {
    const a = (t - 0.5) * 2 * half;
    return {position: [radius * Math.sin(a), elevation + radius * Math.cos(a) - radius + rise, 0], up: [Math.sin(a), Math.cos(a), 0]};
  };
};
export const ringPath = (radius, elevation = 0) => t => {
  const a = t * Math.PI * 2;
  return {position: [radius * Math.cos(a), elevation + radius * Math.sin(a), 0], up: [Math.cos(a), Math.sin(a), 0]};
};
export const towerPath = height => t => ({position: [0, t * height, 0], up: [1, 0, 0]});

// module: a key of TRUSS_MODULES, or an object like them. count: modules in a row. path(t), 0 to 1: {position, up} of
// the middle line; it is also asked for places just before 0 and after 1. taper(t): share of the module's width and height there. closed: the last module meets the first.
// anchors: 'ends', 'start', 'none' or a test (position) -> boolean. capped: false leaves the far end without its frame,
// for a module that is drawn many times over and meets the next one there.
export function createTrussAssembly({module = 'boxGirder', count = 4, path = null, taper = () => 1, closed = false, anchors = 'ends', capped = true, name = null} = {}) {
  const m = typeof module === 'string' ? TRUSS_MODULES[module] : module;
  if (!m) throw Error('Unknown truss module: ' + module);
  if (![3, 4].includes(m.corners) || !Number.isInteger(m.bays) || m.bays < 1 || !['cross', 'single', 'plate'].includes(m.web) || !['cross', 'single'].includes(m.cap)) throw Error('Invalid truss module');
  for (const key of ['chord', 'lace', 'tie']) if (!TRUSS_SECTIONS[m[key]]) throw Error(`Unknown truss section: ${m[key]}`);
  if (!Number.isInteger(count) || count < 1 || count > 200) throw Error('A truss has 1 to 200 modules');
  if (!['ends', 'start', 'none'].includes(anchors) && typeof anchors !== 'function') throw Error('Invalid truss anchors');
  path ??= straightPath(m.length * count);
  const steps = m.bays * count, stations = closed ? steps : steps + 1, outline = trussCorners(m), sides = outline.length;
  const nodes = [], members = [], id = (station, corner) => (station % stations) * sides + ((corner + sides) % sides);
  const at = t => path(closed ? ((t % 1) + 1) % 1 : t);
  for (let s = 0; s < stations; s++) {
    const t = s / steps, {position, up: lift} = at(t), size = taper(t), near = 0.25 / steps;
    const along = unit(sub(at(t + near).position, at(t - near).position), 'direction');
    const up = unit(add(lift, along, -dot(lift, along)), 'upright'), side = cross(along, up);
    if (!(size > 0)) throw Error('Truss taper must stay above 0');
    const end = !closed && (s === 0 || s === steps);
    for (const [x, y] of outline) {
      const p = add(add(position, side, x * size), up, y * size);
      const anchor = typeof anchors === 'function' ? !!anchors(p) : anchors === 'ends' ? end : anchors === 'start' ? s === 0 : false;
      nodes.push({position: p, anchor, along, up, side, size, splice: s % m.bays === 0, open: !capped && s === steps});
    }
  }
  const join = (a, b, role, station, extra = {}) => {
    const sectionId = m[role], section = TRUSS_SECTIONS[sectionId], length = Math.hypot(...sub(nodes[a].position, nodes[b].position));
    if (length < LEAST_MEMBER) throw Error('Truss members would be shorter than 0.5 m: use fewer bays or a larger module');
    members.push({
      a, b, type: role === 'chord' ? 'beam' : 'brace', profile: 'steel', role, section: sectionId, part: Math.floor(station / m.bays), ...extra,
      bendable: {
        segments: 1, response: 'brittle', width: section.width, height: Math.max(section.height, 0.1), massPerMetre: section.massPerMetre,
        stiffness: 1e6, yieldMoment: section.moment, breakForce: section.force, fractureRotation: 0.1, collisionInset: Math.min(0.4, length * INSET),
        color: role === 'chord' ? 0x8b969f : 0xa2abb1,
      },
    });
  };
  const lying = face => sides === 4 && face % 2 === 0;
  for (let s = 0; s < stations; s++) {
    if (nodes[id(s, 0)].open) break;
    for (let c = 0; c < sides; c++) join(id(s, c), id(s, c + 1), 'tie', Math.min(s, steps - 1), {face: c});
    if (m.diaphragm && sides === 4) join(id(s, s % 2), id(s, (s % 2) + 2), 'tie', Math.min(s, steps - 1), {face: -1});
  }
  for (let s = 0; s < steps; s++) for (let c = 0; c < sides; c++) {
    join(id(s, c), id(s + 1, c), 'chord', s);
    const lacing = lying(c) ? m.cap : m.web, plate = lacing === 'plate';
    if (lacing !== 'single' || s % 2 === 0) join(id(s, c), id(s + 1, c + 1), 'lace', s, {face: c, plate});
    if (lacing !== 'single' || s % 2 === 1) join(id(s, c + 1), id(s + 1, c), 'lace', s, {face: c, plate});
  }
  const span = [0, 1, 2].map(k => { const v = nodes.map(n => n.position[k]); return Math.max(...v) - Math.min(...v); });
  return validateStructure({
    version: 1,
    name: name ?? `${m.label} · ${count} modules`,
    nodes, members, floors: [],
    metadata: {heavy: true, hubMass: TRUSS_SECTIONS[m.chord].massPerMetre * HUB_METRES, stories: 1, span: span[0], height: span[1], width: span[2], deckY: 0, truss: {module: m, count, closed}},
  });
}
