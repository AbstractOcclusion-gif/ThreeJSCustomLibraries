// Presented frame intervals are wall time, independent of fixed flight substeps.
// Keep position out of reports so a test can be shared without the flight path.
export function intervals(values) {
  const sorted = values.slice().sort((a, b) => a - b);
  const sum = sorted.reduce((a, b) => a + b, 0);
  const at = (p) => sorted[Math.ceil(p * sorted.length) - 1] ?? null;
  return {
    frames: sorted.length,
    fps: sum ? (sorted.length * 1000) / sum : null,
    median: at(0.5),
    p90: at(0.9),
    p95: at(0.95),
    worst: at(1),
    over50: sorted.filter((v) => v > 50).length,
    overBudget: sorted.filter((v) => v > 1000 / 30).length,
  };
}
export function samplingWindow(seconds = 64) {
  let first,
    previous,
    lastTier,
    switches = 0,
    calls = 0,
    triangles = 0;
  const times = [],
    phases = new Map(),
    tiers = new Map();
  return (now, phase, tier, render) => {
    if (first == null) {
      first = previous = now;
      return;
    }
    const dt = now - previous;
    if (dt <= 0) return;
    previous = now;
    times.push(dt);
    if (!phases.has(phase)) phases.set(phase, []);
    phases.get(phase).push(dt);
    tiers.set(tier, (tiers.get(tier) || 0) + dt);
    if (lastTier && lastTier !== tier) switches++;
    lastTier = tier;
    calls = Math.max(calls, render.calls);
    triangles = Math.max(triangles, render.triangles);
    if (now - first < seconds * 1000) return;
    return {
      ...intervals(times),
      elapsedMs: now - first,
      tierMs: Object.fromEntries(tiers),
      switches,
      peakCalls: calls,
      peakTriangles: triangles,
      gpuMs: null,
      phases: Object.fromEntries(Array.from(phases, ([key, t]) => [key, intervals(t)])),
    };
  };
}
