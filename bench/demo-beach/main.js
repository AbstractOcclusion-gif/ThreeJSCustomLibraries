// Beach demo: the ocean's surf on a bay of the terrain module, under the weather at the end of the day. The parts are the kit's:
// ground.js and bay.js are the terrain, layout.js says where things stand, and this file puts them together.
import * as THREE from 'three';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {createBenchPanel} from '../panel.js';
import {createLighting} from '../../src/core/lighting.js';
import {createSunShadows, createVolumetricLight} from '../../src/lighting/index.js';
import {createSurfSpray, Motes} from '../../src/particles/water/index.js';
import {createOceanSurface, createWaterQuality, skyFromWeather} from '../../src/water/index.js';
import {createDemoLife} from '../kit/life.js';
import {BENCH_PIXEL_RATIO, benchRenderer, bindResize, onLeave, startFrameLoop, STATUS_REFRESH_MS} from '../kit/page.js';
import {createSeaFrame} from '../kit/sea-frame.js';
import {createShadowReceivers} from '../kit/shadow-receivers.js';
import {createCameraShots} from '../kit/shots.js';
import {createBenchWeather, mountWeatherControls} from '../kit/weather.js';
import {qualityControls} from '../demo-ocean/quality-controls.js';
import {createShoreRocks} from '../demo-ocean/shore-rocks.js';
import {surfControls} from '../demo-ocean/surf-controls.js';
import {createBay, SHORE_HALF} from './bay.js';
import {createBeachGround} from './ground.js';
import {DAY, LIFE, LIGHT, ROCKS, SEA, SHOTS, SURFACE, VIEW, WINDOWS, GROUND_REACH} from './layout.js';
import '../bench.css';

const $ = id => document.getElementById(id);
const {world, shoreZ} = createBay();
const groundAt = (x, z) => world.heightAt(x, z), place = ([x, y, z]) => new THREE.Vector3(x, y, z + shoreZ);

const renderer = benchRenderer();
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(VIEW.fov, innerWidth / innerHeight, VIEW.near, VIEW.far);
const controls = new OrbitControls(camera, renderer.domElement);
camera.position.copy(place(VIEW.from)); controls.target.copy(place(VIEW.to));
controls.enableDamping = true; controls.minDistance = VIEW.closest; controls.maxDistance = VIEW.farthest; controls.update();

const weather = await createBenchWeather({scene, renderer, camera, lightTarget: controls.target, initial: 'clear', hour: DAY.hour, precipitation: false});
weather.system.day.configure({noonAzimuth: DAY.sunsetAzimuth - (DAY.hour - 12) * 15});   // the sun goes 15 degrees an hour
weather.system.weather.windHeading = SEA.heading;
const {environment} = weather.view;

const shadows = createSunShadows({renderer, cascades: LIGHT.shadowCascades, distance: LIGHT.shadowDistance}), sunCover = [shadows.sun, weather.view.sunCover];
const volumetric = createVolumetricLight({renderer, sun: sunCover, density: LIGHT.airDensity});
const lighting = createLighting({sun: sunCover, environment});
const shadowReceivers = createShadowReceivers(scene, shadows, weather.view);

const ocean = createOceanSurface({renderer, sky: skyFromWeather(weather.view), ...WINDOWS, sun: sunCover, ...SURFACE});
ocean.setEnvironment(environment);
ocean.setShore(groundAt, {centerX: 0, centerZ: shoreZ, half: SHORE_HALF, offFieldDepth: SEA.offFieldDepth});
const ground = await createBeachGround({scene, renderer, world, sea: ocean.shoreBinding});
ground.clipmap.update(controls.target.x, controls.target.z);
const groundFocus = new THREE.Vector3();   // the fine ground stands where the camera looks: turning round it then moves no ring
const rocks = createShoreRocks({scene, ocean, coast: {collisionHeightAt: groundAt}, layout: ROCKS.map(([x, z, size, seed]) => [x, z + shoreZ, size, seed])});
const life = await createDemoLife({scene, ground: groundAt, centre: [LIFE.centre[0], LIFE.centre[1] + shoreZ], environment, lighting, plants: LIFE.plants,
  camp: [LIFE.camp[0], LIFE.camp[1] + shoreZ],
  fish: {bounds: new THREE.Box3(place(LIFE.fish.from), place(LIFE.fish.to)), counts: LIFE.fish.counts, size: LIFE.fish.size, surfaceHeight: () => LIFE.fish.to[1]}});

const sea = createSeaFrame({renderer, scene, camera, ocean, weather, volumetric, shadows, lighting});
const skyLight = weather.view.uniforms;
const spray = createSurfSpray({THREE, scene: sea.fxScene, surface: ocean.shoreBinding, depth: sea.fxDepth, rocks: ocean.rocks,
  lighting: {uSunCol: skyLight.uSunCol, uFxAmbient: skyLight.uAmb}});
const motes = new Motes({scene, sun: skyLight.uSunCol, ambient: skyLight.uAmb, optics: sea.waterline.uniforms, caustics: ocean.caustics});

// On a tablet the light in the air costs as much as the sea: it starts off there, and the panel turns it on.
const touch = matchMedia('(pointer: coarse)').matches, COMPUTER_LEVEL = 6;
const gui = createBenchPanel('Beach demo'), light = {air: !touch};
const shots = createCameraShots({camera, controls, shots: Object.fromEntries(Object.entries(SHOTS).map(([id, {target, ...shot}]) => [id, {...shot, target: place(target)}]))});
shots.addTo(gui);
gui.add(life, 'ignite').name('Light the camp fire');
gui.add(life, 'resetFire').name('Put it out');
gui.add(weather.system.day.settings, 'hour', 5, 21, .05).name('Hour of the day').listen();
gui.add(light, 'air').name('Light in the air');
surfControls(gui, ocean, spray);
const quality = createWaterQuality({ocean, startLevel: touch ? undefined : COMPUTER_LEVEL});
const fitPicture = () => renderer.setPixelRatio(quality.pixelRatio(innerWidth, innerHeight, Math.min(devicePixelRatio, BENCH_PIXEL_RATIO)));
qualityControls(gui, quality, fitPicture);
fitPicture();
if (touch) gui.close();
const weatherUI = mountWeatherControls(weather), unbindResize = bindResize(renderer, camera, fitPicture);

shadowReceivers.update();   // everything stands by now
let lastStatus = -Infinity;
startFrameLoop(renderer, (dt, now) => {
  if (quality.tick(now)) fitPicture();
  if (!shots.update(dt)) controls.update();
  camera.position.y = Math.max(camera.position.y, groundAt(camera.position.x, camera.position.z) + VIEW.overGround);
  weather.system.update(dt); weather.view.update(dt);
  ground.update(dt, groundFocus.subVectors(shots.target, camera.position).clampLength(0, GROUND_REACH).add(camera.position), weather.system.weather);
  life.update(dt, camera);
  ocean.update(dt, undefined, camera.position, undefined, sea.level.submerged ? camera.position : shots.target);
  const {height} = sea.sample(dt);
  motes.update(dt, {cameraPosition: camera.position, height, viewportHeight: Math.max(1, ocean.viewport.y)});
  sea.draw({waterType: SEA.waterType, airLight: light.air});
  if (now - lastStatus > STATUS_REFRESH_MS) {
    lastStatus = now; weatherUI.sync();
    $('status').textContent = `${quality.fps.toFixed(0)} fps · ${renderer.domElement.width}×${renderer.domElement.height} · quality ${quality.level + 1}\n${weather.system.weather.dominant} · ${weather.hourLabel(weather.system.day.hour)}`
      + (ground.missing.length ? `\nTexture sets not bundled: ${ground.missing.join(', ')}` : '');
  }
});
document.body.dataset.ready = 'true';
window.beachDemo = {renderer, scene, camera, controls, world, shoreZ, ocean, weather, ground, life, quality, shots, sea};
onLeave(() => {
  renderer.setAnimationLoop(null);
  unbindResize();
  for (const part of [weatherUI, motes, spray, sea, life, rocks, ground, ocean, shadowReceivers, volumetric, shadows]) part.dispose();
  weather.view.dispose(); controls.dispose(); gui.destroy(); renderer.dispose();
});
