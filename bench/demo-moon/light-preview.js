// Initial lighting samples the same rays on a sparse grid. Preserve the edge
// samples and interpolate in the worker so the GPU needs no extra textures.
export const PREVIEW_STEP = {horizon: 8, bounce: 4};

export function expandLight(bytes, side, channels, stride) {
  if (stride === 1) return bytes;
  const row = side * channels;
  for (let y = 0; y < side; y += stride)
    for (let x = 0; x < side - 1; x += stride)
      for (let c = 0; c < channels; c++) {
        const a = y * row + x * channels + c;
        const delta = (bytes[a + stride * channels] - bytes[a]) / stride;
        for (let k = 1; k < stride; k++) bytes[a + k * channels] = Math.round(bytes[a] + delta * k);
      }
  for (let y = 0; y < side - 1; y += stride)
    for (let k = 1; k < stride; k++) {
      const first = y * row, span = stride * row;
      for (let a = first; a < first + row; a++)
        bytes[a + k * row] = Math.round(bytes[a] + (bytes[a + span] - bytes[a]) * k / stride);
    }
  return bytes;
}
