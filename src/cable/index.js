// Articulated rope/cable on the optional cannon-es peer dependency, plus a Three.js tube view.
export {createCable, CABLE_PRESETS, CABLE_BUDGET} from './cable.js';
export {createThreeCableView} from './three.js';
export {applyCableFinish, cableFinish, CABLE_FINISHES, CABLE_FINISH_LIMITS} from './finish.js';
export {createSocketGeometry} from './socket.js';
export {createVerletRope, resolveContact, VERLET_ROPE_DEFAULTS} from './verlet-rope.js';
export {createVerletCable, VERLET_CABLE_DEFAULTS} from './verlet-cable.js';
