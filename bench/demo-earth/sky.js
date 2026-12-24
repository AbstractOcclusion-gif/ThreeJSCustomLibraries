import {Vector3} from 'three';
import {RADIUS} from './navigation.js';
// Low-precision orbital elements and principal lunar perturbations, angles in degrees.
// https://www.stjarnhimlen.se/comp/ppcomp.html  (epoch 2000 Jan 0 UT)
const rad = Math.PI / 180;
const sin = (x) => Math.sin(x * rad),
  cos = (x) => Math.cos(x * rad);
const atan = (y, x) => Math.atan2(y, x) / rad;
function orbit(M, e) {
  let E = M * rad;
  for (let i = 0; i < 4; i++) E -= (E - e * Math.sin(E) - M * rad) / (1 - e * Math.cos(E));
  return atan(Math.sqrt(1 - e * e) * Math.sin(E), Math.cos(E) - e);
}
export function skyAt(ms, up, km) {
  const d = (ms - Date.UTC(1999, 11, 31)) / 86400000;
  const gmst = (280.46061837 + 360.98564736629 * (d - 1.5)) % 360;
  const tilt = 23.4393 - 3.563e-7 * d;
  function earthFixed(l, b) {
    const x = cos(l) * cos(b),
      y = sin(l) * cos(b),
      z = sin(b);
    const q = y * cos(tilt) - z * sin(tilt);
    return new Vector3(x * cos(gmst) + q * sin(gmst), q * cos(gmst) - x * sin(gmst), y * sin(tilt) + z * cos(tilt));
  }
  const m = 356.047 + 0.9856002585 * d,
    w = 282.9404 + 4.70935e-5 * d;
  const solarLongitude = orbit(m, 0.016709 - 1.151e-9 * d) + w;
  const sun = earthFixed(solarLongitude, 0);
  const node = 125.1228 - 0.0529538083 * d,
    peri = 318.0634 + 0.1643573223 * d;
  const a = 115.3654 + 13.0649929509 * d,
    i = 5.1454,
    u = orbit(a, 0.0549) + peri;
  const f = a + peri,
    D = f + node - m - w;
  const lon =
    node +
    atan(sin(u) * cos(i), cos(u)) -
    1.274 * sin(a - 2 * D) +
    0.658 * sin(2 * D) -
    0.186 * sin(m) -
    0.059 * sin(2 * a - 2 * D) -
    0.057 * sin(a - 2 * D + m) +
    0.053 * sin(a + 2 * D);
  const lat =
    Math.asin(sin(u) * sin(i)) / rad - 0.173 * sin(f - 2 * D) - 0.055 * sin(a - f - 2 * D) - 0.046 * sin(a + f - 2 * D);
  const distance = RADIUS * (60.27 - 3.3 * cos(a) - 0.58 * cos(a - 2 * D) - 0.46 * cos(2 * D));
  const moon = earthFixed(lon, lat);
  // Longitude preserves waxing versus waning. Use the geocentric phase for
  // the calendar, then correct the visible disc for observer parallax.
  const phase = ((lon - solarLongitude) % 360 + 360) % 360 / 360;
  const illuminated = (1 - sun.dot(moon)) * .5;
  moon.multiplyScalar(distance)
    .addScaledVector(up, -(RADIUS + km));
  const moonSize = 1737.4 / moon.length();
  return {sun, moon: moon.normalize(), moonSize, phase, illuminated, eclipticNorth: earthFixed(0, 90), sidereal: gmst * rad};
}
