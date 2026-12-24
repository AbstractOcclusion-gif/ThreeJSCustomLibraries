import {TRUSS_MODULES} from '../../src/destruction/truss-library.js';

export const SHAPES = {Girder: 'girder', Arch: 'arch', Ring: 'ring', Tower: 'tower'};
export function trussControls(gui, state, {rebuild}) {
  gui.add(state, 'module', Object.fromEntries(Object.entries(TRUSS_MODULES).map(([id, {label}]) => [label, id]))).name('Module').onChange(rebuild);
  gui.add(state, 'shape', SHAPES).name('Shape').onChange(rebuild);
  gui.add(state, 'count', 2, 16, 1).name('Modules').onChange(rebuild);
  gui.add(state, 'detail', {'Full': 'full', 'Without rivets': 'joints', 'Plain': 'plain'}).name('Detail').onChange(rebuild);
  gui.add(state, 'mass', 200, 12000, 100).name('Shot (kg)');
  gui.add(state, 'speed', 15, 80, 1).name('Shot (m/s)');
  gui.add({rebuild}, 'rebuild').name('Rebuild');
}
