// Diorama demo: a block of coast from an authored mesh, with the ocean's surf running up it. The mesh gives the shore its ground
// (createMeshHeights), the ocean is cut to the block (setBounds) and a water chunk closes its sides.
import * as THREE from 'three';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {createBenchPanel} from '../panel.js';
import {createLighting} from '../../src/core/lighting.js';
import {createVolumetricLight} from '../../src/lighting/index.js';
import {createSurfSpray} from '../../src/particles/water/index.js';
import {applyShoreWetness, createMeshHeights} from '../../src/terrain/index.js';
import {createOceanSurface, createWaterChunks, createWaterQuality, skyFromWeather} from '../../src/water/index.js';
import {captureControls} from '../kit/capture.js';
import {BENCH_PIXEL_RATIO, benchRenderer, bindResize, onLeave, startFrameLoop, STATUS_REFRESH_MS} from '../kit/page.js';
import {createSeaFrame} from '../kit/sea-frame.js';
import {createShadowReceivers} from '../kit/shadow-receivers.js';
import {createCameraShots} from '../kit/shots.js';
import {createBenchWeather, mountWeatherControls} from '../kit/weather.js';
import {qualityControls} from '../demo-ocean/quality-controls.js';
import {surfControls} from '../demo-ocean/surf-controls.js';
import {createCoastShadows} from './coast-shadows.js';
import {createAlgae} from './algae.js';
import {createReefFish} from './reef.js';
import {createSkiff} from './skiff.js';
import {CAUSTICS, ALGAE, BLOCK, DAY, LIGHT, MESH, SEA, SHORE, SHOTS, SURF, SURFACE, VIEW} from './layout.js';
import '../bench.css';

const $ = id => document.getElementById(id), vector = array => new THREE.Vector3(...array), {clamp} = THREE.MathUtils;
const MESH_URL = new URL('../../assets/diorama/coast.glb', import.meta.url).href;

const renderer = benchRenderer();
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(VIEW.fov, innerWidth / innerHeight, VIEW.near, VIEW.far);
const controls = new OrbitControls(camera, renderer.domElement);
camera.position.copy(vector(VIEW.from)); controls.target.copy(vector(VIEW.to));
controls.enableDamping = true; controls.minDistance = VIEW.closest; controls.maxDistance = VIEW.farthest; controls.update();

const {scene: coast} = await new GLTFLoader().loadAsync(MESH_URL).catch(error => {
  $('error').hidden = false; $('error').textContent = 'The mesh could not be loaded.';
  throw error;
});
coast.scale.setScalar(MESH.scale);
coast.position.y = -MESH.level * MESH.scale;   // still water stands at 0
const heights = createMeshHeights(coast, {cell: MESH.heightCell, outside: SHORE.outside}), {bounds} = heights;
const halfX = (bounds.max.x - bounds.min.x) / 2, halfZ = (bounds.max.z - bounds.min.z) / 2;
// Past the ragged edge of the mesh its last ground goes on, or its cut sides would be shores of their own.
const groundAt = (x, z) => heights.heightAt(clamp(x, -SHORE.inset * halfX, SHORE.inset * halfX), clamp(z, -SHORE.inset * halfZ, SHORE.inset * halfZ));

const weather = await createBenchWeather({scene, renderer, camera, lightTarget: controls.target, initial: DAY.weather, hour: DAY.hour, precipitation: false});
weather.system.day.configure({noonAzimuth: DAY.sunAzimuth - (DAY.hour - 12) * 15});   // the sun goes 15 degrees an hour
weather.system.weather.windHeading = SEA.heading;
const {environment} = weather.view, sky = skyFromWeather(weather.view);
const shadows = createCoastShadows(renderer, bounds, LIGHT.shadowBlend), sunCover = [shadows.sun, weather.view.sunCover];
const volumetric = createVolumetricLight({renderer, sun: sunCover, density: LIGHT.airDensity});
const lighting = createLighting({sun: sunCover, environment}), shadowReceivers = createShadowReceivers(scene, shadows, weather.view);

const ocean = createOceanSurface({renderer, sky, caustics: CAUSTICS, exclusion: true, sun: sunCover, ...SURFACE});
ocean.setEnvironment(environment);
ocean.setShore(groundAt, {half: SHORE.half, shore: {resolution: SHORE.resolution}, surf: SURF, offFieldDepth: -groundAt(0, halfZ)});
const front = BLOCK.front * halfZ, back = BLOCK.back * halfZ, floor = bounds.min.y * -BLOCK.floor;
const block = {centerX: 0, centerZ: (front + back) / 2, halfX: BLOCK.halfX * halfX, halfZ: (front - back) / 2};
ocean.setBounds(block);
const chunks = createWaterChunks({renderer, ocean, sky});
// Twice as tall as the water is deep and half full, so that its level at rest is 0 and the waves have room.
const water = chunks.add({top: 'sea', fill: .5, position: [0, 0, block.centerZ], size: [block.halfX * 2, -floor * 2, block.halfZ * 2], waterType: SEA.waterType, density: SEA.density, bodyLight: SEA.bodyLight});

// Wet materials share the ocean's caustic map. Give only their binding a separate
// strength so the underwater shafts and the beams through the glass keep their light.
const objectCaustics = {value: LIGHT.objectCaustics};
ocean.shoreBinding.uniforms.uCausticStrength = objectCaustics;
coast.traverse(mesh => {
  if (!mesh.isMesh) return;
  mesh.castShadow = mesh.receiveShadow = true;
  mesh.material.metalness = MESH.metalness;
  applyShoreWetness(mesh.material, ocean.shoreBinding, {bounds: block});
});
scene.add(coast);
const skiff = await createSkiff({scene, ocean, ground: groundAt, bounds: block});
const fish = await createReefFish({ocean, ground: groundAt, bounds: block});
scene.add(fish.group);
const algae = await createAlgae({scene, ocean, ground: groundAt, bounds: block});

const sea = createSeaFrame({renderer, scene, camera, ocean, weather, volumetric, shadows, lighting}), skyLight = weather.view.uniforms;
// The camera's local waterline can tilt metres above the distant beach. Clip the
// spray against the captured coast and waves alone, even from outside the block.
sea.fxDepth.uniforms.uFxPlaneOn.value = 0;
const spray = createSurfSpray({THREE, scene: sea.fxScene, surface: ocean.shoreBinding, depth: sea.fxDepth, bounds: block,
  lighting: {uSunCol: skyLight.uSunCol, uFxAmbient: skyLight.uAmb}});

const gui = createBenchPanel('Diorama demo'), light = {air: false};   // little air around a block, and it costs as much as the sea
const shots = createCameraShots({camera, controls, shots: Object.fromEntries(Object.entries(SHOTS).map(([id, {target, ...shot}]) => [id, {...shot, target: vector(target)}]))});
shots.addTo(gui);
gui.add(weather.system.day.settings, 'hour', 5, 21, .05).name('Hour of the day').listen();
gui.add(light, 'air').name('Light in the air');
const waterFolder = gui.addFolder('Water');
waterFolder.add(objectCaustics, 'value', 0, 1, .01).name('Caustics on objects');
for (const [key, max, label] of [['density', 3, 'Density'], ['bodyLight', 1, 'Its own colour'], ['reflection', 2, 'Reflection on the sides'], ['godRays', .3, 'God rays'], ['godRaysAbove', 1, 'Rays seen from above'], ['shaftLength', 30, 'Length of the rays (m)']])
  waterFolder.add(water.settings, key, key === 'shaftLength' ? 1 : 0, max, .01).name(label).onChange(() => water.apply());
surfControls(gui, ocean, spray, SURF);
const touch = matchMedia('(pointer: coarse)').matches, COMPUTER_LEVEL = 6;
const quality = createWaterQuality({ocean, startLevel: touch ? undefined : COMPUTER_LEVEL});
const fitPicture = () => renderer.setPixelRatio(quality.pixelRatio(innerWidth, innerHeight, Math.min(devicePixelRatio, BENCH_PIXEL_RATIO)));
qualityControls(gui, quality, fitPicture);
fitPicture();
if (touch) gui.close();
const weatherUI = mountWeatherControls(weather), unbindResize = bindResize(renderer, camera, fitPicture);
// A tap on the plants bends them away; a drag turns the camera.
const finger = new THREE.Raycaster(), pressed = new THREE.Vector2(), aside = new THREE.Vector3();
renderer.domElement.addEventListener('pointerdown', event => pressed.set(event.clientX, event.clientY));
renderer.domElement.addEventListener('pointerup', event => {
  if (pressed.distanceTo({x: event.clientX, y: event.clientY}) > ALGAE.touch.slip) return;
  finger.setFromCamera(new THREE.Vector2(event.clientX / innerWidth * 2 - 1, 1 - event.clientY / innerHeight * 2), camera);
  const hit = finger.intersectObject(coast, true)[0]?.point;
  if (!hit) return;
  aside.setFromMatrixColumn(camera.matrixWorld, 0).setY(0).setLength(ALGAE.touch.length / 2);
  algae.touch({fromX: hit.x - aside.x, fromZ: hit.z - aside.z, toX: hit.x + aside.x, toZ: hit.z + aside.z, radius: ALGAE.touch.radius});
});
const insideBlock = ({x, z}) => Math.abs(x - block.centerX) < block.halfX && Math.abs(z - block.centerZ) < block.halfZ;

const still = new THREE.Vector3(0, 0, block.centerZ);   // the sea and its windows stay on the block, whatever the camera does
const frustum = new THREE.Frustum(), projection = new THREE.Matrix4();
const draw = () => {
  // The hidden hull costs two depth passes and a full-frame filter. Test its current
  // world bounds, including on photo captures with a different aspect ratio.
  camera.updateMatrixWorld();
  skiff.hull.updateWorldMatrix(true, false);
  frustum.setFromProjectionMatrix(projection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
  sea.draw({waterType: SEA.waterType, airLight: light.air, excludeHulls: frustum.intersectsObject(skiff.hull), underwater: insideBlock(camera.position)});
  water.mesh.updateMatrixWorld();
  if (frustum.intersectsObject(water.mesh)) chunks.render(camera);
};
const capture = captureControls(gui, {name: 'diorama', renderer, camera, scene, draw, quality, resize: fitPicture, status: () => `${quality.fps.toFixed(0)} fps`});
// All receiver materials are installed at startup, including both plant LODs.
shadowReceivers.update();
let lastStatus = -Infinity;
startFrameLoop(renderer, (dt, now) => {
  if (quality.tick(now)) fitPicture();
  if (!shots.update(dt)) controls.update();
  weather.system.update(dt); weather.view.update(dt);
  skiff.step(dt);
  fish.update(dt);
  algae.update(dt, camera);
  ocean.update(dt, undefined, still);
  skiff.sample(camera);
  sea.sample(dt);
  draw();
  capture.frame();
  if (now - lastStatus > STATUS_REFRESH_MS) {
    lastStatus = now; weatherUI.sync();
    $('status').textContent = `${quality.fps.toFixed(0)} fps · ${renderer.domElement.width}×${renderer.domElement.height} · quality ${quality.level + 1}`;
  }
}, {pace: capture.pace});
document.body.dataset.ready = 'true';
window.dioramaDemo = {renderer, scene, camera, controls, ocean, weather, water, coast, skiff, fish, algae, shots, quality, block};
onLeave(() => {
  renderer.setAnimationLoop(null);
  unbindResize();
  for (const part of [capture, weatherUI, skiff, fish, algae, spray, sea, chunks, ocean, shadowReceivers, volumetric, shadows]) part.dispose();
  coast.traverse(mesh => { if (mesh.isMesh) { mesh.geometry.dispose(); for (const key of ['map', 'normalMap', 'roughnessMap', 'metalnessMap']) mesh.material[key]?.dispose(); mesh.material.dispose(); } });
  weather.view.dispose(); controls.dispose(); gui.destroy(); renderer.dispose();
});
