import {Vector3 as V, MathUtils as M} from 'three';
import {shelfDistance} from './shower.js';
const {clamp, smoothstep: S, lerp: L, damp} = M;
const wrap = (n, len) => n - len * Math.floor(n / len);
function sample(buf, n, zCount, u, v, w, out, repeatZ = true) {
  const x = wrap(u * n - 0.5, n),
    y = wrap(v * n - 0.5, n),
    z = repeatZ ? wrap(w * zCount - 0.5, zCount) : clamp(w * zCount - 0.5, 0, zCount - 1);
  const i = x | 0,
    j = y | 0,
    k = z | 0,
    fx = x - i,
    fy = y - j,
    fz = z - k;
  const dx = (i + 1 === n ? 1 - n : 1) * 4,
    dy = (j + 1 === n ? 1 - n : 1) * 4 * n,
    dz = (k + 1 === zCount ? (repeatZ ? 1 - zCount : 0) : 1) * n * n * 4;
  const base = 4 * ((k * n + j) * n + i);
  for (let c = 0; c < 4; c++) {
    const a = base + c,
      b = a + dy,
      d = a + dz,
      e = b + dz;
    const lower = L(L(buf[a], buf[a + dx], fx), L(buf[b], buf[b + dx], fx), fy);
    out[c] = L(lower, L(L(buf[d], buf[d + dx], fx), L(buf[e], buf[e + dx], fx), fy), fz) / 255;
  }
  return out;
}
const arr = () => new Float32Array(4);
const n = arr(),
  f = arr(),
  w = arr(),
  c = arr(),
  m = arr();
const signed = (v) => 2 * v - 1;
// Estimate vertical wind from the slope along the local mean wind.
// Limit the influence of cliffs, smooth over 180 m, and fade with clearance.
export function ridgeLift(p, wind, ground) {
  if (!ground || p.y > 1850) return 0;
  const speed = Math.hypot(wind.x, wind.z);
  if (speed < 0.1) return 0;
  const reach = 90;
  const dx = (reach * wind.x) / speed,
    dz = (reach * wind.z) / speed;
  const up = Math.max(0, ground(p.x + dx, p.z + dz));
  const down = Math.max(0, ground(p.x - dx, p.z - dz));
  const clearance = p.y - (up + down) * 0.5;
  return clamp(((up - down) * speed * 0.64) / (2 * reach), -3.5, 4.5) * (1 - S(clearance, 70, 600));
}

export class Atmosphere {
  constructor(tower, eddy, map, width, wind, scale = 30000, project) {
    this.cut = 0;
    this.amount = 0.4;
    this.tower = tower;
    this.eddy = eddy;
    this.map = map;
    this.width = width;
    this.wind = wind;
    this.scale = scale;
    this.project = project;
    this.projected = {x: 0, y: 0};
    this.vel = new V();
    this.mean = new V();
    this.tip = new V();
    this.scratch = new V();
    this.reset();
  }
  reset() {
    this.mass = 0;
    this.edge = 0;
    this.shock = 0;
    this.shear = 0;
    this.rough = 0;
    this.last = -1;
    this.clock = 0;
    this.force = 0;
    this.entry = 0;
  }
  // The PNG was decoded top-down. WebGL's texture upload flips Y.
  region(x, z) {
    return sample(
      this.map,
      this.width,
      1,
      (x - this.wind.x * 0.6) / this.scale,
      1 - (z - this.wind.y * 0.6) / this.scale,
      0.5,
      m,
    );
  }
  // The cloud shader remaps each lookup after wind, curl and solar offsets.
  // Leave the regional humidity and small-scale noise in world coordinates.
  field(data, width, depth, x, z, h) {
    if (this.project) {
      this.project(this.projected, x, z);
      x = this.projected.x;
      z = this.projected.y;
    }
    sample(data, width, depth, x / 8960 + 0.5, z / 8960 + 0.5, h, c, false);
  }
  // Mirror the close-range march including the three scales of advected curl.
  density(X, Y, Z, time, detail = 1, coarse = false) {
    const h = (Y - 520) / 2304;
    if ((this.amount <= 0 && !this.shower?.w) || h <= 0 || h >= 1) return 0;
    const x = X - this.wind.x,
      y = Y,
      z = Z - this.wind.y;
    this.field(this.tower, 224, 72, x, z, h);
    let d = c[0] * 1030 - 720 - this.cut;
    const shelf = this.shower?.w ? shelfDistance(this.shower, X, Z, Y, c[0]) : -1000;
    d = Math.max(d, shelf);
    if (d < -112) return 0;
    const region = this.region(X, Z);
    if (!coarse) {
      const ax = time * 2.7,
        ay = -time * 5.8,
        az = -time * 0.67;
      sample(this.eddy, 48, 48, (x + ax) / 920, (y + ay) / 920, (z + az) / 920, n);
      let wx = signed(n[0]) * 56,
        wy = signed(n[1]) * 56,
        wz = signed(n[2]) * 56;
      sample(
        this.eddy,
        48,
        48,
        (z + wz * 0.55 - az * 0.49) / 365,
        (x + wx * 0.55 - ax * 0.49) / 365,
        (y + wy * 0.55 - ay * 0.49) / 365,
        f,
      );
      wx += signed(f[1]) * 15;
      wy += signed(f[2]) * 15;
      wz += signed(f[0]) * 15;
      sample(
        this.eddy,
        48,
        48,
        (y + wy * 0.25 + ay * 0.32) / 119,
        (z + wz * 0.25 + az * 0.32) / 119,
        (x + wx * 0.25 + ax * 0.32) / 119,
        w,
      );
      const freq = detail * S(d, -121, -52);
      wx += signed(w[2]) * 7;
      wy += signed(w[0]) * 7;
      wz += signed(w[1]) * 7;
      this.field(this.tower, 224, 72, x + wx * freq, z + wz * freq, h + (wy * freq) / 2304);
      d = c[0] * 1030 - 720 - this.cut + (signed(n[3]) * 32 + signed(f[3]) * 17 + signed(w[3]) * 10) * freq;
    }
    d += (region[0] - 0.5) * 106 + (region[1] - 0.4) * 100 * S(h, 0.52, 0.9);
    return S(Math.max(d, shelf), -38, 109) * S(h, 0, 0.062) * (1 - S(h, 0.95, 1));
  }
  sunAt(pos, data, direction, weights) {
    if (pos.y > 2824 || !this.amount) return 1;
    let x = pos.x - this.wind.x,
      z = pos.z - this.wind.y;
    if (pos.y < 520) {
      const dy = (520 - pos.y) / Math.max(0.08, direction.y);
      x += direction.x * dy;
      z += direction.z * dy;
    }
    this.field(data, 112, 36, x, z, (pos.y - 520) / 2304);
    const rank = weights.x * c[0] + weights.y * c[1] + weights.z * c[2];
    return 1 - 0.97 * S(rank * 1030 - 720 - this.cut, -28, 59);
  }
  update(plane, dt, env) {
    const {pos: p, q} = plane;
    const {time, detail, storm, rain, enabled} = env;
    const region = this.region(p.x, p.z);
    const local = clamp(0.42 + region[0] * 1.18, 0.7, 1.42);
    const mass = (this.mass = this.density(p.x, p.y, p.z, time, detail));
    this.tip.set(6.7, 0, 0).applyQuaternion(q);
    const left = this.density(p.x - this.tip.x, p.y - this.tip.y, p.z - this.tip.z, time, detail);
    const right = this.density(p.x + this.tip.x, p.y + this.tip.y, p.z + this.tip.z, time, detail);
    this.edge = 4 * mass * (1 - mass);
    if (this.last >= 0) {
      this.shock = Math.min(1, this.shock * Math.exp(-dt * 2.2) + Math.max(0, mass - this.last) * 1.8);
      if (this.last < 0.32 && mass >= 0.32) this.entry++;
    }
    this.last = mass;
    const x = p.x - this.wind.x,
      z = p.z - this.wind.y;
    const b = (this.rough = enabled
      ? local *
        (0.044 * (env.gust ?? 0) +
          0.025 +
          storm * 0.6 +
          rain * 0.26 +
          mass * 0.47 +
          this.edge * 0.85 +
          this.shock * 0.77)
      : 0);
    // Spatial gusts convect with the cloud. The difference in upwash across the
    // span produces a rolling moment, even if the centre is still in clear air.
    const path = 0.047 * x - 0.071 * z + 0.033 * p.y + time * 0.84;
    const cross = Math.sin(0.4 * path + 1.7) + 0.4 * Math.sin(1.43 * path);
    const heave = Math.cos(path) + 0.38 * Math.sin(2.36 * path) + 0.27 * Math.cos(4.14 * path);
    const updraft = enabled ? (mass * 2.3 + this.shock * 4.3) * local : 0;
    this.force = b * 2.6 * heave + updraft + (enabled ? ridgeLift(p, this.mean, env.ground) : 0);
    this.vel.copy(this.mean);
    this.vel.x += b * 2 * cross;
    this.vel.y += this.force;
    this.vel.z += b * 1.35 * Math.sin(0.53 * path);
    this.shear = enabled
      ? clamp((right - left) * 6 + b * (0.66 * Math.sin(0.63 * path) + 0.38 * Math.cos(1.5 * path)), -2, 2)
      : 0;
  }
}
