import test from 'node:test';
import assert from 'node:assert/strict';
import {createTrussAssembly, TRUSS_MODULES, straightPath, archPath, ringPath, towerPath} from '../../src/destruction/truss-library.js';
import {createTrussGeometry} from '../../src/destruction/three/truss.js';
import {applySteelFinish} from '../../src/destruction/three/steel-finish.js';
import {MeshStandardMaterial} from 'three';
import {createAssemblySimulation} from '../../src/destruction/assembly-simulation.js';

test('every module assembles straight, and shares the joints where modules meet', () => {
  for (const [id, m] of Object.entries(TRUSS_MODULES)) {
    const d = createTrussAssembly({module: id, count: 3});
    assert.equal(d.nodes.length, (3 * m.bays + 1) * m.corners, id);
    assert.equal(d.nodes.filter(n => n.anchor).length, 2 * m.corners, id);
    assert.deepEqual([...new Set(d.members.map(x => x.part))].sort(), [0, 1, 2], id);
  }
});
test('a ring closes on itself, an arch has its span and rise', () => {
  const ring = createTrussAssembly({module: 'pierced', count: 8, path: ringPath(12), closed: true, anchors: 'none'});
  assert.equal(ring.nodes.length, 8 * 3 * 4);
  const used = ring.nodes.map(() => 0);
  for (const m of ring.members) if (m.role === 'chord') { used[m.a]++; used[m.b]++; }
  assert.ok(used.every(n => n === 2));
  const arch = archPath(40, 10);
  assert.ok(Math.abs(arch(0).position[0] + 20) < 1e-9 && Math.abs(arch(0).position[1]) < 1e-9 && Math.abs(arch(.5).position[1] - 10) < 1e-9);
});
test('wrong modules are refused by name', () => {
  assert.throws(() => createTrussAssembly({module: 'cardboard'}), /cardboard/);
  assert.throws(() => createTrussAssembly({count: 0}), /modules/);
  assert.throws(() => createTrussAssembly({module: 'light', count: 1, path: straightPath(2)}), /shorter/);
});
test('the drawn steel is sound: finite, unit normals, inside the size of the truss', () => {
  for (const id of Object.keys(TRUSS_MODULES)) for (const detail of ['full', 'joints', 'plain']) {
    const d = createTrussAssembly({module: id, count: 1}), g = createTrussGeometry(d, {detail}), p = g.getAttribute('position'), n = g.getAttribute('normal');
    for (let i = 0; i < p.count; i++) {
      assert.ok(Math.abs(p.getX(i)) < d.metadata.span / 2 + 2 && Math.abs(p.getY(i)) < d.metadata.height + 1, `${id} ${detail}`);
      assert.ok(Math.abs(Math.hypot(n.getX(i), n.getY(i), n.getZ(i)) - 1) < 1e-3, `${id} ${detail} normal ${i}`);
    }
  }
});
test('a girder between two supports stands, and a heavy hit breaks it', () => {
  const run = createAssemblySimulation({scene: 'building', definition: createTrussAssembly({module: 'bridgeGirder', count: 3, path: straightPath(27, 9)})});
  for (let i = 0; i < 60; i++) run.advance(1 / 30);
  const broken = () => run.system.members.filter(m => m.broken).length, middle = () => Math.min(...run.system.hubs.map(h => h.position.y));
  assert.equal(broken(), 0);
  assert.ok(middle() > 7, `sagged to ${middle()}`);
  run.command({type: 'fire', target: [0, 9, 0], mass: 4000, speed: 45});
  for (let i = 0; i < 90; i++) run.advance(1 / 30);
  assert.ok(broken() > 0, 'nothing broke');
  run.dispose();
});
test('a tower tapers and stands on its feet', () => {
  const d = createTrussAssembly({module: 'tower', count: 5, path: towerPath(30), taper: t => 1 - .7 * t, anchors: 'start'});
  const foot = d.nodes[0].position, head = d.nodes.at(-1).position;
  assert.ok(Math.abs(Math.hypot(head[0], head[2]) / Math.hypot(foot[0], foot[2]) - .3) < 1e-9);
});
test('the steel finish checks its settings and gets what it reads from the geometry', () => {
  const g = createTrussGeometry(createTrussAssembly({module: 'light', count: 1})), count = g.getAttribute('position').count;
  for (const name of ['edge', 'rest', 'uv', 'color']) assert.equal(g.getAttribute(name).count, count, name);
  assert.equal(applySteelFinish(new MeshStandardMaterial(), {rust: .8}).rust.value, .8);
  assert.throws(() => applySteelFinish(new MeshStandardMaterial(), {rust: 2}), /rust/);
});
