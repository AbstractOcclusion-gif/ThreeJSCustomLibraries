import {Weather} from '../../../src/weather/index.js';

// Save only transition inputs and the seed. Local wind heading and scales
// are derived again at the actual location on the next shore frame.
const names = ['current', 'target', 'weights', 'start', 'duration', 'elapsed', 'time', 'randomState'];
export function transitionOf(weather) {
  const snapshot = weather.save();
  return Object.fromEntries(names.map((k) => [k, snapshot[k]]));
}
export function checkTransition(data, states) {
  if (
    !data ||
    Object.keys(data).length !== names.length ||
    !names.every((k) => Object.hasOwn(data, k)) ||
    data.duration > 3600 ||
    data.time > 366 * 86400 ||
    data.randomState !== 17
  )
    throw Error('Invalid preset transition');
  // Validate both snapshots on detached controllers before changing either.
  const check = new Weather({states});
  check.restore({...check.save(), ...data});
}
export function installTransition(weather, data) {
  weather.restore({...weather.save(), ...data});
}
