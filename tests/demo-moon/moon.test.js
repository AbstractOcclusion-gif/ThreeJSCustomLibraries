import {test} from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {existsSync, readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {PerspectiveCamera, Vector3} from 'three';
import {cube} from '../../bench/demo-earth/terrain/projection.js';
import {direction, latLon, litFraction, MOON, moonSky, PLACES, sunHeight, whenSunAt} from '../../bench/demo-moon/body.js';
import {createFlight, LOWEST} from '../../bench/demo-moon/flight.js';
import {createFades} from '../../bench/demo-moon/fades.js';
import {around, createJoin, groundReader} from '../../bench/demo-moon/joins.js';
import {DAYLIGHT, EARTHLIGHT, earthOnGround, FAINTEST, MODES, SOIL, starBrightness, wantedExposure} from '../../bench/demo-moon/light.js';
import {relative} from '../../bench/demo-moon/reflectance.js';
import {BORDER, bounce, BOUNCE, decodeGroup, N, SIZE, slopes} from '../../bench/demo-moon/relief-math.js';
import {AXES, CELLS, keyOf, LAST_LEVEL, locate, MAX_DRAWN, MORPH, onFace, selector} from '../../bench/demo-moon/tiles.js';

const PACK = 'bench/demo-moon/maps/moon.moonpack';
const near = (a, b, by, what) => assert.ok(Math.abs(a - b) <= by, `${what ?? ''} ${a} is not within ${by} of ${b}`);

// A tiny reader: the relief needs an AVIF decoder, which Node lacks and Python has.
const pack = existsSync(PACK) ? readFileSync(PACK) : null;
const start = pack ? 8 + pack.readUInt32LE(4) : 0;
const directory = pack ? JSON.parse(pack.subarray(8, start)) : null;
const slice = ([at, size]) => pack.subarray(start + at, start + at + size);
const root = (f) => {
  const b = gunzipSync(slice(directory.roots[f]));
  return new Int16Array(b.buffer, b.byteOffset, b.length / 2);
};
const decoded = new Map();
function tile(f, z, x, y) {
  const key = [f, z, x, y].join('_');
  if (!decoded.has(key)) {
    if (!z) decoded.set(key, root(f));
    else {
      const parent = tile(f, z - 1, x >> 1, y >> 1);
      const grey = execFileSync('python3', ['-c', "import sys,io;from PIL import Image;sys.stdout.buffer.write(Image.open(io.BytesIO(sys.stdin.buffer.read())).convert('L').tobytes())"], {
        input: slice(directory.groups[[f, z - 1, x >> 1, y >> 1].join('_')]),
        maxBuffer: 1 << 24,
      });
      decodeGroup(parent, grey, 1, z).forEach((t, k) => decoded.set([f, z, (x >> 1) * 2 + (k & 1), (y >> 1) * 2 + (k >> 1)].join('_'), t));
    }
  }
  return decoded.get(key);
}
function height(up, z) {
  const [f, u, v] = locate(up),
    n = 2 ** z,
    s = ((u + 1) / 2) * n,
    t = ((v + 1) / 2) * n,
    x = Math.min(n - 1, Math.floor(s)),
    y = Math.min(n - 1, Math.floor(t));
  return tile(f, z, x, y)[(Math.round((t - y) * N) + BORDER) * SIZE + Math.round((s - x) * N) + BORDER] / 2;
}

test('every direction finds its place on a cube face, poles and date line included', () => {
  for (const up of [direction(90, 0), direction(-90, 0), direction(0, 180), direction(12, -180), direction(45, 45), direction(-35, 135)]) {
    const [f, u, v] = locate(up);
    assert.ok(Math.abs(u) <= 1 && Math.abs(v) <= 1);
    near(cube(new Vector3(), f, u, v).normalize().distanceTo(up), 0, 1e-12);
  }
});

test('tiles cover the visible Moon once, stay within the limit and refine towards the camera', () => {
  const {select} = selector(),
    camera = new PerspectiveCamera(50, 1.6, 1, 1e5);
  for (const km of [6000, 300, 20, 1])
    for (const tilt of [0, 1.2]) {
      const up = direction(7.6, -20),
        flight = createFlight(() => 0);
      flight.put({up, km, tilt, heading: 0});
      if (km > 1000 && tilt) continue; // looks past the Moon
      const eye = up.clone().multiplyScalar(MOON.radius + km);
      camera.up.copy(flight.north);
      camera.lookAt(flight.north.clone().multiplyScalar(Math.sin(tilt)).addScaledVector(up, -Math.cos(tilt)));
      camera.updateMatrixWorld();
      const drawn = select(camera, eye, 858);
      assert.ok(drawn.length && drawn.length < MAX_DRAWN, `${km} km: ${drawn.length} tiles`);
      const keys = new Set(drawn.map((t) => t.key));
      for (const t of drawn) for (let p = t.parent; p; p = p.parent) assert.ok(!keys.has(p.key), 'a tile and its parent overlap');
      if (km === 1) assert.equal(Math.max(...drawn.map((t) => t.z)), LAST_LEVEL);
    }
});

test('a finer tile has fully taken the shape of a coarser neighbour where they meet', () => {
  const {select} = selector(),
    camera = new PerspectiveCamera(120, 1.6, 0.1, 1e5),
    edge = new Vector3(),
    p = new Vector3();
  let checked = 0;
  // 450 is less than any quality step of the tablet asks for.
  for (const pixels of [858, 450])
  for (const km of [3000, 200, 12, 0.6, 0.02])
    for (const [lat, lon] of [[7.6, -20], [44, 45], [-88, 10], [-35, 135.2]]) {
      const up = direction(lat, lon),
        eye = up.clone().multiplyScalar(MOON.radius + km);
      camera.up.set(0.3, 0.5, 0.81);
      camera.lookAt(up.clone().negate());
      camera.updateMatrixWorld();
      const drawn = select(camera, eye, pixels),
        byKey = new Map(drawn.map((t) => [t.key, t]));
      for (const t of drawn)
        for (const [du, dv] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          // Just past the middle of the edge, which may be on another face.
          cube(p, t.f, (2 * t.x + 1 + du * 1.0001) * t.half - 1, (2 * t.y + 1 + dv * 1.0001) * t.half - 1).normalize();
          const [f, u, v] = locate(p);
          let other = null;
          for (let z = t.z - 1; z >= 0 && !other; z--) other = byKey.get([f, z, Math.floor(((u + 1) / 2) * 2 ** z), Math.floor(((v + 1) / 2) * 2 ** z)].join('_'));
          if (!other) continue;
          assert.equal(t.z - other.z, 1, 'neighbours more than one level apart');
          for (let i = -1; i <= 1; i += 0.125) {
            cube(edge, t.f, (2 * t.x + 1 + (du || i)) * t.half - 1, (2 * t.y + 1 + (dv || i)) * t.half - 1).setLength(MOON.radius).sub(eye);
            assert.ok(edge.length() / t.ease >= MORPH[1], `level ${t.z} at ${km} km still eases at ${(edge.length() / t.ease).toFixed(2)}`);
            assert.ok(edge.length() / other.ease <= MORPH[0] + 1e-9, `the coarse side already eases at ${(edge.length() / other.ease).toFixed(2)}`);
          }
          checked++;
        }
    }
  assert.ok(checked > 200, 'only ' + checked + ' joins');
});

test('sun, Earth and phases match known dates', () => {
  const lit = (ms) => litFraction(moonSky(ms));
  near(lit(Date.UTC(2020, 5, 21, 6, 41)), 0, 0.001, 'new Moon');
  near(lit(Date.UTC(2020, 5, 28, 8, 16)), 0.5, 0.01, 'first quarter');
  near(lit(Date.UTC(2020, 6, 5, 4, 44)), 1, 0.001, 'full Moon');
  near(sunHeight(Date.UTC(1969, 6, 20, 20, 17), direction(0.674, 23.473)), 10.8, 0.7, 'sun at the Apollo 11 landing');
  near(sunHeight(Date.UTC(1972, 11, 11, 19, 55), direction(20.19, 30.77)), 13.3, 0.7, 'sun at the Apollo 17 landing');
  // Libration never turns the near side away by more than about eight degrees.
  for (let i = 0; i < 200; i++) {
    const [lat, lon] = latLon(moonSky(Date.UTC(2020, 0, 1) + i * 5e8).earth);
    assert.ok(Math.abs(lon) < 8.6 && Math.abs(lat) < 7.1, `Earth over ${lat}, ${lon}`);
  }
  const up = direction(-43.3, -11.4),
    t = whenSunAt(up, 14, true, Date.UTC(2020, 5, 21));
  near(sunHeight(t, up), 14, 1);
  assert.ok(sunHeight(t + 36e5, up) > sunHeight(t, up));
});

test('a full Moon is flat from centre to edge, unlike a ball of chalk', () => {
  const at = (model, x) => relative(model, Math.sqrt(1 - x * x), Math.sqrt(1 - x * x), 1);
  near(at(0, 0.9) / at(0, 0), 1, 0.03);
  assert.ok(at(2, 0.9) / at(2, 0) < 0.5);
  for (const model of [0, 1, 2]) near(relative(model, 0.5, 1, 60), 1, 1e-9);
  assert.ok(relative(0, 1, 1, 0) / relative(0, 1, 1, 8) > 1.2, 'brightens with the sun behind the viewer');
});

test('slopes agree with a hill of known shape in the frame the shader uses', () => {
  const [f, z, x, y] = [2, 3, 1, 6],
    rise = new Vector3(0.3, -0.5, 0.8).normalize(),
    t = new Int16Array(SIZE * SIZE),
    p = new Vector3();
  const coordinate = (i, c) => (2 * (c + (i - BORDER) / N)) / 2 ** z - 1;
  for (let j = 0; j < SIZE; j++) for (let i = 0; i < SIZE; i++) t[j * SIZE + i] = Math.round(16000 * cube(p, f, coordinate(i, x), coordinate(j, y)).normalize().dot(rise));
  const s = slopes(t, z, x, y, MOON.radius)[0];
  for (const [i, j] of [[0, 0], [128, 40], [256, 256]]) {
    const up = cube(new Vector3(), f, coordinate(i + BORDER, x), coordinate(j + BORDER, y)).normalize();
    const along = AXES[f].u.clone().addScaledVector(up, -AXES[f].u.dot(up)).normalize(),
      across = new Vector3().crossVectors(up, along);
    // 16,000 half-metres are 8 km: the slope is that times the gradient of the dot product, per km of radius.
    const at = 2 * (j * (N + 1) + i);
    near(s[at], (8 / MOON.radius) * rise.dot(along), 2e-4);
    near(s[at + 1], (8 / MOON.radius) * rise.dot(across), 2e-4);
  }
});

test('flight stays above the ground and reaches every place, poles included', () => {
  const ground = (up) => 6 * Math.sin(up.x * 40);
  const flight = createFlight(ground);
  flight.put(PLACES[0]);
  for (const place of PLACES) {
    flight.travel(place);
    for (let i = 0; i < 400 && flight.travelling; i++) {
      flight.advance(1 / 30, {x: 0, y: 0, lift: 0});
      assert.ok(flight.km - ground(flight.up) > LOWEST * 0.49, place.name);
      assert.ok(Number.isFinite(flight.km) && Math.abs(flight.up.length() - 1) < 1e-6);
      near(flight.north.dot(flight.up), 0, 1e-6);
    }
    near(flight.up.angleTo(place.up), 0, 1e-6, place.name);
  }
  flight.put({...PLACES[1], km: LOWEST});
  for (let i = 0; i < 600; i++) {
    flight.advance(1 / 30, {x: 0, y: 1, lift: 0});
    assert.ok(flight.km > ground(flight.up), 'under the ground');
  }
});

test('baked heights match known places', {skip: !pack}, () => {
  // Landing sites, metres above 1,737.4 km.
  for (const [name, lat, lon, metres] of [['Apollo 11', 0.674, 23.473, -1929], ['Apollo 12', -3.012, -23.42, -1472], ['Apollo 14', -3.645, -17.471, -1100], ['Apollo 15', 26.132, 3.634, -1918], ['Apollo 17', 20.191, 30.772, -2634]])
    near(height(direction(lat, lon), 5), metres, 90, name);
  // Copernicus: floor to rim is close to 3.8 km.
  let floor = 0,
    rim = 0;
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * 2 * Math.PI,
      at = (km) => height(direction(9.62 + ((km / 30.32) * Math.sin(a)), -20.08 + ((km / 30.32) * Math.cos(a)) / Math.cos(0.168)), 4);
    floor += at(18) / 24;
    rim += at(47) / 24;
  }
  near(rim - floor, 3500, 500, 'Copernicus depth');
});

test('neighbouring tiles agree along their edges, across cube faces and at both poles', {skip: !pack}, () => {
  const gaps = [];
  const probe = (a, b) => gaps.push(height(a, 4) - height(b, 4));
  // The seam between face 0 and face 2, and between face 0 and the north face, just either side.
  for (let i = -20; i <= 20; i++) {
    const t = i / 21;
    probe(new Vector3(1, 0.99999, t).normalize(), new Vector3(0.99999, 1, t).normalize());
    probe(new Vector3(1, t, 0.99999).normalize(), new Vector3(0.99999, t, 1).normalize());
    probe(new Vector3(-1, 1e-7, t).normalize(), new Vector3(-1, -1e-7, t).normalize()); // date line
  }
  for (const s of [1, -1]) probe(new Vector3(1e-7, 1e-7, s).normalize(), new Vector3(-1e-7, -1e-7, s).normalize());
  const rms = Math.sqrt(gaps.reduce((a, g) => a + g * g, 0) / gaps.length);
  assert.ok(rms < 25, `edges differ by ${rms.toFixed(1)} m`);
});

test('tiles have the same height and slope along every shared edge, also between files and cube faces', {skip: !pack}, () => {
  const join = createJoin((key) => tile(...key.split('_').map(Number)));
  const at = (t, i, j) => t[(j + BORDER) * SIZE + i + BORDER];
  // Neighbours from separate files at three levels, then two pairs across cube faces.
  for (const [a, b] of [[[0, 2, 1, 1], [0, 2, 2, 1]], [[0, 4, 7, 8], [0, 4, 8, 8]], [[0, 5, 15, 17], [0, 5, 16, 17]]]) {
    const p = join.tile(...a), q = join.tile(...b), s = slopes(p, ...a.slice(1), MOON.radius), r = slopes(q, ...b.slice(1), MOON.radius);
    let raw = 0;
    for (let j = 0; j <= N; j++) {
      for (const k of [-1, 0, 1]) assert.equal(at(p, N + k, j), at(q, k, j), `${a} and ${b}, sample ${j}`);
      raw = Math.max(raw, Math.abs(at(tile(...a), N, j) - at(tile(...b), 0, j)));
    }
    assert.ok(raw > 4, 'these files already agreed, so the test proves nothing');
    s.forEach((mip, m) => {
      const w = (N + 1) >> m;
      for (let j = 0; j < w; j++) for (const c of [0, 1]) near(mip[2 * (j * w + w - 1) + c], r[m][2 * j * w + c], 1e-5, `slope copy ${m}`);
    });
  }
  for (const [f, z, x, y] of [[0, 3, 7, 3], [4, 3, 2, 7], [5, 3, 0, 0]]) {
    const own = join.tile(f, z, x, y), n = 2 ** z, uv = [0, 0], p = new Vector3();
    let seen = 0;
    for (const other of around(f, z, x, y).filter((o) => o[0] !== f)) {
      const theirs = join.tile(...other);
      for (let k = 0; k <= N; k++)
        for (const [i, j] of [[0, k], [N, k], [k, 0], [k, N]]) {
          cube(p, f, (2 * (x + i / N)) / n - 1, (2 * (y + j / N)) / n - 1);
          if (!onFace(other[0], p, uv)) continue;
          const a = (((uv[0] + 1) / 2) * n - other[2]) * N, b = (((uv[1] + 1) / 2) * n - other[3]) * N, inside = (t) => t > -1e-6 && t < N + 1e-6;
          if (!inside(a) || !inside(b)) continue;
          assert.equal(at(own, i, j), at(theirs, Math.round(a), Math.round(b)), `face ${f} to ${other}`);
          seen++;
        }
    }
    assert.ok(seen > N, 'no shared edge found');
  }
});

test('neighbours show the same mix of data along their edge while finer data arrives in any order', () => {
  const fades = createFades(), have = new Set(), wanted = [], made = new Map();
  const tileAt = (z, x, y) => {
    const key = keyOf(0, z, x, y);
    if (!made.has(key)) {
      const t = {f: 0, z, x, y, key, parent: z ? tileAt(z - 1, x >> 1, y >> 1) : null};
      made.set(key, Object.assign(t, {data: t}));
    }
    return made.get(key);
  };
  for (let x = 0; x < 8; x++) for (let y = 0; y < 8; y++) wanted.push(tileAt(5, 12 + x, 12 + y));
  const all = new Map();
  for (const {f, z, x, y} of wanted) for (let d = 0; d < z; d++) all.set(keyOf(f, z - d, x >> d, y >> d), true);
  const order = [...all.keys()].sort((a, b) => ((a.length * 31 + a.charCodeAt(4) * 17 + a.charCodeAt(a.length - 1) * 7) % 13) - ((b.length * 31 + b.charCodeAt(4) * 17 + b.charCodeAt(b.length - 1) * 7) % 13));
  // The level shown at a point, as a number: 3.4 is level 3 with 0.4 of level 4.
  const shown = (t, px, py) => {
    const {z, x, y} = t, {tile: {z: level}, corners: shares} = fades.level(t), s = 2 ** (level - z), n = 2 ** (z - level);
    if (!shares) return 0;
    const a = px * s - Math.floor(x / n), b = py * s - Math.floor(y / n), w = shares.map((c) => c.share);
    return level - 1 + (w[0] * (1 - a) + w[1] * a) * (1 - b) + (w[2] * (1 - a) + w[3] * a) * b;
  };
  let partial = 0;
  for (let step = 0; step < 400; step++) {
    if (step % 3 === 0 && order.length) have.add(order.shift());
    fades.update(wanted, step * 60, have);
    for (const {z, x, y} of wanted)
      for (const [dx, dy] of [[1, 0], [0, 1]]) {
        if (x + dx > 19 || y + dy > 19) continue;
        for (const t of [0, 0.3, 1]) {
          const px = x + (dx || t), py = y + (dy || t), a = shown(tileAt(z, x, y), px, py);
          near(a, shown(tileAt(z, x + dx, y + dy), px, py), 1e-9, `step ${step}`);
          if (a % 1) partial++;
        }
      }
  }
  assert.ok(partial > 100, 'nothing ever faded');
  for (const at of wanted) near(shown(at, at.x + 0.5, at.y + 0.5), 5, 1e-9);
});

test('the page never holds more than its budget of tiles', () => {
  const source = readFileSync('bench/demo-moon/relief.js', 'utf8');
  const layers = +source.match(/LAYERS = (\d+)/)[1];
  const mb = (layers * 257 ** 2 * (2 + 1 + 4 * 1.33)) / 2 ** 20;
  assert.ok(mb < 96, `${mb.toFixed(0)} MB`);
});

test('invented craters fit inside their grid square, so no rim is cut off', () => {
  const source = readFileSync('bench/demo-moon/craters.js', 'utf8'),
    value = (name) => +source.match(new RegExp(name + ' = ([\\d.]+)'))[1];
  assert.ok(value('FILL') * value('REACH') < 0.5);
  // And they are smaller than three samples of the real relief.
  assert.ok((2 * MOON.radius * 2 * value('FILL')) / 2 ** value('FIRST') < 3 * 0.474);
});

test('the whale drops slowly, settles limp on a slope, holds together and slides from the downwash', async () => {
  const {createWhaleBody, SCALE} = await import('../../bench/demo-moon/whale-body.js');
  const height = (x, z) => 0.12 * x - 0.05 * z;
  let impacts = 0;
  const whale = createWhaleBody(height, () => impacts++);
  whale.drop();
  const run = (seconds, craft) => {
    for (let i = 0; i < seconds * 30; i++) whale.update(1 / 30, craft);
  };
  run(3);
  // Half of g t² at a sixth of Earth's gravity.
  near(36 - whale.parts.waist.position.y, 0.5 * 1.62 * 9, 1.2);
  run(30);
  assert.ok(impacts > 3);
  assert.ok(whale.parts.waist.quaternion.vmult({x: 0, y: 1, z: 0}).y < 0.3, 'it lies on its side, not as if it swam');
  const names = Object.keys(whale.parts);
  for (const name of names) {
    const {position: p, velocity: v} = whale.parts[name];
    assert.ok([p.x, p.y, p.z].every(Number.isFinite), name);
    const above = p.y - height(p.x, p.z);
    assert.ok(above > 0 && above < 2.4 * SCALE, `${name} rests ${above.toFixed(2)} m above the ground`);
    assert.ok(v.length() < 0.4, `${name} still moves at ${v.length().toFixed(2)} m/s`);
  }
  for (let i = 1; i < names.length; i++) {
    const apart = whale.parts[names[i]].position.distanceTo(whale.parts[names[i - 1]].position),
      rest = whale.rest[names[i]].distanceTo(whale.rest[names[i - 1]]);
    assert.ok(Math.abs(apart - rest) < 0.5 * SCALE, `${names[i]} came loose: ${apart.toFixed(2)} m, not ${rest.toFixed(2)}`);
  }
  const from = whale.parts.waist.position.clone();
  run(5, {position: {x: from.x - 5, y: from.y + 9, z: from.z}, velocity: {x: 0, y: 0, z: 0}, power: 0.8});
  const slid = whale.parts.waist.position.x - from.x;
  assert.ok(slid > 1, `slid only ${slid.toFixed(2)} m`);
});

test('earthlight is the published amount at full Earth, follows its phase and never reaches the far side', () => {
  // Glenar et al. 2019: 0.15 W/m² at full Earth, about half of it reflected sunlight, against 1361 W/m² from the sun.
  const published = 0.075 / 1361,
    full = moonSky(Date.UTC(2020, 5, 21, 6, 41)), // new Moon: Earth is full
    half = moonSky(Date.UTC(2020, 5, 28, 8, 16)),
    dark = moonSky(Date.UTC(2020, 6, 5, 4, 44)); // full Moon: Earth is new
  const under = earthOnGround(full, full.earth) * MODES.Real.earth;
  assert.ok(under > published / 2 && under < published * 2, `full Earth gives ${under}`);
  assert.equal(EARTHLIGHT, published);
  near(earthOnGround(half, half.earth) / under, 1 / Math.PI, 0.03, 'half Earth');
  assert.ok(earthOnGround(dark, dark.earth) < under / 500, 'new Earth');
  for (const [lat, lon] of [[0, 180], [40, 120], [-60, -150], [0, 100]]) assert.equal(earthOnGround(full, direction(lat, lon)), 0, `far side at ${lat}, ${lon}`);
  assert.ok(MODES.Readable.earth > 1, 'the readable mode lifts it');
});

test('the eye opens for the dark and closes for the light within its limits, and sunlight hides the stars', () => {
  for (const [name, mode] of Object.entries(MODES)) {
    near(wantedExposure(SOIL, mode.eye), DAYLIGHT, 1e-9, name + ' in sunlight');
    assert.ok(wantedExposure(SOIL / 100, mode.eye) > 5 * DAYLIGHT, name + ' opens in a shadow');
    near(wantedExposure(1e-12, mode.eye), DAYLIGHT * mode.eye.most, 1e-6, name + ' night stays night');
    near(wantedExposure(1e3, mode.eye), DAYLIGHT * mode.eye.least, 1e-9, name + ' closes no further');
    // Not fully: ground a hundred times darker still comes out darker.
    assert.ok((wantedExposure(SOIL / 100, mode.eye) * SOIL) / 100 < DAYLIGHT * SOIL, name);
    assert.ok(starBrightness(mode, DAYLIGHT) < FAINTEST, name + ': stars beside sunlit ground');
    assert.ok(starBrightness(mode, wantedExposure(EARTHLIGHT * mode.earth * SOIL, mode.eye)) > 100 * FAINTEST, name + ': stars over earthlit ground');
  }
});

test('light returned by the ground is the same on both sides of tile borders and cube faces', {skip: !pack}, () => {
  const get = (key) => tile(...key.split('_').map(Number)),
    join = createJoin(get),
    side = BOUNCE.side,
    every = N / (side - 1);
  // A sun 15 degrees above the horizon of the tile, so that walls throw light into shadows.
  const lowSun = (f, z, x, y) => {
    const up = cube(new Vector3(), f, (2 * x + 1) / 2 ** z - 1, (2 * y + 1) / 2 ** z - 1).normalize(),
      east = new Vector3(0, 0, 1).cross(up).normalize();
    return up.multiplyScalar(Math.sin(0.26)).addScaledVector(east, Math.cos(0.26));
  };
  const map = (sun, f, z, x, y) => bounce(groundReader(get, join, z, MOON.radius, MOON.lowest), join.tile(f, z, x, y), f, z, x, y, sun, MOON.radius, cube, MOON.highest);
  const texel = (m, i, j) => [...m.subarray(4 * (j * side + i), 4 * (j * side + i) + 4)];
  let light = 0;
  for (const [a, b] of [[[0, 4, 7, 8], [0, 4, 8, 8]], [[0, 5, 15, 17], [0, 5, 16, 17]]]) {
    const sun = lowSun(...a),
      p = map(sun, ...a),
      q = map(sun, ...b);
    for (let j = 0; j < side; j++) {
      assert.deepEqual(texel(p, side - 1, j), texel(q, 0, j), `${a} and ${b}, sample ${j}`);
      light += texel(p, side - 1, j)[3];
    }
  }
  for (const [f, z, x, y] of [[0, 3, 7, 3], [4, 3, 2, 7], [5, 3, 0, 0]]) {
    const sun = lowSun(f, z, x, y),
      own = map(sun, f, z, x, y),
      n = 2 ** z,
      uv = [0, 0],
      p = new Vector3();
    let seen = 0;
    for (const other of around(f, z, x, y).filter((o) => o[0] !== f)) {
      const theirs = map(sun, ...other);
      for (let k = 0; k < side; k++)
        for (const [i, j] of [[0, k], [side - 1, k], [k, 0], [k, side - 1]]) {
          cube(p, f, (2 * (x + (i * every) / N)) / n - 1, (2 * (y + (j * every) / N)) / n - 1);
          if (!onFace(other[0], p, uv)) continue;
          const s = ((((uv[0] + 1) / 2) * n - other[2]) * N) / every,
            t = ((((uv[1] + 1) / 2) * n - other[3]) * N) / every,
            inside = (c) => c > -1e-6 && c < side - 1 + 1e-6;
          if (!inside(s) || !inside(t)) continue;
          assert.deepEqual(texel(own, i, j), texel(theirs, Math.round(s), Math.round(t)), `face ${f} to ${other}`);
          light += texel(own, i, j)[3];
          seen++;
        }
    }
    assert.ok(seen > side, 'no shared edge found');
  }
  assert.ok(light > 0, 'no light on any edge, so the test proves nothing');
});

test('a shadowed crater wall that faces a sunlit wall receives more light than the middle of a wide shadow', {skip: !pack}, () => {
  // Tycho with the sun 14 degrees up, as in the picture check.
  const get = (key) => tile(...key.split('_').map(Number)),
    join = createJoin(get),
    centre = direction(-43.3, -11.4),
    sun = moonSky(whenSunAt(centre, 14, true, Date.UTC(2020, 5, 21))).sun,
    [f, u, v] = locate(centre),
    z = 5,
    at = [f, z, Math.floor(((u + 1) / 2) * 2 ** z), Math.floor(((v + 1) / 2) * 2 ** z)];
  const map = bounce(groundReader(get, join, z, MOON.radius, MOON.lowest), join.tile(...at), ...at, sun, MOON.radius, cube, MOON.highest);
  let most = 0,
    total = 0;
  for (let i = 3; i < map.length; i += 4) {
    most = Math.max(most, (map[i] / 255) ** 2);
    total += (map[i] / 255) ** 2;
  }
  const mean = total / BOUNCE.side ** 2;
  assert.ok(most > 0.01 && most < 0.2, `the brightest place receives ${most} of sunlight on white ground`);
  assert.ok(most > 4 * mean, `walls ${most} against ${mean} on average`);
});
