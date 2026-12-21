import * as THREE from 'three';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {createBenchPanel} from '../panel.js';
import {createWaterSection} from '../../src/water-section/index.js';
import {createImpactSplash, createParticleDepthBinding, createWaterSpray} from '../../src/particles/water/index.js';
import {proceduralSky, POND_REFLECTION_DEFAULTS} from '../../src/water/index.js';
import {createBasicStage} from '../../src/stage/index.js';
import {createFixedStep} from '../../src/core/fixed-step.js';
import {benchRenderer, startFrameLoop, onLeave, STATUS_REFRESH_MS, BENCH_PIXEL_RATIO} from '../kit/page.js';
import {stageControls} from '../kit/controls.js';
import {aimRay} from '../kit/input.js';
import {createBenchPondSettings, waterMaterialControls, pondWindControls, STREAM_MOTION} from '../water/controls.js';
import {splashControls, sprayControls} from '../particles/controls.js';
import {bindRippleGesture} from '../ripple-gesture.js';
import {SECTION, SOIL, POND, STREAM, SEA, POOL, LIP, CISTERN, PIPE, createSectionSoil, createBedProfile, createSectionGround} from './scene.js';
import {createFloodView} from './flood-view.js';
import {createGate} from './gate.js';
import {createSectionView} from './section-view.js';
import {createFall} from './fall.js';
import {createSectionProbes} from './probes.js';
import {createCritter} from './critter.js';
import {createCritterInput} from './input.js';
import {sectionControls, critterControls} from './controls.js';
import '../bench.css';

const LITRES = 1000;          // per m3
const FLOW_TIME_SCALE = .12;  // the surface's foam clock against real seconds, as on the Pond page
// The side-on view: a narrow lens looking at the cut from a little above it; the drag turns it only this far.
const VIEW = Object.freeze({fov: 30, target: [(SECTION.x[0] + SECTION.x[1]) / 2, .1, 0], elevation: .16, margin: 1.06, height: 6.4, azimuth: .55, polar: [1.1, 1.62]});
const TAP_SPLASH = Object.freeze({radius: .45, foamRadius: 1.5, foamAmount: 1.1});   // a tap on the water, as on the Pond page
// The critter's digging: the disc it opens (m) and how far ahead of itself, the way it is steered.
const DIG = Object.freeze({radius: .36, reach: .2});
const BUCKET = Object.freeze({volume: .4, x: -4.4, strength: .9, radius: .7});       // m3 thrown into the pond at x

const renderer = benchRenderer();
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(VIEW.fov, innerWidth / innerHeight, .5, 400);
const controls = new OrbitControls(camera, renderer.domElement);
controls.target.set(...VIEW.target);
controls.enableDamping = true; controls.enablePan = false; controls.enableZoom = false;
controls.minAzimuthAngle = -VIEW.azimuth; controls.maxAzimuthAngle = VIEW.azimuth;
[controls.minPolarAngle, controls.maxPolarAngle] = VIEW.polar;
// Far enough for the whole cut to fit the screen, across and up.
function frameView() {
  renderer.setSize(innerWidth, innerHeight);
  camera.aspect = innerWidth / innerHeight;
  const half = Math.tan(THREE.MathUtils.degToRad(VIEW.fov / 2)), width = (SECTION.x[1] - SECTION.x[0]) * VIEW.margin;
  const distance = Math.max(width / 2 / (half * camera.aspect), VIEW.height / 2 / half);
  camera.position.set(VIEW.target[0], VIEW.target[1] + distance * Math.sin(VIEW.elevation), distance * Math.cos(VIEW.elevation));
  camera.updateProjectionMatrix();
  controls.update();
}
frameView();
addEventListener('resize', frameView);

// Standalone: the basic stage gives the sun and light; the water and its particles read the procedural sky's uniforms.
const stage = createBasicStage({scene, ground: false});
const sky = proceduralSky();
const soil = createSectionSoil(), bed = createBedProfile(soil);
const ground = createSectionGround(scene, soil);

const section = createWaterSection({thickness: SECTION.z[1] - SECTION.z[0]});
const pond = section.addBasin({id: 'pond', x: POND.x, bedAt: bed.bedAt, level: POND.level});
const pool = section.addBasin({id: 'pool', x: POOL.x, bedAt: bed.bedAt, level: POOL.level});
const stream = section.addReach({id: 'stream', x: STREAM.x, bedAt: bed.bedAt, to: pond});
const spill = section.addSpill({id: 'fall', from: pond, to: pool, at: LIP.at, sill: LIP.sill});
const cistern = section.addBasin({id: 'cistern', x: CISTERN.x, bedAt: bed.bedAt});
const pipe = section.addPipe({id: 'pipe', from: pool, to: cistern, height: PIPE.height, bore: PIPE.bore});
const sea = section.addSea({id: 'sea', x: SEA.x, bedAt: bed.bedAt, level: SEA.level});
const fixed = createFixedStep();
const flood = section.setSoil(soil);

// How the basins are drawn. 'per basin': each has its own inland surface, so its own capture and caustic map: the
// sharpest light, for a level of one or two basins. 'shared': one surface draws them all, for a level of many (a
// world of cascades), with softer caustics. The choice is kept for the next load of the page.
const SURFACES = Object.freeze({key: 'water-section:surfaces', choices: ['per basin', 'shared']});
function storedSurfaces() {
  try { const stored = localStorage.getItem(SURFACES.key); return SURFACES.choices.includes(stored) ? stored : SURFACES.choices[0]; }
  catch { return SURFACES.choices[0]; }   // a page opened from a file may have no storage
}
// The stream is drawn after the basins: on its own surface it runs (current, moving foam); on the shared one it
// only stands, as all of that surface does.
const surfaces = storedSurfaces(), basins = [pond, pool, cistern], waters = [...basins, sea, stream];
const sectionViews = (surfaces === 'shared' ? [waters] : waters.map(water => [water]))
  .map(group => createSectionView({renderer, scene, camera, sky, basins: group, z: SECTION.z}));
const views = sectionViews.flatMap(view => view.views);
const [pondView, poolView] = views;
// The particles fade against what the pool's surface captured: the foot of the fall is theirs.
const poolSurface = sectionViews.find(view => view.views.includes(poolView)).water;
const fxScene = new THREE.Scene();
const light = {uniforms: {uSunCol: sky.uniforms.uSunCol, uFxAmbient: sky.uniforms.uAmb}, direction: sky.uniforms.uSkySunDir.value, ambient: sky.uniforms.uAmb.value};
const depth = createParticleDepthBinding({THREE, camera, depthTexture: poolSurface.depthTexture, viewport: poolSurface.viewport, softDistance: .25});
// The spray's droplets stand on the pool: its level is their surface.
const poolLevel = {value: pool.level};
const spray = createWaterSpray({THREE, scene: fxScene, renderer, depth, lighting: light,
  surface: {glsl: 'uniform float uOceanAmplitude, uPoolLevel; float surfaceHeightAt(vec2 xz) { return uPoolLevel; }',
    uniforms: {uOceanAmplitude: {value: 1}, uPoolLevel: poolLevel}}});
const splash = createImpactSplash({THREE, scene: fxScene, depth, lighting: light});
splash.ready.catch(console.error);
const fall = createFall({scene, spill, z: SECTION.z, pool: poolView, spray, splash, gravity: section.settings.gravity});
const floodView = createFloodView({scene, flood, soil, basins: [...basins, sea], views, z: SECTION.z, spray, splash, gravity: section.settings.gravity});

const splashPoint = new THREE.Vector3();
// Something hits the water of a basin at (x, z): the splash, its ripples and the foam it leaves.
function splashAt(view, x, z, strength, radius) {
  splash.emit(splashPoint.set(x, view.surfaceAt(x), z), strength, radius);
  view.ripples.splash(x, z, strength);
  view.foamLayer.deposit(x, z, radius * TAP_SPLASH.foamRadius, strength * TAP_SPLASH.foamAmount);
}

const state = {...createBenchPondSettings(), planarReflection: {...POND_REFLECTION_DEFAULTS, on: false}, bankFoam: .12, splashFoam: 1, tap: 150, drain: 0, gate: 0};
const probes = createSectionProbes({views, z: SECTION.z, rippleStrength: () => state.rippleStrength});
const streamView = views.find(view => view.basin === stream);
const critter = createCritter({scene, ground: ground.surface, probes, gravity: section.settings.gravity, onSplash: splashAt,
  currentAt: x => streamView.contains(x) ? stream.direction * stream.speed : 0});
const input = createCritterInput(critter);
const gate = createGate({scene, pipe, cistern, critter, state});

// Low: no light shafts (their pass is skipped) and one screen pixel per CSS pixel. High: the pond page's look.
const QUALITY = Object.freeze({low: {godRays: 0, pixelRatio: 1}, high: {godRays: state.godRays, pixelRatio: BENCH_PIXEL_RATIO}});
function setQuality(name) {
  state.godRays = QUALITY[name].godRays;
  renderer.setPixelRatio(Math.min(devicePixelRatio, QUALITY[name].pixelRatio));
  gui.controllersRecursive().forEach(controller => controller.updateDisplay());
}

const gui = createBenchPanel('Water section');
stageControls(gui, stage, {wind: false, onChange: () => sky.setEnvironment(stage.environment)}).apply();
const panel = sectionControls(gui, {state, section, stream, sea, pond, pool, cistern, spill, pipe, gate, quality: QUALITY, setQuality,
  surfaces: {value: surfaces, choices: SURFACES.choices, set(choice) { try { localStorage.setItem(SURFACES.key, choice); location.reload(); } catch (error) { console.warn('The surfaces choice could not be kept', error); } }}, actions: {
  'Throw a bucket in the pond': () => { section.pour(pond, BUCKET.volume); splashAt(pondView, BUCKET.x, 0, BUCKET.strength, BUCKET.radius); },
  'Empty the pool': () => section.drain(pool, pool.volume),
}});
critterControls(gui, critter);
const waterFolder = gui.addFolder('Water');
waterMaterialControls(waterFolder, state);
pondWindControls(waterFolder.addFolder('Wind ripples'), state.windWaves);
waterFolder.close();
splashControls(gui, splash).close();
sprayControls(gui, {spray, depth}).close();
if (matchMedia('(pointer: coarse)').matches) gui.close();   // on a phone the screen is the scene's: a tap on its title opens the panel

// A tap on the water: on its open surface, or on the cut, where it lands on the surface above.
const canvas = renderer.domElement, ray = new THREE.Raycaster(), hit = new THREE.Vector3();
const cut = new THREE.Plane(new THREE.Vector3(0, 0, 1), -SECTION.z[1]), surfacePlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
let tapped = null;
const gesture = bindRippleGesture(canvas, controls, event => {
  aimRay(ray, event, canvas, camera);
  for (const view of views) {
    surfacePlane.constant = -view.surfaceAt((view.basin.x[0] + view.basin.x[1]) / 2);
    if (ray.ray.intersectPlane(surfacePlane, hit) && hit.z >= SECTION.z[0] && hit.z <= SECTION.z[1] && view.contains(hit.x)) { tapped = view; return hit; }
    if (ray.ray.intersectPlane(cut, hit) && hit.y < view.surfaceAt(hit.x) && hit.y > bed.bedAt(hit.x) && view.contains(hit.x)) { tapped = view; return hit.setZ(0); }
  }
}, ({x, z}, strength) => splashAt(tapped, x, z, strength, TAP_SPLASH.radius));

// The critter opens the soil ahead of itself; never the soil's own edges, under which nothing is drawn.
function dig() {
  const x = critter.position.x + critter.drive.x * DIG.reach, y = critter.position.y + critter.drive.y * DIG.reach, keep = DIG.radius + 2 * soil.cell;
  if (x - keep > SECTION.x[0] && x + keep < SECTION.x[1] && y - keep > SOIL.y[0]) soil.dig(x, y, DIG.radius);
}
// What reads the soil's shape follows it, once per frame however many digs there were.
let dugAt = soil.version;
function followSoil() {
  if (soil.version === dugAt) return;
  dugAt = soil.version;
  bed.refresh();
  section.dug();
  ground.refresh();
  critter.setGround(ground.surface);
  for (const view of sectionViews) view.reshape();
}

let time = 0, readAt = -Infinity, frames = 0;
startFrameLoop(renderer, (dt, now) => {
  time += dt;
  controls.update();
  stage.update(camera);
  input.update();
  fixed.advance(dt, step => {
    section.pour(stream, state.tap / LITRES * step);
    // What stands above the overflow in the bank leaves at once; the drain takes its share on top.
    section.drain(pool, pool.volumeAbove(POOL.outlet) + state.drain / LITRES * step);
    if (critter.drive.dig) dig();
    section.step(step);
    critter.step(step);
  });
  followSoil();
  floodView.update(dt);
  critter.update();
  gate.update(dt);
  gesture.update(dt);
  fall.update(dt);
  for (const view of sectionViews) view.update(dt, state.rippleStrength);
  poolLevel.value = pool.level;
  spray.update(dt);
  splash.update(dt);
  for (const view of sectionViews) {
    // The stream's own surface moves as the Water page's stream does, at the reach's speed.
    const running = view.views.length === 1 && view.views[0] === streamView;
    view.render(time * (running ? 1 : FLOW_TIME_SCALE), {...state, ...(running ? {...STREAM_MOTION, speed: stream.speed} : null), waveTime: time});
  }
  renderer.render(scene, camera);
  renderer.autoClear = false;
  try { renderer.render(fxScene, camera); }
  finally { renderer.autoClear = true; }
  frames++;
  // The frame rate from the clock, not from dt: the loop caps dt on a slow frame.
  if (now - readAt >= STATUS_REFRESH_MS) { panel.refresh(frames * 1000 / (now - readAt)); readAt = now; frames = 0; }
});
document.body.dataset.ready = 'true';

onLeave(() => {
  renderer.setAnimationLoop(null);
  removeEventListener('resize', frameView);
  gesture.dispose();
  input.dispose();
  gate.dispose();
  critter.dispose();
  floodView.dispose();
  fall.dispose();
  spray.dispose();
  splash.dispose();
  for (const view of sectionViews) view.dispose();
  ground.dispose();
  stage.dispose();
  controls.dispose();
  gui.destroy();
  renderer.dispose();
});
