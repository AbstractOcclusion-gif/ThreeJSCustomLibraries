// Display, ocean, cloud and light shaft resolutions are deliberately independent.
// The lowest tier retains the original 04 sample budget for the cloud layer.
const tiers = [
  [520000, 0.68, 0.22, 34, 0.146, 14],
  [580000, 0.75, 0.23, 36, 0.156, 15],
  [680000, 0.82, 0.26, 38, 0.18, 16],
  [780000, 0.88, 0.3, 42, 0.2, 18],
  [850000, 0.94, 0.35, 46, 0.24, 20],
  [900000, 1, 0.43, 52, 0.28, 23],
  [900000, 1, 0.62, 64, 0.33, 25],
].map(([pixels, sea, share, steps, air, airSteps]) => ({pixels, sea, share, steps, air, airSteps}));
const preset = {eco: 0, auto: 3, fine: 6};
const interval = 1000 / 30,
  slack = 1.5;
// Frame caps offered in flight. 0 follows the display.
export const CAPS = [30, 60, 0];
export function flightBudget() {
  let mode,
    level,
    next = 0,
    last = null,
    spare = false,
    quiet = 0,
    warm = 0,
    cap = CAPS[0];
  let sum = 0,
    count = 0,
    idle = 0,
    late = 0,
    p90 = 0,
    fps = 0;
  const times = new Float32Array(256);
  const resetWindow = () => {
    sum = count = idle = late = 0;
  };
  function setLevel(index) {
    level = index;
    quiet = 0;
    warm = 1;
    resetWindow();
  }
  function reset() {
    next = 0;
    last = null;
    spare = false;
    resetWindow();
    quiet = 0;
    warm = 1;
  }
  function setMode(name, index = preset[name]) {
    mode = name;
    setLevel(index);
    reset();
  }
  setMode('auto');
  return {
    get tier() {
      return tiers[level];
    },
    get level() {
      return level;
    },
    get mode() {
      return mode;
    },
    get p90() {
      return p90;
    },
    get fps() {
      return fps;
    },
    get limited() {
      return cap;
    },
    setMode,
    reset,
    limit(fps) {
      cap = fps;
      reset();
    },
    // Only skip rendering. Physics receives the entire time since the last drawn frame.
    tick(now) {
      const wait = cap ? 1000 / cap : interval;
      if (cap && now + slack < next) {
        spare = true;
        return -1;
      }
      if (!next || now - next > wait * 0.8) next = now;
      next += wait;
      const ms = last === null ? 0 : now - last;
      last = now;
      if (ms > 0 && ms < 500) {
        times[count++] = ms;
        sum += ms;
        if (spare) idle++;
        if (ms > interval + 5) late++;
      }
      spare = false;
      return Math.min(ms * 0.001, 0.09);
    },
    // Wait for sustained headroom before adding work. Avoid bouncing between tiers
    // on a 60 Hz display where both 17 ms and 33 ms of GPU work appear as 30 FPS.
    sample(fog, locked = false) {
      if (sum < 1050 && count < times.length) return false;
      p90 = times.subarray(0, count).sort()[Math.ceil(count * 0.9) - 1];
      fps = (count * 1000) / sum;
      const urgent = fps < 23;
      const slow = fps < 28.6 || late / count > 0.13;
      // Quality always aims for a steady 30. Higher caps only spend what is left.
      const paced = cap === CAPS[0];
      const fast = paced ? idle / count > 0.9 && late === 0 && fps > 29.5 : fps > 39 && p90 < 31;
      resetWindow();
      if (locked) return false;
      if (
        (fog?.active === 'C' || fog?.active === 'D' || (fog?.active === 'E' && fog.zones.zoneSteps.value > 0)) &&
        fog.adapt(slow || (!paced && fps < 55), fast && (paced || fps > 58))
      )
        return false;
      if (mode !== 'auto') return false;
      if (warm > 0 && !urgent) {
        warm--;
        return false;
      }
      quiet = fast ? quiet + 1 : 0;
      if (slow && level > 0) {
        setLevel(Math.max(0, level - (urgent ? 2 : 1)));
        return true;
      }
      if (quiet >= 8 && level < 5) {
        setLevel(level + 1);
        return true;
      }
      return false;
    },
  };
}

// Both canvas dimensions clear the drawing buffer when assigned. Events,
// quality changes and completed lab legs can all occur after the last draw.
// Coalesce them and apply only when we are about to render another frame.
export function flightViewport(renderer, camera, budget, reset) {
  let pending = true,
    width = 0,
    height = 0,
    ratio = 0;
  return {
    request() {
      pending = true;
    },
    begin(w, h, dpr) {
      if (!pending || w <= 0 || h <= 0) return;
      pending = false;
      const scale = Math.min(dpr, 1.4, Math.sqrt(budget.tier.pixels / (w * h)));
      if (w === width && h === height && ratio === scale) return;
      width = w;
      height = h;
      ratio = scale;
      renderer.setDrawingBufferSize(w, h, scale);
      renderer.domElement.style.width = w + 'px';
      renderer.domElement.style.height = h + 'px';
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      reset();
    },
  };
}
