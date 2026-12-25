// Streaming distances are metres in the aircraft frame. The gap between
// entry and exit speeds prevents a jet near the threshold churning tiles.
// Values retain the existing E57.6 provider and flight tuning.
const FAST_ENTER_MPS = 255, FAST_EXIT_MPS = 235;
const HIGH_JET_M = 6500;
const JET_LEAD_M = 4200, LOCAL_LEAD_M = 1050, BASE_LEAD_M = 250;
const COLD_LATENCY_MS = 3200, HORIZONTAL_SECONDS = 1.5, DESCENT_SECONDS = 8;

export function fastFlight(f, adapt, previous) {
  if (!f.jet || !adapt) return false;
  if (f.sim.speed > FAST_ENTER_MPS) return true;
  if (f.sim.speed < FAST_EXIT_MPS) return false;
  return previous;
}

export function regionalDetail(f, opts, fast) {
  return opts.saver || f.high || fast || (f.jet && f.sim.pos?.y > HIGH_JET_M && opts.adapt);
}

export function leadMetres(f, latencyMs) {
  const seconds = HORIZONTAL_SECONDS + (latencyMs || COLD_LATENCY_MS) / 1000;
  return Math.min(
    f.jet ? JET_LEAD_M : LOCAL_LEAD_M,
    BASE_LEAD_M + f.sim.speed * seconds + Math.max(0, -f.sim.vel.y) * DESCENT_SECONDS,
  );
}
