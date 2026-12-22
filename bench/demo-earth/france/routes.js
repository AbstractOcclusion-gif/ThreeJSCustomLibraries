import {course, beyond} from './flight.js';
import {RAD} from './grid.js';

export const crossing = [
  beyond[5],
  [42.6986, 2.8954, 'Perpignan'],
  [42.5266, 3.0834, 'Collioure'],
  [42.4414, 3.1636, 'Cerbère'],
  [42.4265, 3.158, 'Portbou'],
  [42.4039, 3.1515, 'Colera'],
  [42.266, 2.961, 'Figueres'],
  [41.981, 2.824, 'Girona'],
  [41.706, 2.839, 'Lloret de Mar'],
  [41.539, 2.445, 'Mataró'],
  [41.386, 2.17, 'Barcelona'],
];
export const explorers = [
  [35.0116, 135.7681, 'Kyoto'],
  [-33.934, 18.384, 'Cape Town'],
  [37.812, -122.478, 'San Francisco'],
  [-22.95, -43.21, 'Rio de Janeiro'],
  [-36.85, 174.764, 'Auckland'],
];
export function itinerary(start = 0) {
  const [lat, lon] = crossing[start];
  return {
    lat,
    lon,
    heading: course(lat, lon, ...crossing[start + 1]) / RAD,
    route: crossing.slice(start + 1),
    crossing: true,
    manual: false,
  };
}
