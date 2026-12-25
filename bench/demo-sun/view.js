// Draws one picture of the Sun: the boiling, the ball, and the post effects of the kit's pages.
import {DepthTexture, FloatType, MathUtils, PerspectiveCamera, RGBFormat, Scene, UnsignedInt101111Type, Vector3, WebGLRenderTarget} from 'three';
import {ORIGINAL} from '../demo-flyby/looks.js';
import {cameraFrame} from '../demo-earth/navigation.js';
import {createConvection} from './convection.js';
import {createSurface} from './surface.js';

export const SUN_LOOK = {...ORIGINAL, exposure: 1, contrast: 1.12, saturation: 1.05, vignette: .22, bloom: .3, threshold: .95, radius: 1.3, shafts: false};
const LIFE = 12;                       // minutes that a granule lives
const RANGE = {near: .001, far: 40};   // radii
const NO_SUN = new Vector3(0, 0, 1);   // the post effects throw no rays here

export function createView(renderer, post) {
  const scene = new Scene(), camera = new PerspectiveCamera(50, 1, RANGE.near, RANGE.far), boiling = createConvection(renderer), surface = createSurface(boiling.texture);
  const target = new WebGLRenderTarget(1, 1, {type: UnsignedInt101111Type, format: RGBFormat, depthTexture: new DepthTexture(1, 1, FloatType)});
  const picture = {color: target.texture, depth: target.depthTexture}, ahead = new Vector3();
  // pace: minutes of the Sun in a second of ours.
  const options = {pace: 1};
  let minutes = 0;
  scene.add(surface.mesh);
  Object.assign(post.settings, SUN_LOOK);
  return {
    options, surface, camera,
    get minutes() { return minutes; },
    // state: createFlight(). share: of the best quality, from the page's budget.
    draw(state, dt, share) {
      const {width, height} = renderer.domElement, aspect = width / height, frame = cameraFrame(state, aspect);
      minutes += dt * options.pace;
      camera.fov = MathUtils.radToDeg(Math.atan(frame.half) * 2);
      camera.aspect = aspect;
      camera.up.copy(frame.top);
      camera.lookAt(ahead.copy(frame.forward));
      camera.updateProjectionMatrix();
      camera.updateMatrixWorld();
      surface.update(state, frame.half, height, minutes);
      boiling.draw(minutes / LIFE);
      target.setSize(width, height);
      renderer.setRenderTarget(target);
      renderer.render(scene, camera);
      post.draw(picture, camera, NO_SUN, 0, share, 0, 0);
    },
    dispose() {
      boiling.dispose();
      surface.dispose();
      target.depthTexture.dispose();
      target.dispose();
    },
  };
}
