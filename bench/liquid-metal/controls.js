import {LIQUID_METAL_FIELDS} from '../../src/liquid-metal/index.js';
import {lookFolder} from '../kit/controls.js';

export const liquidMetalControls = (gui, look) => lookFolder(gui, 'Liquid metal', LIQUID_METAL_FIELDS, look);
