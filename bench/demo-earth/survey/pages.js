// The fractional part carries half the fade, zero always means absent.
// A retiring page remains readable until it has fully softened to the root.
export const FADE_IN = 0.42,
  FADE_OUT = 0.24;
export function evolve(cache, slots, wanted, dt) {
  let evicted = 0;
  for (const [id, p] of cache) {
    if (wanted.includes(id)) p.opacity = Math.min(1, p.opacity + dt / FADE_IN);
    else p.opacity = Math.max(0, p.opacity - dt / FADE_OUT);
    slots[id - 1] = p.slot + 1 + 0.5 * p.opacity;
    if (p.opacity === 0 && !wanted.includes(id)) {
      cache.delete(id);
      slots[id - 1] = 0;
      evicted++;
    }
  }
  return evicted;
}
export function freeSlot(cache, capacity) {
  const used = new Set(Array.from(cache.values(), (p) => p.slot));
  for (let i = 0; i < capacity; i++) if (!used.has(i)) return i;
  return -1;
}
