import test from 'node:test';
import assert from 'node:assert/strict';
import * as C from 'cannon-es';
import * as THREE from 'three';
import {applyCableFinish, createCable, createSocketGeometry, createThreeCableView, createVerletCable, CABLE_FINISHES, CABLE_PRESETS} from '../../src/cable/index.js';

test('cable builds links between fixed anchors, steps, cuts into sections and disposes cleanly', () => {
 const world = new C.World({gravity: new C.Vec3(0, -9.82, 0)});
 const cable = createCable({world, endpoints: [{kind: 'fixed', position: [-4, 3, 0]}, {kind: 'fixed', position: [4, 3, 0]}], length: 8.8, breakStrength: 1e6});
 assert.equal(cable.links.length, 16);
 assert.equal(world.bodies.length, 18);     // 16 links + 2 owned anchors
 const events = []; cable.subscribe(e => events.push(e.type));
 for (let i = 0; i < 30; i++) { cable.beforeStep(1 / 120); world.step(1 / 120); cable.afterStep(1 / 120); }
 assert.equal(cable.snapshot().sections.length, 1);
 cable.breakAt(7);
 assert.equal(cable.snapshot().sections.length, 2);
 assert.ok(events.includes('cable:broken'));
 const scene = new THREE.Scene();
 const view = createThreeCableView({scene, cable: {links: cable.links, profile: cable.profile, get sections() { return cable.snapshot().sections; }}});
 view.update();
 assert.ok(view.vertexCount > 0);
 assert.equal(cable.profile, CABLE_PRESETS.rope);
 view.dispose(); cable.dispose();
 assert.equal(world.bodies.length, 0);
 assert.equal(scene.children.length, 0);
});

test('a cable is reeled in and paid out: its links share the new length and its attachments hold', () => {
 const world = new C.World({gravity: new C.Vec3(0, -9.82, 0)});
 world.solver.iterations = 32;
 // A rope hanging from a fixed point to a hook that is raised, as a winch does.
 const cable = createCable({world, endpoints: [{kind: 'fixed', position: [0, 8, 0]}, {kind: 'driven', position: [0, 2, 0]}], length: 6.1, breakStrength: 1e6});
 const events = []; cable.subscribe(event => events.push(event.type));
 const settle = steps => { for (let i = 0; i < steps; i++) { cable.beforeStep(1 / 120); world.step(1 / 120); cable.afterStep(1 / 120); } };
 settle(60);
 for (let i = 1; i <= 240; i++) {
  const hook = 2 + 3 * i / 240;   // up 3 m in two seconds
  cable.moveEndpoint(1, [0, hook, 0]);
  cable.setLength((8 - hook) * 1.01);
  settle(1);
 }
 settle(120);
 assert.ok(Math.abs(cable.length - 3.03) < 1e-9, 'the cable is as long as asked');
 assert.ok(Math.abs(cable.links.reduce((sum, link) => sum + link.length, 0) - cable.length) < 1e-9, 'its links add up to that length');
 assert.ok(events.includes('cable:reeled'));
 const top = cable.links[0].body, tip = top.pointToWorldFrame(new C.Vec3(-cable.links[0].length / 2, 0, 0));
 assert.ok(tip.distanceTo(new C.Vec3(0, 8, 0)) < .05, 'it still hangs from its fixing');
 const last = cable.links.at(-1), end = last.body.pointToWorldFrame(new C.Vec3(last.length / 2, 0, 0));
 assert.ok(end.distanceTo(new C.Vec3(0, 5, 0)) < .05, 'and still holds the hook, 3 m higher');
 assert.ok(cable.links.every(link => link.body.position.y > 4.9 && link.body.position.y < 8.1 && Math.hypot(link.body.position.x, link.body.position.z) < .4), 'the rope stayed between the two, near its line');
 cable.setLength(4);
 assert.equal(cable.length, 4, 'it can be paid out again');
 assert.throws(() => cable.setLength(.1), /at least/);
 cable.breakAt(3);
 assert.throws(() => cable.setLength(3.5), /cut/);
 cable.dispose();
});

test('the strands run on unbroken along a cable, and its sockets stay when it is at rest', () => {
 const world = new C.World({gravity: new C.Vec3(0, -9.82, 0)}), scene = new THREE.Scene();
 const cable = createCable({world, preset: 'suspension', endpoints: [{kind: 'fixed', position: [-4, 3, 0]}, {kind: 'fixed', position: [4, 3, 0]}], length: 8.4, breakStrength: 1e6});
 const view = createThreeCableView({scene, cable, sockets: true}), [tube, sockets] = view.roots, uv = tube.geometry.getAttribute('uv'), {index, drawRange} = tube.geometry;
 view.update();
 assert.equal(sockets.count, 2);
 let longest = 0;
 for (let i = 0; i < drawRange.count; i += 3) {
  const turns = [0, 1, 2].map(k => uv.getX(index.getX(i + k)));
  assert.ok(Math.max(...turns) - Math.min(...turns) < .2, 'no triangle spans the seam');
  longest = Math.max(longest, uv.getY(index.getX(i)));
 }
 assert.ok(Math.abs(longest - 8.4) < .4, `metres along: ${longest}`);
 view.dispose(); cable.dispose();
 assert.equal(scene.children.length, 0);
});

test('every preset names a finish that exists or none, and a wrong finish is refused', () => {
 for (const {finish} of Object.values(CABLE_PRESETS)) assert.ok(finish === undefined || finish in CABLE_FINISHES);
 const material = new THREE.MeshStandardMaterial();
 assert.throws(() => applyCableFinish(material, {radius: .1, finish: 'silk'}), /silk/);
 assert.throws(() => applyCableFinish(material, {radius: 0}), /radius/);
 assert.throws(() => createSocketGeometry(0), /radius/);
});

test('a Verlet cable hangs at its length, sleeps, sways in the wind and comes down when it is let go', () => {
 const from = new THREE.Vector3(-4, 6, 0), to = new THREE.Vector3(4, 6, 0), cable = createVerletCable({from, to, preset: 'suspension', slack: 1.02, floor: 0});
 const run = (seconds, wind) => { for (let t = 0; t < seconds; t += 1 / 60) cable.step(1 / 60, wind); };
 const middle = cable.points[4], length = () => cable.points.slice(1).reduce((sum, p, i) => sum + p.distanceTo(cable.points[i]), 0);
 run(12);
 assert.ok(cable.resting, 'it comes to rest');
 assert.ok(Math.abs(length() / 8 - 1.02) < .02 && middle.y < 5.7 && middle.y > 5, `${length()} ${middle.y}`);
 run(3, {x: 0, z: 20, speed: 20, gust: 0});
 assert.ok(middle.z > .05, 'the wind carries it');
 to.set(4, 5, 1);
 cable.step(1 / 60);
 assert.ok(cable.points[8].distanceTo(to) < 1e-9, 'its end follows');
 cable.release(0); cable.release(1);
 run(4);
 assert.ok(cable.points.every(p => p.y > 0 && p.y < .4), 'it lies on the floor');
 assert.throws(() => createVerletCable({from, to, stretch: 2}), /stretch/);
});
