import {Color, CylinderGeometry, IcosahedronGeometry, Mesh, MeshStandardMaterial, PerspectiveCamera, PointLight, Scene, Vector3} from 'three';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {createPlasma, createPlasmaArcs, createPlasmaCurrent, createPlasmaSparks} from '../../src/plasma/index.js';
import {createBenchPanel} from '../panel.js';
import {bindBallTouch} from '../kit/ball-touch.js';
import {benchRenderer, bindResize, onLeave, startFrameLoop} from '../kit/page.js';
import {plasmaArcControls, plasmaControls, plasmaCurrentControls, plasmaSparkControls} from './controls.js';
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
const plasma = createPlasma(), arcs = createPlasmaArcs(), sparks = createPlasmaSparks({floor: 1});
// A cable on either side, with current running down it.
const CABLE = {radius: .03, x: 2.1, height: 1.9}, metal = new MeshStandardMaterial({color: 0x6a6258, roughness: .45, metalness: .7}), rod = new CylinderGeometry(CABLE.radius, CABLE.radius, CABLE.height * 2, 14);
const cables = [-CABLE.x, CABLE.x].map(x => Object.assign(new Mesh(rod, metal), {x}));
for (const cable of cables) cable.position.x = cable.x;
const current = createPlasmaCurrent({lines: cables.map(({x}, i) => ({a: new Vector3(x, CABLE.height, 0), b: new Vector3(x, -CABLE.height, 0), radius: CABLE.radius, seed: i * .4}))});
scene.add(ball, lamp, plasma.mesh, arcs.mesh, sparks.mesh, current.mesh, ...cables);
const gui = createBenchPanel('Plasma');
plasmaControls(gui, plasma.look);
plasmaArcControls(gui, arcs.look);
plasmaSparkControls(gui, sparks.look).close();
plasmaCurrentControls(gui, current.look).close();
const ARC_FROM = 1.9, ARC_SECONDS = 2.5, from = new Vector3();   // radii above the spot that is tapped
const unbindTouch = bindBallTouch({element: renderer.domElement, camera, orbit, radius: 1, onTap: point => {
  arcs.strike(from.copy(point).multiplyScalar(ARC_FROM), point, ARC_SECONDS, {held: true, surface: 1});
  sparks.burst(point, from.normalize());
  plasma.flash();
}});
const unbindResize = bindResize(renderer, camera);
startFrameLoop(renderer, dt => {
  orbit.update();
  camera.updateMatrixWorld();
  plasma.update(dt, camera);
  arcs.update(dt);
  sparks.update(dt);
  current.update(dt);
  renderer.render(scene, camera);
});
document.body.dataset.ready = 'true';
window.plasmaBench = {plasma, arcs, sparks, current, camera};
onLeave(() => {
  renderer.setAnimationLoop(null);
  unbindTouch();
  unbindResize();
  plasma.dispose();
  arcs.dispose();
  sparks.dispose();
  current.dispose();
  rod.dispose();
  metal.dispose();
  ball.geometry.dispose();
  ball.material.dispose();
  orbit.dispose();
  gui.destroy();
  renderer.dispose();
});
