import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {harbourLightning, stroke, strikePoint, strikes} from '../../bench/demo-flyby/harbour-lightning.js';
import {createShower} from '../../bench/demo-flyby/shower.js';
import {sites} from '../../bench/demo-flyby/buildings.js';
import {windFront} from '../../bench/demo-flyby/gust.js';
import {bindWaves} from '../../bench/demo-flyby/waves.js';
import {createRotor} from '../../bench/demo-flyby/rotor.js';
import {contactHeight, rainContacts} from '../../bench/demo-flyby/rain-contact.js';
import {moisture} from '../../bench/demo-flyby/wetness.js';
const scenery = {ground: () => 7, buildings: {surface: () => ({y: 12})}};
const anchor = sites[0];
test('All harbour strikes terminate at a surface within the cell', () => {
  const field = createShower(anchor);
  for (const event of strikes) {
    const point = strikePoint(event, anchor, scenery);
    assert.equal(point.y, 12);
    field.place(event.at);
    assert.ok(field.sample(point, {}).rain > 0);
  }
  assert.equal(stroke(-0.1), 0);
  assert.equal(stroke(0.6), 0);
});
test('A paused strike is stable, thunder waits for sound travel and toggling cancels it', () => {
  const scene = new T.Scene(),
    u = {value: new T.Vector4()},
    hits = [];
  const storm = harbourLightning(scene, anchor, scenery, u);
  const camera = strikePoint(strikes[2], anchor, scenery);
  camera.x += 343;
  const update = (t, dt = 0.05, on = true) => storm.update(t, on, dt, camera, {thunder: (p) => hits.push(p)});
  update(31.95);
  update(32);
  assert.ok(u.value.w > 0.9);
  assert.equal(scene.children.length, 1);
  for (let i = 0; i < 30; i++) update(32, 0);
  assert.equal(hits.length, 0);
  for (let i = 1; i <= 19; i++) update(32 + i * 0.05);
  assert.equal(hits.length, 0);
  for (let i = 20; i <= 24; i++) update(32 + i * 0.05);
  assert.equal(hits.length, 1);
  update(31.95);
  update(32);
  update(32.01, 0.01, false);
  assert.equal(u.value.w, 0);
  assert.ok(scene.children.every((m) => !m.visible));
  update(33.5, 1.5);
  update(35, 1.5);
  assert.equal(hits.length, 1);
  storm.dispose();
  assert.equal(scene.children.length, 0);
});
test('Contact splashes land on raised pads and leave offshore rings to the ocean shader', () => {
  const surface = {ground: () => -2, buildings: {surface: () => null}};
  assert.equal(contactHeight(surface, 0, 0), null);
  surface.ground = () => 3;
  assert.equal(contactHeight(surface, 0, 0), 3.022);
  surface.buildings.surface = () => ({y: 16, building: {site: {}}});
  assert.equal(contactHeight(surface, 0, 0), 16.031);
  const scene = new T.Scene();
  const drops = rainContacts(scene, surface);
  const p = new T.Vector3(5, 20, 10);
  drops.update(p, 32, 1, 1, 0, 0);
  const mesh = scene.children[0],
    attr = mesh.geometry.attributes.source;
  assert.equal(mesh.geometry.instanceCount, 400);
  const v = attr.version;
  drops.update(p, 33, 1, 1, 0, 0);
  assert.equal(v, attr.version);
  drops.update(p, 34, 0, 1, 0, 4);
  assert.equal(mesh.visible, false);
  drops.dispose();
  assert.equal(scene.children.length, 0);
});
test('Wet surfaces retain a location-specific history across cuts, seeks and the loop', () => {
  const field = createShower(anchor);
  function wet(time, x = anchor.x, z = anchor.z) {
    field.place(time);
    return moisture(field.cell, time, x, z);
  }
  assert.equal(wet(8), 0);
  assert.equal(wet(32), 1);
  assert.equal(wet(32, anchor.x + 1000, anchor.z - 1000), 0);
  assert.ok(wet(50) > 0.7 && wet(50) < 0.74);
  assert.equal(field.sample({...anchor, y: 0}, {}).rain, 0);
  assert.equal(wet(50, anchor.x + 430, anchor.z + 190), 1);
  assert.ok(Math.abs(wet(0) - wet(64)) < 1e-8);
  assert.equal(wet(32), 1);
});
test('The gust front precedes heavy rain and changes auto wave contact without moving fixed seas', () => {
  const field = createShower(anchor),
    p = new T.Vector3(anchor.x, 0, anchor.z);
  field.place(18);
  const peak = windFront(field.cell, p.x, p.z, field.time, 1);
  assert.ok(peak > 0.69 && field.sample(p, {}).rain < 0.05);
  assert.equal(windFront(field.cell, p.x, p.z, 18, 0), 0);
  assert.equal(windFront(field.cell, p.x + 3000, p.z, 18, 1), 0);
  const uniforms = {
    heading: {value: 0},
    clock: {value: 2},
    choppiness: {value: 0},
    shower: {value: field.cell},
    showerTime: {value: 18},
    stormFX: {value: new T.Vector4(1, 1, 1, 1)},
  };
  const ocean = bindWaves({uniforms, vertexShader: ''});
  const heights = {wind: 1, swell: 0, longSea: 0, longSwell: 0};
  ocean.sync(heights);
  const live = ocean.height(p);
  uniforms.windAuto.value = false;
  const fixed = ocean.height(p);
  assert.ok(Math.abs(live - fixed) > 0.0001);
  assert.ok(Math.abs(live - fixed * (1 + 0.42 * peak)) < 1e-8);
  uniforms.windAuto.value = true;
  uniforms.stormFX.value.w = 0;
  assert.equal(ocean.height(p), fixed);
  ocean.sync({...heights, swell: 1, wind: 0});
  const swell = ocean.height(p);
  uniforms.stormFX.value.w = 1;
  assert.equal(ocean.height(p), swell);
  field.place(32);
  assert.ok(windFront(field.cell, p.x, p.z, field.time, 1) < peak);
});
test('Parked rotor winds down, blocks lift until ready and resets on a route change', () => {
  const rotor = createRotor(),
    controls = {power: 0.5};
  rotor.toggle();
  for (let i = 0; i < 360; i++) rotor.step(1 / 120, controls);
  assert.equal(rotor.speed, 0);
  for (let i = 0; i < 190; i++) {
    controls.power = 0.7;
    rotor.step(1 / 120, controls);
    assert.equal(controls.power, 0.5);
  }
  assert.equal(rotor.powered, true);
  controls.power = 0.7;
  rotor.step(0.1, controls);
  assert.equal(rotor.speed, 1);
  assert.equal(controls.power, 0.7);
  rotor.toggle();
  rotor.step(1, {power: 0.5});
  rotor.reset();
  assert.equal(rotor.powered, true);
  assert.equal(rotor.speed, 1);
});
