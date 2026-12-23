// The Earth renderer has a smaller canvas range below the lowest Flyby
// tier. A 60 Hz panel can alternate 33 and 50 ms while averaging 24 FPS.
// Count actual presentations, including late frames, independently of the
// HUD's last published FPS. Fixed modes and time in the lab are excluded.
const caps = [520000, 425000, 340000, 275000, 220000];
const WINDOW_MS = 1100, LATE_MS = 38, PAUSE_MS = 500;
const RECOVERY_WINDOWS = 7;

export function earthResolution() {
  let index = 0, last, elapsed = 0, frames = 0, late = 0, slow = 0, fast = 0;
  let recovery = RECOVERY_WINDOWS;
  function reset() {
    index = slow = fast = elapsed = frames = late = 0;
    last = undefined;
    recovery = RECOVERY_WINDOWS;
  }
  return {
    reset,
    get active() {
      return index > 0;
    },
    // Spend fewer pixels on the two reconstructed cloud layers only
    // under sustained Auto pressure. Keep the scene and ray counts intact.
    get cloudScale() {
      return index === 4 ? .74 : index === 3 ? .86 : 1;
    },
    pixels(budget, lab) {
      if (budget.level !== 0 || budget.mode !== 'auto' || lab) reset();
      if (lab) return caps[0];
      return index ? caps[index] : budget.tier.pixels;
    },
    sample(now, budget, paused) {
      if (budget.mode !== 'auto' || budget.level !== 0) return reset();
      const ms = now - last;
      last = paused ? undefined : now;
      if (paused || !(ms > 0) || ms >= PAUSE_MS) {
        slow = fast = elapsed = frames = late = 0;
        return;
      }
      elapsed += ms;
      frames++;
      if (ms > LATE_MS) late++;
      if (elapsed < WINDOW_MS) return;
      const fps = frames * 1000 / elapsed;
      // One long upload should not soften the whole view.
      slow = fps < 28.5 && late > frames * .12 ? slow + 1 : 0;
      fast = fps > 29.5 && late === 0 ? fast + 1 : 0;
      if (slow >= 2 || (slow && fps < 24)) {
        index = Math.min(caps.length - 1, index + (fps < 22 ? 2 : 1));
        slow = fast = 0;
      } else if (index && fast >= recovery) {
        index--;
        fast = 0;
        // Longer stable period between probes after a recovery attempt.
        recovery = Math.min(RECOVERY_WINDOWS * 3, recovery + RECOVERY_WINDOWS);
      }
      elapsed = frames = late = 0;
    },
  };
}
