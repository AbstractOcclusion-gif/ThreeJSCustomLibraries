import {Vector3} from 'three';
import {RADIUS} from '../navigation.js';
import {SIDE_KM} from './transmission.js';

// Keep an Earth-fixed origin for the 72 km shadow field between updates.
// Limit the error relative to a texel even at the highest resolution.
// All rates below are simulation rates. A paused camera can still move.
const MAX_AGE = .15, MAX_WIND_SECONDS = .51, MAX_TEXEL_SHIFT = .12;
const HEIGHT_KM = .012, COVER = .004, SUN_RADIANS = .0002;
export function lightCache(shift) {
  const centre = new Vector3(), east = new Vector3(), north = new Vector3();
  const movement = new Vector3(), light = new Vector3();
  let key, time, height, lift, cover, amount, phase, age = 0;
  return {
    invalidate() {
      key = undefined;
      shift.set(0, 0);
    },
    refresh(u, size, replay, dt) {
      const up = u.vertical.value, sun = u.sun.value, clock = u.clockSeconds.value;
      const stamp = u.weatherTime.value, hybrid = u.fly17?.value;
      // A tracked map evaluates the blend at referenceKm, independent of
      // eye height. The ordinary Flyby map still uses camera slant range.
      const tracked = !!u.followColumn?.value;
      const currentHeight = tracked ? 0 : u.heightKm?.value ?? 0;
      const currentLift = u.cloudLift?.value ?? 0;
      const currentCover = u.homeCover?.value ?? -1;
      const currentAmount = hybrid ? u.amount.value : u.nearCover?.value.x ?? 0;
      const next = [
        size, replay, u.unified22.value, hybrid, u.grouped.value, u.meteo?.value,
        tracked, u.atlanticTime?.value.z > 0, u.livingCells?.value, u.traceSky?.value, u.weatherCube?.value?.version,
        ...(u.formation?.value ?? []), ...(u.formationFrame?.value ?? []), stamp.x, stamp.y, currentCover >= 0,
      ].join('/');
      // Frozen route detail has no wall-time expiry. Keep all other
      // checks, including movement, replay generation, wind and Sun.
      age += tracked && clock === time && phase === stamp.w ? 0 : Math.max(0, dt);
      movement.subVectors(up, centre).multiplyScalar(RADIUS);
      const maxMove = SIDE_KM * MAX_TEXEL_SHIFT / size;
      // The tangent chart turns quickly at the poles. Also bound changes
      // in projected ray slope when the sun is low.
      const sunLimit = SUN_RADIANS * Math.min(1, 4 * up.dot(sun));
      if (key === next && age < MAX_AGE && clock >= time && clock - time < MAX_WIND_SECONDS &&
          Math.abs(stamp.w - phase) < 2 && Math.abs(currentHeight - height) < HEIGHT_KM &&
          Math.abs(currentLift - lift) < HEIGHT_KM && Math.abs(currentCover - cover) < COVER &&
          Math.abs(currentAmount - amount) < COVER && light.distanceToSquared(sun) < sunLimit ** 2 &&
          movement.lengthSq() < maxMove ** 2 * Math.min(1, 16 * (1 - up.z ** 2))) {
        shift.set(movement.dot(east) / SIDE_KM, movement.dot(north) / SIDE_KM);
        return false;
      }
      centre.copy(up);
      east.set(-up.y, up.x + 1e-7, 0).normalize();
      north.crossVectors(up, east);
      light.copy(sun);
      time = clock;
      phase = stamp.w;
      height = currentHeight;
      lift = currentLift;
      cover = currentCover;
      amount = currentAmount;
      age = 0;
      key = next;
      shift.set(0, 0);
      return true;
    },
  };
}
