// The archive's last slot is the next day's 00 UTC. Keep that endpoint
// addressable during replay while preserving the original looping demo.
export const MIDNIGHT = Date.UTC(2020, 5, 21);
const HOUR = 3600000,
  DAY = 24 * HOUR;
export const END = MIDNIGHT + DAY;
export const WEATHER_DAYS = Object.freeze([
  Date.UTC(2024, 0, 11), Date.UTC(2024, 2, 20), Date.UTC(2024, 8, 18), Date.UTC(2024, 11, 21),
]);
const available = [MIDNIGHT, ...WEATHER_DAYS];
export const archiveOf = valid => available.find(day => valid >= day && valid <= day + DAY);

// Place all months on a common leap-year circle. Never interpolate different storms.
function position(ms) {
  const date = new Date(ms);
  return Date.UTC(2024, date.getUTCMonth(), date.getUTCDate()) / DAY;
}
const anchors = available.map(position);
export function closestDay(ms) {
  const point = position(ms);
  let nearest = 0, best = Infinity;
  for (let i = 0; i < anchors.length; i++) {
    const delta = Math.abs(anchors[i] - point), d = Math.min(delta, 366 - delta);
    if (d < best) { best = d; nearest = i; }
  }
  return available[nearest];
}
const label = (ms) => new Date(ms).toISOString().slice(0, 16).replace('T', ' ') + ' UTC';

export function sourceTime() {
  let anchor = null, following = false, previous = null;
  return {
    kind: 'reanalysis',
    day: MIDNIGHT,
    get following() { return following; },
    follow() {
      anchor = previous = null;
      following = true;
      this.generation++;
    },
    runUtcMs: null,
    sunUtcMs: MIDNIGHT,
    validUtcMs: MIDNIGHT,
    held: false,
    generation: 0,
    get replaying() {
      return anchor !== null;
    },
    replay(selected, valid) {
      const day = archiveOf(valid);
      if (day === undefined) throw Error('Unknown weather replay date');
      this.day = day;
      following = false;
      anchor = {selected, valid};
      this.generation++;
      this.sample(selected);
    },
    loop() {
      anchor = null;
      this.day = MIDNIGHT;
      following = false;
      this.generation++;
      this.sample(this.sunUtcMs);
    },
    sample(utc) {
      this.sunUtcMs = utc;
      const date = Math.floor(utc / DAY);
      if (following && previous !== date) {
        const day = closestDay(utc);
        if (this.day !== day) this.generation++;
        this.day = day;
        previous = date;
      }
      const offset = anchor ? utc - anchor.selected + (anchor.valid - this.day) : ((utc % DAY) + DAY) % DAY;
      const bounded = Math.max(0, Math.min(DAY, offset));
      this.held = offset !== bounded;
      this.validUtcMs = this.day + bounded;
      return bounded / HOUR;
    },
    describe() {
      const mode = anchor ? 'Replay' : following ? 'Weather' : 'June loop';
      const reason = this.held
        ? ' · endpoint held'
        : Math.abs(this.sunUtcMs - this.validUtcMs) >= 1
          ? following ? ' · seasonal analogue' : ' · different dates'
          : '';
      return 'Sun · ' + label(this.sunUtcMs) + '\n' + mode + ' · ' + label(this.validUtcMs) + '\nReanalysis' + reason;
    },
  };
}
