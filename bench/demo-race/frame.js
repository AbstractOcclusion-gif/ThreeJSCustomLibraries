// The finished frame both levels share, as the Trusses demo chains it: the scene drawn once with its depth, the
// weather's own draw over that capture (its clouds, air and rain), then the camera tool's post for the look: bloom,
// grade, vignette, edge smoothing, and contact shade when the frame can afford it.
import * as THREE from 'three';
import {createCameraPost} from '../../src/camera/index.js';
import {LOOK} from './settings.js';

// weatherView: the weather's Three view.
export function createRaceFrame({renderer, scene, camera, weatherView}) {
 const post = createCameraPost(renderer), size = new THREE.Vector2();
 Object.assign(post.settings, LOOK);
 // The scene with its depth, and the same frame with its weather, for the post.
 const drawn = new THREE.WebGLRenderTarget(1, 1, {type: THREE.HalfFloatType, depthTexture: new THREE.DepthTexture(1, 1, THREE.FloatType)});
 const finished = new THREE.WebGLRenderTarget(1, 1, {type: THREE.HalfFloatType, depthBuffer: false});
 return {
  post,
  // What the frame may spend on its look: {post (the grade and bloom at all), ao (contact shade)}.
  spend({post: on = true, ao = false}) { post.settings.enabled = on; post.settings.ao = on && ao; },
  draw(dt) {
   renderer.getDrawingBufferSize(size);
   drawn.setSize(size.x, size.y);
   finished.setSize(size.x, size.y);
   renderer.setRenderTarget(drawn);
   renderer.render(scene, camera);
   renderer.setRenderTarget(null);
   weatherView.render({color: drawn.texture, depth: drawn.depthTexture, output: finished});
   post.render(scene, camera, dt, {color: finished.texture});
  },
  dispose() { post.dispose(); drawn.depthTexture.dispose(); drawn.dispose(); finished.dispose(); },
 };
}
