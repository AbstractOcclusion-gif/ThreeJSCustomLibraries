// Mixed demo: a race. The track tool lays a road along a route, keeps the race and drives the rivals; the vehicle tool
// is every car; core's Jolt host carries them on the road's mesh; the camera tool follows the player. Each level
// brings its own world around the road from the kit's tools (levels/): a sky to race through, or a valley to race
// along, each drawn through the camera tool's post (frame.js). This page only assembles: the cars are garage.js and
// sportscar.js, the player's hands and feet Flyby's drive input (drive-input.js) through the vehicle tool's pedals,
// the rivals rivals.js, the start lamps gantry.js.
import * as THREE from 'three';
import initJolt from 'jolt-physics';
import {createFixedStep, createJoltHost} from '../../src/core/index.js';
import {createCameraCollision, createCameraDirector, createThirdPersonRig} from '../../src/camera/index.js';
import {createRace, createRibbon, RACE_STATES} from '../../src/track/index.js';
import {createRoadLook, createRoadView} from '../../src/track/three.js';
import {benchRenderer, bindResize, onLeave, startFrameLoop, STATUS_REFRESH_MS} from '../kit/page.js';
import {createPedals} from '../../src/vehicle/index.js';
import {createCars} from './garage.js';
import {bindDriver} from './drive-input.js';
import {createGantry} from './gantry.js';
import {createRivals} from './rivals.js';
import {createHud} from './hud.js';
import {level as clouds} from './levels/clouds.js';
import {level as valley} from './levels/valley.js';
import {COUNTDOWN, RIVAL_COUNT, VIEW} from './settings.js';
import './race.css';

// A level left out of a build (a one-level file for a tablet) is null.
const LEVELS = [clouds, valley].filter(Boolean);
const HOLD = Object.freeze({throttle: 0, steer: 0, handBrake: true});   // a car waiting on the grid, or after the race
const GO_SECONDS = 1, FPS_SMOOTHING = .1, SAMPLE_MS = 1000, TURN = Math.PI * 2, MS = 1000;
const $ = id => document.getElementById(id);
const report = error => { $('error').hidden = !error; $('error').textContent = error?.message ?? ''; if (error) console.error(error); };
const status = text => { $('status').hidden = !text; $('status').textContent = text; };

async function start(level) {
 $('menu').hidden = true;
 status('Loading ' + level.title + '…');
 const renderer = benchRenderer(), scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(VIEW.fov, innerWidth / innerHeight, VIEW.near, VIEW.far);
 const world = await level.create({renderer, scene, camera, report});
 const fit = () => renderer.setPixelRatio(world.pixelRatio());
 fit();
 const unbindResize = bindResize(renderer, camera, fit);

 // The road: drawn by the track tool, and given to the physics as the mesh the cars drive on.
 const J = await initJolt(), host = createJoltHost(J), {route, sections} = world;
 const solids = [createRibbon(route, {section: sections.collider, heightAt: world.heightAt}), ...world.colliders].map(mesh => host.addMesh(mesh));
 world.connect?.(host);
 const look = createRoadLook({width: world.road.width, material: world.roadMaterial, ...world.look}), road = createRoadView({route, sections, look, heightAt: world.heightAt});
 scene.add(road.group);
 const gantry = createGantry({scene, route, sections, steel: look.materials.steel});

 // The grid: the rivals in front, the player behind them.
 const race = createRace({route, laps: world.laps, halfWidth: sections.half, ...world.race});
 const garage = await createCars({J, host, scene, count: RIVAL_COUNT + 1, waterLevelAt: world.waterLevelAt});
 const entries = [...garage.cars.slice(1), garage.cars[0]].map((car, slot) => ({car, racer: race.add(slot)})), player = entries[entries.length - 1];
 const rivals = createRivals({route, entries: entries.slice(0, -1), half: sections.half, car: world.rivalCar});
 const chauffeur = createRivals({route, entries: [player], half: sections.half, car: world.rivalCar});   // drives the player's car on after its finish
 const rescues = new Set(), lifetime = new AbortController();
 const rescue = () => rescues.add(player);
 // The player's hands and feet: Flyby's strip and pedals (or the keyboard), then the vehicle tool's pedals.
 const controls = bindDriver($, {KeyR: rescue, endLook() {}}, lifetime.signal, true), pedals = createPedals(player.car.vehicle), hud = createHud();
 $('recover').onclick = rescue;
 const name = racer => racer === player.racer ? 'You' : 'Rival ' + (racer.slot + 1);
 const stopListening = race.subscribe(event => {
  if (event.type === 'track:off') rescues.add(entries[event.racer.slot]);
  if (event.type === 'track:finish' && event.racer === player.racer) hud.result(race, name);
 });

 const rig = createThirdPersonRig(VIEW), director = createCameraDirector(camera).register('chase', rig), target = new THREE.Vector3();
 if (world.cameraCollision) director.setCollision(createCameraCollision({raycast: (from, to) => host.raycast(from, to)?.distance ?? Infinity}));
 const clock = createFixedStep();
 let countdown = COUNTDOWN, go = 0;
 function grid() {
  if (race.state !== RACE_STATES.grid) race.reset();
  for (const {car, racer} of entries) car.place(race.gridSlot(racer));
  race.line();
  rivals.reset(); rescues.clear(); clock.reset(); pedals.reset(); controls.clear();
  countdown = COUNTDOWN; go = 0;
  rig.reset(); rig.look(player.car.heading, 0);
  director.reset(); world.cut();
  hud.result(null);
 }
 function simulate(dt) {
  const live = race.state === RACE_STATES.running;
  for (const {car, racer} of entries) race.track(racer, car.position.x, car.position.y, car.position.z);
  // Past the line a car drives on round a circuit; on a stage it stops on the run-off.
  const over = racer => racer.finished && !route.closed;
  for (const entry of rivals.entries) entry.car.drive(live && !over(entry.racer) ? rivals.drive(entry, race.racers) : HOLD, dt);
  player.car.drive(!live || over(player.racer) ? HOLD : player.racer.finished ? chauffeur.drive(chauffeur.entries[0], race.racers) : pedals.apply(controls.read(), dt), dt);
  host.step(dt);
  for (const {car} of entries) car.read();
  race.update(dt);
  if (live) for (const entry of rivals.stuck(dt)) if (!over(entry.racer)) rescues.add(entry);
  for (const {car, racer} of rescues) { car.place(race.rescue(racer)); if (car === player.car) world.cut(); }
  rescues.clear();
 }
 $('again').onclick = grid;
 $('leave').hidden = LEVELS.length < 2;
 $('leave').onclick = () => { location.search = ''; };

 grid();
 hud.visible(true);
 status('');
 let frameMs = 0, lastFrame = 0, lastHud = -Infinity, lastSample = 0;
 startFrameLoop(renderer, (dt, now) => {
  if (lastFrame) frameMs += (now - lastFrame - frameMs) * (frameMs ? FPS_SMOOTHING : 1);
  lastFrame = now;
  if (race.state === RACE_STATES.grid) {
   countdown -= dt;
   hud.banner(String(Math.ceil(countdown)));
   gantry.light(1 - Math.max(0, countdown) / COUNTDOWN);
   if (countdown <= 0) { race.start(); go = GO_SECONDS; gantry.light(0); }
  } else hud.banner((go -= dt) > 0 ? 'GO' : player.racer.wrongWay && !player.racer.finished ? 'Wrong way' : '');
  clock.advance(dt, simulate);
  // The camera swings round behind the car, the shortest way, and sits further back the faster it goes.
  const {car} = player, behind = ((car.heading - rig.yaw) % TURN + TURN * 1.5) % TURN - Math.PI;
  rig.look(behind * (1 - Math.exp(-dt * VIEW.follow)), 0);
  target.copy(car.position).y += VIEW.height;
  const rush = Math.min(1, Math.abs(car.speed) / VIEW.fastSpeed);
  director.update(dt, {target, distance: 1 + VIEW.stretch * rush});
  // Speed widens the view.
  camera.fov = VIEW.fov + VIEW.widen * rush * rush;
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld();
  world.update(dt, car.position);
  world.render(dt);
  if (now - lastHud >= STATUS_REFRESH_MS) { lastHud = now; hud.show({race, racer: player.racer, speed: car.speed, gear: pedals.read().gear, fps: frameMs ? MS / frameMs : 0}); }
  if (now - lastSample >= SAMPLE_MS) { lastSample = now; if (frameMs && world.sample(MS / frameMs)) fit(); }
 });
 document.body.dataset.ready = 'true';
 window.raceDemo = {level, world, race, entries, player, host, grid};
 onLeave(() => {
  renderer.setAnimationLoop(null);
  unbindResize(); stopListening(); lifetime.abort();
  gantry.dispose(); garage.dispose();
  for (const body of solids) host.remove(body);
  host.dispose();
  road.dispose(); look.dispose(); world.dispose();
  renderer.dispose();
 });
}

// The menu: one button per level; a link with ?level=<id>, or a build with a single level, starts it at once.
const asked = LEVELS.find(level => level.id === new URLSearchParams(location.search).get('level')) ?? (LEVELS.length === 1 ? LEVELS[0] : null);
for (const level of LEVELS) {
 const button = document.createElement('button'), blurb = document.createElement('small');
 button.type = 'button'; button.textContent = level.title; blurb.textContent = level.blurb;
 button.append(blurb);
 button.onclick = () => start(level).catch(report);
 $('levels').append(button);
}
if (asked) start(asked).catch(report);
