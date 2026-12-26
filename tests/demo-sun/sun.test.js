import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Vector3} from 'three';
import {createFlight} from '../../bench/demo-moon/flight.js';
import {latLon} from '../../bench/demo-moon/body.js';
import {PLACES, SUN} from '../../bench/demo-sun/body.js';
import {GRAVITY, KM_S} from '../../bench/demo-sun/body.js';
import {createEruption, ENDS, RISE} from '../../bench/demo-sun/eruption.js';
import {createArchLife, KINDS, SWAY, WAYS} from '../../bench/demo-sun/arch-life.js';
import {createArches, farFoot, createQuietArches} from '../../bench/demo-sun/arches.js';
import {createCharges, fieldAt, MOST_CHARGES, traceArch} from '../../bench/demo-sun/regions.js';

const charges = createCharges(), out = new Vector3();
test('the magnets lie as deep as the study says, in the two belts of the Sun', () => {
  assert.ok(charges.length <= MOST_CHARGES && charges.length % 3 === 0);
  for (const {at, depth, strength} of charges) {
    assert.ok(Math.abs(at.length() + depth - 1) < 1e-12 && depth > .01 && depth <= .05, `${depth}`);
    assert.ok(Math.abs(strength) > .3 && Math.abs(strength) <= 1);
    const lat = Math.abs(latLon(at.clone().normalize())[0]);
    assert.ok(lat > 4 && lat < 34, `${lat}`);
  }
});
test('every region is a pair: the leading spot nearer to the equator, the trailing ones of the other sign, turned round in the south', () => {
  for (let i = 0; i < charges.length; i += 3) {
    const [lead, ...rest] = charges.slice(i, i + 3), [lat, lon] = latLon(lead.at.clone().normalize());
    assert.ok(lead.leading && rest.every(charge => !charge.leading));
    assert.equal(Math.sign(lead.strength), Math.sign(lat), 'north and south lead with opposite signs');
    for (const charge of rest) assert.equal(Math.sign(charge.strength), -Math.sign(lead.strength));
    const behind = rest[0].at.clone().add(rest[1].at).normalize(), [backLat, backLon] = latLon(behind);
    assert.ok(Math.abs(lat) < Math.abs(backLat) && (lon - backLon + 540) % 360 - 180 > 0, 'ahead, and lower');
  }
});
test('right over a magnet the field is as strong as it was given, and points straight out or in', () => {
  const {at, depth, strength} = charges[0], up = at.clone().normalize();
  fieldAt([charges[0]], up, out);
  assert.ok(Math.abs(out.dot(up) - strength) < 1e-9 && Math.abs(out.length() - Math.abs(strength)) < 1e-9);
  fieldAt([charges[0]], up.clone().multiplyScalar(1 + depth), out);
  assert.ok(Math.abs(out.length() - Math.abs(strength) / 4) < 1e-9, 'a quarter, twice as far');
  assert.throws(() => createCharges(Array.from({length: MOST_CHARGES / 3 + 1}, () => ({lat: 10, lon: 0, wide: .1, depth: .03, strength: 1}))), RangeError);
});
test("the Moon's flight goes round the Sun, between its own lowest and highest", () => {
  const flight = createFlight(() => 0, undefined, SUN);
  flight.put(PLACES[0]);
  assert.equal(flight.clearance, PLACES[0].km);
  for (let i = 0; i < 200; i++) flight.zoom(-.3);
  assert.equal(flight.clearance, SUN.lowest);
  for (let i = 0; i < 200; i++) flight.zoom(.3);
  assert.equal(flight.clearance, SUN.highest);
  for (const place of PLACES) {
    assert.ok(place.km >= SUN.lowest && place.km <= SUN.highest, place.name);
    flight.travel(place);
    for (let t = 0; flight.travelling && t < 30; t += 1 / 30) flight.advance(1 / 30, {x: 0, y: 0, lift: 0});
    assert.ok(!flight.travelling && flight.up.angleTo(place.up) < 1e-6 && flight.clearance === place.km, place.name);
  }
});
test('arches stand on the ground with both feet, come down where the field turns over, and lines that never return are left out', () => {
  const arches = createArches(charges);
  assert.ok(arches.length > 60, `${arches.length} arches`);
  for (const {path, high} of arches) {
    const [a, b] = [path[0], path.at(-1)], field = new Vector3();
    assert.ok(Math.abs(a.length() - 1) < 1e-9 && Math.abs(b.length() - 1) < 1e-9, 'feet on the ground');
    assert.ok(path.slice(1, -1).every(p => p.length() > .999) && high < .33, 'and nothing under it');
    assert.ok(fieldAt(charges, a, field).dot(a) * fieldAt(charges, b, out).dot(b) < 0, 'out at one foot, in at the other');
    // Along the way it follows the field.
    const i = path.length >> 1, along = path[i + 1].clone().sub(path[i - 1]).normalize();
    assert.ok(Math.abs(fieldAt(charges, path[i], field).normalize().dot(along)) > .99, 'along the field');
  }
  assert.equal(traceArch([charges[0]], charges[0].at, 8), null, 'one magnet alone has only open lines');
  // The other foot of a plume, as it is thrown this time: where the line ends when nothing is changed, and on the ground and as far as asked when it is.
  const [arch] = arches, end = arch.path.at(-1), far = arch.path[0].angleTo(end), turned = farFoot(arch, {turn: .7, span: 1.3}, new Vector3());
  assert.ok(farFoot(arch, {turn: 0, span: 1}, out).distanceTo(end) < 1e-6, 'the foot it was traced to');
  assert.ok(Math.abs(turned.length() - 1) < 1e-9 && turned.angleTo(end) > .3 * far && Math.abs(Math.atan(1.3 * Math.tan(far)) - arch.path[0].angleTo(turned)) < 1e-6, 'turned and farther');
});

test('an eruption creeps up, is flung up at real speeds, stops where it should, and always comes to its end', () => {
  for (const end of ENDS) for (const chance of [0, .5, .999]) for (const dt of [1 / 60, .5]) {
    const it = createEruption(end, () => chance), events = [], highest = RISE.highest[0] + (RISE.highest[1] - RISE.highest[0]) * chance;
    let top = 0, fastest = 0, last = it.high, wave = 0, heat = 0;
    for (let i = 0; !it.over && it.minutes < 200; i++) {
      const event = it.step(dt);
      if (event) events.push(event);
      assert.ok(Number.isFinite(it.high + it.wave + it.writhe + it.drained + it.bubble.high) && it.high >= 0);
      if (event !== 'landed') assert.ok(Math.abs(it.high - last) <= 345 * KM_S * dt, `${end}: no jumps`);
      assert.ok(Math.abs(it.wave - wave) < .24 * dt && Math.abs(it.heat - heat) < .7 * dt, 'wave and heat build up');
      ({wave, heat} = it);
      last = it.high; top = Math.max(top, it.high); fastest = Math.max(fastest, it.speed);
    }
    assert.ok(it.over && it.minutes > 20 && it.minutes < 90, `${end} ends after ${it.minutes} minutes`);
    assert.ok(top > highest * .8 && top < highest * 1.1 + 345 * KM_S * dt, `${end} reaches ${top} of ${highest}`);
    assert.ok(fastest > 100 * KM_S && fastest <= 340 * KM_S + 1e-9, 'as fast as measured');
    assert.deepEqual(events, {falls: ['flung', 'landed'], fades: ['flung'], bursts: ['flung', 'popped']}[end]);
  }
  assert.ok(Math.abs(GRAVITY / (KM_S * 60) - .274) < 1e-9, '274 m/s2');
  assert.throws(() => createEruption('melts'), RangeError);
});

test('every plume comes up, never keeps its shape, fades or falls back, and something else comes up there', () => {
  let seed = 7;
  const random = () => (seed = seed * 16807 % 2147483647) / 2147483647, dt = 1 / 30, ways = new Set(), kinds = new Set();
  for (const high of [.006, .05, .3]) {
    const life = createArchLife(high, random), shape = () => [life.reach, life.bend, life.swell, life.bulge];
    let last = shape(), {stage, kind, there, torn} = life, born = 0, bend = 0;
    for (let i = 0; i < 700 / dt; i++) {
      if (life.step(dt) === 'born') { born++; bend = 0; }
      const now = shape();
      assert.ok(now.every(Number.isFinite) && life.reach >= 0 && life.swell >= 0);
      if (life.there > 0 && there > 0 && kind === life.kind) {
        now.forEach((value, k) => assert.ok(Math.abs(value - last[k]) < .025, `${kind}: no jump of ${k} from ${stage} to ${life.stage}`));
        assert.ok(Math.abs(life.torn - torn) < .02);
        assert.notDeepEqual(now, last, `${life.kind} moves while it ${life.stage}`);
      }
      // An arch is spat out: there within a few pictures. All else comes and goes softly.
      assert.ok(Math.abs(life.there - there) < (life.kind === 'arch' && life.stage === 'rises' ? .3 : .05), `${life.kind} ${life.stage}: comes and goes softly`);
      if (life.stage === 'goes') { ways.add(life.way); kinds.add(life.kind); }
      if (life.stage === 'stands') bend = Math.max(bend, life.bend);
      if (life.stage === 'goes' && stage === 'stands') assert.ok(life.kind === 'column' ? bend < .5 : bend > .99, `a ${life.kind} leans ${bend}`);
      last = now;
      ({stage, kind, there, torn} = life);
    }
    assert.ok(born >= 5, `${born} born`);
    const {wave} = life;
    life.shake(9);
    life.step(dt);
    assert.ok(life.wave - wave < .015, 'a shake builds up');
    for (let i = 0; i < 2 / dt; i++) life.step(dt);
    assert.ok(life.wave > wave || life.stage === 'rises', 'and is felt');
    assert.ok(life.wave < .5, 'however hard it is shaken');
  }
  assert.deepEqual([...ways].sort(), [...WAYS].sort());
  assert.deepEqual([...kinds].sort(), Object.keys(KINDS).sort());
});

test('lone plumes stand all over the Sun with both feet on the ground', () => {
  const quiet = createQuietArches(() => .4);
  for (const {path, high} of quiet) {
    assert.ok(Math.abs(path[0].length() - 1) < 1e-9 && Math.abs(path.at(-1).length() - 1) < 1e-9);
    assert.ok(Math.abs(Math.max(...path.map(p => p.length())) - 1 - high) < high * .01);
  }
  for (const pole of [1, -1]) assert.ok(quiet.some(({path}) => path[0].z * pole > .9), 'near the poles too');
});

test('as measured an arch hardly sways at rest, about a hundredth of its length when shaken, and never more than as built', () => {
  let seed = 11;
  const random = () => (seed = seed * 16807 % 2147483647) / 2147483647, life = createArchLife(.044, random), dt = 1 / 30;   // a middle arch: 30,600 km high, 130,000 km long
  const HIGH_OVER_LONG = .24;
  for (let i = 0; i < 60 / dt; i++) {
    life.step(dt);
    assert.ok(life.calm <= life.wave, `${life.calm} against ${life.wave}`);
    if (life.stage === 'stands') assert.ok(life.calm >= SWAY.rest, `${life.calm} as it stands`);
  }
  let most = 0;
  life.shake(1);
  for (let i = 0; i < 20 / dt; i++) { life.step(dt); most = Math.max(most, life.calm); }
  assert.ok(most * HIGH_OVER_LONG > .005 && most * HIGH_OVER_LONG < .02, `${most * HIGH_OVER_LONG} of its length`);
});

test('the gas of an arch is thrown from one foot to the other: its head only goes forward, slowest at the top, and lands', () => {
  let seed = 5;
  const random = () => (seed = seed * 16807 % 2147483647) / 2147483647, life = createArchLife(.044, random), dt = 1 / 30;
  let arches = 0, last = 0, lands = 0, slowest = [1, 0], was = null;
  const forces = new Set();
  for (let i = 0; i < 600 / dt; i++) {
    const event = life.step(dt), under = life.stage === 'rises' && life.kind === 'arch';
    if (event === 'lands') lands++;
    if (under) {
      if (was !== 'rises') { arches++; last = 0; forces.add(life.force); }
      assert.ok(life.force > 0 && life.force <= 1, `spat with ${life.force}`);
      assert.ok(life.front >= last && life.front <= 1, `${life.front} after ${last}`);
      assert.equal(life.reach, 1, 'its line stands on both feet while its gas is under way');
      if (last > 0 && life.front - last < slowest[0]) slowest = [life.front - last, life.front];
      last = life.front;
    } else if (life.stage !== 'rises') assert.ok(life.front >= 1, 'all its gas is there once it stands');
    was = life.stage;
  }
  assert.ok(arches > 2 && lands >= arches - 1, `${arches} arches, ${lands} landings`);
  assert.equal(forces.size, arches, 'no two are spat alike');
  assert.ok(Math.abs(slowest[1] - .5) < .1, `slowest at ${slowest[1]} of its length`);
});

test('the UFO goes as the page itself flies: faster the higher it is, and no faster than from a radius up', async () => {
  const {PACE, speedAt} = await import('../../bench/demo-sun/craft.js');
  assert.equal(speedAt(SUN.lowest), PACE.share * SUN.lowest * 1000);
  assert.equal(speedAt(2 * SUN.lowest), 2 * speedAt(SUN.lowest));
  assert.equal(speedAt(SUN.highest), speedAt(SUN.radius));
});

test('the heat bends the picture only near the Sun: not at all from high up, wholly low down', async () => {
  const {HEAT, shimmerAt, dipAt} = await import('../../bench/demo-sun/heat.js');
  assert.equal(dipAt(0), 0);
  assert.ok(Math.abs(Math.asin(dipAt(8000)) * 180 / Math.PI - 8.65) < .05, 'the edge is 8.65 degrees below level from 8,000 km');
  assert.equal(shimmerAt(HEAT.from), 0);
  assert.equal(shimmerAt(SUN.highest), 0);
  assert.equal(shimmerAt(SUN.lowest), 1);
  const middle = shimmerAt((HEAT.from + HEAT.full) / 2);
  assert.ok(middle > 0 && middle < 1, `${middle} half way`);
});
