import {DepthTexture, HalfFloatType, HemisphereLight, PerspectiveCamera, Scene, UnsignedIntType, Vector3, WebGLRenderTarget} from 'three';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {createFlightPost} from '../demo-flyby/post.js';
import {flightBudget} from '../demo-flyby/performance.js';
import {createBenchPanel} from '../panel.js';
import {bindBallTouch} from '../kit/ball-touch.js';
import {benchRenderer, onLeave, STATUS_REFRESH_MS} from '../kit/page.js';
import {liquidMetalControls} from '../liquid-metal/controls.js';
import {plasmaArcControls, plasmaControls} from '../plasma/controls.js';
import {createCore} from './core.js';
import '../bench.css';

const LOOK = {bloom: .4, threshold: .95, radius: 1.35, vignette: .32, contrast: 1.08, shafts: false};
const VIEW = {fov: 42, near: .02, far: 60, start: [2.6, 1.7, 4.6], least: 1.22, most: 12};
const FAINT = {sky: 0x8fa6cc, ground: 0x4a3426, strength: 2};   // what is left of light far from the arcs
const SMOOTH = {share: .32, samples: 4};   // quality steps above this share draw smooth edges by multisampling
const PLASMA_STEPS = {least: 8, perShare: 14};
const renderer = benchRenderer(), scene = new Scene(), camera = new PerspectiveCamera(VIEW.fov, 1, VIEW.near, VIEW.far);
const budget = flightBudget(), post = createFlightPost(renderer), noSun = new Vector3(0, 1, 0);
Object.assign(post.settings, LOOK);
camera.position.set(...VIEW.start);
scene.add(new HemisphereLight(FAINT.sky, FAINT.ground, FAINT.strength));
const target = new WebGLRenderTarget(1, 1, {type: HalfFloatType, depthTexture: new DepthTexture(1, 1, UnsignedIntType)});
const orbit = new OrbitControls(camera, renderer.domElement);
Object.assign(orbit, {enableDamping: true, enablePan: false, minDistance: VIEW.least, maxDistance: VIEW.most, autoRotate: true, autoRotateSpeed: .35});
const core = createCore({renderer, scene});
const unbindTouch = bindBallTouch({element: renderer.domElement, camera, orbit, radius: 1, onTap: core.strikeAt, onHold: core.hold});

const gui = createBenchPanel('The core');
gui.add(core.options, 'power', 0, 1, .01).name('Sunlight from Tycho');
gui.add(core.options, 'spikes').name('Spikes at the poles');
gui.add(core.options, 'mirror').name('Live reflections');
gui.add(core.plasma.mesh, 'visible').name('Plasma');
gui.add(orbit, 'autoRotate').name('Turn slowly');
liquidMetalControls(gui, core.metal.look).close();
plasmaControls(gui, core.plasma.look).close();
plasmaArcControls(gui, core.arcs.look).close();
if (matchMedia('(max-width: 900px)').matches) gui.close();

let level = -1, resized = true, read = 0;
const onResize = () => { resized = true; };
addEventListener('resize', onResize);
function resize() {
  const {pixels, share} = budget.tier, shape = innerWidth / innerHeight, count = Math.min(innerWidth * innerHeight * devicePixelRatio ** 2, pixels);
  renderer.setPixelRatio(1);
  renderer.setSize(Math.round(Math.sqrt(count * shape)), Math.round(Math.sqrt(count / shape)), false);
  const samples = share > SMOOTH.share ? SMOOTH.samples : 0;
  if (target.samples !== samples) { target.samples = samples; target.dispose(); }
  target.setSize(renderer.domElement.width, renderer.domElement.height);
  // The lens keeps the core in view on a tall screen.
  camera.aspect = shape;
  camera.fov = 2 * Math.atan(Math.tan(VIEW.fov * Math.PI / 360) / Math.min(1, shape)) * 180 / Math.PI;
  camera.updateProjectionMatrix();
  core.plasma.setSteps(PLASMA_STEPS.least + Math.round(PLASMA_STEPS.perShare * share));
  level = budget.level;
  resized = false;
}
function draw(dt) {
  if (resized || level !== budget.level) resize();
  orbit.update();
  camera.updateMatrixWorld();
  core.update(dt, camera);
  core.reflect();
  renderer.setRenderTarget(target);
  renderer.render(scene, camera);
  renderer.setRenderTarget(null);
  post.draw({color: target.texture, depth: target.depthTexture}, camera, noSun, 0, budget.tier.share, 0, 0, target.samples === 0);
}
const status = document.getElementById('status');
draw(0);
if (!location.search.includes('core-test')) renderer.setAnimationLoop(now => {
  if (document.hidden) return;
  const dt = budget.tick(now);
  if (dt < 0) return;
  draw(dt);
  budget.sample(null);
  if (now - read > STATUS_REFRESH_MS) {
    read = now;
    status.textContent = `${budget.fps ? budget.fps.toFixed(0) : '–'} FPS · quality step ${budget.level + 1} of 7 · ${renderer.domElement.width}×${renderer.domElement.height}`;
  }
});
document.body.dataset.ready = 'true';
window.coreTest = {core, camera, orbit, draw, budget};
onLeave(() => {
  renderer.setAnimationLoop(null);
  removeEventListener('resize', onResize);
  unbindTouch();
  core.dispose();
  post.dispose();
  target.depthTexture.dispose();
  target.dispose();
  orbit.dispose();
  gui.destroy();
  renderer.dispose();
});
