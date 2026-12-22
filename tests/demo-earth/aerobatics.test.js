import test from 'node:test';
import assert from 'node:assert/strict';
import {Vector3} from 'three';
import {Journey} from '../../bench/demo-earth/france/flight.js';
import {itinerary} from '../../bench/demo-earth/france/routes.js';
import {heights, SIDE} from '../../bench/demo-earth/france/grid.js';
import {wrapAngle} from '../../bench/demo-earth/aviation/handling.js';

const page = {dem: heights(new Float32Array(SIDE * SIDE).fill(200).buffer), origins: {dem: 'test'}};
const stream = {pages: {get: () => page}, update() {}, sample: () => ({p: page, h: 200, z: 12})};
const neutral = {x: 0, y: 0, throttle: 0};
for (const jet of [false, true]) {
  const name = jet ? 'Tomcat' : 'Cessna';
  test(
    name + ' rolls both ways, pulls through a barrel and recovers without crossing the terrain guard',
    () => {
      for (const sign of [-1, 1]) {
        const climbs = [];
        for (const y of [0, 0.7]) {
          const f = new Journey({...itinerary(), agl: 1500, jet}, stream);
          f.advance(0.08, neutral);
          const initial = f.sim.pos.y;
          let rotation = 0,
            inverted = false,
            peak = 0;
          for (let i = 0; i < 270 && sign * rotation < 6.12; i++) {
            const last = f.bank;
            f.advance(1 / 30, {x: sign * (y ? 0.707 : 1), y, throttle: 0});
            const delta = wrapAngle(f.bank - last);
            rotation += delta;
            assert.ok(Math.abs(delta) < 0.2 && Number.isFinite(f.sim.pos.y));
            if (new Vector3(0, 1, 0).applyQuaternion(f.sim.q).y < -0.8) inverted = true;
            peak = Math.max(peak, f.sim.pos.y - initial);
          }
          assert.ok(inverted && sign * rotation >= 6.12);
          climbs.push(peak);
          for (let i = 0; i < 100; i++) f.advance(1 / 30, neutral);
          assert.ok(Math.abs(f.bank) < 0.05 && f.forced === 0);
          f.rejoin();
          assert.ok(f.auto);
        }
        assert.ok(climbs[1] > climbs[0] + 5);
      }
    },
  );
  test(name + ' cloud entry applies updraft and wing shear to flight, then clears', () => {
    const f = new Journey({...itinerary(), agl: 1200, jet}, stream);
    const dry = new Journey({...itinerary(), agl: 1200, jet}, stream);
    for (let i = 0; i < 25; i++) {
      f.air.setMass(0.75, 0.3, 0.85);
      f.advance(0.04, neutral);
      dry.advance(0.04, neutral);
    }
    assert.equal(f.air.entry, 1);
    assert.ok(Math.abs(f.bank - dry.bank) > 0.01);
    assert.ok(Math.abs(f.sim.pos.y - dry.sim.pos.y) > 0.05);
    for (let i = 0; i < 120; i++) f.advance(0.04, neutral);
    assert.ok(f.air.mass < 0.001 && f.air.vel.length() < 0.001);
    f.air.clear();
    assert.equal(f.air.shear, 0);
  });
}
