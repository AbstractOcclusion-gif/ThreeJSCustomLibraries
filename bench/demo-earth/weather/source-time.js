// The archive's last slot is the next day's 00 UTC. Keep that endpoint
// addressable during replay while preserving the original looping demo.
export const MIDNIGHT = Date.UTC(2020, 5, 21);
const HOUR = 3600000,
  DAY = 24 * HOUR;
export const END = MIDNIGHT + DAY;
const label = (ms) => new Date(ms).toISOString().slice(0, 16).replace('T', ' ') + ' UTC';

export function sourceTime() {
  let anchor = null;
  return {
    kind: 'reanalysis',
    runUtcMs: null,
    sunUtcMs: MIDNIGHT,
    validUtcMs: MIDNIGHT,
    held: false,
    generation: 0,
    get replaying() {
      return anchor !== null;
    },
    replay(selected, valid) {
      anchor = {selected, valid};
      this.generation++;
      this.sample(selected);
    },
    loop() {
      anchor = null;
      this.generation++;
      this.sample(this.sunUtcMs);
    },
    sample(utc) {
      this.sunUtcMs = utc;
      const offset = anchor ? utc - anchor.selected + (anchor.valid - MIDNIGHT) : ((utc % DAY) + DAY) % DAY;
      const bounded = Math.max(0, Math.min(DAY, offset));
      this.held = offset !== bounded;
      this.validUtcMs = MIDNIGHT + bounded;
      return bounded / HOUR;
    },
    describe() {
      const mode = anchor ? 'Replay' : 'June loop';
      const reason = this.held
        ? ' · endpoint held'
        : Math.abs(this.sunUtcMs - this.validUtcMs) >= 1
          ? ' · different dates'
          : '';
      return 'Sun · ' + label(this.sunUtcMs) + '\n' + mode + ' · ' + label(this.validUtcMs) + '\nReanalysis' + reason;
    },
  };
}
