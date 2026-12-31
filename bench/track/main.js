// The track tool on its own: a banked circuit over the stage's ground, drawn by the tool, laid in the core Jolt world as
// a mesh, with a race on it and the tool's driver at the wheel of the vehicle page's SUV. Nothing else is needed: the
// ground and light are the stage's, the car the vehicle tool's, the chase view the camera tool's. Its hook is shown,
// not wired: the status line reads the laps the race tells ('track:lap').
import * as THREE from 'three';
import initJolt from 'jolt-physics';
import {createFixedStep, createJoltHost} from '../../src/core/index.js';
import {createBasicStage} from '../../src/stage/index.js';
import {createCameraDirector, createThirdPersonRig} from '../../src/camera/index.js';
import {createVehicle} from '../../src/vehicle/index.js';
import {createRace, createRibbon, createRoadSections, createRoute, createTrackDriver} from '../../src/track/index.js';
import {createRoadLook, createRoadView} from '../../src/track/three.js';
import {benchRenderer, bindResize, onLeave, startFrameLoop} from '../kit/page.js';
import {loadSuv} from '../vehicle/suv.js';

// The circuit: an oval of `points` points (m), `rise` m higher at its two ends than on its straights, standing `lift` m
// over the ground on its slab, banked for `bankSpeed` m/s.
const CIRCUIT = {radiusX: 60, radiusZ: 110, lift: 1.2, rise: 5, points: 16, bankSpeed: 24, ground: 400};
const ROAD = {width: 11, deck: 1, rail: .75};
const LAPS = 99;   // the driver keeps going
// The SUV, as the vehicle page sets it on its wheels (m, kg).
const CHASSIS = {halfHeight: .25, mass: 1500, drop: .8};
const SUSPENSION = {mount: .15, min: .15, max: .4, rest: .33};
const VIEW = {distance: 10, pitch: .34, height: 1.2, fov: 50, follow: 3, sensitivity: .0025};
const TURN = Math.PI * 2, MS_TO_KMH = 3.6;

const renderer = benchRenderer(), scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(VIEW.fov, 1, .1, 1200);
renderer.shadowMap.enabled = true;
const unbindResize = bindResize(renderer, camera);
const stage = createBasicStage({scene, shadows: true, groundSize: CIRCUIT.ground});

const route = createRoute(Array.from({length: CIRCUIT.points}, (_, i) => {
 const angle = i / CIRCUIT.points * TURN;
 return [-CIRCUIT.radiusX * Math.cos(angle), CIRCUIT.lift + CIRCUIT.rise * Math.sin(angle) ** 2, CIRCUIT.radiusZ * Math.sin(angle)];
}), {bankSpeed: CIRCUIT.bankSpeed});
const sections = createRoadSections(ROAD), look = createRoadLook({width: ROAD.width}), road = createRoadView({route, sections, look});
scene.add(road.group);

const [J, suv] = await Promise.all([initJolt(), loadSuv()]);
const host = createJoltHost(J), solid = host.addMesh(createRibbon(route, {section: sections.collider}));
const race = createRace({route, laps: LAPS, halfWidth: sections.half}), racer = race.add('driver'), driver = createTrackDriver({route});
const chassis = host.addBox({halfExtents: [suv.size.x / 2, CHASSIS.halfHeight, suv.size.z / 2], mass: CHASSIS.mass});
const vehicle = createVehicle({J, jolt: host.jolt, body: chassis, layer: host.layers.moving, ...suv.layout,
 suspensionMount: SUSPENSION.mount, suspensionMin: SUSPENSION.min, suspensionMax: SUSPENSION.max});
let laps = 0, last = null;
const stopListening = race.subscribe(event => { if (event.type === 'track:lap') { laps++; last = event.time; } });

// The model stands on y = 0 at its own origin: it is hung under the chassis centre so its wheel arches meet the wheels.
const car = new THREE.Group(), {wheels} = suv, forward = new THREE.Vector3(), target = new THREE.Vector3();
suv.body.position.set(0, SUSPENSION.mount - SUSPENSION.rest - suv.layout.wheelRadius, -suv.centreZ);
car.add(suv.body);
scene.add(car, ...wheels);
const rig = createThirdPersonRig(VIEW), director = createCameraDirector(camera).register('chase', rig);
const clock = createFixedStep(), status = document.querySelector('#status'), state = {x: 0, z: 0, heading: 0, speed: 0};

function grid() {
 if (race.state !== 'grid') race.reset();
 const slot = race.gridSlot(racer);
 vehicle.teleport(slot.x, slot.y + CHASSIS.drop, slot.z, slot.heading);
 host.readPose(chassis, car.position, car.quaternion);
 race.start();
 laps = 0; last = null;
 clock.reset(); rig.reset(); rig.look(slot.heading, 0); director.reset();
}
function simulate(dt) {
 race.track(racer, car.position.x, car.position.y, car.position.z);
 forward.set(0, 0, 1).applyQuaternion(car.quaternion);
 state.x = car.position.x; state.z = car.position.z; state.heading = Math.atan2(forward.x, forward.z); state.speed = vehicle.speed;
 vehicle.update(driver.drive(state, racer.distance));
 host.step(dt);
 host.readPose(chassis, car.position, car.quaternion);
 race.update(dt);
 if (racer.off) grid();
}
function keydown(event) { if (event.code === 'KeyR' && !event.repeat) grid(); }
function capturePointer() { renderer.domElement.requestPointerLock(); }
function mousemove(event) {
 if (document.pointerLockElement === renderer.domElement) rig.look(-event.movementX * VIEW.sensitivity, event.movementY * VIEW.sensitivity);
}
window.addEventListener('keydown', keydown);
window.addEventListener('mousemove', mousemove);
renderer.domElement.addEventListener('click', capturePointer);

grid();
startFrameLoop(renderer, dt => {
 clock.advance(dt, simulate);
 vehicle.readWheels().forEach((wheel, i) => { wheels[i].position.copy(wheel.position); wheels[i].quaternion.copy(wheel.quaternion); });
 // The camera swings round behind the car, the shortest way; the mouse can still look around it.
 const behind = ((state.heading - rig.yaw) % TURN + TURN * 1.5) % TURN - Math.PI;
 rig.look(behind * (1 - Math.exp(-dt * VIEW.follow)), 0);
 target.copy(car.position).y += VIEW.height;
 director.update(dt, {target});
 status.textContent = Math.round(Math.abs(vehicle.speed) * MS_TO_KMH) + ' km/h · ' + laps + ' laps'
  + (last === null ? '' : ' · last ' + last.toFixed(1) + ' s') + ' · ' + Math.round(racer.distance) + ' m of ' + Math.round(route.length) + ' m';
 stage.update(camera);
 renderer.render(scene, camera);
});
window.trackDemo = {route, race, racer, vehicle, host, grid};
onLeave(() => {
 renderer.setAnimationLoop(null);
 window.removeEventListener('keydown', keydown);
 window.removeEventListener('mousemove', mousemove);
 renderer.domElement.removeEventListener('click', capturePointer);
 unbindResize(); stopListening();
 vehicle.dispose(); host.remove(chassis); host.remove(solid); host.dispose();
 road.dispose(); look.dispose(); suv.dispose(); stage.dispose();
 renderer.dispose();
});
