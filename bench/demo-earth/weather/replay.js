// A weather checkpoint references the embedded archive. No geographic track,
// aircraft state, remote URLs, imagery or executable fields are accepted.
import {MIDNIGHT, archiveOf} from './source-time.js';
import {FORMATIONS} from './formations.js';
import {RULES, RULE_CONTROLS} from './regime.js';
import {FOG_TWEAKS} from './height-fog.js';
import {APPEARANCE_FIELDS} from '../../../src/weather/three/settings.js';

export const MAX_BYTES = 64 * 1024;
export const ARCHIVE = Object.freeze({
  'air.gz': '27df60bc54b7a64e5b28bf1f721955662d31796f',
  'coast.json': '510ac35e99969baac24f64aa6ea7be99c428156c',
  'current.gz': '114624f629e3ad6929dee73760e56aa243c7ca20',
  'june.gz': '83ea599f5ff1320187e58d4e514dc97db9148d1f',
  'lion.gz': '516790a2ee91e317c33e5adcd6c3b340bb07f244',
});
const source = {
  kind: 'reanalysis',
  provider: 'Earth June 2020 / ERA5 + NCEP + HYCOM',
  revision: ARCHIVE,
  runUtcMs: null,
  retrievedUtcMs: null,
  expiresUtcMs: null,
};
const format = {
  type: 'earth-weather',
  version: 1,
  seed: 17,
  source,
  units: {utc: 'ms', base: 'm MSL', drift: 'km', wind: 'm', fog: 'm', time: 's', rain: 'fraction'},
};
const datedFormat = {...format, version: 2, source: {...source, provider: 'Earth E53.1 / ERA5 + June HYCOM',
  revision: {...ARCHIVE,
    'calendar-clouds.gz': '6670f7fb19a66a890cdaaba4dfbee4c5a4c50580',
    '2024-01-11.gz': '6c576f5fe9a30edfd217cc7b13ac098b05508909',
    '2024-03-20.gz': 'e4244b64e21241eb28a605feadbd0b705f2e4ccc',
    '2024-09-18.gz': '47439f0464e700d9c3e4ed4e6096966573429e20',
    '2024-12-21.gz': '06ec551e3651a417cc0013a1dc177ebf990d05f2',
  }}};
const schema = utc => archiveOf(utc) === MIDNIGHT ? format : datedFormat;
const fogRanges = {amount: [0, 4], lift: [-100, 400], haze: [0, 3]};
const limits = {
  cover: [0, 100],
  base: [200, 3000],
  rain: [0, 2],
  gloom: [0, 1.5],
  rainValue: [0, 1],
};
const maxima = new Map(RULE_CONTROLS.map(([key, , max]) => [key, max]));
const seconds = 366 * 86400;
const inRange = (v, min, max) => Number.isFinite(v) && min <= v && v <= max;
const array = (v, size, check) => Array.isArray(v) && v.length === size && v.every(check);
function requireField(ok, name) {
  if (!ok) throw Error('Invalid weather replay · ' + name);
}
function fields(o, keys) {
  return (
    o &&
    typeof o === 'object' &&
    !Array.isArray(o) &&
    Object.keys(o).length === keys.length &&
    keys.every((k) => Object.hasOwn(o, k))
  );
}
function same(o, model) {
  if (model === null || typeof model !== 'object') return o === model;
  const keys = Object.keys(model);
  return fields(o, keys) && keys.every((k) => same(o[k], model[k]));
}

// Only editable weather fields are persisted. Display, camera and quality
// stay with the current flight. Store a copy even for in-memory Restore.
export function checkpoint(data) {
  return structuredClone({...schema(data.validUtcMs), ...data});
}
export function validateReplay(r, sky) {
  requireField(
    fields(r, [
      ...Object.keys(format),
      'savedUtcMs',
      'sunUtcMs',
      'validUtcMs',
      'advance',
      'daySeconds',
      'sky',
      'fog',
      'rules',
      'phase',
      'surface',
      'layers',
      'formation',
      'clouds',
      'fastWind',
    ]),
    'schema',
  );
  for (const [k, v] of Object.entries(schema(r.validUtcMs))) requireField(same(r[k], v), k);
  for (const t of [r.savedUtcMs, r.sunUtcMs]) requireField(inRange(t, Date.UTC(1900, 0), Date.UTC(2101, 0) - 1), 'UTC');
  requireField(Number.isFinite(r.validUtcMs) && archiveOf(r.validUtcMs) !== undefined && inRange(r.daySeconds, 1, 86400), 'archive time');
  requireField(
    [r.advance, r.clouds, r.fastWind].every((x) => typeof x === 'boolean') &&
      array(r.layers, 3, (x) => x === 1 || x === 0),
    'switches',
  );
  requireField(
    r.formation === 'weather' || (typeof r.formation === 'string' && Object.hasOwn(FORMATIONS, r.formation)),
    'formation',
  );
  requireField(
    fields(r.phase, ['clock', 'front', 'drift', 'axis', 'shore', 'wind', 'fog']) &&
      inRange(r.phase.shore, 0, seconds) &&
      [r.phase.wind, r.phase.fog].every((v) => array(v, 2, (x) => inRange(x, -1e9, 1e9))) &&
      inRange(r.phase.clock, 0, seconds) &&
      inRange(r.phase.front, 0, seconds) &&
      array(r.phase.drift, 4, (x) => inRange(x, -1024, 1024)) &&
      array(r.phase.axis, 2, (x) => inRange(x, -1, 1)) &&
      Math.abs(Math.hypot(...r.phase.axis) - 1) < 1e-5,
    'phase',
  );
  requireField(fields(r.fog, Object.keys(FOG_TWEAKS)), 'fog');
  for (const [key, x] of Object.entries(r.fog)) {
    const field = APPEARANCE_FIELDS[key];
    requireField(
      key === 'mode'
        ? ['Off', 'Auto', 'Manual'].includes(x)
        : inRange(x, ...(fogRanges[key] ?? [field.min, field.max])),
      key,
    );
  }
  requireField(fields(r.rules, Object.keys(RULES)), 'rules');
  for (const [key, shape] of Object.entries(RULES)) {
    const value = r.rules[key];
    requireField(
      typeof shape === 'boolean'
        ? typeof value === 'boolean'
        : array(value, shape.length, (x, i) =>
            i < 2 && maxima.has(key) ? inRange(x, 0, maxima.get(key)) : x === shape[i],
          ),
      key,
    );
  }
  requireField(
    fields(r.sky, ['source', 'locks', 'planet', 'local']) && ['june', 'front', ...sky.names].includes(r.sky.source),
    'preset',
  );
  requireField(fields(r.sky.locks, Object.keys(sky.tweaks)), 'locks');
  for (const [key, value] of Object.entries(r.sky.locks)) {
    requireField(limits[key] ? inRange(value, ...limits[key]) : typeof value === 'boolean', key);
  }
  sky.checkSnapshot(r.sky);
  requireField(Array.isArray(r.surface) && r.surface.length <= 192, 'wetness');
  const seen = new Set();
  for (const row of r.surface) {
    requireField(
      Array.isArray(row) &&
        row.length === 3 &&
        typeof row[0] === 'string' &&
        /^\d{1,2}\/\d{1,5}\/\d{1,5}$/.test(row[0]) &&
        !seen.has(row[0]) &&
        inRange(row[1], 0, 1) &&
        inRange(row[2], 0, seconds),
      'wet cell',
    );
    const [z, x, y] = row[0].split('/').map(Number);
    requireField(z <= 16 && x < 2 ** z && y < 2 ** z, 'wet cell bounds');
    seen.add(row[0]);
  }
  return r;
}

// One outstanding import per session. A newer open, restore, source
// change or teardown wins even if the old file resolves last.
export function replayReader(sky, apply, report) {
  let generation = 0;
  return {
    cancel() {
      generation++;
    },
    async open(file) {
      const ticket = ++generation;
      try {
        if (!file.size || file.size > MAX_BYTES) throw Error('Invalid weather file size');
        const text = await file.text();
        if (ticket !== generation) return;
        apply(validateReplay(JSON.parse(text), sky));
      } catch (error) {
        if (ticket === generation) report(error instanceof SyntaxError ? 'Unreadable weather file' : error.message);
      }
    },
  };
}
