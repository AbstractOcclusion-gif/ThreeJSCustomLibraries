// Cables hung inside a truss, from one splice to the next. They have a small world of their own: the truss carries them
// and drops them, they do not pull on it.
import * as C from 'cannon-es';
import {createFixedStep} from '../../src/core/fixed-step.js';
import {createCable, createThreeCableView} from '../../src/cable/index.js';
import {createMount, splices} from './shapes.js';

const WORLD = {gravity: -9.82, iterations: 24, ground: 1};                 // ground: collision group, the only one a cable meets
// preset, corner of the truss, where it hangs from that corner (share of the width and of the height, inwards), slack.
const WIDE = [
  {preset: 'suspension', corner: 0, side: .17, down: .12, slack: 1.012, sockets: true},
  {preset: 'suspension', corner: 0, side: .11, down: .2, slack: 1.02, sockets: true},
  {preset: 'support', corner: 1, side: .1, down: .1, slack: 1.014, sockets: true},
  {preset: 'transmission', corner: 1, side: .15, down: .1, slack: 1.022, sockets: false},
  {preset: 'utility', corner: 1, side: .2, down: .1, slack: 1.03, sockets: false},
];
const GALVANISED = {color: 0xb4b9bb, metalness: .55, roughness: .42};
const SLIM = [{preset: 'support', corner: 0, side: 0, down: .3, slack: 1.01, sockets: true}];
const SLIM_BELOW = 2.5, SEGMENTS = 8, STRENGTH = 2e5, MOVED = .002, SEEN = 400;   // m of the smaller side; links; N; m; m they are drawn from

export function createTrussCables({scene, definition}) {
  const world = new C.World({gravity: new C.Vec3(0, WORLD.gravity, 0), allowSleep: true}), clock = createFixedStep();
  world.solver.iterations = WORLD.iterations;
  const ground = new C.Body({shape: new C.Plane()});
  ground.quaternion.setFromEuler(-Math.PI / 2, 0, 0);
  world.addBody(ground);
  const {width, height, corners} = definition.metadata.truss.module, rows = splices(definition), lines = Math.min(width, height) < SLIM_BELOW ? SLIM : WIDE;
  const runs = lines.flatMap(({preset, corner, side, down, slack, sockets}) => rows.slice(1).map((row, i) => {
    // Corner 0 is on the +side, corner 1 on the other; a triangle has its corner 0 on top.
    const inward = corners === 4 && corner === 0 ? -1 : 1, mounts = [rows[i], row].map(nodes => createMount(definition, nodes[corner], inward * side * width, -down * height));
    const cable = createCable({
      world, preset, segments: SEGMENTS, breakStrength: STRENGTH, length: mounts[0].at.distanceTo(mounts[1].at) * slack,
      endpoints: mounts.map(({at}) => ({kind: 'driven', position: at.toArray()})),
    });
    for (const {body} of cable.links) body.collisionFilterMask = WORLD.ground;
    let state = cable.snapshot();
    cable.subscribe(() => { state = cable.snapshot(); });
    const view = createThreeCableView({scene, sockets, cullDistance: SEEN, cable: {links: cable.links, profile: {...cable.profile, ...(sockets ? GALVANISED : {})}, get sections() { return state.sections; }}});
    for (const mesh of view.roots) mesh.castShadow = mesh.receiveShadow = true;
    return {cable, mounts, view, nodes: [rows[i][corner], row[corner]]};
  }));
  const step = dt => {
    for (const {cable} of runs) cable.beforeStep(dt);
    world.step(dt);
    for (const {cable} of runs) cable.afterStep(dt);
  };
  return {
    count: runs.length,
    // The truss has begun to move: hubs[i] is the body of its joint i.
    follow(hubs) { for (const {mounts, nodes} of runs) mounts.forEach((mount, end) => mount.follow(hubs[nodes[end]])); },
    show(on) { for (const {view} of runs) for (const mesh of view.roots) mesh.layers.set(on ? 0 : 1); },
    update(dt) {
      for (const {cable, mounts} of runs) mounts.forEach((mount, end) => { if (cable.attachments[end] && mount.update(MOVED)) cable.moveEndpoint(end, mount.at.toArray()); });
      clock.advance(dt, step);
      for (const {view} of runs) view.update();
    },
    dispose() { for (const {cable, view} of runs) { view.dispose(); cable.dispose(); } },
  };
}
