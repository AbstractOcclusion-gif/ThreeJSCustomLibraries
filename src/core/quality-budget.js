// Quality that follows the measured frame rate: an ordered list of levels, cheapest first, and the rule that moves along it.
// What a level holds, and applying it, is the host's.
const WINDOW_MS = 1000;   // one frame rate measure
const GAP_MS = 2000;      // a frame this late is a page that was hidden, not a slow one

// modes: {name: index of the level it starts on}. Only 'auto' moves from there, the others hold it.
// fps: {urgent, low, high, slowWindows, fastWindows, maxFastWindows?}. Under `low` for slowWindows measures, or once under `urgent`,
// it goes down a level; over `high` for fastWindows it goes up one. With maxFastWindows, each climb that did not hold doubles the
// wait before the next, up to that: a device between two levels settles on the lower one instead of bouncing.
export function createQualityBudget({levels, modes, fps, mode: initial = 'auto', name: owner = 'quality'}) {
  let level, mode, slow, fast, warming, patience, climbed, since, last, frames = 0, measured = 0;
  function select(index) {
    level = index;
    slow = fast = 0;
    warming = true;
  }
  function setMode(name) {
    if (!Object.hasOwn(modes, name)) throw Error(`Unknown ${owner} mode: ${name}`);
    mode = name;
    patience = fps.fastWindows;
    climbed = false;
    select(modes[name]);
  }
  function down() {
    patience = climbed ? Math.min(patience * 2, fps.maxFastWindows ?? fps.fastWindows) : fps.fastWindows;
    climbed = false;
    select(level - 1);
  }
  setMode(initial);
  const budget = {
    setMode,
    // Other thresholds, on the same level.
    setFps(next) { fps = next; patience = fps.fastWindows; slow = fast = 0; },
    get mode() { return mode; },
    get level() { return level; },
    get tier() { return levels[level]; },
    get fps() { return measured; },
    // One frame rate measure, once a second. The one after a change of level is left out: it holds the change itself.
    // Returns whether the level changed.
    sample(value) {
      if (mode !== 'auto' || !Number.isFinite(value) || value <= 0) return false;
      if (warming) {
        warming = false;
        return false;
      }
      slow = value < fps.low ? slow + 1 : 0;
      fast = value > fps.high ? fast + 1 : 0;
      if ((slow >= fps.slowWindows || value < fps.urgent) && level > 0) down();
      else if (fast >= patience && level < levels.length - 1) {
        climbed = true;
        select(level + 1);
      } else return false;
      return true;
    },
    // Or call this at the start of every drawn frame, with the animation loop's time (ms): it measures and samples by itself.
    tick(now) {
      if (last === undefined || now - last > GAP_MS) {
        since = now;
        frames = -1;
      }
      last = now;
      frames++;
      if (now - since < WINDOW_MS) return false;
      measured = frames * 1000 / (now - since);
      since = now;
      frames = 0;
      return budget.sample(measured);
    },
  };
  return budget;
}
