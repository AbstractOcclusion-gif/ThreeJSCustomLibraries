// Adapted from Đuro Jiří, Panoramax, 2026-02-15, CC BY-SA 4.0.
// No building source keys survive the district bake. Use oriented endpoints
// (centimetres) to detect a changed/reordered lot.
const corner = '352b46b5-67ac-44fc-a63e-0bf324ca6d20';
const reverse = 'cbf1b078-cbb0-42d0-af4f-191da1721185';
const canal = '283831e0-2398-4aad-820d-80050099de07';
function wall(lot, a, b, groups, photos, attributes = {}) {
  const dx = b[0] - a[0],
    dz = b[1] - a[1],
    len = Math.hypot(dx, dz);
  return {
    lot,
    sourceId: null,
    a,
    b,
    mid: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2],
    facing: [-dz / len, dx / len],
    fingerprint: [...a, ...b].map((n) => Math.round(n * 100)).join('/'),
    observed: {groups, ...attributes},
    confidence: 'N09 visual review, group count only',
    unknown: [
      'entrance',
      'concealed areas',
      'floor positions',
      'dimensions',
      'balconies',
      'lighting',
      ...(!attributes.shutters ? ['shutters'] : []),
    ],
    photos: photos.map((id) => 'https://panoramax.openstreetmap.fr/#pic=' + id),
    date: '2026-02-15',
    author: 'Đuro Jiří',
    licence: 'CC BY-SA 4.0',
  };
}
export const observations = [
  wall(2012, [-60.7, 470.2], [-55.6, 469.8], 1, [corner, reverse]),
  wall(2012, [-55.6, 469.8], [-46.3, 470.6], 3, [corner, reverse]),
  wall(2012, [-46.3, 470.6], [-46.5, 464.7], 2, [corner, reverse]),
  wall(1999, [-87.3, 469.8], [-76.4, 469.1], 4, [canal], {shutters: 'dark blue'}),
  wall(2440, [-36.2, 461.4], [-25.1, 462.5], 1, [reverse], {upper: true}),
];
export const reviewedLots = new Set(observations.map((w) => w.lot));
export function matchWall(id, e) {
  const records = observations.filter((w) => w.lot === id);
  if (!records.length) return;
  const dx = e.span * e.c,
    dz = -e.span * e.s;
  const key = [e.x - dx, e.z - dz, e.x + dx, e.z + dz].map((n) => Math.round(100 * n)).join('/');
  return records.find((w) => w.fingerprint === key);
}
// Symbolic marks only. The outlined square denotes the upper opening.
export const evidenceGLSL = `
vec3 surveyedWall(float code,vec2 uv){
 vec3 plaster=vec3(.54,.51,.46);
 if(code<.5)return plaster;
 float count=code>4.5?1.:code;
 vec2 p=vec2(uv.x*count,uv.y);
 vec2 d=abs(vec2(fract(p.x)-.5,p.y-1.6));
 float width=max(.01,fwidth(p.x));
 float mark=code>4.5?
  1.-smoothstep(.032,.032+width,abs(max(d.x,d.y*.10)-.072)):
  1.-smoothstep(.075,.075+width,length(d*vec2(1.,.28)));
 return mix(plaster,vec3(.02,.53,.61),mark);
}
`;
