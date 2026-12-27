import {PLASMA_ARC_FIELDS, PLASMA_FIELDS} from '../../src/plasma/index.js';
import {lookFolder} from '../kit/controls.js';

export const plasmaControls = (gui, look) => lookFolder(gui, 'Plasma', PLASMA_FIELDS, look);
export const plasmaArcControls = (gui, look) => lookFolder(gui, 'Arcs', PLASMA_ARC_FIELDS, look);
