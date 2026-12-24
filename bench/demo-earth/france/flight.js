import {direct} from '../aviation/free-flight.js';
import {Vector3, Euler, Quaternion} from 'three';
import {overlayKey} from './overlays.js';
import {stepJet, limits} from '../aviation/jet.js';
import {startHover, stepHover} from '../aviation/hover.js';
import {Leg, stepProp} from '../aviation/leg.js';
import {direction, eastAt, northAt} from '../navigation.js';
import {frame} from '../inland/field.js';
import {RAD, xy, GRID, SIDE, id, clamp} from './grid.js';
const earth = 6371000,
  REBASE = 2000,
  WAITING = 0.1; // of the way back up, low enough to see the first tiles arrive

const geo = (n) => [Math.asin(n.z) / RAD, Math.atan2(n.y, n.x) / RAD];
function basis(up) {
  return frame({up: up.toArray(), east: eastAt(up).toArray(), south: northAt(up).negate().toArray()});
}
export function course(lat, lon, a, b) {
  const phi = lat * RAD,
    theta = a * RAD,
    dl = (b - lon) * RAD;
  return Math.atan2(
    Math.sin(dl) * Math.cos(theta),
    Math.cos(phi) * Math.sin(theta) - Math.sin(phi) * Math.cos(theta) * Math.cos(dl),
  );
}
export const beyond = [
  [43.494, 2.375, 'Mazamet'],
  [43.492, 2.417, 'Pont-de-Larn'],
  [43.481, 2.465, 'Le Vintrou'],
  [43.479, 2.492, 'Saint-Amans'],
  [43.474, 2.542, 'Rouairoux'],
  [43.4696, 2.58165, 'Lacabarède'],
  [43.476, 2.625, 'Labastide'],
  [43.479, 2.688, 'Le col'],
  [43.488, 2.759, 'Saint-Pons'],
  [43.456, 2.848, 'Jaur'],
  [43.436, 2.957, 'East hills'],
];
// Include all vertices touching the swept box at each resident scale. Missing
// values never certify a cell. Margins are simulation heuristics, not surveyed limits.
export function envelope(stream, lat, lon, radius) {
  const [x, y] = xy(lat, lon),
    r = radius / ((2 * Math.PI * earth * Math.cos(lat * RAD)) / 65536);
  let best = -Infinity,
    known = false,
    roof = -Infinity;
  for (const z of [16, 14, 12, 15]) {
    const n = z === 15 ? 32 : GRID,
      s = n / 2 ** (16 - z),
      a = Math.floor((x - r) * s),
      b = Math.floor((y - r) * s),
      c = Math.floor((x + r) * s),
      d = Math.floor((y + r) * s);
    let complete = true,
      high = -Infinity;
    // The predictive scan tests 26 or more footprints in one frame.
    // Resolve each contributing page once, then walk contiguous rows.
    for (let py = Math.floor(b / n); py <= Math.floor(d / n); py++) {
      const top = Math.max(b, py * n), bottom = Math.min(d, (py + 1) * n - 1);
      for (let px = Math.floor(a / n); px <= Math.floor(c / n); px++) {
        const p = stream.pages.get(id(z, px, py));
        const start = Math.max(a, px * n), end = Math.min(c, (px + 1) * n - 1);
        if (z === 15) {
          const local = p?.map?.box;
          const parent = stream.opts?.overlays ? stream.pages.get(overlayKey(px >> 1, py >> 1))?.map?.box : null;
          if (!local && !parent) continue;
          for (let j = top; j <= bottom; j++) {
            for (let i = start; i <= end; i++) {
              if (local) roof = Math.max(roof, local[(j & 31) * 32 + (i & 31)]);
              if (parent) roof = Math.max(roof, parent[((j >> 1) & 31) * 32 + ((i >> 1) & 31)]);
            }
          }
        } else if (!p?.dem) complete = false;
        else {
          const {valid, h} = p.dem;
          for (let j = top; j <= bottom; j++) {
            const row = (j - py * n) * SIDE - px * n;
            for (let q = row + start; q <= row + end; q++) {
              if (!valid[q] || !valid[q + 1] || !valid[q + SIDE] || !valid[q + SIDE + 1]) {
                complete = false;
                continue;
              }
              high = Math.max(high, h[q], h[q + 1], h[q + SIDE], h[q + SIDE + 1]);
            }
          }
        }
      }
    }
    if (z !== 15) {
      best = Math.max(best, high);
      if (complete) known = true;
    }
  }
  return known ? Math.max(Math.ceil(best) + 96, roof + 42) : Infinity;
}
export class Journey extends Leg {
  constructor(options, stream, helicopter) {
    super();
    this.stream = stream;
    this.options = options;
    this.jet = !!options.jet;
    if (this.jet) {
      this.aim = clamp(options.jetSpeed || limits.initial, limits.min, limits.max);
      this.sim.jet = true;
      this.sim.burn = 0;
      this.path = 0;
    }
    const {lat, lon, heading, route = [], agl} = options;
    this.lat = lat;
    this.lon = lon;
    this.lat0 = lat;
    this.lon0 = lon;
    this.frame = basis(direction(lat, lon));
    this.route = route;
    this.index = 0;
    this.target = heading * RAD;
    this.heading = this.course = this.target;
    this.pitch = this.jet ? 0.02 : 0.045;
    this.auto = !options.manual;
    this.clearance = agl;
    this.distance = this.shifts = this.holds = this.forced = 0;
    this.sim.reset(new Vector3(0, 6000, 0), new Vector3(), this.aim);
    this.sim.vel.set(Math.sin(this.heading) * this.aim, 0, -Math.cos(this.heading) * this.aim);
    this.sim.q.setFromEuler(new Euler(this.pitch, -this.heading, 0, 'YXZ'));
    this.sim.rpm = 0.28;
    this.sim.elevator = 0.145;
    if (helicopter && !this.jet) startHover(this, helicopter);
    this.block = 'Loading terrain';
    this.time = 0;
    this.minMargin = Infinity;
    this.orbit = 0;
    this.look = 0;
    this.lift = 0;
    this.offset = new Vector3();
    this.rotation = new Quaternion();
    this.eye = new Vector3();
    this.stream.update(this);
  }
  locate() {
    const {pos: p, vel: v, q} = this.sim,
      up = this.frame.normal(p.x, p.z);
    [this.lat, this.lon] = geo(up);
    if (Math.hypot(p.x, p.z) < REBASE) return;
    const next = basis(up);
    const delta = Math.atan2(this.frame.east.dot(next.south), this.frame.east.dot(next.east));
    const turn = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), -delta);
    q.premultiply(turn);
    this.flybyRig?.previous.applyQuaternion(turn);
    this.flybyRig?.vertical.applyQuaternion(turn);
    v.applyQuaternion(turn);
    this.heading += delta;
    this.hover?.align(this.sim);
    p.x = p.z = 0;
    this.frame = next;
    this.shifts++;
  }
  get aboveTerrain() {
    return this.cruise && this.sim.pos.y > 10000;
  }
  guide() {
    const {pos: p, vel: v} = this.sim;
    if (this.route[this.index]) {
      const [a, b, name] = this.route[this.index];
      const distance = direction(a, b).angleTo(direction(this.lat, this.lon)) * earth;
      this.destination = name;
      this.remaining = distance;
      this.course = course(this.lat, this.lon, a, b);
      const radius = this.jet ? clamp(this.sim.speed * 4, 400, 1650) : Math.max(240, this.aim * 6);
      if (distance < radius) {
        this.target = this.course;
        this.index++;
        if (
          this.auto &&
          this.options.crossing &&
          this.route === this.options.route &&
          this.index === this.route.length
        ) {
          this.circle = true;
        }
      }
    } else {
      this.course = this.target;
      this.remaining = 0;
      this.destination = 'Heading hold';
    }
    if (this.circle) this.course = this.heading + (this.jet ? 0.39 : 0.21);
    if (this.aboveTerrain) {
      this.floor = 9500;
      this.alt = limits.cruise;
      this.block = '';
      return true;
    }
    if (this.high) {
      this.floor = 5850;
      this.alt = 6100;
      this.block = 'High fallback';
      return true;
    }
    const speed = Math.hypot(v.x, v.z) || 1;
    const check = (d, r) =>
      envelope(this.stream, ...geo(this.frame.normal(p.x + (v.x * d) / speed, p.z + (v.z * d) / speed)), r);
    const floor = check(0, 32),
      ahead = check(this.jet ? Math.max(45, speed * 0.16) : 36, this.jet ? 48 : 32);
    if (!Number.isFinite(floor + ahead)) {
      this.block = 'DEM gap · Hold';
      return false;
    }
    this.block = '';
    this.floor = Math.max(floor, ahead);
    let target = this.floor;
    if (this.nextScan == null || this.time >= this.nextScan) {
      this.nextScan = this.time + 0.24;
      this.ridge = 0;
      for (let d = 90; d <= (this.jet ? Math.max(2400, speed * 10) : 2400); d += 90) {
        const m = check(d, 62);
        if (Number.isFinite(m))
          this.ridge = Math.max(this.ridge, m + (this.jet ? 140 : 35) - (d * (this.jet ? 22 : 4.4)) / speed);
      }
    }
    target = Math.max(target, this.ridge);
    this.alt = this.cruise ? limits.cruise : Math.max(target, this.ground + this.clearance);
    return true;
  }
  begin(current) {
    if (this.started) return true;
    const s = this.stream,
      rootReady = !s.point || s.point(this.lat, this.lon, 12)[0]?.dem;
    if (!this.high && (!current || !rootReady)) return false;
    this.started = true;
    this.ground = current?.h ?? NaN;
    this.sim.pos.y = this.high ? 6100 : Math.max(this.ground + this.clearance, this.ground + 150);
    this.launchAt = performance.now();
    return true;
  }
  advance(dt, stick) {
    if (this.contact?.pending) return;
    const s = this.stream,
      p = this.sim.pos;
    if (this.orbitTarget || this.orbit > 0) {
      this.orbit = clamp(this.orbit + (this.orbitTarget ? 1 : -1) * dt * 0.18, 0, 1);
      // Arriving by fast travel: stay above until the ground below is known.
      if (this.apex && !this.begin(s.sample(this.lat, this.lon))) this.orbit = Math.max(this.orbit, WAITING);
      return;
    }
    const current = s.sample(this.lat, this.lon);
    this.ground = current?.h ?? NaN;
    this.level = current?.z || 0;
    this.live = current?.p.origins.dem;
    if (!this.begin(current)) {
      this.holds += dt;
      return;
    }
    if (Math.abs(stick.x) + Math.abs(stick.y) + Math.abs(stick.yaw || 0) > 0.03 || (this.hover && stick.throttle)) {
      this.auto = false;
      this.circle = false;
    }
    if (!this.hover && !direct(this)) {
      this.aim = this.jet
        ? clamp(
            this.aim + stick.throttle * dt * limits.throttle,
            this.contactEnabled ? limits.approach : limits.min,
            limits.max,
          )
        : clamp(this.aim + stick.throttle * dt * 9, 45, 68);
    }
    if (
      !this.high &&
      !this.aboveTerrain &&
      (!current || (s.point && !s.point(this.lat, this.lon, 12)[0]?.dem))
    ) {
      this.block = 'DEM gap · Hold';
      this.holds += dt;
      return;
    }
    if (!this.guide()) {
      this.holds += dt;
      this.lag = 0;
      return;
    }
    if (this.time === 0 && !this.contactEnabled) p.y = Math.max(p.y, this.alt);
    const x = p.x,
      z = p.z;
    if (!this.integrate(dt, stick, this.floor, this.hover ? stepHover : this.jet ? stepJet : stepProp)) {
      this.holds += dt;
      return;
    }
    this.distance += Math.hypot(p.x - x, p.z - z);
    this.locate();
    if (this.contact?.pending) return;
    if (!this.contactEnabled && p.y < this.floor) {
      this.forced++;
      this.block = 'Terrain assist';
      p.y = this.floor;
      this.sim.vel.y = Math.max(0, this.sim.vel.y);
      if (this.jet) this.path = Math.max(0, this.path);
    }
    this.minMargin = Math.min(this.minMargin, p.y - this.floor + 42);
    if (p.y > Math.max(this.jet ? limits.ceiling : 6500, this.floor)) {
      p.y = Math.max(this.jet ? limits.ceiling : 6500, this.floor);
      this.sim.vel.y = Math.min(0, this.sim.vel.y);
      if (this.jet) this.path = Math.min(0, this.path);
    }
    s.update(this);
  }
  toggleCruise() {
    if (!this.jet || this.orbit || this.orbitTarget) return;
    this.high = false;
    this.cruise = !this.cruise;
    this.auto = true;
    if (this.cruise) {
      this.sim.pos.y = limits.cruise;
      this.sim.vel.y = this.path = this.climb = 0;
      this.started = true;
    }
    this.stream.update(this);
  }
  rejoin() {
    this.auto = true;
    this.circle = false;
    if (!this.route[this.index]) this.target = this.heading;
  }
  direct(a, b, name) {
    this.route = [[a, b, name]];
    this.index = 0;
    this.rejoin();
  }
}
