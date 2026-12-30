// Ocean quality that holds a frame rate on any device: the picture's pixels first (most of the cost), then how often the
// caustic map is redrawn (most of what is left on a small picture).
import {createQualityBudget} from '../../core/quality-budget.js';

// pixels: of the drawing buffer. causticsEvery: frames between two caustic maps.
export const WATER_QUALITY_LEVELS = Object.freeze([
  [90000, 3], [120000, 2], [165000, 2], [225000, 2], [310000, 1], [430000, 1], [600000, 1], [850000, 1], [1200000, 1], [1700000, 1], [2600000, 1],
].map(([pixels, causticsEvery]) => Object.freeze({pixels, causticsEvery})));
export const WATER_QUALITY_DEFAULTS = Object.freeze({mode: 'auto', targetFps: 40, startLevel: 3});
export const WATER_QUALITY_MODES = Object.freeze(['eco', 'auto', 'fine']);   // the cheapest level, following the frame rate, the best level

const HOLD = .95;         // share of the target under which the picture is too slow
const URGENT = .5;        // share under which one measure is enough
const HEADROOM = 1.35;    // times the target that shows room for the next level: about what it costs
const TOP_FPS = 57;       // a 60 Hz screen never measures more than this for sure
const WINDOWS = Object.freeze({slowWindows: 2, fastWindows: 3, maxFastWindows: 48});
const thresholds = target => ({urgent: target * URGENT, low: target * HOLD, high: Math.min(target * HEADROOM, TOP_FPS), ...WINDOWS});

// startLevel: where 'auto' begins. The host owns the renderer: at the start of each frame, before drawing, it calls tick(now) and
// sets renderer.setPixelRatio(quality.pixelRatio(width, height)) when that returns true, as on a resize or a change of mode.
export function createWaterQuality({ocean, mode = WATER_QUALITY_DEFAULTS.mode, targetFps = WATER_QUALITY_DEFAULTS.targetFps, startLevel = WATER_QUALITY_DEFAULTS.startLevel}) {
  if (!ocean) throw Error('Water quality needs an ocean surface');
  if (!WATER_QUALITY_LEVELS[startLevel]) throw RangeError(`Water quality startLevel is 0..${WATER_QUALITY_LEVELS.length - 1}`);
  const checked = value => { if (!(value > 0) || value >= TOP_FPS) throw RangeError(`Water quality targetFps is above 0 and under ${TOP_FPS}`); return value; };
  let target = checked(targetFps);
  const budget = createQualityBudget({levels: WATER_QUALITY_LEVELS, modes: {eco: 0, auto: startLevel, fine: WATER_QUALITY_LEVELS.length - 1},
    fps: thresholds(target), mode, name: 'water quality'});
  const apply = () => { if (ocean.caustics) ocean.caustics.settings.every = budget.tier.causticsEvery; };
  apply();
  return {
    get mode() { return budget.mode; },
    set mode(name) { budget.setMode(name); apply(); },
    get targetFps() { return target; },
    set targetFps(value) { target = checked(value); budget.setFps(thresholds(target)); },
    get level() { return budget.level; },
    get fps() { return budget.fps; },
    // width, height: of the canvas in CSS pixels. limit: the highest ratio wanted.
    pixelRatio(width, height, limit = globalThis.devicePixelRatio ?? 1) { return Math.min(limit, Math.sqrt(budget.tier.pixels / Math.max(1, width * height))); },
    tick(now) {
      const changed = budget.tick(now);
      if (changed) apply();
      return changed;
    },
  };
}
