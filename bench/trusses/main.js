import * as T from 'three';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {createAssemblySimulation} from '../../src/destruction/assembly-simulation.js';
import {applySteelFinish} from '../../src/destruction/three/steel-finish.js';
import {createThreeTrussView, createTrussGeometry} from '../../src/destruction/three/truss.js';
import {createCameraDirector, createCameraPostPanel} from '../../src/camera/index.js';
import {createWeatherSurfaceMaterial} from '../../src/surface/index.js';
import {createBenchPanel} from '../panel.js';
import {aimRay, bindSceneTap} from '../kit/input.js';
import {benchRenderer, bindResize, onLeave, startFrameLoop, STATUS_REFRESH_MS} from '../kit/page.js';
import {mountWeatherControls} from '../kit/weather.js';
import {createTrussCables} from './cables.js';
import {trussControls} from './controls.js';
import {createTrussLight} from './light.js';
import {assemble} from './shapes.js';
import {createTravel} from './travel.js';
import '../../src/camera/panel.css';
import '../bench.css';
import './style.css';

const VIEW = {fov: 42, near: .08, far: 2000, from: [.42, .06, 1], apart: 2}, POST = {size: .7, sunk: .2, least: .3};   // concrete posts under held joints, m
const SHADOW_ONLY = 29;                                                     // layer no camera sees: the caster there has no rivets
const touch = matchMedia('(pointer: coarse)').matches;
const state = {scene: 'Golden hour', quality: touch ? 'Medium' : 'Full', module: 'boxGirder', shape: 'girder', count: 4, cables: true, mass: 9000, speed: 60};
const $ = id => document.getElementById(id);
const renderer = benchRenderer(), scene = new T.Scene(), camera = new T.PerspectiveCamera(VIEW.fov, innerWidth / innerHeight, VIEW.near, VIEW.far);
const light = await createTrussLight({renderer, scene, camera, touch});
light.setQuality(state.quality);
light.setScene(state.scene);
const steel = createWeatherSurfaceMaterial({vertexColors: false, envMapIntensity: 1}, {weather: light.wet, puddles: 0}), look = applySteelFinish(steel);
const concrete = createWeatherSurfaceMaterial({color: 0x8b8a84, roughness: .95}, {weather: light.wet}), iron = new T.MeshStandardMaterial({color: 0x30343a, metalness: .7, roughness: .4});
const box = new T.BoxGeometry(1, 1, 1), ball = new T.SphereGeometry(1, 24, 16), posts = new T.Group(), shots = [];
scene.add(posts);

// The hand turns one camera, the trip moves another, the director shows either.
const eye = new T.PerspectiveCamera(VIEW.fov, 1, VIEW.near, VIEW.far), orbit = new OrbitControls(eye, renderer.domElement), travel = createTravel(renderer.domElement);
Object.assign(orbit, {enableDamping: true, maxPolarAngle: Math.PI * .495});
const director = createCameraDirector(camera).register('free', () => eye).register('travel', travel.rig);
let shape = null, still = null, caster = null, run = null, view = null, cables = null;

function clear() {
  for (const part of [run, view, cables]) part?.dispose();
  for (const mesh of [still, caster]) if (mesh) { scene.remove(mesh); mesh.geometry.dispose(); }
  for (const shot of shots) scene.remove(shot);
  shots.length = 0;
  posts.clear();
  run = view = cables = still = caster = null;
}
function rebuild() {
  if (director.selected === 'travel') leave();
  clear();
  try { shape = assemble(state); }
  catch (error) { $('status').textContent = error.message; return; }
  const {definition} = shape;
  still = new T.Mesh(createTrussGeometry(definition), steel);
  still.receiveShadow = true;
  caster = new T.Mesh(createTrussGeometry(definition, {detail: 'joints'}), steel);
  caster.castShadow = true;
  caster.layers.set(SHADOW_ONLY);
  scene.add(still, caster);
  for (const {position: [x, y, z]} of definition.nodes.filter(n => n.anchor && n.position[1] > POST.least)) {
    const post = new T.Mesh(box, concrete);
    post.scale.set(POST.size, y, POST.size);
    post.position.set(x, y / 2 - POST.sunk, z);
    post.castShadow = post.receiveShadow = true;
    posts.add(post);
  }
  still.geometry.computeBoundingSphere();
  const {center, radius} = still.geometry.boundingSphere;
  orbit.target.copy(center);
  eye.position.copy(center).add(new T.Vector3(...VIEW.from).normalize().multiplyScalar(radius * VIEW.apart / Math.min(1, camera.aspect)));
  hang();
  light.fit(definition, center);
}
function hang() {
  cables?.dispose();
  cables = state.cables ? createTrussCables({scene, definition: shape.definition}) : null;
  if (run) cables?.follow(run.system.hubs);
}
const ray = new T.Raycaster(), near = new T.Vector3();
function fire(point) {
  if (!run) {
    run = createAssemblySimulation({scene: 'building', definition: shape.definition});
    view = createThreeTrussView({system: run.system, scene, material: steel});
    cables?.follow(run.system.hubs);
    for (const mesh of [still, caster]) { scene.remove(mesh); mesh.geometry.dispose(); }
    still = caster = null;
    light.follow(run.system.hubs);
  }
  run.command({type: 'fire', target: point.toArray(), mass: state.mass, speed: state.speed, origin: camera.position.toArray()});
}
// Breaking a truss asks too much of a tablet: there it only stands.
const unbindTap = touch ? () => {} : bindSceneTap(renderer.domElement, event => {
  const hit = aimRay(ray, event, renderer.domElement, camera).intersectObject(view?.mesh ?? still, false)[0];
  if (hit) return fire(hit.point);
  // Through a gap in the lattice: take the joint nearest to the finger.
  const joints = run?.system.hubs.map(hub => hub.position) ?? shape.definition.nodes.map(node => new T.Vector3(...node.position));
  const gaps = joints.map(p => ray.ray.distanceToPoint(near.copy(p))), least = Math.min(...gaps), {width, height} = shape.definition.metadata.truss.module;
  if (least < Math.max(width, height) / 2) fire(near.copy(joints[gaps.indexOf(least)]));
});
function leave() {
  director.select('free');
  orbit.enabled = true;
  $('travel').textContent = 'Travel inside';
  document.body.classList.remove('travelling');
}
function enter() {
  travel.start(shape);
  director.select('travel');
  orbit.enabled = false;
  $('travel').textContent = 'Leave';
  document.body.classList.add('travelling');
}
$('travel').addEventListener('click', () => (director.selected === 'travel' ? leave() : enter()));

const gui = createBenchPanel('Trusses');
rebuild();
trussControls(gui, state, {touch, rebuild, light, cables: () => { hang(); light.receive(); }, steel: look});
if (touch) gui.close();
else document.querySelector('.intro').textContent += ' Tap the steel to fire at it.';
const aside = document.querySelector('aside'), weatherUI = mountWeatherControls(light.weather, aside), postUI = createCameraPostPanel({post: light.post, parent: aside});
const unbindResize = bindResize(renderer, camera);
let shown = 0, frames = 0;
function report(now) {
  const {definition} = shape, fps = frames * 1000 / (now - shown), broken = run ? ` · ${run.system.members.filter(m => m.broken).length} broken` : '';
  $('status').textContent = `${fps.toFixed(0)} FPS · ${definition.metadata.truss.count} modules · ${definition.members.length} members · ${cables?.count ?? 0} cables${broken}`;
  shown = now;
  frames = 0;
}
function step(dt) {
  if (run) {
    run.advance(dt);
    view.update();
    run.snapshot().shots.forEach((shot, i) => {
      shots[i] ??= Object.assign(new T.Mesh(ball, iron), {castShadow: true, receiveShadow: true});
      if (!shots[i].parent) scene.add(shots[i]);
      shots[i].scale.setScalar(shot.radius);
      shots[i].position.fromArray(shot.body.position);
    });
  }
  cables?.update(dt, light.weather.view.environment.wind);
  orbit.update();
  director.update(dt, {});
  if (director.selected === 'travel' && travel.done) leave();
  light.draw(dt);
  weatherUI.sync();
}
if (!location.search.includes('truss-test')) startFrameLoop(renderer, (dt, now) => {
  step(dt);
  frames++;
  if (now - shown > STATUS_REFRESH_MS) report(now);
});
document.body.dataset.ready = 'true';
window.trussBench = {state, rebuild, fire, step, camera, eye, orbit, light, travel, enter, leave, director, renderer, cables: () => cables, run: () => run, shape: () => shape};
onLeave(() => {
  renderer.setAnimationLoop(null);
  unbindTap();
  unbindResize();
  clear();
  travel.dispose();
  weatherUI.dispose();
  postUI.dispose();
  light.dispose();
  for (const resource of [steel, concrete, iron, box, ball]) resource.dispose();
  orbit.dispose();
  gui.destroy();
  renderer.dispose();
});
