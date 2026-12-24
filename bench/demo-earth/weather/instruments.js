import {Vector3} from 'three';
import {RADIUS, REGION_CENTER} from '../navigation.js';
import {coriolis, faceUV, inertial} from './june.js';
const labels = ['10 m', '850 hPa', '500 hPa', '250 hPa', 'Sea', 'Coriolis'];
const speeds = [12, 19, 28, 44, 0.45, 12];
const compass = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
const $ = (id) => document.getElementById(id);
function describe(v) {
  if (!v) return '—';
  const speed = Math.hypot(...v);
  if (speed < 0.005) return 'Calm';
  return speed.toFixed(2) + ' m/s ' + compass[(Math.round((Math.atan2(...v) * 4) / Math.PI) + 8) % 8];
}
const tens = (m) => Math.round(m / 10) * 10;
export function why(c) {
  return (
    c.name +
    '\n' +
    (c.sea ? 'Sea' : 'Land') +
    ' · wind ' +
    c.wind.toFixed(0) +
    ' m/s · shear ' +
    c.shear.toFixed(0) +
    ' m/s · precipitation ' +
    c.rain.toFixed(1) +
    ' mm/h\n' +
    `${c.temperature.toFixed(0)} °C · dew point ${(c.temperature - c.spread).toFixed(0)} °C` +
    (c.snowWater != null && !c.sea ? ` · snow ${c.snowWater.toFixed(1)} mm water equivalent` : '') +
    (c.sea ? ` · water ${c.water.toFixed(0)} °C` : '') +
    `\nCloud base ${tens(c.above)} m above ground` +
    (c.low > 0.05 && c.depth > 100 ? ` · ${tens(c.depth)} m deep` : '')
  );
}
function probe(s, atlas, elapsed) {
  const p = s.up,
    l = s.flow,
    k = l < 0 || l === 5 ? 0 : l;
  const near = p.distanceTo(REGION_CENTER) * RADIUS < 12;
  const {wind, local, pressure} = atlas.atBay;
  const v = near && k === 0 ? wind : atlas.vector(p, k);
  const sky = near ? [local.x, local.y, local.z] : atlas.coverage(p);
  const msl = (near ? pressure : atlas.pressure(p)).toFixed(0) + ' hPa';
  const rotation = coriolis(p.z);
  const head = l === 5 ? 'Free parcel +' + (elapsed / 3600).toFixed(1) + ' h' : labels[k] + ' · ' + describe(v);
  const f = 'f ' + (rotation * 1e4).toFixed(2) + ' × 10⁻⁴ /s';
  const read = $('wxRead');
  if (!$('weatherPane').hidden) {
    read.textContent =
      (s.storm ? 'Simulation over archive\n' : '') +
      'Face ' +
      ['+X', '−X', '+Y', '−Y', '+Z', '−Z'][faceUV(p)[0]] +
      ' · ' +
      msl +
      ' · ' +
      f +
      (s.formations?.name === 'weather' ? '\n' + why(atlas.explain(p)) : '') +
      '\nLow / mid / ice   ' +
      sky.map((x) => Math.round(x * 100) + '%').join('  ') +
      '\n' +
      head +
      '\n' +
      (near
        ? 'Gulf · ' + describe(atlas.atBay.current)
        : l === 4
          ? '10 m · ' + describe(atlas.vector(p, 0))
          : 'Sea · ' + describe(atlas.vector(p, 4)));
  }
  const strip = $('wxStrip');
  strip.hidden = l < 0 && !s.zones;
  if (!strip.hidden) strip.textContent = s.km < 10 ? 'Flow visible above 10 km' : head + ' · ' + (l === 5 ? f : msl);
}
export function instruments(atlas, signal) {
  const canvas = document.createElement('canvas');
  canvas.id = 'streams';
  canvas.hidden = true;
  document.body.append(canvas);
  signal.addEventListener('abort', () => canvas.remove(), {once: true});
  const ctx = canvas.getContext('2d', {alpha: true});
  const origin = new Vector3(),
    ray = new Vector3(),
    point = new Vector3(),
    east = new Vector3(),
    vel = new Vector3();
  let next = 0,
    readAt = 0;
  return function draw(s, basis, now, testing) {
    const level = s.flow;
    const seconds = ((now - s.flowStart + 30000) % 30000) * 0.72;
    if (now >= readAt) {
      probe(s, atlas, seconds);
      readAt = now + 200;
    }
    if (level < 0 || s.km < 10 || testing) {
      canvas.hidden = true;
      return;
    }
    if (now < next && !canvas.hidden) return;
    next = now + 50;
    canvas.hidden = false;
    const w = innerWidth,
      h = innerHeight;
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    ctx.clearRect(0, 0, w, h);
    const {forward, right, top, half} = basis;
    const c = s.km * (2 * RADIUS + s.km);
    origin.copy(s.up).multiplyScalar(RADIUS + s.km);
    const space = Math.max(24, Math.sqrt((w * h) / 1000));
    const arrows = new Path2D(),
      original = new Path2D();
    for (let row = 0; row * space < h; row++) {
      const y = (row + 0.5) * space;
      for (let x = space * (row % 2 ? 0.5 : 1); x < w; x += space) {
        const u = ((2 * x - w) * half) / h,
          v = (1 - (2 * y) / h) * half;
        ray.copy(forward).addScaledVector(right, u).addScaledVector(top, v).normalize();
        const b = origin.dot(ray),
          d = b * b - c;
        if (b >= 0 || d <= 0) continue;
        point
          .copy(origin)
          .addScaledVector(ray, c / (-b + Math.sqrt(d)))
          .normalize();
        const initial = atlas.vector(point, level === 5 ? 0 : level);
        if (!initial) continue;
        const strength = Math.min(1, Math.hypot(...initial) / speeds[level]);
        if (strength < 0.012) continue;
        east.set(-point.y, point.x, 0).normalize();
        const span = space * (0.24 + 0.44 * Math.sqrt(strength));
        const offset = space * (((x * 0.033 + y * 0.023 + now * 0.00018 * (0.37 + strength)) % 1) - 0.5) * 0.54;
        for (let i = level === 5 ? 0 : 1; i < 2; i++) {
          const [a, t] = level === 5 && i ? inertial(initial, point.z, seconds) : initial;
          vel.crossVectors(point, east).multiplyScalar(t).addScaledVector(east, a);
          const depth = vel.dot(forward);
          let dx = vel.dot(right) - u * depth,
            dy = v * depth - vel.dot(top);
          const size = Math.hypot(dx, dy);
          if (size < 0.0001) continue;
          dx /= size;
          dy /= size;
          const path = i ? arrows : original,
            r = span * 0.5 + (i ? offset : 0),
            xx = x + r * dx,
            yy = y + r * dy;
          path.moveTo(xx - span * dx, yy - span * dy);
          path.lineTo(xx, yy);
          path.lineTo(xx - 3 * dx + 2 * dy, yy - 3 * dy - 2 * dx);
          path.moveTo(xx, yy);
          path.lineTo(xx - 3 * dx - 2 * dy, yy - 3 * dy + 2 * dx);
        }
      }
    }
    ctx.lineCap = ctx.lineJoin = 'round';
    function stroke(path, color, width) {
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.stroke(path);
    }
    if (level === 5) {
      stroke(original, '#131d3499', 3);
      stroke(original, '#d7e0e7ce', 1.25);
    }
    stroke(arrows, '#04172bbb', 3.3);
    stroke(arrows, level === 4 ? '#ffd580' : level === 5 ? '#ff9572' : '#80fcff', 1.45);
  };
}
