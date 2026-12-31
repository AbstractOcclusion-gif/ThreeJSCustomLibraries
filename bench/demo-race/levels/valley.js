// Level: a road down a valley. The ground, its light and its weather are assembled as the World and Drive demos do
// (the terrain tool's corridor world in rings, the World demo's dressing of rocks, grass and woods, the weather kit,
// the kit's sun shadows and light probes, the World demo's sheet of water in the river); the road is the track tool's,
// laid beside the river, and the dressing keeps clear of it through its hook. Lighter than those demos on purpose:
// no lit air, no local lights and no deformable ground, so the frame is the cars'.
import * as THREE from 'three';
import {CLIPMAP_DEFAULTS, createSandLook, createTerrainAppearance, createTerrainClipmap, createTerrainMaterial, SNOW_DEFAULTS, terrainLightGround} from '../../../src/terrain/index.js';
import {createLighting, syncLighting} from '../../../src/core/lighting.js';
import {createQualityBudget} from '../../../src/core/quality-budget.js';
import {createLightProbes} from '../../../src/lighting/index.js';
import {createSurfaceWeather, createWeatherSurfaceMaterial} from '../../../src/surface/index.js';
import {createRibbon, createRoadSections, createRoute} from '../../../src/track/index.js';
import {createBenchWeather} from '../../kit/weather.js';
import {RINGS_PER_FRAME, SHORE_WIDTH, WORLD_APPEARANCE, WORLD_BAKE, WORLD_COST, WORLD_RINGS, WORLD_WEATHER} from '../../kit/world-settings.js';
import {loadTerrainPalette} from '../../terrain/textures.js';
import {createWorldDressing} from '../../demo-world/dressing.js';
import {connectSolids} from '../../demo-drive/solids.js';
import {createRaceLight} from '../light.js';
import {createRaceFrame} from '../frame.js';
import {SHADOW_SCAN_SECONDS} from '../settings.js';
import {createValleyStage, VALLEY_STAGE} from './valley-route.js';

const WATER = {color: 0x2f5d62, opacity: .8, roughness: .12};   // the river, as the World demo's sheet
const CAMERA = {near: .3, far: 6000};                           // m, as the Drive demo
// The road here: a country lane's worn asphalt and earth banks, and how this car is driven on it by the rivals.
const LOOK = {asphalt: 0x3d3e40, paintWear: .65, patches: .5, rubber: .12, edgeInset: .2, shoulder: 0x5d5346};
const RACE = {offMargin: 30, gridLane: 1.9};   // m: the fields beside the road are still the race; a narrower grid
// What the frame may cost, cheapest first, followed by the measured frame rate (core's quality budget): the share of
// the screen's pixels drawn, how far the sun's shadows reach (m, 0: none), the distances at which a tree becomes its
// far model and then a flat card (m; the last is the dressing's own), and whether the grass is drawn.
// post: the frame's grade and bloom; ao: its contact shade.
const TIERS = Object.freeze([
 {pixelRatio: .6, shadows: 0, treeLod: 16, treeImpostor: 36, grass: false, post: false, ao: false},
 {pixelRatio: .75, shadows: 45, treeLod: 22, treeImpostor: 50, grass: true, post: true, ao: false},
 {pixelRatio: 1, shadows: 90, treeLod: 32, treeImpostor: 75, grass: true, post: true, ao: true},
]);
const BUDGET = {modes: {eco: 0, auto: 1, fine: 2}, fps: {urgent: 17, low: 25, high: 44, slowWindows: 2, fastWindows: 4, maxFastWindows: 32}};

export const level = {
 id: 'valley', title: 'Valley road', blurb: 'A stage down a river valley, start to finish.',
 async create({renderer, scene, camera, report}) {
  const stage = createValleyStage(), {land} = stage, heightAt = land.heightAt;
  const route = createRoute(stage.points, VALLEY_STAGE.route), sections = createRoadSections(VALLEY_STAGE.road);
  const start = route.frame(0).position, focus = new THREE.Vector3(start.x, start.y, start.z);
  camera.near = CAMERA.near; camera.far = CAMERA.far; camera.updateProjectionMatrix();

  const weather = await createBenchWeather({scene, renderer, camera, lightTarget: focus, initial: WORLD_WEATHER.initial, hour: WORLD_WEATHER.hour, precipitation: WORLD_WEATHER.rain});
  weather.view.configure({sky: {captureInterval: WORLD_COST.skyCapture, lightingInterval: WORLD_COST.skyLighting}});
  const {textures, missing} = await loadTerrainPalette(renderer, land.palette);
  if (missing.length) report(Error('Texture sets not bundled, default used: ' + missing.join(', ')));
  const appearance = createTerrainAppearance(), sandLook = createSandLook(), surfaceWeather = createSurfaceWeather();
  for (const [key, value] of Object.entries(WORLD_APPEARANCE)) appearance[key].value = value;
  appearance.shoreWidth.value = SHORE_WIDTH;
  appearance.waterLevel.value = land.waterLevel;
  const palette = {...land.palette, means: textures.means}, cutout = {value: new THREE.Vector4()};   // no play area: nothing is cut out of the rings
  const clipmap = createTerrainClipmap({world: land, ...CLIPMAP_DEFAULTS, ...WORLD_RINGS, ...WORLD_BAKE, createMaterial: field => createTerrainMaterial({}, {
   field, palette, layerArray: textures.layerArray, layerDetailArray: textures.layerDetailArray, detailNormal: textures.detail, appearance, sandLook, weather: surfaceWeather, cutout})});
  scene.add(clipmap.group);
  clipmap.update(focus.x, focus.z);
  const waterSheet = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
   new THREE.MeshStandardMaterial({color: WATER.color, transparent: true, opacity: WATER.opacity, roughness: WATER.roughness, depthWrite: false}));
  waterSheet.renderOrder = 1;
  waterSheet.scale.setScalar(clipmap.extent);
  waterSheet.position.y = land.waterLevel;
  scene.add(waterSheet);

  const environment = weather.view.environment;
  const dressing = createWorldDressing({scene, world: land, renderer, environment, keepClear: stage.keepClear, report});
  // Light: sun and cloud shadows on every receiver, and the probes' sky and ground light for what stands on the ground.
  const light = createRaceLight({renderer, scene, weatherView: weather.view, distance: TIERS.at(-1).shadows});
  const frame = createRaceFrame({renderer, scene, camera, weatherView: weather.view}), rainAmount = {value: 0};
  const budget = createQualityBudget({levels: TIERS, ...BUDGET, name: 'valley'});
  function spend() {
   const {shadows, treeLod, treeImpostor, grass, post, ao} = budget.tier;
   light.setDistance(shadows);
   frame.spend({post, ao});
   Object.assign(dressing.settings, {treeLod, treeImpostor, grass});
  }
  spend();
  const probes = createLightProbes({ground: terrainLightGround({world: land, palette, appearance, sandColor: sandLook.color.value})});
  const lighting = createLighting({ambient: probes.ambient, sun: [light.sunShadows.sun, weather.view.sunCover]});
  const probed = new WeakSet();
  function probeNewMaterials() {
   for (const group of dressing.probed) group.traverse(object => {
    if (!object.isMesh) return;
    for (const material of [].concat(object.material)) {
     if (!material.isMeshStandardMaterial || probed.has(material)) continue;
     probes.applyTo(material, lighting);
     probed.add(material);
    }
   });
  }
  let sinceProbe = Infinity, solids = null;
  await weather.view.ready;
  return {
   route, sections, heightAt, road: VALLEY_STAGE.road, look: LOOK, laps: 1, race: RACE, rivalCar: VALLEY_STAGE.rivalCar, cameraCollision: true,
   // The road in this valley's weather: the surface tool's material wets it, puddles it and snows on it.
   roadMaterial: parameters => createWeatherSurfaceMaterial(parameters, {weather: surfaceWeather, rainAmount}),
   // The ground beside the road, for the physics: a strip of the terrain's own heights.
   colliders: [createRibbon(route, {section: stage.verge, heightAt})],
   waterLevelAt: () => land.waterLevel,
   // The trees and rocks of the dressing become solid in the host's physics ({addBox, remove}).
   connect(host) { solids = connectSolids({dressing, scenery: host}); },
   pixelRatio: () => Math.min(devicePixelRatio, budget.tier.pixelRatio),
   // Once a second, with the measured frame rate: true when the budget moved to another tier.
   sample(fps) { const moved = budget.sample(fps); if (moved) spend(); return moved; },
   cut() {},
   update(dt, at) {
    focus.copy(at);
    weather.system.update(dt);
    weather.view.update(dt);
    syncLighting(lighting.uniforms, {sun: weather.view.sun, hemi: weather.view.hemi, fog: scene.fog});
    probes.update(focus.x, focus.z);
    if ((sinceProbe += dt) >= SHADOW_SCAN_SECONDS) { sinceProbe = 0; probeNewMaterials(); }
    surfaceWeather.update(dt, weather.system.weather);
    rainAmount.value = weather.system.weather.rain;
    // The rings only show the snow: they are lifted by the depth it lies at, as the terrain tool does.
    clipmap.group.position.y = SNOW_DEFAULTS.driftDepth * surfaceWeather.levels.value.y;
    clipmap.update(focus.x, focus.z, RINGS_PER_FRAME);
    waterSheet.position.x = focus.x; waterSheet.position.z = focus.z;
    dressing.update(dt, camera, focus);
   },
   render(dt) { light.render(dt, camera, environment.sun.direction); frame.draw(dt); },
   dispose() {
    solids?.dispose(); dressing.dispose(); probes.dispose(); frame.dispose(); light.dispose(); weather.view.dispose();
    scene.remove(clipmap.group, waterSheet); clipmap.dispose(); waterSheet.geometry.dispose(); waterSheet.material.dispose();
    for (const texture of Object.values(textures)) texture?.dispose?.();
   },
  };
 },
};
