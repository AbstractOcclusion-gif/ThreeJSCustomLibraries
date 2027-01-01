// Turf quality that holds a frame rate on any device: the share of the blades drawn (createGrassTurf's `density`).
import {createQualityBudget} from '../core/quality-budget.js';

// Shares of the blades, cheapest first.
export const GRASS_TURF_QUALITY_LEVELS = Object.freeze([.3, .4, .5, .6, .7, .8, .9, 1]);
export const GRASS_TURF_QUALITY_DEFAULTS = Object.freeze({mode: 'auto', targetFps: 30});
export const GRASS_TURF_QUALITY_MODES = Object.freeze(['eco', 'auto', 'fine']);   // the cheapest level, following the frame rate, every blade

const HOLD = .95;         // share of the target under which the picture is too slow
const URGENT = .5;        // share under which one measure is enough
const HEADROOM = 1.15;    // times the target that shows room for the next level: about what it costs
const TOP_FPS = 57;       // a 60 Hz screen never measures more than this for sure
const WINDOWS = Object.freeze({slowWindows: 2, fastWindows: 3, maxFastWindows: 48});
const thresholds = target => ({urgent: target * URGENT, low: target * HOLD, high: Math.min(target * HEADROOM, TOP_FPS), ...WINDOWS});

// 'auto' starts with every blade and thins until the target holds: a screen that waits for its refresh shows no room to climb
// by, so the way down finds the level. The host calls tick(now) at the start of each frame and passes `density` to the turf.
export function createGrassTurfQuality({mode = GRASS_TURF_QUALITY_DEFAULTS.mode, targetFps = GRASS_TURF_QUALITY_DEFAULTS.targetFps} = {}) {
  const checked = value => { if (!(value > 0) || value >= TOP_FPS) throw RangeError(`Grass turf quality targetFps is above 0 and under ${TOP_FPS}`); return value; };
  let target = checked(targetFps);
  const top = GRASS_TURF_QUALITY_LEVELS.length - 1;
  const budget = createQualityBudget({levels: GRASS_TURF_QUALITY_LEVELS, modes: {eco: 0, auto: top, fine: top}, fps: thresholds(target), mode, name: 'grass turf quality'});
  return {
    get mode() { return budget.mode; },
    set mode(name) { budget.setMode(name); },
    get targetFps() { return target; },
    set targetFps(value) { target = checked(value); budget.setFps(thresholds(target)); },
    get level() { return budget.level; },
    get fps() { return budget.fps; },
    get density() { return budget.tier; },
    // now: the animation loop's time, ms. Returns whether the level changed.
    tick(now) { return budget.tick(now); },
  };
}
