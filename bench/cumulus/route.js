import * as THREE from 'three';
const ROUTE = {
  stride: 1000,
  legSeconds: 8,
  heights: [1460, 1580, 1510, 2120],
  z: [3060, 1000, 0, -2050],
  pitch: [-0.005, 0.06, 0.01, -0.19],
};

// Hermite interpolation keeps forward velocity continuous through the four stops.
export function place(camera, wind, mark) {
  const i = Math.min(2, Math.floor(mark)),
    t = mark - i,
    fade = t * t * (3 - 2 * t);
  const sample = (arr, a) => THREE.MathUtils.lerp(arr[i], arr[i + 1], a);
  const z = ROUTE.z,
    v0 = i === 0 ? z[1] - z[0] : (z[i + 1] - z[i - 1]) * 0.5,
    v1 = i === 2 ? z[3] - z[2] : (z[i + 2] - z[i]) * 0.5;
  const trackZ = sample(z, fade) + v0 * t * (1 - t) * (1 - t) - v1 * t * t * (1 - t);
  camera.position.set(wind.x, sample(ROUTE.heights, fade), wind.y + trackZ);
  camera.lookAt(
    camera.position.x,
    camera.position.y + sample(ROUTE.pitch, fade) * ROUTE.stride,
    camera.position.z - ROUTE.stride,
  );
}
export const legSeconds = ROUTE.legSeconds;
