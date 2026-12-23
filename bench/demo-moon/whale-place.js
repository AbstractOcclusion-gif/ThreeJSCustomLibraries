import {direction, eastAt, northAt} from '../demo-earth/navigation.js';
import {MOON} from './body.js';

// Mare Serenitatis, a flat sea of the only kind there is here.
const SPOT = {lat: 24.6, lon: 19.2},
  SIDE_KM = 0.016, // the UFO stops this far west
  BACK_KM = 0.029; // and south of it, so the whale lands in plain view
export const WHALE_UP = direction(SPOT.lat, SPOT.lon);
const beside = WHALE_UP.clone()
  .addScaledVector(northAt(WHALE_UP), -BACK_KM / MOON.radius)
  .addScaledVector(eastAt(WHALE_UP), -SIDE_KM / MOON.radius)
  .normalize();
export const WHALE_PLACE = {name: 'The whale', up: beside, km: 0.3, tilt: 1.44, heading: 0, note: 'Mare Serenitatis. Somebody kept a promise', whale: true, stop: 14};
