import test from 'node:test';
import assert from 'node:assert/strict';
import {PerspectiveCamera, Vector2, Vector4} from 'three';
import {createCapture} from '@abstractocclusion/three-kit/capture';
import {startFrameLoop} from '../../bench/kit/page-lifecycle.js';

function fixture() {
  const calls = [];
  const ctx = {drawImage() { calls.push('copy'); }};
  const canvas = {
    width: 1200, height: 750,
    ownerDocument: {createElement: () => ({getContext: () => ctx, toBlob: canvas.toBlob})},
    toBlob(done, type, quality) {
      calls.push([this.width, this.height, type, quality]);
      queueMicrotask(() => done(new Blob(['frame'], {type})));
    },
  };
  const gl = {
    MAX_RENDERBUFFER_SIZE: 1, MAX_VIEWPORT_DIMS: 2,
    getParameter: key => key === 1 ? 8192 : [4096, 4096],
    get drawingBufferWidth() { return canvas.width; },
    get drawingBufferHeight() { return canvas.height; },
    isContextLost: () => false,
  };
  const viewport = new Vector4(2, 4, 800, 400), scissor = new Vector4(5, 6, 7, 8);
  const size = new Vector2(960, 600);
  let ratio = 1.25, clipped = true;
  const renderer = {
    domElement: canvas, getContext: () => gl, getRenderTarget: () => null,
    getSize: v => v.copy(size), getPixelRatio: () => ratio,
    getViewport: v => v.copy(viewport), getScissor: v => v.copy(scissor),
    setViewport: (x, ...rest) => x.isVector4 ? viewport.copy(x) : viewport.set(x, ...rest),
    setScissor: v => scissor.copy(v),
    getScissorTest: () => clipped, setScissorTest: value => { clipped = value; },
    setDrawingBufferSize(w, h, dpr) {
      size.set(w, h);
      ratio = dpr;
      canvas.width = w * dpr;
      canvas.height = h * dpr;
    },
  };
  const camera = new PerspectiveCamera(55, 1.6, .1, 150);
  const projection = camera.projectionMatrix.clone();
  function restored() {
    assert.deepEqual([canvas.width, canvas.height, ratio, clipped, camera.aspect], [1200, 750, 1.25, true, 1.6]);
    assert.deepEqual(viewport.toArray(), [2, 4, 800, 400]);
    assert.deepEqual(scissor.toArray(), [5, 6, 7, 8]);
    assert.ok(camera.projectionMatrix.equals(projection));
  }
  renderer.render = () => calls.push([camera.aspect, ratio, clipped]);
  return {renderer, camera, calls, restored};
}

test('4K redraw is synchronous and restores the live view before JPEG encoding completes', async () => {
  const f = fixture();
  const capture = createCapture(f);
  const pending = capture.still({width: 3840, height: 2160, format: 'JPEG', quality: .85});
  f.restored();
  assert.deepEqual(f.calls, [[16 / 9, 1, false], [3840, 2160, 'image/jpeg', .85]]);
  await assert.rejects(capture.still(), /progress/);
  assert.equal((await pending).type, 'image/jpeg');
  assert.equal((await capture.still()).type, 'image/png');
  capture.dispose();
  await assert.rejects(capture.still(), /disposed/);
});

test('UI is opt-in and painted after the scene in output pixels', async () => {
  const f = fixture();
  const capture = createCapture({...f, drawUI: (_, w, h) => f.calls.push(['ui', w, h])});
  await capture.still({ui: true, width: 1080, height: 1920, format: 'WebP'});
  assert.deepEqual(f.calls, [[9 / 16, 1, false], 'copy', ['ui', 1080, 1920], [1080, 1920, 'image/webp', .94]]);
  f.restored();
});

test('render and encoding failures unlock the tool and leave live settings intact', async () => {
  const f = fixture();
  let fail = true;
  const capture = createCapture({...f, draw() { if (fail) throw Error('draw failed'); }});
  await assert.rejects(capture.still({width: 2048}), /draw failed/);
  f.restored();
  fail = false;
  f.renderer.domElement.toBlob = done => done(null);
  await assert.rejects(capture.still({width: 2048}), /encode/);
  f.restored();
});

test('invalid input, GPU limits, unsupported features and render targets fail before any draw', async () => {
  const f = fixture(), capture = createCapture(f);
  for (const width of [0, -1, 1.5, 4097, NaN]) await assert.rejects(capture.still({width}), RangeError);
  await assert.rejects(capture.still({format: 'GIF'}), RangeError);
  await assert.rejects(capture.still({ui: true}), /UI/);
  assert.throws(() => capture.record(), /unavailable/);
  f.renderer.getRenderTarget = () => ({});
  await assert.rejects(capture.still(), /framebuffer/);
  assert.equal(f.calls.length, 0);
  f.restored();
});

test('clips read rendered frames only while active and close media tracks on dispose', async t => {
  const prior = globalThis.MediaRecorder;
  t.after(() => {
    if (prior === undefined) delete globalThis.MediaRecorder;
    else globalThis.MediaRecorder = prior;
  });
  const calls = [];
  globalThis.MediaRecorder = class {
    static isTypeSupported(type) { return type === 'video/webm;codecs=vp8'; }
    start() { this.state = 'recording'; }
    stop() {
      this.state = 'inactive';
      this.ondataavailable({data: new Blob(['frame'])});
      queueMicrotask(() => this.onstop());
    }
  };
  const f = fixture();
  f.renderer.domElement.captureStream = fps => {
    calls.push(fps);
    return {getTracks: () => [{stop: () => calls.push('release')}]};
  };
  const output = {
    captureStream: f.renderer.domElement.captureStream,
    getContext: () => ({canvas: output, fillRect() {}, save() {}, restore() {},
      drawImage(source, ...rect) { calls.push(rect); }}),
  };
  f.renderer.domElement.ownerDocument.createElement = () => output;
  const capture = createCapture({...f, drawUI() { calls.push('hud'); }});
  capture.frame();
  assert.throws(() => capture.record({fps: 0}), RangeError);
  const clip = capture.record({ui: true, fps: 24});
  await assert.rejects(capture.still(), /progress/);
  capture.frame();
  f.renderer.domElement.width = 750;
  capture.frame();
  capture.dispose();
  capture.frame();
  assert.equal((await clip).type, 'video/webm');
  assert.deepEqual(calls, [24, [0, 0, 1200, 750], 'hud', [225, 0, 750, 750], 'hud', 'release']);
});

test('a smooth clip refuses what it cannot film, and leaves the loop its own time while idle', async t => {
  const f = fixture(), capture = createCapture(f);
  assert.equal(capture.clipSupported, false);
  await assert.rejects(capture.clip(), /https/);
  const prior = globalThis.VideoEncoder;
  t.after(() => { if (prior === undefined) delete globalThis.VideoEncoder; else globalThis.VideoEncoder = prior; });
  globalThis.VideoEncoder = function () {};
  for (const wrong of [{width: 1281}, {width: 9000}, {fps: 0}, {fps: 240}, {seconds: 0}, {seconds: NaN}]) await assert.rejects(capture.clip(wrong), RangeError);
  await assert.rejects(capture.clip({ui: true}), /UI/);
  assert.deepEqual({...capture.pace(.02, 1234)}, {dt: .02, now: 1234});
  f.restored();
});

test('the page loop follows a capture: its time for the frame, or no frame', () => {
  let tick;
  const seen = [], beats = [{dt: 1 / 60, now: 10}, null], prior = globalThis.document;
  globalThis.document = {hidden: false};
  try {
    startFrameLoop({setAnimationLoop(loop) { tick = loop; }}, (dt, now) => seen.push([dt, now]), {pace: () => beats.shift()});
    tick(0); tick(500);
    assert.deepEqual(seen, [[1 / 60, 10]]);
  } finally { if (prior === undefined) delete globalThis.document; else globalThis.document = prior; }
});
