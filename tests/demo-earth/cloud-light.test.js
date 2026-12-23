import test from 'node:test';
import assert from 'node:assert/strict';
import {Color, Vector3} from 'three';
import {direction} from '../../bench/demo-earth/navigation.js';
import {transmittance, sunThrough} from '../../bench/demo-earth/atmosphere.js';
import {skyLight} from '../../bench/demo-earth/weather/sky-light.js';
import {cloudLightGLSL, createCloudLight, lightNear} from '../../bench/demo-earth/weather/cloud-light.js';

const up = direction(43.5, 2.5);
function setup(elevation, km = 1.5) {
  const side = new Vector3(-up.y, up.x, 0).normalize(),
    sun = side.multiplyScalar(Math.cos(elevation)).addScaledVector(up, Math.sin(elevation)),
    u = {optics: {value: transmittance()}, sun: {value: sun}, seaCover: {value: 0.2}, skyGloom: {value: 0}},
    light = createCloudLight(u, {explain: () => ({sea: false})}),
    s = {up, km};
  light.update(s, 0.1);
  return {u, light, s};
}

test('a low sun reddens the beam and only then warms the bases', () => {
  const noon = setup(1.2).u,
    dusk = setup(0.06).u;
  const redness = ({x, z}) => x / z;
  assert.ok(redness(dusk.cloudBeam.value) > 1.3 * redness(noon.cloudBeam.value));
  assert.ok(dusk.cloudBeam.value.x < noon.cloudBeam.value.x);
  assert.equal(noon.cloudLook.value.z, 0);
  assert.ok(dusk.cloudLook.value.z > 0.3);
});

test('the switch and the climb to orbit both return to the plain light', () => {
  const {u, light, s} = setup(0.8);
  assert.equal(u.cloudLook.value.w, 1);
  light.tweaks.on = false;
  light.update(s, 0.1);
  assert.equal(u.cloudLook.value.w, 0);
  assert.equal(setup(0.8, 40).u.cloudLook.value.w, 0);
  const ambient = new Color(0.6, 0.3, 0.3);
  light.tintFog({fogAmbient: {value: ambient}});
  assert.deepEqual(ambient.toArray(), [0.6, 0.3, 0.3]);
});

test('the table is read as the shader reads it, and the sky darkens at night', () => {
  const map = transmittance(),
    out = new Vector3();
  sunThrough(out, map, 96, 1);
  assert.ok(out.x > 0.99 && out.z > 0.99);
  sunThrough(out, map, 0, 1);
  const last = 4 * (map.image.width - 1);
  assert.ok(Math.abs(out.y - map.image.data[last + 1] / 255) < 1e-9);
  const day = skyLight(new Vector3(), 0.3, 0.8, 0, 0),
    night = skyLight(new Vector3(), 0.3, -0.3, 0, 0);
  assert.ok(day.z > day.x && night.length() < 0.05 * day.length());
});

test('a change in the Flyby march is reported, never skipped', () => {
  assert.throws(() => lightNear('void main(){}'), /Missing cloud light hook/);
  assert.ok(!/sampler|texture/.test(cloudLightGLSL), 'arithmetic only');
});
