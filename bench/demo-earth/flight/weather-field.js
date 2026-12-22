// Coordinates are metres AFTER wind advection. Three continuous shears preserve
// area and have no seams or cell IDs. Incommensurate wavelengths break both
// translations of the 8.96 km cache. No second 3D texture fetch per march step.
const bends = [
  ['x', 'y', 1080, 0.00032],
  ['y', 'x', -1330, 0.00033],
  ['x', 'y', 298, 0.00085],
];
export const weatherGLSL = `
vec2 weatherPoint(vec2 q){
  ${bends.map(([a, b, m, k]) => `q.${a} += ${m}. * sin(q.${b} * ${k});`).join('\n  ')}
  return q;
}`;

// Use the identical transform for the pilot's extinction probe.
export function weatherPoint(out, x, z) {
  out.x = x;
  out.y = z;
  for (const [a, b, m, k] of bends) out[a] += m * Math.sin(out[b] * k);
  return out;
}

// Flyby 17 extension points. Keep the source cache and the other demos intact.
// Project sun offsets before the nonlinear transform, including on the ocean.
const hooks = [
  // A shear can shorten the distance to the next occupied cell.
  ['(-raw-51.)*.85', '(-raw-51.)*.63'],
  ['p.xz/span+.5', 'weatherPoint(p.xz)/span+.5'],
  ['vec3(xz/8960.+.5', 'vec3(weatherPoint(xz)/8960.+.5'],
  ['(p.xz+proj-flightWind)/8960.', 'weatherPoint(p.xz+proj-flightWind)/8960.'],
  ['(vWorld.xz-flightWind)/8960.', 'weatherPoint(vWorld.xz-flightWind)/8960.'],
  ['cloudUv+drift/8960.', 'weatherPoint(vWorld.xz-flightWind+drift)/8960.+.5'],
  ['(mid.xz+fogShadowOffset)/8960.', 'weatherPoint(mid.xz+fogShadowOffset)/8960.'],
  ['(p.xz+fogShadowOffset)/8960.', 'weatherPoint(p.xz+fogShadowOffset)/8960.'],
];

export function mapCover(source) {
  if (source.includes('vec2 weatherPoint(')) return source;
  let result = source;
  for (const [key, value] of hooks) result = result.replaceAll(key, value);
  return result === source ? source : weatherGLSL + '\n' + result;
}

export function mapScene(scene, volume) {
  const materials = new Set([volume]);
  scene.traverse(({material}) => {
    if (Array.isArray(material)) material.forEach((m) => materials.add(m));
    else if (material) materials.add(material);
  });
  for (const m of materials) {
    if (!m.fragmentShader) continue;
    const source = mapCover(m.fragmentShader);
    if (source === m.fragmentShader) continue;
    m.fragmentShader = source;
    m.needsUpdate = true;
  }
  if (!volume.fragmentShader.includes('vec3(weatherPoint(p.xz)/span')) throw Error('Missing Flyby cloud lookup');
}
