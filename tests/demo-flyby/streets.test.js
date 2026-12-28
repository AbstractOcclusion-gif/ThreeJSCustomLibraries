import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {createStreets} from '../../bench/demo-flyby/street-lights.js';
import {coastalGeometry} from '../../bench/demo-flyby/sea-cliffs.js';
import {createRoadSampler} from '../../bench/demo-flyby/networks.js';
import {decodeCoast} from '../../bench/demo-flyby/coast.js';
import {landscapeViews} from '../../bench/demo-flyby/landscape-panel.js';
import sites from '../../bench/demo-flyby/assets/streets.json' with {type: 'json'};

function read(name) {
  return Uint8Array.from(
    gunzipSync(readFileSync(new URL('../../bench/demo-flyby/assets/' + name + '.gz', import.meta.url))),
  ).buffer;
}
test('inferred lamps sit outside paved carriageways, clear of rail and water', () => {
  const sample = createRoadSampler(read('networks')),
    world = decodeCoast(read('collioure'));
  const road = {};
  assert.ok(sites.lamps.length > 3000);
  for (const [x, z, a, h] of sites.lamps) {
    assert.ok(sample(x, z, road) && !road.rail && road.distance >= road.half + 0.27);
    assert.ok(world.heightAt(x, z) > 0 && Number.isFinite(a) && h >= 4);
  }
});
test('coastal anchors separate rising land and water, grouped hulls stay inside the geometry budget', () => {
  const world = decodeCoast(read('collioure'));
  assert.ok(sites.cliffs.length >= 180);
  for (const [x, z, a, rise, upper] of sites.cliffs) {
    const h = (d) => world.heightAt(x + d * Math.cos(a), z + d * Math.sin(a));
    assert.ok(h(-8) < 0 && h(18) > 5 && rise > 3 && upper > 7);
  }
  const chunks = coastalGeometry();
  let triangles = 0;
  for (const {g, kind} of chunks) {
    assert.ok(['seaCliffs', 'shoreRocks'].includes(kind));
    assert.ok(Number.isFinite(g.boundingSphere.radius));
    assert.equal(g.attributes.normal.count, g.attributes.position.count);
    triangles += g.attributes.position.count / 3;
    g.dispose();
  }
  assert.ok(chunks.length <= 36 && triangles < 115000);
});
test('aerial imagery contributes albedo but no terrain emission under street lights', () => {
  const source = readFileSync(new URL('../../bench/demo-flyby/terrain-view.js', import.meta.url), 'utf8');
  const ground = source.split('const terrainShader =')[1].split('#include <tonemapping_fragment>')[0];
  assert.match(ground, /illuminate\(site,.*?,\s*albedo,\s*vec3\(0\.\)\)/);
  assert.match(source, /if\(lampPools && uRigCount>0 .*?\)col\+=base\*lampIrradiance\(p,n\)/);
});
test('street, approach and day views bound spotlights and local air separately', () => {
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera(),
    shared = {};
  const streets = createStreets(scene, {shared, illumination: '', heightAt: () => 0}, {version: 0});
  const [x, z, y, tx, tz, ty] = landscapeViews.lanterns;
  camera.position.set(x, y, z);
  camera.lookAt(tx, ty, tz);
  const update = (level = 3, sun = -1) => streets.update(camera, sun, level, 600);
  const count = () => shared.uRigCount.value;
  const volumes = () => shared.uRigAir.value.slice(0, count()).filter((v) => v > 0).length;
  update();
  assert.ok(count() > 0 && count() <= 12 && streets.hasAir && volumes() <= 4);
  const head = shared.uRigPosition.value[0].clone();
  update(0);
  assert.ok(count() <= 6 && volumes() <= 2);
  assert.ok(head.equals(shared.uRigPosition.value[0]));
  streets.options.lampAir.value = false;
  update();
  assert.ok(count() > 0 && !streets.hasAir && volumes() === 0);
  streets.options.lampPools.value = false;
  update();
  assert.equal(count(), 0);
  streets.options.lampAir.value = true;
  update();
  assert.ok(streets.hasAir);
  streets.options.lampPools.value = true;
  update(3, 0.8);
  assert.ok(!streets.hasAir && count() === 0 && !scene.children.find((m) => m.isPoints).visible);
  camera.position.y = 200;
  update();
  assert.ok(count() === 0 && !streets.hasAir && scene.children.find((m) => m.isPoints).visible);
  streets.dispose();
  assert.equal(scene.children.length, 0);
});

test('default Universe dome separates points, guide and Milky Way controls and clears in daylight', async (t) => {
  const {createSkyUniforms, createSkyDome} = await import('../../src/core/sky.js');
  const {starField} = await import('../../bench/demo-flyby/star-field.js');
  const html = readFileSync(new URL('../../bench/demo-flyby/index.html', import.meta.url), 'utf8');
  assert.match(html, /id="universeSky" checked/);
  const uniforms = createSkyUniforms(new T.Vector3(0, 1, 0));
  const dome = createSkyDome(uniforms, {radius: 100, defines: {SKY_CELESTIAL: 1}});
  const scene = new T.Scene(),
    group = new T.Group();
  group.add(dome);
  t.mock.method(globalThis, 'fetch', async (url) => new Response(readFileSync(url)));
  globalThis.innerHeight = 720;
  t.after(() => {
    delete globalThis.innerHeight;
    dome.material.dispose();
    dome.geometry.dispose();
  });
  const field = await starField(scene, {group, uniforms});
  const look = {starSize: 0.8, starGain: 1.6, lineGain: 0.25, galaxyGain: 0.55};
  const update = (y) => field.update(true, 'Ori', true, true, look, {sunDir: {y}}, null);
  update(-1);
  const [stars, guide] = scene.children;
  assert.equal(stars.material.uniforms.brightness.value, 1.6);
  assert.equal(stars.material.uniforms.scale.value, 0.8);
  assert.equal(guide.material.uniforms.guideLight.value, 0.25);
  assert.equal(uniforms.milkyLight.value, 0.55);
  assert.ok(stars.visible && guide.visible);
  look.lineGain = 0;
  update(-1);
  assert.ok(stars.visible && !guide.visible);
  update(0.35);
  assert.ok(!stars.visible && uniforms.milkyLight.value === 0);
  field.dispose();
  assert.equal(scene.children.length, 0);
});
