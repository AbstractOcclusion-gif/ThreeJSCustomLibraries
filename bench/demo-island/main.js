// Island demo: a whole island from an authored mesh in the open ocean. The mesh gives the shore its ground (createMeshHeights), so the
// surf runs up it from every side; the sand of seabed.js carries on where the mesh ends.
import * as THREE from 'three';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {createBenchPanel} from '../panel.js';
import {createLighting} from '../../src/core/lighting.js';
import {createSunShadows, createVolumetricLight} from '../../src/lighting/index.js';
import {createSurfSpray, Motes} from '../../src/particles/water/index.js';
import {applyShoreWetness, createMeshHeights} from '../../src/terrain/index.js';
import {createOceanSurface, createWaterQuality, skyFromWeather} from '../../src/water/index.js';
import {captureControls} from '../kit/capture.js';
import {BENCH_PIXEL_RATIO, benchRenderer, bindResize, onLeave, startFrameLoop, STATUS_REFRESH_MS} from '../kit/page.js';
import {createSeaFrame} from '../kit/sea-frame.js';
import {createShadowReceivers} from '../kit/shadow-receivers.js';
import {createCameraShots} from '../kit/shots.js';
import {createBenchWeather, mountWeatherControls} from '../kit/weather.js';
import {qualityControls} from '../demo-ocean/quality-controls.js';
import {surfControls} from '../demo-ocean/surf-controls.js';
import {DAY, LIGHT, MESH, SEA, SEABED, SHORE, SHOTS, SURF, VIEW, WAKE} from './layout.js';
import {createSeabed, createSeabedMesh} from './seabed.js';
import '../bench.css';

const $ = id => document.getElementById(id), vector = array => new THREE.Vector3(...array);
const MESH_URL = new URL('../../assets/island/island.glb', import.meta.url).href;

const renderer = benchRenderer();
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(VIEW.fov, innerWidth / innerHeight, VIEW.near, VIEW.far);
const controls = new OrbitControls(camera, renderer.domElement);
camera.position.copy(vector(VIEW.from)); controls.target.copy(vector(VIEW.to));
controls.enableDamping = true; controls.minDistance = VIEW.closest; controls.maxDistance = VIEW.farthest; controls.update();

const {scene: island} = await new GLTFLoader().loadAsync(MESH_URL).catch(error => {
  $('error').hidden = false; $('error').textContent = 'The mesh could not be loaded.';
  throw error;
});
island.scale.setScalar(MESH.scale);
island.position.y = -MESH.level * MESH.scale;   // still water stands at 0
const heights = createMeshHeights(island, {cell: MESH.heightCell}), {bounds} = heights;
const radius = Math.max(bounds.max.x - bounds.min.x, bounds.max.z - bounds.min.z) / 2, sandAt = createSeabed(radius, SEABED);
const groundAt = (x, z) => Math.max(heights.heightAt(x, z), sandAt(x, z));

const weather = await createBenchWeather({scene, renderer, camera, lightTarget: controls.target, initial: DAY.weather, hour: DAY.hour, precipitation: false});
weather.system.day.configure({noonAzimuth: DAY.sunAzimuth - (DAY.hour - 12) * 15});   // the sun goes 15 degrees an hour
weather.system.weather.windHeading = SEA.heading;
const {environment} = weather.view, sky = skyFromWeather(weather.view);
const shadows = createSunShadows({renderer, distance: LIGHT.shadowDistance}), sunCover = [shadows.sun, weather.view.sunCover];
const volumetric = createVolumetricLight({renderer, sun: sunCover, density: LIGHT.airDensity});
const lighting = createLighting({sun: sunCover, environment}), shadowReceivers = createShadowReceivers(scene, shadows, weather.view);

const ocean = createOceanSurface({renderer, sky, caustics: {}, wake: WAKE, sun: sunCover});
ocean.setEnvironment(environment);
ocean.setShore(groundAt, {half: SHORE.half, shore: {resolution: SHORE.resolution}, surf: SURF, offFieldDepth: SEABED.deep});

const seabed = createSeabedMesh(radius, sandAt, SEABED);
seabed.receiveShadow = true;
applyShoreWetness(seabed.material, ocean.shoreBinding);
island.traverse(mesh => {
  if (!mesh.isMesh) return;
  mesh.castShadow = mesh.receiveShadow = true;
  mesh.material.metalness = MESH.metalness;
  applyShoreWetness(mesh.material, ocean.shoreBinding);
});
scene.add(seabed, island);

const sea = createSeaFrame({renderer, scene, camera, ocean, weather, volumetric, shadows, lighting}), skyLight = weather.view.uniforms;
const spray = createSurfSpray({THREE, scene: sea.fxScene, surface: ocean.shoreBinding, depth: sea.fxDepth,
  lighting: {uSunCol: skyLight.uSunCol, uFxAmbient: skyLight.uAmb}});
const motes = new Motes({scene, sun: skyLight.uSunCol, ambient: skyLight.uAmb, optics: sea.waterline.uniforms, caustics: ocean.caustics});

const gui = createBenchPanel('Island demo'), light = {air: false};   // it costs as much as the sea
const shots = createCameraShots({camera, controls, shots: Object.fromEntries(Object.entries(SHOTS).map(([id, {target, ...shot}]) => [id, {...shot, target: vector(target)}]))});
shots.addTo(gui);
gui.add(weather.system.day.settings, 'hour', 5, 21, .05).name('Hour of the day').listen();
gui.add(light, 'air').name('Light in the air');
surfControls(gui, ocean, spray, SURF);
const touch = matchMedia('(pointer: coarse)').matches, COMPUTER_LEVEL = 6;
const quality = createWaterQuality({ocean, startLevel: touch ? undefined : COMPUTER_LEVEL});
const fitPicture = () => renderer.setPixelRatio(quality.pixelRatio(innerWidth, innerHeight, Math.min(devicePixelRatio, BENCH_PIXEL_RATIO)));
qualityControls(gui, quality, fitPicture);
fitPicture();
if (touch) gui.close();
const weatherUI = mountWeatherControls(weather), unbindResize = bindResize(renderer, camera, fitPicture);
const draw = () => sea.draw({waterType: SEA.waterType, airLight: light.air});
const capture = captureControls(gui, {name: 'island', renderer, camera, scene, draw, quality, resize: fitPicture, status: () => `${quality.fps.toFixed(0)} fps`});
let lastScan = -Infinity, lastStatus = -Infinity;
startFrameLoop(renderer, (dt, now) => {
  if (quality.tick(now)) fitPicture();
  if (!shots.update(dt)) controls.update();
  camera.position.y = Math.max(camera.position.y, groundAt(camera.position.x, camera.position.z) + VIEW.overGround);
  weather.system.update(dt); weather.view.update(dt);
  ocean.update(dt, undefined, camera.position, undefined, sea.level.submerged ? camera.position : shots.target);
  const {height} = sea.sample(dt);
  motes.update(dt, {cameraPosition: camera.position, height, viewportHeight: Math.max(1, ocean.viewport.y)});
  if (now - lastScan > LIGHT.scanSeconds * 1000) { lastScan = now; shadowReceivers.update(); }
  draw();
  capture.frame();
  if (now - lastStatus > STATUS_REFRESH_MS) {
    lastStatus = now; weatherUI.sync();
    $('status').textContent = `${quality.fps.toFixed(0)} fps · ${renderer.domElement.width}×${renderer.domElement.height} · quality ${quality.level + 1}`;
  }
}, {pace: capture.pace});
document.body.dataset.ready = 'true';
window.islandDemo = {renderer, scene, camera, controls, ocean, weather, island, seabed, shots, quality, sea, groundAt};
onLeave(() => {
  renderer.setAnimationLoop(null);
  unbindResize();
  for (const part of [capture, weatherUI, motes, spray, sea, ocean, shadowReceivers, volumetric, shadows]) part.dispose();
  seabed.geometry.dispose(); seabed.material.dispose();
  island.traverse(mesh => { if (mesh.isMesh) { mesh.geometry.dispose(); for (const key of ['map', 'normalMap', 'roughnessMap', 'metalnessMap']) mesh.material[key]?.dispose(); mesh.material.dispose(); } });
  weather.view.dispose(); controls.dispose(); gui.destroy(); renderer.dispose();
});
