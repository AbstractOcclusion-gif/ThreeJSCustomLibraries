import * as THREE from 'three';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {createBenchPanel} from '../panel.js';
import {BOAT_DEFAULTS, BUOYANCY_DEFAULTS, FoamTrail, createOceanSurface, createWaterChunks, createWaterlineComposite, createWaterQuality, SurfaceProbes, skyFromWeather} from '../../src/water/index.js';
import {OceanCoastTerrain} from '../../src/terrain/index.js';
import {createLighting} from '../../src/core/lighting.js';
import {createSunShadows, createVolumetricLight} from '../../src/lighting/index.js';
import {createShadowReceivers} from '../kit/shadow-receivers.js';
import {createSceneFogScope} from '../kit/scene-fog.js';
import {createParticleDepthBinding, createSurfSpray, createWaterSpray, Motes} from '../../src/particles/water/index.js';
import {createOceanFloat} from './float.js';
import {createDemoLife} from '../kit/life.js';
import {createDemoStructures} from '../kit/structures.js';
import {createCameraShots} from '../kit/shots.js';
import {createFixedStep} from '../../src/core/fixed-step.js';
import {BENCH_PIXEL_RATIO, benchRenderer, bindResize, startFrameLoop, STATUS_REFRESH_MS, onLeave} from '../kit/page.js';
import {createBenchWeather, mountWeatherControls} from '../kit/weather.js';
import {loadOceanLace} from '../kit/assets.js';
import {bindOceanRipples} from '../ocean/ripples.js';
import {oceanDemoControls} from './controls.js';
import {qualityControls} from './quality-controls.js';
import {createShoreRocks} from './shore-rocks.js';
import {chunkControls} from './chunk-controls.js';
import {sprayControls} from '../particles/controls.js';
import '../bench.css';

const $ = id => document.getElementById(id);
const CRUISE_THROTTLE = .75, FOCUS_HEIGHT = .2;   // stick share while cruising; m above sea level the camera follows
const renderer = benchRenderer();
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(53, innerWidth / innerHeight, .15, 9500);
camera.position.set(18, 6.5, -108);
const controls = new OrbitControls(camera, renderer.domElement); controls.target.set(0, 2, -175); controls.enableDamping = true;
controls.minDistance = 12; controls.maxDistance = 165; controls.maxPolarAngle = Math.PI * .495; controls.enablePan = false; controls.update();
controls.mouseButtons.RIGHT = THREE.MOUSE.ROTATE;
const weather = await createBenchWeather({scene, renderer, camera, initial: 'cloudy 1', hour: 15});
const environment = weather.view.environment;
const OCEAN_LIGHT = Object.freeze({shadowDistance: 360, airDensity: .0015, receiverScanSeconds: 2});
const shadows = createSunShadows({renderer, distance: OCEAN_LIGHT.shadowDistance});
const sunCover = [shadows.sun, weather.view.sunCover];
const volumetric = createVolumetricLight({renderer, sun: sunCover, density: OCEAN_LIGHT.airDensity});
const shadowReceivers = createShadowReceivers(scene, shadows, weather.view);
const lightSettings = {volumetric: true};
const {aquariumAssets, sheetBase, laceTexture} = await loadOceanLace();
const ocean = createOceanSurface({renderer, sky: skyFromWeather(weather.view), caustics: {}, wake: {}, exclusion: true, laceTexture, sun: sunCover});
const waterScene = new THREE.Scene();
waterScene.add(ocean.mesh);
const terrainLighting = createLighting({sun: sunCover, environment});
const withSceneFog = createSceneFogScope(scene, camera, terrainLighting);
const ISLAND_CENTRE = [0, -220], PLANT_GUST = .4;
const coast = new OceanCoastTerrain({scene, settings: {centerX: ISLAND_CENTRE[0], centerZ: ISLAND_CENTRE[1]}, water: ocean.shoreBinding, onHeightField: ocean.setShore, lighting: terrainLighting});
// One environment for everything: the weather fills it, the ocean, plants, fire, smoke and spray read it.
environment.wind.gust = PLANT_GUST;
ocean.setEnvironment(environment);
const groundAt = (x, z) => coast.collisionHeightAt(x, z);
const shoreRocks = createShoreRocks({scene, ocean, coast});
// Demo layout, metres. Plant lines are ground heights above mean sea: nothing grows on the wave-washed beach below them.
const [islandX, islandZ] = ISLAND_CENTRE, FISH_CEILING = -.6;
const island = await createDemoLife({scene, ground: groundAt, centre: ISLAND_CENTRE, environment, lighting: terrainLighting,
  plants: {radius: 64, treeLine: 6, bushLine: 3.6, grassLine: 2.4, trees: 38, bushes: 70, grass: 16000},
  camp: [islandX + 3, islandZ + 45],   // on the grass edge, toward the default camera
  fish: {bounds: new THREE.Box3(new THREE.Vector3(islandX - 22, -5, islandZ + 92), new THREE.Vector3(islandX + 22, FISH_CEILING, islandZ + 116)),
    counts: {roach: 24, rudd: 12, perch: 6}, size: 1, surfaceHeight: () => FISH_CEILING}});
// The bridge stands in the shallows; its physics ground is the seabed there, so wreckage sinks.
const structures = createDemoStructures({scene, ground: groundAt, camp: island.camp, bridge: [islandX - 78, -6, islandZ + 96], environment, lighting: terrainLighting});
const shots = createCameraShots({camera, controls, shots: {
  island: {radius: 135, height: 42, speed: .1, target: new THREE.Vector3(ISLAND_CENTRE[0], 8, ISLAND_CENTRE[1])},
  camp: {radius: 19, height: 7, speed: .22, target: new THREE.Vector3(island.camp.x + 2, groundAt(island.camp.x, island.camp.z) + 1, island.camp.z)},
  bridge: {radius: 62, height: 14, speed: .15, target: structures.bridgeCentre},
}});
const probes = new SurfaceProbes(ocean.fft, 3, {wake: ocean.wake}), probeStep = 2;
const waterline = createWaterlineComposite(renderer, {caustics: ocean.caustics, sky: weather.view.uniforms, wake: ocean.wake});
const postColor = new THREE.WebGLRenderTarget(1, 1, {type: THREE.HalfFloatType, depthBuffer: false});
const waterPlane = new THREE.Vector4();
const waterChunks = createWaterChunks({renderer, ocean, sky: skyFromWeather(weather.view)});
const fxScene = new THREE.Scene();
const fxDepth = createParticleDepthBinding({THREE, camera, depthTexture: ocean.depthTexture,
  waterDistanceTexture: ocean.waterDistanceTexture, viewport: ocean.viewport, waterPlane});
const skyLight = weather.view.uniforms;
const motes = new Motes({scene, sun: skyLight.uSunCol, ambient: skyLight.uAmb,
  optics: waterline.uniforms, caustics: ocean.caustics});
const spray = createWaterSpray({
  THREE, scene: fxScene, renderer, depth: fxDepth, surface: ocean.shoreBinding,
  lighting: {uniforms: {uSunCol: skyLight.uSunCol, uFxAmbient: skyLight.uAmb},
    direction: skyLight.uSkySun.value, ambient: skyLight.uAmb.value},
  assets: {assetBaseUrl: sheetBase},
});
const surfSpray = createSurfSpray({THREE, scene: fxScene, surface: ocean.shoreBinding, depth: fxDepth, rocks: ocean.rocks,
  lighting: {uSunCol: skyLight.uSunCol, uFxAmbient: skyLight.uAmb}});
const trail = new FoamTrail({renderer, scene: fxScene, surface: ocean.shoreBinding, depth: fxDepth, sheets: spray.sheets,
  skyUniforms: {uSunCol: skyLight.uSunCol, uFxAmbient: skyLight.uAmb}, sunDir: skyLight.uSkySun.value,
  foamTexture: ocean.uniforms.tWhitecap.value});
const boatSettings = {excludeHulls: true, wakeMode: 'footprint', drive: false, follow: true, ...BUOYANCY_DEFAULTS, ...BOAT_DEFAULTS};
let boat, launching = false, disposed = false, removeHullFootprint;
const boatClock = createFixedStep({step: 1 / 60, maxSteps: 3});   // the boat's own rate; at most the 0.05 s a frame may carry
const boatDelta = new THREE.Vector3(), boatFocus = new THREE.Vector3();
function applyBoatSettings() {
 if (!boat?.ready) return;
 boat.buoyancy.applySettings(boatSettings);
 Object.assign(boat.controller.s, boatSettings);
}
async function launchBoat() {
 if (boat || launching) return;
 if (!sheetBase) { $('error').hidden = false; $('error').textContent = 'Stage WebAquarium assets with npm run stage:webaquarium to load the original boat.'; return; }
 launching = true;
 try {
  const {Boat} = await import('../../src/water/ocean/boat.js');
  if (disposed) return;
  boat = new Boat({ocean, assetBaseUrl: aquariumAssets, input: window, emitSplash: spray.emitSplash,
   groundHeightAt: (x, z) => coast.collisionHeightAt(x, z)});
  await boat.load(renderer);
  if (!boat.ready) return;
  applyBoatSettings();
  boat.body.position.set(0, .12, -108);
  boat.body.quaternion.setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI / 2);
  boat.body.applyTo(boat.group);
  scene.add(boat.group);
  boatFocus.set(boat.body.position.x, FOCUS_HEIGHT, boat.body.position.z);
  controls.target.copy(boatFocus);
  camera.position.copy(boatFocus).add(new THREE.Vector3(-12, 10, 9));
  controls.update();
 } catch (error) {
  boat?.dispose(); boat = undefined;
  $('error').hidden = false; $('error').textContent = error.message;
 } finally { launching = false; }
}
function stepBoat(dt) {
 if (!boat?.ready) return;
 boat.collectSamples();
 boat.controller.stick.y = boatSettings.drive ? CRUISE_THROTTLE : 0;
 boatClock.advance(dt, step => boat.step(step));
 if (boatSettings.wakeMode === 'footprint') {
  removeHullFootprint ??= ocean.obstacles.add(boat.exclusionShell.geometry, boat.exclusionShell, () => boat.waterlineY);
 } else if (removeHullFootprint) { removeHullFootprint(); removeHullFootprint = undefined; }
 boat.updateWake(ocean.wake, dt, boatSettings.wakeMode);
 boat.updateSpray(dt);
 boatDelta.set(boat.body.position.x, FOCUS_HEIGHT, boat.body.position.z).sub(boatFocus);
 boatFocus.add(boatDelta);
 if (boatSettings.follow && !view.waterline) { camera.position.add(boatDelta); controls.target.add(boatDelta); }
}
const float = createOceanFloat(scene, ocean, spray.emitSplash);
const rippleGesture = bindOceanRipples({canvas: renderer.domElement, controls, camera, isWaterline: () => view.waterline, wake: ocean.wake,
  isWet: (x, z) => (coast.collisionHeightAt(x, z) ?? -1) < 0});

const gui = createBenchPanel('Ocean coast demo');
const islandActions = gui.addFolder('Island');
islandActions.add(island, 'ignite').name('Light the camp fire');
islandActions.add(island, 'resetFire').name('Reset the camp');
islandActions.add(structures, 'cutRope').name('Cut the rope');
islandActions.add(structures, 'hangRope').name('Hang a new rope');
islandActions.add(structures, 'fireAtBridge').name('Fire at the bridge');
islandActions.add(structures, 'buildBridge').name('Rebuild the bridge');
shots.addTo(islandActions);
gui.addFolder('Light').add(lightSettings, 'volumetric').name('Volumetric light');
sprayControls(gui, {spray, depth: fxDepth}).close();
const wf = mountWeatherControls(weather);
const {settings: s, view, orbitPosition, disposeTrailTextures} = oceanDemoControls(gui, {
  boatSettings, launchBoat, applyBoatSettings, trail, ocean, sheetBase, float, camera, controls, rippleGesture, motes, coast, surfSpray, weather,
  bundled: import.meta.glob('../../presets/ocean/*.json'),
});

const START_LEVEL = matchMedia('(pointer: coarse)').matches ? undefined : 7;   // a computer starts on a sharper picture
const quality = createWaterQuality({ocean, startLevel: START_LEVEL});
const fitPicture = () => renderer.setPixelRatio(quality.pixelRatio(innerWidth, innerHeight, Math.min(devicePixelRatio, BENCH_PIXEL_RATIO)));
qualityControls(gui, quality, fitPicture);
chunkControls(gui, waterChunks, {position: [-3, 4, -141]});   // over the south beach
fitPicture();
const unbindResize = bindResize(renderer, camera, fitPicture);
let lastUI = 0, time = 0, receiverScan = OCEAN_LIGHT.receiverScanSeconds;
startFrameLoop(renderer, (dt, now) => {
  if (quality.tick(now)) fitPicture();
  probes.collect();
  if (view.waterline) {
    camera.position.set(orbitPosition.x, view.eyeHeight, orbitPosition.z);
    camera.lookAt(controls.target.x, view.eyeHeight, controls.target.z);
  } else if (!shots.update(dt)) controls.update();
  weather.system.update(dt); weather.view.update(dt);
  island.update(dt, camera);
  structures.update(dt, camera);
  float.step(dt);
  stepBoat(dt);
  rippleGesture.update(dt);
  ocean.update(dt, undefined, camera.position);   // wind speed and heading come from the shared environment
  spray.update(dt, ocean.wake);
  trail.update(dt, boat);
  trail.inject(ocean.wake);
  time += dt;
  const {x, z} = camera.position;
  probes.points[0].set(x, 0, z);
  probes.points[1].set(x + probeStep, 0, z);
  probes.points[2].set(x, 0, z + probeStep);
  probes.issue(time, camera.position);
  float.issue(time, camera.position);
  boat?.issueSamples(time, camera.position);
  const [a, b, c] = probes.samples;
  const valid = a.valid && b.valid && c.valid;
  const slopeX = valid ? (b.height - a.height) / probeStep : 0;
  const slopeZ = valid ? (c.height - a.height) / probeStep : 0;
  const height = valid ? a.height + slopeX * (x - a.x) + slopeZ * (z - a.z) : 0;
  const submerged = camera.position.y < height;
  motes.update(dt, {cameraPosition: camera.position, height, viewportHeight: Math.max(1, ocean.viewport.y)});
  receiverScan += dt;
  if (receiverScan >= OCEAN_LIGHT.receiverScanSeconds) { receiverScan = 0; shadowReceivers.update(); }
  camera.updateMatrixWorld();
  shadows.render(scene, camera, environment.sun.direction);
  const opaque = withSceneFog(submerged, () => ocean.captureScene(scene, camera, {waterType: view.waterType, excludeHulls: boatSettings.excludeHulls}));
  const water = ocean.captureWater(waterScene, camera);
  const useWeatherPost = !submerged && (lightSettings.volumetric || weather.view.postEnabled);
  if (useWeatherPost) {
    postColor.setSize(opaque.width, opaque.height);
    renderer.setRenderTarget(postColor);
  }
  try {
    waterline.renderLayers(opaque, water, camera, {height, slopeX, slopeZ, waterType: view.waterType, clarity: s.clarity, godRays: view.godRays});
  } finally {
    if (useWeatherPost) renderer.setRenderTarget(null);
  }
  const n = waterline.uniforms.uPlaneN.value;
  waterPlane.set(n.x, n.y, n.z, waterline.uniforms.uPlaneD.value);
  if (useWeatherPost) {
    const frame = {color: postColor.texture, depth: opaque.depthTexture, waterDistance: water.texture, waterPlane};
    weather.view.render(lightSettings.volumetric ? volumetric.capture(scene, camera, environment, frame) : frame);
  }
  const autoClear = renderer.autoClear;
  try {
    renderer.autoClear = false;
    renderer.render(fxScene, camera);
  } finally {
    renderer.autoClear = autoClear;
  }
  waterChunks.render(camera);
  if (now - lastUI > STATUS_REFRESH_MS) {
    lastUI = now; wf.sync();
    const {fft, clipmap} = ocean;
    $('status').textContent = `${quality.fps.toFixed(0)} fps · ${renderer.domElement.width}×${renderer.domElement.height}
${weather.system.weather.dominant} · ${weather.hourLabel(weather.system.day.hour)}
wind ${weather.system.weather.wind.toFixed(1)} m/s · waves ${fft.effective.significantHeight.toFixed(2)} m
FFT ${fft.resolution}² × ${fft.cascades} · clipmap ${clipmap.levelCount} levels
Wake window ${ocean.wake.resolution}² · ${ocean.wake.halfSize * 2} m
Surface at camera ${a.valid ? a.height.toFixed(2) + ' m' : 'sampling…'}${float.active ? '\nBlock submerged ' + Math.round(float.submergedFraction * 100) + '% · droplets ' + spray.active.droplets : ''}${boat?.ready ? '\nBoat ' + boat.speed.toFixed(1) + ' m/s · WASD or arrow keys' : ''}`;
  }
});
document.body.dataset.ready = 'true';
window.oceanBench = {ocean, weather, scene, camera, renderer, probes, island, structures, controls, shots};
onLeave(() => {
  disposed = true;
  renderer.setAnimationLoop(null);
  unbindResize();
  rippleGesture.dispose();
  probes.dispose();
  float.dispose();
  island.dispose();
  structures.dispose();
  removeHullFootprint?.();
  boat?.dispose();
  trail.dispose();
  disposeTrailTextures();
  spray.dispose();
  surfSpray.dispose();
  motes.dispose();
  waterChunks.dispose();
  waterline.dispose();
  postColor.dispose();
  shadowReceivers.dispose();
  volumetric.dispose();
  shadows.dispose();
  shoreRocks.dispose();
  coast.dispose();
  ocean.dispose();
  laceTexture?.dispose();
  weather.view.dispose();
  controls.dispose();
  gui.destroy();
  wf.dispose();
  renderer.dispose();
});
