import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {harbourLightning, stroke, strikePoint, strikes} from '../../bench/demo-flyby/harbour-lightning.js';
import {createShower} from '../../bench/demo-flyby/shower.js';
import {sites} from '../../bench/demo-flyby/buildings.js';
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
import {contactHeight, rainContacts} from '../../bench/demo-flyby/rain-contact.js';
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
