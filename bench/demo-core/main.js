import {DepthTexture, FloatType, HalfFloatType, MathUtils, PerspectiveCamera, Raycaster, Scene, Sphere, Vector3, WebGLRenderTarget} from 'three';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {createFlightPost} from '../demo-flyby/post.js';
import {flightBudget} from '../demo-flyby/performance.js';
import {createBenchPanel} from '../panel.js';
import {bindBallTouch} from '../kit/ball-touch.js';
import {aimRay, bindSceneTap} from '../kit/input.js';
import {benchRenderer, onLeave, STATUS_REFRESH_MS} from '../kit/page.js';
import {createTouchControls} from '../kit/touch-controls.js';
import {liquidMetalControls} from '../liquid-metal/controls.js';
import {plasmaArcControls, plasmaControls, plasmaCurrentControls, plasmaSparkControls} from '../plasma/controls.js';
import {createVoidCraft} from './craft.js';
import {ANCHORS, CRATERS, HULL, pullAt, TOWER_TIP, UNIT_KM} from './layout.js';
import {createVoid} from './void.js';
import '../bench.css';
import './style.css';

const LOOK = {bloom: .42, threshold: .92, radius: 1.35, vignette: .3, contrast: 1.08, shafts: false};
const VIEW = {fov: 50, near: .0012, orbitNear: .01, far: HULL * 2.3, least: .02, most: 4.4};
const SMOOTH = {share: .32, samples: 4};   // quality steps above this share draw smooth edges by multisampling
const PLASMA_STEPS = {least: 6, perShare: 10};   // through the plasma: few, its dither hides them and the halo only grows softer
const TRIP_SECONDS = 2.6, STRING_REACH = .035, LOOK_SPEED = .0042;
const KEYS = {KeyW: [0, 1, 0], ArrowUp: [0, 1, 0], KeyS: [0, -1, 0], ArrowDown: [0, -1, 0], KeyA: [-1, 0, 0], ArrowLeft: [-1, 0, 0], KeyD: [1, 0, 0], ArrowRight: [1, 0, 0], KeyE: [0, 0, 1], KeyQ: [0, 0, -1]};

// Places to look from: where the eye is, and what it turns round.
const tycho = CRATERS.tycho.direction, tower = ANCHORS.reduce((a, b) => (b.angleTo(tycho) < a.angleTo(tycho) ? b : a));
const beside = new Vector3().crossVectors(tower, tycho).normalize();
const PLACES = {
  'The void': {at: new Vector3(2.3, 1.2, 3.5), look: new Vector3()},
  'The core': {at: new Vector3(1.6, 1.1, 2.7), look: new Vector3()},
  'Under a tower': {at: tower.clone().multiplyScalar(TOWER_TIP - .75).addScaledVector(beside, .55), look: tower.clone().multiplyScalar(TOWER_TIP + .25)},
  'Along the strings': {at: tower.clone().multiplyScalar(4.0).addScaledVector(beside, .62), look: tower.clone().multiplyScalar(2.2)},
  "Tycho's light": {at: tycho.clone().multiplyScalar(2.6).addScaledVector(beside, 1.7), look: tycho.clone().multiplyScalar(HULL * .8)},
  'In the truss': {at: tower.clone().lerp(ANCHORS.find(a => a !== tower && a.angleTo(tower) < 1.2), .3).normalize().multiplyScalar(4.42), look: tower.clone().multiplyScalar(4.7)},
};
const $ = id => document.getElementById(id);
const renderer = benchRenderer(), canvas = renderer.domElement, scene = new Scene(), camera = new PerspectiveCamera(VIEW.fov, 1, VIEW.orbitNear, VIEW.far);
// The stylesheet keeps the canvas on the window, turned or not: the renderer sizes only its picture (resize()).
canvas.style.width = canvas.style.height = '';
const budget = flightBudget(), post = createFlightPost(renderer), noSun = new Vector3(0, 1, 0);
Object.assign(post.settings, LOOK);
post.antialias = true;   // thin steel everywhere: edges smoothed on the finished frame, at every quality step
const target = new WebGLRenderTarget(1, 1, {type: HalfFloatType, depthTexture: new DepthTexture(1, 1, FloatType)});
const orbit = new OrbitControls(camera, canvas);
Object.assign(orbit, {enableDamping: true, enablePan: false, minDistance: VIEW.least, maxDistance: VIEW.most, autoRotate: true, autoRotateSpeed: .3});
camera.position.copy(PLACES['The void'].at);
const inside = createVoid({renderer, scene}), {core} = inside;

const life = new AbortController(), {signal} = life;
let craft = null, flying = false, trip = null, touch = null;
const ray = new Raycaster(), ball = new Sphere(new Vector3(), 1), hit = new Vector3();
const unbindTouch = bindBallTouch({element: canvas, camera, orbit, radius: 1, onTap: point => core.strikeAt(point)});
const unbindTap = bindSceneTap(canvas, event => {
  aimRay(ray, event, canvas, camera);
  if (ray.ray.intersectSphere(ball, hit)) return;
  const bundle = inside.strings.pick(ray.ray, STRING_REACH);
  if (bundle >= 0) inside.pluck(bundle);
});

function visit({at, look}) {
  if (flying) land();
  trip = {t: 0, from: camera.position.clone(), to: at, lookFrom: orbit.target.clone(), look};
}
for (const [name, place] of Object.entries(PLACES)) {
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = name;
  button.addEventListener('click', () => visit(place), {signal});
  $('places').append(button);
}
const keys = new Set(), input = {x: 0, y: 0, lift: 0};
async function fly() {
  if (flying) return;
  $('fly').disabled = true;
  craft ??= await createVoidCraft({renderer, scene, nearest: inside.nearest});
  $('fly').disabled = false;
  flying = true;
  trip = null;
  orbit.enabled = false;
  camera.near = VIEW.near;
  camera.updateProjectionMatrix();
  craft.enter(camera.position, camera.getWorldDirection(hit), camera);
  touch = createTouchControls({
    buttons: [{id: 'up', label: 'Up', code: 'KeyE'}, {id: 'down', label: 'Down', code: 'KeyQ'}, {id: 'leave', label: '✕', code: 'Leave', row: 'top'}],
    onPress: code => (code === 'Leave' ? land() : keys.add(code)), onRelease: code => keys.delete(code),
  });
  document.body.classList.add('flying');
}
function land() {
  flying = false;
  keys.clear();
  touch.dispose();
  document.body.classList.remove('flying');
  camera.near = VIEW.orbitNear;
  camera.up.set(0, 1, 0);
  camera.updateProjectionMatrix();
  orbit.target.set(0, 0, 0);
  orbit.enabled = true;
}
const toggle = () => (flying ? land() : fly().catch(error => { $('error').hidden = false; $('error').textContent = error.message; }));
$('fly').addEventListener('click', toggle, {signal});
addEventListener('keydown', event => {
  if (event.target.matches?.('input,select')) return;
  if (event.code === 'KeyF' && !event.repeat) toggle();
  else if (KEYS[event.code]) keys.add(event.code);
}, {signal});
addEventListener('keyup', event => keys.delete(event.code), {signal});
const fingers = new Map();
canvas.addEventListener('pointerdown', event => fingers.set(event.pointerId, event), {signal});
canvas.addEventListener('pointermove', event => {
  const old = fingers.get(event.pointerId);
  if (!old) return;
  if (flying && fingers.size === 1) craft.look((old.clientX - event.clientX) * LOOK_SPEED, (event.clientY - old.clientY) * LOOK_SPEED);
  else if (flying) {
    const other = [...fingers.values()].find(p => p.pointerId !== event.pointerId), apart = p => Math.max(20, Math.hypot(p.clientX - other.clientX, p.clientY - other.clientY));
    craft.zoom(Math.log(apart(old) / apart(event)));
  }
  fingers.set(event.pointerId, event);
}, {signal});
for (const name of ['pointerup', 'pointercancel']) canvas.addEventListener(name, event => fingers.delete(event.pointerId), {signal});
canvas.addEventListener('wheel', event => { if (flying) craft.zoom(MathUtils.clamp(event.deltaY * .0016, -.5, .5)); }, {signal, passive: true});
function read() {
  input.x = input.y = input.lift = 0;
  for (const code of keys) if (KEYS[code]) { input.x += KEYS[code][0]; input.y += KEYS[code][1]; input.lift += KEYS[code][2]; }
  input.x = MathUtils.clamp(input.x - touch.move.x, -1, 1);
  input.y = MathUtils.clamp(input.y + touch.move.y, -1, 1);
  return input;
}

const gui = createBenchPanel('Inside the Moon');
gui.add(core.options, 'power', 0, 1, .01).name('Sunlight from Tycho');
gui.add(core.options, 'mirror').name('Live reflections');
gui.add(core.plasma.mesh, 'visible').name('Plasma');
gui.add(orbit, 'autoRotate').name('Turn slowly');
gui.add(post, 'antialias').name('Antialiasing (FXAA)');
liquidMetalControls(gui, core.metal.look).close();
plasmaControls(gui, core.plasma.look).close();
plasmaArcControls(gui, core.arcs.look).close();
plasmaSparkControls(gui, core.sparks.look).close();
plasmaCurrentControls(gui, inside.strings.current.look).close();
if (matchMedia('(max-width: 900px)').matches) gui.close();

let level = -1, resized = true, readout = 0;
addEventListener('resize', () => { resized = true; }, {signal});
function resize() {
  const {pixels, share} = budget.tier, shape = innerWidth / innerHeight, count = Math.min(innerWidth * innerHeight * devicePixelRatio ** 2, pixels);
  renderer.setPixelRatio(1);
  renderer.setSize(Math.round(Math.sqrt(count * shape)), Math.round(Math.sqrt(count / shape)), false);
  const samples = share > SMOOTH.share ? SMOOTH.samples : 0;
  if (target.samples !== samples) { target.samples = samples; target.dispose(); }
  target.setSize(canvas.width, canvas.height);
  // The lens keeps its width on a tall screen.
  const half = Math.tan(VIEW.fov * Math.PI / 360) / Math.min(1, shape);
  camera.aspect = shape;
  camera.fov = 2 * Math.atan(half) * 180 / Math.PI;
  camera.updateProjectionMatrix();
  inside.lens(half, canvas.height);
  inside.detail(share);
  core.plasma.setSteps(PLASMA_STEPS.least + Math.round(PLASMA_STEPS.perShare * share));
  level = budget.level;
  resized = false;
}
function draw(dt) {
  if (resized || level !== budget.level) resize();
  if (trip) {
    trip.t = Math.min(1, trip.t + dt / TRIP_SECONDS);
    const s = MathUtils.smootherstep(trip.t, 0, 1), far = MathUtils.lerp(trip.from.length(), trip.to.length(), s);
    // Round the core, never through it.
    camera.position.lerpVectors(trip.from, trip.to, s);
    camera.position.setLength(Math.max(far, 1.3));
    orbit.target.lerpVectors(trip.lookFrom, trip.look, s);
    if (trip.t === 1) trip = null;
  }
  if (flying) craft.advance(dt, read(), camera);
  else orbit.update();
  camera.updateMatrixWorld();
  inside.update(dt, camera);
  inside.reflect();
  renderer.setRenderTarget(target);
  renderer.render(scene, camera);
  if (flying) {
    renderer.autoClear = false;
    renderer.clearDepth();
    craft.draw(camera, dt, core.options.power);
    renderer.autoClear = true;
  }
  renderer.setRenderTarget(null);
  post.draw({color: target.texture, depth: target.depthTexture}, camera, noSun, 0, budget.tier.share, 0, 0, target.samples === 0);
}
function report() {
  const r = camera.position.length(), km = value => value < 10 ? value.toFixed(1) : Math.round(value).toLocaleString('en');
  $('status').textContent = `${budget.fps ? budget.fps.toFixed(0) : '–'} FPS · quality step ${budget.level + 1} of 7`;
  $('flight').textContent = flying
    ? `${km(craft.height)} km above the metal · ${km(craft.speed / 1000)} km/s · nearest thing ${km(craft.gap)} km · pull ${craft.pull.toFixed(2)} g`
    : `${km((r - 1) * UNIT_KM)} km above the metal · pull ${pullAt(r).toFixed(2)} g`;
}
draw(0);
if (!location.search.includes('core-test')) renderer.setAnimationLoop(now => {
  if (document.hidden) return;
  const dt = budget.tick(now);
  if (dt < 0) return;
  draw(dt);
  budget.sample(null);
  if (now - readout > STATUS_REFRESH_MS) { readout = now; report(); }
});
document.body.dataset.ready = 'true';
window.coreTest = {core, inside, camera, orbit, draw, budget, PLACES, fly, land, keys, renderer, report, post, craft: () => craft};
onLeave(() => {
  renderer.setAnimationLoop(null);
  life.abort();
  unbindTouch();
  unbindTap();
  craft?.dispose();
  inside.dispose();
  post.dispose();
  target.depthTexture.dispose();
  target.dispose();
  orbit.dispose();
  gui.destroy();
  renderer.dispose();
});
