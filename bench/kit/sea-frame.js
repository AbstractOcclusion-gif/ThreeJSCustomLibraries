// Bench-only: how the mixed demos draw one frame with the ocean in it. The scene without the sea, the sea over it, the waterline
// (and the water, when the eye is under it), the weather's light in the air, then what flies over the water.
import * as THREE from 'three';
import {createWaterlineComposite, SurfaceProbes} from '../../src/water/index.js';
import {createParticleDepthBinding} from '../../src/particles/water/index.js';
import {createSceneFogScope} from './scene-fog.js';

const PROBE_STEP = 2;   // m between the points that give the slope of the sea at the camera

// lighting: the hook of the scene's own shaders (createLighting), whose fog gives way to the water's under it.
export function createSeaFrame({renderer, scene, camera, ocean, weather, volumetric, shadows, lighting}) {
  const waterScene = new THREE.Scene(), fxScene = new THREE.Scene(), waterPlane = new THREE.Vector4();
  waterScene.add(ocean.mesh);
  const withSceneFog = createSceneFogScope(scene, camera, lighting);
  const probes = new SurfaceProbes(ocean.fft, 3, {wake: ocean.wake});
  const waterline = createWaterlineComposite(renderer, {caustics: ocean.caustics, sky: weather.view.uniforms, wake: ocean.wake});
  const postColor = new THREE.WebGLRenderTarget(1, 1, {type: THREE.HalfFloatType, depthBuffer: false});
  const fxDepth = createParticleDepthBinding({THREE, camera, depthTexture: ocean.depthTexture, waterDistanceTexture: ocean.waterDistanceTexture,
    viewport: ocean.viewport, waterPlane});
  const level = {height: 0, slopeX: 0, slopeZ: 0, submerged: false, valid: false};
  let time = 0;
  return {
    fxScene, fxDepth, waterline, probes, level,
    // After ocean.update: where the sea stands at the camera.
    sample(dt) {
      time += dt;
      probes.collect();
      const {x, y, z} = camera.position, [a, b, c] = probes.samples;
      probes.points[0].set(x, 0, z);
      probes.points[1].set(x + PROBE_STEP, 0, z);
      probes.points[2].set(x, 0, z + PROBE_STEP);
      probes.issue(time, camera.position);
      level.valid = a.valid && b.valid && c.valid;
      level.slopeX = level.valid ? (b.height - a.height) / PROBE_STEP : 0;
      level.slopeZ = level.valid ? (c.height - a.height) / PROBE_STEP : 0;
      level.height = level.valid ? a.height + level.slopeX * (x - a.x) + level.slopeZ * (z - a.z) : 0;
      level.submerged = y < level.height;
      return level;
    },
    // underwater: false where the camera stands beside the water, lower than it (a block of sea).
    draw({waterType, clarity = 1, godRays = 1, excludeHulls = true, airLight = true, underwater = true} = {}) {
      camera.updateMatrixWorld();
      shadows.render(scene, camera, weather.view.environment.sun.direction);
      const opaque = withSceneFog(level.submerged && underwater, () => ocean.captureScene(scene, camera, {waterType, excludeHulls}));
      const water = ocean.captureWater(waterScene, camera), eyeUnder = level.submerged && underwater, post = !eyeUnder && (airLight || weather.view.postEnabled);
      if (post) {
        postColor.setSize(opaque.width, opaque.height);
        renderer.setRenderTarget(postColor);
      }
      try {
        waterline.renderLayers(opaque, water, camera, {height: level.height, slopeX: level.slopeX, slopeZ: level.slopeZ, waterType, clarity, godRays, underwater});
      } finally {
        if (post) renderer.setRenderTarget(null);
      }
      const n = waterline.uniforms.uPlaneN.value;
      waterPlane.set(n.x, n.y, n.z, waterline.uniforms.uPlaneD.value);
      if (post) {
        const frame = {color: postColor.texture, depth: opaque.depthTexture, waterDistance: water.texture, waterPlane};
        weather.view.render(airLight ? volumetric.capture(scene, camera, weather.view.environment, frame) : frame);
      }
      fxDepth.update();   // the particles test the depth of this very view
      const {autoClear} = renderer;
      try {
        renderer.autoClear = false;
        renderer.render(fxScene, camera);
      } finally {
        renderer.autoClear = autoClear;
      }
    },
    dispose() {
      probes.dispose();
      waterline.dispose();
      postColor.dispose();
    },
  };
}
