// The Sun as numbers. Lengths in kilometres, or in radii where it says so. North is z, as for Earth and the Moon.
import {direction} from '../demo-earth/navigation.js';

export const SUN = Object.freeze({name: 'Sun', radius: 696000, lowest: 6000, highest: 9000000});
export const EARTH_KM = 12742; // across, to compare
// What the plasma over it is moved with: radii and minutes, as a second here is a minute there.
export const KM_S = 60 / SUN.radius;                 // 1 km/s
export const GRAVITY = .274 * 3600 / SUN.radius;     // 274 m/s2
const rad = Math.PI / 180;
const place = (name, lat, lon, km, tilt, heading, note) => ({name, up: direction(lat, lon), km, tilt: tilt * rad, heading: heading * rad, note});
// km is the height above the surface.
export const PLACES = [
  place('Whole Sun', 4, 8, 1150000, 0, 0, '109 Earths across'),
  place('The great spots', 16, 20, 150000, 0, 0, 'A magnetic pair, each spot wider than Earth'),
  place('Under the arches', 13, -6, 62000, 80, 88, 'Plasma on magnetic lines, up to five Earths high'),
  place('Over the threads', 13, 14, 26000, 58, 28, 'Low over the ring of the great spot'),
  place('Boiling cells', 2, -9, 11000, 0, 0, 'Each one 1,000 km wide, gone in 12 minutes'),
  place('Across the southern belt', -28, -26, 90000, 66, 20, 'Smaller regions, towards the edge'),
  place('North pole', 84, 0, 420000, 40, 0, 'No spots here, only the net'),
];
