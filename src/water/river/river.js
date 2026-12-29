// A river along a line of points: it finds its own way down, computes its current and draws its bed, its moving surface,
// its rocks and its falls. The host carves its ground with river.carve() and adds river.group.
import * as T from 'three';
import {checkFields} from '../../core/fields.js';
import {assertFrameTime} from '../../core/validate.js';
import {seededRandom} from '../../core/hash.js';
import {createRiverBed} from './bed-mesh.js';
import {createCascades, createLookup, findFalls} from './cascades.js';
import {createRiverCurrent} from './current.js';
import {cutFalls, DESCENT_DEFAULTS, runDownhill} from './descent.js';
import {createRiverLight} from './light.js';
import {createRiverRocks} from './rocks.js';
import {createRiverSurface} from './surface.js';

export const RIVER_FIELDS = Object.freeze({
  width: {label: 'Width · m', min: 1, max: 20, step: .5},
  supply: {label: 'Water per metre of width · m²/s', min: .05, max: 1.2, step: .01},
  rocks: {label: 'Rocks per 10 m', min: 0, max: 8, step: .1},
  rockSize: {label: 'Largest rock · m', min: .3, max: 2, step: .05},
  step: {label: 'Height of a fall · m', min: .3, max: 1.5, step: .05},
  steep: {label: 'Slope that falls in steps', min: .03, max: .5, step: .01},
  seed: {label: 'Seed', min: 1, max: 999, step: 1},
});
export const RIVER_DEFAULTS = Object.freeze({width: 6, supply: .32, rocks: 3, rockSize: 1.2, step: .5, steep: .08, seed: 5});

const ROW = 1;                  // m between two rows of the river
const EASE = 3;                 // rows on either side that a direction is taken over
const SETTLE = 120;             // s of water before the current is read
const SMALLEST_ROCK = .4;       // m
const CROWDED = .28;            // share of the half width that a rock may fill
const ACROSS = [-.5, 0, .5];    // shares of the half width where the ground is measured
const CARVE = Object.freeze({margin: .9, bank: [2.5, 7], lean: 1.6}); // m level beside the water, m of bank, m of bank per m of cut
const MIN_LENGTH = 10;          // m

function layRows(points, half) {
  const curve = new T.CatmullRomCurve3(points.map(([x, z]) => new T.Vector3(x, 0, z)), false, 'centripetal');
  const count = Math.floor(curve.getLength() / ROW);
  if (count * ROW < MIN_LENGTH) throw RangeError(`A river needs at least ${MIN_LENGTH} m`);
  curve.arcLengthDivisions = count * 4;
  curve.updateArcLengths();
  const rows = curve.getSpacedPoints(count).map(({x, z}, k) => ({x, z, half, station: k * ROW, open: 1}));
  rows.forEach((row, k) => {
    const a = rows[Math.max(0, k - EASE)], b = rows[Math.min(count, k + EASE)], length = Math.hypot(b.x - a.x, b.z - a.z);
    row.dx = (b.x - a.x) / length;
    row.dz = (b.z - a.z) / length;
  });
  return rows;
}

function scatter(random, rows, {rocks, rockSize}, half) {
  const placed = [];
  if (!rocks) return placed;
  for (let row = 3; row < rows.length - 3; row += -Math.log(1 - random()) * 10 / rocks) {
    const side = (random() * 2 - 1) * half;
    const size = Math.min(T.MathUtils.lerp(SMALLEST_ROCK, rockSize, random() ** 2), Math.max(SMALLEST_ROCK, CROWDED * half));
    if (placed.every(o => (row - o.row) ** 2 + (side - o.side) ** 2 > (size + o.size) ** 2)) placed.push({row, side, size});
  }
  return placed;
}

// points: [[x, z], ...] from the source to the mouth, m. heightAt(x, z): the ground before the river.
// textures: await loadRiverTextures(). lighting, sky: the library's hooks (core/lighting.js, water/sky-binding.js).
// open(x, z): how open the sky is above the water, 0 to 1. free(x, z, radius): whether a rock may stand there.
export function createRiver({points, heightAt, textures, lighting, sky, open = () => 1, free = () => true, ...options}) {
  if (!Array.isArray(points) || points.length < 2 || points.flat().some(n => !Number.isFinite(n))) throw Error('A river needs two or more points');
  if (typeof heightAt !== 'function' || !textures || !lighting || !sky) throw Error('A river needs heightAt, textures, lighting and sky');
  checkFields(RIVER_FIELDS, options, 'river');
  const settings = {...RIVER_DEFAULTS, ...options}, half = settings.width / 2, random = seededRandom(settings.seed);
  const rows = layRows(points, half);
  const across = (row, side) => [row.x - row.dz * side, row.z + row.dx * side];
  const ground = rows.map(row => Math.min(...ACROSS.map(share => heightAt(...across(row, share * half)))));
  const profile = cutFalls(runDownhill(ground), ROW, {...DESCENT_DEFAULTS, step: settings.step, steep: settings.steep});
  let piece = 1;
  for (const row of rows) {
    while (piece < profile.stations.length - 1 && profile.stations[piece] < row.station) piece++;
    const [a, b] = [profile.stations[piece - 1], profile.stations[piece]];
    row.level = T.MathUtils.lerp(profile.levels[piece - 1], profile.levels[piece], T.MathUtils.clamp((row.station - a) / (b - a), 0, 1));
    row.open = open(row.x, row.z);
  }
  const boulders = scatter(random, rows, settings, half);
  const current = createRiverCurrent({
    halves: rows.map(() => half), levels: rows.map(row => row.level), rocks: boulders,
    land: (row, side) => heightAt(...across(rows[row], side)) - rows[row].level,
    supply: settings.supply * settings.width, seconds: SETTLE, seed: settings.seed,
  });

  const near = createLookup(rows), reach = half + CARVE.margin + CARVE.bank[1];
  // The river at a place: metres along it, metres to its left, and its level. null away from it.
  function locate(x, z) {
    const row = near(x, z, reach + ROW)[0];
    if (!row) return null;
    const along = (x - row.x) * row.dx + (z - row.z) * row.dz, k = T.MathUtils.clamp(row.station / ROW + along / ROW, 0, rows.length - 1);
    const a = rows[Math.floor(k)], b = rows[Math.min(rows.length - 1, Math.floor(k) + 1)];
    return {station: k * ROW, side: (x - row.x) * -row.dz + (z - row.z) * row.dx, level: T.MathUtils.lerp(a.level, b.level, k % 1),
      beyond: Math.hypot(x - row.x, z - row.z) - half};
  }
  // Ground with the river in it. Call it last, over everything else that shapes the ground.
  const carve = heightBefore => (x, z) => {
    const ground = heightBefore(x, z), at = locate(x, z);
    if (!at) return ground;
    const depth = current.depthAt(at.station, at.side), bed = at.level - (Number.isFinite(depth) ? depth : 0);
    const bank = T.MathUtils.clamp(CARVE.lean * Math.abs(ground - bed), ...CARVE.bank);
    return T.MathUtils.lerp(bed, ground, T.MathUtils.smoothstep(at.beyond, CARVE.margin, CARVE.margin + bank));
  };

  const time = {value: 0}, lift = {value: 1}, uniforms = {riverCurrent: {value: current.texture}, riverLift: lift};
  const light = createRiverLight({lighting, sky, textures, time});
  const falls = findFalls(profile, station => rows[Math.min(rows.length - 1, Math.round(station / ROW))]);
  const parts = {
    bed: createRiverBed({rows, heightAt: carve(heightAt), light, uniforms}),
    surface: createRiverSurface({rows, light, uniforms}),
    rocks: createRiverRocks({
      rocks: boulders.map(({row, side, size}) => {
        const at = rows[Math.round(row)], [x, z] = across(at, side);
        return {x, z, size, level: at.level};
      }), falls, free, skin: textures.rock, light,
    }),
    cascades: createCascades({falls, light, uniforms}),
  };
  const group = new T.Group();
  group.name = 'River';
  group.add(parts.bed.mesh, parts.surface.group, parts.rocks.group, parts.cascades.mesh);
  return {
    group, carve, falls: falls.length, length: (rows.length - 1) * ROW,
    levelAt: (x, z) => locate(x, z)?.level ?? NaN,
    // Whether each part is drawn. Without its surface the river is painted on its bed at every distance.
    set surface(on) { parts.surface.group.visible = on; lift.value = on ? 1 : 0; },
    set rocks(on) { parts.rocks.group.visible = on; },
    set cascades(on) { parts.cascades.mesh.visible = on; },
    update(dt, camera) {
      assertFrameTime(dt, 'River');
      time.value += dt;
      for (const part of [parts.surface, parts.rocks, parts.cascades]) part.update(camera.position);
    },
    dispose() {
      group.removeFromParent();
      for (const part of Object.values(parts)) part.dispose();
      current.texture.dispose();
    },
  };
}
