import {CELL_SPEED} from './fluid.js';
import {ORBIT_HANDOFF_KM} from './altitude.js';
import {yearFlow,combineColumn,cloudProfile} from './year-flow.js';
import {packYear, yearPair, yearMotion, yearColumn, YEAR_LAYERS} from './year.js';
import {atlanticTime, atlanticCover, bakeAtlantic, FRAMES, siteDrift} from './atlantic.js';
import {BANK_LAYER, makeBanks} from './banks.js';
import {FORMATION_LAYER, createFormations, makeFormations} from './formations.js';
import {fogLayer, FOG_LAYER} from './height-fog.js';
import {SEA_LAYER, seaLayer} from './sea.js';
import {loadCalendar} from './calendar.js';
import {loadAir} from './air.js';
import {skyAt} from '../sky.js';
import {RULES, bakeRegimes, classify, coverForRain, groundFog, nameRegime} from './regime.js';
import {
  DataArrayTexture,
  RepeatWrapping,
  LinearFilter,
  LinearMipmapLinearFilter,
  Vector3,
  Vector4,
} from 'three';
import {loadPacked} from '../../demo-flyby/coast.js';
import coast from '../maps/coast.json' with {type: 'json'};
import {REGION_CENTER, RADIUS} from '../navigation.js';

import {MIDNIGHT, sourceTime, WEATHER_DAYS} from './source-time.js';
export {MIDNIGHT};
export const HOURS = [0, 6, 9, 12, 18, 24];
const CLOCK_JUMP_HOURS = 0.15; // Reset cloud advection after a large UTC seek.
const N = 193,
  S = 96,
  SLAB = N * N * 4;
const {floor, abs, max, min} = Math;
export const coriolis = (sinLat) => 2 * 7.292115e-5 * sinLat;
export function bracket(h, loop = false) {
  const hour = max(0, min(h, 24));
  let i = 0;
  while (i < 4 && hour > HOURS[i + 1]) i++;
  // The sixth archived sample belongs to the following day. When
  // repeating this day, trace the final span toward its own 00 instead.
  return [i, loop && i === 4 ? 0 : i + 1, (hour - HOURS[i]) / (HOURS[i + 1] - HOURS[i])];
}
// Inverse of terrain/projection.cube. Each face includes both edge nodes.
export function faceUV({x, y, z}) {
  let a = abs(x),
    b = abs(y),
    c = abs(z);
  if (a >= b && a >= c) return [x >= 0 ? 0 : 1, y / x, z / a];
  if (b >= c) return [y >= 0 ? 2 : 3, -x / y, z / b];
  return [z >= 0 ? 4 : 5, x / c, y / z];
}
// Wind is in m/s. Keep each texture trace within one hour of its
// reference, so changes in direction cannot stretch a whole day of noise.
// A new texture origin enters at zero weight. Adjacent spans share the
// exact same origin at the boundary, including the 24 h wrap.
const ARCHIVE_TRACE_SECONDS = 3600;
const FULL_DRIFT_KM = 400; // Archive motion reaches full strength here.
const DETAIL_SECONDS_PER_DAY = 180; // Local annual detail, independent of solar UTC.
const origins = Array.from({length: 24}, (_, h) => {
  const angle = (h - 9) * Math.PI / 12;
  return [240 * Math.sin(angle), 180 * (1 - Math.cos(angle))];
});
export function orbitalMotion(out, offsets, seconds, km, marine) {
  // A tracked flight already moves its shared light grid and low cloud
  // together. No extra offset there or in the volume below 205 km.
  if (marine || !(km > ORBIT_HANDOFF_KM)) {
    offsets.set(0, 0, 0, 0);
    return out.set(0, 0, 0);
  }
  const x = Math.min(1, (km - ORBIT_HANDOFF_KM) / (FULL_DRIFT_KM - ORBIT_HANDOFF_KM));
  const scale = x * x * (3 - 2 * x);
  const h = Math.floor(seconds / ARCHIVE_TRACE_SECONDS);
  const a = origins[h % 24], b = origins[(h + 1) % 24];
  offsets.set(a[0], a[1], b[0], b[1]).multiplyScalar(scale);
  const t = (seconds % ARCHIVE_TRACE_SECONDS) / ARCHIVE_TRACE_SECONDS;
  return out.set(t * ARCHIVE_TRACE_SECONDS * scale, (t - 1) * ARCHIVE_TRACE_SECONDS * scale, t * t * (3 - 2 * t));
}

export function lookup(data, p, slot, group, channel) {
  const [face, u, v] = faceUV(p),
    s = group ? S : N;
  const x = (u + 1) * 0.5 * (s - 1),
    y = (v + 1) * 0.5 * (s - 1);
  const a = min(floor(x), s - 2),
    b = min(floor(y), s - 2);
  const dx = x - a,
    dy = y - b;
  const start =
    ((group ? 36 : 0) + 6 * slot + face) * SLAB +
    4 * ((b + (group >= 3 ? S : 0)) * N + a + (group === 2 || group === 4 ? S : 0)) +
    channel;
  const end = start + 4 * N;
  return (
    (data[start] * (1 - dx) + data[start + 4] * dx) * (1 - dy) +
    (data[end] * (1 - dx) + data[end + 4] * dx) * dy
  );
}
// CPU counterpart of sampling.js shiftCloud / blendCloud. p is a unit
// Earth direction. Preserve the shader's convention even at the poles.
export function tracedCover(data, p, slots, [east, north], channel = 0) {
  const [a, b, t] = slots;
  const read = (point, slot) => lookup(data, point, slot, 0, channel) / 255;
  if (t === 0 || t === 1) return read(p, t ? b : a);
  const seconds = ((b === 0 ? 24 : HOURS[b]) - HOURS[a]) * 3600;
  const horizontal = Math.max(0.00001, Math.hypot(p.x, p.y));
  const ex = -p.y / horizontal, ey = p.x / horizontal;
  const dx = ex * east - p.z * ey * north;
  const dy = ey * east + p.z * ex * north;
  const dz = (p.x * ey - p.y * ex) * north;
  function sample(slot, time) {
    // Face coordinates are ratios, so normalization cancels out.
    const d = time / (RADIUS * 1000);
    return read({x: p.x + d * dx, y: p.y + d * dy, z: p.z + d * dz}, slot);
  }
  return (1 - t) * sample(a, -t * seconds) + t * sample(b, (1 - t) * seconds);
}

export function oceanAt(gulf, ocean, lon, lat, h) {
  const j = Math.round((lat - 41) / 0.04),
    i = Math.round((lon - 1.6) / 0.08);
  if (i >= 0 && i < 46 && j >= 0 && j < 76) {
    let t = min(7, floor(h / 3)),
      a = h / 3 - t,
      idx = (t * 76 + j) * 46 + i;
    const read = (k) => ((1 - a) * gulf[k + idx] + a * gulf[k + idx + 76 * 46]) * 0.001;
    if (gulf[idx] === -30000 || gulf[idx + 76 * 46] === -30000) return null;
    return [read(0), read(76 * 46 * 9)];
  }
  // Ocean land masks stay discrete so dry cells cannot pull water ashore.
  const x = Math.round(lon * 0.5 + 180) % 180,
    y = Math.round((lat + 80) * 0.5);
  if (y < 0 || y >= 86 || ocean[y * 180 + x] === -30000) return null;
  return [ocean[y * 180 + x] * 0.001, ocean[86 * 180 + y * 180 + x] * 0.001];
}

const defaultRules = JSON.stringify(RULES);
export async function makeJune({prepare = false} = {}) {
  const [raw, bay, global, juneAir, calendar, spectrum, cached] = await Promise.all([
    loadPacked(new URL('../maps/june.gz', import.meta.url)),
    loadPacked(new URL('../maps/lion.gz', import.meta.url)),
    loadPacked(new URL('../maps/current.gz', import.meta.url)),
    loadAir(),
    loadCalendar(),
    fetch(new URL('../../demo-flyby/assets/spectrum.rgba', import.meta.url)).then((r) => r.arrayBuffer()),
    prepare ? null : loadPacked(new URL('../maps/calendar-clouds.gz', import.meta.url)),
  ]);
  if (
    raw.byteLength !== BANK_LAYER * SLAB ||
    bay.byteLength !== 2 * 9 * 76 * 46 * 2 ||
    global.byteLength !== 2 * 86 * 180 * 2
  )
    throw Error('June payload dimensions');
  const firstSeason = SEA_LAYER + 1 + FRAMES;
  const data = new Uint8Array((firstSeason + YEAR_LAYERS) * SLAB),
    gulf = new Int16Array(bay),
    ocean = new Int16Array(global);
  const original = new Uint8Array(raw);
  let air = juneAir, day = MIDNIGHT;
  data.set(original);
  function ensureCover() {
    for (let k = 0; k < 36 * SLAB; k += 4) data[k] = max(data[k], 255 * coverForRain((data[k + 3] / 75) ** 2));
  }
  ensureCover();
  data.set(makeBanks(N), BANK_LAYER * SLAB);
  const patterns = makeFormations(N);
  data.set(patterns, FORMATION_LAYER * SLAB);
  bakeAtlantic(data.subarray((SEA_LAYER + 1) * SLAB), data, lookup, patterns, coverForRain);
  data.set(fogLayer(N), FOG_LAYER * SLAB);
  data.set(seaLayer(new Uint8Array(spectrum), N), SEA_LAYER * SLAB);
  // The archive leaves one quadrant of the wind slices empty. Fill it with
  // the regime of each cell, so that shaders read it without another texture.
  const wet = (p, slot) => (lookup(data, p, slot, 0, 3) / 75) ** 2;
  const windOf = (p, slot, group, channel, scale) => [
    (lookup(data, p, slot, group, channel) - 128) / scale,
    (lookup(data, p, slot, group, channel + 1) - 128) / scale,
  ];
  const degrees = 180 / Math.PI;
  const sunsAt = start => HOURS.map(h => skyAt(start + h * 3600000, new Vector3(1, 0, 0), 0).sun);
  let suns = sunsAt(day);
  const conditions = (p, slot) => ({
    low: lookup(data, p, slot, 0, 0) / 255,
    rain: wet(p, slot),
    sun: suns[slot].dot(p),
    surface: windOf(p, slot, 2, 2, 3),
    aloft: windOf(p, slot, 1, 0, 2),
    ...air(faceUV(p), slot),
    sea: oceanAt(gulf, ocean, Math.atan2(p.y, p.x) * degrees, Math.asin(p.z) * degrees, HOURS[slot]) !== null,
  });
  const bake = () =>
    bakeRegimes(S, HOURS.length, conditions, (slot, face, i, j, bytes) =>
      data.set(bytes, (36 + 6 * slot + face) * SLAB + 4 * ((j + S) * N + i + S)),
    );
  function selectRegimes() {
    if (!cached || JSON.stringify(RULES) !== defaultRules) return bake();
    const length = 36*S*S*4;
    if (cached.byteLength !== length*(1+WEATHER_DAYS.length)) throw Error('Calendar cloud dimensions');
    const rows = new Uint8Array(cached, (WEATHER_DAYS.indexOf(day)+1)*length, length);
    let at = 0;
    for (let layer = 36; layer < 72; layer++) for (let row = S; row < 2*S; row++) {
      data.set(rows.subarray(at,at+4*S),layer*SLAB+4*(row*N+S));
      at += 4*S;
    }
  }
  selectRegimes();
  const texture = new DataArrayTexture(data, N, N, firstSeason + YEAR_LAYERS);
  // The five procedural slices are periodic. Measured faces stay inside their edge texel centres.
  texture.wrapS = texture.wrapT = RepeatWrapping;
  // Only the sea reads past the first mip level.
  texture.generateMipmaps = true;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.magFilter = LinearFilter;
  texture.needsUpdate = true;
  const stamp = new Vector4(),
    local = new Vector4(),
    layers = new Vector3(1, 1, 1),
    breeze = new Vector4(),
    drift = new Vector4();
  const clock = sourceTime();
  let resumeDrift = null;
  let hour = 9,
    slots = bracket(hour);
  const atlantic = new Vector3(), yearTime = new Vector4(0,0,0,0);
  let fluid, parked;
  const annualCover=(p,out,air=fluid.sample(p))=>
    combineColumn(yearColumn(data,yearTime,p,out,air),air);
  const resolve = (p, k, base) => atlanticCover(data, atlantic, p, k, base);
  const localFlow = new Vector3();
  const uniforms = {
    atlanticTime: {value: atlantic},
    siteFlow: {value: localFlow},
    yearTime: {value: yearTime},
    yearBlend: {value: 0},
    smoothOrbit: {value: true},
    livingCells: {value: false},
    followColumn: {value: false},
    skyBeams: {value: false},
    traceSky: {value: false},
    datedWeather: {value: false},
    seasonalSurface: {value: new Vector3(0, 1, 1)},
    weatherCube: {value: texture},
    weatherTime: {value: stamp},
    orbitMotion: {value: new Vector3()},
    orbitOrigins: {value: new Vector4()},
    nearCover: {value: local},
    decks: {value: layers},
    upperWind: {value: breeze},
    cellPhase: {value: drift},
    // How far the low clouds stand above Flyby's fixed base, in km.
    cloudLift: {value: 0},
  };
  function read(p, group, channel) {
    const [a, b, t] = slots;
    return (1 - t) * lookup(data, p, a, group, channel) + t * lookup(data, p, b, group, channel);
  }
  function vector(p, level) {
    if (level === 4)
      return oceanAt(
        gulf,
        ocean,
        (Math.atan2(p.y, p.x) * 180) / Math.PI,
        (Math.asin(p.z) * 180) / Math.PI,
        hour,
      );
    const [group, ch, scale] = [
      [2, 2, 3],
      [1, 0, 2],
      [1, 2, 2],
      [2, 0, 1.35],
    ][level];
    return [(read(p, group, ch) - 128) / scale, (read(p, group, ch + 1) - 128) / scale];
  }
  const formations = createFormations(patterns, N, (up) => vector(up, 1));
  Object.assign(uniforms, formations.uniforms);
  const atBay = {};
  function update(utc, dt, s, clouds, testing, sun) {
    uniforms.smoothOrbit.value = s.smoothOrbit !== false;
    const year = !testing && s.year;
    if (year) {
      if (!fluid) {
        packYear(data.subarray(firstSeason*SLAB),original,calendar,lookup);
        fluid=yearFlow(data,firstSeason);
        texture.needsUpdate = true;
      }
      yearPair(yearTime,firstSeason,year.day);
      // Read the same seasonal strips at the selected point. Keep the
      // actual archive and its playback state parked during the film.
      parked ??= {drift:drift.clone(), lift:uniforms.cloudLift.value,
        meteo:uniforms.meteo.value, shape:uniforms.formation.value.clone(),
        frame:uniforms.formationFrame.value.clone()};
      uniforms.yearBlend.value=fluid.update(year.day);
      const air=fluid.sample(s.up);
      year.windEast=air[2]*CELL_SPEED;
      year.windNorth=air[3]*CELL_SPEED;
      year.cover=annualCover(s.up,year.cover,air);
      local.set(...year.cover,0);
      uniforms.annualShapes.value=true;
      cloudProfile(year,air[1],uniforms);
      // The detail moves at a watchable pace independently of display FPS.
      // Derive it from the scrubber, so pause and seeks are repeatable.
      year.seconds=(year.elapsed ?? year.day)*DETAIL_SECONDS_PER_DAY;
      breeze.set(14,3,28,-5);
      drift.copy(breeze).multiplyScalar(year.seconds*.001);
      localFlow.set(0,0,0);
      uniforms.traceSky.value = false;
      atlantic.set(0,0,0);
      if(s.km>ORBIT_HANDOFF_KM) yearMotion(uniforms.orbitMotion.value,uniforms.orbitOrigins.value,year.day);
      else uniforms.orbitMotion.value.set(0,0,0);
      layers.set(1,1,1);
      return;
    }
    if (parked) {
      drift.copy(parked.drift);
      uniforms.cloudLift.value=parked.lift;
      uniforms.meteo.value=parked.meteo;
      uniforms.formation.value.copy(parked.shape);
      uniforms.formationFrame.value.copy(parked.frame);
      uniforms.annualShapes.value=false;
      parked=null;
    }
    yearTime.set(0,0,0,0);
    uniforms.traceSky.value = Boolean(s.trace57 && !s.storm && !s.flybyPass);
    hour = clock.sample(utc);
    slots = bracket(hour, !clock.replaying && !clock.following);
    const changed = clock.day !== day;
    const active = s.atlanticEnabled && clock.day === MIDNIGHT && !s.storm && !s.flybyPass && !testing;
    atlanticTime(atlantic, SEA_LAYER + 1, hour, active);
    const dated = clock.day !== MIDNIGHT;
    if (changed) {
      // Install all fields before any observer sees this frame. Keep the
      // static noise, formations, sea and texture identity through a seek.
      if (dated) air = calendar(clock.day, data);
      else {
        data.set(original);
        air = juneAir;
      }
      day = clock.day;
      suns = sunsAt(day);
      ensureCover();
      selectRegimes();
      texture.needsUpdate = true;
      uniforms.datedWeather.value = dated;
      s.restartClouds = true;
    }
    // Select the frame's UTC before the sky reads the archive, and use
    // its new cover for the bay in this same frame, even on a paused seek.
    const delta = atBay.hour === undefined ? 0 : hour - atBay.hour;
    const jumped = changed || abs(delta) > CLOCK_JUMP_HOURS;
    if (sun) s.sky?.update(s, dt, sun, jumped || (dt === 0 && delta !== 0));
    const [a, b, w] = slots;
    const vals = dated ? [0,1,2].map(c => read(REGION_CENTER, 0, c) / 255)
      : coast[a].map((x, i) => x + (coast[b][i] - x) * w);
    const ground = uniforms.seasonalSurface.value;
    if (dated) ground.set(read(s.up,3,1) / 16, read(s.up,3,2) / 128, read(s.up,3,3) / 128);
    else ground.set(0,1,1);
    const windPoint = dated ? s.up : REGION_CENTER;
    const mid = vector(windPoint, 2),
      high = vector(windPoint, 3);
    const storm = Boolean(s.storm) && !testing;
    layers.set(...(clouds && !testing ? s.decks || [1, 1, 1] : [0, 0, 0]));
    const phase = hour * 3600;
    stamp.set(a, b, w, phase);
    orbitalMotion(uniforms.orbitMotion.value, uniforms.orbitOrigins.value, phase, s.km, s.marine57);
    local.set(s.sky?.amount ?? vals[0], vals[1], vals[2], storm ? 1 : 0);
    breeze.set(...mid, ...high);
    // Integrate small-scale structure in simulation seconds, separately from
    // hourly macro fields. A clock jump invalidates the advected detail.
    if (resumeDrift) drift.fromArray(resumeDrift);
    else if (jumped) drift.set(0, 0, 0, 0);
    const step = resumeDrift || changed ? 0 : Math.min(4, Math.max(dt, delta * 3600));
    resumeDrift = null;
    localFlow.set(0,0,0);
    if (s.atlanticView && clock.day === MIDNIGHT && hour >= 8 && hour <= 16) {
      // Fixed Lab cameras share a deterministic phase, including after a seek.
      const [x,y] = siteDrift(windOf, hour, 0);
      localFlow.set(x, y, (hour - 9)*3600);
      drift.set(...siteDrift(windOf,hour,1), ...siteDrift(windOf,hour,2)).multiplyScalar(.001);
    } else if (s.marine57) drift.copy(breeze).multiplyScalar(s.marine57.seconds * .001);
    else drift.addScaledVector(breeze, step * 0.001);
    for (let k = 0; k < 4; k++) drift.setComponent(k, drift.getComponent(k) % 1024);
    Object.assign(atBay, {
      hour,
      local,
      layers,
      wind: dated ? vector(REGION_CENTER, 0) : vals.slice(4, 6),
      current: oceanAt(gulf, ocean, 3.2, 42.52, hour),
      pressure: dated ? 900 + read(REGION_CENTER, 3, 0)/1.5 : vals[6] / 100,
      high,
      mid,
    });
  }
  return {
    uniforms,
    clock,
    restoreDrift(values) { resumeDrift = values; },
    // After a change of RULES.
    rebake() {
      selectRegimes();
      texture.needsUpdate = true;
    },
    atBay,
    get yearMap(){return fluid?.texture;},
    formations,
    update,
    vector,
    regime: (p) => [0, 1, 2, 3].map((k) => (read(p, 4, k) - 128) / 127),
    // The same rules in words, for the readout.
    explain(p) {
      const [a, b, t] = slots,
        from = conditions(p, a),
        to = conditions(p, b),
        mix = (x, y) => x * (1 - t) + y * t;
      const c = {};
      for (const [key, x] of Object.entries(from))
        c[key] = Array.isArray(x)
          ? x.map((v, i) => mix(v, to[key][i]))
          : typeof x === 'number'
            ? mix(x, to[key])
            : x;
      if (uniforms.traceSky.value) c.low = tracedCover(data, p, slots, c.aloft);
      c.low = resolve(p, 0, c.low);
      const regime = classify(c);
      return {...c, ...regime, snowWater: day === MIDNIGHT ? null : (read(p,3,1)/16)**2, name: nameRegime({...c, ...regime, fog: groundFog(c)})};
    },
    pressure: (p) => 900 + read(p, 3, 0) / 1.5,
    tracedLow: (p, wind = vector(p, 1)) => resolve(p, 0, tracedCover(data, p, slots, wind)),
    coverage: (p) => yearTime.x>0 ? annualCover(p) : [0, 1, 2].map((k) => resolve(p, k, uniforms.traceSky.value
      ? tracedCover(data, p, slots, vector(p, k + 1), k)
      : read(p, 0, k) / 255)),
    dispose() {
      fluid?.dispose();
      texture.dispose();
    },
  };
}

// Free horizontal motion in a local tangent plane. Archived winds already
// contain rotational effects, so this is only applied in the comparison.
export function inertial([east, north], sinLat, seconds) {
  const angle = coriolis(sinLat) * seconds,
    c = Math.cos(angle),
    s = Math.sin(angle);
  return [east * c + north * s, north * c - east * s];
}
