import {direction} from '../navigation.js';
import {ll} from './grid.js';

// This is the temporary globe under a morph, never the source of a flight
// elevation. Keep exact boundary samples and interpolate only the interior
// of close tiles where the globe is much coarser than the incoming DEM.
export function backdrop(p, n, ground) {
  const size = n + 1, data = new Float32Array(size * size);
  const stride = p.z >= 14 ? 4 : 1;
  for (let j = 0; j <= n; j++) {
    for (let i = 0; i <= n; i++) {
      if (i && j && i < n && j < n && (i % stride || j % stride)) continue;
      data[j * size + i] = ground(direction(...ll(p.x + i / n, p.y + j / n, p.z)));
    }
  }
  if (stride === 1) return data;
  for (let j = 1; j < n; j++) {
    const y = j % stride, t = y / stride;
    for (let i = 1; i < n; i++) {
      const x = i % stride, u = x / stride;
      const a = (j - y) * size + i - x, b = a + stride * size;
      data[j * size + i] =
        (data[a] * (1 - u) + data[a + stride] * u) * (1 - t) +
        (data[b] * (1 - u) + data[b + stride] * u) * t;
    }
  }
  return data;
}
