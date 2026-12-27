import * as T from 'three';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {createAssemblySimulation} from '../../src/destruction/assembly-simulation.js';
import {archPath, createTrussAssembly, ringPath, straightPath, towerPath, TRUSS_MODULES} from '../../src/destruction/truss-library.js';
import {createThreeTrussView, createTrussGeometry} from '../../src/destruction/three/truss.js';
import {createBasicStage} from '../../src/stage/index.js';
import {createBenchPanel} from '../panel.js';
import {aimRay, bindSceneTap} from '../kit/input.js';
import {benchRenderer, bindResize, onLeave, startFrameLoop} from '../kit/page.js';
import {trussControls} from './controls.js';
import '../bench.css';

const HEIGHT = 9, ARCH_RISE = .3, TOWER_HEAD = [.3, .7];   // m the girder hangs above the ground; share of the span; of the foot, and the least width in m
const RING_LEAST = 8, GROUND_GAP = 1.2;                   // modules in a ring; m under it
const state = {module: 'bridgeGirder', shape: 'girder', count: 4, detail: 'full', mass: 9000, speed: 60};
const renderer = benchRenderer();
renderer.shadowMap.enabled = true;
const scene = new T.Scene(), camera = new T.PerspectiveCamera(42, innerWidth / innerHeight, .1, 900), stage = createBasicStage({scene});
const orbit = new OrbitControls(camera, renderer.domElement);
orbit.enableDamping = true;
const steel = new T.MeshStandardMaterial({color: 0x9aa3ad, metalness: .55, roughness: .5, vertexColors: true}), concrete = new T.MeshStandardMaterial({color: 0x8b8a84, roughness: .95});
const box = new T.BoxGeometry(1, 1, 1), ball = new T.SphereGeometry(1, 24, 16), iron = new T.MeshStandardMaterial({color: 0x30343a, metalness: .7, roughness: .4});
const posts = new T.Group(), shots = [];
scene.add(posts);
let definition, still = null, run = null, view = null;

function assemble() {
  const m = TRUSS_MODULES[state.module], {shape} = state, length = m.length * state.count;
  if (shape === 'girder') return createTrussAssembly({module: state.module, count: state.count, path: straightPath(length, HEIGHT)});
  if (shape === 'arch') return createTrussAssembly({module: state.module, count: state.count, path: archPath(length, length * ARCH_RISE, m.height / 2)});
  const head = Math.max(TOWER_HEAD[0], TOWER_HEAD[1] / Math.min(m.width, m.height));
  if (shape === 'tower') return createTrussAssembly({module: state.module, count: state.count, path: towerPath(length), taper: t => 1 - (1 - head) * t, anchors: 'start'});
  const count = Math.max(RING_LEAST, state.count), radius = m.length * count / (2 * Math.PI), low = radius + m.height / 2 + GROUND_GAP;
  return createTrussAssembly({module: state.module, count, path: ringPath(radius, low), closed: true, anchors: ([, y]) => y < low - radius * .92});
}
function clear() {
  run?.dispose();
  view?.dispose();
  if (still) { scene.remove(still); still.geometry.dispose(); }
  for (const shot of shots) scene.remove(shot);
  shots.length = 0;
  posts.clear();
  run = view = still = null;
}
function rebuild() {
  clear();
  try { definition = assemble(); }
  catch (error) { document.getElementById('status').textContent = error.message; return; }
  still = new T.Mesh(createTrussGeometry(definition, {detail: state.detail}), steel);
  still.castShadow = still.receiveShadow = true;
  scene.add(still);
  for (const {position: [x, y, z]} of definition.nodes.filter(n => n.anchor && n.position[1] > .3)) {
    const post = new T.Mesh(box, concrete);
    post.scale.set(.7, y, .7);
    post.position.set(x, y / 2 - .2, z);
    post.castShadow = post.receiveShadow = true;
    posts.add(post);
  }
  still.geometry.computeBoundingSphere();
  const {center, radius} = still.geometry.boundingSphere;
  orbit.target.copy(center);
  camera.position.copy(center).add(new T.Vector3(.55, .3, 1).normalize().multiplyScalar(radius * 2.1 / Math.min(1, camera.aspect)));
  report();
}
function report(extra = '') {
  const triangles = still ? still.geometry.getAttribute('position').count / 3 : 0;
  document.getElementById('status').textContent = `${definition.metadata.truss.count} modules · ${definition.members.length} members · ${definition.nodes.length} joints${triangles ? ` · ${Math.round(triangles / 1000)}k triangles` : ''}${extra}`;
}
const ray = new T.Raycaster(), near = new T.Vector3();
function fire(point) {
  if (!run) {
    run = createAssemblySimulation({scene: 'building', definition});
    view = createThreeTrussView({system: run.system, scene, material: steel});
    scene.remove(still);
    still.geometry.dispose();
    still = null;
  }
  run.command({type: 'fire', target: point.toArray(), mass: state.mass, speed: state.speed, origin: camera.position.toArray()});
}
const unbindTap = bindSceneTap(renderer.domElement, event => {
  const hit = aimRay(ray, event, renderer.domElement, camera).intersectObject(view?.mesh ?? still, false)[0];
  if (hit) return fire(hit.point);
  // Through a gap in the lattice: take the joint nearest to the finger.
  const joints = run?.system.hubs.map(hub => hub.position) ?? definition.nodes.map(node => new T.Vector3(...node.position));
  const gaps = joints.map(p => ray.ray.distanceToPoint(near.copy(p))), least = Math.min(...gaps), {width, height} = definition.metadata.truss.module;
  if (least < Math.max(width, height) / 2) fire(near.copy(joints[gaps.indexOf(least)]));
});
const gui = createBenchPanel('Trusses');
trussControls(gui, state, {rebuild});
const unbindResize = bindResize(renderer, camera);
rebuild();
startFrameLoop(renderer, dt => {
  if (run) {
    run.advance(dt);
    view.update();
    const flying = run.snapshot().shots ?? [];
    flying.forEach((shot, i) => {
      shots[i] ??= Object.assign(new T.Mesh(ball, iron), {castShadow: true});
      if (!shots[i].parent) scene.add(shots[i]);
      shots[i].scale.setScalar(shot.radius);
      shots[i].position.fromArray(shot.body.position);
    });
    report(` · ${run.system.members.filter(m => m.broken).length} broken`);
  }
  orbit.update();
  renderer.render(scene, camera);
});
document.body.dataset.ready = 'true';
window.trussBench = {state, rebuild, fire, camera, orbit, run: () => run};
onLeave(() => {
  renderer.setAnimationLoop(null);
  unbindTap();
  unbindResize();
  clear();
  for (const resource of [steel, concrete, iron, box, ball]) resource.dispose();
  stage.dispose?.();
  orbit.dispose();
  gui.destroy();
  renderer.dispose();
});
