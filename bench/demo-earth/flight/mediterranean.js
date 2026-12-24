// East/north offsets in km from 43 N, 5.25 E. The slanted Sun puts the
// opening at cloud height southwest of its corresponding patch of sea.
const STOPS = [
  // time, east, north, ASL km, tilt from nadir, bearing
  [0, 0, 0, 400, 1, 224],
  [10, 0, 0, 80, 5, 224],
  [19, 0, 0, 16, 24, 224],
  [24, 0, 0, 8, 41, 224],
  [29, 0, 0, 4.5, 58, 224],
  [34, 0, 0, 2.15, 80, 224],
  [39, -1.3, -1.0, 1.18, 83, 224],
  [46, -2.5, -2, .45, 99, 225],
  [54, -3.75, -6, .45, 101, 225],
  [60, -3.75, -6, 4.8, 42, 262],
  [66, -1, -1, 23, 17, 239],
  [72, 0, 0, 400, 1, 224],
];
export function marinePose(seconds) {
  const t = Math.max(0, Math.min(72, seconds));
  let j = 1;
  while (STOPS[j][0] < t) j++;
  const a = STOPS[j-1], b = STOPS[j];
  const f = (t-a[0])/(b[0]-a[0]);
  const mix = k => a[k] + (b[k]-a[k])*f;
  return [43 + mix(2)/111.195, 5.25 + mix(1)/81.323,
    a[3] * (b[3]/a[3]) ** f, mix(4), mix(5)];
}
