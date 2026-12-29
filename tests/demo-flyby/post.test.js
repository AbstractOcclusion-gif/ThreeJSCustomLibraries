import test from 'node:test';
import assert from 'node:assert/strict';
import {PerspectiveCamera, Vector3} from 'three';
import {createFlightPost} from '../../bench/demo-flyby/post.js';

test('night bloom follows adaptation and shares the existing two passes across quality changes', () => {
  const targets = [];
  let uniforms,
    draws = 0;
  const post = createFlightPost({
    toneMappingExposure: 1,
    getDrawingBufferSize: (size) => size.set(901, 531),
    setRenderTarget: (target) => targets.push(target),
    render(quad) {
      uniforms = quad.material.uniforms;
      draws++;
    },
  });
  const eye = new PerspectiveCamera();
  const sun = new Vector3(0, 0, -1);
  function frame(share, night) {
    draws = 0;
    targets.length = 0;
    post.draw({}, eye, sun, 0, share, 1 - night, night);
    assert.equal(draws, 2);
    assert.equal(targets[1], null);
    assert.equal(targets[0].texture, uniforms.tGlow.value);
    assert.deepEqual(uniforms.glowStep.value.toArray(), [1 / targets[0].width, 1 / targets[0].height]);
    return targets[0];
  }
  try {
    const buffer = frame(0.22, 0);
    assert.equal(uniforms.uNight.value, 0);
    assert.equal(buffer.width, 129);
    assert.equal(frame(0.3, 0.5), buffer);
    assert.equal(uniforms.uNight.value, 0.5);
    assert.equal(frame(0.62, 1), buffer);
    assert.equal(buffer.width, 226);
    assert.equal(uniforms.uNight.value, 1);
    post.settings.bloom = 0;
    frame(0.62, 1);
    assert.equal(uniforms.uBloom.value, 0);
    assert.equal(uniforms.uNight.value, 0);
  } finally {
    post.dispose();
  }
});

test('Flyby 14 keeps the 13.1 grade, compares without losing edits and isolates light controls', () => {
  let u;
  const post = createFlightPost({
    toneMappingExposure: 1.43,
    getDrawingBufferSize: (s) => s.set(1024, 640),
    setRenderTarget() {},
    render(quad) {
      u = quad.material.uniforms;
    },
  });
  const eye = new PerspectiveCamera();
  const sun = new Vector3(0, 0, -1);
  function frame() {
    post.draw({}, eye, sun, 0, 0.3, 1, 0.75);
    return [
      u.uExposure.value,
      u.uContrast.value,
      u.uSaturation.value,
      u.uVignette.value,
      u.uMode.value,
      u.uBloom.value,
      u.uThreshold.value,
      u.uRadius.value,
      u.uNightGlow.value,
      u.sunScreen.value.z,
    ];
  }
  try {
    const original = frame();
    assert.deepEqual(original, [1.43 * 0.94, 1.075, 1.105, 0.24, 3, 0.24, 0.85, 1, 1, 1.06]);
    Object.assign(post.settings, {
      exposure: 1.1,
      contrast: 0.8,
      saturation: 0,
      vignette: 0.4,
      toneMap: 'AgX',
      bloom: 0.42,
      threshold: 1.2,
      radius: 1.45,
      nightGlow: 0,
      rayGain: 1.5,
    });
    const edited = frame();
    assert.deepEqual(edited, [1.43 * 1.1, 0.8, 0, 0.4, 1, 0.42, 1.2, 1.45, 0, 1.06 * 1.5]);
    post.compare = true;
    assert.deepEqual(frame(), original);
    post.compare = false;
    assert.deepEqual(frame(), edited);
    post.settings.film = false;
    post.settings.shafts = false;
    assert.deepEqual(frame(), [1.43, 1, 1, 0, 3, 0.42, 1.2, 1.45, 0, 0]);
  } finally {
    post.dispose();
  }
});

test('antialiasing draws the finished frame into a buffer of the size of the screen, then smooths it onto the screen', () => {
  const targets = [], materials = [];
  const post = createFlightPost({
    toneMappingExposure: 1,
    getDrawingBufferSize: (size) => size.set(901, 531),
    setRenderTarget: (target) => targets.push(target),
    render: (quad) => materials.push(quad.material),
  });
  try {
    post.antialias = true;
    post.draw({}, new PerspectiveCamera(), new Vector3(0, 0, -1), 0, 0.3, 1, 0, true);
    const [, flat, screen] = targets, [, output, edges] = materials;
    assert.equal(materials.length, 3);
    assert.deepEqual([flat.width, flat.height, screen], [901, 531, null]);
    assert.deepEqual([output.uniforms.uEncode.value, output.uniforms.softenEdges.value], [true, false]);
    assert.equal(edges.uniforms.tDiffuse.value, flat.texture);
    assert.deepEqual(edges.uniforms.resolution.value.toArray(), [1 / 901, 1 / 531]);
    post.antialias = false;
    materials.length = 0;
    post.draw({}, new PerspectiveCamera(), new Vector3(0, 0, -1), 0, 0.3, 1, 0, true);
    assert.deepEqual([materials.length, output.uniforms.uEncode.value, output.uniforms.softenEdges.value], [2, false, true]);
  } finally {
    post.dispose();
  }
});

test('the haze layers are weighed by real distances from the eye', () => {
  let u;
  const post = createFlightPost({
    toneMappingExposure: 1,
    getDrawingBufferSize: (s) => s.set(1024, 640),
    setRenderTarget() {},
    render(quad) {
      u = quad.material.uniforms;
    },
  });
  const eye = new PerspectiveCamera(60, 1.6, 0.65, 22000);
  post.draw({}, eye, new Vector3(0, 0, -1), 0, 0.3, 1, 0);
  for (const metres of [1, 40, 5000]) {
    const depth = new Vector3(0, 0, -metres).applyMatrix4(eye.projectionMatrix).z;
    assert.ok(Math.abs(1 / (u.lens.value.x * depth + u.lens.value.y) / metres - 1) < 1e-6);
  }
  post.dispose();
});

test('the lens flare shows only when facing the sun, and never in Compare', () => {
  let flare;
  const post = createFlightPost({
    toneMappingExposure: 1,
    getDrawingBufferSize: (s) => s.set(1024, 640),
    setRenderTarget() {},
    render(quad) {
      flare = quad.children[0].visible;
    },
  });
  const eye = new PerspectiveCamera(60, 1.6, 0.65, 22000);
  const shown = (sun, {input = {depth: {}}, inside = 0, sunlight = 1} = {}) => {
    post.draw(input, eye, sun, inside, 0.3, sunlight, 0);
    return flare;
  };
  const ahead = new Vector3(0, 0, -1);
  assert.equal(shown(ahead), true);
  assert.equal(shown(new Vector3(0, 0, 1)), false);
  assert.equal(shown(ahead, {input: {}}), false);
  assert.equal(shown(ahead, {inside: 1}), false);
  assert.equal(shown(ahead, {sunlight: 0}), false);
  post.compare = true;
  assert.equal(shown(ahead), false);
  post.compare = false;
  post.settings.flare = 0;
  assert.equal(shown(ahead), false);
  post.dispose();
});
