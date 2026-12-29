import * as T from 'three';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {createBasicStage} from '../../src/stage/index.js';
import {SKY_GLSL} from '../../src/core/sky.js';
import {customSky} from '../../src/water/index.js';
import {createRiver, loadRiverTextures, RIVER_DEFAULTS} from '../../src/water/river/index.js';
import {benchRenderer, bindResize, onLeave, startFrameLoop, STATUS_REFRESH_MS} from '../kit/page.js';
import {stageControls} from '../kit/controls.js';
import {createBenchPanel} from '../panel.js';
import {riverControls} from './controls.js';
import '../bench.css';

const LAND = {size: 150, cells: 300, colour: 0x4f6b34, valley: .035, rim: 9}; // m, cells, m of rise per m² of distance from the way, m
const WAY = [[-70, -8], [-46, 4], [-24, -6], [-4, 5], [18, -4], [40, 7], [70, -2]]; // m, source to mouth
const VIEW = {eye: [15, 7, 19], look: [-3, 0, 0]}; // m, from the middle of the river's level

const status = document.getElementById('status');
const renderer = benchRenderer(), scene = new T.Scene();
const camera = new T.PerspectiveCamera(48, innerWidth / innerHeight, .1, 600);
const orbit = new OrbitControls(camera, renderer.domElement);
orbit.enableDamping = true;
orbit.maxPolarAngle = Math.PI / 2 - .03;
const stage = createBasicStage({scene, ground: false, skyRadius: 300});
const sky = customSky({glsl: SKY_GLSL, uniforms: stage.skyUniforms});
const settings = {...RIVER_DEFAULTS}, ground = {slope: .05, bumps: 1.2}, parts = {surface: true, rocks: true, cascades: true};
const textures = await loadRiverTextures();

const curve = new T.CatmullRomCurve3(WAY.map(([x, z]) => new T.Vector3(x, 0, z)), false, 'centripetal').getPoints(200);
const wayZ = x => { const k = curve.findIndex(p => p.x >= x); return k < 0 ? curve.at(-1).z : curve[k].z; };
// A valley that falls along +X, with rises across its floor that the river has to deal with.
const land = (x, z) => -x * ground.slope + Math.min(LAND.rim, LAND.valley * (z - wayZ(x)) ** 2 * .35)
  + ground.bumps * (Math.exp(-(((x + 30) / 4) ** 2)) + .7 * Math.exp(-(((x - 26) / 3) ** 2)))
  + .25 * Math.sin(x * .31 + z * .23) * Math.sin(z * .37 - x * .11);
const plane = new T.PlaneGeometry(LAND.size, LAND.size, LAND.cells, LAND.cells).rotateX(-Math.PI / 2);
const field = new T.Mesh(plane, new T.MeshStandardMaterial({color: LAND.colour, roughness: 1}));
scene.add(field);

let river;
function build(reframe) {
  const started = performance.now();
  river?.dispose();
  river = createRiver({points: WAY, heightAt: land, textures, lighting: stage.lighting, sky, ...settings});
  const carved = river.carve(land), {position} = plane.attributes;
  for (let k = 0; k < position.count; k++) position.setY(k, carved(position.getX(k), position.getZ(k)));
  position.needsUpdate = true;
  plane.computeVertexNormals();
  scene.add(river.group);
  show();
  if (reframe) {
    const level = river.levelAt(0, wayZ(0));
    orbit.target.set(...VIEW.look).setY(level);
    camera.position.set(...VIEW.eye).setY(level + VIEW.eye[1]);
  }
  built = `${Math.round(river.length)} m, ${river.falls} falls, computed in ${((performance.now() - started) / 1000).toFixed(1)} s`;
}
let built = '';
function show() { Object.assign(river, parts); }

const gui = createBenchPanel('River');
stageControls(gui, stage, {wind: false});
riverControls(gui, {settings, ground, parts, rebuild: () => build(false), show});
build(true);
const unbind = bindResize(renderer, camera);
let frames = 0, since = 0;
startFrameLoop(renderer, (dt, now) => {
  orbit.update();
  river.update(dt, camera);
  renderer.render(scene, camera);
  frames++;
  if (now - since > STATUS_REFRESH_MS * 4) {
    status.textContent = `${built} · ${Math.round(frames * 1000 / (now - since))} fps`;
    frames = 0; since = now;
  }
});
onLeave(() => {
  unbind(); river.dispose(); textures.dispose(); plane.dispose(); field.material.dispose(); stage.dispose?.(); gui.destroy(); renderer.dispose();
});
