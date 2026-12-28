import {Matrix3, Vector3, MathUtils} from 'three';

// Universe's equatorial J2000 frame to Flyby's east, up, south. The site
// stays fixed across this small survey. UTC is used as an approximation to UT1.
const rad = Math.PI / 180,
  sin = (a) => Math.sin(a * rad),
  cos = (a) => Math.cos(a * rad);
const latitude = 42.526,
  longitude = 3.085;
const north = sin(latitude),
  eastPlane = cos(latitude);
export function observerAt(ms, out = new Matrix3()) {
  const elapsed = (ms - Date.UTC(2000, 0, 1, 12)) / 86400000;
  const lmst = (280.46061837 + 360.98564736629 * elapsed + longitude) % 360;
  const c = cos(lmst),
    s = sin(lmst);
  return out.set(-s, c, 0, eastPlane * c, eastPlane * s, north, north * c, north * s, -eastPlane);
}

// The same low-precision solar and lunar elements as Universe Earth skyAt.
// Angles in degrees, epoch 2000 Jan 0. Visual approximation for the flight.
function anomaly(m, e) {
  let a = m * rad;
  for (let j = 0; j < 4; j++) a -= (a - e * Math.sin(a) - m * rad) / (1 - e * Math.cos(a));
  return Math.atan2(Math.sqrt(1 - e * e) * Math.sin(a), Math.cos(a) - e) / rad;
}
export function localSky(ms, axes = observerAt(ms)) {
  const d = (ms - Date.UTC(1999, 11, 31)) / 86400000;
  const tilt = 23.4393 - 3.563e-7 * d;
  function local(lambda, beta) {
    const q = sin(lambda) * cos(beta),
      z = sin(beta);
    return new Vector3(
      cos(lambda) * cos(beta),
      q * cos(tilt) - z * sin(tilt),
      q * sin(tilt) + z * cos(tilt),
    ).applyMatrix3(axes);
  }
  const m = 356.047 + 0.9856002585 * d,
    peri = 282.9404 + 4.70935e-5 * d;
  const lambda = anomaly(m, 0.016709 - 1.151e-9 * d) + peri;
  const node = 125.1228 - 0.0529538083 * d,
    w = 318.0634 + 0.1643573223 * d,
    a = 115.3654 + 13.0649929509 * d;
  const u = anomaly(a, 0.0549) + w,
    i = 5.1454,
    f = a + w,
    elongation = f + node - m - peri;
  const lon =
    node +
    Math.atan2(sin(u) * cos(i), cos(u)) / rad -
    1.274 * sin(a - 2 * elongation) +
    0.658 * sin(2 * elongation) -
    0.186 * sin(m) -
    0.059 * sin(2 * a - 2 * elongation) -
    0.057 * sin(a - 2 * elongation + m) +
    0.053 * sin(a + 2 * elongation);
  const lat =
    Math.asin(sin(u) * sin(i)) / rad -
    0.173 * sin(f - 2 * elongation) -
    0.055 * sin(a - f - 2 * elongation) -
    0.046 * sin(a + f - 2 * elongation);
  const distance =
    6371 * (60.27 - 3.3 * cos(a) - 0.58 * cos(a - 2 * elongation) - 0.46 * cos(2 * elongation));
  const moon = local(lon, lat).multiplyScalar(distance);
  moon.y -= 6371;
  const radius = 1737.4 / moon.length();
  return {
    sun: local(lambda, 0),
    moon: moon.normalize(),
    phase: MathUtils.euclideanModulo((lon - lambda) / 360, 1),
    radius,
  };
}
export function illuminateDay(day, sky) {
  const {sun, moon, phase} = sky;
  Object.assign(day.sunDir, sun);
  Object.assign(day.moonDir, moon);
  day.settings.moonPhase = phase;
  day.daylight = MathUtils.smoothstep(sun.y, -0.16, 0.26);
  day.night = 1 - day.daylight;
  day.warm = 1 - MathUtils.smoothstep(sun.y, 0.03, 0.35);
  day.sunTint.g = 1 - 0.65 * day.warm;
  day.sunTint.b = 1 - 0.94 * day.warm;
  day.moonLit = day.settings.moonLight && day.isNight && moon.y > 0;
  Object.assign(day.lightDir, day.moonLit ? moon : sun);
}

export function sunHour(date, evening) {
  // Centre of the disc crossing a level horizon, before local hill occlusion.
  let lo = evening ? 12 : 0,
    hi = lo + 12;
  for (let k = 0; k < 14; k++) {
    const h = (lo + hi) / 2;
    if (localSky(date + h * 3600000).sun.y > 0 === evening) lo = h;
    else hi = h;
  }
  return (lo + hi) / 2;
}
