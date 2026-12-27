// Cables hung inside a truss, from one splice to the next: Verlet cables, no physics engine. They sway in the weather's
// wind, and when the truss breaks they go where its joints go.
import {createThreeCableView, createVerletCable} from '../../src/cable/index.js';
import {createMount, splices} from './shapes.js';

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
const SLIM_BELOW = 2.5, SEGMENTS = 8, FLOOR = 0, MOVED = .002, SEEN = 400, ROUNDS = 24;   // m of the smaller side; links; m; m; m they are drawn from; rings of a tube

export function createTrussCables({scene, definition}) {
  const {width, height, corners} = definition.metadata.truss.module, rows = splices(definition), lines = Math.min(width, height) < SLIM_BELOW ? SLIM : WIDE;
  const runs = lines.flatMap(({preset, corner, side, down, slack, sockets}) => rows.slice(1).map((row, i) => {
    // Corner 0 is on the +side, corner 1 on the other; a triangle has its corner 0 on top.
    const inward = corners === 4 && corner === 0 ? -1 : 1, mounts = [rows[i], row].map(nodes => createMount(definition, nodes[corner], inward * side * width, -down * height));
    const cable = createVerletCable({from: mounts[0].at, to: mounts[1].at, preset, slack, segments: SEGMENTS, floor: FLOOR});
    const view = createThreeCableView({scene, sockets, subdivisions: ROUNDS, cullDistance: SEEN, cable: {links: cable.links, profile: {...cable.profile, ...(sockets ? GALVANISED : {})}}});
    for (const mesh of view.roots) mesh.castShadow = mesh.receiveShadow = true;
    return {cable, mounts, view, nodes: [rows[i][corner], row[corner]]};
  }));
  let frame = 0;
  return {
    count: runs.length,
    // The truss has begun to move: hubs[i] is the body of its joint i.
    follow(hubs) { for (const {mounts, nodes} of runs) mounts.forEach((mount, end) => mount.follow(hubs[nodes[end]])); },
    // wind: of the core environment.
    update(dt, wind) {
      frame++;
      runs.forEach(({cable, mounts, view}, i) => {
        for (const mount of mounts) mount.update(MOVED);
        cable.step(dt, wind);
        // Half of the tubes each frame: they sway slowly.
        if ((frame + i) % 2) view.update();
      });
    },
    dispose() { for (const {view} of runs) view.dispose(); },
  };
}
