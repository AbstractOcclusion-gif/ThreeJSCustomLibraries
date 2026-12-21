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
