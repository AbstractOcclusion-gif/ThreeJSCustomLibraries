// Draws one picture of the Sun: the boiling, the ball, and the post effects of the kit's pages.
import {DepthTexture, FloatType, MathUtils, Mesh, MeshBasicMaterial, PerspectiveCamera, RGBFormat, Scene, SphereGeometry, UnsignedInt101111Type, Vector3, WebGLRenderTarget} from 'three';
import {ORIGINAL} from '../demo-flyby/looks.js';
import {cameraFrame} from '../demo-earth/navigation.js';
import {SUN} from './body.js';
import {createPlasmaArches} from './arches.js';
import {createEruptions} from './eruptions.js';
import {createConvection} from './convection.js';
import {createHeat, shimmerAt} from './heat.js';
import {createSurface, NOISE} from './surface.js';
import {createNoiseVolume} from '../../src/core/volume-noise.js';

export const SUN_LOOK = {...ORIGINAL, exposure: 1, contrast: 1.12, saturation: 1.05, vignette: .22, bloom: .3, threshold: .95, radius: 1.3, shafts: false};
const LIFE = {small: 12, large: 30};   // minutes that a cell lives. On the real Sun the larger ones live 3 hours and more: faster here, to see them move
const GRANULE_PIXEL = 1500;            // kilometres to a pixel from which the small cells cannot be seen: their fluid rests
const LIVELY = [.1, 3];                // the arches follow the page's time between these: faster they would only flicker
const RANGE = {near: [.0006, .3], share: .3, far: 40};   // radii; share: of the height, where the picture begins
const SOLID = {radius: .9998, sides: [128, 64]};   // a little inside the true ball, whose edge it must not cut
const NO_SUN = new Vector3(0, 0, 1);   // the post effects throw no rays here

export function createView(renderer, post) {
  const scene = new Scene(), camera = new PerspectiveCamera(50, 1, RANGE.near[0], RANGE.far), noise = createNoiseVolume(NOISE), surface = createSurface(noise);
  const fluids = {small: createConvection(renderer, noise, .1), large: createConvection(renderer, noise, .6)}, textures = {small: null, large: null};
  const target = new WebGLRenderTarget(1, 1, {type: UnsignedInt101111Type, format: RGBFormat, depthTexture: new DepthTexture(1, 1, FloatType)});
  const picture = {color: target.texture, depth: target.depthTexture}, ahead = new Vector3();
  // pace: minutes of the Sun in a second of ours. shimmer: how much the heat bends the picture near the Sun, 1 as built. Off as the page starts, while Bert looks at the fur without it.
  const options = {pace: 1, shimmer: 0}, heat = createHeat(renderer, noise);
  const owed = {small: 0, large: 0};     // minutes each fluid has not run yet
  let minutes = 0, frames = 0, seconds = 0;
  const arches = createPlasmaArches(surface), eruptions = createEruptions(arches, surface);
  // Hides what stands behind the Sun. The surface works out its ball for each pixel and writes no depth.
  const solid = new Mesh(new SphereGeometry(SOLID.radius, ...SOLID.sides), new MeshBasicMaterial({colorWrite: false}));
  solid.renderOrder = -1;
  solid.frustumCulled = false;
  scene.add(solid, surface.mesh, arches.group, eruptions.group);
  Object.assign(post.settings, SUN_LOOK);
  return {
    options, surface, arches, eruptions, camera, scene,
    get minutes() { return minutes; },
    // How much the gas curls: 1 as built.
    set swirl(value) { for (const fluid of Object.values(fluids)) fluid.swirl.value = value; },
    // After a lost context.
    reset() { for (const fluid of Object.values(fluids)) fluid.reset(); },
    // state: createFlight(). share: of the best quality, from the page's budget. craft: the UFO (craft.js), or null.
    draw(state, dt, share, craft) {
      const {width, height} = renderer.domElement, aspect = width / height, frame = cameraFrame(state, aspect);
      minutes += dt * options.pace;
      seconds += dt;
      camera.fov = MathUtils.radToDeg(Math.atan(frame.half) * 2);
      camera.aspect = aspect;
      camera.near = MathUtils.clamp(state.clearance / SUN.radius * RANGE.share, ...RANGE.near);
      camera.up.copy(frame.top);
      camera.lookAt(ahead.copy(frame.forward));
      camera.updateProjectionMatrix();
      camera.updateMatrixWorld();
      // They take turns, so that no frame has to pay for both: neither moves so much in a frame that it shows.
      for (const size in owed) owed[size] += dt * options.pace;
      const turn = frames++ % 2 ? 'large' : 'small', seen = turn === 'large' || 2 * frame.half * state.clearance / height < GRANULE_PIXEL;
      if (seen) fluids[turn].advance(owed[turn] / LIFE[turn]);
      owed[turn] = 0;
      for (const size in fluids) textures[size] = fluids[size].texture;
      surface.update(textures, state, frame.half, height, minutes);
      solid.position.copy(surface.mesh.position);
      arches.group.position.copy(surface.mesh.position);
      eruptions.group.position.copy(surface.mesh.position);
      const lively = dt * MathUtils.clamp(options.pace, ...LIVELY);
      eruptions.update(lively);
      arches.update(lively);
      surface.cool(lively);
      if (craft?.active) craft.mirror(dt);
      target.setSize(width, height);
      renderer.setRenderTarget(target);
      renderer.render(scene, camera);
      // Only near the Sun: higher up the pass is not drawn at all. The UFO, metres from the eye, is drawn over it unbent.
      const shimmer = options.shimmer * shimmerAt(state.clearance);
      picture.color = shimmer > 0 ? heat.draw(target.texture, shimmer, seconds, width, height, camera, state.up, state.clearance).texture : target.texture;
      if (craft?.active) {
        renderer.autoClear = false;
        renderer.clearDepth();
        craft.draw(frame, aspect);
        renderer.autoClear = true;
      }
      post.draw(picture, camera, NO_SUN, 0, share, 0, 0);
    },
    dispose() {
      for (const fluid of Object.values(fluids)) fluid.dispose();
      heat.dispose();
      noise.dispose();
      surface.dispose();
      eruptions.dispose();
      arches.dispose();
      solid.geometry.dispose();
      solid.material.dispose();
      target.depthTexture.dispose();
      target.dispose();
    },
  };
}
