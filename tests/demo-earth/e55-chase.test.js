import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Vector3, Quaternion, PerspectiveCamera, MathUtils} from 'three';
import {createChase, updateChase, lensSettings} from '../../bench/demo-earth/aviation/chase.js';
import {setView} from '../../bench/demo-earth/aviation/aircraft.js';
import {nav, cameraFrame} from '../../bench/demo-earth/navigation.js';
import {createFlightPost} from '../../bench/demo-flyby/post.js';
import {periphery} from '../../bench/demo-earth/aviation/periphery.js';

const close = (x, y, epsilon = 1e-6) => assert(Math.abs(x - y) < epsilon, x + ' differs from ' + y);

test('the chase arm follows actual velocity at the same rate on 30 and 60 Hz displays', () => {
  const velocity = new Vector3(300, 0, 400);
  const approach = (hz) => {
    const lens = createChase();
    for (let i = 0; i < hz; i++) updateChase(lens, 'jet', velocity, 1 / hz, true);
    return lens;
  };
  const a = approach(30),
    b = approach(60);
  close(a.scale, b.scale);
  close(a.fov, b.fov);
  close(a.blur, b.blur);
  assert(a.fov < 43 && a.blur > 0 && a.scale > 1.3);
  const speedBefore = a.amount;
  updateChase(a, 'jet', velocity, 0, true);
  assert.equal(a.amount, speedBefore);
  assert.equal(a.blur, 0);
  for (let i = 0; i < 150; i++) updateChase(a, 'jet', new Vector3(), 1 / 30, true);
  close(a.fov, 52);
  close(a.scale, 1);
  assert.equal(a.blur, 0);
  assert.deepEqual(velocity.toArray(), [300, 0, 400]);
});
test('every practice aircraft responds to speed, and the cockpit and inactive views stay clean', () => {
  for (const kind of ['jet', 'cessna', 'helicopter', 'drone', 'ufo']) {
    const lens = createChase(),
      v = new Vector3(0, 0, 600);
    updateChase(lens, kind, v, 0.1, true, 54);
    assert(lens.blur > 0 && lens.fov < 54 && lens.scale > 1);
    updateChase(lens, kind, v, 0.1, true, 54, {mode: 'chase', strength: 1});
    assert(lens.scale > 1);
    assert.equal(lens.blur, 0);
    updateChase(lens, kind, v, 0.1, false, 54);
    assert.equal(lens.fov, 54);
    assert.equal(lens.scale, 1);
    assert.equal(lens.blur, 0);
  }
});
test('jet framing, terrain and aircraft use the same camera across mode, cockpit and orbit changes', (t) => {
  const oldSettings = {...lensSettings};
  t.after(() => {
    delete globalThis.innerWidth;
    delete globalThis.innerHeight;
    Object.assign(lensSettings, oldSettings);
  });
  const sim = {vel: new Vector3(0, 0, -500), pos: new Vector3(0, 6100, 0), q: new Quaternion()};
  const f = {
    sim,
    jet: true,
    heading: 0,
    look: 0,
    lift: 0,
    pitch: 0,
    bank: 0,
    time: 0,
    offset: new Vector3(),
    rotation: new Quaternion(),
    eye: new Vector3(),
  };
  const s = nav();
  for (const [w, h] of [
    [1280, 800],
    [800, 1280],
    [800, 390],
  ]) {
    globalThis.innerWidth = w;
    globalThis.innerHeight = h;
    const vertical = () => {
      const camera = new PerspectiveCamera(f.fov, w / h, 0.04, 160);
      camera.position.copy(f.offset);
      camera.quaternion.copy(f.rotation);
      camera.updateMatrixWorld();
      return new Vector3().project(camera).y;
    };
    lensSettings.mode = 'classic';
    setView(s, f, 1 / 30);
    const old = vertical(),
      arm = f.offset.length();
    assert.equal(f.fov, 52);
    close(arm, Math.max(32, Math.min(64, (20 * h) / w)));
    lensSettings.mode = 'speed';
    for (let i = 0; i < 200; i++) setView(s, f, 1 / 30);
    close(f.fov, 40);
    close(f.offset.length(), 1.45 * Math.tan(26 * Math.PI / 180) / Math.tan(20 * Math.PI / 180) * arm);
    close(vertical(), old);
    s.magnification =
      Math.tan(MathUtils.degToRad(25)) / Math.min(1, w / h) / Math.tan(MathUtils.degToRad(f.fov / 2));
    close(cameraFrame(s, w / h).half, Math.tan(MathUtils.degToRad(20)));
    f.cabin = true;
    setView(s, f, 0);
    assert.equal(f.fov, 76);
    assert.equal(f.chase.blur, 0);
    f.cabin = false;
    f.orbit = 1;
    setView(s, f, 1 / 30);
    assert.equal(f.fov, 52);
    assert.equal(f.chase.blur, 0);
    f.orbit = 0;
  }
  assert.deepEqual(sim.pos.toArray(), [0, 6100, 0]);
  assert.deepEqual(sim.vel.toArray(), [0, 0, -500]);
});
test('only the Earth composite opts into peripheral sampling and the draw count is unchanged', () => {
  for (const filter of [null, periphery]) {
    const shaders = [];
    const renderer = {
      toneMappingExposure: 1,
      getDrawingBufferSize: (s) => s.set(1280, 800),
      setRenderTarget() {},
      render(mesh) {
        shaders.push(mesh.material.fragmentShader);
      },
    };
    const post = createFlightPost(renderer, filter);
    post.draw({}, new PerspectiveCamera(), new Vector3(0, 0, -1), 0, 0.3, 1, 0);
    assert.equal(shaders.length, 2);
    assert(!shaders[0].includes('uEdgeMotion'));
    assert.equal(shaders[1].includes('sceneFilter(col,p)'), !!filter);
    post.dispose();
  }
});
