// The coast fits in one sun tile. Use a fixed view for the kit's cascade fitter so orbiting or
// zooming never moves that tile. The sun and all moving casters still update on every draw.
import * as THREE from 'three';
import {createSunShadows} from '../../src/lighting/index.js';

export function coastShadowView(bounds, blend) {
  const {center, radius} = bounds.getBoundingSphere(new THREE.Sphere());
  // Keep the sphere inside the tile's unblended area, including room for texel snapping.
  const extent = radius / (1 - 2 * blend);
  // A square 45° frustum from half to one and a half radii has its centre at the
  // sphere centre and its far corners just outside the sphere.
  const view = new THREE.PerspectiveCamera(45, 1, extent * .5, extent * 1.5);
  view.position.copy(center);
  view.position.z += extent;
  view.updateMatrixWorld();
  return view;
}

export function createCoastShadows(renderer, bounds, blend) {
  const view = coastShadowView(bounds, blend);
  const shadows = createSunShadows({renderer, cascades: 1, distance: view.far, blend});
  return {
    sun: shadows.sun, applyTo: shadows.applyTo, dispose: shadows.dispose,
    render(scene, camera, direction) { return shadows.render(scene, view, direction); },
  };
}
