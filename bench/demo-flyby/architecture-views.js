// Fixed local shots for comparing the same part of Collioure from Rooftop 01.
export function harbourView(camera, pad, view) {
  camera.up.set(0, 1, 0);
  if (view === 'roofs') {
    camera.position.set(184.5, 21, 810);
    camera.lookAt(172, 16, 811);
    return;
  }
  const {x, z, top, d, cos, sin} = pad;
  camera.position.set(x - 7.5 * cos + (d + 7) * sin, top - 6.7, z + 7.5 * sin + (d + 7) * cos);
  camera.lookAt(x - 1.5 * cos + d * sin, top - 5.9, z + 1.5 * sin + d * cos);
}
