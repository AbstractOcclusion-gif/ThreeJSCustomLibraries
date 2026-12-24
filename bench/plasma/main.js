import {Color, IcosahedronGeometry, Mesh, MeshStandardMaterial, PerspectiveCamera, PointLight, Scene, Vector3} from 'three';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {createPlasma, createPlasmaArcs} from '../../src/plasma/index.js';
import {createBenchPanel} from '../panel.js';
import {bindBallTouch} from '../kit/ball-touch.js';
import {benchRenderer, bindResize, onLeave, startFrameLoop} from '../kit/page.js';
import {plasmaArcControls, plasmaControls} from './controls.js';
import '../bench.css';

const renderer = benchRenderer(), scene = new Scene(), camera = new PerspectiveCamera(42, innerWidth / innerHeight, .05, 60);
scene.background = new Color(0x05070c);
camera.position.set(0, 1.2, 4.4);
const orbit = new OrbitControls(camera, renderer.domElement);
orbit.enableDamping = true;
orbit.minDistance = 1.2;
const ball = new Mesh(new IcosahedronGeometry(1, 24), new MeshStandardMaterial({color: 0x14161c, roughness: .5, metalness: .6}));
const lamp = new PointLight(0xffffff, 12);
lamp.position.set(3, 3, 3);
const plasma = createPlasma(), arcs = createPlasmaArcs();
scene.add(ball, lamp, plasma.mesh, arcs.mesh);
const gui = createBenchPanel('Plasma');
plasmaControls(gui, plasma.look);
plasmaArcControls(gui, arcs.look);
const ARC_FROM = 1.9, from = new Vector3();   // radii above the spot that is tapped
const unbindTouch = bindBallTouch({element: renderer.domElement, camera, orbit, radius: 1, onTap: point => {
  arcs.strike(from.copy(point).multiplyScalar(ARC_FROM), point);
  plasma.flash();
}});
const unbindResize = bindResize(renderer, camera);
startFrameLoop(renderer, dt => {
  orbit.update();
  camera.updateMatrixWorld();
  plasma.update(dt, camera);
  arcs.update(dt);
  renderer.render(scene, camera);
});
document.body.dataset.ready = 'true';
window.plasmaBench = {plasma, arcs, camera};
onLeave(() => {
  renderer.setAnimationLoop(null);
  unbindTouch();
  unbindResize();
  plasma.dispose();
  arcs.dispose();
  ball.geometry.dispose();
  ball.material.dispose();
  orbit.dispose();
  gui.destroy();
  renderer.dispose();
});
