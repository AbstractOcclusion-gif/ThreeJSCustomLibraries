// The level of a stream along its way. The ground under it may climb: over a bump, a road, a bad survey. The water
// never does. It cuts through a rise and stands in a level basin before it. Where the way is too steep to run, it
// falls in steps with nearly level pools between.
export const DESCENT_DEFAULTS = Object.freeze({
  keep: .25,        // where the ground climbs, the share of it that lies under the basin: low digs, high fills
  steep: .08,       // fall over run from which the stream falls in steps
  pool: .02,        // fall over run of a pool
  step: .5,         // m, the height a step aims at
  spacing: [4, 8],  // m from one step to the next
  fall: 1,          // m of stream taken by one fall
});

function quantile(sorted, share) {
  const at = share * (sorted.length - 1), low = Math.floor(at);
  return sorted[low] + (sorted[Math.min(low + 1, sorted.length - 1)] - sorted[low]) * (at - low);
}

// The nearest levels to these heights that never rise from the first to the last.
export function runDownhill(heights, {keep} = DESCENT_DEFAULTS) {
  const basins = [];
  for (const height of heights) {
    if (!Number.isFinite(height)) throw RangeError('A river needs finite ground heights');
    basins.push({heights: [height], level: height});
    while (basins.length > 1 && basins.at(-1).level >= basins.at(-2).level) {
      const last = basins.pop(), into = basins.at(-1);
      into.heights = into.heights.concat(last.heights).sort((a, b) => a - b);
      into.level = quantile(into.heights, keep);
    }
  }
  return basins.flatMap(({heights: held, level}) => held.map(() => level));
}

// levels at stations 0, spacing, 2 spacing... m. Returns {stations, levels} with the falls cut in. Never above `levels`:
// a pool is dug into the slope, not dammed above it.
export function cutFalls(levels, spacing, settings = {}) {
  const {steep, pool, step, spacing: [near, far], fall} = {...DESCENT_DEFAULTS, ...settings};
  const end = (levels.length - 1) * spacing;
  const at = s => {
    const k = Math.min(levels.length - 2, Math.floor(s / spacing)), t = s / spacing - k;
    return levels[k] + (levels[k + 1] - levels[k]) * t;
  };
  const stations = [0], heights = [levels[0]];
  while (stations.at(-1) < end - 1e-6) {
    const here = stations.at(-1), y = heights.at(-1);
    const slope = (y - at(Math.min(here + near, end))) / near, falls = slope > steep;
    const reach = here + (falls ? Math.min(far, Math.max(near, step / slope)) : near);
    const there = reach < end - fall ? reach : end, level = at(there), run = there - here - fall;
    if (falls && run > fall && level + pool * run < y) {
      stations.push(here + fall);
      heights.push(level + pool * run);
    }
    stations.push(there);
    heights.push(level);
  }
  return {stations, levels: heights};
}
