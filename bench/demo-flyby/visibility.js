// A cone about the view axis includes all four corners even in a barrel roll.
// Leave room for steering between instance uploads, plus a translation margin.
export function viewCone(camera) {
  const m = camera.projectionMatrix.elements;
  const halfAngle = Math.atan(Math.hypot(1 / m[0], 1 / m[5]));
  return Math.cos(Math.min(Math.PI / 2, halfAngle + 0.17));
}
