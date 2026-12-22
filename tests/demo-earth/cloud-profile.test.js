import test from 'node:test';
import assert from 'node:assert/strict';
import {bands, descentPhase} from '../../bench/demo-earth/weather/profile.js';
import {BOTTOM, STORM_DEPTH} from '../../bench/demo-earth/storm/field.js';
import {nav} from '../../bench/demo-earth/navigation.js';
import {track, pilot, LENGTH} from '../../bench/demo-earth/flight/track.js';
import {positionView, vistas} from '../../bench/demo-earth/flight/atlantic.js';

test('Low shells match the Flyby probe and leave clear air above the upper deck at 13 km', () => {
  const {stormBand, lowBand, midBand, iceBand} = bands;
  for (const [bottom, top] of Object.values(bands)) assert.ok(bottom > 0 && top > bottom);
  assert.equal(stormBand[0] * 1000, BOTTOM);
  assert.equal(stormBand[1] * 1000, BOTTOM + STORM_DEPTH);
  assert.ok(Math.max(stormBand[1], lowBand[1]) < midBand[0]);
  assert.ok(midBand[1] < iceBand[0] && iceBand[1] < 13);
  assert.equal(descentPhase(13, 1, 0), 'ABOVE CLOUDS');
  assert.equal(descentPhase(9, 0, 0), 'ICE ALTITUDE');
  assert.equal(descentPhase(2.25, 0.9, 0), 'IN CLOUD');
  assert.equal(descentPhase(0.1, 0, 0.74), 'RAIN 74%');
});

test('Dive from 13 km visits the tops before the core and finishes below the storm', () => {
  const s = nav();
  track(s, 16.83);
  s.km = 13;
  const guide = pilot(s);
  guide.begin(1);
  const phases = new Set();
  for (let i = 0; i < LENGTH * 20 && guide.active; i++) {
    const prev = s.km;
    guide.advance(0.05);
    assert.ok(s.km <= prev);
    phases.add(descentPhase(s.km, 0, 0));
  }
  assert.deepEqual(
    [...phases],
    ['ABOVE CLOUDS', 'ICE ALTITUDE', 'APPROACH', 'CLOUD TOPS', 'CLOUD GAPS', 'BELOW CLOUD'],
  );
  assert.ok(s.km < 0.002);
});
test('Azores comparison looks straight down over the same site as the stratosphere view', () => {
  const s = nav();
  positionView(s, vistas.strato);
  const n = s.up.clone();
  positionView(s, vistas.wideClouds);
  assert.ok(n.distanceTo(s.up) < 1e-10);
  assert.equal(s.km, 88);
  assert.equal(s.tilt, 0);
});
