import {PLASMA_ARC_FIELDS, PLASMA_CURRENT_FIELDS, PLASMA_FIELDS, PLASMA_SPARK_FIELDS} from '../../src/plasma/index.js';
import {lookFolder} from '../kit/controls.js';

export const plasmaControls = (gui, look) => lookFolder(gui, 'Plasma', PLASMA_FIELDS, look);
export const plasmaArcControls = (gui, look) => lookFolder(gui, 'Arcs', PLASMA_ARC_FIELDS, look);
export const plasmaSparkControls = (gui, look) => lookFolder(gui, 'Sparks', PLASMA_SPARK_FIELDS, look);
export const plasmaCurrentControls = (gui, look) => lookFolder(gui, 'Current', PLASMA_CURRENT_FIELDS, look);
