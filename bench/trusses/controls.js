import {STEEL_FINISH_FIELDS} from '../../src/destruction/three/steel-finish.js';
import {TRUSS_MODULES} from '../../src/destruction/truss-library.js';
import {lookFolder} from '../kit/controls.js';
import {QUALITIES, SCENES} from './light.js';
import {SHAPES} from './shapes.js';

export function trussControls(gui, state, {touch, rebuild, light, cables, steel}) {
  gui.add(state, 'scene', Object.keys(SCENES)).name('Light').onChange(light.setScene);
  gui.add(state, 'quality', Object.keys(QUALITIES)).name('Quality').onChange(light.setQuality);
  gui.add(state, 'module', Object.fromEntries(Object.entries(TRUSS_MODULES).map(([id, {label}]) => [label, id]))).name('Module').onChange(rebuild);
  gui.add(state, 'shape', SHAPES).name('Shape').onChange(rebuild);
  gui.add(state, 'count', 2, 16, 1).name('Modules').onChange(rebuild);
  gui.add(state, 'cables').name('Cables').onChange(cables);
  if (!touch) {
    gui.add(state, 'mass', 200, 12000, 100).name('Shot (kg)');
    gui.add(state, 'speed', 15, 80, 1).name('Shot (m/s)');
    gui.add({rebuild}, 'rebuild').name('Rebuild');
  }
  const finish = lookFolder(gui, 'Steel', STEEL_FINISH_FIELDS, steel), paint = {color: '#' + steel.paint.value.getHexString()};
  finish.addColor(paint, 'color').name('Paint').onChange(color => steel.paint.value.set(color));
}
