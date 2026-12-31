import * as THREE from 'three';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {createBenchPanel} from '../panel.js';
import {createOceanSurface, createWaterlineComposite, proceduralSky, SurfaceProbes} from '../../src/water/index.js';
import {createBasicStage} from '../../src/stage/index.js';
import {benchRenderer, bindResize, onLeave, startFrameLoop, STATUS_REFRESH_MS} from '../kit/page.js';
import {stageControls} from '../kit/controls.js';
import {loadOceanLace} from '../kit/assets.js';
import {bindOceanRipples} from './ripples.js';
import {oceanControls} from './controls.js';
import {createStorm} from './storm.js';
import '../bench.css';

const $ = id => document.getElementById(id);
const START_WIND = 8;   // m/s: a moderate sea for the default view
const renderer = benchRenderer();
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(53, innerWidth / innerHeight, .15, 9500);
camera.position.set(18, 6.5, 22);
const controls = new OrbitControls(camera, renderer.domElement); controls.target.set(0, 1, -40); controls.enableDamping = true;
controls.minDistance = 6; controls.maxDistance = 165; controls.maxPolarAngle = Math.PI * .495; controls.enablePan = false; controls.update();
controls.mouseButtons.RIGHT = THREE.MOUSE.ROTATE;
// Standalone: the basic stage gives the sun, light and wind; the ocean draws its own sky through the procedural sky hook.
const stage = createBasicStage({scene, ground: false});
const sky = proceduralSky();
const {laceTexture} = await loadOceanLace();   // staged WebAquarium sheet, else the bundled copy, else the generated one
const ocean = createOceanSurface({renderer, sky, caustics: {}, wake: {}, storm: true, laceTexture});
ocean.setEnvironment(stage.environment);
const waterScene = new THREE.Scene();
waterScene.add(ocean.mesh);
const probes = new SurfaceProbes(ocean.fft, 3, {wake: ocean.wake}), probeStep = 2;
const waterline = createWaterlineComposite(renderer, {caustics: ocean.caustics, sky: sky.uniforms});
const rippleGesture = bindOceanRipples({canvas: renderer.domElement, controls, camera, isWaterline: () => view.waterline, wake: ocean.wake});

const gui = createBenchPanel('Ocean');
const stageUI = stageControls(gui, stage, {onChange: () => sky.setEnvironment(stage.environment)});
const {settings: s, view, orbitPosition, spectrum, applySpectrum} = oceanControls(gui, {ocean, camera, controls, rippleGesture,
  onHeading: heading => { stageUI.state.windHeading = heading; stageUI.apply(); stageUI.folder.controllersRecursive().forEach(c => c.updateDisplay()); },
  bundled: import.meta.glob('../../presets/ocean/*.json')});
Object.assign(stageUI.state, {windSpeed: START_WIND, windHeading: s.heading});
stageUI.folder.controllersRecursive().forEach(c => c.updateDisplay()); stageUI.apply();
// Returns the wind before.
function setWind(speed) {
  const before = stageUI.state.windSpeed;
  stageUI.state.windSpeed = speed; stageUI.apply();
  gui.controllersRecursive().forEach(c => c.updateDisplay());
  return before;
}
const storm = createStorm(gui, {renderer, camera, controls, ocean, spectrum, applySpectrum, setWind});

const unbindResize = bindResize(renderer, camera);
let lastUI = 0, time = 0, submerged = false;
startFrameLoop(renderer, (dt, now) => {
  probes.collect();
  if (view.waterline) {
    camera.position.set(orbitPosition.x, view.eyeHeight, orbitPosition.z);
    camera.lookAt(controls.target.x, view.eyeHeight, controls.target.z);
  } else controls.update();
  stage.update(camera);
  rippleGesture.update(dt);
  storm.update(dt);
  // Wind speed and heading come from the stage environment. The ripples and caustics stand where the camera looks.
  ocean.update(dt, undefined, camera.position, undefined, view.waterline || submerged ? camera.position : controls.target);
  time += dt;
  const {x, z} = camera.position;
  probes.points[0].set(x, 0, z);
  probes.points[1].set(x + probeStep, 0, z);
  probes.points[2].set(x, 0, z + probeStep);
  probes.issue(time, camera.position);
  const [a, b, c] = probes.samples;
  const valid = a.valid && b.valid && c.valid;
  const slopeX = valid ? (b.height - a.height) / probeStep : 0;
  const slopeZ = valid ? (c.height - a.height) / probeStep : 0;
  const height = valid ? a.height + slopeX * (x - a.x) + slopeZ * (z - a.z) : 0;
  submerged = camera.position.y < height;
  const opaque = ocean.captureScene(scene, camera, {waterType: view.waterType});
  const water = ocean.captureWater(waterScene, camera);
  waterline.renderLayers(opaque, water, camera, {height, slopeX, slopeZ, waterType: view.waterType, clarity: s.clarity, godRays: view.godRays});
  storm.draw();
  if (now - lastUI > STATUS_REFRESH_MS) {
    lastUI = now;
    const {fft, clipmap} = ocean;
    $('status').textContent = `wind ${stageUI.state.windSpeed.toFixed(1)} m/s · waves ${fft.effective.significantHeight.toFixed(2)} m
FFT ${fft.resolution}² × ${fft.cascades} · clipmap ${clipmap.levelCount} levels
Wake window ${ocean.wake.resolution}² · ${ocean.wake.halfSize * 2} m
Surface at camera ${a.valid ? a.height.toFixed(2) + ' m' : 'sampling…'}`;
  }
});
document.body.dataset.ready = 'true';
window.oceanBench = {ocean, stage, scene, camera, renderer, probes, controls};
onLeave(() => {
  renderer.setAnimationLoop(null);
  unbindResize();
  rippleGesture.dispose();
  storm.dispose();
  probes.dispose();
  waterline.dispose();
  ocean.dispose();
  laceTexture?.dispose();
  stage.dispose();
  controls.dispose();
  gui.destroy();
  renderer.dispose();
});
