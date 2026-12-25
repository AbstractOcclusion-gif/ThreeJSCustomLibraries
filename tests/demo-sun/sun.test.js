import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Vector3} from 'three';
import {createFlight} from '../../bench/demo-moon/flight.js';
import {latLon} from '../../bench/demo-moon/body.js';
import {PLACES, SUN} from '../../bench/demo-sun/body.js';
import {createCharges, fieldAt, MOST_CHARGES} from '../../bench/demo-sun/regions.js';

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
  assert.throws(() => createCharges(Array.from({length: 9}, () => ({lat: 10, lon: 0, wide: .1, depth: .03, strength: 1}))), RangeError);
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
