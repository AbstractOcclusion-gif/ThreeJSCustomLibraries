import {test} from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {existsSync, readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {PerspectiveCamera, Vector3} from 'three';
import {cube} from '../../bench/demo-earth/terrain/projection.js';
import {direction, latLon, litFraction, MOON, moonSky, PLACES, sunHeight, whenSunAt} from '../../bench/demo-moon/body.js';
import {createFlight, LOWEST} from '../../bench/demo-moon/flight.js';
import {relative} from '../../bench/demo-moon/reflectance.js';
import {BORDER, decodeGroup, N, SIZE, slopes} from '../../bench/demo-moon/relief-math.js';
import {AXES, CELLS, LAST_LEVEL, locate, MAX_DRAWN, MORPH, selector} from '../../bench/demo-moon/tiles.js';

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
  for (const km of [3000, 200, 12, 0.6, 0.02])
    for (const [lat, lon] of [[7.6, -20], [44, 45], [-88, 10], [-35, 135.2]]) {
      const up = direction(lat, lon),
        eye = up.clone().multiplyScalar(MOON.radius + km);
      camera.up.set(0.3, 0.5, 0.81);
      camera.lookAt(up.clone().negate());
      camera.updateMatrixWorld();
      const drawn = select(camera, eye, 858),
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
