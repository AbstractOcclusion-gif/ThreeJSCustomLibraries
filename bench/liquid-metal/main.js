import {Color, PerspectiveCamera, Scene} from 'three';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {createLiquidMetal} from '../../src/liquid-metal/index.js';
import {createBenchPanel} from '../panel.js';
import {bindBallTouch} from '../kit/ball-touch.js';
import {benchRenderer, bindResize, onLeave, startFrameLoop} from '../kit/page.js';
import {liquidMetalControls} from './controls.js';
import '../bench.css';

const renderer = benchRenderer(), scene = new Scene(), camera = new PerspectiveCamera(42, innerWidth / innerHeight, .05, 60);
scene.background = new Color(0x0b0f16);
camera.position.set(0, .5, 4);
const orbit = new OrbitControls(camera, renderer.domElement);
orbit.enableDamping = true;
orbit.minDistance = 1.4;
const metal = createLiquidMetal();
scene.add(metal.mesh);
const gui = createBenchPanel('Liquid metal');
liquidMetalControls(gui, metal.look);
const FINGER = 0;   // the magnet that follows the finger
const unbindTouch = bindBallTouch({element: renderer.domElement, camera, orbit, radius: 1,
  onTap: point => { metal.ripple(point); metal.touch(0, point); },
  onHold: point => metal.setMagnet(FINGER, point ?? metal.mesh.up, point ? 1 : 0)});
const unbindResize = bindResize(renderer, camera);
startFrameLoop(renderer, dt => {
  metal.update(dt);
  orbit.update();
  renderer.render(scene, camera);
});
document.body.dataset.ready = 'true';
window.liquidMetalBench = {metal, camera};
onLeave(() => {
  renderer.setAnimationLoop(null);
  unbindTouch();
  unbindResize();
  metal.dispose();
  orbit.dispose();
  gui.destroy();
  renderer.dispose();
});
